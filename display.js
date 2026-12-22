(function(){
  'use strict';
  const root=document.getElementById('bokanDisplay');
  if(!root)return;
  const $=id=>document.getElementById(id);
  const state=$('displayState');
  const restore=()=>{root.classList.remove('is-minimized');$('displayRestore').setAttribute('aria-expanded','true');};
  const minimize=()=>{root.classList.add('is-minimized');$('displayRestore').setAttribute('aria-expanded','false');};
  $('displayRestore').addEventListener('click',restore);
  $('displayMinimize').addEventListener('click',minimize);
  $('displayExit').addEventListener('click',minimize);
  $('displayPlay').addEventListener('click',()=>{root.classList.remove('display-off');const page=document.querySelector('.page.active');const id=page&&page.id;const target=id==='page-pro'?'proPlayBtn':id==='page-audio'?'playBtn':id==='page-composer'?'playSequence':null;const b=target&&$(target);if(b){b.click();state.textContent='فرمان پخش ارسال شد';}else{state.textContent='ابتدا وارد آزمایشگاه، آهنگ‌ساز یا استودیوی حرفه‌ای شو';}});
  $('displayStop').addEventListener('click',()=>{['proStopBtn','stopBtn','proStopSeqBtn'].forEach(id=>{const b=$(id);if(b)b.click();});state.textContent='متوقف شد';});
  $('displayPower').addEventListener('click',()=>{if(!root.classList.contains('display-off')){['proStopBtn','stopBtn','proStopSeqBtn'].forEach(id=>{const b=$(id);if(b)b.click();});root.classList.add('display-off');state.textContent='نمایشگر خاموش است';}else{root.classList.remove('display-off');state.textContent='نمایشگر روشن شد؛ برای پخش دکمه ▶ را بزن';}});
  $('displayPlay').setAttribute('aria-label','پخش یا مکث');
  root.querySelectorAll('[data-display-size]').forEach(b=>b.addEventListener('click',()=>{
    const size=b.dataset.displaySize;
    root.classList.remove('size-small','size-medium','size-large');root.classList.add('size-'+size);
    root.querySelectorAll('[data-display-size]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));
  }));
  const play=$('proPlayBtn');
  if(play&&window.MutationObserver){new MutationObserver(()=>{state.textContent=play.textContent.trim()==='Ⅱ'?'در حال پخش':'آماده پخش';}).observe(play,{childList:true,characterData:true,subtree:true});}
  ['audioStatus','proStatus'].forEach(id=>{const el=$(id);if(el&&window.MutationObserver){new MutationObserver(()=>{if(el.textContent.trim())state.textContent=el.textContent.trim();}).observe(el,{childList:true,characterData:true,subtree:true});}});
  root.classList.add('size-small');
})();
