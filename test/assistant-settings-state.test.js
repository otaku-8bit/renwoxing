import * as uiKit from '../public/navigation.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync(new URL('../public/assistant.js',import.meta.url),'utf8');
function settingsFixture(fetchSettings){
 const nodes=new Map(),handlers=new Map();
 const dialog={
  open:false,innerHTML:'',classList:{toggle(){}},setAttribute(){},showModal(){this.open=true;},
  addEventListener(type,cb){handlers.set(type,cb);},
  querySelector(selector){return nodes.get(selector)||null;},
 };
 const status={textContent:'',classList:{toggle(){}}};
 nodes.set('.ai-status',status);
 const context=vm.createContext({...uiKit,document:{createElement:()=>dialog,body:{append(){}}},clearTimeout});
 vm.runInContext(source.replace(/^import .+;$/gm,'').replace(/^export function /gm, 'function '),context);
 const api=async route=>{
  assert.equal(route,'/api/agent/settings');
  return fetchSettings();
 };
 const assistant=context.createAssistant({api});
 return {assistant,dialog,handlers,status};
}
const configured={
 provider:'deepseek',baseURL:'https://configured.example/v1',model:'travel-custom',configured:{apiKey:true},
 providers:[{id:'deepseek',name:'DeepSeek',baseURL:'https://catalogue.example',models:['catalogue-model'],hint:''}]
};
test('配置页使用当前服务保存的地址和模型，重复点当前服务商保留未提交的表单',async()=>{
 const {assistant,dialog,handlers}=settingsFixture(()=>configured);await assistant.settings();
 assert.match(dialog.innerHTML,/value="travel-custom"/);assert.match(dialog.innerHTML,/value="https:\/\/configured\.example\/v1"/);
 const slot={innerHTML:'正在编辑的字段'};
 const button={dataset:{aiProvider:'deepseek'},hasAttribute:key=>key==='data-ai-provider',getAttribute:()=>'true',closest:()=>({querySelector:()=>slot})};
 await handlers.get('click')({target:{closest:()=>button}});assert.equal(slot.innerHTML,'正在编辑的字段');
});
test('关闭时配置刚读回，即使浏览器还未派发 close 事件也不会再次打开',async()=>{
 let release;const {assistant,dialog}=settingsFixture(()=>new Promise(resolve=>release=resolve));
 const opening=assistant.settings();dialog.open=false;
 release(configured);await opening;assert.equal(dialog.open,false);
});
test('配置读取失败后原地重试，成功后恢复原表单',async()=>{
 let first=true;const {assistant,dialog,handlers,status}=settingsFixture(()=>{if(first){first=false;throw Error('暂时离线');}return configured;});
 await assistant.settings();assert.match(dialog.innerHTML,/data-ai-retry-settings/);assert.equal(status.textContent,'暂时离线');
 await handlers.get('click')({target:{closest:()=>({hasAttribute:key=>key==='data-ai-retry-settings'})}});
 assert.match(dialog.innerHTML,/class="ai-settings"/);
});
