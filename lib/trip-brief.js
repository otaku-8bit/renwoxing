/* 这几天是不是撞上节假日。
   数据来自 holiday-cn（国务院办公厅每年那份通知的转写），服务端按年取一次。
   这里只做「搬到界面上要说的话」，不判断该不该去 —— 那是人自己的事。
   唯一一句推断是「这些日子通常人多」，它写在界面上时必须带着「通常」，
   不能写成「预计客流 12 万人次」这种听着像查过的数。 */

const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(String(value || ''));

const nextDay = date => new Date(Date.parse(`${date}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);

/* 同名的假期可能分成好几段（春节的 2 月中一段、后面调休上班另算），
   所以先把「放假的那些天」按名字 + 连续排成区间。
   调休上班那些日子不并进来 —— 它们不是假期，是假期欠下的账。 */
export function holidaySpans(payload) {
  const rows = (payload && Array.isArray(payload.days) ? payload.days : [])
    .filter(row => row && validDate(row.date))
    .sort((a, b) => a.date.localeCompare(b.date));
  const spans = [];
  let open = null;
  for (const row of rows) {
    if (!row.isOffDay) { open = null; continue; }
    const name = String(row.name || '').trim();
    if (open && open.name === name && nextDay(open.to) === row.date) {
      open.to = row.date;
      open.length += 1;
      continue;
    }
    open = {name, from: row.date, to: row.date, length: 1};
    spans.push(open);
  }
  return spans;
}

/**
 * 选中的日期跟假期怎么撞上的。
 *
 * @param {string[]} dates 选中的几天（YYYY-MM-DD）
 * @param {{days?: Array<{name: string, date: string, isOffDay: boolean}>}} payload holiday-cn 那一年整份
 * @returns {{spans: Array<{name: string, from: string, to: string, length: number, hits: string[], at: number}>, workdays: Array<{name: string, date: string}>}}
 *   hits 是这几天里落进该段假期的日期；at 是这段假期里最早那天是第几天（从 1 算）。
 */
export function holidayBrief(dates, payload) {
  const picked = (Array.isArray(dates) ? dates : []).filter(validDate).sort();
  const spans = holidaySpans(payload);
  const rows = (payload && Array.isArray(payload.days) ? payload.days : []).filter(row => row && validDate(row.date));
  const workMap = new Map(rows.filter(row => !row.isOffDay).map(row => [row.date, String(row.name || '')]));

  const hitSpans = [];
  for (const date of picked) {
    const span = spans.find(item => date >= item.from && date <= item.to);
    if (!span) continue;
    const found = hitSpans.find(item => item.from === span.from && item.to === span.to);
    if (found) { found.hits.push(date); continue; }
    const dayIndex = Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${span.from}T00:00:00Z`)) / 86400000) + 1;
    hitSpans.push({...span, hits: [date], at: dayIndex});
  }
  const workdays = picked
    .filter(date => workMap.has(date))
    .map(date => ({name: workMap.get(date), date}));
  return {spans: hitSpans, workdays};
}
