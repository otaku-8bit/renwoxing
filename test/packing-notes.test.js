import test from 'node:test';
import assert from 'node:assert/strict';

async function fixture(t,packingItems=[]) {
  const elements=new Map(), listeners=new Map(), storage=new Map();
  const dialog={
    setAttribute(){}, addEventListener(name,callback){listeners.set(name,callback);},
    querySelector(name){
      if(!elements.has(name))elements.set(name,{hidden:true,dataset:{}});
      return elements.get(name);
    },
    showModal(){this.open=true;}, close(){this.open=false;}
  };
  const doc={createElement:()=>dialog,body:{append(){}},addEventListener(){}};
  const oldDocument=Object.getOwnPropertyDescriptor(globalThis,'document');
  const oldStorage=Object.getOwnPropertyDescriptor(globalThis,'sessionStorage');
  Object.defineProperty(globalThis,'document',{configurable:true,value:doc});
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{
    getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)
  }});
  t.after(()=>{
    if(oldDocument)Object.defineProperty(globalThis,'document',oldDocument);else delete globalThis.document;
    if(oldStorage)Object.defineProperty(globalThis,'sessionStorage',oldStorage);else delete globalThis.sessionStorage;
  });
  const dates=['2026-12-21','2026-12-22'];
  const plans=Object.fromEntries(['a','b'].map(id=>[id,{id,version:1,request:{},workspace:{days:dates.map(date=>({date,note:''}))}}]));
  const updates=[],adopted=[],packingWrites=[];
  let hold=null, fail=false;
  const api=async(url,options)=>{
    const [, , ,id,action]=url.split('/'),plan=plans[id];
    if(action==='packing'){
      if(options?.body){
        const value=JSON.parse(options.body);
        packingWrites.push(value);
        const target=packingItems.find(row=>row.id===value.id);
        if(target)Object.assign(target,value);
        else packingItems.push({...value,id:'new-'+packingWrites.length});
      }
      return {items:structuredClone(packingItems)};
    }
    if(!action)return structuredClone(plan);
    const edit=JSON.parse(options.body);
    updates.push([id,edit.version]);
    if(hold){const waiting=hold;hold=null;await waiting;}
    if(fail||edit.version!==plan.version)throw Error('路线已更新');
    const notes={...edit.noteUpdates,[edit.date]:edit.value.note};
    for(const day of plan.workspace.days)if(Object.hasOwn(notes,day.date))day.note=notes[day.date];
    plan.version++;
    return structuredClone(plan);
  };
  const {createPacking}=await import('../public/packing.js');
  const packing=createPacking({api,onPlanChange:next=>adopted.push(next.id)});
  const open=id=>packing.open(structuredClone(plans[id]),plans[id].workspace);
  const type=(i,value)=>listeners.get('input')({target:{dataset:{memoText:dates[i]},value}});
  const retry=()=>listeners.get('click')({target:{closest:()=>({dataset:{},hasAttribute:key=>key==='data-memo-save'})}});
  return {plans,updates,adopted,storage,packing,open,type,retry,listeners,dialog,packingWrites,block:p=>{hold=p;},setFail:v=>{fail=v;}};
}
const settled=()=>new Promise(resolve=>setImmediate(resolve));

test('连续写两天后立即关闭，两个日期以同一版工作台一起保存',async t=>{
  const f=await fixture(t);
  f.open('a');f.type(0,'第一天带票');f.type(1,'第二天集合');f.packing.close();
  await settled();
  assert.deepEqual(f.plans.a.workspace.days.map(day=>day.note),['第一天带票','第二天集合']);
  assert.deepEqual(f.updates,[['a',1]]);
  assert.equal(f.storage.size,0);
});

