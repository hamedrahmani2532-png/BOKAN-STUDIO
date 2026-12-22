(()=>{'use strict';
const KEY='bokanSnow';let on=true;try{on=localStorage.getItem(KEY)!=='off'}catch(e){}
const reduce=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
const c=document.createElement('canvas');c.id='snowCanvas';c.setAttribute('aria-hidden','true');document.body.appendChild(c);
const x=c.getContext('2d');let W=0,H=0,flakes=[],raf=0,last=0,t=0;
function mk(init){const big=Math.random()>.72;return{x:Math.random()*W,y:init?Math.random()*H:-10,r:big?2.2+Math.random()*1.8:.8+Math.random()*1.3,v:.45+Math.random()*1,d:Math.random()*6.28,s:.3+Math.random()*.8,a:big?.85:.45+Math.random()*.4}}
function size(){const dpr=Math.min(window.devicePixelRatio||1,2);W=innerWidth;H=innerHeight;c.width=W*dpr;c.height=H*dpr;x.setTransform(dpr,0,0,dpr,0,0);const small=W<700,cap=small?55:120,min=small?32:50;const n=Math.round(Math.min(cap,Math.max(min,W*H/(small?18000:13000))));while(flakes.length<n)flakes.push(mk(true));flakes.length=n;if(reduce)draw()}
function draw(){x.clearRect(0,0,W,H);for(const f of flakes){x.globalAlpha=f.a;x.beginPath();x.arc(f.x,f.y,f.r,0,6.283);x.fillStyle='#fff';x.fill()}x.globalAlpha=1}
function frame(ts){const dt=Math.min(40,ts-(last||ts)||16)/16.67;last=ts;t+=dt*.01;for(const f of flakes){f.y+=f.v*(f.r*.3+.7)*dt;f.d+=.012*dt;f.x+=(Math.sin(f.d)*f.s+Math.sin(t)*.3)*dt*.6;if(f.y>H+8){Object.assign(f,mk(false));f.x=Math.random()*W}if(f.x>W+8)f.x=-8;if(f.x<-8)f.x=W+8}draw();raf=requestAnimationFrame(frame)}
function start(){cancelAnimationFrame(raf);last=0;if(!on){c.style.display='none';return}c.style.display='block';if(reduce){draw();return}raf=requestAnimationFrame(frame)}
const btn=document.getElementById('snowBtn');function sync(){if(btn){btn.classList.toggle('off',!on);btn.setAttribute('aria-pressed',String(on))}}
if(btn)btn.addEventListener('click',()=>{on=!on;try{localStorage.setItem(KEY,on?'on':'off')}catch(e){}sync();start()});
let rt;addEventListener('resize',()=>{clearTimeout(rt);rt=setTimeout(size,150)});
document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelAnimationFrame(raf);else start()});
size();sync();start();
})();
function loadTv18Plus(){if(document.getElementById('bokanTv18Loader'))return;const s=document.createElement('script');s.id='bokanTv18Loader';s.src='tv-18plus.js';document.body.appendChild(s)}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',loadTv18Plus);else loadTv18Plus();
