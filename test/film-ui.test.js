/* 影视取景地的前端那一层：卡片上那枚小标识、详情里那一格、
   「感兴趣」写进哪儿、「拍一张」交给谁。
   画得像不像靠 Playwright 看，这里只钉住「有没有、写到哪、点了会发生什么」。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {filmOf,filmMark,filmPanel,bindFilmPanel,focusFilmShot} from '../public/film.js';

const place={
  id:'B0FFFP5D5R',name:'皇冠大扶梯',city:'重庆市',address:'两路口中山三路107号',location:[106.54921,29.552279],
  film:{id:'cq-huangguandafuti',name:'皇冠大扶梯',title:'少年的你',year:2019,kind:'film',scene:'小北站在另一侧的扶梯上，隔着台阶一路跟着陈念上下学。',shot:'从上层出口往下俯拍，等两排人交错的那一下。'}
};

test('机位定位遵循减少动态偏好并保留定位提示',()=>{
 const oldMedia=globalThis.matchMedia,oldTimeout=globalThis.setTimeout;
 try{
  globalThis.setTimeout=()=>0;
  for(const [reduce,expected] of [[true,'instant'],[false,'smooth']]){
   globalThis.matchMedia=()=>({matches:reduce});let options;const classes=new Set();
   const panel={scrollIntoView:o=>{options=o;},classList:{add:s=>classes.add(s),remove:s=>classes.delete(s)}};
   assert.equal(focusFilmShot({querySelector:()=>panel}),true);assert.equal(options.behavior,expected);assert.ok(classes.has('is-flash'));
  }
  assert.equal(focusFilmShot({querySelector:()=>null}),false);
 }finally{globalThis.matchMedia=oldMedia;globalThis.setTimeout=oldTimeout;}
});

test('没有 film 字段就是一个普通地点：一个字节的标识都不多',()=>{
  assert.equal(filmOf({name:'普通地方'}),null);
  assert.equal(filmMark({name:'普通地方'}),'');
  assert.equal(filmPanel({name:'普通地方'}),'');
});

test('卡片上那一枚：字号最小、只是标识，不是按钮',()=>{
  const html=filmMark(place);
  assert.match(html,/class="film-mark"/);
  assert.match(html,/data-ui-icon="film"/);
  assert.doesNotMatch(html,/🎬/);
  assert.match(html,/《少年的你》取景地/);
  assert.doesNotMatch(html,/<button/,'它不该被点开 —— 点开的是整张卡片');
});

test('详情那一格：片名 + 年份 + 片段 + 机位 + 内容仅供参考',()=>{
  const html=filmPanel(place);
  assert.match(html,/影视取景/);
  assert.match(html,/《少年的你》<span>2019<\/span>/);
  assert.match(html,/隔着台阶一路跟着陈念/);
  assert.match(html,/机位/);
  assert.match(html,/内容仅供参考/);
  assert.match(html,/data-film-like="cq-huangguandafuti"/);
  assert.doesNotMatch(html,/data-film-photo/,'「拍一张」只有旅途页给');
  assert.match(filmPanel(place,{photo:true}),/data-film-photo="B0FFFP5D5R"/);
});

test('「感兴趣」写进「想去的地方」（wishes），带着是哪儿来的、为什么',async()=>{
  const posted=[];
  const had=Object.getOwnPropertyDescriptor(globalThis,'fetch');
  globalThis.fetch=async (url,options)=>{posted.push({url,body:JSON.parse(options.body)});return {ok:true};};
  try{
    const root={addEventListener(name,fn){this.on=fn;}};
    bindFilmPanel(root);bindFilmPanel(root);
    const button={dataset:{filmLike:'cq-huangguandafuti',filmName:'皇冠大扶梯',filmTitle:'少年的你',filmCity:'重庆市',filmAddress:'两路口中山三路107号',filmAt:'106.54921,29.552279'},disabled:false,textContent:'感兴趣',classList:{add(){}},setAttribute(){}};
    root.on({target:{closest:s=>s==='[data-film-like]'?button:null},preventDefault(){}});
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(posted.length,1,'重复绑同一个容器不该发两次');
    assert.equal(posted[0].url,'/api/wishes');
    assert.equal(posted[0].body.source,'film');
    assert.equal(posted[0].body.reason,'《少年的你》取景地');
    assert.deepEqual(posted[0].body.location,[106.54921,29.552279]);
    assert.equal(posted[0].body.category,'activity');
    assert.equal(button.textContent,'已加入灵感');
  }finally{
    if(had)Object.defineProperty(globalThis,'fetch',had);else delete globalThis.fetch;
  }
});

test('「拍一张」交给打卡那条链：只发一个事件，不自己开相机',()=>{
  const sent=[];
  const had=Object.getOwnPropertyDescriptor(globalThis,'document');
  globalThis.document={dispatchEvent:event=>{sent.push(event.detail);return true;}};
  const hadEvent=Object.getOwnPropertyDescriptor(globalThis,'CustomEvent');
  globalThis.CustomEvent=class{constructor(type,options){this.type=type;this.detail=options?.detail;}};
  try{
    const root={addEventListener(name,fn){this.on=fn;}};
    bindFilmPanel(root);
    root.on({target:{closest:s=>s==='[data-film-like]'?null:{dataset:{filmPhoto:'B0FFFP5D5R'}}},preventDefault(){}});
    assert.deepEqual(sent,[{placeId:'B0FFFP5D5R'}]);
  }finally{
    if(had)Object.defineProperty(globalThis,'document',had);else delete globalThis.document;
    if(hadEvent)Object.defineProperty(globalThis,'CustomEvent',hadEvent);else delete globalThis.CustomEvent;
  }
});
