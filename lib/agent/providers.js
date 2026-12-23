/* 国内能直接用的几家大模型服务商。
 *
 * 它们共同点比想象中多：都是 OpenAI 兼容协议 ——
 *   POST {baseURL}/chat/completions   Authorization: Bearer <key>
 * 所以模型层（lib/agent/model.js）一行都不用分叉，差别只有三处：
 *   1. 接口地址（各家固定，用户不该自己拼）
 *   2. 模型名（各家的叫法不同，且会随版本变 —— 只能给候选，必须允许手填）
 *   3. 「深度思考」怎么开（有的多一个参数，有的要换模型）
 *
 * thinking 的取值：
 *   'thinking'     请求体加 thinking:{type:'enabled'|'disabled'}   —— DeepSeek 实测可用
 *   'enable'       请求体加 enable_thinking:true                    —— 通义千问的兼容模式
 *   null           没有这个开关，只能用不同的模型名                  —— Kimi
 */
export const PROVIDERS=[
 {id:'deepseek',name:'DeepSeek',baseURL:'https://api.deepseek.com',
  models:['deepseek-flash','deepseek-v4-pro','deepseek-chat','deepseek-reasoner'],
  /* 原来的「深度思考」就是靠这一家实现的：同一个地址，换模型 + 加 thinking 参数。 */
  thinking:'thinking',thinkingModel:'deepseek-v4-pro',
  href:'https://platform.deepseek.com/api_keys',hrefLabel:'DeepSeek 的 Key',
  hint:'地址和模型都不用改，填 Key 就能用。深度思考会切到推理模型。'},

 {id:'doubao',name:'豆包 · 火山方舟',baseURL:'https://ark.cn-beijing.volces.com/api/v3',
  models:['doubao-seed-1-6-250615','doubao-seed-1-6-flash-250615','doubao-1-5-pro-32k-250115'],
  /* 方舟的 seed 系列自带 thinking 开关；模型名带日期会更新，所以只当候选。 */
  thinking:'thinking',thinkingModel:'',
  href:'https://console.volcengine.com/ark/region:ark+cn-beijing/apiKey',hrefLabel:'方舟的 API Key',
  hint:'模型名要么填方舟里的模型 ID，要么填「推理接入点」的 ep- 开头那一串 —— 两者都能用，填错会报模型不存在。'},

 {id:'qwen',name:'通义千问 · 百炼',baseURL:'https://dashscope.aliyuncs.com/compatible-mode/v1',
  models:['qwen-plus','qwen-max','qwen-turbo','qwen3-max'],
  /* 百炼兼容模式用 enable_thinking，不是 thinking。 */
  thinking:'enable',thinkingModel:'',
  href:'https://bailian.console.aliyun.com/?tab=model#/api-key',hrefLabel:'百炼的 API Key',
  hint:'百炼的地址必须带 compatible-mode —— 那是它的 OpenAI 兼容入口，控制台首页给的那个域名用不了。'},

 {id:'kimi',name:'Kimi · 月之暗面',baseURL:'https://api.moonshot.cn/v1',
  models:['kimi-k2-0905-preview','kimi-latest','moonshot-v1-32k'],
  /* Kimi 没有思考开关，想要更深只能换模型。 */
  thinking:null,thinkingModel:'',
  href:'https://platform.moonshot.cn/console/api-keys',hrefLabel:'Kimi 的 API Key',
  hint:'Kimi 没有「深度思考」开关，想换风格就换模型名。'},

 {id:'glm',name:'智谱 GLM',baseURL:'https://open.bigmodel.cn/api/paas/v4',
  models:['glm-4.6','glm-4.5','glm-4-plus'],
  thinking:'thinking',thinkingModel:'',
  href:'https://bigmodel.cn/usercenter/proj-mgmt/apikeys',hrefLabel:'智谱的 API Key',
  hint:'地址结尾是 /v4，不要自己加 /v1 —— 智谱的版本号就是 v4。'},

 {id:'custom',name:'自定义',baseURL:'',
  models:[],thinking:null,thinkingModel:'',
  href:'',hrefLabel:'',
  hint:'任何 OpenAI 兼容接口都行：地址填到 /v1 这一层，模型名照服务商给的填。'}
];

const byId=new Map(PROVIDERS.map(p=>[p.id,p]));
export const DEFAULT_PROVIDER='deepseek';

export function providerOf(id){return byId.get(String(id||''))||byId.get(DEFAULT_PROVIDER);}

/* 老配置里没有 provider 字段（那时只有 DeepSeek 一家）：按地址认回来，
   认不出就是自定义 —— 用户当初填的是别人的地址，不能强行当成 DeepSeek。 */
export function providerFromBaseURL(baseURL){
 const host=hostOf(baseURL);
 if(!host)return '';
 if(host==='api.deepseek.com'||host.endsWith('.deepseek.com'))return 'deepseek';
 if(host.endsWith('volces.com'))return 'doubao';
 if(host.endsWith('aliyuncs.com'))return 'qwen';
 if(host.endsWith('moonshot.cn'))return 'kimi';
 if(host.endsWith('bigmodel.cn'))return 'glm';
 return 'custom';
}

export function hostOf(baseURL){try{return new URL(String(baseURL||'')).hostname.toLowerCase();}catch{return '';}}

/* 下发给设置页的目录：不带任何密钥，只带「怎么填」。
   models 只是候选，前端渲染成可自由输入的候选列表，不锁死。 */
export function providerCatalog(){
 return PROVIDERS.map(p=>({id:p.id,name:p.name,baseURL:p.baseURL,models:[...p.models],
  thinking:Boolean(p.thinking),href:p.href,hrefLabel:p.hrefLabel,hint:p.hint}));
}
