/* 硬规则筛完剩下的那一小撮，再用大模型看一眼「这地方是不是真的能去逛」。

   硬规则管得住品类和名字，管不住「挂着美术馆牌子的商业展厅」「名字像景点
   其实是小区配套」这一层。它们类型码对、名字也不犯规，只有语义能判。

   三条原则，都是被「成本 / 延迟 / 不能瞎编」逼出来的：

   1. **只判硬规则放行的那几条**（一批最多 14 条），不整池判。判完按 POI ID
      落库，30 天内不再问第二遍 —— 同一处地方不可能这个月能逛、下个月不能逛。
   2. **失败一律放行**。模型超时、限流、返回胡话，都当「没判过」处理，
      不能因为校验挂了就把整批灵感清空。连续失败两次停 10 分钟，别一直烧钱。
   3. **只让模型判「性质」和「档次」，不让它补字段**。人均、营业时间、评分
      高德给什么就是什么，模型说的一律不写进卡里。

   为什么不做成后台慢慢判：判完的结果要用在这一批上才有意义。这一页的 25 条
   只在这一次请求里出现（下次是另一个词、另一页），后台判完再过滤，等于白判。 */

import { generateText } from 'ai';
import { createConfiguredModel, modelSettings } from './agent/model.js';

export const JUDGE_MAX = 14;
/* 判过的结论能放多久。店铺会关、会搬 —— 用户自己也说了这事没法 100% 实时，
   所以给个 30 天的保质期，到期重判一次。 */
export const VERDICT_TTL = 30 * 86400000;
/* 一轮最多等多久。灵感页是「点开就要看」的地方，等模型超过这个数就不值了；
   超时按「没判过」放行，下一次这一页还会重判（不进缓存的是失败，不是结论）。 */
export const JUDGE_TIMEOUT = 4500;

const idOf = item => String(item?.placeId || item?.id || '');

const line = (item, index) => [
  `${index + 1}. 名称：${String(item?.name || '').slice(0, 40)}`,
  `类别：${String(item?.typeLabel || '').slice(0, 40) || '未知'}`,
  `地址：${String(item?.address || '').slice(0, 40) || '未知'}`,
  `评分：${item?.rating == null ? '未知' : item.rating}`
].join('｜');

export function buildJudgePrompt(items) {
  const list = (Array.isArray(items) ? items : []).map(line).join('\n');
  return `【任务】对给定的高德 POI 列表做「打卡适配性」校验。只依据给出的字段判断，禁止编造任何信息。

【合格】面向公众开放、适合旅行或情侣约会打卡的休闲、餐饮、文化场所。
【不合格】培训机构、公司办公、住宅、政府机构、医疗场所、纯儿童业态、批发市场、汽修建材等非休闲场所。

【输出规则】
1. 每条一行，用竖线分隔：序号 | 合格 或 不合格 | 理由（10 字内） | 等级（S/A/B/C）
2. 等级：S = 一座城必看；A = 值得专程去；B = 顺路可去；不合格一律写 C。
3. 禁止主观评价口味、服务、环境，只按品类与公开属性判断。
4. 少儿培训、亲子乐园、纯儿童业态、校内的教学场所，一律不合格。
5. 缺少的字段按「未知」处理，严禁脑补。
6. 只输出这些行，不要开场白、不要表格、不要解释。

【列表】
${list}`;
}

/* 模型回话 → 判定表。只认「序号 | …」这一种形状：
   多一行解释、包一层代码围栏、把「合格」写成「适合」，都不至于把整批判废，
   认不出的行按「没判过」处理（放行）。 */
