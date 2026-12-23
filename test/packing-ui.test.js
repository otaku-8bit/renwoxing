import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

/* 「出发前，清点一下」那个弹窗，清点时最常做的三件事：
   勾掉一样、改数量、删掉一样。原来后两件都很远 ——
   数量是一个数字框（要开键盘），删除藏在「编辑 → 删除物品」两层里。 */
const js = fs.readFileSync(new URL('../public/packing.js', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../public/workbench.css', import.meta.url), 'utf8');

test('数量是加减，不是只有数字框', () => {
  assert.match(js, /data-qty-step="-1"/, '少一件');
  assert.match(js, /data-qty-step="1"/, '多一件');
  assert.match(js, /Math\.min\(99,Math\.max\(1,\(Number\(field\.value\)\|\|1\)\+Number\(button\.dataset\.qtyStep\)\)\)/, '夹在 1～99，和后端一致');
  assert.match(js, /inputmode="numeric"/, '真要手输也得弹数字键盘');
});

test('左滑露出的「删除」和原来那条路都存在', () => {
  assert.match(js, /class="wb-pack-del" data-pack-del=/, '滑出来那枚按钮');
  assert.match(js, /data-pack-delete=/, '编辑面板里的「删除物品」不能因为滑删就删掉');
  assert.match(css, /\.wb-pack-row\{[^}]*touch-action:pan-y/, '不给 pan-y，横向手势会被浏览器当成滚动吃掉');
});

test('删掉之后能点回来：这一下算是手滑的补救', () => {
  assert.match(js, /keep=\{[^}]*name:item\.name[^}]*\}/, '要把整条记下来，只留个名字放不回来');
  assert.match(js, /onTap:\(\)=>mutate\('POST',null,\{\.\.\.keep,packed:false\}\)/, '放回来是重新加一条，不是复活旧 id');
});

test('滑动不抢上下滚，也不顺手把勾选改了', () => {
  assert.match(js, /Math\.abs\(dy\)>12&&Math\.abs\(dy\)>Math\.abs\(dx\)\)\{drag=null;return;\}/, '纵向先动就整条放弃');
  assert.match(js, /suppressUntil=Date\.now\(\)\+320/, '滑完那一下浏览器会补一个 click，不拦就会顺手勾上');
  assert.match(js, /if\(Date\.now\(\)<suppressUntil&&!event\.target\.closest\?\.\('\.wb-pack-del'\)\)/, '但删除按钮那一下要放行');
});

test('同一时刻只开一行', () => {
  assert.match(js, /if\(swipeRow&&swipeRow!==row\)\{swipeRow\.style\.transform='';/, '开第二行时先把上一行收回去');
  assert.match(js, /swipeRow=null;/, '整段重画之后旧节点已经不在页面上了');
});

test('读清单的那一下不是空白，空清单也不是一行灰字', () => {
  assert.match(js, /class="wb-pack-skel"/, '读的时候先给三条影子');
  assert.match(js, /class="wb-pack-none"/, '一件都没有的时候给个形状');
  assert.match(css, /@keyframes wb-pack-shimmer/, '影子要动，不动像卡住了');
  assert.match(css, /prefers-reduced-motion:reduce\)\{\.wb-pack-skel li\{animation:none\}/, '不该动的人就别让它动');
});

test('编排台切到空着的那一天，别只留一片白', async () => {
  const wb = fs.readFileSync(new URL('../public/workbench.js', import.meta.url), 'utf8');
  assert.match(wb, /d\.items\.length\?timeline\(d\).*:suggestion\(d\)/);
  assert.match(wb, /data-use-idea.*data-swap-idea.*data-hide-idea/);
  assert.match(wb, /class="w-first" data-add-type="place"/);
  const {idea}=await import('../public/wb-editor.js');
  const d={date:'2026-12-25',startTime:'14:00',endTime:'20:00'};
  assert.match(idea(d,[{}],0).body,/待安排/);
  assert.doesNotMatch(idea(d,[],0).body,/待安排/);
  assert.notEqual(idea(d,[],1).title,idea(d,[],0).title);
  assert.match(idea(d,[],0).prompt,/2026-12-25/);
});

test('空白日建议使用可用时段和当天同行人数，不把个人资料拼入消息',async()=>{
 const {idea}=await import('../public/wb-editor.js');
 const day={date:'2027-01-01',startTime:'14:00',endTime:'15:30'};
 const person={name:'私密姓名'};
 const tip=idea(day,[],0,{companions:[person]});
 assert.match(tip.title,/一站/);assert.match(tip.prompt,/14:00–15:30/);assert.doesNotMatch(tip.prompt,/私密姓名/);
 day.endTime='20:00';assert.match(idea(day,[],0,{companions:[person]}).title,/碰头/);
 assert.doesNotMatch(idea({...day,companions:[]},[],0,{companions:[person]}).title,/碰头/);
});
