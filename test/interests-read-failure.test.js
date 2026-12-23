import {uiIcon} from '../public/navigation.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function harness() {
 const els=new Map(), events={}, requests=[]; let fail=true,release; let delayWrite=false;
 const element=()=>({hidden:false,disabled:false,textContent:'',innerHTML:'',dataset:{},classList:{toggle(){}},setAttribute(){},querySelectorAll(){return [];}});
 const dialog={...element(),open:false,isConnected:true,querySelector(s){if(!els.has(s))els.set(s,element());return els.get(s);},addEventListener(type,fn){events[type]=fn;},showModal(){this.open=true;},close(){this.open=false;}};
 const groups=[{key:'eat',label:'吃',items:[{id:'tea',label:'茶'}]},{key:'play',label:'逛',items:[{id:'walk',label:'步行'}]}];
 const ctx=vm.createContext({uiIcon,INTEREST_GROUPS:groups,document:{createElement:()=>dialog,body:{append(){}},dispatchEvent(){}},window:{},localStorage:{getItem(){return null;},setItem(){}},location:{search:''},URLSearchParams,CustomEvent:class{},fetch:async (url,options)=>{
  requests.push({url,options});if(!options)return fail?{ok:false}:{ok:true,json:async()=>({interests:{eat:['tea'],play:['walk']}})};
  if(delayWrite)await new Promise(resolve=>{release=resolve;});
  return {ok:true,json:async()=>JSON.parse(options.body)};
 }});
 const source=fs.readFileSync(new URL('../public/interests.js',import.meta.url),'utf8').replace(/^import .*;\n/gm,'').replace(/export /g,'');
 vm.runInContext(source+'\nthis.openInterests=openInterests;this.loadInterests=loadInterests;',ctx);
 const click=key=>events.click({target:{closest:s=>s===`[${key}]`?{}:null}});
 return {ctx,els,dialog,requests,click,recover(){fail=false;},delay(){delayWrite=true;},release(){release();}};
}

test('failed read never permits saving empty preferences and retry restores the stored values',async()=>{
 const h=harness();await h.ctx.openInterests();
 assert.equal(h.els.get('[data-int-save]').disabled,true);
 assert.match(h.els.get('[data-int-error]').textContent,/读不到/);
 assert.equal(h.els.get('[data-int-retry]').hidden,false);
 h.click('data-int-save');assert.equal(h.requests.filter(r=>r.options?.method==='PUT').length,0);
 h.recover();h.click('data-int-retry');await new Promise(resolve=>setImmediate(resolve));
 assert.equal(h.els.get('[data-int-save]').disabled,false);
 h.click('data-int-save');await new Promise(resolve=>setImmediate(resolve));
 const put=h.requests.find(r=>r.options?.method==='PUT');assert.deepEqual(JSON.parse(put.options.body).interests,{eat:['tea'],play:['walk']});
});

test('non-editor consumers can continue without preferences without caching the failed read',async()=>{
 const h=harness();assert.deepEqual(JSON.parse(JSON.stringify(await h.ctx.loadInterests())),{eat:[],play:[]});
 h.recover();assert.deepEqual(JSON.parse(JSON.stringify(await h.ctx.loadInterests())),{eat:['tea'],play:['walk']});
 assert.equal(h.requests.length,2);
});


test('a pending preference save does not close a reopened editor or replace its draft',async()=>{
 const h=harness();h.recover();await h.ctx.openInterests();h.delay();h.click('data-int-save');
 h.click('data-int-close');const next=h.ctx.openInterests();assert.equal(h.dialog.open,true);
 h.release();await next;assert.equal(h.dialog.open,true);assert.equal(h.els.get('[data-int-save]').disabled,false);
 assert.equal(h.els.get('.int-groups').inert,false);assert.equal(h.els.get('[data-int-save]').textContent,'保存偏好 · 2');
});
