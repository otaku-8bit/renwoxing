import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createNavigation,createViewMotion,viewMotionDirection} from '../public/navigation.js';
test('trips itinerary returns level by level and keeps its entry path',()=>{
 const nav=createNavigation();['home','trips','edit'].forEach(v=>nav.visit(v));
 assert.deepEqual(nav.path,['home','trips','edit']);
 assert.equal(nav.backTo(1),'trips');assert.equal(nav.backTo(0),'home');
});
test('creation, selection and itinerary form a navigable path without render duplicates',()=>{
 const nav=createNavigation();['home','plan','pick','pick','route','edit','route'].forEach(v=>nav.visit(v));
 assert.deepEqual(nav.path,['home','plan','pick','edit']);
 assert.equal(nav.backTo(2),'pick');assert.equal(nav.backTo(1),'plan');
});
test('criteria adjustment is a child of the itinerary even when creation is an ancestor',()=>{
 const nav=createNavigation();['home','plan','pick','edit'].forEach(v=>nav.visit(v));nav.visit('plan',{descend:true});
 assert.deepEqual(nav.path,['home','plan','pick','edit','plan']);
 assert.equal(nav.backTo(3),'edit');
 nav.visit('plan',{descend:true});nav.visit('pick',{descend:true});nav.visit('route');
 assert.deepEqual(nav.path,['home','plan','pick','edit']);
});
test('root switches reset paths and invalid ancestor indices do nothing',()=>{
 const nav=createNavigation();nav.visit('edit');assert.deepEqual(nav.path,['home','trips','edit']);
 nav.visit('profile');nav.visit('relationships');assert.deepEqual(nav.path,['profile','relationships']);
 assert.equal(nav.backTo(-1),null);assert.equal(nav.backTo(9),null);assert.equal(nav.backTo(1),null);
});

test('retired route entry resolves to the map workspace without duplicate breadcrumb levels',()=>{
 const nav=createNavigation();nav.visit('route');assert.deepEqual(nav.path,['home','trips','edit']);nav.visit('edit');nav.visit('route');assert.deepEqual(nav.path,['home','trips','edit']);
});

test('old history and upcoming links land on the single trips page',()=>{
 const nav=createNavigation();nav.visit('history');assert.deepEqual(nav.path,['home','trips']);
 const other=createNavigation();other.visit('upcoming');assert.deepEqual(other.path,['home','trips']);
});

test('motion direction follows tab order and existing parent paths',()=>{
 assert.equal(viewMotionDirection('home','profile',['home']),1);
 assert.equal(viewMotionDirection('profile','inspiration',['profile']),-1);
 assert.equal(viewMotionDirection('home','plan',['home']),1);
 assert.equal(viewMotionDirection('plan','home',['home','plan']),-1);
 assert.equal(viewMotionDirection('relationships','profile',['profile'],'back'),-1);
 assert.equal(viewMotionDirection('home','home',['home']),null);
});

test('view motion interrupts the previous animation and respects reduced motion',()=>{
 const events=[];let reduced=false;
 const target={animate:(frames,options)=>{events.push({frames,options});return {cancel:()=>events.push('cancel')};}};
 const run=createViewMotion({elementFor:()=>target,reduceMotion:()=>reduced});
 run('home','plan',['home'],'departure');assert.equal(events.length,0);
 run('home','plan',['home']);assert.equal(events[0].frames[0].transform,'translateX(12px)');
 run('plan','home',['home','plan']);assert.equal(events[1],'cancel');assert.equal(events[2].frames[0].transform,'translateX(-12px)');
 reduced=true;run('home','profile',['home']);assert.equal(events[3],'cancel');assert.equal(events.length,4);
});

test('turning on reduced motion stops a running navigation transition immediately',()=>{
 let onChange,cancels=0;
 const preference={addEventListener:(type,listener)=>{assert.equal(type,'change');onChange=listener;}};
 const run=createViewMotion({elementFor:()=>({animate:()=>({cancel:()=>cancels++})}),reduceMotion:()=>false,motionPreference:preference});
 run('home','plan',['home']);onChange({matches:true});assert.equal(cancels,1);
 onChange({matches:true});assert.equal(cancels,1);
});

