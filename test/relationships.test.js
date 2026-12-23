import test from 'node:test';
import assert from 'node:assert/strict';
import {validateRelationship} from '../lib/relationships.js';
test('minimal relationship accepts only a name and type; details stay optional',()=>{
 const p=validateRelationship({name:' 小林 ',kind:'person'});
 assert.equal(p.name,'小林');assert.equal(p.avatar,'');assert.equal(p.count,null);
});
test('groups support approximate size and freeform context',()=>{
 const p=validateRelationship({name:'大学室友',kind:'group',count:'4',description:'毕业后每年聚一次',likes:'散步'});
 assert.equal(p.count,4);assert.equal(p.description,'毕业后每年聚一次');
});
test('invalid profiles and active avatar payloads are rejected',()=>{
 for(const p of [{name:'',kind:'person'},{name:'x',kind:'wrong'},{name:'x',kind:'group',count:-2},{name:'x',kind:'person',avatar:'data:image/svg+xml;base64,abc'},{name:'x',kind:'person',description:'x'.repeat(3001)}])assert.throws(()=>validateRelationship(p));
});
/* 「相处补充」那行字并进描述里，往后只存 description 一个字段：
   界面上这两个框已经合成一个，旧档案读回来还得是同一段话。 */
test('the retired short note is folded into the description',()=>{
 assert.equal(validateRelationship({name:'x',kind:'person',familiarity:'认识很多年'}).description,'认识很多年');
 assert.equal(validateRelationship({name:'x',kind:'person',description:'大学室友。',familiarity:'每年聚一次'}).description,'大学室友。\n\n每年聚一次');
 assert.equal(validateRelationship({name:'x',kind:'person',description:'认识很多年',familiarity:'认识很多年'}).description,'认识很多年');
 assert.equal(Object.hasOwn(validateRelationship({name:'x',kind:'person',familiarity:'a'}),'familiarity'),false);
});
test('switching a group to a person ignores the hidden group size',()=>{
 assert.equal(validateRelationship({name:'朋友',kind:'person',count:-1}).count,null);
});
test('null and array payloads are rejected predictably',()=>{
 assert.throws(()=>validateRelationship(null),/档案请求无效/);
 assert.throws(()=>validateRelationship([]),/档案请求无效/);
});

import {validateMemories,relationshipFootprints,visitContext} from '../lib/relationships.js';
const memory={id:'one',name:'西湖',city:'杭州',date:'2025-10-01',note:'喜欢湖边散步'};
test('memories persist optional details, normalize sources and reject future/duplicate/malformed records',()=>{
 const p=validateRelationship({name:'小林',kind:'person',memories:[memory]});assert.equal(p.memories[0].source,'manual');assert.equal(p.memories[0].note,memory.note);assert.equal(p.memories[0].reference,'text');
 assert.equal(validateMemories([{...memory,source:'checkin',reference:'amap',placeId:'B123'}])[0].source,'manual');
 for(const bad of [[{...memory,date:'2099-01-01'}],[{...memory,date:'2025-02-30'}],[memory,memory],[{...memory,name:''}],{},[{...memory,note:123}]])assert.throws(()=>validateMemories(bad));
});
test('footprints include manual memories and ended actual visits only; no planned, skipped or other companions',()=>{
 const profile={id:'p',memories:[memory]},a={id:'A',name:'公园',city:'杭州'},b={id:'B',name:'商场'},c={id:'C',name:'未到访'};
 const plan={request:{date:'2025-10-01',city:'杭州',companions:[{id:'p'}]},workspace:{days:[{date:'2025-10-01',items:[a,c],companions:null},{date:'2025-10-02',items:[b],companions:[{id:'other'}]}]}};
 const run={status:'ended',events:[{type:'arrive',place:a},{type:'complete',place:a},{type:'complete',place:b},{type:'arrive',place:c},{type:'skip',place:c}]};
 const r=relationshipFootprints(profile,[{id:'plan',plan,run,entries:{A:{note:'不错',rating:4.5,media:[{id:'photo',kind:'image'}]}}},{id:'active',plan,run:{...run,status:'active'}}]);
 assert.equal(r.checkinCount,1);assert.equal(r.manualCount,1);assert.equal(r.places.length,2);const visit=r.places.find(p=>p.name==='公园').visits[0];assert.equal(visit.rating,4.5);assert.equal(visit.media.length,1);assert.equal(visit.planId,'plan');
});
test('arrival snapshots preserve daily companions even if a later plan changes',()=>{
 const place={id:'A',name:'公园'},plan={request:{date:'2025-10-01',companions:[{id:'p'}]},workspace:{days:[{date:'2025-10-02',items:[place],companions:[]}]}};
 assert.deepEqual(visitContext(plan,place).companions,[]);plan.workspace.days[0].companions=[{id:'p'}];const visit=structuredClone(visitContext(plan,place));plan.workspace.days[0].companions=[];
 const r=relationshipFootprints({id:'p'},[{id:'plan',plan,run:{status:'ended',events:[{type:'complete',place,visit}]}}]);assert.equal(r.checkinCount,1);assert.equal(r.places[0].lastDate,'2025-10-02');
});
