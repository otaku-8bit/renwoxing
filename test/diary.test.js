import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {diaryFromRun,createDiaryStore} from '../lib/diary.js';

const id=randomUUID(),day='2026-12-20',other='2026-12-21';
const a={name:'山顶',id:'a',city:'广州'},b={name:'山顶',id:'b',city:'广州'},c={name:'旧书店',id:'c'},d={name:'未出发',id:'d'};
const plan={request:{city:'广州'},stops:[a,b,c,d].map((place,i)=>({place,date:i<2?day:other,begin:'09:00',leave:'23:00'}))};
const mark=(type,place,date,time)=>({type,place,at:date+'T'+time+':00+08:00'});
const run={events:[mark('arrive',a,day,'13:27'),mark('complete',a,day,'14:11'),mark('skip',b,day,'14:15'),mark('arrive',c,other,'09:23')]};
const journal=(name='散步')=>({at:Date.parse(day+'T14:18:00+08:00'),name,parts:[{type:'p',value:'◷ 14:18:23 路边风景。'},{type:'task',done:true,value:'买书'}],sky:0,mood:2,why:['工作','上网','休息'],font:'serif',size:20});
function fixture(t){
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 db.exec('create table date_runs(plan_id text primary key,body text);create table plans(id text primary key,body text);create table deleted_plans(id text primary key);create table stop_media(id text primary key,place_id text,plan_id text,mime text,sort_order integer,created_at text)');
 const store=createDiaryStore(db);
 return {db,store,add(){
  db.prepare('insert into plans values(?,?)').run(id,JSON.stringify(plan));
  db.prepare('insert into date_runs values(?,?)').run(id,JSON.stringify(run));
 }};
}
test('没有到访不自动写日记，只读到访事件，不拿计划补时长或从同名未到访地方拿照片',()=>{
 assert.deepEqual(diaryFromRun(id,plan,{events:[]}),[]);
 const rows=diaryFromRun(id,plan,run,{b:'不可展示的照片'});
 assert.equal(rows.length,2);assert.equal(rows[0].id,'trip-'+id+'-'+day);
 assert.deepEqual(rows[0].trail,[{name:'山顶',arrive:'13:27',leave:'14:11'}]);
 assert.equal(rows[0].cover,undefined);assert.deepEqual(rows[1].trail,[{name:'旧书店',arrive:'09:23',leave:''}]);
 assert.equal(rows[1].automatic,true);assert.equal(rows[1].mood,-1);
});
test('给自动足迹写一篇，继续出行时只更新足迹，文字和感受保留，列表不重复',t=>{
 const {db,store,add}=fixture(t);add();
 const original=store.list().items.find(r=>r.day===day);
 const note={...original,...journal('今天在广州'),trail:[{name:'伪造地点'}]};
 const saved=store.save({note,requestId:randomUUID()});assert.equal(saved.id,original.id);
 db.prepare('update date_runs set body=? where plan_id=?').run(JSON.stringify({events:[...run.events,mark('arrive',{id:'e',name:'老桥'},day,'16:01')]}),id);
 const rows=store.list().items;
 assert.equal(rows.length,2);const item=rows.find(n=>n.id===saved.id);
 assert.deepEqual(item.trail.map(x=>x.name),['山顶','老桥']);
 assert.equal(item.name,'今天在广州');assert.equal(item.automatic,undefined);assert.equal(item.version,1);
 assert.deepEqual(item.why,note.why);assert.equal(item.parts[1].done,true);
 db.prepare('insert into deleted_plans values(?)').run(id);
 assert.equal(store.list().items.length,1);assert.equal(store.list().items[0].name,'今天在广州');
});
test('新稿、已保存记录和编辑中版本分开，交错提交不丢稿，掉线重试不重复',t=>{
 const {store}=fixture(t),note=journal(),slot='new',requestId=randomUUID();
 const {revision}=store.draft({slot,revision:0,note});assert.equal(revision,1);
 assert.equal(store.draft({slot,revision,note}).revision,1);
 assert.throws(()=>store.draft({slot,revision:0,note:journal('覆盖')}),{status:409});
 assert.throws(()=>store.save({note,revision:0,requestId}),{status:409});
 assert.equal(store.list().items.length,0);assert.equal(store.list().drafts[0].note.name,'散步');
 const saved=store.save({note,revision,requestId});assert.equal(store.list().drafts.length,0);
 assert.equal(store.save({note,revision,requestId}).id,saved.id);assert.equal(store.list().items.length,1);
 store.draft({slot:saved.id,note:{...saved,name:'编辑中'}});
 store.draft({slot,note:journal('新的一篇')});
 assert.equal(store.list().drafts.length,2);
 assert.throws(()=>store.remove({id:saved.id,version:1}),/草稿/);
 const edited=store.save({note:{...saved,name:'山色'},revision:1,requestId:randomUUID()});
 assert.equal(edited.version,2);assert.equal(store.list().drafts.length,1);
 assert.throws(()=>store.save({note:saved,requestId:randomUUID()}),{status:409});
 const gone=store.remove({id:saved.id,version:2});assert.equal(store.list().items.length,0);
 store.remove({id:saved.id,version:gone.version,restore:true});assert.equal(store.list().items[0].name,'山色');
});
test('相册照片只能引用本机日记上传的图片，拒绝外链、第三方附件和错误选项',t=>{
 const {store,db}=fixture(t);const media=randomUUID();
 const image={type:'image',value:'沿途',src:'/api/media/'+media};
 for(const src of ['https://example.org/p.jpg',image.src,'javascript:alert(1)']){
  assert.throws(()=>store.save({note:{...journal(),parts:[{...image,src}]}}),/照片/);
 }
 db.prepare('insert into diary_media values(?,?,?)').run(media,'image/jpeg','now');
 const saved=store.save({note:{...journal(),parts:[image]}});assert.equal(saved.parts[0].src,image.src);
 assert.throws(()=>store.save({note:{...journal(),parts:Array(25).fill(image)}}),/24/);
 assert.throws(()=>store.save({note:{...journal(),mood:9}}),/心情/);
 assert.throws(()=>store.save({note:{...journal(),parts:[{type:'html',value:'文字'}]}}),/类型/);
 assert.throws(()=>store.save({note:{...journal(),id:'trip-'+randomUUID()+'-'+day}}),{status:409});
});
test('同日独立记录按时间排序，系统按行程与日期区分，跨夜如实保留实际记录',t=>{
 const {store,add}=fixture(t);add();
 const first=store.save({note:journal('买书')});
 store.save({note:{...journal('晚餐'),at:first.at+2*3600000}});
 assert.deepEqual(store.list().items.map(x=>x.name),['','晚餐','买书','']);
 const place={...a,category:'journey',ticketArrivalDate:other};
 const rows=diaryFromRun(id,plan,{events:[mark('arrive',place,day,'22:10'),mark('complete',place,other,'00:30')]});
 assert.equal(rows.length,1);assert.equal(rows[0].trail[0].leave,'24:30');
});
