(()=>{'use strict';
const norm=v=>String(v??'').normalize('NFKC').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[ۀة]/g,'ه').replace(/\u0640/g,'').replace(/\s+/g,' ').trim().toLowerCase();
const has=(s,a)=>a.some(x=>s.includes(x));
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const INTENTS=[
 ['analyze_audio',['تحلیل فایل','تحلیل موسیقی','تحلیل کن','فایل را تحلیل کن','آنالیز','بررسی فایل','bpm','تمپو'],1],
 ['analyze_effects',['افکت شناسی','افکت‌شناسی','شناخت افکت','تحلیل افکت','چه افکتی'],1],
 ['analyze_vocal',['تحلیل وکال','تحلیل آواز','بررسی وکال','صدای خواننده'],1],
 ['phonetics',['آواشناسی','هجابندی','حرکت گذاری','حرکت‌گذاری','تلفظ','اعراب گذاری']],
 ['play_audio',['پخش کن','گوش بده','بشنو','پخش فایل'],1],
 ['render_audio',['پردازش را اجرا','رندر کن','اعمال افکت','پردازش صدا'],1],
 ['export_audio',['خروجی wav','دانلود wav','خروجی بگیر','فایل wav'],1],
 ['set_reverb',['ریورب','ریبرب','reverb']],
 ['set_eq',['اکولایزر','eq','گین','gain']],
 ['create_music',['آهنگ بساز','قطعه بساز','ملودی بساز','موسیقی بساز','برایم آهنگ بساز','برام آهنگ بساز','ایده موسیقی','تنظیم موسیقی','آهنگسازی','آهنگ‌سازی']],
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
function measureAudio(buffer){
 if(!buffer||!buffer.length||!buffer.sampleRate)return null;
 const sr=buffer.sampleRate,channels=buffer.numberOfChannels||1,duration=buffer.duration||buffer.length/sr;
 const stride=Math.max(1,Math.floor(sr/11025)),effectiveRate=sr/stride,n=1024,hop=n*8,maxSamples=Math.min(buffer.length,Math.floor(sr*30));
 const read=(channel,index)=>buffer.getChannelData(channel)[index]||0;
 let sum=0,peak=0,clip=0,count=0,stereoCross=0,leftEnergy=0,rightEnergy=0;
 for(let i=0;i<maxSamples;i+=stride){let v=0;for(let c=0;c<channels;c++)v+=read(c,i)/channels;sum+=v*v;peak=Math.max(peak,Math.abs(v));if(Math.abs(v)>=.999)clip++;count++}
 const frames=[],band={low:0,mid:0,high:0};
 const frameCount=Math.min(24,Math.max(1,Math.floor((maxSamples/stride-n)/hop)+1));
 for(let f=0;f<frameCount;f++){
  const start=f*hop,mono=new Float64Array(n);let e=0,z=0,prev=0;
  for(let i=0;i<n;i++){const idx=(start+i)*stride;let v=0;for(let c=0;c<channels;c++)v+=read(c,idx)/channels;mono[i]=v;e+=v*v;if(i&&((v>=0)!==(prev>=0)))z++;prev=v}
  const rms=Math.sqrt(e/n);let power=0,weighted=0,geoLog=0,arith=0,bins=0;
  for(let k=1;k<512;k++){const omega=2*Math.PI*k/n,co=2*Math.cos(omega);let a=0,b=0;for(let i=0;i<n;i++){const q=mono[i]+co*a-b;b=a;a=q}const p=Math.max(1e-16,a*a+b*b-co*a*b),hz=k*effectiveRate/n;power+=p;weighted+=hz*p;geoLog+=Math.log(p);arith+=p;bins++;if(hz<180)band.low+=p;else if(hz<2500)band.mid+=p;else band.high+=p}
  frames.push({rms,centroid:power?weighted/power:0,flatness:Math.exp(geoLog/bins)/(arith/bins||1),zcr:z/(n-1)});
 }
 if(channels>1){const step=Math.max(1,Math.floor(maxSamples/5000));for(let i=0;i<maxSamples;i+=step){const l=read(0,i),r=read(1,i);stereoCross+=l*r;leftEnergy+=l*l;rightEnergy+=r*r}}
 const levels=frames.map(x=>20*Math.log10(Math.max(x.rms,1e-8))).sort((a,b)=>a-b),pct=p=>levels[Math.min(levels.length-1,Math.floor((levels.length-1)*p))]||-160;
 const total=band.low+band.mid+band.high||1,rmsValue=Math.sqrt(sum/Math.max(1,count));
 const result={duration:Math.round(duration*10)/10,sampleRate:sr,channels,rmsDb:20*Math.log10(Math.max(rmsValue,1e-8)),peakDb:20*Math.log10(Math.max(peak,1e-8)),crestDb:20*Math.log10(Math.max(peak,1e-8)/Math.max(rmsValue,1e-8)),dynamicRangeDb:Math.round((pct(.9)-pct(.1))*10)/10,clippedPercent:Math.round(clip/Math.max(1,count)*10000)/100,centroidHz:Math.round(frames.reduce((a,x)=>a+x.centroid,0)/frames.length),flatness:Math.round(frames.reduce((a,x)=>a+x.flatness,0)/frames.length*1000)/1000,zeroCrossing:Math.round(frames.reduce((a,x)=>a+x.zcr,0)/frames.length*1000)/1000,lowShare:Math.round(band.low/total*100),midShare:Math.round(band.mid/total*100),highShare:Math.round(band.high/total*100),stereoCorrelation:channels>1?Math.round(stereoCross/Math.sqrt(Math.max(1e-12,leftEnergy*rightEnergy))*100)/100:null};
 result.flags=[];if(result.clippedPercent>.1)result.flags.push('نشانه‌ای از کلیپینگ دیده شد؛ قله‌ها را بررسی کن.');if(result.crestDb>18)result.flags.push('ضریب قله به میانگین زیاد است؛ دینامیک گذرا برجسته است.');if(result.dynamicRangeDb<4)result.flags.push('دامنه تغییر سطح محدود است؛ احتمال فشردگی زیاد وجود دارد، اما اثبات کمپرسور نیست.');if(result.flatness>.35)result.flags.push('طیف نسبتاً نویزی/پهن‌باند است؛ این شاخص به‌تنهایی نوع ساز یا افکت را مشخص نمی‌کند.');return result;
}
function classifyConversation(s){
 const clean=s.replace(/[،؛,:.!؟?]+/g,' ').replace(/\s+/g,' ').trim();
 const withoutGreeting=clean.replace(/^(?:سلام|درود)[\s،؛,:-]+/u,'').trim();
 const abilityQuestion=/(?:بلدی|می\s*تونی|میتونی|می‌توانی|آیا\s+می\s*تونی|آیا\s+می‌توانی)/u.test(clean)
  && /(?:آهنگ|موسیقی|ملودی|قطعه)/u.test(clean)
  && /(?:بسازی|بسازید|آهنگسازی)/u.test(clean);
 if(abilityQuestion)
  return 'سلام، ممنون؛ آماده‌ام. بله، می‌توانم در طراحی ملودی، ریتم، تنظیم و ساختار موسیقی کمکت کنم. چه سبکی مدنظرت است؟';
 if(/^(?:سلام|درود)\s+(?:صدا\s+میاد|صدا\s+می‌آید|صدای\s+من\s+میاد|صدای\s+من\s+می‌آید)$/u.test(clean))
  return 'سلام. پیامت را دریافت کردم. برای اطمینان از صدای خروجی، دکمه آزمایش صدای دستیار را بزن.';
 if(/^(?:سلام|درود)\s+(?:خوبی|خوب هستی|چطوری|حالت چطوره)?\s*(?:جوابی\s+نداری\s+بدی|چرا\s+جواب\s+نمی(?:دی|دهی)|جواب\s+بده)?$/u.test(clean))
  return 'سلام، خوبم و آماده‌ام. پیامت را دریافت کردم؛ بگو چه کاری از دستم برمی‌آید.';
 if(/^(?:سلام|درود|صبح بخیر|عصر بخیر|شب بخیر|خسته نباشی|خسته نباشید|الو|hey|hello|hi)$/iu.test(clean))
  return 'سلام. خوش آمدی؛ آماده‌ام کمکت کنم. بگو چه کاری انجام بدهم.';
 if(/^(?:(?:سلام|درود)\s+)?(?:دستیار\s+)?(?:خوبی|خوب هستی|چطوری|حالت چطوره|چه خبر|خوبم ممنون|مرسی خوبم)(?:\s*[؟?])?$/u.test(clean))
  return 'ممنون، آماده‌ام و درست کار می‌کنم. تو چه کاری داری؟';
 if(/^(?:ممنون|متشکرم|سپاس|مرسی|دمت گرم|دستت درد نکنه)$/u.test(clean))
  return 'خواهش می‌کنم. اگر کار دیگری داری، بگو تا انجامش بدهیم.';
 const ownerClaim=/(?:مالک|صاحب|مدیر)\s+(?:من|تو|این\s+استودیو|استودیو|بوکان(?:\s+استودیو)?)/u.test(withoutGreeting)
  || /^(?:من|اینجانب)\s+(?:مالک|صاحب|مدیر)\s+(?:این\s+)?(?:استودیو|بوکان)(?:\s+استودیو)?$/u.test(withoutGreeting)
  || /^(?:من|اینجانب)\s+[\p{L}‌]{2,30}(?:\s+[\p{L}‌]{2,30}){0,2}\s+(?:هستم|ام)\s+(?:مالک|صاحب|مدیر)\s+(?:تو|این\s+استودیو|استودیو|بوکان(?:\s+استودیو)?)$/u.test(withoutGreeting);
 const knownOwnerIntro=/^(?:من|اینجانب)\s+رحمانی(?:\s+(?:هستم|ام))?(?:\s+(?:را\s+)?(?:شناختی|می‌شناسی))?$/u.test(withoutGreeting);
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
 const explicitMusicCommand=/(?:آهنگ|قطعه|ملودی|موسیقی)(?:\s+\S+){0,12}\s+(?:بساز|بسازید|بسازش)[.!؟?]*$/u.test(s);
 if(explicitMusicCommand&&!rank.some(x=>x.id==='create_music'))rank.unshift({id:'create_music',score:1,needsFile:false});
 const intent=rank[0]||{id:(has(s,['ایده','ساختار','طرح موسیقی','پیشنهاد موسیقی','تنظیم موسیقی'])?'creative_brief':'conversation'),score:0,needsFile:false};
 if(intent.id==='conversation')return {text:s,intent:'conversation',confidence:0.42,hasFile:!!ctx.hasFile,needsFile:false,reply:'منظورت را کامل نگرفتم. درباره خود استودیو صحبت می‌کنی یا درخواست موسیقایی داری؟',bpm:null,reverb:null,styles:[],roles:[],mood:[],energy:'unspecified',vocal:'unspecified',conflicts:[],relationships:[],options:[],critique:[],plan:[],missing:[]};
 const styles=detect(s,STYLES),roles=detect(s,ROLES),mood=[];
 if(has(s,['غمگین','اندوهگین','حزین']))mood.push('melancholic');
 if(has(s,['شاد','امیدوار','روشن']))mood.push('uplifting');
 if(has(s,['مرموز','تیره','پر تنش']))mood.push('tense');
 if(has(s,['حماسی','باشکوه']))mood.push('majestic');
 const d={text:s,intent:intent.id,confidence:rank.length?Math.min(.98,.58+intent.score*.12):.42,hasFile:!!ctx.hasFile,needsFile:intent.needsFile,bpm:extractNumber(s,'bpm',40,220)||extractNumber(s,'تمپو',40,220),reverb:extractNumber(s,'ریورب',0,50),styles,roles,mood,energy:energy(s),vocal:vocal(s),audio:measureAudio(ctx.buffer)};
 d.conflicts=[];
 if(d.energy==='low'&&has(s,['کوبنده','انفجاری','انرژی بالا']))d.conflicts.push('انرژی پایین و ضربه‌گذاری انفجاری هم‌زمان خواسته شده‌اند؛ باید انرژی ریتم از فضای کلی جدا شود.');
 if(d.vocal==='instrumental'&&roles.includes('wordless_vocal'))d.conflicts.push('«بدون وکال» با درخواست تحریر بی‌کلام تعارض دارد.');
 if(styles.includes('ballad')&&styles.includes('dance'))d.conflicts.push('بالاد و دانس هم‌زمان آمده‌اند؛ نقش هرکدام در فرم باید تعیین شود.');
 d.relationships=[];
 if(d.vocal==='wordless'||roles.includes('wordless_vocal'))d.relationships.push('تحریر بی‌کلام باید با فضای خالی میان ضرب‌ها و طول جمله ملودیک هماهنگ شود؛ تزئین سریع روی هر ضرب وضوح ملودی را کم می‌کند.');
 if(roles.includes('zurna'))d.relationships.push('زرنا/مزمار در رجیستر میانی و بالا به فضای فرکانسی نیاز دارد؛ سینث روشن یا وکال پرتحریر می‌تواند آن را بپوشاند.');
 if(roles.includes('darbuka'))d.relationships.push('الگوی دربوکا باید با کیک و بیس از نظر زیرتقسیم ریتمی قفل شود؛ تکرار هم‌زمان همه ضربه‌ها تراکم می‌سازد.');
 if(d.energy==='high')d.relationships.push('برای انرژی بالا، کنتراست سکوت و ورود لایه‌ها معمولاً از افزایش دائمی تعداد سازها مؤثرتر است.');
 if(d.audio){if(d.audio.lowShare>55)d.relationships.push('اندازه‌گیری فایل نشان می‌دهد سهم انرژی پایین زیاد است؛ فضای کیک/بیس را با سازهای بم دوباره بررسی کن.');if(d.audio.highShare>45)d.relationships.push('سهم انرژی بالا برجسته است؛ پیش از افزودن زنگ/سینث روشن، تیزی و هم‌پوشانی را کنترل کن.');if(d.audio.stereoCorrelation!==null&&d.audio.stereoCorrelation<.15)d.relationships.push('همبستگی استریو پایین است؛ سازگاری مونو و فاز را قبل از مستر بررسی کن.');}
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
 if(d.audio){a.push('شواهد اندازه‌گیری‌شده از فایل:\nمدت '+d.audio.duration+'s · '+d.audio.sampleRate+' Hz · '+d.audio.channels+' کانال · RMS '+d.audio.rmsDb.toFixed(1)+' dBFS · Peak '+d.audio.peakDb.toFixed(1)+' dBFS · Crest '+d.audio.crestDb.toFixed(1)+' dB · Dynamic range '+d.audio.dynamicRangeDb+' dB\nتوزیع باند: پایین '+d.audio.lowShare+'٪، میانی '+d.audio.midShare+'٪، بالا '+d.audio.highShare+'٪ · مرکز طیفی '+d.audio.centroidHz+' Hz · Flatness '+d.audio.flatness+' · ZCR '+d.audio.zeroCrossing+(d.audio.stereoCorrelation===null?'':' · همبستگی استریو '+d.audio.stereoCorrelation));if(d.audio.flags.length)a.push('هشدارهای QC:\n• '+d.audio.flags.join('\n• '));}
 if(d.conflicts.length)a.push('تعارض‌ها:\n• '+d.conflicts.join('\n• '));if(d.relationships.length)a.push('ارتباط لایه‌ها:\n• '+d.relationships.join('\n• '));
 if(['create_music','creative_brief'].includes(d.intent)){a.push('سه معماری پیشنهادی:');for(const o of d.options)a.push(o.name+'\n'+o.architecture+'\nوکال: '+o.vocal+'\nریسک: '+o.risk);if(d.critique.length)a.push('نقد و کنترل کیفیت:\n• '+d.critique.join('\n• '))}
 a.push('مسیر کار:\n۱. '+d.plan.join('\n۲. '));if(d.missing.length)a.push('پیش‌نیاز:\n• '+d.missing.join('\n• '));
 a.push('مرز اجرایی: این هسته درخواست را تحلیل و طرح می‌سازد؛ تولید کامل موسیقی/صدای انسانی و جداسازی Stem هنوز در موتور فعلی فعال نیستند.');
 return a.join('\n\n')
}
function route(raw,ctx={}){
 const s=norm(raw),social=classifyConversation(s);
 if(social)return {route:'chat',confidence:0.99,reply:social,invokeModel:false};
 const commands=[
  /(?:تحلیل|آنالیز|بررسی).{0,24}(?:فایل|صدا|موسیقی|وکال)|(?:فایل|صدا|موسیقی|وکال).{0,24}(?:تحلیل|آنالیز|بررسی)/u,
  /(?:افکت.?شناسی|شناخت افکت|تحلیل افکت|چه افکتی)/u,
  /(?:آواشناسی|هجابندی|حرکت.?گذاری|اعراب.?گذاری|تلفظ)/u,
  /(?:برو|باز کن|وارد شو).{0,20}(?:آهنگ.?ساز|ملودی|کمپوزر|پروژه|کتابخانه|دانشنامه)/u,
  /(?:انتخاب|بارگذار).{0,20}فایل|فایل.{0,20}(?:انتخاب|بارگذار)/u,
  /(?:ریورب|ریبرب).{0,20}(?:صفر|خاموش|[0-9۰-۹]{1,2}\s*(?:درصد|٪|%))/u,
  /(?:پردازش|رندر|اعمال افکت).{0,12}(?:اجرا|کن|بده)|(?:اجرا|کن|بده).{0,12}(?:پردازش|رندر)/u,
  /(?:فایل را )?(?:پخش کن|گوش بده|بشنو)|خروجی.{0,12}(?:wav|بگیر)|(?:وضعیت|فایل فعلی) را بگو/u,
  /(?:برایم|برام)?\s*(?:یک\s+)?(?:آهنگ|قطعه|ملودی|موسیقی)\s+(?:خوب\s+)?بساز/u
 ];
 if(commands.some(pattern=>pattern.test(s)))return {route:'command',confidence:0.94,invokeModel:false,intent:understand(raw,ctx).intent};
 const question=/[؟?]|^(?:چرا|چطور|چگونه|چیست|یعنی|آیا|میشه|می‌شه|می‌توانی|میتونی|می تونی|چه کسی|کی هستی|چه کار)/u.test(s);
 return {route:question?'chat':'ambiguous',confidence:question?0.68:0.38,invokeModel:true,reply:question?'برای پاسخ دقیق‌تر، درخواست را بررسی می‌کنم.':'منظورت را کامل نگرفتم؛ لطفاً کمی روشن‌تر بگو.'};
}
(typeof window!=='undefined'?window:globalThis).BokanAgentCore={version:'0.2.0',understand,route,format};
})();