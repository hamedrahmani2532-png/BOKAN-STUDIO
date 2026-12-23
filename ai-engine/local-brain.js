(()=>{'use strict';
const $=id=>document.getElementById(id);
const MODEL_REPO='Dibachain/Diba-mini-GGUF';
const MODEL_FILE='diba-mini-q4_k_m.gguf';
const HISTORY_KEY='bokan.assistant.conversation.diba.v1';
let runtime=null,loading=null,ready=false,busy=false,messages=[];
const state={status:'idle',model:'Diba-mini Q4_K_M',error:null};
function status(message,kind='info'){
 const el=$('bokanBrainStatus');if(el){el.textContent=message;el.dataset.state=kind}
 const btn=$('bokanBrainLoad');if(btn){btn.disabled=busy||ready||!$('bokanBrainConfirm')?.checked;btn.textContent=busy?'در حال آماده‌سازی…':ready?'دیبا آماده است':'بارگیری مغز دیبا'}
}
function setBusy(value){
 busy=value;
 const confirm=$('bokanBrainConfirm');
 const load=$('bokanBrainLoad'),unload=$('bokanBrainUnload');
 if(load)load.disabled=value||ready||!confirm?.checked;
 if(unload)unload.disabled=value||!ready;
}
function updateProgress(info){
 const total=Number(info?.total||0),loaded=Number(info?.loaded||0);
 const pct=total>0?Math.min(100,Math.round(loaded/total*100)):0;
 status('دریافت مدل دیبا: '+pct+'٪ · '+(loaded/1048576).toFixed(0)+' از '+(total/1048576).toFixed(0)+' مگابایت','loading');
}
async function initialize(){
 if(ready&&runtime)return true;
 if(loading)return loading;
 const confirm=$('bokanBrainConfirm');
 if(!confirm?.checked)throw Error('برای شروع، هشدار حافظه و بارگیری مدل را تأیید کن.');
 if(!window.isSecureContext)throw Error('برای اجرای مدل محلی، سایت باید با HTTPS باز شود.');
 loading=(async()=>{
  let candidate=null;
  setBusy(true);state.status='loading';state.error=null;
  status('در حال آماده‌سازی موتور CPU؛ GPU خاموش است. حجم مدل حدود ۱٫۳۱ گیگابایت است و RAM بیشتری لازم دارد.','loading');
  try{
   const mod=await import('https://cdn.jsdelivr.net/npm/@wllama/wllama@4.1.0/esm/index.js');
   candidate=new mod.Wllama(
    {default:'https://cdn.jsdelivr.net/npm/@wllama/wllama@4.1.0/esm/wasm/wllama.wasm'},
    {allowOffline:true,parallelDownloads:1,logger:mod.LoggerWithoutDebug}
   );
   await candidate.loadModelFromHF(
    {repo:MODEL_REPO,file:MODEL_FILE},
    {n_ctx:1024,n_parallel:1,n_gpu_layers:0,token_embd_on_gpu:false,offload_kqv:false,n_threads:1,n_batch:32,n_ubatch:16,warmup:false,reasoning:false,default_template_kwargs:{enable_thinking:false},progressCallback:updateProgress}
   );
   runtime=candidate;messages=readHistory();ready=true;state.status='ready';
   status('دیبا آماده است · پردازش CPU · زمینه ۱۰۲۴ توکن · بارگیری فقط با تأیید شما','ready');
   return true;
  }catch(error){
   try{await candidate?.exit()}catch{}
   runtime=null;ready=false;state.status='error';state.error=error;
   status('بارگیری دیبا ناموفق بود: '+(error?.message||String(error)),'error');
   throw error;
  }finally{loading=null;setBusy(false)}
 })();
 return loading;
}
function readHistory(){
 try{const x=JSON.parse(localStorage.getItem(HISTORY_KEY)||'[]');return Array.isArray(x)?x.filter(m=>m&&['user','assistant'].includes(m.role)&&typeof m.content==='string').slice(-6):[]}catch{return []}
}
function writeHistory(value){try{localStorage.setItem(HISTORY_KEY,JSON.stringify(value.slice(-6)))}catch{}}
function parseReply(raw){
 const clean=String(raw||'').replace(/<think>[\s\S]*?<\/think>/g,'').trim();
 const match=clean.match(/\{[\s\S]*\}/);
 if(!match)return {route:'chat',reply:clean.slice(0,1600)};
 try{
  const x=JSON.parse(match[0]),allowed=['analyze','effects','phonetics','open_composer','open_projects','open_library','choose_file','set_reverb','reset_fx','render','play','export_wav','status','help'];
  const command=x.command||null,reply=String(x.reply||clean.slice(0,match.index).trim()||'').slice(0,1600);
  if(command&&allowed.includes(command)){
   if(command==='set_reverb'){const n=Number(x.value);if(!Number.isFinite(n))return {route:'chat',reply:reply||'مقدار ریورب را مشخص کن.'};return {route:'command',command,value:Math.max(0,Math.min(50,n)),reply}}
   return {route:'command',command,reply};
  }
  return {route:'chat',reply:reply||clean.slice(0,1600)};
 }catch{return {route:'chat',reply:clean.slice(0,1600)}}
}
async function interpret(message,context={}){
 if(!ready||!runtime)throw Error('مغز دیبا هنوز بارگیری نشده است.');
 const text=String(message??'').trim().slice(0,1200);if(!text)throw Error('پیام خالی است.');
 if(busy)throw Error('مدل هنوز در حال پردازش پیام قبلی است.');
 busy=true;
 try{
  const basePersona=window.BokanPersona?.systemPrompt||'تو دستیار حرفه‌ای BOKAN STUDIO هستی؛ دقیق و صادق پاسخ بده.';
  const system=basePersona+'\n\nقواعد اتصال موتور محلی: پاسخ را به زبان پیام کاربر بده؛ پیش‌فرض فارسی است. زبان و لهجه را از روی متن کاربر تشخیص بده و فارسی را عربی نخوان. درباره کردی مکری/بوکانی حدس نزن. فایل صوتی را فقط وقتی واقعاً در context موجود است تحلیل‌شده تلقی کن. فقط JSON معتبر با فیلد reply و command برگردان. command فقط برای درخواست صریح و فقط از allowlist همین برنامه باشد: analyze,effects,phonetics,open_composer,open_projects,open_library,choose_file,set_reverb,reset_fx,render,play,export_wav,status,help. در گفت‌وگوی عادی command برابر null باشد. برای set_reverb مقدار عددی value بین صفر تا پنجاه بده.';
  const user='زمینه استودیو: '+JSON.stringify(context)+'\nپیام تازه: '+text;
  const next=[...messages,{role:'user',content:text}].slice(-5);
  const result=await runtime.createChatCompletion({messages:[{role:'system',content:system},...next],temperature:0.25,top_p:0.85,max_tokens:128});
  const parsed=parseReply(result?.choices?.[0]?.message?.content||'');
  const reply=String(parsed.reply||'').trim();if(!reply)throw Error('دیبا پاسخ قابل نمایش تولید نکرد.');
  messages=[...next,{role:'assistant',content:reply}].slice(-6);writeHistory(messages);
  return {...parsed,reply};
 }finally{busy=false}
}
async function unload(){
 if(!runtime||busy)return false;
 setBusy(true);status('در حال بستن دیبا و آزادسازی منابع…','loading');
 const old=runtime;runtime=null;ready=false;messages=[];state.status='idle';
 try{await old.exit();try{localStorage.removeItem(HISTORY_KEY)}catch{}status('دیبا بسته شد. منابع موتور آزادسازی شدند؛ برای استفاده دوباره تأیید و بارگیری لازم است.','info');return true}
 catch(error){status('درخواست بستن موتور ارسال شد؛ '+(error?.message||String(error)),'error');return false}
 finally{setBusy(false)}
}
const api={initialize,interpret,clearHistory(){messages=[];try{localStorage.removeItem(HISTORY_KEY)}catch{}},isReady:()=>ready,getStatus:()=>({...state}),stop(){},unload};
window.BokanLocalBrain=api;
$('bokanBrainConfirm')?.addEventListener('change',()=>status(ready?'دیبا آماده است':$('bokanBrainConfirm').checked?'تأیید شد؛ با دکمه بارگیری، دریافت ۱٫۳۱ گیگابایت آغاز می‌شود.':'مدل بارگیری نشده است.','info'));
$('bokanBrainLoad')?.addEventListener('click',()=>initialize().catch(()=>{}));
$('bokanBrainUnload')?.addEventListener('click',()=>unload().catch(()=>{}));
status('مغز قبلی غیرفعال است. دیبا فقط پس از تأیید هشدار حافظه بارگیری می‌شود.','info');
})();