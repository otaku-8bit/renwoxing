import test from 'node:test';
import assert from 'node:assert/strict';
import {distanceKm,mergePlaces,movePlace,outsideRange,safePhoto} from '../lib/pick-model.js';
import {createProvider} from '../lib/provider.js';
test('range is origin-based radius and preserves selected pins across filters',()=>{
 const origin=[113.33,23.13],a={id:'a',location:[113.331,23.13]},b={id:'b',location:[114.33,23.13]};
 assert.ok(distanceKm(origin,a.location)<1);assert.equal(outsideRange(a,origin,1),false);assert.equal(outsideRange(b,origin,1),true);
 assert.deepEqual(mergePlaces([b],[a]).map(p=>p.id),['b','a']);assert.equal(mergePlaces([a],[a]).length,1);
 assert.deepEqual(movePlace([a,b],0,1),[b,a]);assert.deepEqual(movePlace([a,b],0,-1),[a,b]);
});
test('photos only allow HTTPS and missing business details stay absent',async()=>{
 let url;const provider=createProvider({key:'test',fetcher:async input=>{url=new URL(input);return {ok:true,json:async()=>({status:'1',pois:[{id:'park',name:'公园',location:'113.33,23.13',typecode:'110101',type:'风景名胜;公园广场;公园',photos:[{url:'https://example.com/park.jpg'},{url:'javascript:alert(1)'}]}]})};}});
 const p=await provider.placeById('park');assert.equal(p.category,'walk');assert.equal(p.photos.length,1);assert.equal(p.hours,null);assert.match(p.typeLabel,/公园/);assert.equal(url.searchParams.get('show_fields'),'business,photos');
 assert.equal(safePhoto('javascript:alert(1)'),null);assert.equal(safePhoto('/relative'),null);
});
test('category query uses provider type codes rather than generated recommendations',async()=>{
 let url;const p=createProvider({key:'test',fetcher:async input=>{url=new URL(input);return {ok:true,json:async()=>({status:'1',pois:[]})};}});
 await p.nearby({location:[113.33,23.13]},5,'walk');assert.equal(url.searchParams.get('types'),'110101');assert.equal(url.searchParams.get('radius'),'5000');
});
test('multiple categories share one nearby query and preserve individual POI categories',async()=>{
 let url;const p=createProvider({key:'test',fetcher:async input=>{url=new URL(input);return {ok:true,json:async()=>({status:'1',pois:[{id:'coffee',name:'咖啡',location:'113.33,23.13',typecode:'050500'},{id:'park',name:'公园',location:'113.33,23.13',typecode:'110101'}]})};}});
 const places=await p.nearby({location:[113.33,23.13]},5,'coffee|walk');assert.equal(url.searchParams.get('types'),'050500|110101');assert.deepEqual(places.map(p=>p.category),['coffee','walk']);
});
