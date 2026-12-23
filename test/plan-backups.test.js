import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlan,editPlan,minutes} from '../lib/planner.js';
import {createProvider} from '../lib/provider.js';
import {samplePlaces} from '../lib/places.js';
const provider=createProvider({key:''});
const req={origin:samplePlaces[0],date:'2026-10-05',endDate:'2026-10-07',startTime:'14:00',endTime:'21:30',transport:'walking',workspaceMode:true,selectionMethod:'explicit',selectedPlaces:[samplePlaces[1],samplePlaces[2],samplePlaces[3]],companions:[],returnHome:false};
const edit=(p,action,data={})=>editPlan(p,{type:'workspace',action,...data},provider);
async function threeStops(){
 let p=await createPlan(req,provider);
 for(const place of p.workspace.pool)p=await edit(p,'assign',{id:place.id,date:req.date});
 return p;
}
const alt={id:'alt-noodle',name:'隔壁面馆',category:'dinner',location:[113.31,23.13],address:'某路 8 号',city:'广州',district:'越秀区',hours:'11:00-21:00'};

test('B01: 换一处之后旧的那处留在备选里 —— 这是「换回来」的数据基础',async()=>{
 let p=await threeStops();
 const before=p.stops[1];
 const next=await editPlan(p,{type:'replace',index:1,value:alt,duration:before.duration},provider);
 const list=next.backups?.[alt.id]||[];
 assert.equal(next.stops[1].place.id,alt.id);
 assert.equal(list.length,1,'换下来的那一处要留在这一站的备选里');
 assert.equal(list[0].place.id,before.place.id);
 assert.equal(list[0].place.name,before.place.name);
 assert.equal(next.backups[before.place.id],undefined,'旧站点的键要跟着挪走，别留下孤儿');
});

test('B02: 换一处不会把备注、钉住的时刻、四档状态丢掉',async()=>{
 let p=await threeStops();
 const target=p.stops[1].place.id;
 /* 备注是地点自己的字段（workbench 的「备注」）；直接放在 place 上再换，
    验的是「换过去之后功课还在不在」。 */
 p.stops[1].place={...p.stops[1].place,note:'要提前预约'};
 p=await editPlan(p,{type:'lockLevel',index:1,value:'time'},provider);
 const pinned=p.stops[1].place.fixedStart;
 assert.ok(pinned,'守时点位应该已经把开始时间钉住');
 const next=await editPlan(p,{type:'replace',index:1,value:alt,duration:p.stops[1].duration},provider);
 assert.equal(next.stops[1].place.note,'要提前预约');
 assert.equal(next.stops[1].place.fixedStart,pinned);
 assert.equal(next.stops[1].place.lock,'time');
 assert.equal(next.stops[1].place.mustGo,true);
});

test('B03: 一次换几处只排一遍，version 只加一',async()=>{
 let p=await threeStops();
 const version=p.version;
 const a={...alt,id:'alt-a',name:'甲'},b={...alt,id:'alt-b',name:'乙'};
 const next=await editPlan(p,{type:'replaceMany',value:[{index:0,place:a},{index:1,place:b}]},provider);
 assert.equal(next.version,version+1);
 assert.deepEqual(next.stops.map(s=>s.place.id),[a.id,b.id,p.stops[2].place.id]);
 assert.equal(next.backups[a.id].length,1);
 assert.equal(next.backups[b.id].length,1);
});

test('B04: 换回来 —— 再把备选里的那一处换回去，两边都能来回走',async()=>{
 let p=await threeStops();
 const first=p.stops[1].place;
 p=await editPlan(p,{type:'replace',index:1,value:alt,duration:p.stops[1].duration},provider);
 assert.equal(p.stops[1].place.id,alt.id);
 const back=p.backups[alt.id][0].place;
 p=await editPlan(p,{type:'replace',index:1,value:back,duration:p.stops[1].duration},provider);
 assert.equal(p.stops[1].place.id,first.id);
 assert.equal(p.backups[first.id][0].place.id,alt.id,'换回来之后，备选里那处换成刚才那个');
});

test('B05: 站点被移掉，它那份备选跟着清掉，不会越积越多',async()=>{
 let p=await threeStops();
 const target=p.stops[1].place.id;
 p=await editPlan(p,{type:'replace',index:1,value:alt,duration:p.stops[1].duration},provider);
 assert.ok(p.backups[alt.id]);
 p=await edit(p,'remove',{id:alt.id});
 assert.equal(p.backups?.[alt.id],undefined);
 assert.equal(p.backups?.[target],undefined);
});

test('B06: 备选最多存 4 处，新的挤掉最旧的',async()=>{
 let p=await threeStops();
 const at=0;
 for(let i=0;i<5;i++){
  const value={...alt,id:'alt-'+i,name:'备选 '+i};
  p=await editPlan(p,{type:'replace',index:at,value,duration:p.stops[at].duration},provider);
 }
 const id=p.stops[at].place.id;
 assert.equal((p.backups[id]||[]).length,4);
});

test('B07: 一次换两处里有重复的站点就拒绝，不留半截改动',async()=>{
 let p=await threeStops();
 const snapshot=structuredClone(p);
 const value=[{index:0,place:alt},{index:0,place:{...alt,id:'alt-2',name:'另一家'}}];
 await assert.rejects(()=>editPlan(p,{type:'replaceMany',value},provider),/同一站/);
 assert.deepEqual(p,snapshot);
});

test('B08: 换过去之后这一站的开始时间仍然算得出来（走的是同一条排程）',async()=>{
 let p=await threeStops();
 const next=await editPlan(p,{type:'replace',index:1,value:alt,duration:60},provider);
 assert.ok(minutes(next.stops[1].begin)>=0);
 assert.equal(next.stops[1].duration,60);
});

test('手动添加的待安排地点采用、再换回时沿用地点身份',async()=>{
 let p=await threeStops();
 p=await edit(p,'add',{value:{id:'manual-bridge',source:'manual',category:'activity',name:'老石桥',duration:45}});
 const pending=p.workspace.pool[0];
 const before=p.stops[1].place;
 p=await editPlan(p,{type:'replace',index:1,value:pending},provider);
 assert.equal(p.stops[1].place.id,pending.id);
 assert.deepEqual(p.workspace.pool,[]);
 p=await editPlan(p,{type:'replace',index:1,value:p.backups[pending.id][0].place},provider);
 assert.equal(p.stops[1].place.id,before.id);
 p=await editPlan(p,{type:'replace',index:1,value:p.backups[before.id][0].place},provider);
 assert.equal(p.stops[1].place.id,pending.id);
});
