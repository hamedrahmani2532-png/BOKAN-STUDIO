(()=>{'use strict';
const $=id=>document.getElementById(id);
const state={file:null,buffer:null,processed:null,context:null,objectUrl:null};
const set=(id,value)=>{const e=$(id);if(e)e.textContent=value};
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const fmtTime=s=>{const m=Math.floor(s/60),r=(s%60).toFixed(1).padStart(4,'0');return String(m).padStart(2,'0')+':'+r};
function audioContext(){const C=window.AudioContext||window.webkitAudioContext;if(!C)throw Error('مرورگر این گوشی از Web Audio پشتیبانی نمی‌کند.');return state.context||(state.context=new C())}
function isVideoFile(file){return /^video\//i.test(file.type)||/\.(mp4|mov|m4v|webm|mkv|3gp|avi)$/i.test(file.name)}
function waitMedia(el,event){return new Promise((resolve,reject)=>{const ok=()=>{clean();resolve()};const fail=()=>{clean();reject(Error('خواندن فایل ویدیویی ناموفق بود.'))};const clean=()=>{el.removeEventListener(event,ok);el.removeEventListener('error',fail)};el.addEventListener(event,ok,{once:true});el.addEventListener('error',fail,{once:true})})}
async function decodeVideoAudio(file){
 const ctx=audioContext();
 if(!window.MediaRecorder||!ctx.createMediaStreamDestination)throw Error('استخراج صدای ویدیو در این مرورگر پشتیبانی نمی‌شود؛ فایل صوتی را جداگانه انتخاب کن.');
 const url=URL.createObjectURL(file),video=document.createElement('video');
 video.preload='auto';video.playsInline=true;video.muted=false;
 try{
  const metadataReady=waitMedia(video,'loadedmetadata');video.src=url;video.load();await metadataReady;
  if(!Number.isFinite(video.duration)||video.duration<=0)throw Error('مدت ویدیو قابل تشخیص نیست.');
  const source=ctx.createMediaElementSource(video),dest=ctx.createMediaStreamDestination();
  source.connect(dest);
  if(!dest.stream.getAudioTracks().length)throw Error('این ویدیو ترک صوتی ندارد.');
  const mime=['audio/webm;codecs=opus','audio/webm','audio/ogg;codecs=opus'].find(t=>MediaRecorder.isTypeSupported(t));
  const recorder=new MediaRecorder(dest.stream,mime?{mimeType:mime}:undefined),chunks=[];
  const stopped=new Promise((resolve,reject)=>{recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};recorder.onerror=()=>reject(Error('ضبط صدای ویدیو ناموفق بود.'));recorder.onstop=resolve});
  recorder.start(250);
  const ended=new Promise((resolve,reject)=>{video.onended=resolve;video.onerror=()=>reject(Error('پخش ویدیو ناموفق بود.'));video.ontimeupdate=()=>{if(video.currentTime>=Math.min(video.duration,60)){video.pause();if(recorder.state!=='inactive')recorder.stop();resolve()}}});
  await video.play();await ended;
  if(recorder.state!=='inactive')recorder.stop();
  await stopped;
  const blob=new Blob(chunks,{type:recorder.mimeType||'audio/webm'});
  if(!blob.size)throw Error('صدایی از ویدیو دریافت نشد.');
  return await ctx.decodeAudioData(await blob.arrayBuffer());
 }finally{video.pause();video.removeAttribute('src');video.load();URL.revokeObjectURL(url)}
}
function decode(file){return isVideoFile(file)?decodeVideoAudio(file):file.arrayBuffer().then(data=>audioContext().decodeAudioData(data))}
function samplesMono(buffer,maxSeconds=90){const n=Math.min(buffer.length,Math.floor(buffer.sampleRate*maxSeconds));const out=new Float32Array(n);for(let c=0;c<buffer.numberOfChannels;c++){const x=buffer.getChannelData(c);for(let i=0;i<n;i++)out[i]+=x[i]/buffer.numberOfChannels}return out}
function bpmEstimate(x,sr){
 const hop=Math.max(1,Math.floor(sr/100)),env=[];
 for(let i=0;i+hop<x.length;i+=hop){let e=0;for(let j=i;j<i+hop;j++)e+=x[j]*x[j];env.push(Math.sqrt(e/hop))}
 if(env.length<300)return null;
 const diff=new Float32Array(env.length);let mean=0;
 for(let i=1;i<env.length;i++){diff[i]=Math.max(0,env[i]-env[i-1]);mean+=diff[i]}
 mean/=diff.length;for(let i=0;i<diff.length;i++)diff[i]=Math.max(0,diff[i]-mean*.35);
 let best=-1,bestLag=0;
 for(let bpm=60;bpm<=190;bpm++){const lag=Math.round(6000/bpm);let score=0;for(let i=lag;i<diff.length;i++)score+=diff[i]*diff[i-lag];if(score>best){best=score;bestLag=lag}}
 return bestLag?6000/bestLag:null
}
function goertzel(x,sr,f){const w=2*Math.PI*f/sr,c=2*Math.cos(w);let a=0,b=0;for(let i=0;i<x.length;i++){const z=x[i]+c*a-b;b=a;a=z}return Math.max(0,a*a+b*b-c*a*b)}
function pitchRanking(buffer){
 const mono=samplesMono(buffer,24),sr=buffer.sampleRate,step=Math.floor(sr*.22),win=Math.min(step,Math.floor(sr*.18)),scores=new Float64Array(12);
 const names=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];let used=0;
 for(let start=0;start+win<mono.length;start+=Math.max(win,Math.floor(sr*2))){
  let rms=0;for(let i=start;i<start+win;i++)rms+=mono[i]*mono[i];if(rms/win<1e-5)continue;
  const segment=mono.subarray(start,start+win);
  for(let midi=40;midi<=88;midi++){const f=440*Math.pow(2,(midi-69)/12);if(f>=sr/2)continue;scores[midi%12]+=goertzel(segment,sr,f)}
  used++;
 }
 if(!used)return [];
 return Array.from(scores,(v,i)=>({note:names[i],score:v})).sort((a,b)=>b.score-a.score).slice(0,5).map(x=>({note:x.note,share:Math.round(x.score/scores.reduce((a,b)=>a+b,0)*100)}))
}
async function analyze(){
 const b=state.buffer;if(!b)throw Error('ابتدا یک فایل صوتی انتخاب کن.');
 set('mobileAnalysis','در حال محاسبه ویژگی‌های صوتی...');
 const mono=samplesMono(b,90);let sum=0,peak=0;for(const v of mono){sum+=v*v;peak=Math.max(peak,Math.abs(v))}
 const ranking=pitchRanking(b),bpm=bpmEstimate(mono,b.sampleRate);
 const rms=Math.sqrt(sum/Math.max(1,mono.length));
 const result={duration:fmtTime(b.duration),sampleRate:b.sampleRate,channels:b.numberOfChannels,bpm:bpm?Math.round(bpm*10)/10:null,rmsDb:20*Math.log10(Math.max(rms,1e-8)),peakDb:20*Math.log10(Math.max(peak,1e-8)),dominantNotes:ranking};
 set('mobileAnalysis',[
 'مدت: '+result.duration,'نرخ نمونه: '+result.sampleRate+' Hz','کانال: '+result.channels,
 'تمپوی تخمینی: '+(result.bpm?result.bpm+' BPM':'داده کافی نیست'),
 'RMS: '+result.rmsDb.toFixed(1)+' dBFS','Peak: '+result.peakDb.toFixed(1)+' dBFS',
 'کلاس‌های نت غالب: '+(ranking.map(x=>x.note+' '+x.share+'%').join('، ')||'نامشخص'),
 'توجه: این‌ها تخمین‌های طیفی‌اند؛ تشخیص قطعی گام، آکورد یا مقام محسوب نمی‌شوند.'
 ].join('\n'));
 set('mobileStatus','تحلیل انجام شد');
}
function makeImpulse(ctx,seconds=1.6,decay=2.2){const len=Math.floor(ctx.sampleRate*seconds),ir=ctx.createBuffer(2,len,ctx.sampleRate);for(let c=0;c<2;c++){const d=ir.getChannelData(c);for(let i=0;i<len;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/len,decay)}return ir}
async function render(){
 const b=state.buffer;if(!b)throw Error('ابتدا فایل صوتی را انتخاب کن.');
 const rate=b.sampleRate,Offline=window.OfflineAudioContext||window.webkitOfflineAudioContext;if(!Offline)throw Error('پردازش آفلاین در این مرورگر پشتیبانی نمی‌شود.');const offline=new Offline(b.numberOfChannels,b.length,rate);
 const src=offline.createBufferSource();src.buffer=b;
 let node=src;
 const high=offline.createBiquadFilter();high.type='highpass';high.frequency.value=clamp(Number($('fxHighpass').value),20,rate/2-1);node.connect(high);node=high;
 const low=offline.createBiquadFilter();low.type='lowpass';low.frequency.value=clamp(Number($('fxLowpass').value),100,rate/2-1);node.connect(low);node=low;
 const eq=offline.createBiquadFilter();eq.type='peaking';eq.frequency.value=clamp(Number($('fxEqFreq').value),40,rate/2-1);eq.Q.value=1;eq.gain.value=Number($('fxEqGain').value);node.connect(eq);node=eq;
 const comp=offline.createDynamicsCompressor();comp.threshold.value=Number($('fxThreshold').value);comp.ratio.value=Number($('fxRatio').value);comp.attack.value=.012;comp.release.value=.18;node.connect(comp);node=comp;
 const wet=Number($('fxReverb').value)/100;
 if(wet>0){const dry=offline.createGain(),send=offline.createGain(),conv=offline.createConvolver(),returnGain=offline.createGain();conv.buffer=makeImpulse(offline,1.8,2.4);send.gain.value=wet;returnGain.gain.value=wet*.55;node.connect(dry);node.connect(send);send.connect(conv);conv.connect(returnGain);dry.connect(offline.destination);returnGain.connect(offline.destination)}
 else node.connect(offline.destination);
 src.start(0);set('mobileStatus','در حال پردازش محلی...');
 state.processed=await offline.startRendering();set('mobileStatus','پردازش آماده است');return state.processed
}
function wavBlob(buffer){
 const channels=buffer.numberOfChannels,length=buffer.length,bytes=44+length*channels*2,ab=new ArrayBuffer(bytes),v=new DataView(ab),ch=[];
 let p=0;const str=s=>{for(let i=0;i<s.length;i++)v.setUint8(p++,s.charCodeAt(i))};
 str('RIFF');v.setUint32(p,bytes-8,true);p+=4;str('WAVE');str('fmt ');v.setUint32(p,16,true);p+=4;v.setUint16(p,1,true);p+=2;v.setUint16(p,channels,true);p+=2;v.setUint32(p,buffer.sampleRate,true);p+=4;v.setUint32(p,buffer.sampleRate*channels*2,true);p+=4;v.setUint16(p,channels*2,true);p+=2;v.setUint16(p,16,true);p+=2;str('data');v.setUint32(p,length*channels*2,true);p+=4;
 for(let c=0;c<channels;c++)ch.push(buffer.getChannelData(c));
 for(let i=0;i<length;i++)for(let c=0;c<channels;c++){const s=clamp(ch[c][i],-1,1);v.setInt16(p,s<0?s*32768:s*32767,true);p+=2}
 return new Blob([ab],{type:'audio/wav'})
}
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000)}
function preview(buffer){const ctx=audioContext(),src=ctx.createBufferSource();src.buffer=buffer;src.connect(ctx.destination);src.start()}
$('mobileAudioFile')?.addEventListener('change',async e=>{const f=e.target.files?.[0];if(!f)return;try{set('mobileStatus',isVideoFile(f)?'در حال استخراج صدای ویدیو روی گوشی...':'در حال خواندن فایل صوتی...');state.file=f;state.buffer=await decode(f);state.processed=null;set('mobileFileName',f.name+' · '+fmtTime(state.buffer.duration)+(isVideoFile(f)?' · صدای استخراج‌شده':' · صوت'));set('mobileStatus',isVideoFile(f)?'صدای ویدیو استخراج شد؛ آماده تحلیل و پردازش':'فایل صوتی در حافظه موقت مرورگر بارگذاری شد');set('mobileAnalysis','برای مشاهده شاخص‌ها، دکمه تحلیل را بزن.');$('mobileAnalyzeBtn').disabled=false;$('effectsAnalyzeBtn').disabled=false;$('mobileProcessBtn').disabled=false;$('mobilePlayBtn').disabled=false}catch(err){state.file=null;state.buffer=null;set('mobileStatus','خطا: '+err.message)}finally{e.target.value=''}});
$('mobileAnalyzeBtn')?.addEventListener('click',()=>analyze().catch(e=>set('mobileStatus',e.message)));
$('mobileProcessBtn')?.addEventListener('click',()=>render().catch(e=>set('mobileStatus',e.message)));
$('mobilePlayBtn')?.addEventListener('click',async()=>{try{await audioContext().resume();preview(state.processed||state.buffer)}catch(e){set('mobileStatus',e.message)}});
$('mobileExportBtn')?.addEventListener('click',async()=>{try{const b=state.processed||await render();download(wavBlob(b),'bokan-mobile-master.wav');set('mobileStatus','خروجی WAV آماده شد')}catch(e){set('mobileStatus',e.message)}});
$('mobileResetFx')?.addEventListener('click',()=>{for(const [id,val] of Object.entries({fxHighpass:35,fxLowpass:18000,fxEqFreq:2500,fxEqGain:0,fxThreshold:-18,fxRatio:3,fxReverb:0})){const el=$(id);if(el){el.value=val;const out=$(id+'Out');if(out)out.textContent=val+(id==='fxReverb'?'%':id==='fxEqGain'||id==='fxThreshold'?' dB':'' )}}set('mobileStatus','تنظیمات افکت بازنشانی شد')});
for(const id of ['fxHighpass','fxLowpass','fxEqFreq','fxEqGain','fxThreshold','fxRatio','fxReverb'])$(id)?.addEventListener('input',e=>{const out=$(id+'Out');if(out)out.textContent=e.target.value+(id==='fxReverb'?'%':id==='fxEqGain'||id==='fxThreshold'?' dB':'');state.processed=null});

