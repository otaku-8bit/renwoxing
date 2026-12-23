import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyInput, ROUTE } from '../lib/input-route.js';

/* 这一套最好每条都是真实会粘进来的那种话，不要自己编短的。
   规则最怕的就是「测试全过、真人一用就错」，所以下面大多是整段照抄的口吻。 */

const route = text => classifyInput(text).route;

test('整段攻略正文：没有链接，也是素材', () => {
  const text = '上午九点从龙井村出发，步行二十分钟到九溪烟树，溪边走走拍照。中午在附近农家菜吃饭，人均 60。下午三点去灵隐寺，门票 30，五点半关门。';
  assert.equal(route(text), ROUTE.IMPORT);
});

test('箭头串起来的路线，判素材', () => {
  assert.equal(route('西湖 → 灵隐寺 → 九溪 → 河坊街，一天正好'), ROUTE.IMPORT);
});

test('攻略里出现「推荐」不等于提问', () => {
  /* 这条是最容易判错的一句：「推荐」在攻略里和提问里都会出现。 */
  assert.equal(route('推荐下午三点去灵隐寺，光线最好，从龙井打车过去二十分钟，门票 30 元'), ROUTE.IMPORT);
});

test('分站式写法，判素材', () => {
  assert.equal(route('第一站西湖，第二站灵隐寺，第三站九溪，晚上住西湖边'), ROUTE.IMPORT);
});

test('链接：有就收进来，先存不聊', () => {
  assert.equal(route('https://www.xiaohongshu.com/explore/abc123'), ROUTE.IMPORT);
  assert.equal(route('复制这段话打开小红书 xhslink.com/aBcDeF 看看杭州怎么玩'), ROUTE.IMPORT);
});

test('链接 + 明确提问：判对话，链接当上下文', () => {
  assert.equal(route('https://xhslink.com/abc 这条路线适合周末去吗'), ROUTE.CHAT);
  assert.equal(route('帮我看看这个链接里的地方适合周末去吗 https://xhslink.com/xyz'), ROUTE.CHAT);
});

test('短句请求，判对话', () => {
  assert.equal(route('帮我排一天，西湖附近'), ROUTE.CHAT);
  assert.equal(route('推荐几个安静的地方'), ROUTE.CHAT);
  assert.equal(route('西湖附近有什么好吃的'), ROUTE.CHAT);
});

test('一个短地名，判对话（他多半想查这一处）', () => {
  assert.equal(route('大慈岩'), ROUTE.CHAT);
  assert.equal(route('杭州'), ROUTE.CHAT);
});

test('纯偏好表达，判对话', () => {
  assert.equal(route('我喜欢安静的地方'), ROUTE.CHAT);
  assert.equal(route('我想看日落'), ROUTE.CHAT);
});

test('一句不像记录也不像提问的，交给用户选', () => {
  assert.equal(route('今天天气不错'), ROUTE.UNSURE);
  assert.equal(route('昨天去了趟西湖'), ROUTE.UNSURE);
});

test('空的当没说', () => {
  assert.equal(route(''), ROUTE.UNSURE);
  assert.equal(route('   '), ROUTE.UNSURE);
});

test('每条都给得出理由和把握度', () => {
  const one = classifyInput('上午九点从龙井村出发，步行二十分钟到九溪烟树，中午人均 60');
  assert.ok(one.reason && one.reason.length > 0);
  assert.ok(one.score > 0 && one.score <= 1);
});

test('真实口吻：想出去走走，是对话', () => {
  /* 开头是「明天下午」，不是「我想」，靠「喜欢/想」那类前缀抓不住。 */
  assert.equal(route('明天下午有空，想出去走走'), ROUTE.CHAT);
});

test('真实口吻：两天的路线清单，是素材', () => {
  assert.equal(route('周末两天，西湖、灵隐寺、九溪、河坊街、宋城，第一天走西湖环线，第二天灵隐和九溪'), ROUTE.IMPORT);
});
