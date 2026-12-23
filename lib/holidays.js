/* 一年里哪几天放假、哪几天要去上班。
   数据源是 holiday-cn —— 它把国务院办公厅每年那份通知转成 JSON，
   仓库里连原文链接都带着（papers）。不自己推算：清明端午中秋靠农历、
   连休靠调休，少一条都不对，而错一天就会把人指到一个不开门的星期二。

   一年只下一次：存到数据目录，七天之内不再问。文件在就能离线用 ——
   网断了也只是看不到「明年」的安排，不会让这一屏变成报错。 */
import {fs, path} from '#runtime';

const SOURCE = 'https://raw.githubusercontent.com/NateScarlet/holiday-cn/master';
const TTL = 7 * 86400000;

export function createHolidaySource({dataDir, fetchImpl = fetch, now = () => Date.now()} = {}) {
  const memo = new Map();

  const fileOf = year => path.join(dataDir, `holidays-${year}.json`);

  function readFile(year) {
    try {
      const file = fileOf(year);
      const stat = fs.statSync(file);
      const payload = JSON.parse(fs.readFileSync(file, 'utf8'));
      return {payload, fresh: now() - stat.mtimeMs < TTL};
    } catch {
      return null;
    }
  }

  async function download(year) {
    const response = await fetchImpl(`${SOURCE}/${year}.json`, {signal: AbortSignal.timeout(8000), redirect: 'error'});
    if (!response.ok) throw new Error('holiday source unavailable');
    const payload = await response.json();
    if (!payload || !Array.isArray(payload.days)) throw new Error('invalid holiday payload');
    fs.writeFileSync(fileOf(year), JSON.stringify(payload), {mode: 0o600});
    return payload;
  }

  return {
    /**
     * @param {number} year
     * @returns {Promise<{days: Array<{name: string, date: string, isOffDay: boolean}>}|null>}
     *   拿不到就 null —— 界面那一段就不出现，不是「没有假期」。
     */
    async year(year) {
      const key = String(year);
      if (memo.has(key)) return memo.get(key);
      const local = readFile(year);
      if (local && local.fresh) {
        memo.set(key, local.payload);
        return local.payload;
      }
      try {
        const payload = await download(year);
        memo.set(key, payload);
        return payload;
      } catch {
        /* 下载失败就退回旧文件。旧一年的安排不会变，过期文件比空着强。 */
        memo.set(key, local ? local.payload : null);
        return local ? local.payload : null;
      }
    }
  };
}
