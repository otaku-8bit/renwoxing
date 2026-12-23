import {createOpenAICompatible} from '@ai-sdk/openai-compatible';
import {providerOf,providerFromBaseURL,hostOf} from './providers.js';

/* 谁开了「深度思考」不是看地址，而是看选的是哪一家 ——
   地址可以被用户改（自定义），服务商目录才是准的。老配置没有 provider 字段，
   按地址认回来；认不出来的地址就当作没有这个开关（不确定的参数不能乱发）。 */
export function providerIdOf(config){return config?.provider||providerFromBaseURL(config?.baseURL)||'custom';}

export function thinkingKindOf(config){
 const provider=providerOf(providerIdOf(config));
 /* 自定义地址：只有确定是 DeepSeek 时才发这个参数，其余一律不发 ——
    对陌生的兼容接口多发一个顶层字段，轻则被忽略，重则 400。 */
 if(provider.id==='custom')return hostOf(config?.baseURL).endsWith('.deepseek.com')?'thinking':null;
 return provider.thinking||null;
}

export function supportsDeepThinking(config){return Boolean(thinkingKindOf(config));}

export function configForTurn(config,deepThinking=false){
 if(deepThinking&&!supportsDeepThinking(config))throw Error('当前模型服务尚未配置深度思考');
 const kind=thinkingKindOf(config),provider=providerOf(providerIdOf(config));
 /* 有的家靠换模型表达「想得更久」（DeepSeek），有的家只加一个参数（千问）——
   目录里 thinkingModel 为空就是后者，模型名原样不动。 */
 const model=deepThinking&&provider.thinkingModel?provider.thinkingModel:config.model;
 return {...config,model,deepThinking};
}

export function modelSettings(config,{probe=false}={}){
 const kind=thinkingKindOf(config),thinking=!probe&&config.deepThinking===true;
 const maxOutputTokens=probe?128:thinking?8192:3000;
 if(kind==='thinking')return {providerOptions:{configuredModel:{thinking:{type:thinking?'enabled':'disabled'},...(thinking&&config.reasoningEffort?{reasoningEffort:config.reasoningEffort}:{})}},maxOutputTokens};
 if(kind==='enable')return {providerOptions:{configuredModel:{enable_thinking:thinking}},maxOutputTokens};
 return {maxOutputTokens};
}

export function createConfiguredModel(config){return createOpenAICompatible({name:'configured-model',baseURL:config.baseURL,apiKey:config.apiKey}).chatModel(config.model);}
