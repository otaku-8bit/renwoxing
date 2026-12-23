/* 服务商目录与「Key 跟着哪一家走」。
   这一层错了不会报错，只会变成「明明填了 Key，界面说没配置」——
   所以把地址、模型、Key 的归属关系都钉住。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {PROVIDERS,providerOf,providerFromBaseURL} from '../lib/agent/providers.js';
import {createAgentConfig} from '../lib/agent/config.js';
import {configForTurn,modelSettings,supportsDeepThinking} from '../lib/agent/model.js';

const tmp=t=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'providers-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;};

test('国内这几家都在目录里，地址都是各自的 OpenAI 兼容入口',()=>{
 const ids=PROVIDERS.map(p=>p.id);
 for(const id of ['deepseek','doubao','qwen','kimi','glm','custom'])assert.ok(ids.includes(id),'缺 '+id);
 assert.equal(providerOf('doubao').baseURL,'https://ark.cn-beijing.volces.com/api/v3');
 /* 百炼必须带 compatible-mode，少了这一段控制台给的那个域名根本不是兼容接口 */
 assert.equal(providerOf('qwen').baseURL,'https://dashscope.aliyuncs.com/compatible-mode/v1');
 assert.equal(providerOf('kimi').baseURL,'https://api.moonshot.cn/v1');
 assert.equal(providerOf('glm').baseURL,'https://open.bigmodel.cn/api/paas/v4');
 /* 认不出的地址不能硬塞给 DeepSeek —— 用户当初填的是别人家 */
 assert.equal(providerFromBaseURL('https://api.moonshot.cn/v1'),'kimi');
 assert.equal(providerFromBaseURL('https://example.com/v1'),'custom');
});

test('老配置只有一把 Key：升级后自动认到 DeepSeek 名下，不用重填',t=>{
 const dir=tmp(t);
 fs.writeFileSync(path.join(dir,'agent-settings.json'),JSON.stringify({baseURL:'https://api.deepseek.com',model:'deepseek-flash',apiKey:'sk-old'}));
 const c=createAgentConfig(dir,{});
 const pub=c.publicConfig();
 assert.equal(pub.provider,'deepseek');
 assert.equal(pub.ready,true,'老配置升级后应当直接可用');
 assert.equal(c.get().apiKey,'sk-old');
 assert.ok(!JSON.stringify(pub).includes('sk-old'),'公开配置不回显 Key');
});

test('换一家再换回来，原来的 Key 还在',t=>{
 const dir=tmp(t),c=createAgentConfig(dir,{});
 c.update({provider:'deepseek',apiKey:'sk-deep'});
 const doubao=c.update({provider:'doubao'});
 /* 地址和模型要跟着换，否则拿着 DeepSeek 的地址配方舟的 Key，报的是「模型不存在」 */
 assert.equal(doubao.baseURL,'https://ark.cn-beijing.volces.com/api/v3');
 assert.equal(doubao.model,'doubao-seed-1-6-250615');
 assert.equal(doubao.ready,false,'新的一家还没填 Key，不该装作能用了');
 assert.equal(doubao.configuredKeys.deepseek,true,'DeepSeek 那把没被动过');
 c.update({provider:'doubao',apiKey:'sk-ark'});
 assert.equal(c.publicConfig().ready,true);
 const back=c.update({provider:'deepseek'});
 assert.equal(back.ready,true,'换回来必须还能用');
 assert.equal(back.baseURL,'https://api.deepseek.com');
 assert.equal(c.get().apiKey,'sk-deep');
 assert.equal(back.configuredKeys.doubao,true);
});

test('只改 TikHub 之类的字段，不会把当前服务商认丢',t=>{
 const dir=tmp(t),c=createAgentConfig(dir,{});
 c.update({provider:'glm',baseURL:'https://open.bigmodel.cn/api/paas/v4',model:'glm-4.6',apiKey:'sk-glm'});
 c.update({tikhubKey:'tk'});
 assert.equal(c.publicConfig().provider,'glm');
 assert.equal(c.get().apiKey,'sk-glm','服务商没变，Key 就该还在');
});

test('每家的「深度思考」按各自的协议发，不确定的一律不发',()=>{
 const deepseek={provider:'deepseek',baseURL:'https://api.deepseek.com',model:'deepseek-flash',reasoningEffort:'max'};
 const doubao={provider:'doubao',baseURL:'https://ark.cn-beijing.volces.com/api/v3',model:'doubao-seed-1-6-250615'};
 const qwen={provider:'qwen',baseURL:'https://dashscope.aliyuncs.com/compatible-mode/v1',model:'qwen-plus'};
 const kimi={provider:'kimi',baseURL:'https://api.moonshot.cn/v1',model:'kimi-latest'};
 const custom={baseURL:'https://example.com/v1',model:'x'};

 assert.equal(modelSettings(configForTurn(deepseek,true)).providerOptions.configuredModel.thinking.type,'enabled');
 assert.equal(modelSettings(configForTurn(doubao,true)).providerOptions.configuredModel.thinking.type,'enabled');
 assert.equal(modelSettings(configForTurn(qwen,true)).providerOptions.configuredModel.enable_thinking,true);
 /* Kimi 没有这个开关，只能换模型 —— 点了就该说清楚，不能发一个它不认的字段 */
 assert.equal(supportsDeepThinking(kimi),false);
 assert.throws(()=>configForTurn(kimi,true),/深度思考/);
 /* 自定义地址：认不出是哪家，就一个多余字段都不发 */
 assert.equal(supportsDeepThinking(custom),false);
 assert.equal(modelSettings({...custom,deepThinking:false}).providerOptions,undefined);
 /* 关掉思考时明确告诉服务商「别思考」，而不是省略 —— 省略在 DeepSeek 上等于让它自己决定 */
 assert.equal(modelSettings(deepseek).providerOptions.configuredModel.thinking.type,'disabled');
});

test('设了不识别的服务商会直接拒绝，不会写进配置',t=>{
 const dir=tmp(t),c=createAgentConfig(dir,{});
 assert.throws(()=>c.update({provider:'openai'}),/服务商/);
});
