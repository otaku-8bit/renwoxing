// The ink on the button and the paper in flight share one drawing and one crease.
const duration = 980;
const samples = 64;
const clamp=n=>Math.min(1,Math.max(0,n));
const mix=(a,b,t)=>a+(b-a)*t;
const span=(p,a,b)=>clamp((p-a)/(b-a));
const smooth=t=>t*t*(3-2*t);
const ease=(p,a,b)=>smooth(span(p,a,b));

function paperArtist(g,W,H,X,Y,pixelRatio,buttonHeight=0){
  // Fit the same arc to the space between the current icon and the right edge.
  const stretch=Math.max(.45,(W-X)/332);
  const lift=Math.min(1.5,Y/568);
  function arcY(x){
    const u=(x-X)/stretch;
    return Y-lift*(.23*u+.00062*u*u+.0000027*u*u*u);
  }
  function pose(t){
    const wind=ease(t,0,.127)*(1-ease(t,.136,.249));
    const travel=span(t,.186,.799);
    const x=X-4.4*wind+510*stretch*travel**1.62;
    const rise=ease(t,.107,.375);
    const y=arcY(x)+1.35*wind-6.2*rise;
    const slope=Math.atan2(arcY(x+1)-arcY(x-1),2);
    const turn=(slope+.36)*ease(t,.19,.46)-.095*rise+.09*wind;
    const scale=1+.7*ease(t,.12,.475)-.43*ease(t,.47,.77);
    const tail=x-12*scale;
    // On a wide screen, keep the fold closed to the left until takeoff.
    const front=(tail-62*stretch)*ease(t,.19,.31);
    return {x,y,turn,scale,front};
  }
  function grad(x1,y1,x2,y2,...colors){
    const a=g.createLinearGradient(x1,y1,x2,y2);
    colors.forEach((c,i)=>a.addColorStop(i/(colors.length-1),c));return a;
  }
  function shade(y,blur,color){
    g.shadowColor=color;g.shadowBlur=blur*pixelRatio;g.shadowOffsetY=y*pixelRatio;
  }
  // A tapered nib with fixed pressure variations, so the ink does not shimmer in flight.
  function nib(a,b,size,color,seed,overrun=0){
    const dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
    if(len<.2)return;
    g.save();g.translate(...a);g.rotate(Math.atan2(dy,dx));
    const side=(t,dir)=>{
      const bend=Math.sin(Math.PI*t)*(.16*Math.sin(9*t+seed)+.26*Math.cos(seed*3));
      const pressure=.96+.13*Math.cos(10*t+seed)+.08*Math.sin(17*t-seed);
      const taper=.58+.42*Math.min(1,(1-t)*6,t*8);
      g.lineTo(t*(len+overrun),bend+dir*.5*size*pressure*taper);
    };
    g.beginPath();
    for(let i=0;i<=24;i++)side(i/24,1);
    for(let i=24;i>=0;i--)side(i/24,-1);
    g.closePath();g.fillStyle=color;g.fill();g.restore();
  }
  function sheet(points,color){
    g.beginPath();g.moveTo(...points[0]);
    for(const p of points.slice(1))g.lineTo(...p);
    g.closePath();g.fillStyle=color;g.fill();
  }
  function plane(t,where){
    const {x,y,turn,scale}=where;
    if(x>W+55)return;
    const far=ease(t,.076,.258);
    const near=ease(t,.132,.33);
    const bank=Math.sin(Math.PI*span(t,.305,.695));
    const raised=ease(t,.095,.223);
    const paper=ease(t,.063,.212);
    const point=[17.7,-9.4], spine=[-6.55,1.2];
    // The noses of both wings share a fixed crease. The far edge lifts first.
    const backTip=[-16.9+far*4.3,-4.45-far*5.5+3.15*bank];
    const keel=[-8.15-1.4*near,10.35-.35*near+bank*1.55];
    const frontTip=[3.35-4.2*near,11.1-5.6*near+5.6*bank];
    const notch=[mix(spine[0],frontTip[0],.455),mix(spine[1],frontTip[1],.455)];
    g.save();g.translate(x,y);g.rotate(turn);g.scale(scale,scale);
    if(paper>0){
      g.save();g.globalAlpha=paper;shade(4.5*raised,2.1+4*raised,'#1f302c69');
      sheet([backTip,point,frontTip,notch,keel,spine],'#f8f6e7');
      g.shadowColor='transparent';
      sheet([backTip,point,spine],grad(-9,-9,-5,3,'#fffef4','#dbe3cb','#859578'));
      sheet([keel,spine,point],grad(-9,2,-5,9,'#779778','#c9ceb0'));
      sheet([spine,point,frontTip],grad(-2,0,2,10,'#fffdf4','#f4efdd','#d8dec7'));
      g.restore();
    }
    const rgb=[255,253,237].map((v,i)=>Math.round(mix(v,[43,66,54][i],raised)));
    const body='rgb('+rgb.join(',')+')';
    const weight=1.85-.81*raised;
    nib(backTip,point,weight*.99,body,1.7,.62);
    nib(point,frontTip,weight*1.13,body,5.75,.3);
    nib(frontTip,spine,weight*.89,body,8.65,.48);
    nib(spine,backTip,weight,body,2.36,.59);
    nib(spine,keel,weight*.88,body,3.7,.29);
    nib(keel,notch,weight*.88,body,.8,.4);
    nib(spine,point,weight*.82,body,7.4,.73);
    if(raised===1){g.restore();return;}
    g.save();g.globalAlpha=.73*(1-raised);
    const distance=notch[0]-spine[0];
    for(let k=1;k<=3;k++){
      const f=k*.21;
      nib([spine[0]+f*distance-.3,mix(spine[1],notch[1],f)+.65],
          [mix(spine[0],keel[0],.27+.2*k)+.42,mix(spine[1],keel[1],.27+.2*k)-.2],
          .65,body,k);
    }
    g.globalAlpha=.35*(1-raised);nib([backTip[0]+.9,backTip[1]+1.25],[mix(backTip[0],point[0],.32),mix(backTip[1],point[1],.32)+1],.72,body,3.2);
    g.restore();g.restore();
  }
  
  // Four short ink marks, attached to the tail. Fade the entire trail
  // before the plane exits so no orphan dots remain over the calendar.
  function trail(t,{x,scale,front}){
    const opacity=ease(t,.22,.31)*(1-ease(x,W-48,W));
    if(!opacity)return;
    const step=1/Math.hypot(1,(arcY(x+1)-arcY(x-1))/2);
    const tail=x-16*scale*step;
    g.save();
    g.lineCap='round';
    g.lineWidth=1.55;
    for(let i=0;i<4;i++){
      const b=tail-i*10*step,a=b-4.6*step;
      const start=Math.max(X-16,front);
      if(a<=start)break;
      const y=arcY((a+b)/2);
      const onButton=y>Y-buttonHeight/2 && t<.39;
      g.globalAlpha=opacity*ease(a,start,start+5)*(1-i*.1);
      g.strokeStyle=onButton?'#fffbec':'#335546';
      g.beginPath();
      g.moveTo(a,arcY(a));
      g.lineTo(b,arcY(b));
      g.stroke();
    }
    g.restore();
  }
  // A paper curl progresses only where the flight path has already passed.
  function seam(t,front){
    const top=[],bottom=[],curl=[];
    const force=ease(t,.258,.92);
    const finish=ease(t,.69,1);
    const end=Math.max(0,Math.min(W,front));
    for(let i=0;i<=samples;i++){
      const x=end*i/samples;
      const release=front-x;
      const spread=mix(force*smooth(clamp(release/((136+94*force)*stretch))),1,finish);
      const pressure=smooth(clamp(release/(62*stretch)));
      const width=pressure*(12+8*force)*(1-spread);
      const y=arcY(x);
      top.push([x,mix(y,-30,spread)-width]);
      bottom.push([x,mix(y,H+30,spread)+width]);
      curl.push((3+9*Math.sin(Math.PI*spread))*pressure*(1-spread));
    }
    return {top,bottom,curl};
  }
  function lip(points,curl,side){
    // Close the ribbon past the viewport. A normal offset at x=0 alone
    // would leave the end of the paper floating inside the screen.
    const outer=points.map(([x,y],i)=>{
      const next=points[Math.min(i+1,samples)],prev=points[Math.max(0,i-1)];
      const dx=next[0]-prev[0],dy=next[1]-prev[1];
      const h=side*curl[i]/(Math.hypot(dx,dy)||1);
      return [x-dy*h,y+dx*h];
    });
    const last=points[samples];
    function band(fraction){
      g.beginPath();
      g.moveTo(-12,points[0][1]);
      for(const p of points)g.lineTo(...p);
      if(last[0]>=W)g.lineTo(W+12,last[1]);
      for(let i=samples;i>=0;i--){
        const x=mix(points[i][0],outer[i][0],fraction);
        const y=mix(points[i][1],outer[i][1],fraction);
        if(i===samples&&last[0]>=W)g.lineTo(W+12,y);
        g.lineTo(x,y);
        if(i===0)g.lineTo(-12,y);
      }
      g.closePath();
      g.fill();
    }
    g.save();
    shade(-side*2,4,'#2635254d');
    g.fillStyle=side<0?'#dedbc9':'#d5d5bf';
    band(1);
    g.shadowColor='transparent';
    g.fillStyle='#fffdf1';
    band(.78);
    g.restore();
  }
  function draw(t){
    g.clearRect(0,0,W,H);
    const where=pose(t);
    if(where.front>0&&t<1){
      const {top,bottom,curl}=seam(t,where.front);
      lip(top,curl,-1);
      lip(bottom,curl,1);
    }
    trail(t,where);
    plane(t,where);
  }
  function frame(t,button){
    const {top,bottom}=seam(t,pose(t).front);
    const points=top.concat(bottom.reverse());
    const point=(x,y)=>x.toFixed(2)+'px '+y.toFixed(2)+'px';
    const page=points.map(([x,y])=>point(x,y)).join(',');
    // Clip the fading button to the visible part of the cover.
    const cut=points.map(([x,y])=>point(x-button.left,y-button.top));
    cut.push(cut[0]);
    return {
      page:{clipPath:'polygon('+page+')'},
      button:{clipPath:'polygon(evenodd,0 0,100% 0,100% 100%,0 100%,0 0,'+cut.join(',')+')'}
    };
  }
  function revealed(t,x,y){
    const front=pose(t).front;
    if(front<=x)return false;
    const {top,bottom}=seam(t,front);
    const i=Math.round(clamp(x/Math.min(W,front))*samples);
    return y>=top[i][1]+4 && y<=bottom[i][1]-4;
  }
  return {draw,frame,revealed};
}

