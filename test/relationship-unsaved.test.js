import * as uiKit from '../public/navigation.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function setup(profile={}){
 const events={},form={values:new Map()},submit={disabled:false},preview={innerHTML:''};let confirmCount=0,allow=false;
 const area={innerHTML:'',querySelectorAll:()=>[],querySelector:s=>s==='#rel-form'?form:s==='[type=submit]'?submit:s==='[data-group-field]'?{hidden:false}:s==='[name=count]'?{disabled:false}:null};
 const document={getElementById:id=>id==='rel-avatar-preview'?preview:area,addEventListener:(type,fn)=>{(events[type]||=[]).push(fn);},dispatchEvent(){}};
 const CONTACT_TYPES=[{icon:'friend',kind:'person',relation:'朋友',label:'朋友'},{icon:'group',kind:'group',relation:'群体',label:'群体'}];
 const source=fs.readFileSync(new URL('../public/relationships.js',import.meta.url),'utf8').replace(/^import .*;\n/gm,'').replace(/export \{art,avatar\};/,'').replace(/export (async )?function/g,(_,a)=>`${a||''}function`);
 const ctx=vm.createContext({...uiKit,document,CONTACT_TYPES,structuredClone,CustomEvent:class{},FormData:class{constructor(form){return form.values;}},window:{confirm(){confirmCount++;return allow;}}});
 vm.runInContext(source+'\nthis.openEditor=edit;this.setAvatar=v=>{draft.avatar=v;};this.setUploading=v=>{uploading=v;};',ctx);
 ctx.openEditor(profile);
 for(const key of ['name','likes','avoid','description'])form.values.set(key,String(profile[key]??''));
 if(profile.familiarity)form.values.set('description',[profile.description,profile.familiarity].filter(Boolean).join('\n\n'));
 if(profile.icon==='group')form.values.set('count',String(profile.count??''));
 const click=(action,icon)=>events.click[0]({target:{closest:()=>({dataset:{rel:action,icon}})}});
 return {area,form,ctx,click,allow(){allow=true;},confirms:()=>confirmCount};
}
test('unchanged normalized legacy notes exit without a prompt',()=>{
 const h=setup({name:'甲',icon:'friend',description:'旧事',familiarity:'常见面'});h.click('cancel');
 assert.equal(h.confirms(),0);assert.match(h.area.innerHTML,/关系档案/);
});
test('each edited text field or group count requests confirmation and keeps input on refusal',()=>{
 for(const field of ['name','likes','avoid','description','count']){
  const h=setup({name:'甲',icon:'group',count:3,description:'旧事'});h.form.values.set(field,'修改');const html=h.area.innerHTML;
  h.click('cancel');assert.equal(h.confirms(),1,field);assert.equal(h.area.innerHTML,html);assert.equal(h.form.values.get(field),'修改');
  h.allow();h.click('cancel');assert.equal(h.confirms(),2);assert.match(h.area.innerHTML,/关系档案/);
 }
});
test('changes to relationship or avatar and in-flight upload are protected',()=>{
 for(const change of ['icon','avatar','upload']){
  const h=setup({name:'甲',icon:'friend'});
  if(change==='icon')h.click('icon','group');else if(change==='avatar')h.ctx.setAvatar('data:image/example');else h.ctx.setUploading(true);
  const html=h.area.innerHTML;h.click('cancel');assert.equal(h.confirms(),1,change);assert.equal(h.area.innerHTML,html);
 }
});

test('全局返回沿用表单取消确认，确认离开或未改动时不会再次询问',()=>{
 const h=setup({name:'旧名',icon:'friend'});
 h.form.values.set('name','新的名字');
 assert.equal(h.ctx.leaveRelationshipEditor(),false);
 assert.equal(h.form.values.get('name'),'新的名字');
 h.allow();assert.equal(h.ctx.leaveRelationshipEditor(),true);
 assert.equal(h.ctx.leaveRelationshipEditor(),true);assert.equal(h.confirms(),2);
 const unchanged=setup({name:'旧名',icon:'friend'});
 assert.equal(unchanged.ctx.leaveRelationshipEditor(),true);assert.equal(unchanged.confirms(),0);
});
