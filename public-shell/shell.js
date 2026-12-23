import {mountUi} from '/navigation.js';
mountUi(document);

// 同一首页入口只做路由，在路上的判断由 app.js/liveEntryOf 完成。
document.addEventListener('click',event=>{
  const button=event.target.closest('[data-go]');
  if(!button)return;
  if(button.dataset.go==='home'){
    window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
    return;
  }
  location.href='/?view='+encodeURIComponent(button.dataset.go);
});
