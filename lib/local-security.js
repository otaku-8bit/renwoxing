import { env as processEnv } from '#runtime';
// This is a loopback-only, single-user app. Reject DNS rebinding and browser
// requests initiated by other sites before any local data or paid API is used.
export function localRequestAllowed(req,{shell=false}={}){
 const host=String(req.headers.host||'');
 if(!/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/.test(host))return false;
 const site=req.headers['sec-fetch-site'];
 if(site&&!['same-origin','none'].includes(site)){
  // 编辑器的内置预览把页面放在 iframe 里，浏览器会标 cross-site。
  // 只放行页面外壳与静态资源的读取，/api 数据接口仍然一律拒绝。
  const readOnly=req.method==='GET'||req.method==='HEAD';
  if(!(shell&&readOnly&&site==='cross-site'))return false;
 }
 const origin=req.headers.origin;
 return !origin||origin===`http://${host}`;
}
export function redactMapSecrets(value,env=processEnv){
 let result=String(value);
 for(const secret of [env.AMAP_WEB_KEY,env.AMAP_JS_SECURITY_CODE].filter(Boolean))result=result.split(secret).join('[redacted]');
 return result;
}
export function mapProxyTarget(url,env=processEnv){
 const suffix=url.pathname.slice('/_AMapService'.length);
 if(!/^\/(v3|v4|v5)\/[a-zA-Z0-9/_-]+$/.test(suffix)||url.search.length>8000)throw Error('地图请求无效');
 const target=new URL((suffix==='/v4/map/styles'?'https://webapi.amap.com':'https://restapi.amap.com')+suffix);
 target.search=url.search;
 for(const callback of target.searchParams.getAll('callback'))if(!/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/.test(callback))throw Error('地图回调格式无效');
 // Caller credentials can never select a different account or replace our code.
 target.searchParams.set('key',env.AMAP_JS_KEY);
 target.searchParams.set('jscode',env.AMAP_JS_SECURITY_CODE);
 return target;
}
