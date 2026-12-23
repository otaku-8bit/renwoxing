/* 这几天的天气。
   Open-Meteo 的公开预报接口：不要 key、按经纬度问、只给 7 天。
   7 天之外它也给得出数，但那是模式外推，越往后越像猜 —— 所以只要 7 天，
   更远的日子让界面明说「还报不准」，不拿一条看着很确定的曲线糊过去。

   问什么：天气代码、最高最低、降水概率。不要风、不要湿度 ——
   这一屏不是天气页，人只想知道「这天适合在外面走吗」。 */

const units = {temperature: '°C', rain: '%'};

const valid = (n, min, max) => (typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max ? n : null);

const chinaDate = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit'
}).format(Date.now());

export const FORECAST_DAYS = 7;

/* 坐标留两位小数就够（约 1 公里）。城市级预报本来就是这个粒度，
   多留几位会让同城每一处都各占一份缓存，等于把同一个数问了很多遍。 */
const keyOf = (lat, lng) => `${Number(lat).toFixed(2)},${Number(lng).toFixed(2)}`;

export function createForecast({fetchImpl = fetch, now = () => Date.now()} = {}) {
  const cache = new Map();
  const pending = new Map();

  async function load(lat, lng) {
    const url = new URL('https://api.open-meteo.com/v1/forecast');
    url.search = new URLSearchParams({
      latitude: String(lat),
      longitude: String(lng),
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
      timezone: 'Asia/Shanghai',
      forecast_days: String(FORECAST_DAYS),
      temperature_unit: 'celsius'
    });
    const response = await fetchImpl(url, {signal: AbortSignal.timeout(8000), redirect: 'error'});
    if (!response.ok) throw new Error('weather request failed');
    const data = await response.json();
    const daily = data?.daily;
    if (!daily || !Array.isArray(daily.time)) throw new Error('invalid weather');
    const days = daily.time.map((date, index) => ({
      date,
      code: valid(daily.weather_code?.[index], 0, 99),
      low: valid(daily.temperature_2m_min?.[index], -90, 65),
      high: valid(daily.temperature_2m_max?.[index], -90, 65),
      rain: valid(daily.precipitation_probability_max?.[index], 0, 100)
    })).filter(day => day.code != null || day.high != null);
    if (!days.length) throw new Error('empty weather');
    return {status: 'ready', days, units, fetchedAt: new Date(now()).toISOString()};
  }

  return {
    /**
     * @returns {Promise<{status: 'ready'|'unavailable', days: Array<{date: string, code: number|null, low: number|null, high: number|null, rain: number|null}>, message?: string}>}
     *   取不到就 unavailable —— 这一屏不该因为天气挂了而少说别的话。
     */
    async byPoint(lat, lng) {
      const latitude = Number(lat);
      const longitude = Number(lng);
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        return {status: 'unavailable', days: [], message: '没有坐标，查不了天气'};
      }
      const key = `${keyOf(latitude, longitude)}|${chinaDate()}`;
      const old = cache.get(key);
      if (old && old.until > now()) return structuredClone(old.value);
      if (!pending.has(key)) {
        pending.set(key, (async () => {
          let value;
          try {
            value = await load(latitude, longitude);
          } catch {
            /* 拿不到就沉默：这一块的其它话（节假日、顺序）照常说，
               一条「天气查询失败」会把整块拖成故障现场。 */
            value = {status: 'unavailable', days: [], message: '天气暂时查不到'};
          }
          cache.delete(key);
          cache.set(key, {value, until: now() + (value.status === 'ready' ? 30 * 60000 : 60000)});
          while (cache.size > 60) cache.delete(cache.keys().next().value);
          return value;
        })().finally(() => pending.delete(key)));
      }
      return structuredClone(await pending.get(key));
    }
  };
}
