import {uiIcon} from '../public/navigation.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source = readFileSync(new URL('../public/story.js', import.meta.url), 'utf8')
  .replace(/^import .*;\n/gm,'')
  .replace(/import\s*\{[^}]+\}\s*from '\/story-layout.js';/, '')
  .replace('export async function openStory', 'async function openStory');

function view() {
  const fields = new Map(), handlers = new Map(), requests = [];
  const field = selector => {
    if (!fields.has(selector)) fields.set(selector, {classList: {toggle() {}}, scrollIntoView() {}});
    return fields.get(selector);
  };
  const dialog = {
    querySelector: field,
    addEventListener(type, action) { handlers.set(type, action); },
    showModal() { this.open = true; },
    close() { this.open = false; handlers.get('close')(); }
  };
  const fetch = (url, options) => new Promise((resolve, reject) => {
    requests.push({url, options, deliver: body => resolve({ok: true, json: async () => body}), reject});
  });
  const actions = runInNewContext(source + '\n;({openStory,run,leaveImage,assign,state:()=>state})', {
    uiIcon, AbortController, URL, fetch, document: {createElement: () => dialog, body: {appendChild() {}}}
  });
  const data = (id, spent = null) => ({card: {city: id, stops: [{id, name: id}], spent}});
  const open = async (id, spent) => {
    const reading = actions.openStory(id);
    requests.at(-1).deliver(data(id, spent));
    await reading;
  };
  return {actions, open, data, requests, dialog, field: key => field('[data-story-' + key + ']')};
}

test('甲请求迟到时不能改乙文案、状态或正在生成的按钮；成功和异常都隔离', async () => {
  for (const failure of [false, true]) {
    const ui = view();
    await ui.open('甲');
    const a = ui.actions.run(), pendingA = ui.requests.at(-1);
    await ui.open('乙', 18.70);
    const b = ui.actions.run(), pendingB = ui.requests.at(-1);
    assert.equal(pendingA.options.signal.aborted, true);
    if (failure) pendingA.reject(Error('甲的失败'));
    else pendingA.deliver({xhs: {title: '甲文案', body: '甲'}, moment: '甲'});
    await a;
    assert.equal(ui.field('result').hidden, true);
    assert.match(ui.field('status').textContent, /正在写/);
    assert.equal(ui.field('run').disabled, true);
    pendingB.deliver({xhs: {title: '乙文案', body: '乙'}, moment: '乙'});
    await b;
    assert.match(ui.field('out').innerHTML, /乙文案/);
    assert.match(ui.field('factfoot').textContent, /¥18\.70/);
    assert.equal(ui.field('run').disabled, false);
  }
});

test('同趟关闭再开且逆序返回时保留新文案；过期的事实卡不能改当前卡', async () => {
  const ui = view();
  const firstReading = ui.actions.openStory('甲'), staleCard = ui.requests.at(-1);
  await ui.open('乙');
  staleCard.deliver(ui.data('甲'));
  await firstReading;
  assert.match(ui.field('facts').innerHTML, /乙/);
  const oldRequest = ui.actions.run(), staleWrite = ui.requests.at(-1);
  ui.dialog.close();
  assert.equal(staleWrite.options.signal.aborted, true);
  await ui.open('乙', 0);
  assert.match(ui.field('factfoot').textContent, /¥0\.00/);
  const newRequest = ui.actions.run();
  ui.requests.at(-1).deliver({xhs: {title: '新文案', body: '新'}, moment: '新'});
  await newRequest;
  staleWrite.deliver({xhs: {title: '旧文案', body: '旧'}, moment: '旧'});
  await oldRequest;
  assert.match(ui.field('out').innerHTML, /新文案/);
  assert.doesNotMatch(ui.field('out').innerHTML, /旧/);
  await ui.open('丙');
  assert.doesNotMatch(ui.field('factfoot').textContent, /¥/);
});


test('选择目标站点可移动已用照片，未选目标时点照片仍可撤下',async()=>{
  const ui=view();await ui.open('甲');
  const s=ui.actions.state();s.frames=[null,'本机照片',null];s.photoTarget=2;
  ui.actions.assign('本机照片');assert.deepEqual([...s.frames],[null,null,'本机照片']);assert.equal(s.photoTarget,null);
  ui.actions.assign('本机照片');assert.deepEqual([...s.frames],[null,null,null]);
});

test('退出模板取消正在加载的图片，保留感受和所选照片并恢复到原入口',async()=>{
  const ui=view();await ui.open('乙');
  const s=ui.actions.state();s.frames=['原照片'];s.imageController=new AbortController();
  s.imageFrom={focus(){this.focused=true;}};ui.field('image-panel').hidden=false;
  ui.field('feeling').value='等路边的花开';const version=s.imageVersion;
  ui.actions.leaveImage();
  assert.equal(s.imageController.signal.aborted,true);assert.ok(s.imageVersion>version);
  assert.equal(ui.field('image-panel').hidden,true);assert.equal(ui.field('feeling').value,'等路边的花开');
  assert.equal(s.frames[0],'原照片');assert.equal(s.imageFrom.focused,true);
});