let mobileRecorder=null,mobileRecordStream=null,mobileRecordChunks=[],mobileRecordedBlob=null,mobileRecordedBuffer=null,mobileRecordUrl=null;
function setRecordStatus(message){set('mobileRecordStatus',message)}
function refreshRecordButtons(recording=false,ready=!!mobileRecordedBlob){
 const start=$('mobileRecordStartBtn'),stop=$('mobileRecordStopBtn');
 if(start)start.disabled=recording;
 if(stop)stop.disabled=!recording;
 for(const id of ['mobileRecordPlayBtn','mobileRecordUseBtn','mobileRecordDownloadBtn','mobileRecordClearBtn']){const el=$(id);if(el)el.disabled=recording||!ready}
}
$('mobileRecordStartBtn')?.addEventListener('click',async()=>{
 if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){setRecordStatus('ضبط در این مرورگر پشتیبانی نمی‌شود؛ از Chrome به‌روز و نشانی امن HTTPS استفاده کن.');return}
 try{
  mobileRecordStream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
  mobileRecordChunks=[];
  const mimeCandidates=['audio/webm;codecs=opus','audio/ogg;codecs=opus','audio/webm'];
  const mimeType=mimeCandidates.find(type=>MediaRecorder.isTypeSupported?.(type));
  mobileRecorder=mimeType?new MediaRecorder(mobileRecordStream,{mimeType}):new MediaRecorder(mobileRecordStream);
  mobileRecorder.ondataavailable=event=>{if(event.data?.size)mobileRecordChunks.push(event.data)};
  mobileRecorder.onerror=event=>setRecordStatus('خطای ضبط: '+(event.error?.message||'ضبط متوقف شد'));
  mobileRecorder.onstop=async()=>{
   try{
    mobileRecordedBlob=new Blob(mobileRecordChunks,{type:mobileRecorder.mimeType||'audio/webm'});
    if(!mobileRecordedBlob.size)throw new Error('صدایی دریافت نشد؛ ورودی میکروفون را بررسی کن.');
    mobileRecordedBuffer=await audioContext().decodeAudioData(await mobileRecordedBlob.arrayBuffer());
    if(mobileRecordUrl)URL.revokeObjectURL(mobileRecordUrl);
    mobileRecordUrl=URL.createObjectURL(mobileRecordedBlob);
    const player=$('mobileRecordPreview');if(player){player.src=mobileRecordUrl;player.hidden=false}
    refreshRecordButtons(false,true);
    setRecordStatus('ضبط آماده است · '+fmtTime(mobileRecordedBuffer.duration)+' · '+mobileRecordedBuffer.sampleRate+' Hz · می‌توانی پخش، ذخیره یا وارد تحلیل کنی.');
   }catch(error){mobileRecordedBlob=null;mobileRecordedBuffer=null;refreshRecordButtons(false,false);setRecordStatus('خواندن ضبط ناموفق بود: '+error.message)}
   finally{mobileRecordStream?.getTracks().forEach(track=>track.stop());mobileRecordStream=null;mobileRecorder=null}
  };
  mobileRecorder.start(250);refreshRecordButtons(true,false);setRecordStatus('در حال ضبط ورودی میکروفون… برای پایان، «توقف ضبط» را بزن.');
 }catch(error){mobileRecordStream?.getTracks().forEach(track=>track.stop());mobileRecordStream=null;setRecordStatus('دسترسی به میکروفون برقرار نشد: '+(error.message||error.name)+' · مجوز میکروفون سایت را بررسی کن.')}
});
$('mobileRecordStopBtn')?.addEventListener('click',()=>{if(mobileRecorder?.state==='recording'){mobileRecorder.stop();setRecordStatus('در حال بستن و آماده‌سازی فایل ضبط‌شده…')}});
$('mobileRecordPlayBtn')?.addEventListener('click',async()=>{if(!mobileRecordedBuffer)return;try{await audioContext().resume();preview(mobileRecordedBuffer)}catch(error){setRecordStatus('پخش ضبط ناموفق بود: '+error.message)}});
$('mobileRecordUseBtn')?.addEventListener('click',()=>{
 if(!mobileRecordedBlob||!mobileRecordedBuffer)return;
 const ext=(mobileRecordedBlob.type||'').includes('ogg')?'ogg':'webm';
 const file=new File([mobileRecordedBlob],'bokan-recording.'+ext,{type:mobileRecordedBlob.type||'audio/webm',lastModified:Date.now()});
 state.file=file;state.buffer=mobileRecordedBuffer;state.processed=null;
 set('mobileFileName',file.name+' · '+fmtTime(state.buffer.duration)+' · ضبط‌شده از ورودی میکروفون');
 set('mobileStatus','صدای ضبط‌شده به‌عنوان فایل فعال انتخاب شد؛ آماده تحلیل و پردازش است.');
 for(const id of ['mobileAnalyzeBtn','mobileProcessBtn','mobilePlayBtn','vocalAnalyzeBtn']){const el=$(id);if(el)el.disabled=false}
 setRecordStatus('صدای ضبط‌شده وارد موتور تحلیل شد. اکنون تحلیل موسیقی یا تحلیل تخصصی وکال را اجرا کن.');
});
$('mobileRecordDownloadBtn')?.addEventListener('click',()=>{if(!mobileRecordedBlob)return;const ext=(mobileRecordedBlob.type||'').includes('ogg')?'ogg':'webm';download(mobileRecordedBlob,'bokan-voice-recording.'+ext);setRecordStatus('دانلود فایل ضبط‌شده آغاز شد.')});
$('mobileRecordClearBtn')?.addEventListener('click',()=>{
 mobileRecordedBlob=null;mobileRecordedBuffer=null;mobileRecordChunks=[];
 if(mobileRecordUrl)URL.revokeObjectURL(mobileRecordUrl);mobileRecordUrl=null;
 const player=$('mobileRecordPreview');if(player){player.pause();player.removeAttribute('src');player.load();player.hidden=true}
 refreshRecordButtons(false,false);setRecordStatus('ضبط پاک شد؛ آماده ضبط تازه.');
});

