(()=>{'use strict';
function mono(buffer,maxSeconds=120){const n=Math.min(buffer.length,Math.floor(buffer.sampleRate*maxSeconds)),x=new Float32Array(n);for(let c=0;c<buffer.numberOfChannels;c++){const d=buffer.getChannelData(c);for(let i=0;i<n;i++)x[i]+=d[i]/buffer.numberOfChannels}return x}
function fft(re,im){const n=re.length;for(let i=1,j=0;i<n;i++){let bit=n>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]]}}
 for(let len=2;len<=n;len<<=1){const angle=-2*Math.PI/len,wlenR=Math.cos(angle),wlenI=Math.sin(angle);for(let i=0;i<n;i+=len){let wr=1,wi=0;for(let j=0;j<len/2;j++){const u=i+j,v=i+j+len/2,vr=re[v]*wr-im[v]*wi,vi=re[v]*wr+im[v]*wi;re[v]=re[u]-vr;im[v]=im[u]-vi;re[u]+=vr;im[u]+=vi;const nr=wr*wlenR-wi*wlenI;wi=wr*wlenI+wi*wlenR;wr=nr}}}
}
function spectral(x,sr){const n=4096,hop=2048,acc=new Float64Array(n/2),bands={sub:0,low:0,mid:0,high:0,air:0};let frames=0,centroid=0,flatness=0,rolloff=0;
 for(let start=0;start+n<=x.length;start+=hop){const re=new Float64Array(n),im=new Float64Array(n);let frameEnergy=0;for(let i=0;i<n;i++){const v=x[start+i],w=.5-.5*Math.cos(2*Math.PI*i/(n-1));re[i]=v*w;frameEnergy+=v*v}if(frameEnergy/n<1e-8)continue;fft(re,im);let total=0,weighted=0,log=0,positive=0,cum=0,frameRolloff=0;
 for(let k=1;k<n/2;k++){const f=k*sr/n,p=re[k]*re[k]+im[k]*im[k];acc[k]+=p;total+=p;weighted+=p*f;log+=Math.log(p+1e-20);positive++}
 if(!total)continue;centroid+=weighted/total;flatness+=Math.exp(log/positive)/(total/positive);
 for(let k=1;k<n/2;k++){const f=k*sr/n,p=re[k]*re[k]+im[k]*im[k];if(f<80)bands.sub+=p;else if(f<250)bands.low+=p;else if(f<2000)bands.mid+=p;else if(f<8000)bands.high+=p;else bands.air+=p;cum+=p;if(!frameRolloff&&cum>=total*.85)frameRolloff=f}
 rolloff+=frameRolloff;frames++}
 const bandTotal=Object.values(bands).reduce((a,b)=>a+b,0)||1;for(const k in bands)bands[k]=bands[k]/bandTotal;
 return {centroid:frames?centroid/frames:0,flatness:frames?flatness/frames:0,rolloff:frames?rolloff/frames:0,bands,frames};
}
function dynamics(x){let squares=0,peak=0;const blocks=[];const size=2048;for(let i=0;i<x.length;i++){const v=x[i];squares+=v*v;peak=Math.max(peak,Math.abs(v));if(i%size===size-1){let e=0;for(let j=i-size+1;j<=i;j++)e+=x[j]*x[j];blocks.push(Math.sqrt(e/size))}}
 const rms=Math.sqrt(squares/Math.max(1,x.length)),sorted=blocks.filter(v=>v>1e-6).sort((a,b)=>a-b),q=v=>sorted.length?sorted[Math.min(sorted.length-1,Math.floor((sorted.length-1)*v))]:0;
 return {rms,peak,crestDb:20*Math.log10(Math.max(peak,1e-9)/Math.max(rms,1e-9)),dynamicRangeDb:20*Math.log10(Math.max(q(.95),1e-9)/Math.max(q(.1),1e-9)),blocks};
}
function envelope(x,sr){const hop=Math.max(1,Math.floor(sr*.01)),e=[];for(let i=0;i+hop<=x.length;i+=hop){let s=0;for(let j=i;j<i+hop;j++)s+=x[j]*x[j];e.push(Math.sqrt(s/hop))}return {values:e,hop}}
function delayEvidence(env,sr){const e=env.values;if(e.length<250)return null;let mean=e.reduce((a,b)=>a+b,0)/e.length;const d=e.map(v=>Math.max(0,v-mean*.6));let best={lag:0,score:0};const min=Math.max(8,Math.round(.08*sr/env.hop)),max=Math.min(d.length/3,Math.round(.9*sr/env.hop));for(let lag=min;lag<=max;lag++){let a=0,b=0,c=0;for(let i=lag;i<d.length;i++){a+=d[i]*d[i-lag];b+=d[i]*d[i];c+=d[i-lag]*d[i-lag]}const score=a/Math.sqrt(Math.max(1e-12,b*c));if(score>best.score)best={lag,score}}
 return best.score>.28?{milliseconds:Math.round(best.lag*env.hop/sr*1000),correlation:best.score}:null}
