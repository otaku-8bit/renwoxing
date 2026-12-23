import test from 'node:test';
import assert from 'node:assert/strict';
import {invitationDays,invitationLines,prepareSuggestions} from '../public/plan-invite.js';

const date='2027-01-02',visit={id:'a',category:'exhibition',name:'展览馆',address:'private address',note:'private note',ticketPrice:100};
const plan={request:{origin:{id:'home'},companions:[{name:'private contact'}]},stops:[{place:visit,date,begin:'15:35'}]};
const workspace={days:[
 {date,note:'private diary',items:[
  {id:'home',name:'private origin',category:'activity'},
  {name:'private train',category:'journey',ticketId:'t1'},
  {name:'private ride',category:'journey'},
  {name:'private hotel',category:'lodging'},
  {name:'private ticket',category:'activity',ticketId:'t2'},
  {name:'private extra',category:'unknown'},visit
 ]},
 {date:'2027-01-04',items:[{id:'b',category:'walk',name:'江边步道'}]},
 {date:'2027-01-05',items:[]}
],pool:[{name:'private pending',category:'coffee'}]};

test('分享数据只保留已安排普通地点的日期、名称和可靠预计时间',()=>{
 const days=invitationDays(plan,workspace);
 assert.deepEqual(days,[{date,places:[{name:'展览馆',time:'15:35'}]},{date:'2027-01-04',places:[{name:'江边步道',time:''}]}]);
 assert.doesNotMatch(JSON.stringify(invitationLines(days)),/15:35|private|100/);
 assert.match(JSON.stringify(invitationLines(days,true)),/15:35/);
});

test('跨天、日期不符、时刻不确定时不替用户编造时间',()=>{
 for(const override of [{begin:'25:10'},{date:'2027-01-03'},{timeUncertain:true}]){
  const changed={...plan,stops:[{...plan.stops[0],...override}]};
  assert.equal(invitationDays(changed,workspace)[0].places[0].time,'');
 }
});

test('隐藏地点和日期只改本次预览，全隐藏后不生成邀请',()=>{
 const before=structuredClone(workspace);
 const days=invitationDays(plan,workspace);
 days[0].places[0].hidden=true;
 assert.doesNotMatch(JSON.stringify(invitationLines(days,true)),/展览馆|15:35|2027-01-02/);
 days[1].places[0].hidden=true;
 assert.deepEqual(invitationLines(days),[]);
 assert.deepEqual(workspace,before);
 assert.equal(invitationDays(plan,workspace)[0].places[0].hidden,undefined);
});

test('准备建议不使用备注或待安排，不假定必须预约，不重复推荐当天或已装好物品',()=>{
 const days=workspace.days;
 assert.deepEqual(prepareSuggestions(days).map(x=>x.name),['出行证件','入场凭证']);
 assert.deepEqual(prepareSuggestions(days,[{name:'身份证',date,packed:true},{name:'入场 凭证'}]).map(x=>x.name),['好走的鞋']);
 assert.deepEqual(prepareSuggestions(days,[{name:'护照'},{name:'预约截图'},{name:'运动鞋'}]),[]);
 assert.deepEqual(prepareSuggestions([{note:'纪念日打算去美术馆、海滩',items:[{category:'coffee',name:'咖啡厅'}]}]),[]);
 assert.match(prepareSuggestions([{items:[visit]}])[0].reason,/是否/);
});

test('分享只展示相邻且可见的普通地点间的路程，隐藏站点时不跨站推断',()=>{
 const items=[visit,{id:'b',category:'walk',name:'江边'},{id:'c',category:'dinner',name:'餐厅'}];
 const stops=items.map(place=>({date,place,travel:{source:'amap',minutes:12,distanceKm:.82,transport:'walking',details:{summary:'private'}}}));
 const rows=()=>invitationDays({stops},{days:[{date,items}]});
 const text=days=>invitationLines(days,false,{title:'周末走走',note:'想去哪里？',legs:true}).flat().join(' ');
 const d=rows();
 assert.match(text(d),/周末走走.*820 m.*12 分钟.*想去哪里/);
 assert.doesNotMatch(text(d),/private/);
 d[0].places[1].hidden=true;
 assert.doesNotMatch(text(d),/江边|分钟/);
 items[1].category='lodging';
 assert.doesNotMatch(text(rows()),/江边|分钟/);
});


test('出行建议只使用当天仍绑定的可见标签，清单已添加、跨日、移除或未带入时不再建议',()=>{
 const days=[{date,items:[{id:'coffee',category:'coffee',name:'小店'}],note:'日记里写过朋友聚会'}];
 const brief={date,ids:['coffee'],notes:['初次约会','少走路','仅我可见的信息']};
 const source=structuredClone(days);
 const options=prepareSuggestions(days,[],[brief]);
 assert.deepEqual(options.map(t=>t.name),['落客点位置','集合点定位']);
 assert.doesNotMatch(JSON.stringify(options),/朋友聚会|仅我可见/);
 assert.deepEqual(prepareSuggestions(days,options,[brief]),[]);
 for(const data of [[],[{...brief,date:'2027-01-03'}],[{...brief,ids:['elsewhere']}]]){
  assert.deepEqual(prepareSuggestions(days,[],data),[]);
 }
 assert.deepEqual(days,source);
});
test('准备建议按票务、亲子、好友和户外场景适配且最多两项',()=>{
 const rail={id:'t',category:'journey',journeyMode:'rail'};
 const hike={id:'h',category:'walk',name:'古道'};
 const tips=(items,notes)=>prepareSuggestions([{date,items}],[],[{date,notes,ids:['h']}]);
 assert.deepEqual(tips([rail,{...rail,id:'t2'},hike],['亲子出行']).map(t=>t.name),['出行证件','换乘路线']);
 assert.deepEqual(tips([hike],['亲子出行']).map(t=>t.name),['儿童用品','返程路线']);
 assert.match(tips([hike],['朋友聚会'])[0].reason,/晚到/);
});
