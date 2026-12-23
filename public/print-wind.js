// 以胶带为固定端。纸角沿斜轴卷成圆弧，纸面各处的弧长在运动中不变。
const weights=[
  {span: .099, angle:2.16, duration:3100, sway:.28},
  {span: .133, angle:2.66, duration:2640, sway:.41},
  {span: .164, angle:2.94, duration:2230, sway:.56}
];
const strips=48;
const nx=.62, ny=Math.sqrt(1-nx*nx);
const clamp=x=>Math.max(0,Math.min(1,x));
const ease=x=>clamp(x)**2*(3-2*clamp(x));

export function gust(t){
  // 一次主风、一阵较弱的余风，随后静止。
  return ease(t/.31)*(1-ease((t-.31)/.36))+.24*ease((t-.59)/.15)*(1-ease((t-.74)/.26));
}

// 每条斜截线的两个端点。远离卷角处保留一片平面，靠近顶点时加密。
export function curlMesh(w,h,strength,level=1,left=false,out=new Float32Array((strips+4)*8)){
  const cfg=weights[level],span=Math.min(w,h*1.09,177)*cfg.span;
  const angle=cfg.angle*clamp(strength),radius=angle>0?span/angle:0;
  let n=0;
  const emit=(x,y,z,theta)=>{
    out[n++]=left?w-x:x;out[n++]=y;out[n++]=z;out[n++]=theta;
  };
  function section(d){
    const arc=Math.max(0,span-d),a=angle*arc/span;
    const shortening=angle?arc-radius*Math.sin(a):0;
    const z=radius*(1-Math.cos(a));
    const x=Math.min(w,d/nx),y=Math.max(0,(d-w*nx)/ny);
    const u=Math.max(0,(d-h*ny)/nx),v=Math.min(h,d/ny);
    emit(w-x-shortening*nx,h-y-shortening*ny,z,a);
    emit(w-u-shortening*nx,h-v-shortening*ny,z,a);
  }
  section(w*nx+h*ny);
  section(Math.max(w*nx,h*ny));
  section(Math.min(w*nx,h*ny));
  for(let i=0;i<=strips;i++)section(span*(1-i/strips));
  return out;
}

