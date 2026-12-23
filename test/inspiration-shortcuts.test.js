import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../public/inspiration.js', import.meta.url), 'utf8');
const start = source.indexOf("document.addEventListener('keydown'", source.indexOf('/* 回车就办'));
const end = source.indexOf("document.addEventListener('submit'", start);

test('deck arrows act only on the visible deck, outside forms and overlays', () => {
  const choices = [];
  let listener, openDialog = false, reader = false;
  const body = {dataset:{view:'profile'}, closest:() => null};
  const chat = {dataset:{open:'false'}};
  const context = vm.createContext({
    document: {body, addEventListener: (_, fn) => { listener = fn; }, querySelector: () => openDialog ? {} : null},
    isQuickOpen: () => reader, chatBox: () => chat, fish:{}, state:{source:'online'},
    deckCards: () => [{}], decide: choice => choices.push(choice),
  });
  vm.runInContext(source.slice(start, end), context);
  const press = (key, target = body, options = {}) => listener({key, target, preventDefault(){}, ...options});
  press('ArrowRight');
  body.dataset.view = 'inspiration';
  openDialog = true;
  press('ArrowRight');
  openDialog = false;
  reader = true;
  press('ArrowRight');
  reader = false;
  chat.dataset.open = 'true';
  press('ArrowLeft');
  chat.dataset.open = 'false';
  press('ArrowRight', body, {repeat:true});
  press('ArrowRight', body, {defaultPrevented:true});
  press('ArrowRight', {closest: selector => selector.includes('#inspiration-area') || selector.includes('select') ? {} : null});
  assert.deepEqual(choices, []);
  press('ArrowLeft');
  press('ArrowRight', {matches:()=>false, closest:s=>s==='#inspiration-area'?{}:null});
  assert.deepEqual(choices, []);
  const focus = {matches:s=>s.includes('data-insp-deck-card'),closest:s=>s==='#insp-deck'?{}:null};
  press('ArrowLeft', focus);
  press('ArrowRight', focus);
  press('ArrowRight', focus, {repeat:true});
  press('ArrowRight', focus, {altKey:true});
  assert.deepEqual(choices, ['no','yes']);
});

test('卡片仅认明确水平拖动后的正常抬手，取消与失去捕获均不表态',()=>{
 const handlers={},choices=[];
 const card={addEventListener:(name,fn)=>handlers[name]=fn,setPointerCapture(){},querySelector:()=>null,classList:{add(){},remove(){}},style:{}};
 const ctx=vm.createContext({document:{querySelector:()=>card},deck:{flying:false},clearTimeout,calm:()=>true,decide:v=>choices.push(v)});
 const start=source.indexOf('function bindDeckDrag() {');
 const body=source.slice(start,source.indexOf('async function wishFromCard(',start));
 vm.runInContext(body+'\nbindDeckDrag();',ctx);
 const fire=(type,x,y)=>handlers[type]({isPrimary:true,pointerId:1,clientX:x,clientY:y,button:0,target:{closest:()=>null}});
 const drag=(x,y,end)=>{fire('pointerdown',160,250);fire('pointermove',x,y);fire(end,x,y);};
 drag(161,121,'pointerup');drag(281,137,'pointerup');drag(283,250,'pointercancel');drag(30,249,'lostpointercapture');
 fire('pointerup',25,249);assert.deepEqual(choices,[]);assert.equal(card.style.transform,'');
 drag(285,251,'pointerup');drag(36,249,'pointerup');assert.deepEqual(choices,['yes','no']);
});
