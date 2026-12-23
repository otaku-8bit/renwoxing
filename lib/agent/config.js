import {supportsDeepThinking} from './model.js';
import {PROVIDERS,DEFAULT_PROVIDER,providerOf,providerFromBaseURL,providerCatalog} from './providers.js';
import {fs, path, env as processEnv} from '#runtime';
export const secretFields=['apiKey','tikhubKey','searchKey','amapWebKey','amapJsKey','amapSecurityCode'];
const envFields={provider:'AGENT_PROVIDER',apiKey:'AGENT_API_KEY',baseURL:'AGENT_BASE_URL',model:'AGENT_MODEL',reasoningEffort:'AGENT_REASONING_EFFORT',tikhubKey:'TIKHUB_API_KEY',searchKey:'TAVILY_API_KEY',amapWebKey:'AMAP_WEB_KEY',amapJsKey:'AMAP_JS_KEY',amapSecurityCode:'AMAP_JS_SECURITY_CODE'};
export function createAgentConfig(dataDir,env=processEnv){
 const file=path.join(dataDir,'agent-settings.json');let saved={};
 if(fs.existsSync(file)){fs.chmodSync(file,0o600);saved=JSON.parse(fs.readFileSync(file,'utf8'));}
 /* 环境变量只能配一家（部署脚本用的），它的「那一家」由地址认出来。 */
 const envProvider=providerFromBaseURL(env[envFields.baseURL]||'')||DEFAULT_PROVIDER;
 /* 每家一个 Key：换一家试用、再换回来，不该让人重新去后台复制一次。
     老配置只有一个 apiKey 字段 —— 第一次读到就把它记到「当时那一家」名下，
     之后 update 落盘时写进 keys。 */
 const keys={...(saved.keys||{})};
 if(!saved.keys&&saved.apiKey)keys[providerFromBaseURL(saved.baseURL||env[envFields.baseURL]||'')||DEFAULT_PROVIDER]=saved.apiKey;
 const current=()=>saved.provider||providerFromBaseURL(saved.baseURL||env[envFields.baseURL]||'')||DEFAULT_PROVIDER;
 const keyOf=p=>keys[p]||(p===envProvider?String(env[envFields.apiKey]||''):'');
 const get=()=>{
  const out={};for(const [k,e] of Object.entries(envFields))out[k]=saved[k]??env[e]??'';
  out.provider=current();out.apiKey=keyOf(out.provider);
  return out;
 };
 function sync(){const c=get();for(const k of ['amapWebKey','amapJsKey','amapSecurityCode'])env[envFields[k]]=c[k];}
 function publicConfig(){
  const c=get(),meta=providerOf(c.provider);
  return {provider:meta.id,providerName:meta.name,providers:providerCatalog(),models:[...meta.models],
   defaultBaseURL:meta.baseURL,baseURL:c.baseURL,model:c.model,
   deepThinkingAvailable:supportsDeepThinking(c),reasoningEffort:c.reasoningEffort,
   configured:Object.fromEntries(secretFields.map(k=>[k,Boolean(c[k])])),
   /* 切到别家时，设置页要能显示「这家已经存过 Key」——否则用户会以为要重填。 */
   configuredKeys:Object.fromEntries(PROVIDERS.map(p=>[p.id,Boolean(keys[p.id])])),
   ready:Boolean(c.baseURL&&c.model&&c.apiKey)};
 }
 function update(input){
  if(!input||typeof input!=='object'||Array.isArray(input)||input.clearSecrets!=null&&!Array.isArray(input.clearSecrets))throw Error('配置格式无效');
  if(input.provider!=null&&!PROVIDERS.some(p=>p.id===input.provider))throw Error('服务商无效');
  const next={...saved};
  for(const k of Object.keys(envFields)){
   if(k==='apiKey'||!Object.hasOwn(input,k))continue;
   if(typeof input[k]!=='string'||input[k].length>2000||/[\r\n]/.test(input[k]))throw Error('配置格式无效');
   const v=input[k].trim();if(secretFields.includes(k)&&!v)continue;next[k]=v;
  }
  /* 换服务商：地址和模型跟着换成本家的默认值，否则会拿着上一家的地址去请求，
     报出来的是一句看不懂的「模型不存在」。本次同时给了地址/模型的，以给的那个为准。 */
  if(Object.hasOwn(input,'provider')){
   const id=providerOf(input.provider).id,meta=providerOf(id);
   next.provider=id;
   if(id!=='custom'){
    if(!String(input.baseURL||'').trim())next.baseURL=meta.baseURL;
    if(!String(input.model||'').trim())next.model=meta.models[0]||'';
   }
  }
  const incoming=String(input.apiKey||'').trim();
  if(incoming.length>2000||/[\r\n]/.test(incoming))throw Error('配置格式无效');
  /* Key 属于「哪一家」必须和落盘后的地址一致：只改地址、没改服务商的，
     说明用户把地址换了一家 —— 这时要按新地址重新认，否则 Key 记到旧名下，
     读出来还是「未配置」（上一版就是这么把测试 8 弄挂的）。 */
  if(Object.hasOwn(input,'baseURL')&&!Object.hasOwn(input,'provider'))delete next.provider;
  /* 没改地址（比如只改 TikHub、只存 Key）时，服务商仍要按「当前实际在用的地址」算 ——
     配置文件和环境变量都可能是地址的来源，漏掉后一种会把部署脚本配的那家认丢。 */
  const target=next.provider||providerFromBaseURL(next.baseURL||env[envFields.baseURL]||'')||DEFAULT_PROVIDER;
  next.provider=target;
  if(incoming)keys[target]=incoming;
  for(const k of input.clearSecrets||[]){
   if(k==='apiKey'){delete keys[target];continue;}
   if(!secretFields.includes(k))throw Error('密钥字段无效');next[k]='';
  }
  /* 老格式的 apiKey 字段继续写着当前这一家的，方便直接看文件的人也看得懂；
     真正的多份 Key 在 keys 里。 */
  next.keys={...keys};next.apiKey=keys[target]||'';
  /* 设置页现在只留一个「高德 Key」。老配置里若还留着 JS 专用 Key + 安全密钥，
     `/api/map-config` 会优先用它们（那是给浏览器画图的），新填的那把就永远不生效 ——
     看着像「填了没用」。所以新 Key 一进来，就把那两把清成空串（不是删键：删了会
     回退到环境变量里的旧值）。 */
  if(String(input.amapWebKey||'').trim()){next.amapJsKey='';next.amapSecurityCode='';}
  if(next.baseURL){const u=new URL(next.baseURL);if(u.username||u.password||u.search||u.hash||u.protocol!=='https:'&&!(u.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(u.hostname)))throw Error('接口地址需为 HTTPS，或本机 HTTP 地址');next.baseURL=u.href.replace(/\/$/,'');}
  if(next.reasoningEffort&&!['low','high','max'].includes(next.reasoningEffort))throw Error('思考强度需为 low、high 或 max');
  const temp=file+'.tmp';fs.writeFileSync(temp,JSON.stringify(next,null,2),{mode:0o600});fs.chmodSync(temp,0o600);fs.renameSync(temp,file);saved=next;sync();return publicConfig();
 }
 sync();return {get,publicConfig,update};
}
