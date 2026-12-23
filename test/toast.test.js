import {uiIcon} from '../public/navigation.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

/* 全站那一下轻提示，原来只有一句话、一种长相 —— 「存下了」和「没存下」
   长得一模一样，而且错误和成功一样 2400ms 就走。
   现在按结果分三档，图标/时长/底色跟着变，旧写法 toast(text, true) 继续认。 */
const js = fs.readFileSync(new URL('../public/wishes.js', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../public/wishes.css', import.meta.url), 'utf8');
const body = js.slice(js.indexOf('const TOAST_ICON'), js.indexOf("document.addEventListener('click'"));

test('三档各有图标，且都是内联 SVG', () => {
  for (const [kind,key] of Object.entries({ok:'ok',warn:'warning',fail:'close'})) {
    assert.ok(body.includes(`${kind}: uiIcon('${key}')`), `${kind} 缺图标`);
    assert.match(uiIcon(key), /^<svg [^>]*stroke="currentColor"/);
  }
});

test('出错停得比成功久：人要读得完', () => {
  const ms = body.match(/const TOAST_MS = \{([^}]*)\}/);
  assert.ok(ms, '没有按档分时长');
  const get = key => Number(ms[1].match(new RegExp(`${key}: (\\d+)`))[1]);
  assert.ok(get('fail') > get('plain'), '错误至少要比普通提示久');
  assert.ok(get('plain') > get('ok'), '成功一句话就够，不该占着屏幕');
});

test('旧的 toast(text, true) 继续算数', () => {
  assert.match(body, /type === true \? 'warn'/, '灵感页还有一处传 true，不能再冒出第二套写法');
});

test('文字只走 textContent，图标才是 innerHTML', () => {
  assert.match(body, /\.wt-text'\)\.textContent = text/, '提示里常带地名和用户输入，不能拼进 HTML');
  assert.match(body, /innerHTML = TOAST_ICON\[kind\] \|\| ''/, '图标只能从常量里取');
  assert.equal((body.match(/\.innerHTML =/g) || []).length, 2, '只该有两处写 HTML：容器骨架一次、图标一次，且都是常量');
});

test('点一下就关，不用等它自己走', () => {
  assert.match(body, /toastEl\.onclick = onTap \|\| toastHide/, '轻提示要能点掉；带动作的那种点了就去做那件事');
  assert.match(css, /\.wish-toast\.is-on \{[^}]*pointer-events: auto/, '没打开指针事件就点不到');
});

test('带动作的那一条（「点一下放回来」）真的能放回来', () => {
  const pack = fs.readFileSync(new URL('../public/packing.js', import.meta.url), 'utf8');
  assert.match(pack, /toast\(`把「\$\{keep\.name\}」去掉了 · 点一下放回来`,'ok',\{onTap:\(\)=>mutate\('POST'/, '删掉之后要能点回来');
  assert.match(css, /\.wish-toast\.is-tappable \.wt-text \{ text-decoration: underline/, '能点的话得有个可点的样子');
});

test('出错要念给读屏听，其余只是状态', () => {
  assert.match(body, /setAttribute\('role', kind === 'fail' \? 'alert' : 'status'\)/);
});

test('弹窗开着的时候，提示要挂进弹窗里', () => {
  assert.match(body, /const host = document\.querySelector\('dialog\[open\]'\) \|\| document\.body/, '打开的 dialog 在 top layer，body 里的提示会被整个盖住');
  assert.match(body, /\.parentElement !== host\) host\.append\(toastEl\)/, '弹窗开关之后要跟着挪');
});

test('三档在样式上真的区分开', () => {
  assert.match(css, /\[data-kind="fail"\] \.wt-icon \{ color:/, '失败得有自己那枚颜色');
  assert.match(css, /\[data-kind="ok"\] \.wt-icon/, '成功也得显形');
  assert.match(css, /\.wish-toast\[data-kind="fail"\] \{ background: rgba\(58, 32, 26/, '失败要换个底色，余光就能看出来');
  assert.match(css, /\.wt-icon \{ display: none; \}/, '普通提示不带图标，别留个空位');
});
