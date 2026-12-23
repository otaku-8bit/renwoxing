import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {splitAcross} from '../lib/day-split.js';

// Run the actual handler with a deliberately failing second day. The fake
// service is isolated and never touches the user's database or network.
const source=fs.readFileSync(new URL('../public/inspiration.js',import.meta.url),'utf8');
const start=source.indexOf('async function landDays(planId, picked) {');
const handler=source.slice(start,source.indexOf('\n/* 落地之后',start));
function fixture({commitSecond=false,failRead=false,duplicate=false,aiBatch=false}={}){
 const dates=['2026-12-03','2026-12-05'];
 const cards=['a','b','c','d'].map(id=>({id,name:id,location:[1,2]}));
 if(duplicate){cards[0].placeId='same';cards[1].placeId='same';}
 const plan={version:1,workspace:{pool:[],days:dates.map(date=>({date,items:[]}))}};
 const note={textContent:''},buttons=[{disabled:false},{disabled:true}],box={querySelector:()=>note,querySelectorAll:()=>buttons,close(){this.closed=true;}};
 const kept=[],state={liked:[...cards.map(c=>c.id),...(aiBatch?['other']:[])],planBatch:aiBatch?[...cards]:null},book=()=>({seen:new Set(cards.map(c=>c.id)),kept:cards.length,stop:'',asked:true});
 let reads=0,posts=0;
 const ctx=vm.createContext({document:{querySelector:()=>box},dayCards:()=>Array.isArray(state.planBatch)?state.planBatch:cards.filter(c=>state.liked.includes(c.id)),dayPlace:x=>x.placeId?{...x,id:x.placeId}:x,
  fetchPlan:async()=>{reads++;if(failRead&&reads>1)throw Error('offline');return structuredClone(plan);},
  addBatch:async(_id,date,batch)=>{posts++;const add=()=>{const items=plan.workspace.days.find(d=>d.date===date).items;for(const item of batch)if(!plan.workspace.days.some(d=>d.items.some(existing=>existing.id===item.id)))items.push(item);};
   if(posts===2){if(commitSecond)add();throw Error('连接中断');}add();plan.version++;return structuredClone(plan);},
  splitAcross,DAY_ROOM:12,state,likedCache:new Map(cards.map(c=>[c.id,c])),deckLocal:book(),deckOnline:book(),
  mountInspiration:()=>kept.push(...cards.filter(card=>!state.liked.includes(card.id)).map(card=>card.placeId || card.id)),paintDay(){},paintDayLead(){},paintCalSplit(){},render(){},rememberDay(){},toast(){},md:x=>x.slice(5),
  window:{dispatchEvent(){}},CustomEvent:class{},Set,Map,Math});
 vm.runInContext('let dayLanding=false;'+handler+'\nthis.land=landDays;',ctx);
 return {land:()=>ctx.land('trip',dates),state,plan,note,buttons,box,kept};
}

test('a later failure preserves unadded places and reports the day already committed',async()=>{
 const h=fixture();await h.land();
 assert.deepEqual(h.state.liked,['c','d']);assert.deepEqual(h.kept,['a','b']);
 assert.match(h.note.textContent,/已在行程中：12-03 2处/);assert.match(h.note.textContent,/尚未加入的地点仍保留/);
 assert.equal(h.box.closed,undefined);assert.deepEqual(h.buttons.map(b=>b.disabled),[false,true]);
});
test('retry after a partial failure adds only the remaining places',async()=>{
 const h=fixture();await h.land();await h.land();
 const ids=h.plan.workspace.days.flatMap(day=>day.items.map(item=>item.id));
 assert.deepEqual(ids,['a','b','c','d']);assert.equal(new Set(ids).size,4);
 assert.deepEqual(h.state.liked,[]);assert.equal(h.box.closed,true);
});
test('a batch containing the same place twice confirms and clears only one card',async()=>{
 const h=fixture({duplicate:true});await h.land();
 assert.deepEqual(h.state.liked,['b','c','d']);assert.deepEqual(h.kept,['same']);
 assert.match(h.note.textContent,/12-03 1处/);
});
test('an exhausted AI batch never falls back to unrelated liked places',async()=>{
 const h=fixture({commitSecond:true,aiBatch:true});await h.land();
 assert.deepEqual(h.state.planBatch,[]);assert.deepEqual(h.state.liked,['other']);
 const expression=source.match(/const dayCards = \(\) => \(([^;]+)\);/)[0];
 const ctx=vm.createContext({state:h.state,likedCards:()=>[{id:'other'}]});
 vm.runInContext(expression+'\nthis.cards=dayCards;',ctx);
 assert.equal(ctx.cards().length,0);
});
test('a lost response is reconciled against the server before reporting results',async()=>{
 const h=fixture({commitSecond:true});await h.land();
 assert.deepEqual(h.state.liked,[]);assert.deepEqual(h.kept,['a','b','c','d']);
 assert.match(h.note.textContent,/12-05 2处/);assert.match(h.note.textContent,/均已加入/);
});
test('an uncheckable result keeps uncertain places and asks the user to inspect the trip',async()=>{
 const h=fixture({commitSecond:true,failRead:true});await h.land();
 assert.deepEqual(h.state.liked,['c','d']);assert.deepEqual(h.kept,['a','b']);
 assert.match(h.note.textContent,/无法确认/);assert.match(h.note.textContent,/查看行程再重试/);
});
