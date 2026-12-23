import test from 'node:test';
import assert from 'node:assert/strict';
import {createForecast, FORECAST_DAYS} from '../lib/forecast.js';

const body = {
  daily_units: {temperature_2m_max: '°C', temperature_2m_min: '°C', precipitation_probability_max: '%'},
  daily: {
    time: ['2026-11-05', '2026-11-06', '2026-11-07'],
    weather_code: [3, 61, 0],
    temperature_2m_max: [20.8, 19.2, 22],
    temperature_2m_min: [14, 12.5, 13],
    precipitation_probability_max: [2, 88, 5]
  }
};

const fakeFetch = (payload = body) => {
  const calls = [];
  const fn = async url => {
    calls.push(String(url));
    return {ok: true, json: async () => payload};
  };
  fn.calls = calls;
  return fn;
};

test('按坐标问七天的预报，字段对上就照原样给', async () => {
  const fetchImpl = fakeFetch();
  const forecast = createForecast({fetchImpl});
  const result = await forecast.byPoint(30.25, 120.16);
  assert.equal(result.status, 'ready');
  assert.equal(result.days.length, 3);
  assert.deepEqual(result.days[1], {date: '2026-11-06', code: 61, low: 12.5, high: 19.2, rain: 88});
  /* 一台机器上一次重启就换时区的事故，比晚一小时拿到天气严重得多 */
  assert.match(fetchImpl.calls[0], /timezone=Asia%2FShanghai/);
  assert.match(fetchImpl.calls[0], new RegExp(`forecast_days=${FORECAST_DAYS}`));
});

test('同一个坐标同一天只问一次：翻日历时不该一串请求打出去', async () => {
  const fetchImpl = fakeFetch();
  const forecast = createForecast({fetchImpl});
  await forecast.byPoint(30.25, 120.16);
  await forecast.byPoint(30.2501, 120.1601);
  assert.equal(fetchImpl.calls.length, 1);
});

test('拿回来的是副本：改过的结果不会污染缓存', async () => {
  const forecast = createForecast({fetchImpl: fakeFetch()});
  const first = await forecast.byPoint(30.25, 120.16);
  first.days[0].high = 999;
  const second = await forecast.byPoint(30.25, 120.16);
  assert.notEqual(second.days[0].high, 999);
});

test('接口挂了不抛：给一个 unavailable，让这一屏继续说话', async () => {
  const forecast = createForecast({fetchImpl: async () => { throw new Error('boom'); }});
  const result = await forecast.byPoint(30.25, 120.16);
  assert.equal(result.status, 'unavailable');
  assert.deepEqual(result.days, []);
});

test('数据是坏的不当成好数据用', async () => {
  const forecast = createForecast({fetchImpl: fakeFetch({daily: {time: '不是数组'}})});
  assert.equal((await forecast.byPoint(30.25, 120.16)).status, 'unavailable');
});

test('缺坐标不猜一个：直接说查不了', async () => {
  const fetchImpl = fakeFetch();
  const forecast = createForecast({fetchImpl});
  assert.equal((await forecast.byPoint(NaN, 120.16)).status, 'unavailable');
  assert.equal(fetchImpl.calls.length, 0);
});

test('坏数（比如零下一百度）当没有，不写进界面', async () => {
  const forecast = createForecast({
    fetchImpl: fakeFetch({daily: {
      time: ['2026-11-05'],
      weather_code: [0],
      temperature_2m_max: [-100],
      temperature_2m_min: [14],
      precipitation_probability_max: [2]
    }})
  });
  const [day] = (await forecast.byPoint(30.25, 120.16)).days;
  assert.equal(day.high, null);
  assert.equal(day.low, 14);
});
