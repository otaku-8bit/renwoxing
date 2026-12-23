import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {cityKey} from '../lib/stamps.js';

const source=fs.readFileSync(new URL('../public/inspiration-shelf.js',import.meta.url),'utf8')
 .replace(/^import .*;\n/gm,'').replace(/export /g,'');
const inspiration=fs.readFileSync(new URL('../public/inspiration.js',import.meta.url),'utf8');
const card={placeId:'POI-1',name:'南园',city:'广州'};
const button=()=>({dataset:{svName:'南园'},classList:{add(){},remove(){},toggle(){}},setAttribute(k,v){this[k]=v;},removeAttribute(){}});

function setup(){
 let rows=[{...card,id:'first'}],nextRead,reads=0;const methods=[],warnings=[];
 const fetch=async(url,opts)=>{
  const method=opts?.method||'GET';methods.push(method);
  const payload=()=>({wall:structuredClone(rows),packs:[]});
  if(method==='GET'){
   reads++;
   if(nextRead){const result=nextRead;nextRead=null;return await result;}
  }else if(method==='DELETE')rows=rows.filter(p=>p.id!==url.split('/').at(-1));
  else if(method==='POST')rows.push({...JSON.parse(opts.body).cards[0],id:'again'});
  return {ok:true,json:async()=>payload()};
 };
 const ctx=vm.createContext({fetch,EventTarget,CustomEvent,cityKey,toast:msg=>warnings.push(msg),document:{body:{dataset:{view:'inspiration'}}},state:{},render(){}});
 vm.runInContext(source+"\nthis.shelfCollected=shelfCollected;",ctx);
 const apply=inspiration.slice(inspiration.indexOf("shelfChanges.addEventListener('change'"),inspiration.indexOf('let toastTimer'));
 const drop=inspiration.slice(inspiration.indexOf('async function drop('),inspiration.indexOf("shelfChanges.addEventListener('change'"));
 vm.runInContext(apply+drop,ctx);
 return {ctx,methods,reads:()=>reads,delayRead:p=>{nextRead=p;},rows:()=>rows};
}

test('印记读过后从灵感移除，返回印记一次点击就重新加入，同步灵感列表',async()=>{
 const h=setup();await h.ctx.ensureShelf();
 assert.equal(h.ctx.shelfCollected(card),true);
 await h.ctx.drop('/api/inspiration/first','');
 assert.equal(h.ctx.shelfCollected(card),false);
 const mark=button();await h.ctx.toggleShelf(mark,card);
 assert.deepEqual(h.methods,['GET','DELETE','POST']);
 assert.deepEqual(h.rows().map(p=>p.id),['again']);
 assert.equal(h.ctx.state.wall[0].id,'again');
 assert.equal(mark['aria-pressed'],'true');
});

test('较早的读请求晚于删除才返回时，已删除的收藏不会复活',async()=>{
 const h=setup();const old=await h.ctx.ensureShelf();
 let release;
 h.delayRead(new Promise(done=>{release=()=>done({ok:true,json:async()=>old});}));
 const pending=h.ctx.ensureShelf({refresh:true});
 await h.ctx.drop('/api/inspiration/first','');
 release();const result=await pending;
 assert.equal(result.wall.length,0);assert.equal(h.ctx.shelfCollected(card),false);
});

test('印记首次读取尚未完成时点击，先认出现有卡再取消收藏',async()=>{
 const h=setup();let release;
 h.delayRead(new Promise(done=>{release=()=>done({ok:true,json:async()=>({wall:[{...card,id:'first'}],packs:[]})});}));
 const reading=h.ctx.ensureShelf(),mark=button(),write=h.ctx.toggleShelf(mark,card);
 release();await Promise.all([reading,write]);
 assert.deepEqual(h.methods,['GET','DELETE']);assert.equal(mark['aria-pressed'],'false');
});
