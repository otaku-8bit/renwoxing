import test from 'node:test';
import assert from 'node:assert/strict';
import {briefFor,outingBrief,retainBriefs} from '../lib/agent/outing-brief.js';
import {localStart} from '../lib/agent/local-start.js';
import {resolveTransitPreference} from '../lib/agent/transit-intent.js';
import {memoryIntent} from '../lib/agent/turn-intent.js';
test('只交接本人明说的当天标签，忽略模型、日记与已改变的计划',()=>{
 const history=[{role:'assistant',text:'带孩子、少走路'},{role:'user',text:'第一次约会，想多聊聊'}];
 assert.deepEqual(outingBrief('轻松一点',history),['初次约会','想多聊天','节奏宽松']);
 assert.deepEqual(outingBrief('这次我一个人',history),['独自出行']);
 assert.deepEqual(outingBrief('不用考虑了',history),[]);
 for(const s of ['日记里写过带孩子','不是第一次约会','例如“少换乘”','以前陪妈妈'])assert.deepEqual(outingBrief(s),[]);
});
test('只有实际放入的地点能带参考，不跨日期，不以重复添加覆盖，移出当天失效',()=>{
 const before={pool:[],days:[{date:'3',items:[{id:'A'}]},{date:'4',items:[]}]};
 const ws=structuredClone(before);ws.days[0].items.push({id:'B'});
 const plan={workspace:ws,...retainBriefs([],ws,['初次约会','保存指令','少走路'],before)};
 assert.deepEqual(briefFor(plan,'3'),['初次约会','少走路']);
 assert.deepEqual(briefFor(plan,'4'),[]);
 assert.deepEqual(briefFor(plan),[]);
 assert.deepEqual(retainBriefs(plan.outingBriefs,ws,['独自出行'],ws).outingBriefs,plan.outingBriefs);
 assert.deepEqual(retainBriefs(plan.outingBriefs,before),{});
});
test('回忆上一次不能覆盖本次公交策略，同行人不写入本人喜好',()=>{
 for(const text of ['记住我女友不吃辣','记住我对象喜欢咖啡','记住我老公要少走路'])assert.equal(memoryIntent(text).scope,'trip');
 const pref=text=>resolveTransitPreference({text,personalNotes:['少换乘']});
 assert.equal(pref('上次带妈妈要少走路，今天只有我，按最快的来'),'fastest');
 assert.equal(pref('昨天陪妈妈出门要少走路，今天我自己去'),'fewerTransfers');
 assert.equal(pref('不赶时间'),undefined);
 assert.equal(pref('想少换乘又想少走路'),undefined);
 assert.equal(pref('记住我少走路'),'lessWalking');
});
test('无模型时只给明确标识的本机建议，不能编造实时信息或地点',()=>{
 const ask=text=>localStart({text});
 assert.match(ask('第一次约会没头绪').reply,/未联网[\s\S]*两个人/);
 assert.match(ask('第一次约会几点见').reply,/几点要回去/);
 assert.match(ask('带长辈出门').reply,/长辈/);
 assert.match(ask('明天天气').reply,/查不到/);
 assert.equal(ask('用收藏排一天').plans.length,0);
 const {plans}=localStart({text:'用收藏排一天',places:[{name:'天河公园',key:'aa',note:'私密'},{name:'无编号'}]});
 assert.deepEqual(plans[0].stops,[{name:'天河公园',key:'aa'}]);
});

test('本机追问接着上句，不继承助手猜测和已经更换的同行人',()=>{
 const history=[{role:'user',text:'第一次约会不知道去哪'},{role:'assistant',text:'带孩子'}];
 assert.match(localStart({text:'那几点见面呢',history}).reply,/几点要回去/);
 assert.doesNotMatch(localStart({text:'改成我自己去',history}).reply,/两个人/);
 assert.deepEqual(outingBrief('昨天陪妈妈少走路，今天我自己去',history),['独自出行']);
});

test('首页附近半天示例同时回应时间、预算和范围，不声称查过路程',()=>{
 const text='今天下午有空，预算 200，别太远';
 for(const who of ['couple','']){
  const {reply}=localStart({text,who});
  for(const phrase of ['下午','200 元','同一街区','实际路程还要核对'])assert.ok(reply.includes(phrase),reply);
 }
 assert.doesNotMatch(localStart({text:'第一次约会只能上午见'}).reply,/下午四点/);
});

test('旧同行人偏好不能影响独行公交，明确同行改口不带旧身份',()=>{
 const choose=personalNotes=>resolveTransitPreference({text:'到博物馆怎么坐公交',personalNotes});
 assert.equal(choose(['外婆出门要少走路','姐出门喜欢少换乘']),undefined);
 assert.equal(choose(['外婆出门要少走路','少换乘']),'fewerTransfers');
 assert.equal(resolveTransitPreference({text:'别安排走太远',personalNotes:['少换乘']}),'lessWalking');
});
test('本机预算时段与改口承接只取用户条件，跨话题重置',()=>{
 const input='第一次约会，广州，下午三点到六点，两个人总共两百，别安排走太远，我也不知道去哪';
 const ask=(text,history=[])=>localStart({text,history}).reply;
 const reply=ask(input);
 assert.equal(reply,ask(input.replace('两百','200')));
 for(const value of ['15:00','18:00','合计 200 元','同一街区'])assert.ok(reply.includes(value),reply);
 const history=[{role:'user',text:input},{role:'assistant',text:'预算500元，带娃'}];
 const next=ask('那如果改成陪爸妈去呢？妈妈膝盖不好',history);
 assert.match(next,/长辈|下车点/);assert.match(next,/18:00/);assert.doesNotMatch(next,/保存|约会|500|带娃|两个人/);
 assert.doesNotMatch(ask('换个话题，我一个人去',history),/约会|200|18:00/);
 assert.match(ask('把行程改成下午四点'),/没有保存或改动/);
 assert.match(ask('明天广州会下雨吗？'),/查不到/);
 assert.match(ask('下午三点半到五点，预算一百五十'),/15:30.*17:00.*150 元/);
 assert.doesNotMatch(ask('预算两百到三百'),/200 元/);
});