export function createPlanDeparture(icon,preference){
  const ink=icon?.getContext('2d');
  if(ink){
    ink.scale(3,3);
    paperArtist(ink,40,30,20,15,3).draw(0);
  }

  const root=document.documentElement;
  let active=null;
  function cancel(){
    if(!active)return;
    active.cancelled=true;
    active.finish();
  }

  function start(button,enter){
    if(active)return;
    if(!ink || !button.contains(icon) || preference?.matches ||
       !document.startViewTransition || !root.animate || !window.KeyframeEffect ||
       !('pseudoElement' in KeyframeEffect.prototype) || !CSS.supports('view-transition-name: journal-flight')){
      enter();
      return;
    }

    const W=innerWidth,H=innerHeight;
    const canvas=document.createElement('canvas');
    canvas.className='journal-flight';
    canvas.setAttribute('aria-hidden','true');
    const ratio=Math.min(devicePixelRatio||1,2,Math.sqrt(3000000/(W*H)));
    canvas.width=Math.round(W*ratio);
    canvas.height=Math.round(H*ratio);
    // A GPU-backed live snapshot can retain strips of earlier curls in
    // Android WebView. Use a raster surface for this short-lived overlay.
    const g=canvas.getContext('2d',{willReadFrequently:true});
    if(!g){enter();return;}
    g.scale(canvas.width/W,canvas.height/H);
    root.classList.add('opening-journal');
    const rect=icon.getBoundingClientRect();
    const buttonRect=button.getBoundingClientRect();
    const X=rect.left+rect.width/2,Y=rect.top+rect.height/2;
    if(!rect.width||Y<=0||Y>=H||X>=W||X<=0){
      root.classList.remove('opening-journal');
      enter();
      return;
    }
    const artist=paperArtist(g,W,H,X,Y,ratio,buttonRect.height);
    let frameId=0,transition,animation,buttonFold;
    const flight={cancelled:false,finish};
    active=flight;

    function clean(){
      if(active!==flight)return;
      active=null;
      cancelAnimationFrame(frameId);
      // A filled WAAPI effect can outlive its view-transition pseudo in WebView.
      buttonFold?.cancel();
      animation?.cancel();
      document.removeEventListener('click',intercept,true);
      window.removeEventListener('resize',finish);
      document.removeEventListener('visibilitychange',finish);
      preference?.removeEventListener('change',finish);
      root.classList.remove('opening-journal');
      canvas.remove();
    }
    function finish(){
      if(active!==flight)return;
      transition?.skipTransition();
      clean();
    }
    function intercept(event){
      // A quick second tap on the old cover must not select an unseen date.
      if(event.detail && !event.target.closest?.('#page-back, #page-path') &&
         !artist.revealed((animation?.currentTime||0)/duration,event.clientX,event.clientY)){
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      const {clientX,clientY}=event;
      finish();
      // During a view transition WebView may hit-test the root snapshot.
      // Forward just that tap, and only to a visible plan control.
      if(event.detail && event.target===root){
        transition.finished.then(()=>{
          if(active || document.body.dataset.view!=='plan')return;
          const hit=document.elementFromPoint(clientX,clientY);
          const control=hit?.closest('button, input, label');
          if(control?.closest('#plan-page-heading, #page-back, #page-path'))control.click();
        },()=>{});
      }
    }
    function paint(){
      if(active!==flight)return;
      const t=clamp(animation.currentTime/duration);
      artist.draw(t);
      if(t<1)frameId=requestAnimationFrame(paint);
    }
    try{
      artist.draw(0);
      transition=document.startViewTransition(()=>{
        if(flight.cancelled)return;
        enter();
        if(active===flight)document.body.append(canvas);
      });
    }catch{
      clean();
      enter();
      return;
    }
    window.addEventListener('resize',finish);
    document.addEventListener('visibilitychange',finish);
    preference?.addEventListener('change',finish);
    document.addEventListener('click',intercept,true);
    transition.finished.then(clean,clean);
    transition.ready.then(()=>{
      if(active!==flight)return;
      // Only clip the live date page. Use its animation clock for both the
      // paper edge and the plane so a dropped frame cannot separate them.
      const frames=Array.from({length:49},(_,i)=>artist.frame(i/48,buttonRect));
      buttonFold=root.animate(frames.map(frame=>frame.button),{
        duration,fill:'both',pseudoElement:'::view-transition-group(journal-button)'
      });
      animation=root.animate(frames.map(frame=>frame.page),{
        duration,fill:'both',pseudoElement:'::view-transition-new(root)'
      });
      paint();
    }).catch(finish);
  }
  return {start,cancel};
}

