import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync(new URL('../public/inspiration.js',import.meta.url),'utf8');
const start=source.indexOf('async function paintAnalysis(');
const body=source.slice(start,source.indexOf('\n/* 一个行程那一段',start));
function fixture({cards=[{name:'公园'}],ok=true,ready=true}={}) {
 const nodes=Object.fromEntries(['insp-day-analyze','insp-day-analysis','insp-day-analysis-facts','insp-day-points','insp-day-analysis-text'].map(id=>[id,{hidden:true,textContent:'',innerHTML:'',dataset:{},append(){}}]));
 const calls=[];
 const ctx=vm.createContext({document:{getElementById:id=>nodes[id],createElement:()=>({append(){}})},clearTimeout(){},setTimeout(){},dayCards:()=>cards,pickedDates:()=>[],
  checkServices:async()=>({model:ready}),paintService(){},setAnalysis(){},budgetFacts:()=>({facts:['预计逛 2 小时'],legs:[],holes:[]}),routeHint:()=>null,briefPoint:()=>({city:'广州',point:null,spread:false}),travelBrief:()=>null,
  analysisKey:()=> 'key',analysisCache:new Map(),fetch:async(url,opts)=>{calls.push({url,opts});return {ok,json:async()=>ok?{text:'适合慢慢逛',points:[]}:{error:'这次没分析出来'}};},URLSearchParams});
 vm.runInContext('let analysisTimer,analysisToken=0,analysisOpen=true;'+body+'\nthis.paint=paintAnalysis;',ctx);
 return {nodes,calls,paint:ctx.paint};
}
test('chosen places can be analyzed before selecting a date without requesting weather',async()=>{
 const h=fixture();await h.paint();
 assert.equal(h.nodes['insp-day-analyze'].hidden,false);assert.equal(h.nodes['insp-day-analysis'].hidden,false);
 assert.match(h.nodes['insp-day-analysis-facts'].textContent,/还没选日子/);
 assert.equal(h.nodes['insp-day-analysis-text'].textContent,'适合慢慢逛');
 assert.deepEqual(h.calls.map(x=>x.url),['/api/inspiration/analyze']);
 assert.match(h.calls[0].opts.body,/还没选日子，按一天算/);
});
test('analysis failure remains visible before selecting a date',async()=>{
 const h=fixture({ok:false});await h.paint();
 assert.equal(h.nodes['insp-day-analyze'].hidden,false);assert.equal(h.nodes['insp-day-analysis-text'].textContent,'这次没分析出来');
});
test('no places still hides the analysis entrance',async()=>{
 const h=fixture({cards:[]});await h.paint();assert.equal(h.nodes['insp-day-analyze'].hidden,true);assert.equal(h.calls.length,0);
});

test('断开模型仍显示本地估算，不发模型请求',async()=>{
 const h=fixture({ready:false});await h.paint();
 assert.equal(h.calls.length,0);
 assert.match(h.nodes['insp-day-analysis-facts'].textContent,/预计逛 2 小时/);
});
