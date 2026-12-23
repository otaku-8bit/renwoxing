/* 备选的存取：一处「去不成时换过去」的地方挂在哪一站上。
   编排页、旅途页、助手三个入口都要往同一个口袋里放东西，
   所以字段白名单和上限只写一份 —— 三份各写一遍，迟早有一处漏字段。

   这里只算不存：拿一份 plan 进来，返回改好的新 plan。
   写库（plan_history + plans）仍由调用方做，因为它要知道自己用的是哪个连接。 */

export const BACKUP_SLOTS = 4;

/* 存下来的字段：坐标、类别、营业时间、停留、备注、四档都要留着，
   换过去时那一站的身份才完整（少了 lock，换完就退回成普通点位）。
   高德的 城市码 / 区县码 / 类别码也得跟着走：
   - 少了 citycode，换过去之后公交报「缺少起终点城市信息」，整趟直接走不了；
   - 少了 typecode，换过去之后在这一站点「找类似地点」就认不出它属于哪一类；
   - 少了 adcode，之后按省市区校验的编辑会把它当成不属于这一片。 */
export const backupFields = ['id','name','category','mealPeriod','location','address','province','city','district','citycode','adcode','pcode','typecode','typeLabel','hours','hoursText','hoursDate','costPerPerson','duration','note','source','lock'];

export const cleanBackup = place => Object.fromEntries(backupFields.filter(key => place?.[key] != null).map(key => [key, place[key]]));

/** 把一处地方备到第 index 站旁边。同一处再备一次提到最前，不重复占位。 */
export function putBackup(plan, index, place, at = new Date().toISOString()) {
  const target = plan?.stops?.[index];
  if (!target) throw new Error('请选择有效的站点');
  if (!place?.id || !place?.name) throw new Error('请选择要备下的地点');
  if (target.place?.id === place.id) throw new Error('这一站就是它，不用备');
  const list = plan.backups?.[target.place.id] || [];
  const kept = [{ place: cleanBackup(place), at }, ...list.filter(item => item.place?.id !== place.id)].slice(0, BACKUP_SLOTS);
  return {
    ...plan,
    backups: { ...(plan.backups || {}), [target.place.id]: kept },
    version: (plan.version || 1) + 1,
  };
}

/** 从第 index 站的备选里去掉一处。去空了的站不留空数组。 */
export function dropBackup(plan, index, placeId) {
  const target = plan?.stops?.[index];
  if (!target || !placeId) throw new Error('请选择要去掉的备选');
  const kept = (plan.backups?.[target.place.id] || []).filter(item => item.place?.id !== placeId);
  const backups = { ...(plan.backups || {}) };
  if (kept.length) backups[target.place.id] = kept; else delete backups[target.place.id];
  return { ...plan, backups, version: (plan.version || 1) + 1 };
}

/** 这一站备着的第几处（1 起），没有就返回 0 —— 给界面和助手说「备 2」。 */
export function backupNumber(plan, index, placeId) {
  const target = plan?.stops?.[index];
  if (!target) return 0;
  const list = plan.backups?.[target.place.id] || [];
  const slot = list.findIndex(item => item.place?.id === placeId);
  return slot < 0 ? 0 : slot + 1;
}
