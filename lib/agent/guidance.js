import {changesCompany,outingInput} from './outing-input.js';
import {pickScenes, STYLE_QUESTION} from './scenes.js';

// 只挑本轮用得上的生活建议。同行身份不能变成消费、体力或饮食偏好。
const tips = {
 couple:'留一段能聊天、也能随时结束的时间。拿不准时可建议把选好的地点截图给对方，一起决定一件事；不规定见面时段、消费档次或送礼。',
 elders:'先看长辈自己想做的事。若提到走不远，核对下车点到入口的步行、能否中途折返；座椅和电梯未核实就别承诺。',
 friends:'照顾最晚到和最早走的人。分批到时，先选迟到也能加入的活动，把需全员到齐的往后放。',
 solo:'从本人最感兴趣的一站开始，给一处自然收尾的选择；不要求凑满一天，也不把独处当成孤单。',
 kids:'按已知作息留随时能停下来的机会，替换一项比赶两个场次容易。涉及准入才问年龄或身高。',
 family:'先找大家都能参加的一段。需要分开活动时，再约好会合地点和时间。'
};

export function guidanceInstructions(text, keys = pickScenes({text}), {lead = false, history=[]} = {}) {
 const line = String(text || '');
 const preparation = /准备什么|带什么|要带|漏了什么|忘了什么|注意什么|要不要(?:送|买)|送花|买花|礼物/.test(line);
 if (!lead && !preparation && !changesCompany(line) && !/想去|去哪|安排|规划|怎么[玩过]|出游|出去玩|第一次|初次|紧张|担心|怕尴尬|不知道|没头绪|拿不准|你定/.test(line)) return '';
 const rules = [
  '用户没主意时，先接着已知条件给一个具体建议，说明这样安排能省去什么麻烦。别让人再选玩法。只缺决定性条件时最多问一件，能先给方向就先给；明确说别问就说明假设。只查事实时不展开。',
  '分清建议和查到的事实。衔接紧时，区分工具查到的路程、建议预留的余量和可舍弃的下一站；冲突只提醒，不擅改。多个候选先按硬要求排除，再说第一选择和一个具体取舍。给同行人留一个可以一起决定的环节。地点只写名字，不显示内部编号。'
 ];
 if (/紧张|怕尴尬|怕丢人|没经验|第一次|初次/.test(line)) rules.push('先用一句具体的话帮人减压，不说教、不评价预算高低。');
 if (keys.includes('couple') && /第一次|初次|初约|头一回|首次|怕尴尬/.test(line)) rules.push('第一次约会可以从一起看点有话题的东西开始，后半程看双方意愿，不把一天排满。');
 if (preparation) rules.push('只提醒和这次活动有关、现在还能做的准备。若提到花或礼物，考虑对方意愿和全程携带是否方便，不把购买当任务。');
 const {budget,window,near}=outingInput(line,history);
 if(changesCompany(line))rules.push('按新同行人重新考虑。不要沿用上次的人数、体力和关系，未改的时段与预算仍有效。假设换人只给建议。');
 if(budget||window)rules.push('这轮明确的条件：'+[window,budget].filter(Boolean).join('，')+'。合计金额不能当人均。时间紧时先保留核心一站和返程。');
 if(near)rules.push('优先在同一片区找一站和一个可选停留点。用 estimate_route 核对关键路段，别把直线距离当步行；缺起点只问方便碰头的站。');
 const relevant = keys.filter(key=>Object.hasOwn(tips,key));
 // 当前只取相关角度，不能让单次出行建议变成用户画像。
 for (const key of relevant) rules.push(tips[key]);
 return rules.join('\n');
}

// 模型有时仍会照抄上一条选择题。保留有用的正文，纯粹重复时给一个不依赖地图的起点。
export function withoutStyleQuestion(reply, keys, labels) {
 const lines = reply.split(/\n/);
 const start = lines.findIndex(line=>line.includes(STYLE_QUESTION) ||
   (/想怎么过|选哪|喜欢哪|想选|更想|想要哪|还是/.test(line) && labels.filter(label=>line.includes(label)).length >= 2));
 const useful = lines.slice(0,Math.max(0,start)).join('\n').trim();
 if (useful && !labels.some(label=>useful.includes(label))) return useful;
 if (keys.includes('pinned')) return '先围绕你选好的地点安排，保留有预约的时段。确认相邻两站之间怎么走之后，再看有没有余地加别的。';
 if (keys.includes('elders')) return '可以把最想去的一站放在前面，先看下车后到入口要走多远。后面的安排留到现场再决定。';
 if (keys.includes('friends')) return '先约一个大家都好找的集合点。有人晚到的话，先到的人可以坐下来聊聊，等人齐了再开始主要活动。';
 if (keys.includes('couple')) return '可以先在两人都方便到的地方碰头，一起看看小展，有东西可聊。第二站不用急着定，想继续再找地方坐坐。';
 return '我会先把范围缩到回程方便的一个街区，找一处能歇脚的地方当落点。还有兴致就逛逛周边，累了可以直接回去。';
}