const agentPersona=window.BokanPersona?.voicePersona||'تو دستیار حرفه‌ای BOKAN STUDIO هستی؛ دقیق، محترمانه و صادق درباره قابلیت‌ها.';
 let agentVoice=null,agentSpeechUnlocked=false,queuedAgentSpeech='';
 let agentTtsWorker=null,agentTtsReady=false,agentTtsLoading=false,agentTtsRequestId=0,agentTtsPendingText='',agentTtsSource=null,agentTtsAudioContext=null,agentTtsLoadTimer=null;
 function unlockAgentSpeech(){
  agentSpeechUnlocked=true;
  if(window.AudioContext||window.webkitAudioContext){
   try{agentTtsAudioContext=agentTtsAudioContext||new (window.AudioContext||window.webkitAudioContext)();agentTtsAudioContext.resume().catch(()=>{})}catch{}
  }
  if('speechSynthesis' in window){try{window.speechSynthesis.resume()}catch{}}
  if(queuedAgentSpeech){const pending=queuedAgentSpeech;queuedAgentSpeech='';sayAgentText(pending)}
 }
 function selectedAgentLanguage(){return $('agentSpeechLang')?.value||'fa-IR'}
 function languageLabel(code){return ({'fa-IR':'فارسی','ckb-IQ':'کوردی سورانی','kmr-TR':'کوردی کرمانجی','ar-SA':'عربی','en-US':'انگلیسی'})[code]||code}
 function chooseAgentVoice(lang=selectedAgentLanguage()){
  if(!('speechSynthesis' in window))return null;
  const voices=window.speechSynthesis.getVoices()||[];
  const prefix=String(lang).split('-')[0].toLowerCase();
  const matches=voices.filter(v=>String(v.lang||'').split('-')[0].toLowerCase()===prefix);
  return matches.find(v=>/female|woman|zira|sara|samantha|natural|premium|ava/i.test(v.name))||matches[0]||null;
 }
 function stopAgentTtsPlayback(){
  if(agentTtsSource){try{agentTtsSource.stop()}catch{}agentTtsSource=null}
  if('speechSynthesis' in window){try{window.speechSynthesis.cancel()}catch{}}
 }
 async function playAgentTtsAudio(samples,sampleRate=24000){
  const status=$('agentVoiceStatus');
  try{
   const C=window.AudioContext||window.webkitAudioContext;if(!C)throw Error('Web Audio در این مرورگر در دسترس نیست.');
   if(agentTtsAudioContext?.state==='closed')agentTtsAudioContext=null;
   agentTtsAudioContext=agentTtsAudioContext||new C();
   if(agentTtsAudioContext.state!=='running')await agentTtsAudioContext.resume();
   if(agentTtsAudioContext.state!=='running')throw Error('مرورگر اجازه شروع خروجی صوتی را نداده است؛ دوباره دکمه آزمایش صدا را لمس کن.');
   const data=samples instanceof Float32Array?samples:new Float32Array(samples);
   if(!data.length)throw Error('مدل صدای خالی تولید کرد.');
   const volume=clamp(Number($('agentVoiceVolume')?.value??1),0,1);
   if(volume<=0)throw Error('بلندی صدای دستیار روی صفر است.');
   const buffer=agentTtsAudioContext.createBuffer(1,data.length,sampleRate);buffer.copyToChannel(data,0);
   const source=agentTtsAudioContext.createBufferSource(),gain=agentTtsAudioContext.createGain();
   source.buffer=buffer;gain.gain.value=volume;
   source.connect(gain);gain.connect(agentTtsAudioContext.destination);
   stopAgentTtsPlayback();agentTtsSource=source;
   source.onended=()=>{if(agentTtsSource===source){agentTtsSource=null;if(status)status.textContent='پاسخ با موتور فارسی tiny-ava پخش شد.'}};
   source.start();
   if(status)status.textContent='صدای فارسی در حال پخش است · tiny-ava / '+(agentTtsCurrentVoice==='mana'?'مانا':'پریسا');
  }catch(error){if(status)status.textContent='خطای پخش موتور فارسی: '+(error?.message||String(error))}
 }
 let agentTtsCurrentVoice='mana';
 function sendTinyAvaText(text){
  if(!agentTtsWorker||!agentTtsReady)return;
  stopAgentTtsPlayback();
  const id=++agentTtsRequestId;
  const rate=clamp(Number($('agentVoiceRate')?.value||.92),.7,1.3);
  const pitch=clamp(Number($('agentVoicePitch')?.value||1.08),.85,1.25);
  agentTtsWorker.postMessage({type:'speak',id,text,voice:agentTtsCurrentVoice,speed:rate,pitchShift:(pitch-1.05)*10*.058,pitchRange:1.05});
  const status=$('agentVoiceStatus');if(status)status.textContent='در حال ساخت گفتار فارسی با موتور مستقل tiny-ava…';
 }
 function resetTinyAvaWorker(message){
  if(agentTtsLoadTimer){clearTimeout(agentTtsLoadTimer);agentTtsLoadTimer=null}
  const old=agentTtsWorker;agentTtsWorker=null;agentTtsReady=false;agentTtsLoading=false;
  if(old){old.onmessage=null;old.onerror=null;old.onmessageerror=null;try{old.terminate()}catch{}}
  const status=$('agentVoiceStatus');if(status&&message)status.textContent=message;
 }
 function ensureTinyAvaWorker(){
  if(agentTtsReady||agentTtsLoading)return;
  if(!('Worker' in window)){const status=$('agentVoiceStatus');if(status)status.textContent='این مرورگر از Web Worker پشتیبانی نمی‌کند؛ موتور جدید قابل اجرا نیست.';return}
  agentTtsLoading=true;
  try{
   const worker=new Worker('./ai-engine/tts-worker.js');agentTtsWorker=worker;
   worker.onmessage=event=>{
    if(agentTtsWorker!==worker)return;
    const msg=event.data||{},status=$('agentVoiceStatus');
    if(msg.type==='status'){
     if(status)status.textContent=msg.text||'در حال آماده‌سازی موتور فارسی…';
     return;
    }
    if(msg.type==='ready'){
     if(agentTtsLoadTimer){clearTimeout(agentTtsLoadTimer);agentTtsLoadTimer=null}
     agentTtsReady=true;agentTtsLoading=false;
     if(status)status.textContent='موتور فارسی tiny-ava آماده است؛ مدل روی همین دستگاه بارگیری شد.';
     if(agentTtsPendingText){const pending=agentTtsPendingText;agentTtsPendingText='';sendTinyAvaText(pending)}
     return;
    }
    if(msg.type==='done'&&msg.id===agentTtsRequestId){playAgentTtsAudio(msg.audio,msg.sampleRate||24000);return}
    if(msg.type==='error'){
     const detail=msg.message||'خطای نامشخص';
     if(!agentTtsReady){resetTinyAvaWorker('بارگیری موتور فارسی ناموفق بود: '+detail+' · دوباره «آزمایش صدای دستیار» را بزن.')}
     else if(msg.id===agentTtsRequestId&&status)status.textContent='ساخت گفتار فارسی ناموفق بود: '+detail;
     return;
    }
   };
   worker.onerror=event=>{
    if(agentTtsWorker!==worker)return;
    resetTinyAvaWorker('خطای اجرای موتور فارسی: '+(event.message||'Worker متوقف شد')+' · برای تلاش دوباره، آزمایش صدا را بزن.');
   };
   worker.onmessageerror=()=>{
    if(agentTtsWorker!==worker)return;
    resetTinyAvaWorker('پاسخ موتور فارسی قابل خواندن نبود؛ Worker بازنشانی شد. دوباره آزمایش صدا را بزن.');
   };
   agentTtsLoadTimer=setTimeout(()=>{
    if(agentTtsWorker===worker&&!agentTtsReady)resetTinyAvaWorker('بارگیری موتور بیش از ۱۸۰ ثانیه طول کشید؛ اتصال میزبان مدل را بررسی کن و دوباره آزمایش صدا را بزن.');
   },180000);
   worker.postMessage({type:'load'});
   const status=$('agentVoiceStatus');if(status)status.textContent='در حال بارگیری موتور فارسی؛ فایل‌های مدل حدود ۴۶ مگابایت هستند. وضعیت بارگیری در همین‌جا نمایش داده می‌شود.';
  }catch(error){
   resetTinyAvaWorker('ساخت موتور گفتار ناموفق بود: '+(error?.message||String(error)));
  }
 }
 function sayAgentText(message){
   const status=$('agentVoiceStatus');
   if(!$('agentVoiceEnabled')?.checked){if(status)status.textContent='پاسخ صوتی خاموش است؛ متن پاسخ نمایش داده می‌شود.';return}
   const text=String(message||'').trim().slice(0,700);if(!text)return;
   if(!agentSpeechUnlocked){queuedAgentSpeech=text;if(status)status.textContent='برای فعال‌کردن پخش، یک‌بار ارسال یا آزمایش صدای دستیار را لمس کن.';return}
   if(!('speechSynthesis' in window)||!window.SpeechSynthesisUtterance){if(status)status.textContent='موتور گفتار مرورگر در دسترس نیست؛ پاسخ متنی همچنان نمایش داده می‌شود.';return}
   const lang=selectedAgentLanguage();
   const utter=new SpeechSynthesisUtterance(text);utter.lang=lang;
   agentVoice=chooseAgentVoice(lang);if(agentVoice)utter.voice=agentVoice;
   utter.rate=clamp(Number($('agentVoiceRate')?.value||.92),.7,1.3);
   utter.pitch=clamp(Number($('agentVoicePitch')?.value||1.08),.7,1.3);
   utter.volume=clamp(Number($('agentVoiceVolume')?.value??1),0,1);
   utter.onstart=()=>{if(status)status.textContent='پاسخ صوتی در حال پخش است · '+languageLabel(lang)};
   utter.onend=()=>{if(status)status.textContent='پاسخ صوتی پخش شد.'};
   utter.onerror=event=>{if(status)status.textContent='پخش گفتار ناموفق بود: '+(event.error||'خطای موتور گفتار')};
   try{stopAgentTtsPlayback();window.speechSynthesis.resume();window.speechSynthesis.speak(utter)}catch(error){if(status)status.textContent='موتور گفتار اجرا نشد: '+error.message}
  }function refreshAgentVoiceStatus(){
   const el=$('agentVoiceStatus');if(!el)return;
   const lang=selectedAgentLanguage();
   if(!('speechSynthesis' in window)||!window.SpeechSynthesisUtterance){el.textContent='موتور گفتار مرورگر در دسترس نیست؛ پاسخ متنی فعال می‌ماند.';return}
   const voice=chooseAgentVoice(lang);
   el.textContent=voice?'موتور گفتار مرورگر آماده است: '+voice.name+' · '+voice.lang:'موتور گفتار مرورگر در دسترس است؛ صدای اختصاصی '+languageLabel(lang)+' در فهرست دستگاه پیدا نشد.';
  }
  if('speechSynthesis' in window){window.speechSynthesis.onvoiceschanged=refreshAgentVoiceStatus;window.setTimeout(refreshAgentVoiceStatus,400)}

 $('agentSpeechLang')?.addEventListener('change',()=>{refreshAgentVoiceStatus();if('speechSynthesis' in window)window.speechSynthesis.cancel()});
 $('agentVoiceEnabled')?.addEventListener('change',()=>{if($('agentVoiceEnabled').checked)unlockAgentSpeech();if(!$('agentVoiceEnabled').checked){stopAgentTtsPlayback();if(agentTtsWorker)agentTtsWorker.postMessage({type:'cancel',id:agentTtsRequestId});if($('agentVoiceStatus'))$('agentVoiceStatus').textContent='پاسخ صوتی خاموش شد.'}else{refreshAgentVoiceStatus();sayAgentText('سلام. صدای دستیار BOKAN فعال است.')}});
 $('agentVoiceTestBtn')?.addEventListener('click',()=>{unlockAgentSpeech();sayAgentText('سلام. این یک آزمایش صدای دستیار بوکان است. اگر این جمله را می‌شنوی، خروجی صوتی فعال است.')});
 for(const [id,out] of [['agentVoiceRate','agentVoiceRateOut'],['agentVoicePitch','agentVoicePitchOut']])$(id)?.addEventListener('input',e=>{set(out,Number(e.target.value).toFixed(2))});
 $('agentVoiceVolume')?.addEventListener('input',e=>set('agentVoiceVolumeOut',Math.round(Number(e.target.value)*100)+'%'));
 let agentBusy=false,agentLastAssistantTexts=[],agentQueue=[],agentHistoryEpoch=0;
 const REPEATABLE=new Set(['open_composer','open_library','open_projects','status','help','play','play_audio','analyze','analyze_audio','effects','phonetics']);
 const REPEAT_COMMAND=/^(?:لطفا )?(?:(?:دوباره|باز هم)(?: همان(?: کار| فرمان)?(?: را)?)? (?:انجامش بده|انجام بده|اجرایش کن|اجرا کن)|همان (?:کار|فرمان) را (?:دوباره )?(?:انجام بده|اجرا کن))[.!]?$/u;
 function normalizeAgentText(value){
  return String(value||'').normalize('NFKC').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/\s+/g,' ').trim().toLowerCase();
 }
 function isEchoOfAssistant(raw){
  const n=normalizeAgentText(raw);if(!n||n.length<8)return false;
  return agentLastAssistantTexts.some(prev=>{
   if(!prev)return false;
   if(n===prev)return true;
   if(n.includes(prev)&&prev.length>=12)return true;
   if(prev.includes(n)&&n.length>=12)return true;
   return false;
  });
 }
 function agentSay(message,kind='agent-system'){
  const log=$('mobileAgentLog');if(!log)return;
  const text=String(message??'');
  const item=document.createElement('div');item.className='agent-message '+kind;item.textContent=text;log.appendChild(item);log.scrollTop=log.scrollHeight;
  if(kind!=='agent-user'&&kind!=='agent-warning'){
   const norm=normalizeAgentText(text);
   if(norm){agentLastAssistantTexts.push(norm);if(agentLastAssistantTexts.length>8)agentLastAssistantTexts.shift()}
   // Prevent speech-recognition feedback while assistant is speaking
   if(agentListening){try{agentStopRequested=true;agentRecognition?.stop?.()}catch{}}
   sayAgentText(text);
  }
 }
