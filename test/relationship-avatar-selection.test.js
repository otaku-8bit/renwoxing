import * as uiKit from '../public/navigation.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// Exercise the actual delegated click handler in an isolated DOM. No user data
// is read or written; draft inspection checks what the subsequent save sends.
function setup(){
 const handlers={},preview={innerHTML:''},message={textContent:''},submit={disabled:false},group={hidden:true},count={disabled:true};
 const buttons=['friend','group'].map(icon=>({dataset:{icon},attrs:{},setAttribute(k,v){this.attrs[k]=v;}}));
 const area={innerHTML:'',querySelector:s=>({'[type=submit]':submit,'[data-group-field]':group,'[name=count]':count}[s]),querySelectorAll:s=>s==='[data-icon]'?buttons:[]};
 const document={getElementById:id=>({'relationships-area':area,'rel-avatar-preview':preview,'rel-message':message}[id]),addEventListener:(name,fn)=>{if(!handlers[name])handlers[name]=fn;}};
 const CONTACT_TYPES=[{icon:'friend',kind:'person',relation:'朋友',label:'朋友'},{icon:'group',kind:'group',relation:'群体',label:'群体'}];
 const source=fs.readFileSync(new URL('../public/relationships.js',import.meta.url),'utf8').replace(/^import .*;\n/gm,'').replace(/export \{art,avatar\};/,'').replace(/export (async )?function/g,(_,a)=>`${a||''}function`);
 const ctx=vm.createContext({...uiKit,document,CONTACT_TYPES,structuredClone});
 vm.runInContext(source+'\nthis.start=edit;this.read=()=>({draft,uploadVersion,uploading});this.startUpload=()=>{uploading=true;uploadVersion++;};',ctx);
 ctx.start({id:'old',name:'朋友',icon:'friend',kind:'person',avatar:'data:image/webp;base64,abc',memories:[]});
 const click=(action,icon)=>handlers.click({target:{closest:()=>({dataset:{rel:action,icon}})}});
 return {ctx,click,preview,message,submit,group,count,buttons};
}

test('selecting the same or another relation preserves an existing uploaded avatar',()=>{
 const h=setup();h.click('icon','friend');assert.equal(h.ctx.read().draft.avatar,'data:image/webp;base64,abc');
 h.click('icon','group');assert.equal(h.ctx.read().draft.avatar,'data:image/webp;base64,abc');
 assert.equal(h.ctx.read().draft.kind,'group');assert.equal(h.ctx.read().draft.relation,'群体');
 assert.equal(h.group.hidden,false);assert.equal(h.count.disabled,false);assert.match(h.preview.innerHTML,/<img/);
 h.click('reset-avatar');assert.equal(h.ctx.read().draft.avatar,'');assert.doesNotMatch(h.preview.innerHTML,/<img/);
});

test('changing relation does not cancel an in-progress upload, but explicit reset does',()=>{
 const h=setup();h.ctx.startUpload();h.submit.disabled=true;h.message.textContent='正在处理图片…';
 const version=h.ctx.read().uploadVersion;h.click('icon','group');
 assert.equal(h.ctx.read().uploadVersion,version);assert.equal(h.ctx.read().uploading,true);assert.equal(h.submit.disabled,true);
 h.click('reset-avatar');assert.equal(h.ctx.read().uploadVersion,version+1);assert.equal(h.ctx.read().uploading,false);
 assert.equal(h.submit.disabled,false);assert.equal(h.message.textContent,'');
});