const vertex=`
attribute vec4 point;
uniform vec2 size;
uniform float side;
varying float angle;
void main(){
 vec2 xy=point.xy-vec2(.13*side,.34)*point.z;
 gl_Position=vec4(xy/size*vec2(2.,-2.)+vec2(-1.,1.),-point.z/50.,1.);
 angle=point.w;
}`;
const fragment=`
precision mediump float;
varying float angle;
void main(){
 float shade=sin(angle);
 vec3 ivory=vec3(1.,.992,.965);
 // 掠射角处的暗线、纸张背面及卷起的反光。
 float edge=exp(-pow(abs(angle-1.24)*4.2,2.));
 vec3 face=ivory*(1.-.085*shade-.17*edge);
 vec3 back=mix(vec3(.78,.745,.66),vec3(1.,.988,.93),smoothstep(1.24,2.5,angle));
 gl_FragColor=vec4(mix(face,back,smoothstep(1.21,1.33,angle)),1.);
}`;
function webgl(canvas,gl){
  const program=gl.createProgram();
  for(const [type,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
    const shader=gl.createShader(type);
    gl.shaderSource(shader,src);gl.compileShader(shader);
    gl.attachShader(program,shader);gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  const pos=gl.getAttribLocation(program,'point');
  gl.vertexAttribPointer(pos,4,gl.FLOAT,false,0,0);gl.enableVertexAttribArray(pos);
  const size=gl.getUniformLocation(program,'size'),side=gl.getUniformLocation(program,'side');
  gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
  return function webglDraw(mesh,w,h,left){
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniform2f(size,w,h);gl.uniform1f(side,left?-1:1);
    gl.bufferData(gl.ARRAY_BUFFER,mesh,gl.DYNAMIC_DRAW);
    gl.drawArrays(gl.TRIANGLE_STRIP,0,mesh.length/4);
  };
}

// 没有 WebGL 时复用相同截线和投影，分正反两面填色。
function software(canvas){
  const ctx=canvas.getContext('2d');
  if(!ctx)throw Error('canvas unavailable');
  return function canvasDraw(mesh,w,h,left){
    ctx.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
    ctx.clearRect(0,0,w,h);
    const x=i=>mesh[i]-(left?-.13:.13)*mesh[i+2],y=i=>mesh[i+1]-.34*mesh[i+2];
    const line=i=>ctx.lineTo(x(i),y(i));
    let tip=24;
    for(let i=32;i<mesh.length;i+=8)if((left?-1:1)*x(i)*nx+y(i)*ny>(left?-1:1)*x(tip)*nx+y(tip)*ny)tip=i;
    function fill(a,b,colors){
      if(a===b)return;
      const dx=left?-nx:nx;
      const len=(x(b)-x(a))*dx+(y(b)-y(a))*ny;
      const ink=ctx.createLinearGradient(x(a),y(a),x(a)+dx*len,y(a)+ny*len);
      colors.forEach((c,i)=>ink.addColorStop(i/(colors.length-1),c));
      ctx.beginPath();
      for(let i=a;i<=b;i+=8)line(i);
      for(let i=b;i>=a;i-=8)line(i+4);
      ctx.closePath();ctx.fillStyle=ink;ctx.fill();
    }
    const last=mesh.length-8;
    fill(0,tip,['#fffdf6','#fffdf6','#fffdf6','#fffdf6','#fffdf6','#fffdf6','#fffdf6','#fffdf6','#fffdf6',mesh[last+3]>.4?'#f6f1e6':'#fffdf6']);
    fill(tip,last,['#beb6a6','#f3ecda','#fffbed']);
  };
}

// 以所抓纸角为局部原点。折线垂直于拉力，纸背过半圈后沿切线延伸，避免卷穿纸面。
export function dragFold(w,h,left,top,dx,dy){
  const length=Math.hypot(dx,dy);
  if(length<.1)return null;
  const x=Math.abs(dx)+length*.22,y=Math.abs(dy)+length*.22;
  const u=Math.max(.38,Math.min(.925,x/Math.hypot(x,y))),v=Math.sqrt(1-u*u);
  const inward=(left?dx:-dx)*u+(top?dy:-dy)*v;
  const pull=length*.83+inward*.17;
  // 上角受胶带约束，下角留出更长的自由边。
  const span=Math.min(u*w*(top ? .29 : .8),v*h*.69,w*.46,78)*(1-Math.exp(-pull/54));
  const angle=1.32+3.95*(1-Math.exp(-pull/56)),radius=span/angle;
  const project=.28,turn=Math.atan(1/project);
  const point=(a,b)=>[left?a:w-a,top?b:h-b];
  function strip(start,end,steps){
    const a=[],b=[];
    let depth;
    for(let i=0;i<=steps;i++){
      const t=start+(end-start)*i/steps,arc=radius*t,d=span-arc;
      const theta=Math.min(t,Math.PI);
      const offset=arc+radius*(Math.max(0,t-Math.PI)-Math.sin(theta)+project*(1-Math.cos(theta)));
      depth=d+offset;
      a.push(point(d/u+u*offset,v*offset));
      b.push(point(u*offset,d/v+v*offset));
    }
    return {points:[...b,...a.reverse()],depth};
  }
  const front=strip(0,turn,12),back=strip(turn,angle,18);
  return {
    outline:[point(w,0),point(w,h),point(0,h),...front.points],
    front:front.points,back:back.points,
    direction:Math.atan2(left?u:-u,top?-v:v),span,edge:front.depth,tip:back.depth
  };
}

function paperSurface(button){
  const face=document.createElement('span'),shadow=document.createElement('span');
  face.className='paper-face';shadow.className='paper-shadow';
  shadow.setAttribute('aria-hidden','true');
  face.append(...button.childNodes,shadow);button.append(face);
  for(const corner of ['tl','tr','bl','br']){
    const grip=document.createElement('span');
    grip.className='paper-grip';grip.dataset.corner=corner;
    grip.setAttribute('aria-hidden','true');button.append(grip);
  }
  const polygon=points=>'polygon('+points.map(([x,y])=>x.toFixed(2)+'px '+y.toFixed(2)+'px').join(',')+')';
  return shape=>{
    if(!shape){
      button.removeAttribute('data-paper-fold');face.removeAttribute('style');return;
    }
    const {outline,front,back,direction,edge,tip,span}=shape;
    face.style.clipPath=polygon(outline);
    face.style.setProperty('--fold-front',polygon(front));
    face.style.setProperty('--fold-back',polygon(back));
    face.style.setProperty('--fold-angle',direction+'rad');
    face.style.setProperty('--fold-edge',edge+'px');
    face.style.setProperty('--fold-tip',tip+'px');
    face.style.setProperty('--fold-shine',(edge+(tip-edge)*.42)+'px');
    face.style.setProperty('--fold-base',span+'px');
    if(!button.hasAttribute('data-paper-fold'))button.dataset.paperFold='';
  };
}

export function mountPrintWind(button,dialog){
  const media=matchMedia('(prefers-reduced-motion: reduce)');
  let canvas,draw,raf=0,timer=0,held=false,visible=true,level=1,left=false;
  let start=0,pressure=0,previous=0,enabled=false,w=0,h=0,peak=1;
  let pointer=null,heldAt=0,ignoreClickUntil=0,chosen=1;
  const canMove=()=>visible&&button.classList.contains('breeze')&&!document.hidden&&!dialog.open&&
    document.body.dataset.view==='home'&&!media.matches;
  const mesh=curlMesh(1,1,0);
  const stopped=()=>{
    clearTimeout(timer);cancelAnimationFrame(raf);timer=raf=0;
    button.removeAttribute('data-wind');
    button.style.removeProperty('--paper-air');button.style.removeProperty('--paper-tilt');
    button.style.removeProperty('--paper-side');
    if(canvas)canvas.hidden=true;
  };
  function init(){
    canvas=document.createElement('canvas');
    canvas.className='wind-paper';canvas.setAttribute('aria-hidden','true');
    const gl=canvas.getContext('webgl',{alpha:true,antialias:true,depth:true});
    if(!gl){draw=software(canvas);button.prepend(canvas);return}
    try{draw=webgl(canvas,gl)}
    catch{fallback();return}
    canvas.addEventListener('webglcontextlost',()=>{
      stopped();canvas.remove();fallback();if(enabled)play(chosen);
    },{once:true});
    button.prepend(canvas);
  }
  function fallback(){
    canvas=document.createElement('canvas');canvas.className='wind-paper';canvas.hidden=true;
    canvas.setAttribute('aria-hidden','true');draw=software(canvas);button.prepend(canvas);
  }
  function tick(now){
    if(!enabled)return;
    const t=Math.max(0,now-start)/weights[level].duration;
    const dt=Math.max(0,Math.min(65,now-previous));previous=now;
    pressure+=((held?1:0)-pressure)*(1-Math.exp(-dt/(held?34:88)));
    const air=gust(t)*peak*(1-pressure);
    if(t>=1){
      stopped();
      later();
      return;
    }
    draw(curlMesh(w,h,air,level,left,mesh),w,h,left);
    button.style.setProperty('--paper-air',air.toFixed(4));
    button.style.setProperty('--paper-side',left?'-1':'1');
    button.style.setProperty('--paper-tilt',((left?1:-1)*weights[level].sway*air).toFixed(3)+'deg');
    if(!button.hasAttribute('data-wind'))button.dataset.wind='curl';
    canvas.hidden=false;
    raf=requestAnimationFrame(tick);
  }
  function later(){
    clearTimeout(timer);
    if(enabled)timer=setTimeout(()=>play(chosen,Math.random()<.2,.88+Math.random()*.12),4000+8000*Math.random());
  }
  function play(strength=1,fromLeft=false,amount=1){
    if(!enabled||grip?.active)return;
    clearFold();stopped();level=strength;left=fromLeft;peak=amount;
    w=button.offsetWidth;h=button.offsetHeight;
    if(!w||!h)return;
    if(!canvas)try{init()}catch{canvas=null;return;}
    const scale=Math.min(2.5,Math.max(1.5,devicePixelRatio));
    const width=Math.round(w*scale),height=Math.round(h*scale);
    if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
    start=previous=performance.now();
    raf=requestAnimationFrame(tick);
  }
  function sync(){
    const next=canMove();
    if(next===enabled)return;
    enabled=next;
    if(grip?.active)ignoreClickUntil=performance.now()+500;
    cancelGrip();clearFold();stopped();
    button.toggleAttribute('data-flex',enabled);
    if(enabled)timer=setTimeout(()=>play(chosen),740);
  }
  const watch=new MutationObserver(sync);
  for(const [el,attr] of [[button,'class'],[dialog,'open'],[document.body,'data-view']])watch.observe(el,{attributes:true,attributeFilter:[attr]});
  if(typeof IntersectionObserver==='function')new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync()}).observe(button);
  media.addEventListener('change',sync);document.addEventListener('visibilitychange',sync);
  let grip=null,foldFrame=0;
  const paint=paperSurface(button);
  function clearFold(){
    cancelAnimationFrame(foldFrame);foldFrame=0;
    if(button.hasAttribute('data-paper-fold'))paint(null);
  }
  function cancelGrip(){
    const id=pointer;
    grip=null;pointer=null;held=false;pressure=0;
    if(id!==null&&button.hasPointerCapture(id))button.releasePointerCapture(id);
  }
  button.addEventListener('pointerdown',e=>{
    if(!e.isPrimary||e.button!==0||pointer!==null)return;
    ignoreClickUntil=0;
    if(!enabled)return;
    if(foldFrame){clearFold();later()}
    pointer=e.pointerId;held=true;heldAt=performance.now();
    const box=button.getBoundingClientRect(),m=new DOMMatrixReadOnly(getComputedStyle(button).transform);
    const x=e.clientX-box.left-box.width/2,y=e.clientY-box.top-box.height/2;
    const width=button.offsetWidth,height=button.offsetHeight;
    grip={x:e.clientX,y:e.clientY,width,height,c:m.a,s:m.b,
      fx:.5+(x*m.a+y*m.b)/width,fy:.5+(y*m.a-x*m.b)/height,
      scrollable:e.pointerType==='touch'&&!e.target.closest('.paper-grip'),
      threshold:e.pointerType==='mouse'?5:8,active:false};
  });
  function render(g,scale){
    paint(dragFold(g.width,g.height,g.left,g.top,g.dx*scale,g.dy*scale));
  }
  function move(e){
    if(e.pointerId!==pointer||!grip)return;
    const g=grip,x=e.clientX-g.x,y=e.clientY-g.y;
    g.dx=x*g.c+y*g.s;g.dy=y*g.c-x*g.s;
    if(!g.active){
      if(Math.hypot(x,y)<g.threshold)return;
      // 中部竖滑交给页面。浏览器发出 pointercancel 之前也不闪出折角。
      if(g.scrollable&&Math.abs(y)>Math.abs(x)){
        ignoreClickUntil=performance.now()+500;
        cancelGrip();return;
      }
      // 起手靠边时锁定纸角。从中间拖则由第一段运动选角，越过中线也不跳边。
      g.left=Math.abs(g.fx-.5)>.2?g.fx<.5:g.dx<0;
      g.top=Math.abs(g.fy-.5)>.2?g.fy<.5:g.dy<-Math.abs(g.dx)*.5;
      g.active=true;stopped();button.setPointerCapture(pointer);
    }
    if(!foldFrame)foldFrame=requestAnimationFrame(()=>{foldFrame=0;render(g,1)});
  }
  window.addEventListener('pointermove',move,true);
  function release(e){
    if(pointer===null||(e.pointerId!=null&&e.pointerId!==pointer))return;
    const g=grip;
    cancelGrip();
    if(g.active){
      ignoreClickUntil=performance.now()+500;
      cancelAnimationFrame(foldFrame);
      if(e.type!=='pointerup'){clearFold();later();return}
      const at=performance.now();
      function settle(now){
        const t=clamp((now-at)/410);
        if(t===1){clearFold();later();return}
        render(g,(1-t*t)**3);
        foldFrame=requestAnimationFrame(settle);
      }
      settle(at);
    }else if(e.type==='pointerup'&&performance.now()-heldAt>=520&&enabled){
      // 长按是一回压纸动作，松手不打开助手。新触点和键盘激活仍走原入口。
      ignoreClickUntil=performance.now()+500;
      pressure=1;play(chosen,false,.85);
    }
  }
  for(const event of ['pointerup','pointercancel'])window.addEventListener(event,release,true);
  button.addEventListener('lostpointercapture',e=>{if(e.target===button)release(e)});
  window.addEventListener('blur',release);
  window.addEventListener('resize',release);
  button.addEventListener('click',e=>{
    if(e.detail>0&&performance.now()<ignoreClickUntil){
      ignoreClickUntil=0;e.preventDefault();e.stopImmediatePropagation();
    }
  },true);
  sync();
  return strength=>{
    if(!Number.isInteger(strength)||!weights[strength])return;
    chosen=strength;sync();play(chosen);
  };
}
