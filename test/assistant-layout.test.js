import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

/* 助手面板的尺寸只有两条规矩，但两条都踩过：
   ① 空态不该撑满一屏 —— 一句话都没有的时候，面板跟着内容走；
   ② 输入区必须是一行 —— 差 9px 就掉行，掉下去就是输入框底下一整条空。
   这两条都是纯样式/纯类名，跑不了真的布局，就把「写法」钉住。 */
const js = fs.readFileSync(new URL('../public/assistant.js', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../public/assistant.css', import.meta.url), 'utf8');

test('空态：没有对话、也没有草稿时，面板只有内容那么高', () => {
  assert.match(js, /dialog\.classList\.toggle\('is-idle',!session\.history\.length&&!session\.proposal\)/, '空态要给面板挂 is-idle');
  /* 这里必须是 fit-content。modal dialog 的 UA 样式给了上下 inset:0，
     height:auto 会被解析成「撑满上下之间那一段」—— 写 auto 等于没改（实测 780 满屏）。 */
  assert.match(css, /\.ai-dialog\.is-chat\.is-idle\{height:fit-content;max-height:88dvh\}/, '空态用 fit-content，不是 auto');
  assert.doesNotMatch(css, /\.ai-dialog\.is-chat\.is-idle\{height:auto/, 'auto 会被 UA 的 inset:0 撑满一屏');
  assert.match(css, /\.ai-dialog\.is-chat\.is-idle \.ai-welcome\{margin:0;/, '空态里欢迎语不再居中占位');
});

test('聊起来之后仍然是满高的一面墙，且空态不自动贴底', () => {
  assert.match(css, /\.ai-dialog\.is-chat\{[^}]*height:min\(860px,94dvh\)/, '有对话时维持原高度');
  assert.match(js, /if\(atBottom&&session\.history\.length\)scroll\.scrollTop=scroll\.scrollHeight;/, '没说过话就别贴底，否则小屏上标题被顶出视野');
});

test('输入区那一行装得下：深度思考 / 查社交攻略 / 型号 / 发送', () => {
  assert.match(css, /\.ai-compose-actions\{gap:2px;padding:0 4px 4px\}/, '360 宽差 9px 就掉行，间距得收');
  assert.match(css, /\.ai-compose-actions \.ai-deep-toggle,\.ai-compose-actions \.ai-social-toggle\{padding:0 5px\}/, '两枚开关再各让 2px');
  assert.match(css, /@media\(max-width:352px\)\{\.ai-model-tag\{display:none\}\}/, '320 宽时型号标签让位，别把发送键挤下去');
  assert.match(css, /\.is-chat \.ai-toolbar button\{white-space:nowrap\}/, '「新对话」不许断成「新对/话」');
});