export function parseVerdicts(text, items) {
  const list = Array.isArray(items) ? items : [];
  const out = new Map();
  for (const raw of String(text || '').split(/\r?\n/)) {
    const row = raw.replace(/^[\s>*\-`]+/, '').replace(/\s*\|?\s*$/, '');
    const parts = row.split(/[|｜]/).map(part => part.trim());
    if (parts.length < 2) continue;
    const index = Number(parts[0].replace(/[.、)]$/, ''));
    if (!Number.isInteger(index) || index < 1 || index > list.length) continue;
    const verdict = parts[1];
    const ok = /合格/.test(verdict) && !/不合格/.test(verdict);
    const grade = (parts[3] || '').toUpperCase().match(/^[SABC]$/)?.[0] || (ok ? 'B' : 'C');
    if (!ok) {
      out.set(idOf(list[index - 1]), { ok: false, grade: 'C', reason: String(parts[2] || '').slice(0, 20) });
      continue;
    }
    if (grade === 'C') continue; // 说合格却给了 C：前后矛盾，当没判过
    out.set(idOf(list[index - 1]), { ok: true, grade, reason: String(parts[2] || '').slice(0, 20) });
  }
  return out;
}

/* 判定结果落库。表在这里建，server 那边只负责把 db 递进来。 */
export function createVerdictStore(db) {
  db.exec('create table if not exists poi_verdicts(place_id text primary key, ok integer not null, grade text, reason text, checked_at text not null)');
  const select = db.prepare('select place_id,ok,grade,reason,checked_at from poi_verdicts where place_id=?');
  const upsert = db.prepare('insert into poi_verdicts(place_id,ok,grade,reason,checked_at) values(?,?,?,?,?) on conflict(place_id) do update set ok=excluded.ok,grade=excluded.grade,reason=excluded.reason,checked_at=excluded.checked_at');
  return {
    get(id, now = Date.now()) {
      const row = select.get(String(id || ''));
      if (!row) return null;
      if (now - Date.parse(row.checked_at) >= VERDICT_TTL) return null;
      return { ok: Boolean(row.ok), grade: row.grade || '', reason: row.reason || '' };
    },
    put(id, verdict, now = Date.now()) {
      upsert.run(String(id || ''), verdict.ok ? 1 : 0, verdict.grade || '', verdict.reason || '', new Date(now).toISOString());
    }
  };
}

/* 判断器。getConfig 每次现取 —— 用户在设置里改了 Key，下一次判立刻用新的。 */
export function createPoiJudge({ getConfig, store, generate = generateText, timeout = JUDGE_TIMEOUT, max = JUDGE_MAX, now = () => Date.now() } = {}) {
  let fails = 0, blockedUntil = 0;
  async function judge(items) {
    const list = (Array.isArray(items) ? items : []).filter(item => idOf(item)).slice(0, Math.max(1, max));
    const drop = new Set(), grades = new Map();
    if (!list.length || !store) return { drop, grades };
    const pending = [];
    for (const item of list) {
      const hit = store.get(idOf(item), now());
      if (!hit) { pending.push(item); continue; }
      if (!hit.ok) drop.add(idOf(item));
      else if (hit.grade) grades.set(idOf(item), hit.grade);
    }
    if (!pending.length || now() < blockedUntil) return { drop, grades };
    const config = getConfig?.() || {};
    if (!config.apiKey || !config.baseURL || !config.model) return { drop, grades };
    try {
      const result = await generate({
        model: createConfiguredModel(config),
        prompt: buildJudgePrompt(pending),
        ...modelSettings({ ...config, deepThinking: false }),
        maxOutputTokens: 900,
        temperature: 0,
        abortSignal: AbortSignal.timeout(timeout)
      });
      const verdicts = parseVerdicts(result?.text, pending);
      for (const [id, verdict] of verdicts) {
        store.put(id, verdict, now());
        if (!verdict.ok) drop.add(id);
        else if (verdict.grade) grades.set(id, verdict.grade);
      }
      /* 一条都没解析出来 = 模型没按格式回，算一次失败（不落库，下次重判）。 */
      if (!verdicts.size) throw new Error('判定格式不可用');
      fails = 0;
    } catch {
      fails += 1;
      if (fails >= 2) { blockedUntil = now() + 10 * 60000; fails = 0; }
    }
    return { drop, grades };
  }
  return { judge };
}
