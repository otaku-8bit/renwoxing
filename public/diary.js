/* 私人手账。文字按块保存，图片引用本机文件，永不提交到地图和模型。 */
export function createDiary(root,{api,onStage=()=>{}}){
  const find=s=>root.querySelector(s), all=s=>Array.from(root.querySelectorAll(s));
  const card=find('.rx-diary'),picker=find('.rx-picker'),editor=find('.rx-editor'),reader=find('.rx-reader');
  const pane=find('.rx-phase'),steps=find('.rx-steps'),ask=find('#rx-question'),grid=find('.rx-catalog'),foot=find('.rx-nav');
  const quick=find('#rx-quick'),err=find('.rx-err'),custom=find('#rx-custom'),adding=find('.rx-addrow'),live=find('.rx-sr');
  const title=find('.rx-title'),chosen=find('.rx-chosen'),blocks=find('.rx-blocks'),fontPanel=find('#rx-fonts'),file=find('#rx-files');
  const previewButton=find('#rx-read'),meta=find('.rx-reader .rx-meta'),page=find('.rx-reader .rx-page'),mini=find('.rx-mini');
  const log=find('.rx-log'),archive=find('.rx-years'),story=find('.rx-story'),strip=find('.rx-shortcuts'),belt=find('.rx-carousel'),empty=find('.rx-blank'),calendarButton=find('.rx-archive-button');
  const create=(t,c,txt)=>{const el=document.createElement(t);if(c)el.className=c;if(txt!==undefined)el.textContent=txt;return el};
  const glyphs={
    calendar:'M6 4.8h12q3 0 3 3V18q0 3-3 3H6q-3 0-3-3V7.8q0-3 3-3ZM7.5 3v4m9-4v4M3 10h18M8 14h.25m3.6 0h.25m3.6 0h.25M8 17.4h.25m3.6 0h.25',
    location:'M19.3 10c0 5.3-7.3 11-7.3 11s-7.3-5.7-7.3-11a7.3 7.3 0 1 1 14.6 0ZM12 7.4a2.6 2.6 0 1 0 0 5.2 2.6 2.6 0 1 0 0-5.2Z',
    pen:'M14.6 5.3l4.1 4.1M4 20l4.6-1.1L20 7.6a2 2 0 0 0 0-2.9l-.9-.9a2 2 0 0 0-2.9 0L5 15.2 4 20Z',
    left:'M15 5l-7 7 7 7',right:'M9 5l7 7-7 7',check:'M4 12.2l5.2 5.2L20 6.6',
    x:'M6 6l12 12M18 6 6 18',plus:'M4 12h16M12 4v16',
    arrow:'M3 12h17m-6-6 6 6-6 6',
    weather:'M9.5 14a5.5 5.5 0 1 1 9-6.3M12 2v1m-8 9H2m3-7 1 1m13-1-1 1M8 20a3 3 0 1 1 1.5-5.6A5 5 0 0 1 19 14a3 3 0 1 1 0 6z',
    mood:'M21.3 12A9.3 9.3 0 1 1 2.7 12a9.3 9.3 0 1 1 18.6 0M8.5 10v1m7-1v1M8.7 14q3.3 4 6.6 0',
    leaf:'M20.5 3.6C15 6.3 10.8 3.7 6.5 8s-2.2 11 3 11 9.4-2.5 11-15.4ZM3 21l11-11',
    relation:'M12 20S2.5 14 2.5 8.5A5 5 0 0 1 12 6.2a5 5 0 0 1 9.5 2.3C21.5 14 12 20 12 20z',
    work:'M4.7 6.5h14.6A1.7 1.7 0 0 1 21 8.2v10.1a1.7 1.7 0 0 1-1.7 1.7H4.7A1.7 1.7 0 0 1 3 18.3V8.2a1.7 1.7 0 0 1 1.7-1.7ZM9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M3 11q9 4 18 0m-9 1.9v2',
    food:'M3 11h18c-1 6-4 8-9 8s-8-2-9-8zm5.2 9.5h7.6M8.5 3.6c-2.7 2 2.7 3 0 5m6.7-5.8c-2.7 2 2.7 3 0 5',
    rest:'M20.7 14.3A9 9 0 1 1 9.8 3.2c-2 7.1 3.6 13.2 10.9 11.1ZM17.4 3v6M14.4 6h6',
    money:'M20 9V8a2 2 0 0 0-2-2H5Q3 6 3 8v10q0 2 2 2h13q2 0 2-2v-2m-17-7q-.2-3.1 3-4l10-2v3m5 5h-5a2.5 2.5 0 0 0 0 5h5zm-4 2.5h.1',
    net:'M8 2.5h8A2.5 2.5 0 0 1 18.5 5v14a2.5 2.5 0 0 1-2.5 2.5H8A2.5 2.5 0 0 1 5.5 19V5A2.5 2.5 0 0 1 8 2.5ZM10.5 18.5h3M10 5h4',
    view:'M2.5 18.8h19L14 6l-3.8 7-2.1-3.1-5.6 8.9Zm7.7-5.8 2 3M4 5a1.8 1.8 0 1 0 3.6 0A1.8 1.8 0 1 0 4 5Z',
    train:'M5 6q0-3 3-3h8q3 0 3 3v9q0 3-3 3H8q-3 0-3-3V6Zm0 5h14M12 3v8m-4 3.5h1m6 0h1m-8.5 3.4L5 21m11.5-3.1L19 21',
    stay:'M3 19V5m18 14v-6q0-3-3-3h-5q-2 0-2 2v3M3 15h18M4 13h4q1 0 1-1v-2q0-1-1-1H4',
    health:'M3 12h4l3-7 4 14 3-7h4',
    solo:'M8 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0ZM4.5 20.5q.6-6.5 7.5-6.5t7.5 6.5Z',
    route:'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zm6-2v16m6-14v16',
    shop:'M5 7.5h14l1.2 13H3.8l1.2-13ZM9 10V6a3 3 0 0 1 6 0v4',
    music:'M10 17V5l10-2v12M10 8l10-2M10 17a3.4 2.7 0 1 1-6.8 0 3.4 2.7 0 1 1 6.8 0Zm10-2a3.4 2.7 0 1 1-6.8 0 3.4 2.7 0 1 1 6.8 0Z',
    photo:'M5.7 3.6h12.6A2.7 2.7 0 0 1 21 6.3v11.4a2.7 2.7 0 0 1-2.7 2.7H5.7A2.7 2.7 0 0 1 3 17.7V6.3a2.7 2.7 0 0 1 2.7-2.7ZM3 17l5-5 4 4 5-6 4 4M7 8a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0Z',
    todo:'M4.6 3.5h14.8a1.6 1.6 0 0 1 1.6 1.6v13.8a1.6 1.6 0 0 1-1.6 1.6H4.6A1.6 1.6 0 0 1 3 18.9V5.1a1.6 1.6 0 0 1 1.6-1.6ZM7.5 12l3.1 3.1 6-6.2',
    font:'M2 18 7.4 5l5.3 13M4 13.5h6.6M15 11q2-2 4.5-.9 1.5.7 1.5 3V18m0-5q-6.5-.2-6.5 2.9c0 3 4.3 3 6.5-.1',
    clock:'M21.2 12a9.2 9.2 0 1 1-18.4 0 9.2 9.2 0 1 1 18.4 0ZM12 6.5v6l3.5 2'
  };
  const NS='http://www.w3.org/2000/svg';
  function svgNode(name,attrs){
    const el=document.createElementNS(NS,name);
    Object.entries(attrs).forEach(([k,v])=>el.setAttribute(k,v));return el
  }
  function icon(id){
    const svg=svgNode('svg',{class:'rx-ico',viewBox:'0 0 24 24','aria-hidden':'true'});
    svg.append(svgNode('path',{d:glyphs[id]}));return svg
  }
  function sail(){
    const el=svgNode('svg',{class:'rx-sail',viewBox:'0 0 36 36','aria-hidden':'true'});
    el.append(svgNode('use',{href:'#rwx-sail-mark'}));return el
  }
  const weather=['晴天','多云','阴天','小雨','大雨','雷雨','下雪','有雾','起风'];
  const moods=['开心','放松','兴奋','平静','疲惫','想家','焦虑','低落','生气'];
  const hues=['amber','green','red','sea','violet','amber','violet','sea','red'];
  const causes=[['关系','relation','red'],['工作','work','sea'],['食物','food','amber'],['休息','rest','violet'],
    ['余额','money','green'],['上网','net','sea'],['风景','view','green'],['交通','train','amber'],
    ['住宿','stay','violet'],['天气','weather','amber'],['身体','health','red'],['独处','solo','sea'],
    ['行程','route','green'],['购物','shop','red'],['音乐','music','violet']];
  function drawing(kind,n){
    const out=svgNode('svg',{viewBox:'0 0 56 56',class:'rx-picture','aria-hidden':'true'});
    const path=(d,stroke='none',fill='none',w=2)=>out.append(svgNode('path',{d,stroke,fill,'stroke-width':w}));
    const circle=(cx,cy,r,fill,stroke='none',w=2)=>out.append(svgNode('circle',{cx,cy,r,fill,stroke,'stroke-width':w}));
    const gold='light-dark(#c2792d,#f9c675)',sun='light-dark(#f6cf70,#9e6834)',cloud='light-dark(#f0f5f5,#364f58)',mist='light-dark(#d0e2e8,#415968)',blue='light-dark(#52748a,#b0d5e6)',lime='light-dark(#49806a,#a4cdbf)';
    if(kind===0){
      const crown='M12 35a8.4 8.4 0 0 1 1.4-16.7A13.2 13.2 0 0 1 39 21a7.1 7.1 0 0 1 3 14.1Z';
      if(n===0){
        circle(28,28,14,sun,gold);
        path('M28 3v6m0 38v6M3 28h6m38 0h6M10.5 10.5l4.3 4.3m26.4 26.4 4.3 4.3m0-35-4.3 4.3M14.8 41.2l-4.3 4.3',gold,'none',2.25)
      }
      if(n===1||n===2){
        if(n===1){
          circle(35,20,10,sun,gold,1.9);
          path('M35 4v3m11.6 1.7-2.2 2.2M19.5 20h3m1-11.3 2.2 2.2M48 20h3',gold)
        }else path('M20 27a6 6 0 0 1 5-8 11 11 0 0 1 21 1 6 6 0 0 1 1 12H24Z',blue,mist,1.85);
        path('M13 45a8.4 8.4 0 0 1 1.6-16.7A12.3 12.3 0 0 1 38 31a7.1 7.1 0 0 1 3 14Z',blue,cloud);
      }
      if(n>=3 && n<=6){
        path(crown,blue,n===4||n===5?mist:cloud);
        if(n===3)path('M18 40l-2.6 5m13.6-2-2.7 5M40 40l-2.6 5',blue,undefined,2.35);
        if(n===4)path('M14 40l-3 6m13-6-5.6 11M34 40l-5.6 11M44 40l-3 6',blue,undefined,2.35);
        if(n===5){
          path('M29 28l-8 12h6l-2 11 12-16h-7l4-7Z',gold,sun,1.7);
          path('M15 40l-2.5 5M43 40l-2.5 5',blue)
        }
        if(n===6){
          path('M28 37v15m-6.5-11.2 13 7.4m0-7.4-13 7.4',blue,'none',1.7);
          circle(14,43,1.7,blue);circle(42,43,1.7,blue)
        }
      }
      if(n===7){
        circle(29,21,11,sun,gold,1.8);
        path('M6 24q6-2 12 0t12 0t12 0t9 0v15H6Z','none','var(--sheet)');
        path('M6 24q5.5-2 11 0t11 0t11 0t11 0M11 31q5.5-2 11 0t11 0t11 0M5 38q5.5-2 11 0t11 0t11 0t11 0M15 45q5.5-2 11 0t11 0',blue,'none',2)
      }
      if(n===8){
        path('M5 22h19a6.5 6.5 0 1 0-6.3-8.5M10 29h31a8 8 0 1 0-7.9-10m-27 17H31a6.9 6.9 0 1 1-6.7 8.6',blue,'none',2.15);
        path('M7 47q0-7 10-7-1 9-10 7Z',lime,'light-dark(#bbd9bc,#385e4d)',1.5)
      }
      return out
    }
    const skin='var(--hue)';
    path('M28.2 5.2C42.7 5 51 15.1 51 28.6 51 42.1 40.7 51 27.1 51 13.7 51 5 41.7 5 28.1 5 15.3 14.5 5.6 28.2 5.2Z',skin,'var(--tint)',1.9);
    const stroke=(d,w=2.15)=>path(d,skin,'none',w);
    const eyes=()=>{circle(20.5,25,1.9,skin);circle(35.5,25,1.9,skin)};
    if(n===0||n===1||n===2){
      path('M13.5 31h5M37.5 31h5','light-dark(#e6a082,#c68578)','none',3)
    }
    if(n===0)stroke('M16 25q4-6 8 0m8 0q4-6 8 0M20 33q8 11 16 0');
    if(n===1)stroke('M14.8 24q4.5 5 9 0m8.4 0q4.5 5 9 0M23 33q5 4.8 10 0');
    if(n===2){
      path('M20 17l1.8 5 4.4 1.3-4.4 1.8-1.8 5-1.7-5-4.5-1.8 4.5-1.3ZM36 17l1.8 5 4.4 1.3-4.4 1.8-1.8 5-1.7-5-4.5-1.8 4.5-1.3Z','none',skin);
      path('M21 34h14q-7 13-14 0Z',skin,skin,1.6)
    }
    if(n===3){eyes();stroke('M23 33q5 2.4 10 0')}
    if(n===4){
      stroke('M15 25q4 2 9 0m8 0q4 2 9 0M23 35h10');
      stroke('M39 6h7l-7 6h7M46 0h6l-6 5h6',1.5)
    }
    if(n===5){
      eyes();stroke('M16.5 18q3 .2 6-2m11 0q3 2.2 6 2M24 34q4-2 8 0',1.8);
      path('M36 29q-6 7 0 7t0-7','none',blue)
    }
    if(n===6){eyes();stroke('M15 19l7-3m12 0 7 3M20 36l3.5-3 4.5 3 4.5-3 3.5 3')}
    if(n===7)stroke('M15 26q4-4 8 0m10 0q4-4 8 0M21 37q7-8 14 0');
    if(n===8){eyes();stroke('M15 18l8 4m10 0 8-4M21 36q7-6 14 0')}
    return out
  }
function button(action,label,sym,cls=''){
    const b=create('button',cls);b.type='button';b.dataset.do=action;
    if(sym)b.append(icon(sym));if(label)b.append(document.createTextNode(label));return b
  }

  all('[data-icon]').forEach(el=>el.prepend(icon(el.dataset.icon)));
  const localDate=new Date(),dateTxt=(localDate.getMonth()+1)+'月'+localDate.getDate()+'日',weekday='周'+'日一二三四五六'[localDate.getDay()];
  all('[data-date]').forEach(el=>{
    if(!el.closest('.rx-headleft'))el.append(sail());
    el.append(document.createTextNode(dateTxt),create('span','rx-day',weekday))
  });
  find('.rx-tail').append(sail());
  const design={advance:true,compact:false};
  const data={sky:-1,mood:-1,why:new Set(),extra:[],font:'sans',size:17};
  const fontList=[['sans','黑体'],['serif','宋体'],['hand','楷体']];
  const sizes=[[16,'小'],[17,'中'],[20,'大']];
  const questions=['今天天气怎么样？','此刻心情如何？','什么影响了心情？'];
  const types=['天气','心情','原因'];
  let step=0,editingOne=false,returnStep=0,current='initial',advanceTimer=null,announcement=null,editingPhoto=false;
  const editorPrefs={font:'sans',size:17};
  const reduced=()=>matchMedia('(prefers-reduced-motion:reduce)').matches;
  function say(text){live.textContent='';clearTimeout(announcement);announcement=setTimeout(()=>{live.textContent=text},35)}
  function slide(el,dir){
    if(reduced()||!el.animate)return;
    el.getAnimations().forEach(a=>a.cancel());
    el.animate([{opacity:.6,transform:'translateX('+(dir*16)+'px)'},{opacity:1,transform:'translateX(0)'}],{duration:295,easing:'cubic-bezier(.16,1,.3,1)'})
  }
  function activate(target){
    const previous=current;
    current=target;picker.hidden=target!=='setup';editor.hidden=target!=='edit';reader.hidden=target!=='read';
    log.hidden=target!=='book';archive.hidden=target!=='archive';story.hidden=target!=='story';
    calendarButton.setAttribute('aria-expanded',String(target==='archive'));
    if(!root.hidden){
      onStage(target);
      if(previous!==target)window.scrollTo({top:0,behavior:'instant'});
    }
  }
  function summary(idx){
    if(idx===0)return weather[data.sky]||'';
    if(idx===1)return moods[data.mood]||'';
    if(!data.why.size)return '';
    const word=Array.from(data.why)[0];
    if(Array.from(word).length>4)return data.why.size+' 个原因';
    return data.why.size>1?word+' +'+(data.why.size-1):word
  }
  function updateSteps(){
    steps.replaceChildren();
    for(let i=0;i<3;i++){
      const value=summary(i),active=i===step;
      const item=button('step',null,null,'rx-step');
      item.dataset.step=i;item.setAttribute('aria-label',types[i]+(value?'，已选'+(i===2?Array.from(data.why).join('、'):value):''));
      if(active)item.setAttribute('aria-current','step');
      if(value)item.classList.add('rx-got');
      const dot=create('i');if(value&&!active)dot.append(icon('check'));
      item.append(dot,document.createTextNode(active?types[i]:value||types[i]));
      if(i)steps.append(create('b'));steps.append(item)
    }
  }
  function updatePicks(){
    all('[data-value]').forEach(b=>{
      const v=b.dataset.value;
      b.setAttribute('aria-pressed',String(step===2?data.why.has(v):Number(v)===(step===0?data.sky:data.mood)))
    });
    find('#rx-count').textContent=data.why.size?'已选 '+data.why.size+' 项':'可多选';
    updateSteps();
    const skip=foot.querySelector('[data-do="next"]');
    if(skip){
      const has=!!summary(step);
      skip.replaceChildren(document.createTextNode(has?'下一步':'跳过'),icon('arrow'));
      skip.setAttribute('aria-label',has?'下一步':'跳过'+types[step])
    }
    const clear=foot.querySelector('[data-do="clear"]');
    if(clear)clear.disabled=!summary(step);
    if(step===2&&!editingOne){
      quick.hidden=!data.why.size;
      quick.dataset.do='clear';quick.replaceChildren(document.createTextNode('清空原因'))
    }
  }
  function makePick(v,label,sym,theme,other=false){
    const b=button(other?'custom':'pick',null,null,'rx-pick');
    if(other)b.classList.add('rx-other');else b.dataset.value=String(v);
    if(theme)b.dataset.theme=theme;
    if(step===2){
      const art=create('i','rx-symbol');art.append(icon(sym));b.append(art)
    }else b.append(drawing(step,v));
    b.append(create('span','',label));
    if(!other){const check=create('i','rx-yes');check.append(icon('check'));b.append(check)}
    grid.append(b);return b
  }
  function renderSetup(){
    ask.textContent=questions[step];find('#rx-count').hidden=step!==2;
    quick.hidden=false;quick.dataset.do='write';quick.replaceChildren(icon('pen'),document.createTextNode(editingOne?'继续写':'直接写'));
    grid.classList.toggle('rx-why',step===2);grid.replaceChildren();foot.replaceChildren();
    if(step===2){
      causes.forEach(([name,id,hue])=>makePick(name,name,id,hue));
      data.extra.forEach(name=>makePick(name,name,'leaf','green'));
      makePick('','自定义','plus','green',true);
    }else (step===0?weather:moods).forEach((name,i)=>makePick(i,name,null,step===1?hues[i]:null));
    if(editingOne){
      quick.hidden=true;foot.append(button('clear','清除'+types[step],null,'rx-flat'));
    }else if(step>0)foot.append(button('previous','上一步','left','rx-flat'));
    if(step===2||editingOne){
      foot.append(button('write',editingOne?'继续写':'写日记','pen','rx-writing'))
    }else foot.append(button('next','跳过',null,'rx-flat rx-next'));
    updatePicks();
  }
  function cancelPending(){clearTimeout(advanceTimer);advanceTimer=null}
  function hideCustom(){adding.hidden=true;err.hidden=true;err.textContent=''}
  function toSetup(i,single=false,keyboard=false){
    cancelPending();const dir=current==='setup'&&i>=step?1:-1;
    step=i;editingOne=single;activate('setup');hideCustom();renderSetup();slide(pane,dir);say(questions[step]);
    if(keyboard)grid.querySelector('button')?.focus({preventScroll:true})
  }
  function picked(v,keyboard){
    cancelPending();
    if(step===2){
      if(data.why.has(v)) data.why.delete(v);else data.why.add(v);
      updatePicks();say('已选 '+data.why.size+' 项');return
    }
    const key=step===0?'sky':'mood',was=data[key]===Number(v);
    data[key]=was&&!design.advance?-1:Number(v);
    updatePicks();
    if(design.advance){
      const from=step;
      advanceTimer=setTimeout(()=>{
        if(current==='setup'&&from===step){if(editingOne)toEditor(false,keyboard);else toSetup(step+1,false,keyboard)}
      },reduced()?70:190)
    }
  }
  function appendReason(){
    const name=custom.value.trim();if(!name){
      err.hidden=false;err.textContent='请写下一个原因，或取消添加。';custom.focus();return false
    }
    if(!causes.some(([c])=>c===name)&&!data.extra.includes(name))data.extra.push(name);
    data.why.add(name);custom.value='';hideCustom();renderSetup();say('已添加'+name);return true
  }
  custom.addEventListener('keydown',e=>{
    if(e.isComposing)return;
    if(e.key==='Enter'){e.preventDefault();if(appendReason())grid.querySelector('.rx-other').focus()}
    else if(e.key==='Escape'){e.preventDefault();hideCustom();grid.querySelector('.rx-other').focus()}
  });
  function renderMeta(){
    chosen.replaceChildren();meta.replaceChildren();
    for(let i=0;i<3;i++){
      const value=summary(i),id=['weather','mood','leaf'][i],full=i===2?Array.from(data.why).join('、'):value;
      const glyph=()=>value&&i<2?drawing(i,i===0?data.sky:data.mood):icon(id);
      const b=button('change',value||types[i],null);b.prepend(glyph());b.dataset.slot=i;b.dataset.has=String(!!value);
      b.setAttribute('aria-label','修改'+types[i]+(value?'，'+full:''));
      const tip=icon('right');tip.classList.add('rx-arw');b.append(tip);chosen.append(b);
      if(value){
        const span=create('span');span.dataset.index=i;span.append(glyph(),document.createTextNode(full));meta.append(span)
      }
    }
    meta.hidden=meta.childElementCount===0;
  }
  const fonts=()=>{card.style.setProperty('--font','var(--'+data.font+')');card.style.setProperty('--size',data.size+'px')};
  function updateFormat(){
    fonts();
    all('[data-format]').forEach(b=>b.setAttribute('aria-pressed',String(String(data[b.dataset.format])===b.dataset.key)));
    if(current==='edit')resizeAll()
  }
  function setupFonts(){
    for(const [key,list] of [['font',fontList],['size',sizes]]){
      const group=create('div');group.setAttribute('role','group');group.setAttribute('aria-label',key==='font'?'正文字体':'正文字号');
      for(const [val,name] of list){
        const b=button('format',name,'check');b.dataset.format=key;b.dataset.key=val;
        if(key==='font')b.style.fontFamily='var(--'+val+')';else b.style.fontSize=val+'px';
        group.append(b)
      }
      fontPanel.append(group)
    }
    updateFormat()
  }
  function toggleFormat(visible){
    fontPanel.hidden=!visible;
    find('[data-do="font"]').setAttribute('aria-expanded',String(visible))
  }
  function loadPrefs(s){
    const prefs=s?.privateContent;
    if(!prefs||prefs.v!==2)return;
    if(fontList.some(([k])=>k===prefs.font))editorPrefs.font=prefs.font;
    if(sizes.some(([k])=>k===prefs.size))editorPrefs.size=prefs.size;
    if(['edit','read'].includes(current))return;
    data.font=editorPrefs.font;data.size=editorPrefs.size;
    updateFormat()
  }
  function rememberFont(){
    editorPrefs.font=data.font;editorPrefs.size=data.size;
    try{localStorage.setItem('rx:diary:font',JSON.stringify({v:2,font:data.font,size:data.size}))}catch{}
  }
let lastText=null,lastBody=null,tipTimer=0,removed=null,prepImage=null;
  function resize(el){
    if(!el.isConnected||el.offsetWidth===0)return;
    el.style.height='auto';el.style.height=Math.ceil(el.scrollHeight+1)+'px'
  }
  function resizeAll(){
    if(current!=='edit')return;
    [title,...blocks.querySelectorAll('textarea')].forEach(resize)
  }
  function move(el,at=el.value.length){
    if(!el?.isConnected||current!=='edit')return;
    el.focus({preventScroll:true});el.setSelectionRange(at,at);
    lastText=el;if(el!==title)lastBody=el
  }
  function refresh(){
    const content=title.value.trim()||summary(0)||summary(1)||summary(2)||blocks.querySelector('img')||Array.from(blocks.querySelectorAll('textarea')).some(el=>el.value.trim());
    previewButton.disabled=!content||editingPhoto||saving;
    all('[data-do="save"]').forEach(b=>b.disabled=previewButton.disabled);
    all('[data-do="leave"]').forEach(b=>b.disabled=editingPhoto||saving);
    const fields=Array.from(blocks.children);
    fields.forEach((el,idx)=>{
      if(el.matches('textarea'))el.placeholder=idx===0?'这一刻，想记下什么？':'';
    })
  }
  function textArea(cls,label,value=''){
    const area=create('textarea',cls);area.rows=1;area.setAttribute('aria-label',label);area.value=value;area.autocomplete='off';return area
  }
  const normal=(s='')=>textArea('rx-word','日记正文',s);
  const closer=label=>{const b=button('remove',null,null,'rx-close');const x=create('i');x.append(icon('x'));b.append(x);b.setAttribute('aria-label',label);return b};
  function checkBtn(done=false){
    const b=button('check',null,null,'rx-check');b.setAttribute('aria-pressed',String(done));b.setAttribute('aria-label','标记待办完成');
    const i=create('i');i.append(icon('check'));b.append(i);return b
  }
  function task(value=''){
    const row=create('div','rx-task'),input=textArea('rx-word','待办事项',value);
    input.placeholder='待办事项';input.enterKeyHint='enter';row.append(checkBtn(),input,closer('删除待办'));return row
  }
  function imageBlock(img){
    const figure=create('figure','rx-photo-card'),cap=textArea('rx-cap','图片说明');
    img.alt='日记照片';cap.placeholder='添加图注';figure.append(img,cap,closer('移除照片'));return figure
  }
  function dispose(info){
    if(info?.node && !info.node.isConnected){
      const img=info.node.querySelector('img');
      if(img?.src.startsWith('blob:')&&!photoInUse(img.src))URL.revokeObjectURL(img.src)
    }
  }
  function resetTip(){
    clearTimeout(tipTimer);mini.hidden=true;dispose(removed);removed=null
  }
  function notify(msg,info=null){
    resetTip();removed=info;mini.querySelector('span').textContent=msg;mini.hidden=false;
    mini.querySelector('button').hidden=!info;say(msg);tipTimer=setTimeout(resetTip,info?7500:5000)
  }
  function cut(node){
    let next=node.nextElementSibling,prev=node.previousElementSibling;
    const pieces=[node];
    if(next?.matches('textarea')&&!next.value&&next.nextElementSibling){
      pieces.push(next);next=next.nextElementSibling
    }else if(prev?.matches('textarea')&&!prev.value){
      pieces.unshift(prev);prev=prev.previousElementSibling
    }
    pieces.forEach(el=>el.remove());
    if(!lastBody?.isConnected){lastBody=next?.matches('textarea')?next:blocks.lastElementChild;lastText=lastBody}
    notify(node.matches('figure')?'照片已移除':'待办已删除',{node,next,prev,pieces});resizeAll();refresh()
  }
  function restore(){
    const r=removed;if(!r)return;
    if(r.next?.isConnected)r.next.before(...r.pieces);
    else if(r.prev?.isConnected)r.prev.after(...r.pieces);
    else blocks.prepend(...r.pieces);
    resetTip();resizeAll();refresh();say('已恢复')
  }
  function caret(allowTitle=false){
    let el=allowTitle?lastText:lastBody;
    if(!el?.isConnected||(!allowTitle&&el===title))el=blocks.lastElementChild;
    return {el,start:el.selectionStart??el.value.length,end:el.selectionEnd??el.value.length,text:el.value}
  }
  function insert(rows,spot,asTask){
    if(!spot?.el.isConnected)spot=caret();
    const {el,text,start,end}=spot;
    const parent=el.parentElement;
    let after=el;
    if(parent===blocks){
      const left=text.slice(0,start);
      const right=text.slice(asTask?end:start);
      if(left){
        after=normal(right);el.value=left;el.after(...rows,after)
      }else{
        el.value=right;el.before(...rows)
      }
    }else{
      after=parent.nextElementSibling;
      if(!after?.matches('textarea')){after=normal();parent.after(after)}
      parent.after(...rows);
    }
    refresh();resizeAll();
    if(asTask)move(rows[0].querySelector('textarea'));else move(after,0)
  }
  function addTodo(){
    const spot=caret(),selected=spot.el.parentElement===blocks?spot.text.slice(spot.start,spot.end):'';
    insert([task(selected)],spot,true);say('已添加待办')
  }
  function insertTime(){
    const now=new Date(),time=[now.getHours(),now.getMinutes(),now.getSeconds()].map(n=>String(n).padStart(2,'0')).join(':');
    const stamp='\u25f7\u00a0'+time;
    const {el,start,end}=caret(true);
    if(el.maxLength>0&&el.value.length-(end-start)+stamp.length>el.maxLength){notify('标题放不下这段时间，请在正文里插入。');return}
    el.setRangeText(stamp,start,end,'end');
    resize(el);refresh();move(el,start+stamp.length);say('已插入 '+time)
  }
  async function loadImages(list,spot){
    if(!list.length||editingPhoto)return;
    editingPhoto=true;refresh();find('[data-do="photo"]').disabled=true;
    notify('正在读取照片…');
    const loaded=[];let fail=0;
    const existing=blocks.querySelectorAll('figure').length;
    if(list.length+existing>24){fail+=list.length+existing-24;list=list.slice(0,Math.max(0,24-existing));}
    for(const f of list){
      if(!f.type.startsWith('image/')||f.type==='image/svg+xml'){fail++;continue}
      const img=new Image();let src,timeout;
      try{
        src=URL.createObjectURL(f);img.src=src;
        await Promise.race([img.decode(),new Promise((_,reject)=>{timeout=setTimeout(()=>reject(new Error('decode')),11000)})]);
        if(!img.naturalWidth)throw new Error('empty');
        const scale=Math.min(1,2048/Math.max(img.naturalWidth,img.naturalHeight));
        const cvs=document.createElement('canvas');cvs.width=Math.max(1,Math.round(img.naturalWidth*scale));cvs.height=Math.max(1,Math.round(img.naturalHeight*scale));
        const ctx=cvs.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,cvs.width,cvs.height);ctx.drawImage(img,0,0,cvs.width,cvs.height);
        const blob=await new Promise((ok,no)=>cvs.toBlob(b=>b?ok(b):no(new Error('image')),'image/jpeg',.87));
        const {src:path}=await api('/api/diary/photo',{method:'POST',headers:{'content-type':'image/jpeg'},body:blob});
        img.dataset.local=path;
        img.src=path;URL.revokeObjectURL(src);src=null;
        loaded.push(imageBlock(img))
      }catch{if(src)URL.revokeObjectURL(src);fail++}
      finally{clearTimeout(timeout)}
    }
    if(loaded.length){
      if(!spot?.el.isConnected||spot.el.value!==spot.text)spot=caret();
      insert(loaded,spot,false)
    }
    editingPhoto=false;refresh();queueDraft();find('[data-do="photo"]').disabled=false;
    if(fail)notify((loaded.length?'已插入 '+loaded.length+' 张。':'')+fail+' 张照片无法读取，请重新选择。');
    else{if(!removed)resetTip();say('已插入 '+loaded.length+' 张照片')}
  }
  file.addEventListener('change',()=>{
    const list=Array.from(file.files||[]);file.value='';loadImages(list,prepImage);prepImage=null
  });
  editor.addEventListener('paste',e=>{
    const imgs=Array.from(e.clipboardData?.files||[]).filter(f=>f.type.startsWith('image/'));
    if(imgs.length){e.preventDefault();loadImages(imgs,caret())}
  });
  editor.addEventListener('focusin',e=>{
    const el=e.target;
    if(el.matches('textarea')){
      lastText=el;if(el!==title)lastBody=el;
      if(!fontPanel.hidden)toggleFormat(false)
    }
  });
  editor.addEventListener('input',e=>{if(e.target.matches('textarea')){resize(e.target);refresh()}});
  editor.addEventListener('keydown',e=>{
    if(e.isComposing||e.keyCode===229)return;
    const el=e.target;if(!el.matches('textarea'))return;
    if(el===title&&e.key==='Enter'){e.preventDefault();move(blocks.querySelector('textarea'),0);return}
    const row=el.closest('.rx-task');
    if(row&&(e.key==='Enter'&&!e.shiftKey||e.key==='Backspace'&&!el.value)){
      e.preventDefault();
      if(!el.value.trim()){
        const next=row.nextElementSibling;
        let target=next?.matches('textarea')?next:normal();
        if(!target.isConnected)row.after(target);
        row.remove();refresh();resizeAll();move(target,0);
      }else{
        const newTask=task(el.value.slice(el.selectionEnd));
        el.value=el.value.slice(0,el.selectionStart);row.after(newTask);resizeAll();refresh();move(newTask.querySelector('textarea'),0)
      }
      return
    }
    if(el.matches('.rx-cap')&&e.key==='Enter'&&!e.shiftKey){
      e.preventDefault();let next=el.parentElement.nextElementSibling;
      if(!next.matches('textarea'))next=next.querySelector('textarea');
      move(next,0);return
    }
    if(el.parentElement===blocks&&e.key==='Backspace'&&!el.selectionStart&&!el.selectionEnd){
      const prev=el.previousElementSibling;
      if(prev?.matches('textarea')){
        e.preventDefault();const idx=prev.value.length;
        el.value=prev.value+el.value;prev.remove();resizeAll();refresh();move(el,idx)
      }
    }
  });
  function toEditor(fromRead=false,keyboard=false){
    cancelPending();
    if(!fromRead&&!editingOne)returnStep=step;
    if(current==='setup'&&step===2&&!adding.hidden&&custom.value.trim())appendReason();
    editingOne=false;
    activate('edit');renderMeta();resizeAll();refresh();slide(editor,fromRead?-1:1);
    if(keyboard||!fromRead){
      const target=lastText?.isConnected?lastText:blocks.querySelector('textarea');
      const start=target.selectionStart,end=target.selectionEnd;
      target.focus({preventScroll:true});target.setSelectionRange(start,end)
    }
    say('日记编辑，'+[summary(0),summary(1),summary(2)].filter(Boolean).join('、'))
  }
  const previewRefs=new WeakMap();
  function openPreview(){
    if(previewButton.disabled)return;
    toggleFormat(false);renderMeta();page.replaceChildren();
    if(title.value.trim())page.append(create('h2','rx-jtitle',title.value));
    trailIn(page,records.find(r=>r.id===editingId));
    for(const el of blocks.children){
      if(el.matches('textarea')){if(el.value.trim())page.append(create('p','rx-paragraph',el.value));continue}
      const field=el.querySelector('textarea');
      if(el.matches('.rx-task')){
        if(!field.value.trim())continue;
        const row=create('div','rx-task'),done=el.classList.contains('rx-done'),check=checkBtn(done);
        row.classList.toggle('rx-done',done);check.setAttribute('aria-label','标记待办完成，'+field.value);
        previewRefs.set(check,el.querySelector('.rx-check'));row.append(check,create('p','rx-paragraph',field.value));page.append(row)
      }else if(el.matches('figure')){
        const fig=create('figure','rx-photo-card');const pic=el.querySelector('img').cloneNode(false);
        if(field.value.trim())pic.alt=field.value;
        fig.append(pic);if(field.value.trim())fig.append(create('figcaption','',field.value));page.append(fig)
      }
    }
    activate('read');slide(reader,1);say('日记预览')
  }
  function toggleCheck(b){
    const done=b.getAttribute('aria-pressed')!=='true';
    [b,previewRefs.get(b)].forEach(box=>{if(box){box.setAttribute('aria-pressed',String(done));box.closest('.rx-task').classList.toggle('rx-done',done)}});
    say(done?'待办已完成':'已取消完成')
  }


  const codeOf=d=>d.getFullYear()*12+d.getMonth();
  const labelMonth=m=>(m%12+1)+'月';
  const fullMonth=m=>Math.floor(m/12)+'年'+labelMonth(m);
  const pad2=v=>String(v).padStart(2,'0');
  let todayCode=codeOf(localDate),latestYear=localDate.getFullYear();
  const records=[],drafts=new Map();
  let filtered=[],activeMonth=null,pageNo=0,archiveYear=latestYear,editingId=null,draftAt=0;
  let beltDrag=null,ignoreClickUntil=0,swipeReader=null;
  const monthCount=m=>m===null?records.length:records.reduce((t,n)=>t+(n.month===m?1:0),0);
  function recordDate(rec,showYear=false){
    const d=asLocalDate(rec),prior=showYear||d.getFullYear()!==latestYear;
    return (prior?d.getFullYear()+'年':'')+(d.getMonth()+1)+'月'+d.getDate()+'日'
  }
  const dayOf=rec=>'周'+'日一二三四五六'[asLocalDate(rec).getDay()];
  const widthOf=()=>belt.children.length>1?Math.max(1,belt.children[1].getBoundingClientRect().left-belt.children[0].getBoundingClientRect().left):Math.max(1,belt.clientWidth);
  function photoInUse(src){
    return [...records,...drafts.values()].some(r=>r.parts.some(part=>part.src===src))
  }
  function dateBar(){
    strip.replaceChildren();
    const anchor=activeMonth===null||activeMonth>=todayCode-2?todayCode:activeMonth;
    const quickMonths=[null,anchor,anchor-1,anchor-2];
    for(const m of quickMonths){
      const heading=m===null?'全部':labelMonth(m),n=monthCount(m);
      const b=button('month',null,null,'rx-month');
      b.dataset.month=m===null?'all':String(m);b.setAttribute('aria-pressed',String(activeMonth===m));
      b.setAttribute('aria-label',(m===null?'全部日记':fullMonth(m))+'，'+n+' 篇');
      b.append(create('span','',heading),create('span','',n+' 篇'));strip.append(b)
    }
    const yearButton=calendarButton.querySelector('span');
    const y=Math.floor((activeMonth??todayCode)/12);
    yearButton.replaceChildren(document.createTextNode(String(y)),icon('right'));
    calendarButton.setAttribute('aria-label','查看 '+y+' 年各月篇数或切换年份');
    const compose=find('[data-do="compose"]');
    const hasDraft=drafts.has('new');
    compose.title=hasDraft?'继续写':'写日记';
    compose.setAttribute('aria-label',compose.title);
    compose.toggleAttribute('data-draft',hasDraft)
  }
  function drawYear(){
    const jan=archiveYear*12;
    const total=records.filter(r=>Math.floor(r.month/12)===archiveYear).length;
    find('.rx-year-name').replaceChildren(document.createTextNode(archiveYear+'年'),create('small','',total+' 篇'));
    find('[data-do="prevYear"]').disabled=archiveYear<=Math.floor(Math.min(todayCode,...records.map(r=>r.month))/12);
    find('[data-do="nextYear"]').disabled=archiveYear>=latestYear;
    const list=find('.rx-year-grid');list.replaceChildren();
    for(let i=0;i<12;i++){
      const m=jan+i,n=monthCount(m),b=button('month',null,null,n?'':'rx-no-entry');
      b.dataset.month=String(m);b.setAttribute('aria-label',fullMonth(m)+'，'+n+' 篇');
      b.setAttribute('aria-pressed',String(activeMonth===m));b.disabled=m>todayCode;
      const mark=create('i','rx-yes');mark.append(icon('check'));
      b.append(create('span','',labelMonth(m)),create('span','',n+' 篇'),mark);list.append(b)
    }
    find('.rx-all-time span').replaceChildren(document.createTextNode(records.length+' 篇'),icon('right'))
  }
  function openYear(keys){
    archiveYear=Math.floor((activeMonth??todayCode)/12);activate('archive');drawYear();slide(archive,1);
    if(keys)find('[data-do="closeArchive"]').focus({preventScroll:true});
    say('按月查看，'+archiveYear+'年')
  }
  function moodIcons(r){
    const list=create('span','rx-states');
    for(const [n,v,options] of [[0,r.sky,weather],[1,r.mood,moods]]){
      if(!options[v])continue;
      const s=create('span','rx-state');s.append(drawing(n,v),document.createTextNode(options[v]));list.append(s)
    }
    return list
  }
  function brief(r){
    const text=r.parts.filter(p=>p.value.trim()).map(p=>(p.type==='task'?'待办　':'')+p.value.trim());
    return text.join(String.fromCharCode(10))||r.trail?.map(x=>x.name).join(' · ')||r.why.join('、')
  }
  function noteCard(r,i){
    const photos=r.parts.filter(p=>p.type==='image'&&p.src);
    const img=photos[0]||(r.cover?{src:r.cover}:null);
    const outer=create('div','rx-sheet');
    outer.setAttribute('role','group');outer.setAttribute('aria-label','第 '+(i+1)+' 篇，共 '+filtered.length+' 篇');
    const b=button('openStory',null,null,'rx-open-note');b.dataset.pos=i;
    b.setAttribute('aria-label','打开'+recordDate(r,true)+'的日记，'+(r.name||brief(r).slice(0,36)||'查看全文')+(r.automatic?'，行程足迹':''));
    b.draggable=false;
    const detail=create('span','rx-entrytext'),state=moodIcons(r);
    if(r.automatic)b.classList.add('trip');
    if(img){
      const frame=create('span','rx-photo'),im=new Image();
      im.addEventListener('error',()=>{
        // 不使用其他地点的照片代替无效封面。
        if(!outer.isConnected)return;
        const parts=r.parts.filter(p=>p.type!=='image'||p.src!==img.src);
        const fallback=noteCard({...r,cover:null,parts},i);
        outer.replaceChildren(...fallback.children);selectPage(pageNo);
      },{once:true});im.alt=img.alt||img.value||'';im.draggable=false;
      im.loading=i===pageNo?'eager':'lazy';im.src=img.src;frame.append(im);b.append(frame);
      const second=photos.find(p=>p.src!==img.src);
      if(second){
        const extra=new Image();
        extra.alt='';extra.draggable=false;extra.loading=im.loading;
        extra.addEventListener('load',()=>frame.classList.add('collage'),{once:true});
        extra.addEventListener('error',()=>extra.remove(),{once:true});
        frame.append(extra);extra.src=second.src;
      }
      const stamp=create('span','rx-entry-date'),date=create('span','',recordDate(r));
      date.append(create('span','rx-week','  '+dayOf(r)));
      stamp.append(date,state);detail.append(stamp)
    }else{
      b.classList.add('rx-text-only');
      const d=asLocalDate(r),stamp=create('span','rx-postdate'),lower=create('span');
      lower.append(create('strong','',pad2(d.getDate())),document.createTextNode(fullMonth(r.month)+String.fromCharCode(10)+dayOf(r)));
      stamp.append(lower);detail.append(stamp)
    }
    if(!img&&!r.name&&!r.trail?.length){
      b.classList.add('feeling');
      const art=create('span','ink-tree');
      art.setAttribute('aria-hidden','true');
      art.innerHTML='<svg viewBox="0 0 146 80" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="98" cy="28" r="19" fill="#ecc681" stroke="none"/><path d="M8 53q20-10 46 0t52 0q16-6 32-3M22 63q20-8 44 0t51-1M35 24q10-5 16 4 5-10 15-9M59 36q8-3 12 2 3-8 10-7"/></svg>';
      detail.append(art);
    }
    const headline=r.name||(r.trail?.length?(r.where?r.where+' · ':'')+'走过 '+r.trail.length+' 处':'');
    if(headline)detail.append(create('span','rx-notetitle',headline));
    const body=img?(r.parts.find(p=>p.type==='p'&&p.value.trim())?.value.trim()||brief(r)):brief(r);
    if(body)detail.append(create('span','rx-excerpt',body));
    const info=create('span','rx-readline');
    if(img){
      const source=create('span');
      if(r.where)source.append(icon('location'),document.createTextNode(r.where));
      else if(r.why.length)source.append(create('span','rx-desc',r.why.join('、')));
      info.append(source)
    }else info.append(state);
    const more=create('span','',drafts.has(r.id)?'继续编辑':r.automatic?'查看足迹':'阅读全文');more.append(icon('right'));info.append(more);
    detail.append(info);b.append(detail);outer.append(b);
    return outer
  }
  function setupArrows(){
    for(const bar of all('.rx-turn')){
      const p=button('newer',null,'left'),n=button('older',null,'right');
      p.setAttribute('aria-label','上一篇，较新');n.setAttribute('aria-label','下一篇，较早');
      bar.append(p,create('span'),n)
    }
    calendarButton.append(create('span'))
  }
  function showPosition(){
    for(const bar of all('.rx-turn')){
      bar.hidden=filtered.length<=1;
      const count=bar.querySelector('span');
      count.replaceChildren(create('strong','',String(pageNo+1)),document.createTextNode(' / '+filtered.length));
      count.setAttribute('aria-label','第 '+(pageNo+1)+' 篇，共 '+filtered.length+' 篇');
      bar.firstElementChild.disabled=pageNo<=0;bar.lastElementChild.disabled=pageNo>=filtered.length-1
    }
    for(const [i,sheet] of Array.from(belt.children).entries()){
      sheet.toggleAttribute('data-current',i===pageNo);
      sheet.inert=i!==pageNo
    }
  }
  function selectPage(i,speak=true){
    const pos=Math.min(Math.max(i,0),filtered.length-1);if(pos<0||pos===pageNo)return;
    pageNo=pos;showPosition();
    if(speak)say('第 '+(pageNo+1)+' 篇，'+recordDate(filtered[pageNo])+'，'+(filtered[pageNo].name||'日记'))
  }
  function slideBelt(i,smooth=true){
    clearTarget();
    restingPage=i;
    if(smooth&&!reduced()){pendingPos=i;posTimeout=setTimeout(settlePosition,520)}
    belt.scrollTo({left:Math.max(0,i)*widthOf(),behavior:!smooth||reduced()?'instant':'smooth'})
  }
  function showBook(filter=activeMonth,idx=pageNo,placeFocus=false){
    cancelPending();const previous=current;
    clearTarget();touching=false;beltDrag=null;belt.classList.remove('rx-moving');
    activeMonth=filter;
    records.sort((a,b)=>b.at-a.at);
    filtered=records.filter(r=>filter===null||r.month===filter);
    pageNo=Math.max(0,Math.min(idx,filtered.length-1));
    activate('book');dateBar();
    empty.hidden=!!filtered.length;belt.hidden=!filtered.length;
    if(!filtered.length){
      empty.querySelector('p').textContent=filter==null?'还没有日记':fullMonth(filter)+'还没有日记';
      empty.querySelector('small').hidden=filter!=null;
      empty.querySelector('[data-do="allDates"]').hidden=filter==null;
    }
    belt.replaceChildren(...filtered.map(noteCard));showPosition();
    slideBelt(pageNo,false);
    if(previous!=='book')slide(log,-1);
    if(placeFocus){
      const focus=previous==='archive'?calendarButton:previous==='book'?strip.querySelector('[aria-pressed=true]'):belt.children[pageNo]?.firstElementChild;
      (focus||calendarButton).focus({preventScroll:true})
    }
    if(previous!=='initial')say((filter===null?'全部':fullMonth(filter))+'，'+filtered.length+' 篇'+(filtered[pageNo]?'，'+(filtered[pageNo].name||recordDate(filtered[pageNo])):''))
  }
  function turn(delta){
    const i=pageNo+delta;if(i<0||i>=filtered.length)return;
    if(current==='story'){selectPage(i);showStory(i,false,delta)}
    else if(current==='book'){selectPage(i);slideBelt(i)}
  }

  let pendingPos=null,posTimeout=0,touching=false,restingPage=0;
  const actualPosition=()=>Math.max(0,Math.round(belt.scrollLeft/widthOf()));
  function clearTarget(){pendingPos=null;clearTimeout(posTimeout)}
  function settlePosition(){
    if(current!=='book'||!filtered.length||beltDrag?.moving||touching)return;
    const pos=Math.max(0,Math.min(filtered.length-1,pendingPos??actualPosition()));
    clearTarget();
    restingPage=pos;const offset=pos*widthOf();
    if(Math.abs(belt.scrollLeft-offset)>1)belt.scrollTo({left:offset,behavior:'instant'});
    selectPage(pos)
  }
  function scheduleSnap(delay){
    clearTimeout(posTimeout);posTimeout=setTimeout(settlePosition,delay)
  }
  belt.addEventListener('touchstart',()=>{touching=true;clearTarget()},{passive:true});
  for(const name of ['touchend','touchcancel'])belt.addEventListener(name,event=>{
    if(event.touches.length)return;
    touching=false;scheduleSnap(295)
  },{passive:true});
  belt.addEventListener('scrollend',()=>{
    if(current!=='book'||touching||beltDrag?.moving)return;
    if(pendingPos!==null&&Math.abs(belt.scrollLeft-pendingPos*widthOf())>1)return;
    settlePosition()
  },{passive:true});
  belt.addEventListener('scroll',()=>{
    if(current!=='book'||!filtered.length||beltDrag?.moving)return;
    if(pendingPos===null)selectPage(actualPosition());
    if(!touching)scheduleSnap(245)
  },{passive:true});
  function stoppedDrag(e,cancelled=false){
    const t=beltDrag;if(!t||e.pointerId!==t.id)return;
    beltDrag=null;
    if(!t.moving)return;
    const delta=t.x-e.clientX,fast=Math.abs(delta)>14&&Math.abs(delta)/Math.max(1,e.timeStamp-t.start)>.37;
    const go=cancelled?0:(fast||Math.abs(delta)>widthOf()*.22)?Math.sign(delta):0;
    const dest=Math.max(0,Math.min(filtered.length-1,t.position+go));
    ignoreClickUntil=performance.now()+240;
    belt.classList.remove('rx-moving');
    if(belt.hasPointerCapture(t.id))belt.releasePointerCapture(t.id);
    selectPage(dest);slideBelt(dest)
  }
  belt.addEventListener('pointerdown',e=>{
    if(!e.isPrimary)return;
    clearTarget();ignoreClickUntil=0;
    if(e.pointerType==='touch'||e.button!==0||filtered.length<2)return;
    beltDrag={id:e.pointerId,x:e.clientX,y:e.clientY,start:e.timeStamp,position:pageNo,left:belt.scrollLeft,moving:false}
  });
  belt.addEventListener('pointermove',e=>{
    const t=beltDrag;if(!t||t.id!==e.pointerId)return;
    if(!e.buttons){stoppedDrag(e,true);return}
    const dx=e.clientX-t.x,dy=e.clientY-t.y;
    if(!t.moving){
      if(Math.max(Math.abs(dx),Math.abs(dy))<6)return;
      if(Math.abs(dx)<Math.abs(dy)){beltDrag=null;return}
      t.moving=true;belt.setPointerCapture(e.pointerId);belt.classList.add('rx-moving')
    }
    e.preventDefault();belt.scrollLeft=t.left-dx
  });
  belt.addEventListener('pointerup',e=>stoppedDrag(e));
  belt.addEventListener('pointercancel',e=>stoppedDrag(e,true));
  belt.addEventListener('lostpointercapture',e=>stoppedDrag(e,true));
  belt.addEventListener('pointerleave',e=>{if(beltDrag&&!beltDrag.moving&&beltDrag.id===e.pointerId)beltDrag=null});
  belt.addEventListener('wheel',clearTarget,{passive:true});
  function realignBelt(){
    if(current!=='book'||!filtered.length||beltDrag||touching)return;
    const anchor=Math.max(0,Math.min(filtered.length-1,restingPage));
    clearTarget();pendingPos=anchor;selectPage(anchor,false);
    belt.scrollTo({left:anchor*widthOf(),behavior:'instant'});scheduleSnap(160)
  }
  if('ResizeObserver' in window)new ResizeObserver(realignBelt).observe(belt);
  window.addEventListener('resize',realignBelt);
  function showStory(i,keys=false,dir=1){
    if(i<0||i>=filtered.length)return;
    pageNo=i;showPosition();const r=filtered[pageNo];
    const day=story.querySelector('.rx-date'),body=story.querySelector('.rx-page'),labels=story.querySelector('.rx-meta');
    day.replaceChildren(document.createTextNode(recordDate(r)),create('span','rx-day',dayOf(r)));
    story.querySelector('.rx-quiet').hidden=!r.automatic;
    const edit=story.querySelector('[data-do="revise"]');edit.hidden=false;
    edit.replaceChildren(icon('pen'),document.createTextNode(drafts.has(r.id)?'继续写':r.automatic?'写几句':'编辑'));
    body.replaceChildren();labels.replaceChildren();body.style.setProperty('--font','var(--'+r.font+')');body.style.setProperty('--size',r.size+'px');
    for(let i=0;i<3;i++){
      const value=[weather[r.sky],moods[r.mood],r.why.join('、')][i];if(!value)continue;
      const line=create('span');line.dataset.index=i;
      line.append(i===2?icon('leaf'):drawing(i,i===0?r.sky:r.mood),document.createTextNode(value));labels.append(line)
    }
    labels.hidden=!labels.childElementCount;
    if(r.name)body.append(create('h2','rx-jtitle',r.name));
    else if(r.trail?.length)body.append(create('h2','rx-jtitle',(r.where?r.where+' · ':'')+'走过 '+r.trail.length+' 处'));
    trailIn(body,r);
    if(r.cover&&!r.parts.some(p=>p.type==='image')){
      const f=create('figure','rx-photo-card'),im=new Image();im.src=r.cover;im.alt='行程照片';im.draggable=false;
      f.append(im);body.append(f);
    }
    for(const p of r.parts){
      if(p.type==='image'){
        const f=create('figure','rx-photo-card'),im=new Image();im.src=p.src;im.alt=p.value||p.alt||'日记照片';im.draggable=false;
        f.append(im);if(p.value)f.append(create('figcaption','',p.value));body.append(f)
      }else if(p.type==='task'){
        const row=create('div','rx-task'),box=checkBtn(p.done);
        row.classList.toggle('rx-done',p.done);box.disabled=true;box.setAttribute('aria-label',p.done?'已完成':'未完成');
        row.append(box,create('p','rx-paragraph',p.value));body.append(row)
      }else if(p.value)body.append(create('p','rx-paragraph',p.value))
    }
    if(!r.automatic&&!drafts.has(r.id))body.append(button('removeDiary','移除日记',null,'rx-delete-entry'));
    activate('story');window.scrollTo({top:0,behavior:'instant'});slide(body,dir);
    if(keys)story.querySelector('[data-do="closeStory"]').focus({preventScroll:true});
    say(recordDate(r)+'，'+(r.name||'阅读全文'))
  }
  story.style.touchAction='pan-y pinch-zoom';
  story.addEventListener('pointerdown',e=>{
    swipeReader=null;
    if(!e.isPrimary||e.button!==0||e.target.closest('button')||e.pointerType==='mouse')return;
    swipeReader={id:e.pointerId,x:e.clientX,y:e.clientY,t:e.timeStamp}
  });
  story.addEventListener('pointercancel',()=>{swipeReader=null});
  story.addEventListener('pointerup',e=>{
    const start=swipeReader;swipeReader=null;
    if(!start||start.id!==e.pointerId||e.timeStamp-start.t>850)return;
    const dx=e.clientX-start.x,dy=e.clientY-start.y;
    if(Math.abs(dx)>Math.max(45,Math.abs(dy)*1.4))turn(dx<0?1:-1)
  });
  function composeDate(d){
    const text=(d.getFullYear()!==latestYear?d.getFullYear()+'年':'')+(d.getMonth()+1)+'月'+d.getDate()+'日';
    all('[data-date]').forEach(el=>{
      el.replaceChildren();
      if(!el.closest('.rx-headleft'))el.append(sail());
      el.append(document.createTextNode(text),create('span','rx-day','周'+'日一二三四五六'[d.getDay()]))
    })
  }
  function readDraft(){
    const parts=[];
    for(const node of blocks.children){
      if(node.matches('textarea')){
        if(node.value)parts.push({type:'p',value:node.value});
        continue
      }
      const value=node.querySelector('textarea').value;
      if(node.matches('figure')){
        const img=node.querySelector('img');parts.push({type:'image',src:img.dataset.local||img.getAttribute('src'),value})
      }else if(node.matches('.rx-task'))parts.push({type:'task',done:node.classList.contains('rx-done'),value})
    }
    return {id:editingId,version:editVersion,at:draftAt,month:codeOf(new Date(draftAt)),name:title.value,parts,sky:data.sky,mood:data.mood,why:[...data.why],font:data.font,size:data.size,stage:step,inEditor:current!=='setup'||editingOne,typed:custom.value}
  }
  function fillDraft(r){
    resetTip();toggleFormat(false);cancelPending();
    draftAt=r?.at||Date.now();editingId=r?.id||null;editVersion=r?.version||0;
    data.sky=r?.sky??-1;data.mood=r?.mood??-1;
    data.why=new Set(r?.why||[]);
    data.font=r?.font||editorPrefs.font;data.size=r?.size||editorPrefs.size;
    title.value=r?.name||'';lastText=lastBody=null;blocks.replaceChildren();
    for(const part of r?.parts||[]){
      if(part.type==='image'){
        const im=new Image();im.alt=part.alt||'日记照片';im.dataset.local=part.src;im.src=part.src;
        const fig=imageBlock(im);fig.querySelector('textarea').value=part.value;blocks.append(fig)
      }else if(part.type==='task'){
        const todo=task(part.value);
        todo.classList.toggle('rx-done',part.done);todo.querySelector('.rx-check').setAttribute('aria-pressed',String(part.done));blocks.append(todo)
      }else blocks.append(normal(part.value))
    }
    if(!blocks.lastElementChild?.matches('textarea'))blocks.append(normal());
    lastText=lastBody=blocks.lastElementChild;
    custom.value=r?.typed||'';step=r?.stage||0;returnStep=step;editingOne=false;
    hideCustom();composeDate(asLocalDate(records.find(n=>n.id===editingId)||{at:draftAt}));updateFormat();refresh()
  }
  const notice=find('.rx-notice'),draftRev=new Map();
  let writeQueue=Promise.resolve(),saving=false,saveTimer=0,noticeTimer=0,openRequest=0,fetching=false,removedNote=null;
  let baseline='',editVersion=0,retryKey='',retryBody='',loadFailed=false;
  const json=(url,body,method='PUT')=>api('/api/diary'+url,{method,headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  const asLocalDate=note=>note.day?new Date(note.day+'T12:00:00'):new Date(note.at);
  function fromStorage(n){
    const date=asLocalDate(n);
    return {...n,month:codeOf(date)};
  }
  function message(text,action=''){
    clearTimeout(noticeTimer);
    notice.hidden=!text;notice.querySelector('span').textContent=text;
    for(const b of notice.querySelectorAll('button'))b.hidden=b.dataset.do!==action;
    if(text&&!action)noticeTimer=setTimeout(()=>{notice.hidden=true},4300);
    if(action==='restoreDiary')noticeTimer=setTimeout(()=>{notice.hidden=true;removedNote=null},9000);
  }
  function queueDraft(){
    clearTimeout(saveTimer);
    if(saving||!['setup','edit','read'].includes(current)||editingPhoto)return;
    saveTimer=setTimeout(()=>persist().catch(()=>{}),400);
  }
  function signature(r){
    return JSON.stringify([r.name,r.parts,r.sky,r.mood,r.why,r.typed||'',r.font,r.size]);
  }
  function persist(){
    clearTimeout(saveTimer);
    if(!['setup','edit','read'].includes(current)||editingPhoto)return writeQueue;
    const r=readDraft(),slot=r.id||'new';
    const content=r.name.trim()||r.parts.length||r.why.length||r.sky>=0||r.mood>=0||r.typed;
    const next=content&&signature(r)!==baseline?r:null;
    const run=async()=>{
      const revision=draftRev.get(slot)||0;
      if(!next&&!revision)return;
      if(next&&JSON.stringify(drafts.get(slot))===JSON.stringify(next))return;
      const result=await json('/draft',{slot,note:next,revision});
      draftRev.set(slot,result.revision);
      if(next)drafts.set(slot,next);else drafts.delete(slot);
    };
    const task=writeQueue.catch(()=>{}).then(run);
    writeQueue=task;
    task.catch(e=>message('草稿暂未保存。'+e.message));
    return task;
  }
  function newEntry(keys){
    const r=drafts.get('new');fillDraft(r);
    baseline='';
    if(r?.inEditor)toEditor(false,keys);else toSetup(step,false,keys)
  }
  function revise(keys){
    const r=filtered[pageNo];if(!r)return;
    fillDraft(drafts.get(r.id)||r);
    baseline=signature(r);
    toEditor(false,keys)
  }
  async function leaveDraft(keys){
    if(editingPhoto||saving)return;
    saving=true;refresh();
    try{
      await persist();
      if(editingId!==null)showStory(pageNo,keys,-1);
      else showBook(activeMonth,pageNo,keys);
    }catch(e){message('还没保存，文字已留在这里。'+e.message);}
    finally{saving=false;refresh();}
  }
  async function commit(keys){
    if(saving||editingPhoto||previewButton.disabled||!['edit','read'].includes(current))return;
    const note=readDraft(),key=note.id||'new';
    note.parts=note.parts.filter(p=>p.type==='image'||p.value.trim());
    note.name=note.name.trim();note.typed='';
    if(!note.name&&!note.parts.length&&!note.why.length&&note.sky<0&&note.mood<0){message('先写下一点内容吧');return;}
    const body=JSON.stringify(note);
    if(retryBody!==body){retryBody=body;retryKey=crypto.randomUUID();}
    saving=true;clearTimeout(saveTimer);refresh();
    card.setAttribute('aria-busy','true');
    const fields=all('.rx-editor textarea');fields.forEach(el=>el.readOnly=true);
    try{
      await writeQueue.catch(()=>{});
      const result=await json('',{note,revision:draftRev.get(key)||0,requestId:retryKey});
      const saved=fromStorage(result.note),i=records.findIndex(r=>r.id===saved.id);
      if(i<0)records.unshift(saved);else records.splice(i,1,saved);
      draftRev.delete(key);drafts.delete(key);resetTip();retryBody='';message('');
      records.sort((a,b)=>b.at-a.at);
      const month=activeMonth===null?null:saved.month;
      const target=records.filter(r=>month===null||r.month===month).findIndex(r=>r.id===saved.id);
      showBook(month,Math.max(0,target),keys);
      say('已保存。'+fullMonth(saved.month)+'共有 '+monthCount(saved.month)+' 篇');
    }catch(e){message('保存未完成，内容还在。'+e.message);}
    finally{saving=false;card.removeAttribute('aria-busy');fields.forEach(el=>el.readOnly=false);refresh();}
  }
  async function removeDiary(undo=false){
    const r=undo?removedNote:filtered[pageNo];
    if(!r||r.automatic||saving)return;
    if(!undo&&!window.confirm('从日记里移除这一篇？原行程和到访记录会保留。'))return;
    saving=true;
    try{
      const {version}=await json('/remove',{id:r.id,version:r.version,restore:undo},'POST');
      if(undo){
        records.push({...r,version});removedNote=null;message('');
      }else{
        records.splice(records.indexOf(r),1);
        removedNote={...r,version};message('已移除这篇日记','restoreDiary');
      }
      records.sort((a,b)=>b.at-a.at);
      showBook(activeMonth,undo?Math.max(0,records.filter(n=>activeMonth==null||n.month===activeMonth).findIndex(n=>n.id===r.id)):pageNo);
    }catch(e){message(e.message);}
    finally{saving=false;}
  }
  function trailIn(container,r){
    if(!r?.trail?.length)return;
    const route=create('ol','rx-visit');
    route.setAttribute('aria-label','行程到访记录');
    const formatTime=clock=>{
      const match=/^(\d+):(\d\d)$/.exec(clock||'');if(!match)return '';
      const h=Number(match[1]),days=Math.floor(h/24);
      return (days===1?'次日 ':days>1?'第'+(days+1)+'天 ':'')+pad2(h%24)+':'+match[2];
    };
    for(const raw of r.trail){
      const stop={arrive:formatTime(raw.arrive),leave:formatTime(raw.leave),name:raw.name};
      const li=create('li'),time=stop.arrive?(stop.arrive+(stop.leave?' – '+stop.leave:'')):stop.leave?stop.leave+' 离开':'';
      li.append(create('span','',stop.name));if(time)li.append(create('time','',time));route.append(li);
    }
    container.append(route);
  }
  async function open(target,{again=false}={}){
    if(!['initial','book'].includes(current)){
      onStage(current);resizeAll();return;
    }
    const seq=++openRequest,previous=again?null:filtered[pageNo]?.id;
    const now=new Date();todayCode=codeOf(now);latestYear=now.getFullYear();
    activate('book');message('');loadFailed=false;
    find('.rx-fetch').hidden=true;
    log.setAttribute('aria-busy','true');fetching=true;find('[data-do="compose"]').disabled=true;
    try{
      await writeQueue.catch(()=>{});
      const result=await api('/api/diary');
      if(seq!==openRequest||root.hidden)return;
      if(current!=='book')return;
      records.splice(0,records.length,...result.items.map(fromStorage));
      drafts.clear();draftRev.clear();
      for(const item of result.drafts){drafts.set(item.slot,fromStorage(item.note));draftRev.set(item.slot,item.revision);}
      const wanted=target?(target.noteId||'trip-'+target.id+'-'+target.date):previous;
      const month=target?null:activeMonth;
      const pos=records.filter(r=>month==null||r.month===month).findIndex(r=>r.id===wanted);
      showBook(month,again?0:Math.max(0,pos));
      if((target?.noteId||target?.direct)&&pos>=0)showStory(pos);
      if(target&&pos<0)message('这天还没有到访记录，可点右上角的铅笔记下。');
    }catch(e){
      if(seq===openRequest&&!root.hidden){
        loadFailed=true;
        const loadHint=find('.rx-fetch');loadHint.hidden=false;loadHint.textContent='日记未能读取，已保存的内容仍在。';
        message(e.message||'读取失败，请重试','retryLoad');
      }
    }finally{
      if(seq===openRequest){
        fetching=false;log.removeAttribute('aria-busy');find('[data-do="compose"]').disabled=loadFailed;
      }
    }
  }
  function back(keys=false){
    if(current==='book'||current==='initial')return false;
    if(saving||editingPhoto)return true;
    if(current==='archive'||current==='story')showBook(activeMonth,pageNo,keys);
    else if(current==='read')toEditor(true,keys);
    else if(current==='edit'&&!fontPanel.hidden){toggleFormat(false);if(keys)find('[data-do="font"]').focus()}
    else if(current==='setup'&&editingOne)toEditor(false,keys);
    else if(current==='setup'&&step>0)toSetup(step-1,false,keys);
    else leaveDraft(keys);
    return true;
  }
  root.addEventListener('input',queueDraft);
  root.addEventListener('keyup',e=>{if(e.key==='Enter'||e.key==='Backspace')queueDraft()});
  document.addEventListener('visibilitychange',()=>{
   if(document.hidden&&!root.hidden&&!saving)void persist().catch(()=>{});
  });
  window.addEventListener('pagehide',()=>{if(!root.hidden&&!saving)void persist().catch(()=>{});});

root.addEventListener('pointerdown',e=>{
    const target=e.target.closest('[data-do="time"],[data-do="todo"],[data-do="check"]');
    if(target&&current==='edit'&&root.contains(document.activeElement)&&document.activeElement.matches('textarea')&&e.pointerType==='mouse')e.preventDefault()
  });
  root.addEventListener('click',e=>{
    const b=e.target.closest('button[data-do]');
    if(!b||b.disabled||saving||fetching||!root.contains(b))return;
    const action=b.dataset.do,k=e.detail===0;
    if(loadFailed&&action!=='retryLoad'){message('请先重新读取日记','retryLoad');return;}
    cancelPending();
    switch(action){
      case 'retryLoad':void open();break;
      case 'removeDiary':void removeDiary();break;
      case 'restoreDiary':void removeDiary(true);break;
      case 'compose':newEntry(k);break;
      case 'leave':leaveDraft(k);break;
      case 'save':commit(k);break;
      case 'archive':openYear(k);break;
      case 'closeArchive':showBook(activeMonth,pageNo,k);break;
      case 'allDates':showBook(null,0,k);break;
      case 'prevYear':archiveYear--;drawYear();break;
      case 'nextYear':archiveYear++;drawYear();break;
      case 'month':{
        const m=b.dataset.month==='all'?null:Number(b.dataset.month);
        showBook(m,m===activeMonth?pageNo:0,k);break
      }
      case 'older':turn(1);break;
      case 'newer':turn(-1);break;
      case 'openStory':{
        const target=Number(b.dataset.pos);
        if(k||(performance.now()>=ignoreClickUntil&&target===actualPosition()&&Math.abs(belt.scrollLeft-target*widthOf())<3)){
          if(drafts.has(filtered[target]?.id)){selectPage(target);revise(k);}
          else showStory(target,k);
        }
        break
      }
      case 'closeStory':showBook(activeMonth,pageNo,k);break;
      case 'revise':revise(k);break;
      case 'pick':picked(b.dataset.value,k);break;
      case 'step':{
        if(Number(b.dataset.step)===step)break;
        toSetup(Number(b.dataset.step),editingOne,k);break
      }
      case 'previous':toSetup(step-1,false,k);break;
      case 'next':toSetup(step+1,false,k);break;
      case 'change':toSetup(Number(b.dataset.slot),true,k);break;
      case 'clear':{
        if(step===0)data.sky=-1;else if(step===1)data.mood=-1;else data.why.clear();
        updatePicks();say('已清除'+types[step]);break
      }
      case 'custom':adding.hidden=false;custom.focus();break;
      case 'dismiss':custom.value='';hideCustom();if(k)grid.querySelector('.rx-other').focus();break;
      case 'add':if(appendReason()&&k)grid.querySelector('.rx-other').focus();break;
      case 'write':toEditor(false,k);break;
      case 'backSetup':toSetup(returnStep,false,k);break;
      case 'time':toggleFormat(false);insertTime();break;
      case 'todo':toggleFormat(false);addTodo();break;
      case 'photo':toggleFormat(false);prepImage=caret();file.click();break;
      case 'font':toggleFormat(fontPanel.hidden);break;
      case 'format':{
        const prop=b.dataset.format;data[prop]=prop==='size'?Number(b.dataset.key):b.dataset.key;
        updateFormat();rememberFont();say('正文字体 '+fontList.find(([key])=>key===data.font)[1]+'，'+data.size+' 像素');break
      }
      case 'remove':cut(b.closest('.rx-task,figure'));break;
      case 'undo':restore();break;
      case 'check':toggleCheck(b);break;
      case 'read':openPreview();if(k&&current==='read')find('[data-do="edit"]').focus({preventScroll:true});break;
      case 'edit':toEditor(true,k);break;
    }
    if(!['save','leave','compose','revise'].includes(action))queueDraft();
  });
  root.addEventListener('keydown',e=>{
    if(['book','story'].includes(current)&&!e.altKey&&!e.shiftKey&&!e.metaKey&&!e.ctrlKey&&['ArrowLeft','ArrowRight'].includes(e.key)){
      e.preventDefault();turn(e.key==='ArrowRight'?1:-1);
      if(current==='book')belt.children[pageNo]?.firstElementChild.focus({preventScroll:true});
      return
    }
    if(e.key!=='Escape'||e.isComposing||e.defaultPrevented)return;
    if(back(true)){e.preventDefault();e.stopPropagation();}
  });
  const first=normal();blocks.append(first);lastBody=first;lastText=first;
  setupFonts();try{loadPrefs({privateContent:JSON.parse(localStorage.getItem('rx:diary:font'))})}catch{}renderSetup();refresh();
  setupArrows();
  window.addEventListener('resize',resizeAll);
  if(document.fonts)document.fonts.ready.then(resizeAll);
  return {open,isNested:()=>!['initial','book'].includes(current),back,pause(){
    openRequest++;cancelPending();clearTarget();
    if(!saving&&!editingPhoto)void persist().catch(()=>{});
  }};
}
