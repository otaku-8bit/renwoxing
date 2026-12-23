import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createNavigation,resolveView} from '../public/navigation.js';

const source=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const views=source.slice(source.indexOf('let footprintReturn='),source.indexOf('/* 手机边缘滑动'));
const open=source.slice(source.indexOf('async function openFootprintRecap('),source.indexOf("bindPlanBook('trips-list'"));

function fixture(api){
 const navigation=createNavigation();navigation.visit('profile');navigation.visit('relationships');
 const nodes=new Map(),callbacks={},actions=[];
 const $=id=>{
  if(!nodes.has(id))nodes.set(id,{querySelector:()=>null,addEventListener:(event,fn)=>{callbacks[id+':'+event]=fn;}});
  return nodes.get(id);
 };
 const button={dataset:{openPlan:'trip'},disabled:false,isConnected:true,focus(){actions.push('refocus');}};
 const context={navigation,resolveView,state:{view:'relationships'},api,$,window:{scrollY:310,scrollTo:({top})=>actions.push(top)},
  document:{querySelectorAll:()=>[],body:{dataset:{},classList:{toggle(){}}}},openRelationships:()=>actions.push('reload'),
  renderRun:(run,plan)=>actions.push([run.status,plan.id]),toast:message=>actions.push(message),renderPersonal(){},
  leaveRelationshipEditor:()=>true,restQuickEntry(){},unmountPlanInline(){},renderNavigation(){},updateBuilder(){},syncBackGuard(){},animateView(){}};
 vm.runInNewContext(views+'\n'+open,context);
 const click=async()=>{callbacks['relationships-area:click']({target:{closest:()=>button}});await new Promise(done=>setImmediate(done));};
 return {actions,navigation,context,button,click};
}

test('共同足迹打开对应回顾，返回仍是原档案和展开的足迹',async()=>{
 const h=fixture(async url=>url.endsWith('/entries')?{entries:{note:'记得这里'}}:{run:{status:'ended'},plan:{}});
 await h.click();
 assert.deepEqual(h.navigation.path,['profile','relationships','date']);
 assert.equal(h.context.state.entries.note,'记得这里');
 assert.ok(h.actions.some(value=>Array.isArray(value)&&value[1]==='trip'));
 h.context.showView(h.navigation.backTo(1));
 assert.deepEqual(h.navigation.path,['profile','relationships']);
 assert.deepEqual(h.actions.slice(-2),['refocus',310]);
 assert.ok(!h.actions.includes('reload'));
});

test('暂时读不到回顾时留在可重试的入口，离开档案后旧响应不跳页',async()=>{
 let fail=true,release;
 const h=fixture(async url=>{
  if(fail)throw Error('离线');
  if(url.endsWith('/entries'))return {entries:{}};
  return new Promise(resolve=>{release=()=>resolve({plan:{},run:{status:'ended'}});});
 });
 await h.click();
 assert.equal(h.context.state.view,'relationships');assert.ok(h.actions.includes('离线'));assert.equal(h.button.disabled,false);
 fail=false;await h.click();
 assert.equal(h.button.disabled,true);
 h.context.showView('profile');
 release();await new Promise(done=>setImmediate(done));
 assert.equal(h.context.state.view,'profile');assert.equal(h.button.disabled,false);
});

test('拒绝离开编辑时面包屑和系统返回均保留层级，同意时只确认一次',async()=>{
 const h=fixture(()=>{throw Error('unexpected read');});
 let dirty=true,allow=false,questions=0;
 const ctx=h.context;
 ctx.leaveRelationshipEditor=()=>{
  if(!dirty)return true;
  questions++;
  if(!allow)return false;
  dirty=false;return true;
 };
 Object.assign(ctx,{entryBusy:false,contextSwitchBusy:false,pickBusy:false,directTimeBusy:false,workbench:{isBusy:()=>false}});
 const begin=source.indexOf('async function returnToLevel(');
 vm.runInNewContext(source.slice(begin,source.indexOf("$('page-back').addEventListener",begin)),ctx);
 await ctx.returnToLevel(0);
 assert.equal(ctx.state.view,'relationships');assert.deepEqual(h.navigation.path,['profile','relationships']);
 allow=true;await ctx.returnToLevel(0);
 assert.equal(ctx.state.view,'profile');assert.deepEqual(h.navigation.path,['profile']);assert.equal(questions,2);
});
