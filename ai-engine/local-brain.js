(()=>{'use strict';
const MODEL_PREFIX='Qwen3-1.7B';
const $=id=>document.getElementById(id);
let engine=null,worker=null,loading=null,ready=false;
const state={status:'idle',model:null,error:null};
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
  status('در حال آماده‌سازی موتور هوش مصنوعی…','loading');
  const webllm=await import('https://esm.run/@mlc-ai/web-llm@0.2.89');
  const records=webllm.prebuiltAppConfig?.model_list||[];
  const candidates=records.filter(x=>String(x.model_id||'').startsWith(MODEL_PREFIX));
  if(!candidates.length)throw Error('نسخه سازگار Qwen3-1.7B در فهرست مدل‌های این موتور پیدا نشد.');
  const hasF16=adapter.features?.has?.('shader-f16')||false;
  const selected=hasF16
   ? candidates.find(x=>x.model_id.includes('q4f16_1'))
   : candidates.find(x=>x.model_id.includes('q4f32_1'));
  if(!selected)throw Error('نسخه سازگار Qwen3-1.7B برای قابلیت‌های گرافیکی این گوشی پیدا نشد؛ مدل دانلود نشد.');
  state.model=selected.model_id;
  worker=new Worker('./ai-engine/assistant-worker.js',{type:'module',name:'bokan-local-brain'});
  const create=webllm.CreateWebWorkerMLCEngine;
  if(typeof create!=='function')throw Error('رابط Worker در نسخه WebLLM بارگذاری‌شده موجود نیست.');
  engine=await create(worker,selected.model_id,{
   initProgressCallback:p=>{const pct=Number.isFinite(p?.progress)?Math.round(p.progress*100):null;status(pct===null?'در حال دریافت و آماده‌سازی مدل…':('بارگیری مغز هوشمند '+pct+'٪'),'loading')}
  });
  ready=true;state.status='ready';const vram=Number.isFinite(selected.vram_required_MB)?' · حافظه گرافیکی تخمینی '+(selected.vram_required_MB/1024).toFixed(1)+' GB':'';
  status('مغز هوشمند محلی فعال است · '+selected.model_id+vram,'ready');
  return true;
 })().catch(error=>{state.status='error';state.error=error;status('راه‌اندازی انجام نشد: '+(error?.message||String(error)),'error');if(worker){worker.terminate();worker=null}engine=null;ready=false;throw error}).finally(()=>{loading=null});
 return loading;
}
function parseReply(raw){
 const clean=String(raw||'').replace(/<think>[\s\S]*?<\/think>/g,'').trim();
 const match=clean.match(/\{[\s\S]*\}/);
 if(!match)return {route:'chat',reply:clean};
 try{
  const x=JSON.parse(match[0]);
  const allowed=['analyze','effects','phonetics','open_composer','open_projects','open_library','choose_file','set_reverb','reset_fx','render','play','export_wav','status','help'];
  if(x.route==='command'&&allowed.includes(x.command)){
   if(x.command==='set_reverb'){const n=Number(x.value);if(!Number.isFinite(n))return {route:'chat',reply:'مقدار ریورب را به‌صورت درصد مشخص کن.'};return {route:'command',command:x.command,value:Math.max(0,Math.min(50,n))}}
   return {route:'command',command:x.command}
  }
  return {route:'chat',reply:String(x.reply||clean||'متوجه شدم. کمی دقیق‌تر توضیح بده.').slice(0,1800)};
 }catch(_){return {route:'chat',reply:clean.slice(0,1800)}}
}
async function interpret(message,context={}){
 if(!ready||!engine)throw Error('مغز هوشمند هنوز بارگذاری نشده است.');
 const system='تو دستیار گفت‌وگویی BOKAN STUDIO هستی؛ ابتدا باید حرف کاربر را به‌عنوان مکالمه انسانی بفهمی و فقط در صورت درخواست روشن موسیقایی وارد تحلیل یا طراحی موسیقی شوی. اگر کاربر خودش را معرفی کرد، درباره مالکیت/نقشش گفت، سلام کرد، تشکر کرد یا جمله عادی گفت، طبیعی و کوتاه پاسخ بده؛ هرگز این جمله‌ها را به درخواست طراحی موسیقی تبدیل نکن. اگر نیت نامشخص است سؤال روشن‌کننده بپرس و هیچ معماری موسیقی نساز. فقط وقتی درخواست صریحاً ایده، ساختار، آهنگ‌سازی یا تحلیل موسیقی می‌خواهد وارد حوزه تخصصی شو. با فارسی روان پاسخ بده؛ اگر کاربر کردی نوشت، تا حد توان به همان زبان پاسخ بده. درخواست را دقیق بفهم و هیچ‌وقت ادعا نکن عملیاتی انجام شده مگر ابزار واقعاً اجرا شده باشد. فرمان اجرایی فقط از فهرست مجاز زیر انتخاب می‌شود: analyze=تحلیل فایل صوتی انتخاب‌شده؛ effects=تحلیل نشانه‌های افکت؛ phonetics=رفتن به کارت آواشناسی؛ open_composer=بازکردن آهنگ‌ساز؛ open_projects=بازکردن پروژه‌ها؛ open_library=بازکردن دانشنامه؛ choose_file=بازکردن انتخاب فایل؛ set_reverb=تنظیم ریورب ۰ تا ۵۰ درصد؛ reset_fx=بازنشانی افکت‌ها؛ render=اجرای پردازش؛ play=پخش فایل؛ export_wav=خروجی WAV؛ status=وضعیت فایل؛ help=راهنما. فقط وقتی درخواست روشن و در محدوده همین ابزارهاست route=command بده. اگر کاربر سؤال، ایده‌پردازی، تحلیل نظری، طراحی معماری آهنگ یا بحث موسیقایی دارد route=chat بده و پاسخ تخصصی و غیرکلیشه‌ای بده. اگر اجرای درخواستی پشتیبانی نمی‌شود، صادقانه بگو و فرمان جعلی نساز. اگر فرمان مبهم است سؤال کوتاه بپرس. جمله معرفی، سلام، تشکر یا اظهار مالکیت هرگز فرمان موسیقایی نیست و باید پاسخ مکالمه‌ای بگیرد. خروجی فقط یک JSON معتبر و بدون Markdown باشد: {"route":"command","command":"یکی از فهرست","value":عدد اختیاری,"reply":""} یا {"route":"chat","reply":"پاسخ فارسی"}';
 const user='وضعیت استودیو: '+JSON.stringify(context)+'\\nدرخواست کاربر: '+String(message).slice(0,5000);
 const result=await engine.chat.completions.create({messages:[{role:'system',content:system},{role:'user',content:user}],temperature:0.7,top_p:0.8,max_tokens:512,extra_body:{enable_thinking:false}});
 return parseReply(result.choices?.[0]?.message?.content||'');
}
const api={initialize,interpret,isReady:()=>ready,getStatus:()=>({...state}),stop(){if(engine?.interruptGenerate)engine.interruptGenerate()}};
window.BokanLocalBrain=api;
$('bokanBrainLoad')?.addEventListener('click',()=>initialize().catch(()=>{}));
status('مغز هوشمند هنوز بارگیری نشده است. برای دریافت اولیه مدل به اینترنت و فضای ذخیره‌سازی نیاز است.');
})();