import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const app=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const insp=fs.readFileSync(new URL('../public/inspiration.js',import.meta.url),'utf8');
const helper=app.slice(app.indexOf('function confirmedInspirationCards('),app.indexOf('\n/* 每次从主页新开一次',app.indexOf('function confirmedInspirationCards(')));
const create=app.slice(app.indexOf('async function createItinerary(){'),app.indexOf("\n$('builder-next')",app.indexOf('async function createItinerary(){')));
function fixture({items=['id1','id2','id3','id4','id5','id6'],fail=false}={}){
 const pending={cards:Array.from({length:6},(_,i)=>({key:`card${i+1}`,id:`id${i+1}`}))};
 const events=[],saved=[];
 const plan={id:'trip',request:{date:'2026-12-03'},workspace:{days:[{date:'2026-12-03',items:items.map(id=>({id}))}]}};
 const ctx=vm.createContext({planOpenVersion:0,builderVersion:0,createRetry:null,crypto:globalThis.crypto,inspirationDayPending:pending,draftRequest:null,chosenPlaces:[],builder:{planId:null},state:{plan:null},
  collectBuilderRequest:async()=>({date:'2026-12-03'}),beijingToday:()=> '2026-11-30',tripDates:()=>['2026-12-03'],
  api:async()=>{if(fail)throw Error('offline');return plan;},document:{body:{classList:{remove(){}}}},
  $:id=>id==='builder-dialog'?{open:false}:{classList:{remove(){}}},render(){},showView(){},
  sessionStorage:{setItem:(key,value)=>saved.push({key,value:JSON.parse(value)})},window:{dispatchEvent:e=>events.push(e)},
  CustomEvent:class{constructor(type,{detail}){this.type=type;this.detail=detail;}}});
 vm.runInContext(helper+'\n'+create+'\nthis.run=createItinerary;',ctx);
 return {run:ctx.run,events,saved,ctx};
}
test('creation confirms at most the initial six and remembers only dates',async()=>{
 const h=fixture();await h.run();assert.deepEqual(Array.from(h.events[0].detail.keys),['card1','card2','card3','card4','card5','card6']);
 assert.deepEqual(h.saved[0].value,{dates:['2026-12-03']});assert.equal(h.ctx.inspirationDayPending,null);
});
test('changed selections and missing workspace preserve unconfirmed cards',async()=>{
 const h=fixture({items:['id2','new-id']});await h.run();assert.deepEqual(Array.from(h.events[0].detail.keys),['card2']);
 const empty=fixture({items:[]});await empty.run();assert.equal(empty.events.length,0);
});
test('duplicate place identity removes at most one original card',async()=>{
 const ctx=vm.createContext({});vm.runInContext(helper+'\nthis.confirm=confirmedInspirationCards;',ctx);
 assert.deepEqual(Array.from(ctx.confirm({cards:[{key:'a',id:'same'},{key:'b',id:'same'}]},{workspace:{days:[{items:[{id:'same'}]}]}})),['a']);
});
test('failed creation keeps the pending cards and does not dispatch or remember',async()=>{
 const h=fixture({fail:true});await assert.rejects(h.run(),/offline/);assert.equal(h.events.length,0);assert.equal(h.saved.length,0);assert.equal(h.ctx.inspirationDayPending.cards.length,6);
});
test('confirmed AI batch removes only its selected cards and retains unrelated cards',()=>{
 const start=insp.indexOf("window.addEventListener('inspiration-new-plan-created'");
 const code=insp.slice(start,insp.indexOf('\n/* 在「想去的地方」',start));
 const cards=['a','b','other'].map(id=>({id,name:id})),state={liked:['a','b','other'],planBatch:[cards[0],cards[1]]};
 const refreshed=[],book={seen:new Set(['a','b','other']),kept:3,stop:'',asked:true};let listener;
 const ctx=vm.createContext({window:{addEventListener:(_,fn)=>listener=fn},state,likedCache:new Map(cards.map(c=>[c.id,c])),findCard:()=>null,
  deckLocal:book,deckOnline:{seen:new Set(),kept:0,stop:''},dayPlace:x=>x,mountInspiration:()=>refreshed.push([...state.liked]),paintDay(){}});
 vm.runInContext(code,ctx);listener({detail:{keys:['a']}});
 assert.deepEqual(state.liked,['b','other']);assert.deepEqual(state.planBatch.map(c=>c.id),['b']);assert.deepEqual(refreshed,[['b','other']]);assert.equal(book.kept,2);
});
test('returning to inspiration never automatically appends remaining cards, including legacy sessions',async()=>{
 const start=insp.indexOf('export async function mountShelf() {');const code=insp.slice(start,insp.indexOf('\n}',start)+2).replace('export async function','async function');
 let savedValue,landed=0;
 const ctx=vm.createContext({mountQuickEntry(){},restQuickEntry(){},ensureShelf:async()=>({wall:[],packs:[]}),apply(){},setWishShelf(){},state:{source:'local',liked:['remaining']},syncHomeCity(){},localTotal:()=>1,setSource(){},savedDay:()=>({planId:'old',dates:['2026-12-03']}),rememberDay:v=>savedValue=v,landDays:()=>landed++});
 vm.runInContext(code+'\nthis.mount=mountShelf;',ctx);await ctx.mount();
 assert.deepEqual(JSON.parse(JSON.stringify(savedValue)),{dates:['2026-12-03']});assert.equal(landed,0);
});