function persianNumber(text){const map={'۰':'0','۱':'1','۲':'2','۳':'3','۴':'4','۵':'5','۶':'6','۷':'7','۸':'8','۹':'9','٫':'.','،':'.'};return Number(String(text).replace(/[۰-۹٫،]/g,c=>map[c]||c))}
async function agentRun(raw,options={}){
 const original=String(raw??'');
 let q=original.trim().toLowerCase();
 if(!q)return;
 if(agentBusy&&!options.force){
  if(options.hideUser)return;
  if(agentQueue.length>=5){agentSay('صف دستیار پر است؛ پس از پایان پردازش فعلی دوباره پیام را بفرست.','agent-warning');const box=$('mobileAgentInput');if(box&&!box.value)box.value=original;return}
  agentQueue.push({raw:original,options:{...options,force:false}});
  agentSay('پیامت دریافت شد و پس از پایان پاسخ فعلی پردازش می‌شود.','agent-warning');
  return;
 }
 agentBusy=true;
 const turn={said:[],command:null,skip:false,failed:false,epoch:agentHistoryEpoch};
 const stale=()=>turn.epoch!==agentHistoryEpoch;
 const say=(message,kind)=>{if(stale())return;if(kind==='agent-warning')turn.failed=true;if(kind!=='agent-user')turn.said.push(String(message));agentSay(message,kind)};
 const hasFile=!!state.buffer;
 try{
 if(!options.hideUser)say(original,'agent-user');
 // "Do that again" repeats the last recorded command, with or without the model.
 if(REPEAT_COMMAND.test(q.replace(/\u200c/g,' '))){
  const last=window.BokanLocalBrain?.lastCommand?.();
  if(!last){say('فرمان قبلی برای تکرار ثبت نشده است.','agent-warning');return}
  if(last.ok!==true){say('آخرین فرمان موفق نبود و تکرار نمی‌شود: «'+last.text+'»','agent-warning');return}
  if(!REPEATABLE.has(last.name)){say('این فرمان خودکار تکرار نمی‌شود؛ اگر لازم است صریح بنویس: «'+last.text+'»','agent-warning');return}
  raw=last.text;q=raw.toLowerCase();
 }
 // Navigation and direct studio commands are resolved by the deterministic router.
 const frontDoor=window.BokanAssistantArchitecture?.route(raw);
  const directCommandText={analyze_audio:'فایل صوتی را تحلیل کن',play_audio:'فایل را پخش کن',render_audio:'پردازش را اجرا کن',export_wav:'خروجی WAV بگیر',open_composer:'برو به آهنگ‌ساز',open_library:'برو به کتابخانه',open_projects:'برو به پروژه‌ها',set_reverb:'ریورب را روی '+frontDoor?.value+' درصد تنظیم کن',reset_fx:'افکت‌ها را بازنشانی کن',choose_file:'فایل را انتخاب کن',status:'وضعیت فایل فعلی را بگو',help:'راهنما',effects:'افکت‌شناسی فایل',phonetics:'تحلیل آواشناسی'};
  const isDirectStudioCommand=frontDoor?.type==='studio_command'&&!!directCommandText[frontDoor.action];
  if(isDirectStudioCommand)q=directCommandText[frontDoor.action].toLowerCase();
  const legacyRoute=window.BokanAgentCore?.route(raw,{hasFile,buffer:state.buffer})||{route:'ambiguous',invokeModel:true};
  const route=isDirectStudioCommand?{route:'command',invokeModel:false}:frontDoor?.type==='conversation'?{route:'chat',invokeModel:!!frontDoor.invokeModel,reply:frontDoor.invokeModel?null:legacyRoute.reply}:frontDoor?.type==='music_design'?{route:'chat',invokeModel:true}:legacyRoute;
 if(route.route==='command')turn.command={name:isDirectStudioCommand?frontDoor.action:'studio',text:isDirectStudioCommand?directCommandText[frontDoor.action]:String(raw)};
 const reasoning=window.BokanAgentCore?.understand(raw,{hasFile,buffer:state.buffer})||null;
 if(route.route==='chat'&&route.reply&&!route.invokeModel){say(route.reply);return}
 if(!options.skipBrain&&route.invokeModel&&!window.BokanLocalBrain?.isReady()){
  turn.skip=true;
  say('برای پاسخ‌گویی آزاد و پیوسته، مدل مکالمه‌ای هنوز فعال نیست. دکمه «فعال‌سازی مغز هوشمند» را بزن؛ تا قبل از بارگیری مدل، پاسخ ساختگی یا حدسی تولید نمی‌کنم.','agent-warning');
  return;
 }
 if(!options.skipBrain&&route.invokeModel&&window.BokanLocalBrain?.isReady()){
  try{
   const intent=await window.BokanLocalBrain.interpret(raw,{fileName:state.file?.name||null,duration:state.buffer?.duration||null,sampleRate:state.buffer?.sampleRate||null,channels:state.buffer?.numberOfChannels||null,language:selectedAgentLanguage(),effects:[Number($('fxReverb')?.value||0)>0?'reverb':null,Number($('fxEqGain')?.value||0)!==0?'eq':null].filter(Boolean)});
   if(stale())return;
   for(const note of intent.notices||[])agentSay(note,'agent-warning');
   if(intent.route==='command'){
    const explicit={
     analyze:/(?:تحلیل|آنالیز|بررسی).{0,24}(?:فایل|صدا|موسیقی|وکال)|(?:فایل|صدا|موسیقی|وکال).{0,24}(?:تحلیل|آنالیز|بررسی)/u,
     effects:/(?:تحلیل|بررسی|شناخت).{0,20}افکت|افکت.?شناسی/u,
     phonetics:/آواشناسی|هجابندی|حرکت.?گذاری|اعراب.?گذاری|تلفظ/u,
     open_composer:/(?:باز کن|برو|برم|وارد|ورود).{0,20}(?:آهنگ.?ساز|ملودی|کمپوزر)|(?:آهنگ.?ساز|کمپوزر).{0,20}(?:باز کن|برو|وارد)/u,
     open_projects:/(?:باز کن|برو|برم|وارد|ورود).{0,20}پروژه|پروژه.{0,20}(?:باز کن|برو|وارد)/u,
     open_library:/(?:باز کن|برو|برم|وارد|ورود).{0,20}(?:کتابخانه|دانشنامه)|(?:کتابخانه|دانشنامه).{0,20}(?:باز کن|برو|وارد)/u,
     choose_file:/(?:انتخاب|بارگذار).{0,20}فایل|فایل.{0,20}(?:انتخاب|بارگذار)/u,
     set_reverb:/ریورب|ریبرب/u,
     reset_fx:/بازنشانی|ریست.{0,12}افکت/u,
     render:/پردازش|رندر|اعمال افکت/u,
     play:/پخش|گوش بده|بشنو/u,
     export_wav:/خروجی|دانلود|ذخیره|wav/u,
     status:/وضعیت|فایل فعلی|چه فایلی/u,
     help:/راهنما|کمک|چه قابلیت|چه کار/u
    };
    if(!explicit[intent.command]?.test(raw)){say((intent.reply?intent.reply+'\n':'')+'توجه: هیچ فرمانی اجرا نشد؛ برای اجرا، فرمان را صریح بنویس.');return}
    const commands={analyze:'فایل صوتی را تحلیل کن',effects:'افکت‌شناسی فایل',phonetics:'تحلیل آواشناسی',open_composer:'برو به آهنگ‌ساز',open_projects:'برو به پروژه‌ها',open_library:'برو به کتابخانه',choose_file:'فایل را انتخاب کن',set_reverb:'ریورب را روی '+intent.value+' درصد تنظیم کن',reset_fx:'افکت‌ها را بازنشانی کن',render:'پردازش را اجرا کن',play:'فایل را پخش کن',export_wav:'خروجی WAV بگیر',status:'وضعیت فایل فعلی را بگو',help:'راهنما'};
    const normalized=commands[intent.command];
    if(normalized){turn.command={name:intent.command,text:normalized};q=normalized.toLowerCase();options={...options,skipBrain:true,hideUser:true}}
   }else if(intent.reply){say(intent.reply);return}
  }catch(error){turn.skip=true;say('مدل مکالمه‌ای نتوانست این پیام را پردازش کند: '+(error.message||String(error))+'؛ برای جلوگیری از پاسخ تکراری، پاسخ حدسی جایگزین نمی‌کنم.','agent-warning');return}
 }
 if(/افکت.?شناسی|شناخت افکت|تحلیل افکت|چه افکت/.test(q)){if(!hasFile){say('برای افکت‌شناسی ابتدا فایل صوتی انتخاب کن.','agent-warning');return}if(!$('effectsAnalyzeBtn')){say('پنل افکت‌شناسی هنوز بارگذاری نشده است.','agent-warning');return}$('effectsAnalyzeBtn').click();{const result=$('effectsAnalysisResult')?.textContent||'';turn.said.push(result);if(/^خطا/.test(result))turn.failed=true}say('تحلیل افکت‌ها آغاز شد؛ نتیجه در کارت افکت‌شناسی نمایش داده می‌شود.');return}
 if(/آواشناسی|هجابندی|حرکت.?گذاری|تحلیل هجا/.test(q)){say('متن را در کارت موتور آواشناسی وارد کن و گویش را مشخص کن؛ سپس تحلیل را اجرا کن.');$('phoneticsInput')?.focus();return}
 const pct=q.match(/(?:ریورب|ریبرب|اکو|افکت)[^۰-۹0-9]{0,20}([۰-۹0-9]{1,2})\s*(?:درصد|٪|%)/);
 if(/راهنما|چه کار|چه قابلیت|امکانات|کمک/.test(q)){say('می‌توانم فایل انتخاب‌شده را تحلیل کنم، افکت‌های موجود را طبق فرمان تنظیم و رندر کنم، صدا را پخش کنم، خروجی WAV بسازم و بین بخش‌های استودیو جابه‌جا شوم. تحلیل BPM و نت‌ها تخمینی است.');return}
 if(/برو|باز کن|بخش/.test(q)&&/آهنگ.?ساز|ملودی|کمپوزر/.test(q)){const nav=document.querySelector('[data-page="composer"]');if(!nav){say('این بخش در صفحه پیدا نشد.','agent-warning');return}nav.click();say('بخش آهنگ‌ساز باز شد.');return}
 if(/برو|باز کن|بخش/.test(q)&&/پروژه/.test(q)){const nav=document.querySelector('[data-page="projects"]');if(!nav){say('این بخش در صفحه پیدا نشد.','agent-warning');return}nav.click();say('بخش پروژه‌ها باز شد.');return}
 if(/برو|باز کن|بخش/.test(q)&&/دانشنامه|کتابخانه/.test(q)){const nav=document.querySelector('[data-page="library"]');if(!nav){say('این بخش در صفحه پیدا نشد.','agent-warning');return}nav.click();say('کتابخانه باز شد.');return}
 if(/(?:انتخاب|بارگذار).*(?:فایل)|فایل.*(?:انتخاب|بارگذار)/.test(q)){if(navigator.userActivation&&!navigator.userActivation.isActive){say('مرورگر اجازه نداد پنجرهٔ فایل خودکار باز شود؛ دکمهٔ انتخاب فایل را لمس کن.','agent-warning');return}$('mobileAudioFile')?.click();say('پنجره انتخاب فایل باز شد. فایل صوتی را از گوشی انتخاب کن.');return}
 if(/تحلیل|آنالیز/.test(q)){if(!hasFile){say('هنوز فایل صوتی انتخاب نشده است. ابتدا از دکمه انتخاب فایل استفاده کن.','agent-warning');return}await analyze();turn.said.push($('mobileAnalysis')?.textContent||'');say('تحلیل تمام شد. نتیجه در کارت «تحلیل موسیقی» نمایش داده شده است.');return}
 if(/(?:ریورب|ریبرب).*(?:صفر|خاموش)/.test(q)){ $('fxReverb').value=0;$('fxReverb').dispatchEvent(new Event('input'));state.processed=null;say('ریورب خاموش شد. برای شنیدن نتیجه، فرمان «پردازش را اجرا کن» را بده.');return}
 if(pct&&/ریورب|ریبرب/.test(q)){const n=clamp(persianNumber(pct[1]),0,50);$('fxReverb').value=n;$('fxReverb').dispatchEvent(new Event('input'));state.processed=null;say('مقدار ریورب روی '+n+' درصد تنظیم شد. هنوز روی صدا رندر نشده؛ فرمان اجرای پردازش را بده.');return}
 const gain=q.match(/(?:گین|gain)\s*(?:eq)?\s*(?:را|رو)?\s*(?:روی|به)?\s*([+\-−]?[۰-۹0-9]{1,2})\s*(?:دسیبل|db)/);
 if(gain){const n=clamp(persianNumber(gain[1].replace('−','-')),-12,12);$('fxEqGain').value=n;$('fxEqGain').dispatchEvent(new Event('input'));state.processed=null;say('Gain باند EQ روی '+n+' dB تنظیم شد. برای شنیدن نتیجه، پردازش را اجرا کن.');return}
 if(/بازنشانی|ریست افکت/.test(q)){$('mobileResetFx')?.click();state.processed=null;say('پارامترهای افکت به مقدار پیش‌فرض برگشتند.');return}
 if(/پردازش|رندر|اعمال.{0,12}افکت|افکت.{0,12}اعمال/.test(q)){if(!hasFile){say('برای پردازش، ابتدا فایل صوتی انتخاب کن.','agent-warning');return}await render();say('پردازش انجام شد. اکنون می‌توانی نسخه پردازش‌شده را پخش یا به WAV صادر کنی.');return}
 if(/پخش|گوش بده|بشنو/.test(q)){if(!hasFile){say('فایلی برای پخش وجود ندارد. ابتدا فایل صوتی انتخاب کن.','agent-warning');return}await audioContext().resume();preview(state.processed||state.buffer);say(state.processed?'نسخه پردازش‌شده در حال پخش است.':'نسخه اصلی در حال پخش است.');return}
 if(/(?:خروجی|دانلود|ذخیره).*(?:wav|صدا|فایل)|wav/.test(q)){if(!hasFile){say('ابتدا فایل صوتی انتخاب کن.','agent-warning');return}const b=state.processed||await render();download(wavBlob(b),'bokan-agent-master.wav');say('فایل WAV ساخته شد و دانلود آن آغاز شد.');return}
 if(/(?:وضعیت|فایل فعلی|چه فایلی)/.test(q)){say(hasFile?'فایل فعلی: '+state.file.name+'، مدت '+fmtTime(state.buffer.duration)+'، '+state.buffer.sampleRate+' هرتز، '+state.buffer.numberOfChannels+' کانال.':'هنوز فایلی انتخاب نشده است.');return}
 if(reasoning?.intent==='explain'){
  const fallback=/(چرا|جواب نمی|پاسخ نمی|لالا|ساکت)/u.test(q)
   ?'حق با توست؛ باید به پیامت پاسخ بدهم. پیام را دریافت کردم، اما موتور گفت‌وگوی آزاد در این لحظه فعال نیست. فرمان‌های مشخص استودیو فعال‌اند؛ برای پاسخ‌گویی آزاد باید موتور مکالمه‌ای بارگذاری شود.'
   :'سؤالت را دریافت کردم. برای پاسخ توضیحی آزاد، موتور مکالمه‌ای باید فعال باشد؛ در غیر این صورت فقط می‌توانم قابلیت‌های اجرایی مشخص استودیو را انجام بدهم.';
  say(fallback,'agent-system');
  return;
 }
 if(reasoning?.intent==='conversation'){
  const fallback=reasoning.reply||'پیامت را دریافت کردم. برای گفت‌وگوی آزاد باید موتور مکالمه‌ای را فعال کنی؛ اما می‌توانم فرمان‌های مشخص استودیو را همین حالا اجرا کنم.';
  say(fallback,'agent-system');
  return;
 }
 if(reasoning){say(window.BokanAgentCore.format(reasoning),'agent-system');return}
 say('پیامت دریافت شد، اما هنوز مسیر مناسبی برای پاسخ به آن پیدا نکردم. لطفاً درخواستت را کمی روشن‌تر بنویس.','agent-warning');
 }catch(error){turn.failed=true;turn.said.push('اجرا ناموفق بود: '+(error?.message||String(error)));throw error
 }finally{
  if(!turn.skip&&turn.said.length&&!stale()){
   const removed=window.BokanLocalBrain?.remember?.(original,turn.said.filter(Boolean).join('\n'),turn.command&&{...turn.command,ok:!turn.failed});
   if(removed)agentSay('حافظهٔ گفتگو پر بود؛ '+removed+' نوبت قدیمی حذف شد.','agent-warning');
  }
  drainQueue();
 }
}
function drainQueue(){
 if(!agentQueue.length){agentBusy=false;return}
 const next=agentQueue.shift(),epoch=agentHistoryEpoch;
 window.setTimeout(()=>{
  if(epoch!==agentHistoryEpoch){drainQueue();return}
  agentRun(next.raw,{...next.options,force:true}).catch(error=>agentSay('اجرای پیام در صف ناموفق بود: '+(error?.message||String(error)),'agent-warning'));
 },0);
}
window.BokanMobileAgent={run:agentRun,getStatus:()=>({file:state.file?.name||null,duration:state.buffer?.duration||null,processed:!!state.processed}),persona:agentPersona};
$('mobileAgentForm')?.addEventListener('submit',async e=>{
 e.preventDefault();
 e.stopPropagation();
 unlockAgentSpeech();
 const input=$('mobileAgentInput');
 const value=(input?.value||'').trim();
 if(!value)return;
 if(input)input.value='';
 try{await agentRun(value)}catch(err){agentSay('اجرای فرمان با خطا روبه‌رو شد: '+(err?.message||String(err)),'agent-warning')}
});
$('agentClearHistory')?.addEventListener('click',()=>{
 if(window.confirm&&!window.confirm('کل گفتگوی ذخیره‌شده پاک شود؟'))return;
 // Stop everything pending first, whether or not deleting the stored data works.
 agentHistoryEpoch++;agentQueue=[];agentLastAssistantTexts=[];queuedAgentSpeech='';agentTtsPendingText='';
 window.BokanLocalBrain?.stop?.();
 if(agentListening||agentRestartTimer){
  agentSpeechFinalized=true;agentListening=false;agentStopRequested=true;
  if(agentRestartTimer){clearTimeout(agentRestartTimer);agentRestartTimer=null}
  try{agentRecognition?.abort?.()}catch{}
  agentTranscript?.reset?.();updateAgentSpeechButton(false);
 }
 stopAgentTtsPlayback();
 const input=$('mobileAgentInput');if(input)input.value='';
 const note=$('agentVoiceStatus');
 try{
  if(!window.BokanLocalBrain)throw Error('ماژول حافظه بارگذاری نشده است.');
  window.BokanLocalBrain.clearHistory();
 }catch(error){agentSay('پاک‌کردن تاریخچهٔ ذخیره‌شده ناموفق بود: '+(error?.message||String(error)),'agent-warning');return}
 const log=$('mobileAgentLog');if(log)log.textContent='';
 if(note)note.textContent='گفتگوی ذخیره‌شده پاک شد.';
});
document.querySelectorAll('[data-agent-command]').forEach(button=>button.addEventListener('click',async()=>{unlockAgentSpeech();try{await agentRun(button.dataset.agentCommand)}catch(err){agentSay('خطا: '+err.message,'agent-warning')}}));


