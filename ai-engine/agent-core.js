(()=>{'use strict';
const norm=v=>String(v??'').normalize('NFKC').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[ۀة]/g,'ه').replace(/\u0640/g,'').replace(/\s+/g,' ').trim().toLowerCase();
const has=(s,a)=>a.some(x=>s.includes(x));
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const INTENTS=[
 ['analyze_audio',['تحلیل فایل','تحلیل موسیقی','آنالیز','بررسی فایل','bpm','تمپو'],1],
 ['analyze_effects',['افکت شناسی','افکت‌شناسی','شناخت افکت','تحلیل افکت','چه افکتی'],1],
 ['analyze_vocal',['تحلیل وکال','تحلیل آواز','بررسی وکال','صدای خواننده'],1],
 ['phonetics',['آواشناسی','هجابندی','حرکت گذاری','حرکت‌گذاری','تلفظ','اعراب گذاری']],
 ['play_audio',['پخش کن','گوش بده','بشنو','پخش فایل'],1],
 ['render_audio',['پردازش را اجرا','رندر کن','اعمال افکت','پردازش صدا'],1],
 ['export_audio',['خروجی wav','دانلود wav','خروجی بگیر','فایل wav'],1],
 ['set_reverb',['ریورب','ریبرب','reverb']],
 ['set_eq',['اکولایزر','eq','گین','gain']],
 ['create_music',['بساز','آهنگ بساز','قطعه بساز','ملودی بساز','ایده موسیقی','تنظیم کن','آهنگسازی','آهنگ‌سازی']],
 ['explain',['چرا','توضیح بده','مقایسه کن','چه تفاوتی','راهنما','چه کارهایی']]
];
const STYLES=[['dabke',['دبکه','دبکه‌ای','دبکه ای']],['arabic_pop',['عربی','پاپ عربی']],['folk',['فولکلور','محلی','مقامی','فولک']],['electronic',['الکترونیک','سینث','سینت']],['rock',['راک','گیتار الکتریک']],['cinematic',['سینمایی','حماسی','تریلر']],['ballad',['بالاد','احساسی','عاشقانه']],['dance',['رقص','دانس','رقصی']]];
const ROLES=[['wordless_vocal',['وکال بی کلام','وکال بی‌کلام','آواز بی کلام','آواز بی‌کلام','تحریر','vocalise']],['lead_vocal',['وکال اصلی','صدای اصلی','خواننده']],['zurna',['زرنا','زورنا','مزمار']],['darbuka',['دربوکا','داربوکا','دربکه']],['strings',['سازهای زهی','استرینگ','ویولن']],['bass',['بیس','باس']],['synth',['سینث','سینت']],['choir',['گروه کر','همخوانی']]];
const detect=(s,map)=>map.filter(([,terms])=>has(s,terms)).map(([id])=>id);
function extractNumber(s,word,min,max){const i=s.indexOf(word);if(i<0)return null;const m=s.slice(i+word.length,i+word.length+24).match(/^\s*(?:روی|به|حدود|در|:)?\s*([0-9۰-۹]{1,3})/);if(!m)return null;const n=Number(m[1].replace(/[۰-۹]/g,c=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(c)));return Number.isFinite(n)?clamp(n,min,max):null}
function energy(s){if(has(s,['آرام','ملایم','خلوت','کم انرژی','کم‌انرژی']))return'low';if(has(s,['انرژی بالا','پر انرژی','پرانرژی','کوبنده','انفجاری']))return'high';if(has(s,['متعادل','متوسط']))return'medium';return'unspecified'}
function vocal(s){if(has(s,['تحریر بی کلام','تحریر بی‌کلام','وکال بی کلام','وکال بی‌کلام','آواز بی کلام','آواز بی‌کلام']))return'wordless';if(has(s,['بدون وکال','بی کلام','بی‌کلام','فقط ساز']))return'instrumental';if(has(s,['تحریر']))return'wordless';if(has(s,['با خواننده','وکال اصلی','آواز با کلام']))return'lead';return'unspecified'}
function options(d){const wordless=d.vocal==='wordless'||d.roles.includes('wordless_vocal');return[
{name:'A · هسته مینیمال',architecture:'یک موتیف کوتاه و شاخص، بیس کم‌تحرک، ریتم با فضای خالی و پاسخ ملودیک محدود.',vocal:wordless?'تحریر تک‌جمله‌ای در انتهای هر دو میزان؛ با فرود روشن.':'سازها محورند؛ وکال فقط با تأیید اضافه شود.',risk:'اگر موتیف به‌اندازه کافی متمایز نباشد، قطعه یکنواخت می‌شود.'},
{name:'B · پاسخ‌وپرسش',architecture:d.styles.includes('dabke')?'پرکاشن اصلی با زینت‌های کوتاه؛ ساز لید بین جمله‌های ریتمیک پاسخ بدهد.':'جمله اصلی و پاسخ در رجیستر متفاوت؛ تغییر بافت هر چهار یا هشت میزان.',vocal:wordless?'تحریر پاسخ‌گو با واکه متفاوت و طول نت متغیر.':'پاسخ ساز به‌جای وکال؛ فضای ملودی حفظ شود.',risk:'پاسخ‌ها نباید جمله اصلی را بپوشانند.'},
{name:'C · اوج تدریجی',architecture:d.styles.includes('cinematic')?'درون‌مایه کم‌حجم، پد کنترل‌شده، ضربه‌های سینمایی با فاصله و اوج لایه‌ای.':'شروع با یک لایه شاخص، افزودن تدریجی پرکاشن و هارمونی، توقف کوتاه پیش از اوج.',vocal:wordless?'تحریر در اوج با دامنه محدود و فرود مشخص؛ نه تحریر ممتد.':'اوج با تغییر رجیستر و تراکم، نه فقط افزایش ولوم.',risk:'اوج زودهنگام، فضای رشد ادامه قطعه را می‌گیرد.'}
]}
function classifyConversation(s){
 const clean=s.replace(/[،؛,:.!؟?]+/g,' ').replace(/\s+/g,' ').trim();
 const withoutGreeting=clean.replace(/^(?:سلام|درود)[\s،؛,:-]+/u,'').trim();
 if(/^(?:سلام|درود|صبح بخیر|عصر بخیر|شب بخیر|خسته نباشی|خسته نباشید|الو|hey|hello|hi)$/iu.test(clean))
  return 'سلام. خوش آمدی؛ آماده‌ام کمکت کنم. بگو چه کاری انجام بدهم.';
 if(/^(?:ممنون|متشکرم|سپاس|مرسی|دمت گرم|دستت درد نکنه)$/u.test(clean))
  return 'خواهش می‌کنم. اگر کار دیگری داری، بگو تا انجامش بدهیم.';
 const ownerClaim=/(?:مالک|صاحب|مدیر)\s+(?:من|تو|این\s+استودیو|استودیو|بوکان(?:\s+استودیو)?)/u.test(withoutGreeting)
  || /^(?:من|اینجانب)\s+(?:مالک|صاحب|مدیر)\s+(?:این\s+)?(?:استودیو|بوکان)(?:\s+استودیو)?$/u.test(withoutGreeting)
  || /^(?:من|اینجانب)\s+[\p{L}‌]{2,30}(?:\s+[\p{L}‌]{2,30}){0,2}\s+(?:هستم|ام)\s+(?:مالک|صاحب|مدیر)\s+(?:تو|این\s+استودیو|استودیو|بوکان(?:\s+استودیو)?)$/u.test(withoutGreeting);
 const knownOwnerIntro=/^(?:من|اینجانب)\s+رحمانی(?:\s+(?:هستم|ام))?$/u.test(withoutGreeting);
 const ordinaryIntro=/^(?:من|اینجانب)\s+[\p{L}‌]{2,30}(?:\s+[\p{L}‌]{2,30}){0,2}\s+(?:هستم|ام)$/u.test(withoutGreeting);
 if(ownerClaim||knownOwnerIntro)
  return 'متوجه شدم؛ شما رحمانی، مالک BOKAN STUDIO هستید. خوش آمدید. چه کاری در استودیو انجام بدهم؟';
 if(ordinaryIntro)
  return 'خوشوقتم. معرفی‌ات را دریافت کردم؛ بگو چه کمکی از دستم برمی‌آید.';
 return null;
}
function understand(raw,ctx={}){
 const s=norm(raw);
 const conversationalReply=classifyConversation(s);
 if(conversationalReply)return {text:s,intent:'conversation',confidence:0.99,hasFile:!!ctx.hasFile,needsFile:false,reply:conversationalReply,bpm:null,reverb:null,styles:[],roles:[],mood:[],energy:'unspecified',vocal:'unspecified',conflicts:[],relationships:[],options:[],critique:[],plan:[],missing:[]};
 const rank=INTENTS.map(([id,terms,needsFile])=>({id,score:terms.reduce((n,t)=>n+(s.includes(norm(t))?1:0),0),needsFile:!!needsFile})).filter(x=>x.score).sort((a,b)=>b.score-a.score);
 const intent=rank[0]||{id:(has(s,['ایده','ساختار','طرح موسیقی','پیشنهاد موسیقی','تنظیم موسیقی'])?'creative_brief':'conversation'),score:0,needsFile:false};
 if(intent.id==='conversation')return {text:s,intent:'conversation',confidence:0.42,hasFile:!!ctx.hasFile,needsFile:false,reply:'منظورت را کامل نگرفتم. درباره خود استودیو صحبت می‌کنی یا درخواست موسیقایی داری؟',bpm:null,reverb:null,styles:[],roles:[],mood:[],energy:'unspecified',vocal:'unspecified',conflicts:[],relationships:[],options:[],critique:[],plan:[],missing:[]};
 const styles=detect(s,STYLES),roles=detect(s,ROLES),mood=[];
 if(has(s,['غمگین','اندوهگین','حزین']))mood.push('melancholic');
 if(has(s,['شاد','امیدوار','روشن']))mood.push('uplifting');
 if(has(s,['مرموز','تیره','پر تنش']))mood.push('tense');
 if(has(s,['حماسی','باشکوه']))mood.push('majestic');
 const d={text:s,intent:intent.id,confidence:rank.length?Math.min(.98,.58+intent.score*.12):.42,hasFile:!!ctx.hasFile,needsFile:intent.needsFile,bpm:extractNumber(s,'bpm',40,220)||extractNumber(s,'تمپو',40,220),reverb:extractNumber(s,'ریورب',0,50),styles,roles,mood,energy:energy(s),vocal:vocal(s)};
 d.conflicts=[];
 if(d.energy==='low'&&has(s,['کوبنده','انفجاری','انرژی بالا']))d.conflicts.push('انرژی پایین و ضربه‌گذاری انفجاری هم‌زمان خواسته شده‌اند؛ باید انرژی ریتم از فضای کلی جدا شود.');
 if(d.vocal==='instrumental'&&roles.includes('wordless_vocal'))d.conflicts.push('«بدون وکال» با درخواست تحریر بی‌کلام تعارض دارد.');
 if(styles.includes('ballad')&&styles.includes('dance'))d.conflicts.push('بالاد و دانس هم‌زمان آمده‌اند؛ نقش هرکدام در فرم باید تعیین شود.');
 d.relationships=[];
 if(d.vocal==='wordless'||roles.includes('wordless_vocal'))d.relationships.push('تحریر بی‌کلام باید با فضای خالی میان ضرب‌ها و طول جمله ملودیک هماهنگ شود؛ تزئین سریع روی هر ضرب وضوح ملودی را کم می‌کند.');
 if(roles.includes('zurna'))d.relationships.push('زرنا/مزمار در رجیستر میانی و بالا به فضای فرکانسی نیاز دارد؛ سینث روشن یا وکال پرتحریر می‌تواند آن را بپوشاند.');
 if(roles.includes('darbuka'))d.relationships.push('الگوی دربوکا باید با کیک و بیس از نظر زیرتقسیم ریتمی قفل شود؛ تکرار هم‌زمان همه ضربه‌ها تراکم می‌سازد.');
 if(d.energy==='high')d.relationships.push('برای انرژی بالا، کنتراست سکوت و ورود لایه‌ها معمولاً از افزایش دائمی تعداد سازها مؤثرتر است.');
 d.options=options(d);d.critique=[];
 if(styles.length>2)d.critique.push('سبک‌های زیادی انتخاب شده‌اند؛ یک سبک باید هویت اصلی و بقیه فقط رنگ‌آمیزی باشند.');
 if(roles.length>4)d.critique.push('نقش‌های زیادی هم‌زمان آمده‌اند؛ لید، ریتم و پس‌زمینه را جدا کن.');
 if(d.vocal==='unspecified')d.critique.push('نقش وکال روشن نیست؛ آواز باکلام، تحریر بی‌کلام یا قطعه بی‌کلام باید تعیین شود.');
 if(d.energy==='unspecified')d.critique.push('سطح انرژی مشخص نیست و روی تمپو، تراکم ریتم و دامنه دینامیک اثر می‌گذارد.');
 d.plan=intent.id==='create_music'||intent.id==='creative_brief'?['تثبیت هویت سبک و نقش لایه‌ها','ساخت سه معماری متفاوت و مقایسه ریسک‌ها','تبدیل طرح منتخب به عملیات قابل اجرا پس از اتصال موتور تولید']:['تعیین هدف دقیق','بررسی ورودی و پیش‌نیازها','اجرای فقط قابلیت‌های تأییدشده موتور'];
 d.missing=[];if(d.needsFile&&!d.hasFile)d.missing.push('برای اجرای این عملیات، فایل صوتی لازم است.');
 return d
}
function format(d){
 if(d.intent==='conversation')return d.reply;
 const labels={analyze_audio:'تحلیل موسیقی',analyze_effects:'تحلیل افکت',analyze_vocal:'تحلیل وکال',phonetics:'آواشناسی',play_audio:'پخش',render_audio:'پردازش',export_audio:'خروجی',set_reverb:'تنظیم ریورب',set_eq:'تنظیم EQ',create_music:'طراحی موسیقی',explain:'تحلیل/توضیح',creative_brief:'طراحی ایده'};
 const a=['برداشت از درخواست: '+(labels[d.intent]||'درخواست موسیقایی')+' · اطمینان '+Math.round(d.confidence*100)+'٪'];
 if(d.bpm)a.push('تمپوی درخواستی: '+d.bpm+' BPM');if(d.reverb!==null)a.push('ریورب درخواستی: '+d.reverb+'٪');
 if(d.styles.length)a.push('جهت‌های سبکی: '+d.styles.join('، '));if(d.roles.length)a.push('نقش‌ها/سازها: '+d.roles.join('، '));if(d.mood.length)a.push('حس: '+d.mood.join('، '));if(d.energy!=='unspecified')a.push('انرژی: '+d.energy);
 if(d.conflicts.length)a.push('تعارض‌ها:\n• '+d.conflicts.join('\n• '));if(d.relationships.length)a.push('ارتباط لایه‌ها:\n• '+d.relationships.join('\n• '));
 if(['create_music','creative_brief'].includes(d.intent)){a.push('سه معماری پیشنهادی:');for(const o of d.options)a.push(o.name+'\n'+o.architecture+'\nوکال: '+o.vocal+'\nریسک: '+o.risk);if(d.critique.length)a.push('نقد و کنترل کیفیت:\n• '+d.critique.join('\n• '))}
 a.push('مسیر کار:\n۱. '+d.plan.join('\n۲. '));if(d.missing.length)a.push('پیش‌نیاز:\n• '+d.missing.join('\n• '));
 a.push('مرز اجرایی: این هسته درخواست را تحلیل و طرح می‌سازد؛ تولید کامل موسیقی/صدای انسانی و جداسازی Stem هنوز در موتور فعلی فعال نیستند.');
 return a.join('\n\n')
}
(typeof window!=='undefined'?window:globalThis).BokanAgentCore={version:'0.1.0',understand,format};
})();