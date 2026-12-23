import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync(new URL('../public/personal.js',import.meta.url),'utf8');
const cover=source.slice(source.indexOf('async function setStampCover('),source.indexOf('/* 个人页那一条和印记整页'));
const city={key:'gz',name:'广州',cover:'photo-1'};

function fixture(){
  let resolve,reject;
  const request=new Promise((yes,no)=>{resolve=yes;reject=no;});
  const tip={textContent:''},body={scrollTop:120};
  const classes=()=>({toggle(key,value){this[key]=value;}});
  const picker={dataset:{svCover:'photo-1'},classList:classes(),setAttribute(key,value){this[key]=value;}};
  const view={open:true,querySelector:s=>s==='.sv-cover-tip'?tip:body,querySelectorAll:()=>[picker],
    set innerHTML(_){assert.fail('Changing a cover must preserve focus, open details and scroll in the existing DOM');}};
  const art={classList:classes(),innerHTML:''};
  const cachedCity={...city,cover:null};
  const ctx=vm.createContext({savingCovers:new Set(),stampViewKey:'gz',stampView:view,stampsCache:{cities:[cachedCity]},
    document:{activeElement:picker,querySelectorAll:()=>[{dataset:{stampCity:city.name},querySelector:()=>art}]},
    apiSend:()=>request,stampArt:c=>c.cover});
  vm.runInContext(cover+'\nthis.save=setStampCover',ctx);
  return {ctx,save:()=>ctx.save('photo-1'),body,picker,tip,art,cachedCity,resolve,reject};
}

test('saving a cover updates the wall and selection in place without moving the reader',async()=>{
  const h=fixture(),pending=h.save();
  h.body.scrollTop=275;h.resolve({cities:[city]});await pending;
  assert.equal(h.body.scrollTop,275);assert.equal(h.ctx.document.activeElement,h.picker);
  assert.equal(h.art.innerHTML,'photo-1');assert.equal(h.picker['aria-pressed'],'true');
  assert.equal(h.cachedCity.cover,'photo-1');
});

test('a failed cover save keeps the current sheet and provides a retryable error',async()=>{
  const h=fixture(),pending=h.save();h.reject(new Error('图片暂时不可用'));await pending;
  assert.equal(h.body.scrollTop,120);assert.equal(h.tip.textContent,'图片暂时不可用');assert.equal(h.ctx.savingCovers.size,0);
});

test('an earlier cover response updates only its own city after the reader has changed cities',async()=>{
  const h=fixture(),pending=h.save();h.ctx.stampViewKey='xa';h.tip.textContent='';
  h.resolve({cities:[city]});await pending;
  assert.equal(h.art.innerHTML,'photo-1');assert.equal(h.tip.textContent,'');assert.equal(h.picker['aria-pressed'],undefined);
});

test('首次盖章按城市记忆，重播当前墙不会清除其他城市',()=>{
 const source=fs.readFileSync(new URL('../public/personal.js',import.meta.url),'utf8');
 const from=source.indexOf('const sealTimers='),to=source.indexOf('/* ============================================================',from);
 const seen=new Set(['广州','厦门']);
 const card=name=>({dataset:{stampCity:name},classList:{add(){},remove(){}},style:{setProperty(){},removeProperty(){}}});
 const cards=['广州','西安'].map(card),grid={querySelectorAll:()=>cards};
 const ctx=vm.createContext({readSeen:()=>new Set(seen),writeSeen:values=>{seen.clear();for(const value of values)seen.add(value);},
   clearTimeout(){},setTimeout(){return 1;},requestAnimationFrame:fn=>fn()});
 vm.runInContext(source.slice(from,to)+'\nthis.play=playSeals;',ctx);
 ctx.play(false,grid);assert.deepEqual([...seen],['广州','厦门','西安']);
 ctx.play(true,grid);assert.deepEqual([...seen],['广州','厦门','西安']);
});
