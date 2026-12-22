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
  const supportedFeatures=adapter.features;
  const supportsBuild=x=>!Array.isArray(x.required_features)||x.required_features.every(feature=>supportedFeatures?.has?.(feature));
  const selected=candidates.find(x=>x.model_id.includes(hasF16?'q4f16_1':'q4f32_1')&&supportsBuild(x));
  if(!selected)throw Error('نسخه سازگار Qwen3-1.7B برای قابلیت‌های WebGPU این گوشی پیدا نشد؛ مدل دانلود نشد.');
  state.model=selected.model_id;
  worker=new Worker('./ai-engine/assistant-worker.js',{type:'module',name:'bokan-local-brain'});
  const create=webllm.CreateWebWorkerMLCEngine;
  if(typeof create!=='function')throw Error('رابط Worker در نسخه WebLLM بارگذاری‌شده موجود نیست.');
  engine=await new Promise((resolve,reject)=>{
   let settled=false;
   const finish=(fn,value)=>{if(settled)return;settled=true;clearTimeout(timer);worker?.removeEventListener('error',onWorkerError);worker?.removeEventListener('messageerror',onWorkerError);fn(value)};
   const onWorkerError=event=>finish(reject,Error(event?.message||'ارتباط با Worker مدل قطع شد.'));
   const timer=setTimeout(()=>finish(reject,Error('بارگذاری مدل بیش از ۶۰ ثانیه بدون پاسخ ماند؛ اتصال، حافظه یا پشتیبانی WebGPU را بررسی کن.')),60000);
   worker.addEventListener('error',onWorkerError);
   worker.addEventListener('messageerror',onWorkerError);
   Promise.resolve().then(()=>create(worker,selected.model_id,{
    initProgressCallback:p=>{const pct=Number.isFinite(p?.progress)?Math.round(p.progress*100):null;status(pct===null?'در حال دریافت و آماده‌سازی مدل…':('بارگیری مغز هوشمند '+pct+'٪'),'loading')}
   })).then(value=>finish(resolve,value),error=>finish(reject,error));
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
 const system=window.BokanPersona?.systemPrompt||'تو دستیار گفت‌وگویی BOKAN STUDIO هستی؛ ابتدا مکالمه را بفهم، در ابهام سؤال بپرس و فقط فرمان‌های مجاز را اجرا کن.';
 const user='وضعیت استودیو: '+JSON.stringify(context)+'\\nدرخواست کاربر: '+String(message).slice(0,5000);
 const result=await engine.chat.completions.create({messages:[{role:'system',content:system},{role:'user',content:user}],temperature:0.7,top_p:0.8,max_tokens:512,extra_body:{enable_thinking:false}});
 return parseReply(result.choices?.[0]?.message?.content||'');
}
const api={initialize,interpret,isReady:()=>ready,getStatus:()=>({...state}),stop(){if(engine?.interruptGenerate)engine.interruptGenerate()}};
window.BokanLocalBrain=api;
$('bokanBrainLoad')?.addEventListener('click',()=>initialize().catch(()=>{}));
status('مغز هوشمند هنوز بارگیری نشده است. برای دریافت اولیه مدل به اینترنت و فضای ذخیره‌سازی نیاز است.');
})();