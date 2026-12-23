import test from 'node:test';
import assert from 'node:assert/strict';
import {historyCompanions} from '../lib/relationships.js';

const a={id:'one',name:'小林',avatar:'private',likes:'private'};
const b={id:'two',name:'小林',description:'private'};
const c={id:'temp:1',name:'一起看展的人'};
test('历史同行按天覆盖、缺省继承、明确独行、同名不同人、跨天去重，只提供必要字段',()=>{
 const get=days=>historyCompanions({request:{companions:[a]},workspace:{days}});
 assert.deepEqual(get([{companions:[b,c]},{companions:[]},{companions:[c]},{companions:null}]),[
  {id:'two',name:'小林'},c,{id:'one',name:'小林'}]);
 assert.deepEqual(get([{companions:[]},{companions:[]}]),[]);
 assert.deepEqual(get([{companions:[b]}]),[{id:'two',name:'小林'}]);
 assert.deepEqual(historyCompanions({request:{companions:[a]}}),[{id:'one',name:'小林'}]);
 assert.equal(historyCompanions({request:{}}),null);
 assert.equal(historyCompanions({request:{companions:[{name:'没有编号'}]}}),null);
});
