import * as uiKit from '../public/navigation.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function render(profile){
 const area={innerHTML:'',querySelectorAll:()=>[]};
 const document={getElementById:()=>area,addEventListener(){}};
 const CONTACT_TYPES=[{icon:'friend',kind:'person',relation:'朋友',label:'朋友'}, {icon:'group',kind:'group',relation:'群体',label:'群体'}];
 const source=fs.readFileSync(new URL('../public/relationships.js',import.meta.url),'utf8')
  .replace(/^import .*;\n/gm,'').replace(/export \{art,avatar\};/,'').replace(/export (async )?function/g,(_,a)=>`${a||''}function`);
 const ctx=vm.createContext({...uiKit,document,CONTACT_TYPES,structuredClone});
 vm.runInContext(source+'\nthis.openEditor=edit;',ctx);
 ctx.openEditor(profile);
 return area.innerHTML;
}

test('the original collapsed section keeps all three fields on the same level and preserves private history',()=>{
 const html=render({id:'1',name:'朋友',kind:'person',icon:'friend',likes:'咖啡',avoid:'太辣',description:'大学同学',familiarity:'常一起散步'});
 assert.match(html,/<details class="rel-note"><summary class="rel-note-head"><span class="rel-note-title">补充更多信息<\/span>/);
 assert.equal((html.match(/<details\b/g)||[]).length,1);
 assert.match(html,/name="likes"[^>]*>咖啡<\/textarea>/);
 assert.match(html,/name="avoid"[^>]*>太辣<\/textarea>/);
 assert.match(html,/<label class="rel-note-story"><span>关于这段关系<\/span><textarea name="description"/);
 assert.doesNotMatch(html,/<details class="rel-note-more"/);
 assert.match(html,/name="description"[^>]*>大学同学\n\n常一起散步<\/textarea>/);
 assert.doesNotMatch(html,/选了哪个形象，关系就是哪个/);
});

test('group count stays available when the group image is selected',()=>{
 const html=render({name:'同行伙伴',kind:'group',icon:'group',count:4});
 assert.match(html,/<label data-group-field >大概人数<input name="count"[^>]*value="4">/);
});

test('opening the optional section fits previously hidden multiline notes',()=>{
 const events={};
 const document={addEventListener:(type,fn)=>{events[type]=fn;}};
 const source=fs.readFileSync(new URL('../public/relationships.js',import.meta.url),'utf8')
  .replace(/^import .*;\n/gm,'').replace(/export \{art,avatar\};/,'').replace(/export (async )?function/g,(_,a)=>`${a||''}function`);
 vm.runInContext(source,vm.createContext({...uiKit,document,CONTACT_TYPES:[]}));
 const field={style:{height:'28px'},scrollHeight:84};
 events.toggle({target:{open:true,matches:()=>true,querySelectorAll:()=>[field]}});
 assert.equal(field.style.height,'84px');
});

test('saving an existing note keeps each field and preserves the private description',async()=>{
 const area={innerHTML:'',querySelectorAll:()=>[]},events={};let submitted;
 const document={getElementById:id=>id==='rel-footprint-content'?{isConnected:false}:area,
  addEventListener:(type,fn)=>{if(type==='submit')events.submit=fn;},dispatchEvent(){}};
 const CONTACT_TYPES=[{icon:'friend',kind:'person',relation:'朋友',label:'朋友'}];
 const profile={id:'1',name:'朋友',kind:'person',icon:'friend',likes:'散步',avoid:'过辣',description:'旧事',familiarity:'仍常见面',memories:[]};
 const fetch=async (url,opts)=>{
  if(opts){submitted=JSON.parse(opts.body);return {ok:true,json:async()=>submitted};}
  return {ok:true,json:async()=>({places:[]})};
 };
 const source=fs.readFileSync(new URL('../public/relationships.js',import.meta.url),'utf8')
  .replace(/^import .*;\n/gm,'').replace(/export \{art,avatar\};/,'').replace(/export (async )?function/g,(_,a)=>`${a||''}function`);
 const ctx=vm.createContext({...uiKit,document,CONTACT_TYPES,structuredClone,fetch,CustomEvent:class{},FormData:class{constructor(form){return new Map(form.values);}}});
 vm.runInContext(source+'\nthis.openEditor=edit;',ctx);ctx.openEditor(profile);
 const button={disabled:false},form={id:'rel-form',querySelector:()=>button,values:[['name','朋友'],['likes','咖啡'],['avoid','过辣'],['description','旧事\n\n仍常见面']]};
 await events.submit({target:form,preventDefault(){}});
 assert.equal(submitted.likes,'咖啡');assert.equal(submitted.avoid,'过辣');assert.equal(submitted.description,'旧事\n\n仍常见面');assert.equal(submitted.familiarity,'');
 assert.equal(button.disabled,false);
});
