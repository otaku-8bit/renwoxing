import test from 'node:test';
import assert from 'node:assert/strict';
import {homePostcard,bindPostcard} from '../public/home-postcard.js';

const today='2026-12-24',next={id:'plan',city:'广州'},draft={id:'draft',status:'draft',hasDraftContent:true,poolCount:2};
const select=(params={})=>homePostcard({today,items:[],api:async()=>{throw Error('未读取');},...params});

test('空白与草稿分开，已启程票的旧修改不抢占，未确认内容不改原票',async()=>{
 assert.equal((await select({items:[{...draft,hasDraftContent:false}]})).action,'ask');
 assert.equal((await select({items:[{...next,hasPendingEdit:true,runTouched:true}]})).action,'ask');
 const chosen=await select({items:[draft],next});
 assert.equal(chosen.id,draft.id);assert.match(chosen.note,/2 处待安排/);
 const pending=await select({items:[{...next,hasPendingEdit:true}],next});
 assert.equal(pending.go,'接着安排');
});

test('明日只在真实待办存在时看清单，首页不暴露准备内容',async()=>{
 for(const packed of [true,false]){
  const c=await select({next,tomorrow:true,items:[draft],api:async()=>({items:[{name:'秘密',packed}]})});
  assert.equal(c.action,packed?'edit':'packing');
  assert.doesNotMatch(JSON.stringify(c),/秘密/);
 }
 assert.equal((await select({next,tomorrow:true})).action,'edit');
});

test('当天优先到旅途，抵达后不提前越站，路线未知不编时间',async()=>{
 const entry={id:'today'},items=[entry,next,draft];
 assert.equal((await select({items,entry,next,tomorrow:true})).id,entry.id);
 for(const arrived of [true,false]){
  const c=await select({items,entry,running:entry,api:async()=>({run:{status:'active',cursor:0,arrived},plan:{stops:[{place:{name:'省博'}},{place:{name:'公园'}}]}})});
  assert.equal(c.note,(arrived?'本站':'下一站')+' · 省博');
 }
 assert.equal((await select({entry,running:entry})).note,'正在路上');
});

test('回程只看当天真实自动足迹，写过或移除不再邀请，不带正文',async()=>{
 const items=[{id:'past',status:'ended',date:today}];
 const day={day:today,tripId:'past',version:0,automatic:true,trail:[{name:'私密地点'}],parts:[{value:'私人感受'}]};
 for(const note of [day,{...day,version:1},{...day,trail:[]},{...day,day:'2026-12-21'},null]){
  const c=await select({items,api:async()=>({items:note?[note]:[]})});
  assert.equal(c.action,note===day?'diary':'ask');
  assert.doesNotMatch(JSON.stringify(c),/私密地点|私人感受/);
 }
});

test('先前迟到的清单读取不能覆盖新首页，点按只触发当前入口',async()=>{
 let release,clicked,press;
 const button={dataset:{},querySelector:()=>({}),addEventListener:(_,fn)=>{press=fn}};
 const update=bindPostcard(button,{edit:c=>{clicked=c.id}});
 const first=update({items:[],next,tomorrow:true,api:()=>new Promise(r=>{release=r})});
 await update({items:[draft]});
 release({items:[{packed:false}]});await first;
 await press({stopPropagation(){}});
 assert.equal(clicked,draft.id);assert.equal(button.disabled,false);
});

import {printDay,firstPlace,diaryPhotos,anniversary} from '../public/home-postcard.js';
test('行程实景限今天与明天，同日首站无图不偷换后一站',()=>{
 const tomorrow='2026-12-25',ctx={today,next,tomorrow:true,nextDate:tomorrow};
 assert.equal(printDay({id:next.id,action:'packing'},ctx),tomorrow);
 assert.equal(printDay({action:'journey'},ctx),today);
 assert.equal(printDay({action:'journey'},{...ctx,running:true}),'');
 assert.equal(printDay({action:'edit',id:next.id},{...ctx,tomorrow:false}),'');
 const a={name:'海岸'},b={name:'咖啡',photo:'elsewhere'};
 assert.equal(firstPlace([{date:today,place:b},{date:tomorrow,place:a},{date:tomorrow,place:b}],tomorrow),a);
 assert.equal(firstPlace([{date:today,place:b}],tomorrow),undefined);
});
test('往年同日逐图授权，删除、撤回、日期不符或同图不同篇均不展示',()=>{
 const id='/api/media/12345678-1111-1111-1111-0123456789ab';
 const src={id:'one',day:'2025-12-24',cover:id,name:'隐私',parts:[{type:'image',src:id,value:'私密'},{type:'image',src:'https://example.com/pic'}]};
 const list=diaryPhotos([src]),allow=[{id,noteId:'one'}];
 assert.equal(list.length,1);assert.doesNotMatch(JSON.stringify(list),/私密|隐私/);
 assert.equal(anniversary(list,allow,today),list[0]);
 for(const [items,prefs,day] of [[[],allow,today],[list,[],today],[list,allow,src.day],[list,allow,'2026-12-23'],[diaryPhotos([{...src,id:'other'}]),allow,today]])assert.equal(anniversary(items,prefs,day),undefined);
});
