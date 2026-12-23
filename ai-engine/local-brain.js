(()=>{'use strict';
const MODEL_PREFIX='Qwen3-1.7B';
const CACHE_BACKEND='cache';
const $=id=>document.getElementById(id);
const IDLE_UNLOAD_MS=30000;
let engine=null,worker=null,loading=null,ready=false,idleTimer=null;
const state={status:'idle',model:null,error:null};
function releaseEngine(){
 clearTimeout(idleTimer);idleTimer=null;
 const oldEngine=engine,oldWorker=worker;
 engine=null;worker=null;ready=false;
 try{oldEngine?.interruptGenerate?.()}catch{}
 try{oldWorker?.terminate?.()}catch{}
}
function scheduleIdleUnload(){
 clearTimeout(idleTimer);idleTimer=null;
 if(!ready)return;
 idleTimer=setTimeout(()=>{
  if(!ready||loading)return;
  releaseEngine();state.status='idle';
  status('برای آزادسازی حافظه گوشی، موتور محلی پس از ۶۰ ثانیه بی‌کاری خاموش شد. برای استفاده دوباره، فعال‌سازی را دستی بزن.','idle');
 },IDLE_UNLOAD_MS);
}
function unloadForPageExit(){
 if(!ready)return;
 releaseEngine();state.status='idle';
 status('موتور محلی هنگام خروج از صفحه برای آزادسازی حافظه گوشی خاموش شد.','idle');
}
function status(message,kind='info'){
 const el=$('bokanBrainStatus');if(el){el.textContent=message;el.dataset.state=kind}
 const btn=$('bokanBrainLoad');if(btn){btn.disabled=kind==='loading';btn.textContent=kind==='loading'?'در حال آماده‌سازی…':ready?'مغز هوشمند آماده است':'فعال‌سازی مغز هوشمند'}
}
async function initialize(){
 if(ready)return true;if(loading)return loading;
 loading=(async()=>{
  state.status='checking';status('در حال بررسی WebGPU گوشی…','loading');
  if(!window.isSecureContext)throw Error('برای اجرای مغز محلی، سایت باید با HTTPS باز شود.');
  if(!navigator.gpu)throw Error('این مرورگر WebGPU را ارائه نمی‌کند. لطفاً BOKAN را در Chrome به‌روز باز کن.');
  const adapter=await navigator.gpu.requestAdapter();
  if(!adapter)throw Error('شتاب‌دهنده گرافیکی WebGPU در این گوشی/مرورگر در دسترس نیست.');
  status('در حال آماده‌سازی موتور هوش مصنوعی و بررسی حافظه ذخیره‌سازی…','loading');
  let storageEstimate=null,persistent=false;
  try{if(navigator.storage?.persist)persistent=await navigator.storage.persist()}catch{}
  try{if(navigator.storage?.estimate)storageEstimate=await navigator.storage.estimate()}catch{}
  if(storageEstimate?.quota){const available=Math.max(0,storageEstimate.quota-(storageEstimate.usage||0));status('فضای آزاد تخمینی مرورگر: '+(available/1024/1024/1024).toFixed(2)+' GB · ذخیره پایدار '+(persistent?'تأیید شد':'تضمین نشد')+' · مدل حدود ۲ GB یا بیشتر فضا می‌خواهد.','loading')}
  const webllm=await import('https://esm.run/@mlc-ai/web-llm@0.2.89');
  const records=webllm.prebuiltAppConfig?.model_list||[];
  const candidates=records.filter(x=>String(x.model_id||'').startsWith(MODEL_PREFIX));
  if(!candidates.length)throw Error('نسخه سازگار Qwen3-1.7B در فهرست مدل‌های این موتور پیدا نشد.');
  const hasF16=adapter.features?.has?.('shader-f16')||false;
  const supportedFeatures=adapter.features;
  const supportsBuild=x=>!Array.isArray(x.required_features)||x.required_features.every(feature=>supportedFeatures?.has?.(feature));
  const selected=candidates.find(x=>x.model_id.includes(hasF16?'q4f16_1':'q4f32_1')&&supportsBuild(x));
  if(!selected)throw Error('نسخه سازگار Qwen3-1.7B برای قابلیت‌های WebGPU این گوشی پیدا نشد؛ مدل دانلود نشد.');
  state.model=selected.model_id;
  const appConfig={...webllm.prebuiltAppConfig,cacheBackend:CACHE_BACKEND};
  let modelCached=null;
  try{if(typeof webllm.hasModelInCache==='function')modelCached=await webllm.hasModelInCache(selected.model_id,appConfig)}catch{}
  status(modelCached===true?'مدل Qwen3 در کش محلی موجود است؛ از همان نسخه استفاده می‌شود.':'مدل کامل در کش پیدا نشد؛ بارگیری اولیه آغاز می‌شود. فایل‌ها با Cache API مرورگر نگهداری می‌شوند.','loading');
  worker=new Worker('./ai-engine/assistant-worker.js',{type:'module',name:'bokan-local-brain'});
  const create=webllm.CreateWebWorkerMLCEngine;
  if(typeof create!=='function')throw Error('رابط Worker در نسخه WebLLM بارگذاری‌شده موجود نیست.');
  engine=await new Promise((resolve,reject)=>{
   let settled=false;
   const finish=(fn,value)=>{if(settled)return;settled=true;clearTimeout(timer);worker?.removeEventListener('error',onWorkerError);worker?.removeEventListener('messageerror',onWorkerError);fn(value)};
   const onWorkerError=event=>finish(reject,Error(event?.message||'ارتباط با Worker مدل قطع شد.'));
   const timer=setTimeout(()=>finish(reject,Error('بارگذاری مدل بیش از ۱۰ دقیقه بدون پاسخ ماند؛ اتصال، فضای ذخیره‌سازی، حافظه یا پشتیبانی WebGPU را بررسی کن.')),600000);
   worker.addEventListener('error',onWorkerError);
   worker.addEventListener('messageerror',onWorkerError);
   Promise.resolve().then(()=>create(worker,selected.model_id,{
    appConfig,
    initProgressCallback:(()=>{let lastAt=0,lastPct=null;return p=>{
     const now=Date.now(),pct=Number.isFinite(p?.progress)?Math.round(p.progress*100):null;
     if(pct===lastPct&&now-lastAt<500)return;
     if(now-lastAt<500&&pct!==100)return;
     lastAt=now;lastPct=pct;
     status(pct===null?'در حال دریافت و آماده‌سازی مدل در Cache API…':('بارگیری/بازیابی مغز هوشمند '+pct+'٪ · Cache API'),'loading');
    }})()}
   })).then(value=>finish(resolve,value),error=>finish(reject,error));
  });
  const onWorkerCrash=event=>{
   const detail=event?.message||'ارتباط Worker مدل قطع شد.';
   releaseEngine();state.status='error';state.error=Error(detail);
   status('موتور هوش مصنوعی متوقف شد تا منابع گوشی آزاد شوند. برای تلاش دوباره، فعال‌سازی را دستی بزن.','error');
  };
  worker.addEventListener('error',onWorkerCrash);
  worker.addEventListener('messageerror',onWorkerCrash);
  ready=true;state.status='ready';const vram=Number.isFinite(selected.vram_required_MB)?' · حافظه گرافیکی تخمینی '+(selected.vram_required_MB/1024).toFixed(1)+' GB':'';
  status('مغز هوشمند محلی فعال است · '+selected.model_id+vram+' · خاموشی خودکار پس از ۶۰ ثانیه بی‌کاری','ready');
  scheduleIdleUnload();
  return true;
 })().catch(error=>{state.status='error';state.error=error;status('راه‌اندازی انجام نشد: '+(error?.message||String(error)),'error');if(worker){worker.terminate();worker=null}engine=null;ready=false;throw error}).finally(()=>{loading=null});
 return loading;
}
function parseReply(raw){
 const clean=String(raw||'').replace(/<think>[\s\S]*?<\/think>/g,'').trim();
 const fenced=clean.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
 const candidate=fenced?.[1]||clean,match=candidate.match(/\{[\s\S]*\}/);
 if(!match)return {route:'chat',reply:clean.slice(0,1800)};
 try{
  const x=JSON.parse(match[0]);
  const allowed=['analyze','effects','phonetics','open_composer','open_projects','open_library','choose_file','set_reverb','reset_fx','render','play','export_wav','status','help'];
  const command=x.command||x.action?.command||(x.route==='command'?x.command:null);
  const reply=String(x.reply||clean.slice(0,match.index).trim()||'').slice(0,1800);
  if(command&&allowed.includes(command)){
   if(command==='set_reverb'){const n=Number(x.value??x.action?.value);if(!Number.isFinite(n))return {route:'chat',reply:reply||'مقدار ریورب را به‌صورت درصد مشخص کن.'};return {route:'command',command,value:Math.max(0,Math.min(50,n)),reply}}
   return {route:'command',command,reply};
  }
  return {route:'chat',reply:reply||'متوجه شدم. کمی دقیق‌تر توضیح بده.'};
 }catch(_){return {route:'chat',reply:clean.slice(0,1800)}}
}
const HISTORY_KEY='bokan.assistant.conversation.v2';
const MAX_HISTORY_MESSAGES=16;
function readHistory(){
 try{const value=JSON.parse(localStorage.getItem(HISTORY_KEY)||'[]');return Array.isArray(value)?value.filter(x=>x&&['user','assistant'].includes(x.role)&&typeof x.content==='string').slice(-MAX_HISTORY_MESSAGES):[]}catch{return []}
}
function writeHistory(history){try{localStorage.setItem(HISTORY_KEY,JSON.stringify(history.slice(-MAX_HISTORY_MESSAGES)))}catch{}}
function clearHistory(){try{localStorage.removeItem(HISTORY_KEY)}catch{}}
async function interpret(message,context={}){
 if(!ready||!engine)throw Error('مغز هوشمند هنوز بارگیری نشده است؛ برای جلوگیری از پاسخ ساختگی، مکالمه اجرا نشد.');
 const text=String(message??'').trim().slice(0,1800);
 if(!text)throw Error('پیام خالی است.');
 const system=(window.BokanPersona?.systemPrompt||'تو دستیار گفت‌وگویی BOKAN STUDIO هستی؛ ابتدا مکالمه را بفهم، در ابهام سؤال بپرس و فقط فرمان‌های مجاز را اجرا کن.')
 +'\\n\\nقواعد پیوستگی مکالمه: تاریخچه پیام‌های قبلی را بخشی از همین گفت‌وگو بدان. ضمیرها و اشاره‌هایی مثل «همان»، «این»، «قبلی»، «ادامه بده» و اصلاح‌های کاربر را با نزدیک‌ترین موضوع مرتبط تفسیر کن. اطلاعاتی را که کاربر قبلاً داده بی‌دلیل دوباره نپرس. اگر مرجع واقعاً مبهم است فقط یک سؤال مشخص بپرس. پاسخ‌های قبلی خودت را بی‌دلیل تکرار نکن؛ اگر کاربر گفت پاسخ تکراری است، زاویه پاسخ را عوض کن و مستقیم به نکته حل‌نشده بپرداز. ادعای اجرای ابزار یا تغییر فایل نکن مگر اجرای واقعی آن تأیید شده باشد. فقط به آخرین پیام کاربر پاسخ بده.';
 const history=readHistory();
 const user='وضعیت فعلی استودیو (زمینه اجرایی): '+JSON.stringify(context)+'\\nپیام جدید کاربر: '+text+'\\nخروجی دقیقاً یک شیء JSON باشد: {"reply":"پاسخ طبیعی فارسی","command":null}. command فقط برای فرمان اجرایی صریح در همین پیام جدید مجاز است؛ در غیر این صورت null. فرمان‌های مجاز را از دستور سیستم رعایت کن.';
 const messages=[{role:'system',content:system},...history,{role:'user',content:user}];
 clearTimeout(idleTimer);idleTimer=null;
 let result;
 try{result=await engine.chat.completions.create({messages,temperature:0.62,top_p:0.88,max_tokens:512,frequency_penalty:0.25,extra_body:{enable_thinking:false}})}
 finally{scheduleIdleUnload()}
 const parsed=parseReply(result.choices?.[0]?.message?.content||'');
 const reply=String(parsed.reply||'').trim();
 if(!reply)throw Error('مدل پاسخ قابل نمایش تولید نکرد؛ پیام در تاریخچه ثبت نشد.');
 writeHistory([...history,{role:'user',content:text},{role:'assistant',content:reply}]);
 return {...parsed,reply};
}
const api={initialize,interpret,clearHistory,isReady:()=>ready,getStatus:()=>({...state}),stop(){try{engine?.interruptGenerate?.()}catch{}},unload:unloadForPageExit};
window.BokanLocalBrain=api;
$('bokanBrainLoad')?.addEventListener('click',()=>initialize().catch(()=>{}));
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')unloadForPageExit()});
window.addEventListener('pagehide',unloadForPageExit);
status('مغز هوشمند هنوز بارگیری نشده است. برای دریافت اولیه مدل به اینترنت و فضای ذخیره‌سازی نیاز است.');
})();