test('browser and Android back close the uppermost open layer before its parent',async()=>{
 const app=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 const native=fs.readFileSync(new URL('../public/native-boot.js',import.meta.url),'utf8')
  .replace("await import('@capacitor/app')",'({ App: nativeApp })');
 for(const platform of ['browser','android']){
  const document=new EventTarget(),journey=new EventTarget(),map=new EventTarget(),listeners={},actions=[];
  let dialogOpen=true,canClose=false,journeyOpen=true,quickOpen=true,timeOpen=true,dayOpen=true,mapOpen=true;
  const dialog=new EventTarget();
  dialog.addEventListener('cancel',event=>{if(!canClose)event.preventDefault();});
  dialog.close=()=>{actions.push('dialog');dialogOpen=false;};
  document.querySelectorAll=()=>dialogOpen?[dialog]:[];
  document.querySelector=selector=>{
   if(selector==='.jm')return journeyOpen?journey:null;
   if(selector.includes('insp-quick'))return quickOpen?{}:null;
   if(selector.includes('.wb-timepick'))return timeOpen?{click(){timeOpen=false;actions.push('time');}}:null;
   if(selector.includes('.wb-daypick'))return dayOpen?{click(){dayOpen=false;actions.push('day');}}:null;
   if(selector.includes('.wb-map'))return map;
   return null;
  };
  journey.addEventListener('app:journey-back',()=>{actions.push('journey');journeyOpen=false;});
  map.addEventListener('app:map-back',event=>{if(mapOpen){actions.push('map');mapOpen=false;event.preventDefault();}});
  const back={hidden:false,click:()=>actions.push('parent')};
  document.getElementById=()=>back;
  const ctx=vm.createContext({document,Event,URLSearchParams,location:{search:''},state:{view:'edit'},diary:{isNested:()=>false,back:()=>false},
   restQuickEntry:()=>{actions.push('quick');quickOpen=false;},nativeApp:{addListener:(type,fn)=>{listeners[type]=fn;}},
   addEventListener:(type,fn)=>{listeners[type]=fn;},$:()=>back,
   MutationObserver:class{observe(){}},navigation:{path:['home','trips','edit']},history:{pushState(){},back(){}}
  });
  vm.runInContext(app.slice(app.indexOf('let backGuard='),app.indexOf('/* personal.js')),ctx);
  await vm.runInContext(native+'\nwireBackGesture();',ctx);
  const onBack=platform==='browser'?listeners.popstate:listeners.backButton;
  await onBack();assert.deepEqual(actions,[]);assert.equal(dialogOpen,true);
  canClose=true;
  for(let i=0;i<7;i++)await onBack();
  assert.deepEqual(actions,['dialog','journey','quick','time','day','map','parent']);
 }
});

test('a root page only guards explicit quick panels and never pushes duplicate history on hover',()=>{
 const source=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 let explicit=false,pushes=0,pops=0,observer;
 const doc={addEventListener(){},querySelector:selector=>selector.includes('#insp-quick')&&explicit?{}:null};
 const ctx=vm.createContext({document:doc,state:{view:'home'},diary:{isNested:()=>false,back:()=>false},addEventListener(){},navigation:{path:['home']},
  MutationObserver:class{constructor(fn){observer=fn;}observe(node,{attributeFilter}){assert.ok(attributeFilter.includes('data-open'));}},
  history:{pushState(){pushes++;},back(){pops++;}}
 });
 vm.runInContext(source.slice(source.indexOf('let backGuard='),source.indexOf('/* personal.js')),ctx);
 observer();assert.equal(pushes,0);
 explicit=true;observer();observer();assert.equal(pushes,1);
 explicit=false;observer();assert.equal(pops,1);
});

test('diary back closes the reader or composer, keeping the archive at the root',()=>{
 const source=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 let level=2,pushes=0,onBack;
 const document={addEventListener(){},querySelector:()=>null,querySelectorAll:()=>[]};
 const ctx=vm.createContext({document,state:{view:'diary'},diary:{isNested:()=>level>0,back(){if(!level)return false;level--;return true;}},
  navigation:{path:['diary']},addEventListener:(name,fn)=>{if(name==='popstate')onBack=fn;},
  MutationObserver:class{observe(){}},history:{pushState(){pushes++;},back(){assert.fail('browser already consumed this event');}}
 });
 vm.runInContext(source.slice(source.indexOf('let backGuard='),source.indexOf('/* personal.js')),ctx);
 ctx.syncBackGuard();assert.equal(pushes,1);
 onBack();assert.equal(level,1);assert.equal(pushes,2);
 onBack();assert.equal(level,0);assert.equal(pushes,2);
 assert.equal(ctx.backNeeded(),false);
});
