(()=>{'use strict';
const norm=value=>String(value??'').normalize('NFKC').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\u200c\u0640]/g,' ').replace(/[‐‑‒–—-]/g,' ').replace(/(^|\s)رو(?=\s|$)/g,'$1را').replace(/\s+/g,' ').trim().toLowerCase();
const includesAny=(value,terms)=>terms.some(term=>value.includes(norm(term)));
const DIRECT=[
 {action:'analyze_audio',terms:['تحلیل فایل','تحلیل صدا','تحلیل موسیقی','آنالیز فایل','آنالیز صدا','بررسی فایل']},
 {action:'play_audio',terms:['فایل را پخش کن','صدا را پخش کن','پخش کن']},
 {action:'render_audio',terms:['پردازش را اجرا کن','رندر کن','اعمال افکت را اجرا کن','اعمال کن افکت','افکت را اعمال کن','اعمال افکت','افکت اعمال کن','افکت را اجرا کن']},
 {action:'export_wav',terms:['خروجی wav بگیر','خروجی وی ای وی بگیر','دانلود wav']},
 {action:'open_composer',terms:['آهنگ ساز را باز کن','آهنگ‌ساز را باز کن','برو به آهنگ ساز']},
 {action:'open_library',terms:['کتابخانه را باز کن','دانشنامه را باز کن']},
 {action:'open_projects',terms:['پروژه ها را باز کن','پروژه‌ها را باز کن']}
];
const NAVIGATION=[
 {action:'open_composer',pattern:/(?:آهنگ\s*ساز|ملودی\s*ساز|کمپوزر).{0,24}(?:باز\s*کن|بازش\s*کن|برو|وارد\s*(?:شو)?|بریم|ببر)|(?:برو|بریم|وارد\s*(?:شو)?|باز\s*کن).{0,24}(?:آهنگ\s*ساز|ملودی\s*ساز|کمپوزر)/u},
 {action:'open_library',pattern:/(?:کتابخانه|دانشنامه).{0,24}(?:باز\s*کن|بازش\s*کن|برو|وارد\s*(?:شو)?)|(?:برو|وارد\s*(?:شو)?|باز\s*کن).{0,24}(?:کتابخانه|دانشنامه)/u},
 {action:'open_projects',pattern:/(?:پروژه(?:\s*ها)?).{0,24}(?:باز\s*کن|بازش\s*کن|برو|وارد\s*(?:شو)?)|(?:برو|وارد\s*(?:شو)?|باز\s*کن).{0,24}پروژه/u}
];
const DESIGN=['آهنگ بساز','ملودی بساز','موسیقی بساز','قطعه بساز','تنظیم موسیقی طراحی کن','ساختار قطعه طراحی کن'];
const GREETINGS=/^(سلام|درود|صبح بخیر|عصر بخیر|شب بخیر|خسته نباشی|خسته نباشید|ممنون|متشکرم|سپاس|مرسی|خوبی|چطوری|چه خبر)[!.؟\s]*$/u;
// Whole-message imperatives only, so questions about a feature still reach the model.
const EXACT=[
 {action:'analyze_audio',pattern:/^(?:لطفا )?(?:این )?(?:فایل(?: صوتی)?|صدا|موسیقی) را (?:تحلیل|آنالیز|بررسی) کن$/u},
 {action:'render_audio',pattern:/^(?:لطفا )?پردازش(?: فعلی)? را اجرا کن$/u},
 {action:'play_audio',pattern:/^(?:لطفا )?(?:این )?(?:فایل|صدا) را پخش کن$/u},
 {action:'export_wav',pattern:/^(?:لطفا )?خروجی (?:wav|وی ای وی) بگیر$/u},
 {action:'reset_fx',pattern:/^(?:لطفا )?(?:افکت(?: ها)? را (?:بازنشانی|ریست) کن|(?:بازنشانی|ریست) افکت(?: ها)?)$/u},
 {action:'choose_file',pattern:/^(?:لطفا )?(?:(?:یک )?فایل(?: صوتی)? (?:را )?انتخاب کن|انتخاب فایل)$/u},
 {action:'status',pattern:/^(?:وضعیت(?: فایل(?: فعلی)?)?(?: را)?(?: بگو| نشان بده)?|چه فایلی (?:انتخاب شده|باز است))$/u},
 {action:'help',pattern:/^(?:راهنما|کمک|چه قابلیت هایی داری|چه کار(?:هایی)? (?:می )?(?:توانی|تونی)(?: بکنی| انجام بدهی)?)$/u},
 {action:'effects',pattern:/^(?:لطفا )?(?:افکت ?شناسی(?: فایل)?|(?:تحلیل|بررسی) افکت(?: ها)?(?: را)?(?: کن)?)$/u},
 {action:'phonetics',pattern:/^(?:لطفا )?(?:تحلیل آواشناسی|آواشناسی|هجابندی)(?: کن)?$/u}
];
const digits=value=>value.replace(/[۰-۹]/g,c=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[٠-٩]/g,c=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c));
function exactCommand(text){
 const plain=digits(text).replace(/[.!؟?]+$/u,'').trim();
 const reverb=plain.match(/^(?:لطفا )?(?:ریورب|ریبرب)(?: را)?(?: (?:روی|به))? (?:(\d{1,2}) ?(?:درصد|%|٪)(?: (?:تنظیم کن|بگذار|کن))?|(صفر|خاموش)(?: کن)?)$/u);
 if(reverb)return {action:'set_reverb',value:reverb[2]?0:Math.min(50,Number(reverb[1]))};
 return EXACT.find(item=>item.pattern.test(plain))||null;
}
function route(raw){
 const text=norm(raw);
 if(!text)return {type:'conversation',text,reason:'empty'};
 if(GREETINGS.test(text))return {type:'conversation',text,reason:'greeting',invokeModel:false};
 const navigation=NAVIGATION.find(item=>item.pattern.test(text));
 if(navigation)return {type:'studio_command',text,action:navigation.action};
 const exact=exactCommand(text);
 if(exact)return exact.value===undefined?{type:'studio_command',text,action:exact.action}:{type:'studio_command',text,action:exact.action,value:exact.value};
 // A direct command must be the whole message, not a phrase inside a longer sentence.
 const bare=text.replace(/[.!؟?]+$/u,'').replace(/^(?:لطفا|خب|حالا) /u,'').replace(/ (?:لطفا|دیگه)$/u,'').trim();
 const direct=DIRECT.find(item=>item.terms.some(term=>bare===norm(term)||(item.action==='render_audio'&&bare.endsWith(' '+norm(term)))));
 if(direct)return {type:'studio_command',text,action:direct.action};
 if(includesAny(text,DESIGN))return {type:'music_design',text};
 return {type:'conversation',text,reason:'ordinary_or_question',invokeModel:true};
}
const ACTIONS=new Set(['analyze','effects','phonetics','open_composer','open_projects','open_library','choose_file','set_reverb','reset_fx','render','play','export_wav','status','help']);
function buildContext(snapshot={}){
 return Object.freeze({
  activeFileName:typeof snapshot.fileName==='string'?snapshot.fileName.slice(0,160):null,
  activeFileDuration:Number.isFinite(snapshot.duration)?Math.max(0,Math.min(snapshot.duration,86400)):null,
  activeFileSampleRate:Number.isFinite(snapshot.sampleRate)?snapshot.sampleRate:null,
  activeFileChannels:Number.isFinite(snapshot.channels)?snapshot.channels:null,
  language:typeof snapshot.language==='string'?snapshot.language.slice(0,16):'fa-IR',
  activeEffects:Array.isArray(snapshot.effects)?snapshot.effects.filter(x=>typeof x==='string').slice(0,16):[]
 });
}
function parseModelJSON(raw){
 const source=String(raw??'').trim();
 let value;
 try{value=JSON.parse(source)}catch{throw new Error('پاسخ مدل JSON معتبر نیست.')}
 if(!value||Array.isArray(value)||typeof value!=='object')throw new Error('ساختار پاسخ مدل باید یک شیء JSON باشد.');
 if(typeof value.reply!=='string'||!value.reply.trim())throw new Error('فیلد reply در پاسخ مدل خالی یا نامعتبر است.');
 const action=value.action===null||value.action===undefined?null:value.action;
 if(action!==null&&(typeof action!=='object'||Array.isArray(action)))throw new Error('فیلد action باید شیء یا null باشد.');
 if(action&&(!ACTIONS.has(action.name)||typeof action.name!=='string'))throw new Error('فرمان مدل در فهرست مجاز نیست.');
 const params=action?.params===undefined?{}:action.params;
 if(!params||typeof params!=='object'||Array.isArray(params))throw new Error('پارامترهای فرمان باید شیء باشند.');
 return Object.freeze({reply:value.reply.trim().slice(0,1800),action:action?Object.freeze({name:action.name,params:Object.freeze({...params})}):null});
}
function createSpeechInput(onFinal,options={}){
 const Recognition=options.Recognition||(typeof window!=='undefined'&&(window.SpeechRecognition||window.webkitSpeechRecognition));
 if(!Recognition)throw new Error('تشخیص گفتار در این مرورگر در دسترس نیست.');
 const recognition=new Recognition();
 recognition.lang=options.language||'fa-IR';
 recognition.continuous=true;
 recognition.interimResults=true;
 recognition.maxAlternatives=1;
 let finalParts=[],submitted=false,active=false;
 recognition.onresult=event=>{
  const interim=[];
  for(let i=event.resultIndex||0;i<event.results.length;i++){
   const result=event.results[i],text=String(result?.[0]?.transcript||'').trim();
   if(!text)continue;
   if(result.isFinal)finalParts[i]=text;else interim.push(text);
  }
  options.onTranscript?.({finalText:finalParts.filter(Boolean).join(' ').trim(),interimText:interim.join(' ').trim()});
 };
 recognition.onend=()=>{
  active=false;
  if(submitted)return;
  submitted=true;
  const text=finalParts.filter(Boolean).join(' ').replace(/\s+/g,' ').trim();
  if(text)onFinal(text);
 };
 recognition.onerror=event=>options.onError?.(event.error||'unknown');
 return {
  start(){if(active)return;finalParts=[];submitted=false;active=true;try{recognition.start()}catch(error){active=false;throw error}},
  stop(){if(!active)return;recognition.stop()},
  abort(){submitted=true;active=false;recognition.abort()},
  isListening:()=>active,
  recognition
 };
}
function createSpeechOutput(options={}){
 let unlocked=false;
 const synth=options.synth||(typeof window!=='undefined'?window.speechSynthesis:null);
 const Utterance=options.Utterance||(typeof window!=='undefined'?window.SpeechSynthesisUtterance:null);
 return {
  unlock(){unlocked=true;try{synth?.resume?.()}catch{}},
  speak(text,settings={}){
   if(!synth||!Utterance)throw new Error('موتور گفتار مرورگر در دسترس نیست.');
   if(!unlocked)throw new Error('برای فعال‌سازی صدا ابتدا یک‌بار دکمه ارسال یا آزمایش صدا را لمس کن.');
   synth.cancel();
   const utterance=new Utterance(String(text??'').trim());
   utterance.lang=settings.language||'fa-IR';
   utterance.rate=Math.max(.7,Math.min(1.3,Number(settings.rate)||1));
   utterance.pitch=Math.max(.7,Math.min(1.3,Number(settings.pitch)||1));
   utterance.volume=Math.max(0,Math.min(1,Number(settings.volume??1)));
   synth.speak(utterance);
   return utterance;
  },
  stop(){try{synth?.cancel?.()}catch{}}
 };
}
const api=Object.freeze({version:'1.0.0',route,buildContext,parseModelJSON,createSpeechInput,createSpeechOutput});
if(typeof module!=='undefined'&&module.exports)module.exports=api;
if(typeof window!=='undefined')window.BokanAssistantArchitecture=api;
})();