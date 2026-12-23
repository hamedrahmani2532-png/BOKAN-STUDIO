(()=>{'use strict';
const MODEL_PREFIX='Qwen3-1.7B';
const CACHE_BACKEND='cache';
const LOAD_IDLE_TIMEOUT_MS=600000;
const REPLY_TIMEOUT_MS=180000;
const $=id=>document.getElementById(id);
let engine=null,worker=null,loading=null,ready=false;
const state={status:'idle',model:null,error:null};
function status(message,kind='info'){
 const el=$('bokanBrainStatus');if(el){el.textContent=message;el.dataset.state=kind}
 const btn=$('bokanBrainLoad');if(btn){btn.disabled=kind==='loading';btn.textContent=kind==='loading'?'در حال آماده‌سازی…':ready?'مغز هوشمند آماده است':'فعال‌سازی مغز هوشمند'}
}
function releaseEngine(){
 ready=false;engine=null;
 if(worker){worker.terminate();worker=null}
}
let abortReply=null;
function fail(message){
 const error=Error(message);
 state.status='error';state.error=error;releaseEngine();
 status(message,'error');
 abortReply?.(error);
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
  let webllm;
  try{webllm=await import('https://esm.run/@mlc-ai/web-llm@0.2.89')}
  catch(error){throw Error('کتابخانهٔ مدل از esm.run دریافت نشد؛ اینترنت/VPN را بررسی کن و صفحه را تازه کن. ('+(error?.message||error)+')')}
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
   let timer=null;
   const finish=(fn,value)=>{if(settled)return;settled=true;clearTimeout(timer);worker?.removeEventListener('error',onWorkerError);worker?.removeEventListener('messageerror',onWorkerError);fn(value)};
   const onWorkerError=event=>finish(reject,Error(event?.message||'ارتباط با Worker مدل قطع شد.'));
   // Idle timeout: a slow but progressing download must not be killed.
   const armTimer=()=>{if(settled)return;clearTimeout(timer);timer=setTimeout(()=>finish(reject,Error('۱۰ دقیقه هیچ پیشرفتی در بارگذاری مدل نبود؛ اتصال، فضای ذخیره‌سازی، حافظه یا پشتیبانی WebGPU را بررسی کن.')),LOAD_IDLE_TIMEOUT_MS)};
   armTimer();
   worker.addEventListener('error',onWorkerError);
   worker.addEventListener('messageerror',onWorkerError);
   Promise.resolve().then(()=>create(worker,selected.model_id,{
    appConfig,
    initProgressCallback:p=>{armTimer();const pct=Number.isFinite(p?.progress)?Math.round(p.progress*100):null;status(pct===null?'در حال دریافت و آماده‌سازی مدل در Cache API…':('بارگیری/بازیابی مغز هوشمند '+pct+'٪ · Cache API'),'loading')}
   })).then(value=>finish(resolve,value),error=>finish(reject,error));
  });
  // The load-time listeners are gone now; a later Worker crash must clear isReady.
  const crashed=event=>fail('Worker مدل از کار افتاد؛ دوباره «فعال‌سازی مغز هوشمند» را بزن. '+(event?.message||''));
  worker.addEventListener('error',crashed);worker.addEventListener('messageerror',crashed);
  ready=true;state.status='ready';state.error=null;const vram=Number.isFinite(selected.vram_required_MB)?' · حافظه گرافیکی تخمینی '+(selected.vram_required_MB/1024).toFixed(1)+' GB':'';
  status('مغز هوشمند محلی فعال است · '+selected.model_id+vram,'ready');
  return true;
 })().catch(error=>{
  let detail=error?.message||String(error);
  if(/failed to fetch|network|cache\.add/i.test(detail)&&!detail.includes('esm.run'))detail+=' — دانلود مدل به دسترسی به huggingface.co و raw.githubusercontent.com نیاز دارد؛ اینترنت/VPN را بررسی کن.';
  state.status='error';state.error=error;releaseEngine();status('راه‌اندازی انجام نشد: '+detail,'error');throw error}).finally(()=>{loading=null});
 return loading;
}
function firstObject(text){
 const start=text.indexOf('{');if(start<0)return null;
 let depth=0,quoted=false,escaped=false;
 for(let i=start;i<text.length;i++){
  const c=text[i];
  if(escaped){escaped=false;continue}
  if(quoted){if(c==='\\')escaped=true;else if(c==='"')quoted=false;continue}
  if(c==='"')quoted=true;else if(c==='{')depth++;else if(c==='}'&&--depth===0)return text.slice(start,i+1);
 }
 return null;
}
function readModelOutput(clean){
 const object=firstObject(clean);
 if(object){
  try{return window.BokanAssistantArchitecture.parseModelJSON(object)}catch{}
  // Valid reply with an unusable action: show the reply, run nothing.
  try{const value=JSON.parse(object);if(typeof value.reply==='string'&&value.reply.trim())return {reply:value.reply.trim().slice(0,1800),action:null}}catch{}
 }
 // Truncated JSON: recover the model's own reply text, never an action.
 const cut=clean.match(/"reply"\s*:\s*"((?:[^"\\]|\\.)*)/);
 if(cut){try{const reply=JSON.parse('"'+cut[1]+'"').trim();if(reply)return {reply:reply.slice(0,1800),action:null,cut:true}}catch{}}
 // Plain prose is still a real model answer.
 if(clean&&!clean.includes('{'))return {reply:clean.slice(0,1800),action:null};
 throw Error('پاسخ مدل قابل خواندن نبود؛ دوباره بپرس.');
}
const INCOMPLETE='⚠️ پاسخ ناقص است (به محدودیت طول رسید):\n';
function parseReply(raw,finishReason){
 const clean=String(raw||'').replace(/<think>[\s\S]*?<\/think>/g,'').replace(/```(?:json)?/gi,'').trim();
 let parsed=readModelOutput(clean);
 const incomplete=finishReason==='length'||parsed.cut===true||parsed.reply.length>=1800;
 if(incomplete)parsed={...parsed,reply:INCOMPLETE+parsed.reply};
 if(!parsed.action)return {route:'chat',reply:parsed.reply};
 const command=parsed.action.name;
 if(command==='set_reverb'){
  const n=Number(parsed.action.params.value);
  if(!Number.isFinite(n))return {route:'chat',reply:parsed.reply||'مقدار ریورب را مشخص کن.'};
  return {route:'command',command,value:Math.round(Math.max(0,Math.min(50,n))),reply:parsed.reply};
 }
 return {route:'command',command,reply:parsed.reply};
}
const HISTORY_KEY='bokan.assistant.conversation.v2';
// Token budget: the model window holds system prompt + history + current message + reply.
const CONTEXT_WINDOW=4096,REPLY_TOKENS=640,SAFETY_TOKENS=128,MESSAGE_OVERHEAD=8,HISTORY_TOKEN_LIMIT=900;
const MAX_STORED_MESSAGES=40,MAX_STORED_CHARS=8000;
let memoryHistory=[];
let estimatedTokens=false;
const validEntry=x=>x&&['user','assistant'].includes(x.role)&&typeof x.content==='string';
function readHistory(){
 try{const value=JSON.parse(localStorage.getItem(HISTORY_KEY)||'[]');return Array.isArray(value)?value.filter(validEntry):[]}catch{return memoryHistory.slice()}
}
// Turns are always [user, assistant] pairs, so trimming never leaves half a turn.
function toTurns(history){
 const turns=[];
 for(let i=0;i+1<history.length;i++)if(history[i].role==='user'&&history[i+1].role==='assistant'){turns.push([history[i],history[i+1]]);i++}
 return turns;
}
function writeHistory(history){
 const turns=toTurns(history);
 const size=()=>turns.reduce((n,[u,a])=>n+u.content.length+a.content.length,0);
 let removed=0;
 while(turns.length>1&&(turns.length*2>MAX_STORED_MESSAGES||size()>MAX_STORED_CHARS)){turns.shift();removed++}
 memoryHistory=turns.flat();
 try{localStorage.setItem(HISTORY_KEY,JSON.stringify(memoryHistory))}catch{}
 return removed;
}
function clearHistory(){
 localStorage.removeItem(HISTORY_KEY);
 if(localStorage.getItem(HISTORY_KEY)!==null)throw Error('داده هنوز در حافظهٔ مرورگر باقی است.');
 memoryHistory=[];
}
function remember(userText,replyText,command=null){
 const user=String(userText??'').trim(),reply=String(replyText??'').trim();
 if(!user||!reply)return;
 const answer={role:'assistant',content:command?'گزارش فرمان «'+command.text+'» ('+(command.ok===true?'موفق':'ناموفق')+'): '+reply:reply};
 if(command)answer.command={name:command.name,text:command.text,ok:command.ok===true};
 return writeHistory([...readHistory(),{role:'user',content:user},answer]);
}
function lastCommand(){return readHistory().reverse().find(x=>x.command?.text)?.command||null}
async function countTokens(text){
 try{if(typeof engine?.tokenize==='function')return (await engine.tokenize(text)).length+MESSAGE_OVERHEAD}catch{}
 estimatedTokens=true;
 return Math.ceil(text.length/1.6)+MESSAGE_OVERHEAD;
}
const asModelMessages=([user,answer])=>[{role:'user',content:user.content},{role:'assistant',content:JSON.stringify({reply:answer.content,action:null})}];
// Newest turns first; older turns are dropped whole once the budget is full.
async function historyWithin(budget){
 const kept=[];let used=0;
 const turns=toTurns(readHistory());
 for(let i=turns.length-1;i>=0;i--){
  let messages=asModelMessages(turns[i]);
  const cost=async list=>(await countTokens(list[0].content))+(await countTokens(list[1].content));
  let tokens=await cost(messages);
  // Only a very long latest chat answer is shortened (and marked); commands stay whole.
  if(!kept.length&&tokens>budget&&!turns[i][1].command){
   let answer=turns[i][1].content;
   while(tokens>budget&&answer.length>80){
    answer=answer.slice(0,Math.floor(answer.length*.7));
    messages=asModelMessages([turns[i][0],{content:answer+' …[ادامه حذف شد]'}]);
    tokens=await cost(messages);
   }
  }
  if(used+tokens>budget)break;
  used+=tokens;kept.unshift(...messages);
 }
 return {messages:kept,dropped:turns.length-kept.length/2};
}
function generate(request){
 const current=engine;
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>fail('مدل در ۳ دقیقه پاسخ نداد و متوقف شد؛ دوباره «فعال‌سازی مغز هوشمند» را بزن.'),REPLY_TIMEOUT_MS);
  const done=(fn,value)=>{clearTimeout(timer);abortReply=null;fn(value)};
  abortReply=error=>done(reject,error);
  Promise.resolve().then(()=>current.chat.completions.create(request)).then(value=>done(resolve,value),error=>{
   const detail=error?.message||String(error);
   if(/device.{0,20}lost|disposed|not loaded|out of memory/i.test(detail))fail('مدل از حافظه خارج شد؛ دوباره «فعال‌سازی مغز هوشمند» را بزن. ('+detail+')');
   done(reject,Error(detail));
  });
 });
}
async function interpret(message,context={}){
 if(!ready||!engine)throw Error('مغز هوشمند هنوز بارگیری نشده است؛ برای جلوگیری از پاسخ ساختگی، مکالمه اجرا نشد.');
 const text=String(message??'').trim();
 if(!text)throw Error('پیام خالی است.');
 const compact=window.BokanAssistantArchitecture.buildContext(context);
 const system=window.BokanPersona?.systemPrompt||'تو دستیار گفت‌وگویی BOKAN STUDIO هستی؛ ابتدا مکالمه را بفهم و فقط فرمان‌های مجاز را پیشنهاد کن.';
 const user='وضعیت لحظه‌ای استودیو: '+JSON.stringify(compact)+'\nپیام کاربر: '+text+'\nپیام‌های قبلی بخش همین گفت‌وگو هستند؛ «همان»، «این» و «قبلی» را با آن‌ها بفهم و پاسخ قبلی را تکرار نکن. «گزارش فرمان» مربوط به گذشته است.\nفقط یک شیء JSON معتبر برگردان با ساختار دقیق {"reply":"پاسخ طبیعی فارسی","action":null}. اگر کاربر صریحاً فرمان اجرایی خواست، action را فقط با یکی از نام‌های analyze، effects، phonetics، open_composer، open_projects، open_library، choose_file، set_reverb، reset_fx، render، play، export_wav، status یا help و به شکل {"name":"نام فرمان","params":{}} قرار بده؛ برای set_reverb مقدار عددی value را در params قرار بده. در غیر این صورت action باید null باشد. هیچ متن یا Markdown بیرون JSON ننویس.';
 // The current message is never cut: it either fits completely or is refused.
 estimatedTokens=false;
 const room=CONTEXT_WINDOW-REPLY_TOKENS-SAFETY_TOKENS-await countTokens(system)-await countTokens(user);
 if(room<0)throw Error('این پیام برای مدل خیلی بلند است؛ آن را در چند پیام کوتاه‌تر بفرست.');
 const {messages:history,dropped}=await historyWithin(Math.min(HISTORY_TOKEN_LIMIT,room));
 const notices=[];
 if(estimatedTokens)notices.push('توکن‌ساز مدل در دسترس نبود؛ ظرفیت فقط تخمین کاراکتری است، نه شمارش واقعی توکن.');
 if(dropped)notices.push('به‌علت کمبود ظرفیت، '+dropped+' نوبت قدیمی در این پاسخ لحاظ نشد.');
 const request=past=>({messages:[{role:'system',content:system},...past,{role:'user',content:user}],temperature:0.45,top_p:0.85,max_tokens:REPLY_TOKENS,extra_body:{enable_thinking:false}});
 let result;
 try{result=await generate(request(history))}
 catch(error){
  if(!history.length||!/context.?window|exceed/i.test(error.message))throw error;
  result=await generate(request([]));
  notices.push('ظرفیت مدل پر شد؛ درخواست دوباره و بدون تاریخچه اجرا شد.');
 }
 const parsed=parseReply(result.choices?.[0]?.message?.content||'',result.choices?.[0]?.finish_reason);
 if(!parsed.reply)throw Error('مدل پاسخ قابل نمایش تولید نکرد.');
 return {...parsed,notices};
}
const api={initialize,interpret,clearHistory,remember,lastCommand,isReady:()=>ready,getStatus:()=>({...state}),stop(){if(engine?.interruptGenerate)engine.interruptGenerate()}};
window.BokanLocalBrain=api;
$('bokanBrainLoad')?.addEventListener('click',()=>initialize().catch(()=>{}));
status('مغز هوشمند هنوز بارگیری نشده است. برای دریافت اولیه مدل به اینترنت و فضای ذخیره‌سازی نیاز است.');
})();