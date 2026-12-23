import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

/* 准备清单的两个「该出现的时候」：
   ① 行程刚确认 —— 紧接着的下一个问题就是「要带什么」，弹窗自己摊开；
   ② 要进旅途 —— 有清单就摊开，让他一件件重新勾一遍（强化记忆），勾完或者照样走。
   第 ② 条最容易做成路障：清单读不回来、清单是空的，都不该把人挡在门外。
   另外是出发前两小时那条系统通知（见文件末尾几条）。 */
const wb = fs.readFileSync(new URL('../public/workbench.js', import.meta.url), 'utf8');
const pack = fs.readFileSync(new URL('../public/packing.js', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../public/workbench.css', import.meta.url), 'utf8');
const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const native = fs.readFileSync(new URL('../public/native-boot.js', import.meta.url), 'utf8');

test('确认行程之后，清单自己摊开', () => {
  assert.match(wb, /if\(await save\('confirm'\)\)\{onConfirm\(plan\);packing\.open\(plan,ws,\{hint:/, '确认成功才开，别在保存失败时也弹出来');
});

test('进旅途前先问一句，但两个入口都得走同一条路', () => {
  assert.match(wb, /async function enterJourney\(\)\{/, '只留一个入口函数，两个按钮才不会走岔');
  assert.match(wb, /const s=await packing\.summary\(\)/, '判据来自清单本身，不是缓存的那个数字');
  const calls = wb.match(/await enterJourney\(\)/g) || [];
  assert.equal(calls.length, 2, '底栏「进入旅途」+ 标签行「旅途」，两处');
  // 另一处 journey.open 在 openJourney() 里，只给「已经在路上」的那趟用，那时清单早该收好了。
  assert.match(wb, /openJourney\(date=openingDate\)\{if\(plan&&ws\)journey\.open\(plan,ws,date\);/, '直达旅途可指定日期，未指定时按执行中的站点定位');
});

test('清单空、读不回来 —— 直接放行；有清单就一定摊开', () => {
  assert.match(wb, /if\(!s\.loaded\|\|s\.total===0\)return go\(\);/, '提醒不能变成路障：没有清单就没什么好拦的');
  assert.doesNotMatch(wb, /s\.left===0\)return go\(\)/, '全勾过也要摊开 —— 出发前那遍是重新点一遍，不是查存档');
  assert.match(wb, /if\(getRun\(\)\)return go\(\);/, '已经在路上就别每次点回来都弹一遍');
});

test('拦截条会跟着这一次的勾选变，勾完最后一件就是「进旅途」', () => {
  // 拦截那一次的进度走 counts()：勾的是手上这个 Set，不是库里的 packed。
  assert.match(pack, /reviewed:list\.filter\(item=>checked\.has\(item\.id\)\)\.length/, '数的是这一次勾的，不是库里上次的');
  assert.match(pack, /const left=total-reviewed;/, '还差几件 = 总数减勾上的');
  assert.match(pack, /left\?'照样进旅途':'进旅途'/, '勾齐了不该还写着「照样」');
  assert.match(pack, /const go=gate\?\.onGo;void finishChecklist\(\);close\(\);go\?\.\(\);/, '先关弹窗再进，否则两层遮罩叠在一起');
});

test('拦截那一次从「都没勾」开始，勾的时候只记在手上', () => {
  assert.match(pack, /if\(gate\)checked=new Set\(\);/, '每次进旅途都是重新点一遍');
  assert.match(pack, /if\(gate\)\{if\(event\.target\.checked\)checked\.add\(id\);else checked\.delete\(id\);paint\(\);return;\}/, '挡回去的动作不能顺手写库');
  assert.match(pack, /const isOn=item=>gate\?checked\.has\(item\.id\):item\.packed;/, '渲染看的是这一次的手，不是存档');
});

test('点「进旅途」才把这一遍写回去，写不进去也照走', () => {
  assert.match(pack, /async function finishChecklist\(\)\{/, '进旅途那一刻统一写回');
  assert.match(pack, /catch\{\/\* 这一件没写进去，接着写下一件 \*\/\}/, '一件失败不该连累其余的');
  assert.match(pack, /function close\(\)\{closeSwipe\(\);if\(dialog\?\.open\)dialog\.close\(\);editing=null;gate=null;hint=''/, 'gate 不清，下次打开会带着一条不该有的「照样进」');
});

test('出发前的提醒排在系统里，草稿 / 已出发 / 过点都撤掉', () => {
  assert.match(app, /function syncTripReminder\(plan\)\{/, '只有一个地方排这条提醒');
  assert.match(app, /const at=plan\.request\.isDraft\|\|started\?null:tripReminderAt\(date,startTime\);/, '没定下来的行程不该提醒');
  assert.match(app, /if\(!at\)\{void notice\.cancelRemind\?\.\(\);return;\}/, '过点了就把排着的撤掉，别在出发后补一声');
  assert.match(app, /if\(sig===reminderSig\)return;/, '同一趟别反复打扰系统');
  assert.match(app, /title:'旅行快开始了'/, '通知上那句就是他要的那句');
});

test('通知用发出它的行程；冷启动等首页落定，旧提醒才回退到上次打开的行程', async () => {
  const actions=[],scheduled=[],warnings=[];
  const tripA='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const tripB='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  let click, finishInit, last=tripB;
  const bridge={
    async createChannel(){},
    async addListener(name,listener){if(name==='localNotificationActionPerformed')click=listener;},
    async checkPermissions(){return {display:'granted'};},
    async schedule({notifications}){scheduled.push(...notifications);},async cancel(){},
  };
  const ctx=vm.createContext({
    bridge,Date,localStorage:{getItem:()=>last},
    appReady:new Promise(resolve=>{finishInit=resolve;}),
    state:{plan:{id:tripA},run:null,view:'home'},
    enterJourney:async id=>actions.push(['journey',id]),
    openPlanEditor:async id=>{if(id==='cccccccc-cccc-4ccc-8ccc-cccccccccccc')throw Error('行程已删除');actions.push(['edit',id]);},
    document:{querySelector:s=>s==='[data-packing]'?{click:()=>actions.push(['packing'])}:null},
    leaveRelationshipEditor:()=>false,toast:text=>warnings.push(text),
    tripReminderAt:()=>new Date(Date.now()+3600000),placeName:name=>name,
  });
  const source=native.slice(native.indexOf('async function wireTripNotification()'),native.indexOf('/* 高德的「当前位置」'))
    .replace("await import('@capacitor/local-notifications')",'{ LocalNotifications: bridge }');
  await vm.runInContext(source+';wireTripNotification()',ctx);
  vm.runInContext(app.slice(app.indexOf('let notificationOpened='),app.indexOf('/* 首页「在路上」',app.indexOf('let notificationOpened='))),ctx);
  vm.runInContext(app.slice(app.indexOf('function syncTripNotice('),app.indexOf('function renderRun(')),ctx);
  // 经过实际的页面发送者和通知桥，两种通知都把同一趟行程带进系统负载。
  ctx.syncTripNotice({status:'active',cursor:0},{stops:[]});
  ctx.syncTripReminder({id:tripA,request:{date:'2026-12-22',startTime:'12:00'}});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(scheduled.length,2);
  assert.ok(scheduled.every(note=>note.extra.planId===tripA));
  const warm=click({notification:scheduled.find(note=>note.id===1002)});
  assert.deepEqual(actions,[]);
  finishInit();await warm;
  assert.deepEqual(actions.splice(0),[['edit',tripA],['packing']]);
  await click({notification:scheduled.find(note=>note.id===1001)});
  assert.deepEqual(actions.splice(0),[['journey',tripA]]);
  await click({notification:{id:1002}});
  assert.deepEqual(actions.splice(0),[['edit',tripB],['packing']]);
  await click({notification:{id:1002,extra:{planId:'cccccccc-cccc-4ccc-8ccc-cccccccccccc'}}});
  assert.deepEqual(warnings,['行程已删除']);assert.deepEqual(actions,[]);
  await click({notification:{id:555}});last=null;await click({notification:{id:1001}});
  ctx.state.view='relationships';await click({notification:scheduled[0]});
  assert.deepEqual(actions,[]);
});

test('弹窗只在真的在等清单的时候才读一次', () => {
  assert.match(pack, /if\(inflight\?\.id===id\)return inflight\.promise;/, '面板重绘和拦截同时触发时，别发两个请求');
});

test('拦截条的两个按钮都写死宽度', () => {
  assert.match(css, /\.wb-pack-foot button\{width:auto/, '全局 button 是通栏的，这里不写就撑成一整行');
  assert.match(css, /\.wb-pack-foot\[hidden\]\{display:none\}/, 'hidden 要压得住 display:flex');
});

test('手机上想往下滚，不该把面板整块重画', () => {
  /* 手指一按屏幕、一动，浏览器就发 pointercancel（把指针交给滚动）。
     这里原来无条件 render()，等于「想滚一下就整块重画」——
     展开着的「查看排程提醒」跟着回到收起状态，看起来就是一碰就缩回去。 */
  const cleanup = wb.match(/const clearSortGesture=\(\)=>\{([^\n]+)\};/);
  assert.ok(cleanup, '排序取消与捕获丢失共用清理');
  assert.match(cleanup[1], /drag=null;sheet\.classList\.remove\('is-sorting'\)/, '取消排序只清场');
  assert.match(cleanup[1], /content\.querySelectorAll\('\.is-dragging,\.is-drop-target'\)/, '拖动和落点样式一起清除');
  assert.doesNotMatch(cleanup[1], /\brender\s*\(/, '滑动就是滑动，不该连带重画');
  assert.match(wb, /content\.addEventListener\('pointercancel',e=>\{if\(drag&&drag\.pointer===e\.pointerId\)clearSortGesture\(\);\}\)/, '只清理被取消的当前排序手势');
});

test('「查看排程提醒」展开后不缩回，展开就滚到眼前', () => {
  assert.match(wb, /let issuesOpen=false;/, '展开状态得记在面板外面，内存节点每次重画都是新的');
  assert.match(wb, /class="wb-issues"\$\{issuesOpen\?' open':''\}/, '重画之后把 open 带回来');
  assert.match(wb, /box\.scrollIntoView\(\{block:'start'/, '展开后标题顶到内容区顶部，下面那几条才读得到');
  assert.match(css, /\.wb-issues>summary\{/, '这条提醒原来没有样式，只有浏览器默认那个三角');
});
