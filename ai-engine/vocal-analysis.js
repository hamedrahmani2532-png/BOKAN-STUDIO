(()=>{'use strict';
const $=id=>document.getElementById(id);
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const noteName=midi=>{const names=['دو','دو دیز','ر','ر دیز','می','فا','فا دیز','سل','سل دیز','لا','لا دیز','سی'];return names[((midi%12)+12)%12]+' '+(Math.floor(midi/12)-1)};
const median=a=>{if(!a.length)return 0;const b=[...a].sort((x,y)=>x-y);return b[Math.floor(b.length/2)]};
function estimatePitch(frame,sr,minHz=65,maxHz=1000){
 let mean=0;for(let i=0;i<frame.length;i++)mean+=frame[i];mean/=frame.length;
 const x=new Float32Array(frame.length);let energy=0;
 for(let i=0;i<frame.length;i++){x[i]=frame[i]-mean;energy+=x[i]*x[i]}
 const rms=Math.sqrt(energy/frame.length);if(rms<0.008)return {hz:0,confidence:0,rms};
 const minLag=Math.max(2,Math.floor(sr/maxHz)),maxLag=Math.min(frame.length-3,Math.ceil(sr/minHz));
 let bestLag=0,best=-1;
 for(let lag=minLag;lag<=maxLag;lag++){
  let cross=0,a=0,b=0;
  for(let i=0;i<frame.length-lag;i++){const u=x[i],v=x[i+lag];cross+=u*v;a+=u*u;b+=v*v}
  const score=cross/Math.sqrt(Math.max(1e-12,a*b));
  if(score>best){best=score;bestLag=lag}
 }
 if(!bestLag||best<0.58)return {hz:0,confidence:Math.max(0,best),rms};
 let shift=0;
 if(bestLag>minLag&&bestLag<maxLag){
  const corr=lag=>{let c=0,a=0,b=0;for(let i=0;i<frame.length-lag;i++){const u=x[i],v=x[i+lag];c+=u*v;a+=u*u;b+=v*v}return c/Math.sqrt(Math.max(1e-12,a*b))};
  const l=corr(bestLag-1),c=corr(bestLag),r=corr(bestLag+1),den=l-2*c+r;
  if(Math.abs(den)>1e-9)shift=clamp(.5*(l-r)/den,-.5,.5);
 }
 return {hz:sr/(bestLag+shift),confidence:best,rms};
}
function analyze(buffer){
 const sr=buffer.sampleRate,channels=buffer.numberOfChannels,sourceLength=Math.min(buffer.length,Math.floor(sr*60));
 const factor=Math.max(1,Math.floor(sr/8000)),analysisSr=sr/factor,n=Math.floor(sourceLength/factor);
 const mono=new Float32Array(n);
 for(let c=0;c<channels;c++){const d=buffer.getChannelData(c);for(let i=0;i<n;i++){let sum=0;for(let k=0;k<factor;k++)sum+=d[i*factor+k]||0;mono[i]+=sum/(factor*channels)}}
 const frameSize=Math.max(512,Math.round(analysisSr*.046)),hop=Math.max(128,Math.round(analysisSr*.02));
 const frames=[];
 for(let start=0;start+frameSize<=n;start+=hop){
  const f=estimatePitch(mono.subarray(start,start+frameSize),analysisSr);
  const hz=f.confidence>=.58?f.hz:0;
  const midi=hz?69+12*Math.log2(hz/440):null;
  frames.push({time:(start+frameSize/2)/analysisSr,hz,midi,confidence:f.confidence,rms:f.rms});
 }
 const voiced=frames.filter(f=>f.hz>0);
 const segments=[];let current=null;
 for(const f of frames){
  if(!f.hz){if(current){segments.push(current);current=null}continue}
  const rounded=Math.round(f.midi);
  if(!current||Math.abs(rounded-current.midi)>0||f.time-current.end>.04){
   if(current)segments.push(current);
   current={midi:rounded,note:noteName(rounded),start:f.time,end:f.time,values:[f.midi],confidence:[f.confidence]};
  }else{current.end=f.time;current.values.push(f.midi);current.confidence.push(f.confidence)}
 }
 if(current)segments.push(current);
 const notes=segments.map(s=>({midi:s.midi,note:s.note,start:s.start,end:s.end,duration:Math.max(0,s.end-s.start),cents:Math.round((median(s.values)-s.midi)*100),confidence:median(s.confidence)})).filter(s=>s.duration>=.045);
 const hzValues=voiced.map(f=>f.hz),midiValues=voiced.map(f=>f.midi);
 const vibrato=[];
 for(let i=0;i+24<frames.length;i+=8){
  const w=frames.slice(i,i+25).filter(f=>f.midi!==null);
  if(w.length<19)continue;
  const center=median(w.map(f=>f.midi)),deviation=w.map(f=>f.midi-center);
  let crossings=0;for(let j=1;j<deviation.length;j++)if(deviation[j-1]<=0&&deviation[j]>0)crossings++;
  const span=w[w.length-1].time-w[0].time;
  const rate=span>0?crossings/span:0;
  const depth=(Math.max(...deviation)-Math.min(...deviation))*50;
  if(rate>=3&&rate<=9&&depth>=8&&depth<=150)vibrato.push({rate,depth});
 }
 const vibRate=median(vibrato.map(v=>v.rate)),vibDepth=median(vibrato.map(v=>v.depth));
 const confidence=median(voiced.map(f=>f.confidence));
 const voicedPct=frames.length?100*voiced.length/frames.length:0;
 return {duration:Math.min(buffer.duration,60),truncated:buffer.duration>60,sampleRate:sr,analysisSampleRate:analysisSr,frameCount:frames.length,voicedPct,confidence,medianHz:median(hzValues),minHz:hzValues.length?Math.min(...hzValues):0,maxHz:hzValues.length?Math.max(...hzValues):0,medianMidi:median(midiValues),notes,vibratoWindows:vibrato.length,vibratoRate:vibRate||0,vibratoDepth:vibDepth||0,frames};
}
function fmt(t){return String(Math.floor(t/60)).padStart(2,'0')+':'+(t%60).toFixed(2).padStart(5,'0')}
function renderChart(a){
 const svg=$('vocalPitchChart'),empty=$('vocalChartEmpty');
 if(!svg||!a.frames.length){if(svg)svg.hidden=true;if(empty)empty.hidden=false;return}
 const good=a.frames.filter(f=>f.midi!==null);
 if(!good.length){svg.hidden=true;empty.hidden=false;empty.textContent='مسیر نت قابل نمایش نیست؛ نمونه واضح‌تری انتخاب کن.';return}
 const min=Math.floor(Math.min(...good.map(f=>f.midi))-2),max=Math.ceil(Math.max(...good.map(f=>f.midi))+2);
 const duration=Math.max(1,a.duration),scale=105,width=Math.max(900,Math.ceil(duration*scale)+72),height=310,left=58,right=18,top=24,plotBottom=206,laneY=244,laneH=27;
 const x=t=>left+t*scale,y=m=>top+(max-m)/(Math.max(1,max-min))*(plotBottom-top);
 const parts=[];parts.push('<rect width="'+width+'" height="'+height+'" fill="#080808"/>');
 for(let p=min;p<=max;p++){const yy=y(p);parts.push('<line class="gridline" x1="'+left+'" y1="'+yy.toFixed(1)+'" x2="'+(width-right)+'" y2="'+yy.toFixed(1)+'"/>');if((p-min)%2===0)parts.push('<text x="'+(left-8)+'" y="'+(yy+4).toFixed(1)+'" text-anchor="end">'+noteName(p)+'</text>')}
 const ticks=Math.max(1,Math.ceil(duration/5));for(let s=0;s<=ticks*5&&s<=duration+.01;s+=5){const xx=x(s);parts.push('<line class="gridline" x1="'+xx.toFixed(1)+'" y1="'+top+'" x2="'+xx.toFixed(1)+'" y2="'+(plotBottom+8)+'"/><text x="'+xx.toFixed(1)+'" y="222" text-anchor="middle">'+s+'s</text>')}
 parts.push('<line class="axisline" x1="'+left+'" y1="'+top+'" x2="'+left+'" y2="'+(plotBottom+8)+'"/><text x="10" y="15">Pitch</text><text x="'+left+'" y="238">قطعه‌های نت</text>');
 let d='',last=null;
 for(const f of a.frames){if(f.midi===null){if(d){parts.push('<path class="pitch-line" d="'+d+'"/>');d=''}last=null;continue}const xx=x(f.time).toFixed(1),yy=y(f.midi).toFixed(1);if(!last||f.time-last>.055){if(d)parts.push('<path class="pitch-line" d="'+d+'"/>');d='M'+xx+' '+yy}else d+=' L'+xx+' '+yy;last=f.time}
 if(d)parts.push('<path class="pitch-line" d="'+d+'"/>');
 for(const n of a.notes){const xx=x(n.start),ww=Math.max(3,(n.end-n.start)*scale),yy=laneY;parts.push('<rect class="note-block" x="'+xx.toFixed(1)+'" y="'+yy+'" width="'+ww.toFixed(1)+'" height="'+laneH+'" rx="4"/>');if(ww>28)parts.push('<text class="note-label" x="'+(xx+ww/2).toFixed(1)+'" y="'+(yy+18)+'" text-anchor="middle">'+n.note+'</text>')}
 parts.push('<text class="lane-label" x="'+left+'" y="294">خط قرمز: مسیر پیوسته زیر‌وبمی · نوارها: قطعه‌بندی تقریبی نت</text>');
 svg.setAttribute('viewBox','0 0 '+width+' '+height);svg.setAttribute('width',width);svg.innerHTML=parts.join('');svg.hidden=false;empty.hidden=true;
}
function run(){
 const result=$('vocalAnalysisResult'),btn=$('vocalAnalyzeBtn');
 const buffer=window.BokanAudioState?.getBuffer?.();
 if(!buffer){result.textContent='ابتدا یک فایل صوتی انتخاب کن.';return}
 btn.disabled=true;result.textContent='در حال تحلیل مسیر زیر‌وبمی و قطعه‌بندی نت‌ها...';
 setTimeout(()=>{
  try{
   const a=analyze(buffer),lines=[
    'گزارش تحلیل وکال خام — BOKAN Vocal Lab 01',
    'مدت تحلیل: '+fmt(a.duration)+(a.truncated?' (۶۰ ثانیه نخست فایل)':'')+' | نرخ نمونه اصلی: '+a.sampleRate+' Hz | نرخ تحلیل: '+Math.round(a.analysisSampleRate)+' Hz',
    'فریم‌های تحلیل: '+a.frameCount+' | فریم‌های صدادار: '+a.voicedPct.toFixed(1)+'%',
    'اطمینان میانه تشخیص تناوب: '+(a.confidence*100).toFixed(1)+'%',
    'فرکانس پایه میانه: '+(a.medianHz?a.medianHz.toFixed(1)+' Hz':'قابل تشخیص نیست'),
    'بازه فرکانس مشاهده‌شده: '+(a.minHz?a.minHz.toFixed(1)+' تا '+a.maxHz.toFixed(1)+' Hz':'نامشخص'),
    'بازه تقریبی نت: '+(a.notes.length?noteName(Math.min(...a.notes.map(x=>x.midi)))+' تا '+noteName(Math.max(...a.notes.map(x=>x.midi))):'نت پایدار تشخیص داده نشد'),
    'پنجره‌های مشکوک به ویبره: '+a.vibratoWindows+(a.vibratoWindows?' | نرخ تقریبی '+a.vibratoRate.toFixed(1)+' Hz | عمق تقریبی '+a.vibratoDepth.toFixed(0)+' سنت':''),
    '',
    'قطعه‌بندی نت‌ها (حداکثر ۴۰ مورد):'
   ];
   a.notes.slice(0,40).forEach((x,i)=>lines.push((i+1)+'. '+x.note+' | '+fmt(x.start)+' تا '+fmt(x.end)+' | '+x.duration.toFixed(2)+' ثانیه | اختلاف کوک '+x.cents+' سنت | اطمینان '+(x.confidence*100).toFixed(0)+'%'));
   if(!a.notes.length)lines.push('نت قابل اتکایی استخراج نشد؛ نمونه واضح‌تر یا صدای تک‌وکال انتخاب کن.');
   lines.push('','محدودیت: این تحلیل‌گر از خود فایل میکس‌شده F0 را تخمین می‌زند؛ جداسازی منبع ندارد. سازهای ملودیک، هارمونی و نویز می‌توانند نتیجه را منحرف کنند. ویبره فقط تخمین اولیه است، نه تشخیص قطعی تکنیک خواننده.');
   result.textContent=lines.join('\n');
   result.dataset.frames=JSON.stringify(a.frames.map(f=>({t:+f.time.toFixed(3),m:f.midi===null?null:+f.midi.toFixed(2),c:+f.confidence.toFixed(2)})));
   renderChart(a);
  }catch(e){result.textContent='خطا در تحلیل: '+e.message}
  finally{btn.disabled=false}
 },30);
}
$('vocalAnalyzeBtn')?.addEventListener('click',run);
$('vocalClearBtn')?.addEventListener('click',()=>{$('vocalAnalysisResult').textContent='نتیجه تحلیل پاک شد.';delete $('vocalAnalysisResult').dataset.frames;if($('vocalPitchChart'))$('vocalPitchChart').hidden=true;if($('vocalChartEmpty')){$('vocalChartEmpty').hidden=false;$('vocalChartEmpty').textContent='پس از تحلیل، منحنی زیر‌وبمی و جایگاه نت‌ها اینجا نمایش داده می‌شود.'}});
document.addEventListener('change',e=>{if(e.target?.id==='mobileAudioFile')$('vocalAnalyzeBtn').disabled=!e.target.files?.length});
window.BokanVocalAnalysis={analyze};
})();