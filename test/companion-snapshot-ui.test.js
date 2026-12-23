import {uiIcon} from '../public/navigation.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {CONTACT_TYPES,unlistedCompanions} from '../lib/contact-types.js';

const read=name=>fs.readFileSync(new URL('../public/'+name,import.meta.url),'utf8');
const app=read('app.js'),wb=read('workbench.js');
const gone={id:'old-profile',kind:'group',name:'出行搭子'},temp={id:'temp:solo',kind:'person',name:'小林'},profile={id:'friend',icon:'friend',kind:'person',name:'小李'};
const checked=html=>[...html.matchAll(/<input\b[^>]*\bchecked\b[^>]*>/g)].map(m=>m[0]).map(tag=>/\b(?:value|data-companion)="([^"]+)"/.exec(tag)?.[1]).filter(Boolean).sort();

test('当天同行人保留已删档案、临时和当天独有的快照，同一人只显示一次',async()=>{
 const start=wb.indexOf("  if(type==='people'){",wb.indexOf('async function formFor('));
 const branch=wb.slice(start,wb.indexOf('  const p=item||{};',start));
 const days=[{date:'2030-12-03',companions:[gone,temp,profile]},{date:'2030-12-04',companions:[]}],outputs=[];
 const h={dialog:{open:true},dialogType:'people',type:'people',peopleVersion:0,date:days[0].date,target:'',
  ws:{days},plan:{request:{companions:[profile,temp]}},api:async()=>({items:[profile]}),showDialog:(_,html)=>outputs.push(html),icon:()=>'',esc:String,unlistedCompanions};
 const render=()=>vm.runInNewContext('(async()=>{'+branch+'})()',h);
 await render();
 assert.deepEqual(checked(outputs.at(-1)),[profile.id,gone.id,temp.id].sort());
 assert.equal(outputs.at(-1).match(/value="friend"/g).length,1);
 assert.ok(outputs.at(-1).includes(gone.name));
 h.date=days[1].date;await render();
 assert.deepEqual(checked(outputs.at(-1)),[]);
 assert.ok(!outputs.at(-1).includes(gone.name));
 days[1].companions=null;await render();
 assert.deepEqual(checked(outputs.at(-1)),[profile.id,temp.id].sort());
});

test('整趟行程的编辑器保留同名不同编号的同行人，并允许主动取消',()=>{
 const start=app.indexOf('function peopleGroupKey(');
 const code=app.slice(start,app.indexOf('/* 这一步选了什么',start));
 const collect=app.slice(app.indexOf('function collectPeople('),app.indexOf('function paintContactHint('));
 const builder={companions:[profile,{...gone,name:profile.name},temp],peopleItems:[profile]};
 const list={innerHTML:'',querySelectorAll:()=>[]};
 const h={uiIcon,CONTACT_TYPES,unlistedCompanions,esc:String,builder,$:()=>list};
 vm.runInNewContext(code+collect+'\npaintPeopleList();',h);
 assert.deepEqual(checked(list.innerHTML),[profile.id,gone.id,temp.id].sort());
 list.querySelector=()=>null;h.collectPeople();assert.equal(builder.companions.length,3);
 list.querySelector=()=>({checked:false});
 list.querySelectorAll=()=>[profile,temp].map(p=>({dataset:{companion:p.id,name:p.name,kind:p.kind}}));
 h.collectPeople();assert.deepEqual(Array.from(builder.companions,p=>p.id),[profile.id,temp.id]);
});