let agentRecognition=null,agentListening=false,agentStopRequested=false,agentFatalSpeechError='',agentRestartTimer=null,agentStopFinalizeTimer=null,agentRestartAttempts=0,agentSpeechFinalized=false;
const agentTranscript=window.BokanSpeechInputCore?.createTranscriptBuffer?.();
function speechErrorMessage(code){
 const messages={
  'not-allowed':'مجوز میکروفون یا تشخیص گفتار رد شده است؛ مجوز Microphone این سایت را در تنظیمات مرورگر فعال کن.',
  'service-not-allowed':'سرویس تشخیص گفتار مرورگر اجازه اجرا نداد.',
  'audio-capture':'میکروفون در دسترس نیست یا برنامه دیگری آن را در اختیار گرفته است.',
  'no-speech':'هنوز گفتاری تشخیص داده نشده؛ شنود باز می‌ماند. واضح صحبت کن.',
  'network':'ارتباط سرویس تشخیص گفتار قطع است. این قابلیت ممکن است به اینترنت و سرویس مرورگر وابسته باشد.',
  'language-not-supported':'زبان انتخاب‌شده توسط سرویس تشخیص گفتار این مرورگر پشتیبانی نمی‌شود.',
  'aborted':'شنیدن صدا متوقف شد.'
 };
 return messages[code]||('خطای تشخیص گفتار: '+(code||'نامشخص'));
}
async function testAgentMicrophone(){
 const button=$('agentMicTestBtn'),meter=$('agentMicMeter'),status=$('agentVoiceStatus');
 if(!navigator.mediaDevices?.getUserMedia){if(meter)meter.textContent='دسترسی آزمایش میکروفون در این مرورگر موجود نیست؛ از HTTPS و مرورگر به‌روز استفاده کن.';return}
 if(button)button.disabled=true;
 let stream=null,ctx=null,raf=0;
 try{
  if(meter)meter.textContent='در حال اتصال به میکروفون… پنج ثانیه صحبت کن.';
  stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true,channelCount:1},video:false});
  const AudioContextClass=window.AudioContext||window.webkitAudioContext;
  if(!AudioContextClass)throw new Error('تحلیل سطح ورودی صدا در این مرورگر پشتیبانی نمی‌شود.');
  ctx=new AudioContextClass();await ctx.resume();
  const source=ctx.createMediaStreamSource(stream),analyser=ctx.createAnalyser();
  analyser.fftSize=1024;source.connect(analyser);
  const samples=new Uint8Array(analyser.fftSize),started=performance.now();
  let peak=0;
  const tick=()=>{
   analyser.getByteTimeDomainData(samples);
   let sum=0;for(let i=0;i<samples.length;i++){const v=(samples[i]-128)/128;sum+=v*v}
   const rms=Math.sqrt(sum/samples.length),level=Math.min(100,Math.round(rms*260));
   peak=Math.max(peak,level);
   if(meter)meter.textContent='سطح صدای ورودی: '+level+'٪ · بیشینه: '+peak+'٪ · '+(level<4?'ورودی خیلی ضعیف؛ نزدیک‌تر صحبت کن و بررسی کن میکروفون پوشیده نباشد.':level<13?'ورودی دریافت می‌شود؛ کمی واضح‌تر و نزدیک‌تر صحبت کن.':level<65?'سطح ورودی مناسب است؛ میکروفون صدایت را دریافت می‌کند.':'ورودی بسیار بلند است؛ کمی فاصله بگیر.');
   if(performance.now()-started<5000)raf=requestAnimationFrame(tick);
   else if(meter)meter.textContent+=' آزمایش تمام شد.';
  };
  tick();
  await new Promise(resolve=>window.setTimeout(resolve,5100));
  if(status)status.textContent='آزمایش سطح میکروفون انجام شد. تشخیص گفتار همچنان به پشتیبانی سرویس مرورگر وابسته است.';
 }catch(error){
  if(meter)meter.textContent='آزمایش میکروفون ناموفق بود: '+(error.name==='NotAllowedError'?'مجوز میکروفون داده نشده است.':error.message||error.name);
 }finally{
  if(raf)cancelAnimationFrame(raf);
  stream?.getTracks().forEach(track=>track.stop());
  if(ctx)try{await ctx.close()}catch{}
  if(button)button.disabled=false;
 }
}
$('agentMicTestBtn')?.addEventListener('click',testAgentMicrophone);