test('保存中再改第一天并切到另一趟，同一天最终值和另一个计划互不覆盖',async t=>{
  const f=await fixture(t);let release;
  f.open('a');f.type(0,'旧稿');
  f.block(new Promise(resolve=>{release=resolve;}));f.packing.close();
  f.open('a');f.type(0,'最新');f.type(1,'集合');f.open('b');
  f.type(0,'另一趟');f.packing.close();await settled();release();await settled();
  assert.deepEqual(f.plans.a.workspace.days.map(day=>day.note),['最新','集合']);
  assert.equal(f.plans.b.workspace.days[0].note,'另一趟');
  assert.deepEqual(f.updates,[['a',1],['b',1],['a',2]]);
  assert.deepEqual(f.adopted,['b']);
});

test('失败时保留两个待存日期，明确重试会读取最新版再保存',async t=>{
  const f=await fixture(t);
  f.open('a');f.type(0,'票');f.type(1,'集合');f.setFail(true);f.packing.close();await settled();
  assert.equal(f.storage.size,1);
  f.plans.a.version=3;f.setFail(false);f.open('a');await f.retry();await settled();
  assert.deepEqual(f.plans.a.workspace.days.map(day=>day.note),['票','集合']);
  assert.deepEqual(f.updates,[['a',1],['a',3]]);
  assert.equal(f.storage.size,0);
});

test('重试时另一窗口删了一天，仍保存保留日并留下被删日期的文字',async t=>{
  const f=await fixture(t);
  f.open('a');f.type(0,'保留日的车票');f.type(1,'移除日的地址');
  f.plans.a.workspace.days.pop();f.plans.a.version++;
  f.packing.close();await settled();
  await f.retry();await settled();
  assert.equal(f.plans.a.workspace.days[0].note,'保留日的车票');
  assert.deepEqual(JSON.parse(f.storage.get('packing-day-notes:a')).drafts,{'2026-12-22':'移除日的地址'});
});

test('出发复核分开显示已装好与本次进度，跳过无写入，部分复核仅补记新增项',async t=>{
  const items=[
    {id:'a',date:null,name:'身份证',packed:true},
    {id:'b',date:null,name:'相机',packed:false},
    {id:'c',date:'2026-12-21',name:'当天备注',memo:true,packed:true},
    {id:'d',date:'2026-12-22',name:'当天备注',memo:true,packed:false}
  ];
  const f=await fixture(t,items);
  let entered=0;
  const start=async()=>{
    f.packing.open(f.plans.a,f.plans.a.workspace,{gate:{onGo:()=>entered++}});
    await settled();
  };
  const change=(dataset,checked=true)=>f.listeners.get('change')({target:{dataset,checked,matches:()=>false}});
  const click=name=>f.listeners.get('click')({target:{closest:()=>({dataset:{},hasAttribute:key=>key===name})}});
  const foot=()=>f.dialog.querySelector('.wb-pack-foot').innerHTML;
  await start();
  assert.equal((await f.packing.summary()).packed,2);
  assert.match(foot(),/本次已复核 0 \/ 4/);
  change({packPacked:'b'});
  assert.match(foot(),/本次已复核 1 \/ 4/);
  click('data-pack-later');await settled();
  assert.equal(entered,0);
  assert.equal(f.packingWrites.length,0);
  await start();click('data-pack-go');await settled();
  assert.equal(entered,1);
  assert.equal(f.packingWrites.length,0);
  await start();change({memoPacked:'2026-12-21'});change({memoPacked:'2026-12-21'},false);
  change({packPacked:'b'});change({memoPacked:'2026-12-22'});
  click('data-pack-go');await settled();
  assert.deepEqual(f.packingWrites.map(({id,packed})=>[id,packed]),[['b',true],['d',true]]);
  await start();
  assert.equal((await f.packing.summary()).packed,4);assert.match(foot(),/本次已复核 0 \/ 4/);
  click('data-pack-go');await settled();
  assert.equal(f.packingWrites.length,2);
  f.open('a');change({packPacked:'a'},false);await settled();
  assert.equal(f.packingWrites.at(-1).packed,false,'普通清单仍可明确取消');
});
