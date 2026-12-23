import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const requestStart = source.indexOf('async function collectBuilderRequest(){');
const requestCode = source.slice(requestStart, source.indexOf('\nasync function openBuilderPanel', requestStart));
const eventStart = source.indexOf("window.addEventListener('inspiration-day-request'");
const eventCode = source.slice(eventStart, source.indexOf('\n/* 灵感页把那一批卡落进', eventStart));

function fixture({city = '广州', cards = [{name:'公园',city:'广州'}], error = '', editing = false} = {}) {
 const old = {province:{name:'浙江省',adcode:'33'},city:{name:'杭州市',adcode:'3301'},district:{name:'西湖区',adcode:'330106'}};
 const controls = {province:{value:'33'},city:{value:'杭州市'},district:{value:'330106'},'max-distance':{value:'10'},'builder-status':{textContent:''}};
 const builder={cityOnly:'',companions:[],busy:false};
 const state={view:editing?'edit':'plan',origin:null,plan:{request:{region:{district:{adcode:'330106'}}}}};
 let handler, created, view, panel, cleared=0, ensured=0;
 const ctx=vm.createContext({builder,state,draftRequest:null,regionVersion:0,inspirationDayPending:null,
  window:{addEventListener:(_,fn)=>{handler=fn;}},document:{body:{dataset:{}}},
  $:id=>controls[id],currentRegion:()=>old,
  cityKey:s=>String(s||'').replace(/市$/,''),cityOfBatch:items=>{const cities=[...new Set(items.map(x=>x.city).filter(Boolean))];return cities.length===1?cities[0]:'';},
  resetPlanDraft(){builder.cityOnly='';state.origin=null;},adoptCards(){},dateCalendar:{set(){}},
  setRegionOptions(id){old[id]={name:'',adcode:''};controls[id].value='';},clearOrigin(){state.origin=null;cleared++;},
  regionReady:()=>Boolean(old.district.adcode||(state.view==='edit'&&state.plan.request.region.district.adcode)),builderDates:()=>({date:'2026-12-03'}),
  ensureRegionOrigin:async()=>{ensured++;state.origin={id:'old',approximate:true};},
  showView:value=>{view=value;},updateBuilder(){},openBuilderPanel:value=>{panel=value;},
  createItinerary:async()=>{created=await ctx.collect();if(error)throw Error(error);}
 });
 vm.runInContext(requestCode+'\nthis.collect=collectBuilderRequest;\n'+eventCode,ctx);
 return {run:()=>handler({detail:{date:'2026-12-03',city,cards}}),get created(){return created;},get view(){return view;},get panel(){return panel;},get cleared(){return cleared;},get ensured(){return ensured;},builder,controls,old};
}

test('new city uses its own city origin even with an old district selected',async()=>{
 const h=fixture();await h.run();
 assert.equal(h.created.originSelection,'city');assert.equal(h.created.city,'广州');assert.equal(h.created.region,null);
 assert.equal(h.old.district.adcode,'');assert.equal(h.ensured,0);assert.equal(h.cleared,1);
});
test('same city may reuse the existing district',async()=>{
 const h=fixture({city:'杭州',cards:[{name:'湖',city:'杭州'}]});await h.run();
 assert.equal(h.created.originSelection,'region');assert.equal(h.created.region.district.adcode,'330106');assert.equal(h.ensured,1);assert.equal(h.cleared,0);
});
test('unknown or mixed city asks for an origin instead of using old district',async()=>{
 const h=fixture({city:'',cards:[{name:'湖',city:'杭州'},{name:'公园',city:'广州'}]});await h.run();
 assert.equal(h.created,undefined);assert.equal(h.panel,'places');assert.equal(h.old.district.adcode,'');
});
test('an old itinerary region cannot silently satisfy a mixed-city draft while editing',async()=>{
 const h=fixture({editing:true,city:'',cards:[{name:'湖',city:'杭州'},{name:'公园',city:'广州'}]});await h.run();
 assert.equal(h.created,undefined);assert.equal(h.panel,'places');assert.equal(h.old.district.adcode,'');
});
test('only missing coordinates opens origin selection; other errors preserve the city draft',async()=>{
 const noCoordinates=fixture({error:'广州这几处都没有坐标，选一次从哪儿出发'});await noCoordinates.run();
 assert.equal(noCoordinates.panel,'places');assert.equal(noCoordinates.builder.cityOnly,'');
 const network=fixture({error:'网络连接失败，请重试'});await network.run();
 assert.equal(network.panel,undefined);assert.equal(network.view,'plan');assert.equal(network.builder.cityOnly,'广州');
 assert.equal(network.controls['builder-status'].textContent,'网络连接失败，请重试');
});