function updateAgentSpeechButton(listening){
 const button=$('agentMicBtn');if(!button)return;
 button.textContent=listening?'■ توقف':'🎙 صحبت';
 button.classList.toggle('recording',listening);
 button.setAttribute('aria-pressed',String(listening));
 button.setAttribute('aria-label',listening?'توقف دریافت گفتار':'شروع فرمان صوتی');
 button.disabled=false;
}
async function submitAgentTranscript(){
 if(agentSpeechFinalized)return;
 agentSpeechFinalized=true;
 const transcript=String(agentTranscript?.finish?.()||'').trim();
 agentListening=false;agentStopRequested=false;agentFatalSpeechError='';agentRestartAttempts=0;
 if(agentRestartTimer){clearTimeout(agentRestartTimer);agentRestartTimer=null}
 if(agentStopFinalizeTimer){clearTimeout(agentStopFinalizeTimer);agentStopFinalizeTimer=null}
 updateAgentSpeechButton(false);
 const input=$('mobileAgentInput'),status=$('agentVoiceStatus');
 if(!transcript||transcript.length<2){if(status)status.textContent='گفتار قابل تبدیل به متن نبود؛ دوباره تلاش کن.';return}
 if(window.BokanAssistantArchitecture?.route(transcript).type!=='studio_command'&&isEchoOfAssistant(transcript)){if(status)status.textContent='پژواک صدای دستیار تشخیص داده شد و ارسال نشد.';if(input){input.value='';input.dispatchEvent(new Event('input',{bubbles:true}))}return}
 if(input){input.value=transcript;input.dispatchEvent(new Event('input',{bubbles:true}))}
 if(status)status.textContent='متن نهایی آماده شد؛ یک‌بار به دستیار ارسال می‌شود…';
 try{await agentRun(transcript)}catch(error){agentSay('اجرای فرمان صوتی ناموفق بود: '+(error?.message||String(error)),'agent-warning')}
}
function setupAgentSpeechInput(){
 const SpeechRecognition=window.SpeechRecognition||window.webkitSpeechRecognition;
 const SPEECH_RECOGNITION_LANGUAGE='fa-IR';
 const button=$('agentMicBtn'),input=$('mobileAgentInput'),status=$('agentVoiceStatus');
 if(!button)return;
 const secure=window.isSecureContext===true||location.hostname==='localhost';
 if(!secure){button.disabled=true;button.title='ورودی صوتی فقط در اتصال امن HTTPS فعال می‌شود';if(status)status.textContent='ورودی صوتی به اتصال امن HTTPS نیاز دارد؛ سایت را با نشانی https باز کن.';return}
 if(!SpeechRecognition){button.disabled=true;button.title='این مرورگر Web Speech Recognition ندارد';if(status)status.textContent='تشخیص گفتار در این مرورگر ارائه نشده است. ضبط صدا جداگانه در بخش «ضبط صدای کاربر» موجود است؛ تبدیل خودکار گفتار به متن در این مرورگر قابل اجرا نیست.';return}
 if(!agentTranscript){button.disabled=true;if(status)status.textContent='ماژول دریافت گفتار بارگذاری نشده است؛ صفحه را تازه‌سازی کن.';return}
 agentRecognition=new SpeechRecognition();
 agentRecognition.lang=SPEECH_RECOGNITION_LANGUAGE;
 agentRecognition.continuous=true;
 agentRecognition.interimResults=true;
 agentRecognition.maxAlternatives=1;
 agentRecognition.onstart=()=>{
  if(agentSpeechFinalized)return;
  agentListening=true;updateAgentSpeechButton(true);
  if(status)status.textContent='در حال شنیدن فارسی (fa-IR)… برای پایان، «توقف» را بزن.';
 };
 agentRecognition.onresult=event=>{
  const view=agentTranscript.update(event);
  if(view.displayText&&input){input.value=view.displayText;input.dispatchEvent(new Event('input',{bubbles:true}))}
  if(view.finalText)agentRestartAttempts=0;
  if(status)status.textContent=view.displayText?'در حال دریافت گفتار؛ متن موقت خاکستری نیست و تا توقف نهایی می‌شود.':'در حال شنیدن فارسی…';
 };
 agentRecognition.onerror=event=>{
  const code=event.error||'unknown';
  if(status)status.textContent=speechErrorMessage(code);
  if(!['no-speech','aborted'].includes(code))agentFatalSpeechError=code;
 };
 agentRecognition.onend=()=>{
  agentTranscript.commitSession();
  if(agentListening&&!agentStopRequested&&!agentFatalSpeechError){
   agentRestartAttempts++;
   if(agentRestartAttempts<=12){
    if(status)status.textContent='سرویس تشخیص مکث کرد؛ شنود در حال ادامه است…';
    agentRestartTimer=window.setTimeout(()=>{
     agentRestartTimer=null;
     if(!agentListening||agentStopRequested)return;
     try{agentRecognition.start()}catch(error){
      agentFatalSpeechError=error?.name||'restart-failed';
      if(status)status.textContent='ادامه شنود ممکن نشد: '+(error.message||error.name);
      submitAgentTranscript();
     }
    },350);
    return;
   }
   agentFatalSpeechError='restart-limit';
   if(status)status.textContent='سرویس تشخیص گفتار بارها قطع شد؛ متن دریافت‌شده تا اینجا ارسال می‌شود.';
  }
  if(agentFatalSpeechError&&status)status.textContent=speechErrorMessage(agentFatalSpeechError);
  submitAgentTranscript();
 };
 button.addEventListener('click',()=>{
  unlockAgentSpeech();
  if(agentListening){
   agentStopRequested=true;
   if(status)status.textContent='در حال پایان دادن به شنود و نهایی‌سازی متن…';
   if(agentRestartTimer){clearTimeout(agentRestartTimer);agentRestartTimer=null;submitAgentTranscript();return}
   try{
    agentRecognition.stop();
    if(agentStopFinalizeTimer)clearTimeout(agentStopFinalizeTimer);
    agentStopFinalizeTimer=window.setTimeout(()=>{agentStopFinalizeTimer=null;if(!agentSpeechFinalized)submitAgentTranscript()},1200);
   }catch(error){if(status)status.textContent='توقف دریافت گفتار ناموفق بود: '+error.message;submitAgentTranscript()}
   return;
  }
  try{
   if(agentStopFinalizeTimer){clearTimeout(agentStopFinalizeTimer);agentStopFinalizeTimer=null}
   agentTranscript.reset();agentSpeechFinalized=false;agentStopRequested=false;agentFatalSpeechError='';agentRestartAttempts=0;
   if(input){input.value='';input.dispatchEvent(new Event('input',{bubbles:true}))}
   agentRecognition.lang=SPEECH_RECOGNITION_LANGUAGE;
   agentRecognition.start();
   if(status)status.textContent='درخواست دسترسی به میکروفون فارسی (fa-IR)…';
  }catch(error){const code=error?.name==='NotAllowedError'?'not-allowed':error?.name==='InvalidStateError'?'aborted':error?.name;if(status)status.textContent=speechErrorMessage(code)}
 });
}
setupAgentSpeechInput();

