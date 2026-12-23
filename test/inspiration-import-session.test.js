import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../public/inspiration.js',import.meta.url),'utf8');
function section(first, last) {
  return source.slice(source.indexOf(first), source.indexOf(last,source.indexOf(first)));
}

test('a dismissed or edited import cannot erase the new draft, reopen review, or release a newer request',async()=>{
  const field={value:'https://example.test/a'}, button={disabled:false,textContent:'读一读'};
  const replies=[],reviews=[],messages=[];
  const form={querySelector:selector=>selector==='[data-insp-url]'?field:null};
  const ctx=vm.createContext({AbortController,readBox:()=>form,bubbleSay:text=>messages.push(text),paintCands(){},syncVerb(){},closeReader(){},syncDraft(){},
    resultStep:data=>reviews.push(data),fetch:()=>new Promise(resolve=>replies.push(data=>resolve({ok:true,json:async()=>data}))),
  });
  vm.runInContext('let readerRequest=null;'+section('function beginReaderRequest','function closeReview')+section('async function readLink','/* 只核勾中的')+'this.cancel=cancelReaderRequest;this.read=readLink;',ctx);
  const first=ctx.read(button);
  ctx.cancel();field.value='https://example.test/b';
  const second=ctx.read(button);
  replies[0]({cards:[{name:'旧地点'}]});
  await first;
  assert.equal(field.value,'https://example.test/b');
  assert.equal(button.disabled,true);
  assert.deepEqual(reviews,[]);
  replies[1]({cards:[{name:'新地点'}]});
  await second;
  assert.equal(reviews[0].cards[0].name,'新地点');
  assert.equal(field.value,'https://example.test/b');
  assert.equal(button.disabled,false);
});

test('确认保存后才清原文。未连接、查找失败和确实未匹配分别回执',async()=>{
  for (const [map,geoError,expected] of [[false,'',/尚未连接高德/],[true,'请求超时',/尚未核实/],[true,'',/本次高德查询未匹配/]]) {
    let checked = 0, receipt, cleared;
    const error={},button={textContent:'保存地点'},close={disabled:false};
    const box={open:true,querySelector:s=>s==='.insp-dialog-error'?error:s==='[data-insp-close]'?close:button,querySelectorAll:()=>[button],close(){this.open=false;}};
    const ctx=vm.createContext({AbortController,services:{map},state:{parsed:{cards:[{name:'书店'}]},picked:new Set([0]),reviewText:'原文'},dialog:()=>box,
      groundPicked:async()=>{checked++;return [{name:'书店',geoError}];},changeShelf:async()=>({saved:1}),
      clearReaderDraft:text=>{cleared=text;},toast:text=>{receipt=text;}});
    vm.runInContext('let reviewSave=null;'+section('async function save(mode)','/* ---------- 投递')+'this.save=save;',ctx);
    await ctx.save('split');
    assert.equal(checked,Number(map));assert.equal(cleared,'原文');assert.match(receipt,expected);
  }
});

test('an import cancelled while confirming coordinates never writes it to the shelf',async()=>{
  let resolveGround,writes=0;
  const error={},button={textContent:'保存地点'},close={disabled:false};
  const box={open:true,querySelector:s=>s==='.insp-dialog-error'?error:s==='[data-insp-close]'?close:button,querySelectorAll:()=>[button],close(){this.open=false;}};
  const ctx=vm.createContext({AbortController,services:{map:true},state:{parsed:{cards:[{name:'书店'}]},picked:new Set([0])},dialog:()=>box,
    groundPicked:()=>new Promise(r=>{resolveGround=r;}),changeShelf:async()=>{writes++;return {saved:1};},toast(){}});
  vm.runInContext('let reviewSave=null;'+section('function closeReview','function openReader')+section('async function save(mode)','/* ---------- 投递')+'this.save=save;this.dismiss=closeReview;',ctx);
  const pending=ctx.save('split');
  ctx.dismiss(box);resolveGround([{name:'书店',placeId:'a'}]);
  await pending;
  assert.equal(writes,0);assert.equal(box.open,false);assert.equal(button.disabled,false);
});

test('服务状态只保留开关。地图未连接或离开灵感页，都不继续检索', async () => {
  const online = {status:'idle',items:[],city:'广州'}, body = {dataset:{view:'inspiration'}};
  let requests = 0, reply;
  const ctx = vm.createContext({
    online, document:{body}, state:{source:'online'}, renderOnline(){},
    onlineUnavailable(){ online.status = 'unavailable'; }, loadOnline(){ requests++; },
    fetch: () => new Promise(resolve => { reply = value => resolve({ok:true,json:async()=>value}); })
  });
  vm.runInContext(section('let services = null', 'function serviceHint') +
    section('const onlineInView', 'function nextBatch') +
    'this.enter=ensureOnline;this.refresh=()=>checkServices(true);this.status=()=>services;', ctx);
  const offline = ctx.enter();
  reply({ready:true,configured:{amapWebKey:false},unrelated:'不缓存'});
  await offline;
  assert.deepEqual({...ctx.status()}, {map:false,model:true});
  assert.equal(online.status,'unavailable');
  assert.equal(requests,0);
  const checking = ctx.refresh();
  const pending = ctx.enter();
  body.dataset.view = 'diary';
  reply({ready:false,configured:{amapWebKey:true}});
  await Promise.all([checking,pending]);
  assert.equal(requests,0);
  body.dataset.view = 'inspiration';
  await ctx.enter();
  assert.equal(requests,1);
});
