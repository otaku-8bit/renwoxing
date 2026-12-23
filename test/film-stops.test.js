import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlan,editPlan} from '../lib/planner.js';
import {createProvider} from '../lib/provider.js';
import {samplePlaces} from '../lib/places.js';
import {FILM_LOCATIONS} from '../lib/film-locations-data.js';

/* 影视取景地在编排台里就是普通的行程点 —— 一处一站，不合并、不按距离判重。
   这里锁住两件事：相距几十米的两处机位都能各成一站；
   真·同一处（同一个高德 id）再加一次时，要把「在哪儿」说出来。 */

const provider=createProvider({key:''});
const req={origin:samplePlaces[0],city:'重庆市',date:'2026-11-21',endDate:'2026-11-21',startTime:'09:00',endTime:'21:00',transport:'walking',workspaceMode:true,selectionMethod:'explicit',selectedPlaces:[],companions:[],returnHome:false};
const make=()=>createPlan(req,provider);
const edit=(p,action,data={})=>editPlan(p,{type:'workspace',action,...data},provider);
const pick=name=>{
 const item=FILM_LOCATIONS.find(x=>x.name===name);
 assert.ok(item,`种子里要有「${name}」`);
 return {id:String(item.poiId),name:item.name,address:item.address,city:item.city,location:item.location,source:'film',category:'activity',duration:40};
};

test('相距 60 米的两处机位各成一站，不按距离判重',async()=>{
 const a=pick('铜元局站'),b=pick('苏家坝立交');
 assert.notEqual(a.id,b.id,'两处是两个高德 id');
 let p=await make();
 p=await edit(p,'add',{date:req.date,value:a});
 p=await edit(p,'add',{date:req.date,value:b});
 const day=p.workspace.days[0];
 assert.equal(day.items.length,2,'两处都留在同一天');
 assert.deepEqual(day.items.map(x=>x.name),['铜元局站','苏家坝立交']);
 assert.deepEqual(p.stops.map(s=>s.place.name),['铜元局站','苏家坝立交'],'两站都要真排出来，中间还得有一段很短的路');
});

test('同一处再加一次：说清它已经在哪一天第几站，而不是只说重复',async()=>{
 const a=pick('皇冠大扶梯');
 let p=await make();
 p=await edit(p,'add',{date:req.date,value:a});
 await assert.rejects(()=>edit(p,'add',{date:req.date,value:{...a,duration:90}}),/「皇冠大扶梯」已经在第 1 天第 1 站了/);
});

test('还在待安排里的那处，再点一次也要指出在「待安排」里',async()=>{
 const a=pick('皇冠大扶梯');
 let p=await make();
 p=await edit(p,'add',{date:null,value:a});
 assert.equal(p.workspace.pool.length,1);
 await assert.rejects(()=>edit(p,'add',{date:req.date,value:a}),/已经在「待安排」里了/);
});

test('出发地不重复排：报错说的是出发地，不是「已在行程中」',async()=>{
 let p=await make();
 const origin={...req.origin,duration:30,source:'manual',category:'walk'};
 await assert.rejects(()=>edit(p,'add',{date:req.date,value:origin}),/就是出发地/);
});