const agentQuickOpen=$('agentQuickOpen');
agentQuickOpen?.addEventListener('click',()=>{
 document.querySelector('[data-page="ai"]')?.click();
 window.setTimeout(()=>{
  document.querySelector('.mobile-agent-panel')?.scrollIntoView({behavior:'smooth',block:'center'});
  $('mobileAgentInput')?.focus({preventScroll:true});
 },220);
});


$('phoneticsAnalyzeBtn')?.addEventListener('click',()=>{try{const input=$('phoneticsInput')?.value||'';if(!input.trim()){set('phoneticsResult','ابتدا متن فارسی یا کوردی را وارد کن.');return}if(!window.BokanPhonetics)throw Error('موتور آواشناسی بارگذاری نشده است.');const result=window.BokanPhonetics.analyze(input,{dialect:$('phoneticsDialect')?.value||'auto'});set('phoneticsResult',window.BokanPhonetics.format(result))}catch(error){set('phoneticsResult','خطا: '+error.message)}});
$('effectsAnalyzeBtn')?.addEventListener('click',()=>{try{if(!state.buffer)throw Error('ابتدا فایل صوتی را انتخاب کن.');if(!window.BokanEffectAnalysis)throw Error('موتور افکت‌شناسی بارگذاری نشده است.');set('effectsAnalysisResult','در حال تحلیل طیف، دینامیک و نشانه‌های زمانی...');const result=window.BokanEffectAnalysis.analyze(state.buffer);set('effectsAnalysisResult',window.BokanEffectAnalysis.format(result))}catch(error){set('effectsAnalysisResult','خطا: '+error.message)}});
window.BokanAudioState={getBuffer:()=>state.buffer,getFile:()=>state.file};
set('aiOverallStatus','پردازش محلی مرورگر');
set('aiConnectionHint','بدون اتصال به رایانه، حساب ابری یا کلید API؛ فایل صوتی روی همین گوشی پردازش می‌شود.');
set('aiEngineNotes','هسته پردازش موبایل فعال است. این نسخه تحلیل و افکت‌های پایه را در مرورگر اجرا می‌کند؛ جداسازی Stem و تولید مولد موسیقی هنوز فعال نیستند.');
})();