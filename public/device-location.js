import {uiIcon} from './navigation.js';
// Device location is explicitly requested, temporary, and never a trip origin.
import {wgsToGcj} from './coord.js';
export function locationError(error){
 const message=String(error?.message||error?.info||'');
 if(error?.code===1||/denied|permission|权限/i.test(message))return '定位权限未开启。请允许当前浏览器和系统的定位权限，然后重试；也可以手动搜索位置。';
 if(error?.code===3||/timeout|time out|超时/i.test(message))return '定位超时。请检查网络和系统定位服务后重试；也可以手动搜索位置。';
 return '暂时无法获取当前位置。请检查系统定位服务；内置浏览器不支持时，可在 Safari 或 Chrome 打开本页面，或手动搜索位置。';
}
/* 浏览器/手机壳自己的定位。高德的定位插件要的是 JS 专用的那把 Key，
   只填一把 Web 服务 Key 时它必然回 error —— 那时换这条路，按钮才不会形同虚设。
   在壳里（https://localhost）也算安全上下文，Capacitor 会接管同一个 API。 */
export function nativeLocation({timeout=15000}={}){
 return new Promise((resolve,reject)=>{
  const geo=globalThis.navigator?.geolocation;
  if(!geo||typeof geo.getCurrentPosition!=='function')return reject(Error(locationError()));
  const timer=setTimeout(()=>reject(Error(locationError({code:3}))),timeout);
  const done=f=>{clearTimeout(timer);f();};
  try{
   geo.getCurrentPosition(
    (pos)=>{done(()=>{
     const coords=pos?.coords||{};
     const raw=[Number(coords.longitude),Number(coords.latitude)];
     if(raw.some((n,i)=>!Number.isFinite(n)||Math.abs(n)>(i?90:180)))return reject(Error(locationError()));
     /* 这条路拿到的是 GPS 原始坐标（WGS84），高德那条（convert:true）拿到的是 GCJ-02。
       不在这里统一，同一个「当前位置」会随用的是哪条路而差四五百米。 */
     const location=wgsToGcj(raw);
     if(!location||location.some(n=>!Number.isFinite(n)))return reject(Error(locationError()));
     const rawAcc=Number(coords.accuracy),accuracy=Number.isFinite(rawAcc)&&rawAcc>0?rawAcc:null;
     resolve({location,accuracy});
    });},
    (err)=>{done(()=>reject(Error(locationError(err))));},
    {enableHighAccuracy:true,timeout:Math.max(1000,timeout-2000),maximumAge:0}
   );
  }catch{done(()=>reject(Error(locationError())));}
 });
}
export function requestDeviceLocation(A,{secure=globalThis.isSecureContext,timeout=15000}={}){
 if(!secure)return Promise.reject(Error('当前位置需要 HTTPS 或本机 localhost 页面，请使用安全地址访问。'));
 if(!A?.plugin)return Promise.reject(Error('地图尚未就绪，请等待地图加载后重试。'));
 const viaPlugin=new Promise((resolve,reject)=>{
  let settled=false;
  const finish=(error,value)=>{if(settled)return;settled=true;clearTimeout(timer);error?reject(error):resolve(value);};
  const timer=setTimeout(()=>finish(Error(locationError({code:3}))),timeout);
  try{A.plugin('AMap.Geolocation',()=>{
   if(settled)return;
   try{
    const locator=new A.Geolocation({enableHighAccuracy:true,GeoLocationFirst:true,noIpLocate:3,convert:true,timeout:12000,maximumAge:0,showButton:false,showMarker:false,showCircle:false,panToLocation:false,zoomToAccuracy:false,needAddress:false});
    locator.getCurrentPosition((status,result)=>{
     if(settled)return;
     if(status!=='complete')return finish(Error(locationError(result)));
     if(/ip/i.test(String(result?.location_type||'')))return finish(Error('仅获得网络位置，无法确认你的实际位置。请开启设备定位或手动搜索。'));
     const location=[Number(result?.position?.lng??result?.position?.getLng?.()),Number(result?.position?.lat??result?.position?.getLat?.())];
     if(location.some((n,i)=>!Number.isFinite(n)||Math.abs(n)>(i?90:180)))return finish(Error(locationError()));
     const raw=Number(result?.accuracy),accuracy=Number.isFinite(raw)&&raw>0?raw:null;
     finish(null,{location,accuracy});
    });
   }catch{finish(Error(locationError()));}
  });}catch{finish(Error(locationError()));}
 });
 /* 插件这条路失败（多半是 Key 不带定位权限）就换设备自己的定位；
    两条都不成，抛的仍是插件那句错误 —— 用户看到的提示跟原来一致。 */
 return viaPlugin.catch(error=>nativeLocation({timeout}).catch(()=>{throw error;}));
}
export const locationIcon=uiIcon('locate');
export function bindDeviceLocation({button,status,getMap,isActive=()=>true,locate=requestDeviceLocation,getAMap=()=>window.AMap,zoomTo=16,centerOn}){
 let busy=false,revision=0,overlays=[],owner;
 const label=button.innerHTML;
 function clear(){if(owner&&overlays.length)owner.remove(overlays);overlays=[];owner=null;}
 function reset(){revision++;busy=false;button.disabled=false;button.innerHTML=label;button.removeAttribute('aria-busy');status.textContent='';clear();}
 async function run(){
  if(busy)return;
  const map=getMap();if(!map){status.textContent='地图尚未就绪，请先加载真实地图，再获取当前位置。';return;}
  clear();busy=true;const token=++revision;button.disabled=true;button.setAttribute('aria-busy','true');button.textContent='定位中…';status.textContent='正在获取当前位置，请允许浏览器使用定位。';
  try{
   const result=await locate(getAMap());if(token!==revision||!isActive())return;
   const A=getAMap();owner=map;
   overlays=[new A.Marker({position:result.location,title:'当前位置',content:'<span class="device-location-dot" role="img" aria-label="当前位置"></span>',offset:new A.Pixel(-8,-8),zIndex:300})];
   if(result.accuracy)overlays.unshift(new A.Circle({center:result.location,radius:result.accuracy,strokeColor:'#356c93',strokeWeight:1,fillColor:'#356c93',fillOpacity:.12,zIndex:40}));
   map.add(overlays);
   // 「带我到脚下」：只平移不改缩放的话，看不出这个点就是你（尤其中间隔着很远时）。
   // 已经比 zoomTo 更近就不动，免得把用户自己的视角拉远。
   // ⚠️ 必须先缩放再居中：缩放是绕「容器中心」放大的，目标点不在中心时，后缩放会把它甩出去（实测偏出 2 倍偏移）。
   const targetZoom=Number.isFinite(zoomTo)&&typeof map.getZoom==='function'&&typeof map.setZoom==='function'&&map.getZoom()<zoomTo?zoomTo:null;
   if(targetZoom!=null)map.setZoom(targetZoom);
   // 「跳到画面正中间」由页面决定（行程地图要避开面板，选点页的圆窗直接居中）；没给就按默认平移。
   // 第二个参数是「最终缩放」：setZoom 带过渡动画，现读 getZoom() 还是旧值，按旧值算中心会在动画结束时偏掉。
   if(typeof centerOn==='function'){try{centerOn(result.location,targetZoom);}catch{map.panTo(result.location);}}else map.panTo(result.location);
   status.textContent=(result.accuracy?`已定位 · 误差约 ${Math.round(result.accuracy)} 米${result.accuracy>1000?'，位置较粗略':''}`:'已定位 · 精度未知')+'。行程出发点保持不变。';
  }catch(e){if(token===revision&&isActive())status.textContent=e.message;}
  finally{if(token===revision){busy=false;button.disabled=false;button.innerHTML=label;button.removeAttribute('aria-busy');}}
 }
 button.addEventListener('click',run);
 return {reset};
}