function stereo(buffer){if(buffer.numberOfChannels<2)return null;const a=buffer.getChannelData(0),b=buffer.getChannelData(1),n=Math.min(a.length,b.length,buffer.sampleRate*60);let ab=0,aa=0,bb=0;for(let i=0;i<n;i++){ab+=a[i]*b[i];aa+=a[i]*a[i];bb+=b[i]*b[i]}const corr=ab/Math.sqrt(Math.max(1e-15,aa*bb));return {correlation:corr,width:Math.sqrt(Math.max(0,1-corr*corr)),label:corr>.92?'استریوی باریک یا تقریباً مونو':corr<.15?'پهنای استریوی زیاد یا محتوای نامرتبط دو کانال':'پهنای استریوی متوسط'}}
function tailEstimate(env,sr){const e=env.values;if(e.length<100)return null;let max=0,idx=0;for(let i=0;i<e.length;i++)if(e[i]>max){max=e[i];idx=i}if(max<1e-5)return null;const threshold=max*.1;let end=idx;while(end<e.length&&e[end]>threshold)end++;return {milliseconds:Math.round((end-idx)*env.hop/sr*1000),peakIndex:idx,thresholdDb:-20}}
function analyze(buffer){if(!buffer||!buffer.getChannelData)throw Error('ورودی باید AudioBuffer معتبر باشد.');const x=mono(buffer),sr=buffer.sampleRate,d=dynamics(x),sp=spectral(x,sr),env=envelope(x,sr),delay=delayEvidence(env,sr),st=stereo(buffer),tail=tailEstimate(env,sr),findings=[];
 const b=sp.bands;
 if(delay)findings.push({name:'اکو/دیلی احتمالی',evidence:'تکرار همبسته در پوش انرژی حدود '+delay.milliseconds+' میلی‌ثانیه',confidence:delay.correlation>.55?'متوسط':'کم'});
 if(tail&&tail.milliseconds>180)findings.push({name:'ریورب یا دنبالهٔ رزونانسی احتمالی',evidence:'افت پوش انرژی تا ۱۰٪ قله حدود '+tail.milliseconds+' میلی‌ثانیه',confidence:'کم'});
 if(d.dynamicRangeDb<7)findings.push({name:'فشرده‌سازی دینامیکی احتمالی',evidence:'فاصلهٔ صدکی ۹۵ تا ۱۰ انرژی بلوک‌ها '+d.dynamicRangeDb.toFixed(1)+' dB',confidence:'کم'});
 if(d.crestDb<7)findings.push({name:'لیمیت/فشردگی یا سیگنال متراکم احتمالی',evidence:'Crest factor '+d.crestDb.toFixed(1)+' dB',confidence:'کم'});
 if(sp.flatness>.22)findings.push({name:'اشباع/نویز/بافت پرهارمونیک احتمالی',evidence:'Spectral flatness '+sp.flatness.toFixed(2),confidence:'کم'});
 if(b.low+b.sub>.72)findings.push({name:'تأکید فرکانس‌های پایین',evidence:'سهم زیر ۲۵۰ هرتز '+Math.round((b.sub+b.low)*100)+'٪',confidence:'متوسط'});
 if(b.high+b.air>.48)findings.push({name:'درخشندگی یا تأکید فرکانس‌های بالا',evidence:'سهم بالای ۲ کیلوهرتز '+Math.round((b.high+b.air)*100)+'٪',confidence:'متوسط'});
 if(st)findings.push({name:'پهنای استریو',evidence:st.label+' · همبستگی '+st.correlation.toFixed(2),confidence:'متوسط'});
 if(!findings.length)findings.push({name:'افکت مشخصی با اطمینان کافی دیده نشد',evidence:'ویژگی‌های طیفی و دینامیکی به‌تنهایی افکت را ثابت نمی‌کنند.',confidence:'—'});
 return {duration:buffer.duration,sampleRate:sr,channels:buffer.numberOfChannels,dynamics:{rmsDb:20*Math.log10(Math.max(d.rms,1e-9)),peakDb:20*Math.log10(Math.max(d.peak,1e-9)),crestDb:d.crestDb,dynamicRangeDb:d.dynamicRangeDb},spectrum:{centroidHz:sp.centroid,rolloffHz:sp.rolloff,flatness:sp.flatness,bands:b},delay,tail,stereo:st,findings,disclaimer:'این تحلیل، نشانه‌های صوتی را گزارش می‌کند؛ تشخیص قطعی نوع افکت، تنظیمات زنجیره یا سازندهٔ افکت از فایل میکس‌شده ممکن نیست.'}}
function format(r){const f=r.findings.map(x=>'• '+x.name+' ['+x.confidence+']\n  '+x.evidence);return ['تحلیل افکت‌شناسی · '+r.channels+' کانال · '+r.sampleRate+' Hz','طیف: مرکز جرم '+Math.round(r.spectrum.centroidHz)+' Hz · شیب/پهنای طیفی '+r.spectrum.flatness.toFixed(2),'دینامیک: Crest '+r.dynamics.crestDb.toFixed(1)+' dB · دامنه بلوک‌ها '+r.dynamics.dynamicRangeDb.toFixed(1)+' dB','باندها: زیر '+Math.round(r.spectrum.bands.sub*100)+'٪ · بم '+Math.round(r.spectrum.bands.low*100)+'٪ · میانی '+Math.round(r.spectrum.bands.mid*100)+'٪ · بالا '+Math.round(r.spectrum.bands.high*100)+'٪ · هوا '+Math.round(r.spectrum.bands.air*100)+'٪',...f,r.disclaimer].join('\n')}
window.BokanEffectAnalysis={analyze,format,version:'0.1.0'};
})();