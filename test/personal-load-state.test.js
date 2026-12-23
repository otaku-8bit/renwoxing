import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync(new URL('../public/personal.js',import.meta.url),'utf8');
const render=source.slice(source.indexOf('function render(plans,companions,usage,stampData){'),source.indexOf('/* ============================================================\n   五、印记整页'));
const run=source.slice(source.indexOf('export function renderPersonal(){'),source.indexOf("document.addEventListener('click',event=>{",source.indexOf('export function renderPersonal(){'))).replace('export function','function');

function fixture(initial){
 const nodes=new Map();
 const $=id=>{if(!nodes.has(id))nodes.set(id,{innerHTML:'',textContent:'',hidden:false,classList:{toggle(){}}});return nodes.get(id);};
 let values=initial;
 const get=key=>values[key] instanceof Error?Promise.reject(values[key]):Promise.resolve(values[key]);
 const ctx=vm.createContext({$,document:{body:{dataset:{mapMode:'sample'}}},version:0,FITS:3,stampHtml:()=>'<stamp>',bindStamps(){},bindStampOpen(){},writeSeen(){},playSeals(){},loadProfile:()=>Promise.resolve(),loadPlans:()=>get('plans'),loadStamps:()=>get('stamps'),api:url=>get(url==='/api/companions'?'companions':'usage'),loadInterests:options=>{assert.equal(options.strict,true);return get('interests');},metaText:()=>'已选 1 个',Promise,Set});
 vm.runInContext(`${render}\n${run}\nthis.run=renderPersonal`,ctx);
 return {$,set(v){values=v;},async render(){ctx.run();await new Promise(resolve=>setImmediate(resolve));}};
}
const good={plans:[{status:'ended'}],stamps:{cities:[],bare:[{name:'广州'}]},companions:{totals:{trips:2,profiles:1}},usage:{categories:{search:{usedMonth:4}}},interests:{eat:['tea'],play:[]}};

test('a failed source is distinguished from empty data while other data remains visible',async()=>{
 for(const key of ['plans','stamps','companions','usage','interests']){
  const h=fixture({...good,[key]:new Error('offline')});await h.render();
  assert.equal(h.$('personal-data-error').hidden,false);
  if(key==='plans')assert.match(h.$('personal-stats').innerHTML,/出行历史 · 读取失败/);
  if(key==='stamps'){assert.match(h.$('personal-stamps-grid').innerHTML,/暂时读不到城市印记/);assert.match(h.$('personal-stats').innerHTML,/点亮城市 · 读取失败/);}
  if(key==='companions'){assert.match(h.$('personal-stats').innerHTML,/同行次数 · 读取失败/);assert.equal(h.$('personal-rel-meta').textContent,'暂时读不到');}
  if(key==='usage')assert.equal(h.$('personal-ai-meta').textContent,'用量暂时读不到');
  if(key==='interests')assert.equal(h.$('personal-int-meta').textContent,'暂时读不到');
  h.set(good);await h.render();assert.equal(h.$('personal-data-error').hidden,true);
 }
});

test('cities with check-ins but no image or note still expose the records page',async()=>{
 const h=fixture(good);await h.render();
 assert.equal(h.$('personal-stamps-toggle').hidden,false);
 assert.match(h.$('personal-stats').innerHTML,/<strong>0<\/strong><small>点亮城市/);
});

test('a stale failed interests request cannot replace a later successful result',async()=>{
 let rejectOld;const old=new Promise((_,reject)=>{rejectOld=reject;});
 const h=fixture({...good,interests:old});await h.render();
 h.set(good);await h.render();assert.equal(h.$('personal-int-meta').textContent,'已选 1 个');
 rejectOld(new Error('offline'));await new Promise(resolve=>setImmediate(resolve));
 assert.equal(h.$('personal-int-meta').textContent,'已选 1 个');assert.equal(h.$('personal-data-error').hidden,true);
});

test('the stamps page can retry in place and removes stale counts on failure', async () => {
  const page = source.slice(source.indexOf('let stampsPageVersion'), source.indexOf('export function renderPersonal()')).replace('export function', 'function');
  const retry = {};
  const box = {innerHTML: '', childElementCount: 1, querySelector: () => retry};
  const nodes = new Map([['stamps-list', box], ['stamps-summary', {textContent:'1 城'}], ['stamps-replay', {hidden:false}]]);
  let calls = 0;
  const context = vm.createContext({$: id => nodes.get(id), loadStamps: async () => {
    if (++calls === 1) throw new Error('offline');
    return {cities: [], bare: []};
  }});
  vm.runInContext(page, context);
  await context.renderStampsPage();
  assert.match(box.innerHTML, /data-stamps-retry/);
  assert.equal(nodes.get('stamps-summary').textContent, '');
  assert.equal(nodes.get('stamps-replay').hidden, true);
  await retry.onclick();
  assert.equal(calls, 2);
  assert.match(box.innerHTML, /还没有留过记录/);
});
