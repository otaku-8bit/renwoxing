import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { Readable, Writable } from 'node:stream';
import { samplePlaces } from '../lib/places.js';

async function invoke(server,method,url,body,headers={}){
  const bytes=body==null?null:Buffer.isBuffer(body)?body:Buffer.from(JSON.stringify(body));
  const req=Readable.from(bytes?[bytes]:[]);Object.assign(req,{method,url,headers:{host:'127.0.0.1:4173',...headers}});
  const chunks=[];
  const res=new Writable({write(chunk,encoding,callback){chunks.push(Buffer.from(chunk));callback();}});
  res.writeHead=(status,responseHeaders)=>{res.status=status;res.headers=responseHeaders;};
  server.emit('request',req,res);
  await once(res,'finish');
  const data=Buffer.concat(chunks);
  return {status:res.status,headers:res.headers,bytes:data,json(){return JSON.parse(data.toString())}};
}


test('API workflow preserves records, rejects concurrent edits and restores execution',async t=>{
  const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'date-agent-workflow-'));
  process.env.DATE_AGENT_DATA_DIR=dataDir;
  process.env.AMAP_WEB_KEY='';
  const {createServer}=await import('../server.js');
  const server=createServer();
  t.after(()=>fs.rmSync(dataDir,{recursive:true,force:true}));
  const config=await invoke(server,'GET','/api/map-config');
  assert.equal(config.status,200);assert.equal(config.json().enabled,false);assert.equal('securityJsCode' in config.json(),false);
  const detail=await invoke(server,'GET','/api/place-detail?id='+samplePlaces[1].id);
  assert.equal(detail.status,200);assert.equal(detail.json().item.source,'sample');
  assert.equal((await invoke(server,'GET','/api/place-detail?id=../bad')).status,400);
  assert.equal((await invoke(server,'GET','/api/nearby?location=113.33,23.13&radius=10&category=coffee%7Cwalk')).status,200);
  assert.equal((await invoke(server,'GET','/api/nearby?location=113.33,23.13&radius=10&category=bad')).status,400);
  const request={origin:samplePlaces[0],date:'2026-09-29',startTime:'14:00',endTime:'21:30',budget:500,transport:'transit',city:'广州',returnHome:true};
  const created=await invoke(server,'POST','/api/plan',request);
  assert.equal(created.status,200);
  let plan=created.json();const prefix=`/api/plans/${plan.id}`;
  const history=await invoke(server,'GET','/api/plans');
  assert.equal(history.status,200);
  assert.ok(history.json().items.some(item=>item.id===plan.id&&item.city==='广州'&&item.status==='planned'&&item.stops===plan.stops.length));
  const nearby=await invoke(server,'GET','/api/nearby?location=113.3313,23.137&radius=1');
  assert.equal(nearby.status,200);assert.ok(nearby.json().items.every(item=>item.distanceKm<=1));
  assert.equal((await invoke(server,'GET','/api/nearby?location=0,0&radius=51')).status,400);
  const districts=await invoke(server,'GET','/api/districts?code=440100');
  /* 没 Key 时这里已改成读内置的三级行政区划表，不再只有一条天河区 ——
     断言「该市下辖里能取到天河区」，而不是「第一条就是天河区」。 */
  assert.ok(districts.json().items.some(item=>item.adcode==='440106'));
  const region={province:{adcode:'440000'},city:{adcode:'440100'},district:{adcode:'440106'}};
  const checked=await invoke(server,'POST','/api/plan',{...request,region,originSelection:'place',origin:{...request.origin,location:[0,0]}});
  assert.equal(checked.status,200);assert.deepEqual(checked.json().request.origin.location,request.origin.location);
  // 只用区域兜底出来的「区域参考点」不代表用户真从那里出发 → 默认不拿它算路：
  // 第一段标成 none（当天直接从第一个地点开始）、不算返程，也不再提示"按区县参考中心估算"。
  const areaOnly=await invoke(server,'POST','/api/plan',{...request,region,originSelection:'region',origin:null});
  assert.equal(areaOnly.status,200);assert.equal(areaOnly.json().request.origin.approximate,true);
  assert.equal(areaOnly.json().request.startFromOrigin,false);
  assert.equal(areaOnly.json().stops[0].travel.source,'none');assert.equal(areaOnly.json().stops[0].travel.minutes,0);
  assert.equal(areaOnly.json().returnLeg,null);
  assert.ok(!areaOnly.json().issues.some(issue=>/区县参考中心|通勤时间待填写/.test(issue)));
  // 明确指定过出发点时照旧算路（演示模式下 source 为 sample）。
  assert.equal(checked.json().request.startFromOrigin,true);assert.notEqual(checked.json().stops[0].travel.source,'none');
  // 开关：关掉不拿起点算路，打开就恢复（含"近似出发点"的提醒）。
  const toggled=await invoke(server,'POST','/api/plan',{...request,region,originSelection:'region',origin:null});
  const togglePrefix=`/api/plans/${toggled.json().id}`;
  assert.equal(toggled.json().request.startFromOrigin,false);assert.equal(toggled.json().returnLeg,null);
  const switchedOn=await invoke(server,'POST',togglePrefix+'/edit',{version:1,type:'workspace',action:'startFromOrigin',value:true});
  assert.equal(switchedOn.status,200);assert.equal(switchedOn.json().request.startFromOrigin,true);
  assert.notEqual(switchedOn.json().stops[0].travel.source,'none');assert.notEqual(switchedOn.json().returnLeg,null);
  assert.ok(switchedOn.json().issues.some(issue=>issue.includes('区县参考中心')));
  const switchedOff=await invoke(server,'POST',togglePrefix+'/edit',{version:2,type:'workspace',action:'startFromOrigin',value:false});
  assert.equal(switchedOff.status,200);assert.equal(switchedOff.json().request.startFromOrigin,false);
  assert.equal(switchedOff.json().stops[0].travel.source,'none');assert.equal(switchedOff.json().returnLeg,null);
  // 更换出发地（四级）：只给到区县 → 区县参考点；再选一个具体地点 → 用它并自动启用。
  const regionOrigin=await invoke(server,'POST',togglePrefix+'/edit',{version:3,type:'workspace',action:'origin',value:{region}});
  assert.equal(regionOrigin.status,200);
  assert.equal(regionOrigin.json().request.origin.approximate,true);assert.match(regionOrigin.json().request.origin.name,/区域参考点$/);
  const placeOrigin=await invoke(server,'POST',togglePrefix+'/edit',{version:4,type:'workspace',action:'origin',value:{region,place:{id:samplePlaces[0].id}}});
  assert.equal(placeOrigin.status,200);
  assert.equal(placeOrigin.json().request.origin.id,samplePlaces[0].id);assert.equal(placeOrigin.json().request.origin.approximate,undefined);
  assert.equal(placeOrigin.json().request.startFromOrigin,true);assert.notEqual(placeOrigin.json().stops[0].travel.source,'none');
  const foreignPlace=await invoke(server,'POST',togglePrefix+'/edit',{version:5,type:'workspace',action:'origin',value:{region:{...region,district:{adcode:'440104'}},place:{id:samplePlaces[0].id}}});
  assert.equal(foreignPlace.status,400);
  const selected=await invoke(server,'POST','/api/plan',{...request,selectionMethod:'explicit',selectedPlaces:[{...samplePlaces[8],duration:50},{...samplePlaces[3],duration:80}]});
  assert.equal(selected.status,200);assert.deepEqual(selected.json().stops.map(s=>s.place.id),[samplePlaces[8].id,samplePlaces[3].id]);
  const wrong=await invoke(server,'POST','/api/plan',{...request,region:{...region,province:{adcode:'450000'}}});
  assert.equal(wrong.status,400);assert.match(wrong.json().error,/不属于/);
  const wrongDistrict=await invoke(server,'POST','/api/plan',{...request,region:{...region,district:{adcode:'440104'}}});
  assert.equal(wrongDistrict.status,400);
  const raced=await Promise.all([
    invoke(server,'POST',prefix+'/edit',{version:1,type:'duration',index:0,value:60}),
    invoke(server,'POST',prefix+'/edit',{version:1,type:'duration',index:0,value:65})
  ]);
  assert.deepEqual(raced.map(r=>r.status).sort(),[200,409]);
  plan=(await invoke(server,'GET',prefix)).json();
  assert.equal(plan.version,2);
  assert.ok([60,65].includes(plan.stops[0].duration));
  let session=(await invoke(server,'POST',prefix+'/start',{})).json();
  const action=async type=>{
    const result=await invoke(server,'POST',prefix+'/action',{type,expectedCursor:session.run.cursor,expectedPlaceId:session.plan.stops[session.run.cursor]?.place.id,expectedVersion:session.plan.version});
    assert.equal(result.status,200);session=result.json();return session;
  };
  const first=plan.stops[0].place.id;
  await action('arrive');await action('arrive');
  assert.equal(session.run.events.filter(e=>e.type==='arrive').length,1);
  await invoke(server,'PUT',prefix+'/entries/'+first,{note:'第一站记录',actualCost:88.5});
  for(const rating of [1,1.5,3.5,5]){
    const rated=await invoke(server,'PUT',prefix+'/entries/'+first,{note:'第一站记录',actualCost:88.5,rating});
    assert.equal(rated.status,200);assert.equal(rated.json().entries[first].rating,rating);
  }
  for(const rating of [0.5,5.5,3.2,'bad'])assert.equal((await invoke(server,'PUT',prefix+'/entries/'+first,{rating})).status,400);
  const cleared=await invoke(server,'PUT',prefix+'/entries/'+first,{note:'第一站记录',rating:null});
  assert.equal(cleared.json().entries[first].rating,null);
  assert.equal(cleared.json().entries[first].actualCost,88.5);
  await invoke(server,'PUT',prefix+'/entries/'+first,{note:'第一站记录',rating:3.5});
  await action('complete');
  const skipped=session.plan.stops[session.run.cursor].place.id;
  await action('skip');
  assert.ok(!session.plan.stops.some(s=>s.place.id===skipped));
  assert.equal(session.run.events.filter(e=>e.type==='complete').length,1);
  await action('arrive');
  await action('end');
  const restored=(await invoke(server,'GET',prefix+'/run')).json();
  assert.equal(restored.run.status,'ended');
  assert.equal(restored.run.events.filter(e=>e.type==='arrive').length,2);
  const entries=(await invoke(server,'GET',prefix+'/entries')).json().entries;
  assert.equal(entries[first].note,'第一站记录');assert.equal(entries[first].actualCost,88.5);
  assert.equal((await invoke(server,'POST',prefix+'/edit',{version:restored.plan.version,type:'remove',index:0})).status,409);
  assert.equal((await invoke(server,'DELETE',prefix)).status,200);
  assert.ok(!(await invoke(server,'GET','/api/plans')).json().items.some(p=>p.id===plan.id));
  assert.ok((await invoke(server,'GET','/api/plans?deleted=1')).json().items.some(p=>p.id===plan.id));
  assert.equal((await invoke(server,'GET',prefix)).status,410);
  assert.equal((await invoke(server,'POST',prefix+'/restore')).status,200);
  assert.equal((await invoke(server,'GET',prefix)).status,200);
  assert.deepEqual((await invoke(server,'GET',prefix+'/entries')).json().entries,entries);
  assert.equal((await invoke(server,'GET',prefix+'/run')).json().run.status,'ended');

  const person=await invoke(server,'POST','/api/relationships',{name:'测试朋友',kind:'person',likes:'公园'});
  assert.equal(person.status,200);const personId=person.json().id;
  const draftResponse=await invoke(server,'POST','/api/plan',{...request,endDate:'2026-09-30',isDraft:true,selectionMethod:'explicit',selectedPlaces:[samplePlaces[1]],companions:[{id:personId,name:'测试朋友',kind:'person'}]});
  assert.equal(draftResponse.status,200);let draft=draftResponse.json();
  assert.equal((await invoke(server,'POST',`/api/plans/${draft.id}/start`,{})).status,400);
  assert.equal((await invoke(server,'GET','/api/plans')).json().items.find(p=>p.id===draft.id).status,'draft');
  draft=(await invoke(server,'POST',`/api/plans/${draft.id}/edit`,{type:'note',index:0,value:'集合备注',version:draft.version})).json();
  draft=(await invoke(server,'POST',`/api/plans/${draft.id}/edit`,{type:'confirm',version:draft.version})).json();
  const reloaded=(await invoke(server,'GET',`/api/plans/${draft.id}`)).json();
  assert.equal(reloaded.request.isDraft,false);assert.equal(reloaded.request.notes,'集合备注');assert.equal(reloaded.request.companions[0].id,personId);

  let work=(await invoke(server,'POST','/api/plan',{...request,endDate:'2026-09-30',workspaceMode:true,isDraft:true,selectionMethod:'explicit',selectedPlaces:[samplePlaces[1],samplePlaces[2]]})).json();
  assert.equal(work.stops.length,0);assert.equal(work.workspace.pool.length,2);
  const workPath='/api/plans/'+work.id,firstPending=work.workspace.pool[0].id;
  const staleVersion=work.version;
  work=(await invoke(server,'POST',workPath+'/edit',{type:'workspace',action:'assign',id:firstPending,date:request.date,version:work.version})).json();
  assert.equal(work.stops[0].place.id,firstPending);
  assert.equal((await invoke(server,'POST',workPath+'/edit',{type:'workspace',action:'remove',id:firstPending,version:staleVersion})).status,409);
  work=(await invoke(server,'POST',workPath+'/edit',{type:'workspace',action:'day',date:request.date,value:{note:'第一天备注',companions:[{id:personId,name:'测试朋友',kind:'person'}]},version:work.version})).json();
  assert.deepEqual((await invoke(server,'GET',workPath)).json().workspace,work.workspace);
  const beforeInvalid=structuredClone(work);
  assert.equal((await invoke(server,'POST',workPath+'/edit',{type:'workspace',action:'assign',id:firstPending,date:'2027-01-01',version:work.version})).status,400);
  assert.deepEqual((await invoke(server,'GET',workPath)).json(),beforeInvalid);
  work=(await invoke(server,'POST',workPath+'/edit',{type:'workspace',action:'confirm',version:work.version})).json();
  assert.equal(work.request.isDraft,false);assert.equal(work.workspace.pool.length,1);
  work=(await invoke(server,'POST',workPath+'/undo',{version:work.version})).json();assert.equal(work.request.isDraft,true);

  await t.test('daily attachments persist by date, stream video, isolate deletion and enforce upload limits',async()=>{
    const dateA=request.date,dateB='2026-09-30',base=workPath+'/days/',a=base+dateA+'/media',b=base+dateB+'/media';
    const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aP4QAAAAASUVORK5CYII=','base64');
    const photo=await invoke(server,'POST',a,png,{'content-type':'image/png','x-file-name':encodeURIComponent('集合.png')});
    assert.equal(photo.status,200);const photoId=photo.json().media[0].id;
    assert.equal(photo.json().media[0].name,'集合.png');assert.equal(photo.json().media[0].kind,'image');
    const video=await invoke(server,'POST',a,Buffer.from('video-byte-fixture'),{'content-type':'video/mp4','x-file-name':'clip.mp4'});
    assert.equal(video.status,200);const videoId=video.json().media.find(m=>m.kind==='video').id;
    assert.equal((await invoke(server,'GET',a)).json().media.length,2);
    assert.deepEqual((await invoke(server,'GET',b)).json().media,[]);
    assert.deepEqual((await invoke(server,'GET','/api/media/'+photoId)).bytes,png);
    const range=await invoke(server,'GET','/api/media/'+videoId,null,{range:'bytes=0-4'});
    assert.equal(range.status,206);assert.equal(range.headers['content-type'],'video/mp4');assert.equal(range.bytes.toString(),'video');
    assert.equal((await invoke(server,'DELETE',b+'/'+photoId)).status,404);
    assert.equal((await invoke(server,'DELETE','/api/plans/'+draft.id+'/days/'+dateA+'/media/'+photoId)).status,404);
    assert.equal((await invoke(server,'POST',base+'2027-01-01/media',png,{'content-type':'image/png'})).status,400);
    assert.equal((await invoke(server,'POST',a,Buffer.from('bad'),{'content-type':'text/html'})).status,400);
    assert.equal((await invoke(server,'POST',a,Buffer.alloc(0),{'content-type':'image/png'})).status,400);
    assert.equal((await invoke(server,'POST',a,png,{'content-type':'image/png','content-length':'8000001'})).status,400);
    assert.equal((await invoke(server,'POST',a,png,{'content-type':'video/mp4','content-length':'50000001'})).status,400);
    for(let i=0;i<5;i++)assert.equal((await invoke(server,'POST',a,png,{'content-type':'image/png'})).status,200);
    const race=await Promise.all([invoke(server,'POST',a,png,{'content-type':'image/png'}),invoke(server,'POST',a,png,{'content-type':'image/png'})]);
    assert.deepEqual(race.map(r=>r.status).sort(),[200,400]);assert.equal((await invoke(server,'GET',a)).json().media.length,8);
    // Media lives outside revision snapshots: notes/undo and fresh server instances keep it.
    let updated=(await invoke(server,'POST',workPath+'/edit',{type:'workspace',action:'day',date:dateA,value:{note:'附件测试备注'},version:work.version})).json();
    work=(await invoke(server,'POST',workPath+'/undo',{version:updated.version})).json();
    assert.equal((await invoke(createServer(),'GET',a)).json().media.length,8);
    assert.equal((await invoke(server,'DELETE',a+'/'+photoId)).status,200);
    assert.equal((await invoke(server,'GET','/api/media/'+photoId)).status,404);
    assert.equal((await invoke(server,'GET',a)).json().media.length,7);
    assert.equal((await invoke(server,'GET',workPath)).json().workspace.days[0].note,'第一天备注');
    // Existing stop uploads continue to use their own scope with the shared file handler.
    const stopMedia=await invoke(server,'POST',workPath+'/entries/'+firstPending+'/media',png,{'content-type':'image/png'});
    assert.equal(stopMedia.status,200);assert.equal(stopMedia.json().entries[firstPending].media.length,1);
    assert.equal((await invoke(server,'GET',a)).json().media.length,7);
  });

  assert.equal((await invoke(server,'PUT','/api/relationships/'+personId,{...person.json(),description:'认识很多年'})).status,200);
  const profiles=(await invoke(server,'GET','/api/relationships')).json().items;
  assert.equal(profiles.find(p=>p.id===personId).description,'认识很多年');
  assert.equal((await invoke(server,'POST','/api/relationships',{name:'',kind:'person'})).status,400);

  /* 个人页那张头像 + 这个人的口味：没存过就是空的。
     恢复默认写空串而不是删行；不是图片 data URL 的一律拒，别把任意串存进去再塞进 <img>。 */
  const noTaste={eat:[],play:[]};
  assert.deepEqual((await invoke(server,'GET','/api/profile')).json(),{avatar:'',interests:noTaste});
  const tinyAvatar='data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==';
  assert.equal((await invoke(server,'PUT','/api/profile',{avatar:tinyAvatar})).status,200);
  assert.equal((await invoke(server,'GET','/api/profile')).json().avatar,tinyAvatar);
  assert.equal((await invoke(server,'PUT','/api/profile',{avatar:'javascript:alert(1)'})).status,400);
  assert.equal((await invoke(server,'PUT','/api/profile',{avatar:'data:image/svg+xml;base64,PHN2Zz4='})).status,400);
  assert.equal((await invoke(server,'GET','/api/profile')).json().avatar,tinyAvatar);
  assert.deepEqual((await invoke(server,'PUT','/api/profile',{avatar:''})).json(),{avatar:'',interests:noTaste});
  assert.equal((await invoke(server,'GET','/api/profile')).json().avatar,'');
  /* 头像和口味是两个动作，各自存一次不能把对方抹掉 ——
     这里以前是整份覆盖 `{avatar}`，存一次头像就把口味清零了。 */
  assert.equal((await invoke(server,'PUT','/api/profile',{interests:{eat:['coffee','local'],play:['oldtown']}})).status,200);
  assert.deepEqual((await invoke(server,'GET','/api/profile')).json().interests,{eat:['local','coffee'],play:['oldtown']});
  await invoke(server,'PUT','/api/profile',{avatar:tinyAvatar});
  assert.deepEqual((await invoke(server,'GET','/api/profile')).json(),{avatar:tinyAvatar,interests:{eat:['local','coffee'],play:['oldtown']}});
  /* 写错了格式就拒，不要静默当成「全清空」。 */
  assert.equal((await invoke(server,'PUT','/api/profile',{interests:'全都'})).status,400);
  const memory={id:'past-place',name:'曾经的湖边',city:'杭州',date:'2025-10-01',note:'很喜欢'};
  const withMemory=await invoke(server,'PUT','/api/relationships/'+personId,{...person.json(),memories:[memory]});assert.equal(withMemory.status,200);
  let footprints=(await invoke(server,'GET','/api/relationships/'+personId+'/footprints')).json();assert.equal(footprints.manualCount,1);assert.equal(footprints.checkinCount,0);
  // Older clients updating profile fields must not erase added memories.
  const legacyProfile={...person.json(),description:'保留共同经历'};delete legacyProfile.memories;
  await invoke(server,'PUT','/api/relationships/'+personId,legacyProfile);
  assert.equal((await invoke(server,'GET','/api/relationships/'+personId+'/footprints')).json().manualCount,1);
  await invoke(server,'POST','/api/plans/'+draft.id+'/start',{});
  const runBefore=(await invoke(server,'GET','/api/plans/'+draft.id+'/run')).json().run;
  const actual=(await invoke(server,'GET','/api/plans/'+draft.id)).json();
  const arrived=await invoke(server,'POST','/api/plans/'+draft.id+'/action',{type:'arrive',expectedCursor:runBefore.cursor,expectedPlaceId:actual.stops[0].place.id,expectedVersion:actual.version});assert.equal(arrived.status,200);
  await invoke(server,'POST','/api/plans/'+draft.id+'/action',{type:'end'});
  footprints=(await invoke(server,'GET','/api/relationships/'+personId+'/footprints')).json();assert.equal(footprints.checkinCount,1);assert.equal(footprints.places.find(p=>p.visits.some(v=>v.source==='checkin')).visits[0].legacy,false);
  await invoke(server,'DELETE','/api/plans/'+draft.id);
  assert.equal((await invoke(server,'GET','/api/relationships/'+personId+'/footprints')).json().checkinCount,0);
  await invoke(server,'POST','/api/plans/'+draft.id+'/restore');
  assert.equal((await invoke(server,'GET','/api/relationships/'+personId+'/footprints')).json().checkinCount,1);

  /* 删档案：真删这一行。行程里存的是同行人快照，不连带清行程；
     已经删过或没这个 id 都回 404，别让人以为删成功了。 */
  const gone=await invoke(server,'DELETE','/api/relationships/'+personId);
  assert.equal(gone.status,200);assert.equal(gone.json().id,personId);
  assert.equal((await invoke(server,'GET','/api/relationships')).json().items.some(p=>p.id===personId),false);
  assert.equal((await invoke(server,'GET','/api/relationships/'+personId+'/footprints')).status,404);
  assert.equal((await invoke(server,'DELETE','/api/relationships/'+personId)).status,404);
  assert.equal((await invoke(server,'DELETE','/api/relationships/11111111-2222-3333-4444-555555555555')).status,404);

});
