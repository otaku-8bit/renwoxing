import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {requestDeviceLocation,bindDeviceLocation} from '../public/device-location.js';
function sdk(result,status='complete'){
 const state={};return {state,A:{plugin(name,cb){state.plugin=name;cb();},Geolocation:class{constructor(options){state.options=options;}getCurrentPosition(cb){cb(status,result);}}}};
}
test('device location uses opt-in H5 with map conversion, no IP fallback or automatic zoom',async()=>{
 const {A,state}=sdk({position:{lng:113.32,lat:23.12},accuracy:35,location_type:'html5'});
 const result=await requestDeviceLocation(A,{secure:true});assert.deepEqual(result,{location:[113.32,23.12],accuracy:35});
 assert.equal(state.plugin,'AMap.Geolocation');assert.equal(state.options.noIpLocate,3);assert.equal(state.options.GeoLocationFirst,true);assert.equal(state.options.convert,true);assert.equal(state.options.zoomToAccuracy,false);assert.equal(state.options.panToLocation,false);
});
test('device location explains denied, unavailable, timeout and insecure context',async()=>{
 for(const [code,pattern] of [[1,/权限/],[2,/系统定位服务/],[3,/超时/]])await assert.rejects(()=>requestDeviceLocation(sdk({code},'error').A,{secure:true}),pattern);
 await assert.rejects(()=>requestDeviceLocation(null,{secure:false}),/HTTPS/);
 await assert.rejects(()=>requestDeviceLocation(null,{secure:true}),/尚未就绪/);
 await assert.rejects(()=>requestDeviceLocation({plugin(){}},{secure:true,timeout:5}),/超时/);
});
test('device location never presents IP estimate or malformed coordinates as current location',async()=>{
 await assert.rejects(()=>requestDeviceLocation(sdk({position:{lng:113,lat:23},location_type:'ip'}).A,{secure:true}),/网络位置/);
 for(const position of [{lng:NaN,lat:23},{lng:113,lat:91},{}])await assert.rejects(()=>requestDeviceLocation(sdk({position}).A,{secure:true}),/无法获取/);
 const result=await requestDeviceLocation(sdk({position:{getLng:()=>113,getLat:()=>23}}).A,{secure:true});assert.equal(result.accuracy,null);
});
function controls(locate){
 const button={innerHTML:'当前位置',disabled:false,attributes:{},addEventListener(name,fn){this[name]=fn;},setAttribute(k,v){this.attributes[k]=v;},removeAttribute(k){delete this.attributes[k];}},status={textContent:''};
 const map={added:[],pan:[],removed:[],add(items){this.added.push(items);},remove(items){this.removed.push(items);},panTo(loc){this.pan.push(loc);}};
 const A={Marker:class{constructor(options){this.options=options;}},Circle:class{constructor(options){this.options=options;}},Pixel:class{}};
 let active=true;const control=bindDeviceLocation({button,status,getMap:()=>map,getAMap:()=>A,locate,isActive:()=>active});
 return {control,button,status,map,setActive:v=>active=v};
}
test('location control only requests on click and marks uncertainty without changing zoom or origin',async()=>{
 let calls=0;const h=controls(async()=>{calls++;return {location:[113,23],accuracy:1300};});
 assert.equal(calls,0);await h.button.click();assert.equal(calls,1);assert.deepEqual(h.map.pan,[[113,23]]);assert.equal(h.map.added[0].length,2);assert.match(h.status.textContent,/较粗略/);assert.match(h.status.textContent,/出发点保持不变/);assert.equal(h.button.disabled,false);
 h.control.reset();assert.equal(h.map.removed.length,1);assert.equal(h.status.textContent,'');
});
test('location control prevents duplicate requests and drops results after navigation/reset',async()=>{
 let resolve,calls=0;const h=controls(()=>{calls++;return new Promise(r=>resolve=r);});
 const pending=h.button.click();await h.button.click();assert.equal(calls,1);assert.equal(h.button.disabled,true);
 h.control.reset();resolve({location:[113,23],accuracy:20});await pending;assert.equal(h.map.pan.length,0);assert.equal(h.button.disabled,false);
 const pending2=h.button.click();h.setActive(false);resolve({location:[113,23],accuracy:20});await pending2;assert.equal(h.map.pan.length,0);
});
test('location failure keeps the map intact and leaves manual search usable',async()=>{
 const h=controls(async()=>{throw Error('定位权限未开启');});await h.button.click();assert.equal(h.status.textContent,'定位权限未开启');assert.equal(h.button.disabled,false);assert.equal(h.map.pan.length,0);
});

async function nativeAdapter(plugin){
 const source=fs.readFileSync(new URL('../public/native-boot.js',import.meta.url),'utf8')
  .replace("await import('@capacitor/geolocation')",'({ Geolocation: plugin })');
 const ctx=vm.createContext({plugin,URLSearchParams,navigator:{},location:{search:''}});
 await vm.runInContext(source+'\nwireGeolocation();',ctx);
 return ctx.navigator.geolocation;
}
const nextTurn=()=>new Promise(resolve=>setImmediate(resolve));

test('cancelled native location permission checks never prompt or start tracking',async()=>{
 let resolvePermission,prompts=0,watches=0;
 const geo=await nativeAdapter({
  checkPermissions:()=>new Promise(resolve=>{resolvePermission=resolve;}),
  requestPermissions:async()=>{prompts++;return {location:'granted'};},
  watchPosition:async()=>{watches++;return 'native';}
 });
 const handle=geo.watchPosition(()=>{});geo.clearWatch(handle);
 resolvePermission({location:'prompt'});await nextTurn();
 assert.equal(prompts,0);assert.equal(watches,0);
});

test('native subscriptions can be cancelled before or after receiving the plugin id',async()=>{
 let register,deliver,fixes=0;
 const cleared=[];
 const geo=await nativeAdapter({checkPermissions:async()=>({location:'granted'}),
  watchPosition:(options,callback)=>{deliver=callback;return new Promise(resolve=>{register=resolve;});},
  clearWatch:async({id})=>cleared.push(id)});
 const early=geo.watchPosition(()=>fixes++);await nextTurn();
 geo.clearWatch(early);deliver({coords:{latitude:1,longitude:2}});
 register('early-id');await nextTurn();assert.deepEqual(cleared,['early-id']);assert.equal(fixes,0);
 const active=geo.watchPosition(()=>fixes++);await nextTurn();
 assert.notEqual(early,active);
 register('active-id');await nextTurn();deliver({coords:{latitude:1,longitude:2}});assert.equal(fixes,1);
 geo.clearWatch(active);geo.clearWatch(active);deliver({coords:{latitude:1,longitude:2}});
 assert.deepEqual(cleared,['early-id','active-id']);assert.equal(fixes,1);
});
