import test from 'node:test';
import assert from 'node:assert/strict';
import {isPreviewOnly,canSaveBackup,knownDepartureReply} from '../lib/agent/turn-intent.js';
import {createTravelTools} from '../lib/agent/tools.js';
import {putBackup} from '../lib/backup-store.js';
import {samplePlaces} from '../lib/places.js';

test('用户只问后果或临时改口，既不能写备选也不能建立草稿',()=>{
 for(const text of [
  '我再逛半小时还赶得上高铁吗','把午饭改到一点，会影响下一站吗？',
  '先看一下','只读','给第一站备个备选，还是别了','先看看，不要动我的行程','先不改，帮我把午饭改到一点试试看',
  '先比较一下，合适再说','你帮我看看，哪一版更稳？',
  '这个先别动，能不能把公园换成室内的？','只看看，别保存',
  '算了，别给我备了，看看就好','给第一站备个咖啡馆，等等，先别存',
  '给第二站备一家餐厅，先算算看','第一站不要备了',
  '不要修改，给我看看','给第一站备个咖啡馆，还是算了',
  '给第一站备个咖啡馆，暂时不存','别为第一站备一个'
 ]){
  assert.equal(isPreviewOnly(text),true,text);
  assert.equal(canSaveBackup(text),false,text);
 }
});

test('普通编辑、先比较再改和分日要求仍可提议，但不能顺手存备选',()=>{
 for(const text of ['先看看天气，然后帮我改第二天','先看一下天气再帮我排明天',
  '明天不要安排户外活动，换成室内','不要安排太早','如果下雨，帮我出一版室内草稿',
  '帮我安排第一站，再看看第二天来不来得及','不要改第一天，第二天改到十点',
  '先比较一下，然后把第二天改到十点','帮我生成草稿','帮我把午饭挪到一点',
  '先比较下再帮我换到第二天','走不动了，帮我改成室内的','主要是想把晚饭改早一点']){
  assert.equal(isPreviewOnly(text),false,text);
  assert.equal(canSaveBackup(text),false,text);
 }
 const plan={request:{date:'2026-12-22',startTime:'08:30'}};
 assert.match(knownDepartureReply('几点出发',plan,{label:'已确认版'}),/^已确认版 .*08:30/);
});

test('查询、转述、否定和普通清单不授权保存，明确指定备选可用',()=>{
 for(const text of [
  '给第一站备个咖啡馆只是举个例子','给第一站备个咖啡馆，够吗？','附近有好咖啡吗','第一站有什么备选？','给第一站找个备选看看',
  '可以给第一站备个咖啡店吗','如果给第一站备个咖啡店呢',
  '“给第一站备一个咖啡店”是什么意思','给第一站备一个咖啡店，先别保存',
  '别给第一站备个咖啡馆','你刚才给第一站备了一家什么店',
  '给我准备一份行李清单','给我备个行李箱','行程太赶，给我看看备选','好','',
  '给第一站备个咖啡馆，还是第二站吧','我刚才说过，给第一站备个咖啡馆',
  '我不让你给第一站备一个','想知道给第一站备一个有哪些用'
 ])assert.equal(canSaveBackup(text),false,text);
 for(const text of ['给第一站备一个咖啡馆','第一站，备家餐馆','帮我给第 2 站添加一个备选',
  '把这家存为第2站的备选','给花影咖啡备一处','给第一站和第二站各备一个',
  '只想看看上午，顺便给下午备一个咖啡馆']){
  assert.equal(canSaveBackup(text),true,text);
 }
});

function fixture(text,overrides={}){
 const [origin,p1,p2,place]=samplePlaces;
 const date='2026-12-22',day={date,startTime:'09:00',endTime:'19:00',items:[p1,p2]};
 const plan={request:{origin,date,startTime:day.startTime,endTime:day.endTime},
  version:1,workspace:{days:[day],pool:[]},stops:[p1,p2].map(place=>({date,place}))};
 const session={history:[{role:'user',text:'给第一站备一家餐馆'},{role:'assistant',text:'好'},{role:'user',text}],
  candidates:{[place.id]:place},context:['少步行'],proposal:{id:'旧草稿'},lockedIds:[]};
 const tools=createTravelTools({plan,session,provider:{},onEvent(){},
  previewOnly:isPreviewOnly(text),allowBackup:canSaveBackup(text),
  commitBackup:({index,place})=>Object.assign(plan,putBackup(plan,index,place)),...overrides});
 const add=station=>tools.save_backup.execute({station,placeId:place.id});
 return {tools,plan,session,add};
}

test('只读轮不覆盖已有会话偏好和草稿，备选授权不跨轮，默认关闭',()=>{
 const {tools,session}=fixture('给第一站备一家餐厅，等等，先别存',{allowBackup:true});
 assert.ok(tools.preview_itinerary&&tools.read_plan);
 for(const name of ['save_backup','propose_itinerary','remember_context'])assert.equal(tools[name],undefined);
 assert.deepEqual(session.context,['少步行']);
 assert.deepEqual(session.proposal,{id:'旧草稿'});
 const normal=fixture('这天怎么安排').tools;
 assert.ok(normal.propose_itinerary&&normal.remember_context);
 assert.equal(normal.save_backup,undefined);
 assert.equal(fixture('给第一站备个咖啡馆',{allowBackup:undefined}).tools.save_backup,undefined);
});

test('用户指定站号不可写入其他站，第一站、数字、站名和多站均可执行',async()=>{
 const one=fixture('给第一站备一个咖啡馆');
 assert.match((await one.add('2')).error,/站号/);
 assert.equal(one.plan.version,1);
 assert.equal((await one.add('第一站')).saved,true);
 assert.equal(one.plan.version,2);
 const named=fixture('给树下咖啡备一个咖啡馆，顺便帮我看看第一站');
 assert.match((await named.add('1')).error,/站号/);
 assert.match((await named.add('咖啡')).error,/多站/);
 assert.equal(named.plan.version,1);
 assert.equal((await named.add('树下咖啡')).saved,true);
 const multi=fixture('给第一站和第 2 站各备一个室内的');
 for(const station of ['1','第 二 站'])assert.equal((await multi.add(station)).saved,true);
 assert.equal(Object.keys(multi.plan.backups).length,2);
 const listed=fixture('第一站，第二站各备一个室内的');
 for(const station of ['首站','第二个目的点'])assert.equal((await listed.add(station)).saved,true);
});
