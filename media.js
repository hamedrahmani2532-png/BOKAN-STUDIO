(()=>{'use strict';
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const main=$('.main'),side=$('.sidebar');if(!main||!side)return;
const nav=$('[data-media-nav]')||document.createElement('button');if(!nav.isConnected){nav.className='nav';nav.type='button';nav.innerHTML='▣ <span>مرکز رسانه</span>';nav.dataset.mediaNav='1';side.insertBefore(nav,side.querySelector('.side-bottom'));}
const page=document.createElement('section');page.className='page media-center';page.id='bokan-media';page.dataset.size='standard';
page.innerHTML=`
<button class="ghost mc-back" id="mcBack">← بازگشت به استودیو</button>
<div class="page-head"><div><div class="eyebrow">BOKAN MEDIA CENTER</div><h1>مرکز <em>رسانه</em></h1><p>ورود و خروجی صدا، تصویر و ویدئو؛ ساخت کاور و ریلز؛ مدیریت محتوای رسانه‌ای در مرورگر.</p></div><button class="primary" id="mcFullscreen">نمایش تمام‌صفحه</button></div>
<div class="media-toolbar"><div><b>اندازه محیط</b> <span class="mc-help">سه حالت نمایش مستقل</span></div><div class="mc-size"><button data-size="compact">فشرده</button><button data-size="standard" class="active">استاندارد</button><button data-size="wide">عریض</button></div></div>
<div class="mc-tabs"><button class="mc-tab active" data-tab="files">رسانه و فایل‌ها</button><button class="mc-tab" data-tab="cover">طراحی کاور</button><button class="mc-tab" data-tab="reel">سازنده ریلز</button><button class="mc-tab" data-tab="tv">تلویزیون ماهواره‌ای</button><button class="mc-tab" data-tab="social">انتشار و اتصال‌ها</button></div>
<div class="mc-pane" data-pane="files"><div class="mc-grid">
<div class="mc-card"><h3>ورودی رسانه</h3><p>فایل‌های صوتی، تصویری و ویدئویی را از دستگاه انتخاب کن.</p><label class="mc-btn">＋ انتخاب فایل<input id="mcFiles" type="file" accept="audio/*,video/*,image/*" multiple hidden></label><div class="mc-filelist" id="mcFileList"></div><div class="mc-status" id="mcFileStatus"></div></div>
<div class="mc-card"><h3>پیش‌نمایش و خروجی</h3><div id="mcPreview">هنوز فایلی انتخاب نشده است.</div><div class="mc-actions"><button class="mc-btn secondary" id="mcDownload" disabled>دریافت فایل اصلی</button><button class="mc-btn secondary" id="mcClear">پاک‌سازی نشست</button></div><p class="mc-help">فایل اصلی بدون تغییر دریافت می‌شود. رسانه‌های انتخاب‌شده فقط در همین نشست مرورگر نگهداری می‌شوند.</p></div>
<div class="mc-card"><h3>خروجی بلندگو و استریو عریض</h3><p>کنترل سطح خروجی، پنینگ و پهنای استریو برای پیش‌شنوی فایل صوتی.</p><label class="mc-field">بلندی خروجی <input id="mcOutGain" type="range" min="0" max="1.5" step="0.01" value="1"></label><label class="mc-field">پهنای استریو <input id="mcStereoWidth" type="range" min="0" max="2" step="0.01" value="1.4"></label><label class="mc-field">جایگاه چپ / راست <input id="mcPan" type="range" min="-1" max="1" step="0.01" value="0"></label><button class="mc-btn" id="mcAudioEnable">فعال‌سازی پردازش خروجی</button><div class="mc-status" id="mcAudioStatus">برای شنیدن فایل، ابتدا یک فایل صوتی انتخاب کن.</div><p class="mc-help">پهنای استریو به‌صورت پردازش شنیداری در مرورگر اعمال می‌شود و کیفیت بلندگو یا هدفون را تغییر فیزیکی نمی‌دهد.</p></div><div class="mc-card"><h3>ضبط صدا از میکروفون</h3><p>ضبط محلی با اجازه مرورگر؛ برای توقف و ذخیره از دکمه پایان استفاده کن.</p><div class="mc-actions"><button class="mc-btn" id="mcRecord">شروع ضبط</button><button class="mc-btn secondary" id="mcStopRecord" disabled>پایان ضبط</button></div><div class="mc-status" id="mcRecordStatus">آماده</div><audio id="mcRecorded" controls class="mc-preview mc-hidden"></audio><a id="mcRecordDownload" class="mc-help mc-hidden" download="bokan-recording.webm">دریافت ضبط</a></div>
<div class="mc-card"><h3>راهنمای سازگاری</h3><p>پخش صدا و تصویر به فرمت پشتیبانی‌شده مرورگر وابسته است. خروجی ویدئویی با WebM و در صورت پشتیبانی دستگاه تولید می‌شود؛ MP4 در این نسخه تضمین نشده است.</p></div></div></div>
<div class="mc-pane mc-hidden" data-pane="cover"><div class="mc-grid"><div class="mc-card"><h3>طراحی کاور مربع</h3><label class="mc-field">عنوان اثر<input id="mcCoverTitle" value="نام قطعه"></label><label class="mc-field">نام هنرمند<input id="mcCoverArtist" value="BOKAN STUDIO"></label><label class="mc-field">رنگ پس‌زمینه<input id="mcCoverColor" type="color" value="#302719"></label><label class="mc-field">تصویر پس‌زمینه<input id="mcCoverImage" type="file" accept="image/*"></label><button class="mc-btn" id="mcCoverDraw">به‌روزرسانی کاور</button><button class="mc-btn secondary" id="mcCoverExport">خروجی PNG 1080×1080</button></div><div class="mc-card"><canvas id="mcCoverCanvas" class="mc-canvas" width="1080" height="1080"></canvas></div></div></div>
<div class="mc-pane mc-hidden" data-pane="reel"><div class="mc-grid"><div class="mc-card"><h3>ساخت ریلز عمودی</h3><label class="mc-field">عنوان<input id="mcReelTitle" value="BOKAN STUDIO"></label><label class="mc-field">زیرعنوان<input id="mcReelSub" value="Music • Culture • Sound"></label><label class="mc-field">متن زیرنویس فارسی<textarea id="mcReelSubtitle" dir="rtl" placeholder="متن زیرنویس را اینجا تایپ کن؛ هر خط یک بخش از زیرنویس است."></textarea></label><label class="mc-field">اندازه زیرنویس <input id="mcSubtitleSize" type="range" min="20" max="56" value="34"></label><label class="mc-field">تصویر پس‌زمینه<input id="mcReelImage" type="file" accept="image/*"></label><label class="mc-field">صدای همراه (اختیاری)<input id="mcReelAudio" type="file" accept="audio/*"></label><div class="mc-actions"><button class="mc-btn" id="mcReelRender">ساخت ویدئوی WebM</button><button class="mc-btn secondary" id="mcReelPng">خروجی تصویر PNG</button><button class="mc-btn secondary" id="mcSrtExport">خروجی زیرنویس SRT</button></div><div class="mc-status" id="mcReelStatus">خروجی عمودی 9:16</div></div><div class="mc-card"><canvas id="mcReelCanvas" class="mc-canvas reel" width="720" height="1280"></canvas><video id="mcReelVideo" class="mc-preview mc-hidden" controls></video><a id="mcReelDownload" class="mc-help mc-hidden" download="bokan-reel.webm">دریافت ویدئوی ریلز</a></div></div></div>
<div class="mc-pane mc-hidden" data-pane="tv"><div class="mc-card"><h3>تلویزیون اینترنتی و IPTV</h3><p>پخش روی گوشی از طریق اینترنت انجام می‌شود. آدرس استریم یا فهرست M3U مجاز خودت را وارد کن؛ اطلاعات Hotbird و Badr فقط موقعیت ماهواره‌اند و به‌تنهایی لینک پخش اینترنتی نیستند.</p><div class="mc-grid"><div class="mc-card"><h3>پخش زنده</h3><label class="mc-field">آدرس کانال (M3U8 / HLS یا MP4)<input id="mcReceiverUrl" type="url" dir="ltr" value="https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8"></label><div class="mc-actions"><button class="mc-btn" id="mcTvConnect">پخش کانال</button><button class="mc-btn secondary" id="mcTvDisconnect">توقف</button></div><div class="mc-status" id="mcTvStatus">لینک آزمایشی آماده است؛ برای آزمون پخش، دکمه «پخش کانال» را بزن.</div><video id="mcTvPlayer" class="mc-preview" controls playsinline style="width:100%;max-height:520px;background:#000"></video><p class="mc-help">کیفیت 4K فقط وقتی پخش می‌شود که خود منبع، ویدئوی 4K ارائه کند و دستگاه/مرورگر کُدک آن را پشتیبانی کند.</p></div><div class="mc-card"><h3>فهرست کانال‌ها (M3U)</h3><label class="mc-field">بارگذاری فایل M3U / M3U8<input id="mcTvPlaylist" type="file" accept=".m3u,.m3u8,audio/x-mpegurl,application/vnd.apple.mpegurl"></label><label class="mc-field">یا نشانی اینترنتی فهرست<input id="mcTvPlaylistUrl" type="url" dir="ltr" placeholder="https://example.com/playlist.m3u"></label><div class="mc-actions"><button class="mc-btn" id="mcTvLoadUrl">دریافت فهرست اینترنتی</button></div><label class="mc-field">جست‌وجو در کانال‌ها<input id="mcTvSearch" placeholder="نام شبکه یا دسته…"></label><select id="mcTvChannel" aria-label="انتخاب کانال"><option value="">ابتدا فهرست را بارگذاری کن</option></select><button class="mc-btn" id="mcTvPlaySelected">پخش کانال انتخاب‌شده</button><div class="mc-status" id="mcPlaylistStatus"></div><p class="mc-help">پخش HLS در این نسخه به اینترنت و بارگذاری کتابخانه پخش نیاز دارد و آفلاین تضمین نمی‌شود. برخی فهرست‌ها نیز به‌دلیل محدودیت CORS، نیاز به ورود، یا محدودیت منطقه‌ای در مرورگر باز نمی‌شوند. فقط از اشتراک‌ها و منابع مجاز استفاده کن.</p></div></div><p class="mc-help">کانال‌های آماده: آی‌فیلم فارسی، ایران اینترنشنال، GEM Food و یورتایم؛ برای هرکدام گزینه‌های منبع جداگانه در فهرست انتخاب کانال قرار دارد.</p><h3 style="margin-top:22px">موقعیت‌های ماهواره‌ای</h3><div class="mc-channels"><div class="mc-channel"><b>Hotbird · 13°E</b><small>موقعیت مداری ماهواره</small><small>برای گوشی لازم است لینک IPTV جداگانه داشته باشی.</small></div><div class="mc-channel"><b>Badr / Arabsat · 26°E</b><small>موقعیت مداری ماهواره</small><small>اطلاعات فرکانس جایگزین لینک اینترنتی نیست.</small></div></div></div></div>
<div class="mc-pane mc-hidden" data-pane="social"><div class="mc-grid"><div class="mc-card"><h3>اتصال به پلتفرم‌ها</h3><p>ورود مستقیم به سرویس‌ها برای مدیریت دستی محتوا. انتشار خودکار نیازمند API رسمی، احراز هویت و مجوز جداگانه است و در این نسخه فعال نیست.</p><div class="mc-social"><a href="https://www.instagram.com/" target="_blank" rel="noopener">Instagram</a><a href="https://x.com/compose/post" target="_blank" rel="noopener">X / Twitter</a><a href="https://chatgpt.com/" target="_blank" rel="noopener">ChatGPT</a><a href="https://claude.ai/" target="_blank" rel="noopener">Claude</a></div></div><div class="mc-card"><h3>متن همراه انتشار</h3><label class="mc-field">کپشن<textarea id="mcCaption" placeholder="متن معرفی قطعه یا ویدئو..."></textarea></label><button class="mc-btn" id="mcCopyCaption">کپی کپشن</button><div class="mc-status" id="mcSocialStatus"></div><p class="mc-help">فایل را پس از خروجی گرفتن، در برنامه مقصد بارگذاری کن. اتصال حساب کاربری یا رمز عبور در این صفحه درخواست نمی‌شود.</p></div></div></div>`;
const pager=$('#bookPager');main.insertBefore(page,pager||main.querySelector('footer'));
const tvPane=$('[data-pane="tv"]',page);
let privateGateUnlocked=false;
let privateNamesRevealed=false;
let selectedPrivateChannel='';
let privateGateElement=null;
function resetPrivateGate(){
 privateGateUnlocked=false;
 privateNamesRevealed=false;
 selectedPrivateChannel='';
 if(privateGateElement){
  $('#mcPrivateChannelList',privateGateElement)?.classList.add('mc-hidden');
  $('#mcPrivateStageOne',privateGateElement)?.classList.remove('mc-hidden');
  $('#mcPrivateStageTwo',privateGateElement)?.classList.add('mc-hidden');
  $('#mcPrivateCodeOne',privateGateElement).value='';
  $('#mcPrivateCodeTwo',privateGateElement).value='';
  $('#mcPrivateError',privateGateElement).textContent='';
 }
}
if(tvPane){
 const gate=document.createElement('section');
 gate.className='mc-private-folder';
 gate.id='mcPrivateGate';
 gate.innerHTML='<div class="mc-private-folder-head"><span class="mc-private-folder-icon">▣</span><div><b>دو کانال خصوصی</b><small>در انتهای فهرست کانال‌ها</small></div><span class="mc-private-lock">قفل‌شده</span></div><p class="mc-help">رمز اول نام دو کانال را به انتهای فهرست اضافه می‌کند. پس از انتخاب هرکدام، رمز دوم برای مجوز پخش درخواست می‌شود.</p><p class="mc-help">توجه امنیتی: تأیید رمزها فقط از API سرور انجام می‌شود؛ برای این قابلیت باید نسخه میزبانی‌شده روی Render را باز کنی، نه GitHub Pages.</p><form id="mcPrivateStageOne" class="mc-private-form"><label>رمز مرحله اول<input id="mcPrivateCodeOne" type="password" inputmode="text" autocomplete="off" dir="ltr" placeholder="رمز اول" required></label><button class="mc-btn" type="submit">نمایش دو کانال در فهرست</button></form><form id="mcPrivateStageTwo" class="mc-private-form mc-hidden"><div id="mcPrivateSelected" class="mc-private-selected"></div><label>رمز مرحله دوم<input id="mcPrivateCodeTwo" type="password" inputmode="text" autocomplete="off" dir="ltr" placeholder="رمز دوم" required></label><button class="mc-btn" type="submit">تأیید و فعال‌سازی</button><button class="mc-btn secondary" id="mcPrivateBack" type="button">بازگشت</button></form><div id="mcPrivateError" class="mc-status" role="status" aria-live="polite"></div>';
 privateGateElement=gate;
 const playlistCard=$('#mcTvChannel')?.closest('.mc-card');
 const playerCard=$('#mcTvPlayer')?.closest('.mc-card');
 const tvGrid=playlistCard?.parentElement;
 if(playlistCard&&playerCard&&tvGrid===playerCard.parentElement){
  tvGrid.insertBefore(playlistCard,playerCard);
  playlistCard.insertBefore(gate,playlistCard.firstChild);
 }else if(playlistCard){
  playlistCard.insertBefore(gate,playlistCard.firstChild);
 }else{
  tvPane.insertBefore(gate,tvPane.firstChild);
 }
 $('#mcPrivateStageOne').addEventListener('submit',async e=>{
  e.preventDefault();
  const pin=$('#mcPrivateCodeOne').value;
  $('#mcPrivateCodeOne').value='';
  try{
   const response=await fetch('/api/private-tv/verify-first',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({pin})});
   const data=await response.json();
   if(!response.ok)throw new Error(data.error||'رمز مرحله اول صحیح نیست.');
   privateNamesRevealed=true;
   $('#mcPrivateStageOne').classList.add('mc-hidden');
   $('#mcPrivateError').textContent='دو کانال خصوصی به انتهای فهرست اضافه شدند.';
   renderTvChannels();
  }catch(error){$('#mcPrivateError').textContent=error.message||'ارتباط با سرور برقرار نشد.'}
 });
 $('#mcPrivateStageTwo').addEventListener('submit',async e=>{
  e.preventDefault();
  const pin=$('#mcPrivateCodeTwo').value;
  $('#mcPrivateCodeTwo').value='';
  if(!selectedPrivateChannel){$('#mcPrivateError').textContent='ابتدا یک کانال خصوصی انتخاب کن.';return}
  try{
   const response=await fetch('/api/private-tv/verify-second',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({pin,channelId:selectedPrivateChannel})});
   const data=await response.json();
   if(!response.ok)throw new Error(data.error||'رمز مرحله دوم صحیح نیست.');
   privateGateUnlocked=true;
   $('#mcPrivateStageTwo').classList.add('mc-hidden');
   const chosen=privateTvEntries.find(x=>x.privateId===selectedPrivateChannel);
   $('#mcPrivateSelected').textContent=(chosen?.title||'کانال خصوصی')+' باز شد.';
   $('#mcPrivateError').textContent='هر دو مرحله با سرور تأیید شدند؛ مجوز این نشست فعال است. برای پخش تصویر، نشانی استریم باید جداگانه ثبت شود.';
  }catch(error){$('#mcPrivateError').textContent=error.message||'ارتباط با سرور برقرار نشد.'}
 });
 $('#mcPrivateBack').addEventListener('click',()=>{
  selectedPrivateChannel='';
  $('#mcPrivateStageTwo').classList.add('mc-hidden');
  $('#mcPrivateError').textContent='برای انتخاب کانال، از فهرست پایین استفاده کن.';
 });
}

let current='site',files=[],recordStream=null,recorder=null,recordChunks=[],coverImg=null,reelImg=null,mediaAudioContext=null,mediaAudioSource=null,mediaAudioNodes=[];
function showMedia(){current=$('.page.active')?.id?.replace('page-','')||'site';$$('.page').forEach(p=>p.classList.remove('active'));page.classList.add('active');nav.classList.add('active');if(pager)pager.classList.add('mc-hidden');window.scrollTo(0,0)}
function hideMedia(){if(privateGateUnlocked||privateNamesRevealed){resetPrivateGate();renderTvChannels();}page.classList.remove('active');nav.classList.remove('active');if(pager)pager.classList.remove('mc-hidden');const target=$('#page-'+current)||$('#page-site');target.classList.add('active');$$('.nav').forEach(n=>n.classList.toggle('active',n.dataset.page===current));window.scrollTo(0,0)}
nav.addEventListener('click',showMedia);$('#mediaCenterOpen')?.addEventListener('click',showMedia);$('#mcBack').onclick=hideMedia;
$$('.mc-size button',page).forEach(b=>b.onclick=()=>{$$('.mc-size button',page).forEach(x=>x.classList.toggle('active',x===b));page.dataset.size=b.dataset.size});
$('#mcFullscreen').onclick=()=>{page.classList.toggle('fullscreen');$('#mcFullscreen').textContent=page.classList.contains('fullscreen')?'خروج از تمام‌صفحه':'نمایش تمام‌صفحه'};
$('.mc-tab',page).forEach(b=>b.onclick=()=>{if(b.dataset.tab!=='tv'&&(privateGateUnlocked||privateNamesRevealed)){resetPrivateGate();renderTvChannels();}$('.mc-tab',page).forEach(x=>x.classList.toggle('active',x===b));$('.mc-pane',page).forEach(x=>x.classList.toggle('mc-hidden',x.dataset.pane!==b.dataset.tab))});
const list=$('#mcFileList'),preview=$('#mcPreview'),downloadBtn=$('#mcDownload');
function renderFiles(){list.innerHTML=files.map((f,i)=>'<div class="mc-file"><span>'+f.name.replace(/[&<>"]/g,'')+' · '+(f.size/1048576).toFixed(2)+' MB</span><button class="mc-btn secondary" data-pick="'+i+'">پیش‌نمایش</button></div>').join('');$$('[data-pick]',list).forEach(b=>b.onclick=()=>selectFile(+b.dataset.pick))}
function selectFile(i){const f=files[i];if(!f)return;const u=URL.createObjectURL(f);if(f.type.startsWith('image/'))preview.innerHTML='<img class="mc-preview" alt="پیش‌نمایش تصویر" src="'+u+'">';else if(f.type.startsWith('video/'))preview.innerHTML='<video class="mc-preview" controls src="'+u+'"></video>';else if(f.type.startsWith('audio/'))preview.innerHTML='<audio class="mc-preview" controls src="'+u+'"></audio>';else preview.textContent='نوع فایل برای پیش‌نمایش پشتیبانی نمی‌شود.';downloadBtn.disabled=false;downloadBtn.onclick=()=>saveBlob(f,f.name);if(f.type.startsWith('audio/')){const audio=$('audio',preview);$('#mcAudioStatus').textContent=audio?'فایل صوتی آماده پردازش است.':'پیش‌نمایش صوتی ساخته نشد.';}}
$('#mcFiles').onchange=e=>{files.push(...[...e.target.files]);renderFiles();if(files.length)selectFile(files.length-1);$('#mcFileStatus').textContent=files.length+' فایل در این نشست';e.target.value=''};
$('#mcClear').onclick=()=>{if(mediaAudioContext){mediaAudioContext.close();mediaAudioContext=null;mediaAudioSource=null;mediaAudioNodes=[]}files=[];renderFiles();preview.textContent='هنوز فایلی انتخاب نشده است.';downloadBtn.disabled=true;$('#mcFileStatus').textContent='فهرست نشست پاک شد'};
function updateAudioParams(){if(!mediaAudioContext||!mediaAudioNodes.length)return;const [gain,pan]=mediaAudioNodes;gain.gain.value=Number($('#mcOutGain').value);pan.pan.value=Number($('#mcPan').value)}
['mcOutGain','mcPan'].forEach(id=>$('#'+id).addEventListener('input',updateAudioParams));
$('#mcAudioEnable').onclick=async()=>{const audio=$('audio',preview);if(!audio){$('#mcAudioStatus').textContent='ابتدا یک فایل صوتی وارد و پیش‌نمایش کن.';return}try{if(mediaAudioContext){await mediaAudioContext.close();mediaAudioContext=null}mediaAudioContext=new AudioContext();await mediaAudioContext.resume();mediaAudioSource=mediaAudioContext.createMediaElementSource(audio);const split=mediaAudioContext.createChannelSplitter(2),merge=mediaAudioContext.createChannelMerger(2),gLL=mediaAudioContext.createGain(),gLR=mediaAudioContext.createGain(),gRL=mediaAudioContext.createGain(),gRR=mediaAudioContext.createGain(),gain=mediaAudioContext.createGain(),pan=mediaAudioContext.createStereoPanner();const width=Number($('#mcStereoWidth').value),direct=Math.min(1.5,Math.max(0,0.5+width/2)),cross=Math.max(0,0.5-width/2);gLL.gain.value=direct;gRR.gain.value=direct;gLR.gain.value=cross;gRL.gain.value=cross;mediaAudioSource.connect(split);split.connect(gLL,0);split.connect(gLR,0);split.connect(gRL,1);split.connect(gRR,1);gLL.connect(merge,0,0);gRL.connect(merge,0,0);gLR.connect(merge,0,1);gRR.connect(merge,0,1);merge.connect(gain);gain.connect(pan);pan.connect(mediaAudioContext.destination);gain.gain.value=Number($('#mcOutGain').value);pan.pan.value=Number($('#mcPan').value);mediaAudioNodes=[gain,pan];$('#mcStereoWidth').oninput=()=>{const w=Number($('#mcStereoWidth').value);gLL.gain.value=gRR.gain.value=Math.min(1.5,Math.max(0,.5+w/2));gLR.gain.value=gRL.gain.value=Math.max(0,.5-w/2)};$('#mcAudioStatus').textContent='خروجی پردازش‌شده فعال شد؛ پخش را از کنترل صوتی آغاز کن.'}catch(e){$('#mcAudioStatus').textContent='پردازش خروجی در این مرورگر فعال نشد.'}};
function saveBlob(blob,name){const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),2000)}
$('#mcRecord').onclick=async()=>{try{recordStream=await navigator.mediaDevices.getUserMedia({audio:true});recorder=new MediaRecorder(recordStream);recordChunks=[];recorder.ondataavailable=e=>{if(e.data.size)recordChunks.push(e.data)};recorder.onstop=()=>{const blob=new Blob(recordChunks,{type:recorder.mimeType||'audio/webm'}),u=URL.createObjectURL(blob);$('#mcRecorded').src=u;$('#mcRecorded').classList.remove('mc-hidden');$('#mcRecordDownload').href=u;$('#mcRecordDownload').classList.remove('mc-hidden');recordStream?.getTracks().forEach(t=>t.stop());$('#mcRecordStatus').textContent='ضبط ذخیره شد'};recorder.start();$('#mcRecord').disabled=true;$('#mcStopRecord').disabled=false;$('#mcRecordStatus').textContent='در حال ضبط...'}catch(e){$('#mcRecordStatus').textContent='دسترسی میکروفون ممکن نشد؛ مجوز مرورگر و HTTPS را بررسی کن.'}};
$('#mcStopRecord').onclick=()=>{if(recorder?.state==='recording')recorder.stop();$('#mcRecord').disabled=false;$('#mcStopRecord').disabled=true};
function drawCover(){const c=$('#mcCoverCanvas'),x=c.getContext('2d');x.fillStyle=$('#mcCoverColor').value;x.fillRect(0,0,c.width,c.height);if(coverImg){const s=Math.max(c.width/coverImg.width,c.height/coverImg.height);x.globalAlpha=.62;x.drawImage(coverImg,(c.width-coverImg.width*s)/2,(c.height-coverImg.height*s)/2,coverImg.width*s,coverImg.height*s);x.globalAlpha=1}const g=x.createLinearGradient(0,0,0,c.height);g.addColorStop(0,'#0002');g.addColorStop(1,'#000c');x.fillStyle=g;x.fillRect(0,0,c.width,c.height);x.textAlign='center';x.fillStyle='#f4d99b';x.font='700 76px sans-serif';x.fillText($('#mcCoverTitle').value||' ',540,690,900);x.fillStyle='#fff';x.font='36px sans-serif';x.fillText($('#mcCoverArtist').value||' ',540,770,900);x.fillStyle='#d7b66d';x.font='24px sans-serif';x.fillText('BOKAN STUDIO',540,1000)}
$('#mcCoverImage').onchange=e=>{const f=e.target.files[0];if(f){coverImg=new Image();coverImg.onload=drawCover;coverImg.src=URL.createObjectURL(f)}};$('#mcCoverDraw').onclick=drawCover;$('#mcCoverExport').onclick=()=>$('#mcCoverCanvas').toBlob(b=>saveBlob(b,'bokan-cover.png'),'image/png');drawCover();
function drawReel(){const c=$('#mcReelCanvas'),x=c.getContext('2d');x.fillStyle='#17130d';x.fillRect(0,0,c.width,c.height);if(reelImg){const s=Math.max(c.width/reelImg.width,c.height/reelImg.height);x.globalAlpha=.58;x.drawImage(reelImg,(c.width-reelImg.width*s)/2,(c.height-reelImg.height*s)/2,reelImg.width*s,reelImg.height*s);x.globalAlpha=1}const g=x.createLinearGradient(0,0,0,c.height);g.addColorStop(0,'#09080655');g.addColorStop(1,'#090806ee');x.fillStyle=g;x.fillRect(0,0,c.width,c.height);x.direction='rtl';x.textAlign='center';x.fillStyle='#f0d99d';x.font='bold 54px Vazirmatn,Tahoma,Arial,sans-serif';x.fillText($('#mcReelTitle').value||'BOKAN',360,820,640);x.fillStyle='#fff';x.font='28px Vazirmatn,Tahoma,Arial,sans-serif';x.fillText($('#mcReelSub').value||'',360,880,650);const subs=($('#mcReelSubtitle')?.value||'').split('\\n').filter(Boolean);if(subs.length){const fs=Number($('#mcSubtitleSize')?.value||34),lineH=fs*1.55,maxLines=4,shown=subs.slice(0,maxLines);x.fillStyle='#000b';x.fillRect(30,960,660,Math.max(90,shown.length*lineH+38));x.fillStyle='#fff';x.font='600 '+fs+'px Vazirmatn,Tahoma,Arial,sans-serif';shown.forEach((line,i)=>x.fillText(line,360,1000+i*lineH,610))}x.fillStyle='#d7b66d';x.font='22px Vazirmatn,Tahoma,Arial,sans-serif';x.fillText('BOKAN STUDIO',360,1200)}
$('#mcReelImage').onchange=e=>{const f=e.target.files[0];if(f){reelImg=new Image();reelImg.onload=drawReel;reelImg.src=URL.createObjectURL(f)}};$('#mcReelTitle').oninput=drawReel;$('#mcReelSub').oninput=drawReel;$('#mcReelSubtitle').oninput=drawReel;$('#mcSubtitleSize').oninput=drawReel;$('#mcSrtExport').onclick=()=>{const lines=$('#mcReelSubtitle').value.split('\\n').filter(Boolean);const srt=lines.map((line,i)=>(i+1)+'\\n00:00:'+String(i*3).padStart(2,'0')+',000 --> 00:00:'+String(i*3+3).padStart(2,'0')+',000\\n'+line+'\\n').join('\\n');saveBlob(new Blob(['\\uFEFF'+srt],{type:'text/plain;charset=utf-8'}),'bokan-subtitles-fa.srt')};$('#mcReelPng').onclick=()=>$('#mcReelCanvas').toBlob(b=>saveBlob(b,'bokan-reel-frame.png'),'image/png');drawReel();
$('#mcReelRender').onclick=async()=>{const c=$('#mcReelCanvas');if(!window.MediaRecorder||!c.captureStream){$('#mcReelStatus').textContent='ضبط ویدئو در این مرورگر پشتیبانی نمی‌شود.';return}const stream=c.captureStream(30);let audioCtx=null,source=null, audioStream=null;if($('#mcReelAudio').files[0]){try{audioCtx=new AudioContext();const el=new Audio();el.src=URL.createObjectURL($('#mcReelAudio').files[0]);el.loop=false;await el.play();source=audioCtx.createMediaElementSource(el);const dest=audioCtx.createMediaStreamDestination();source.connect(dest);dest.stream.getAudioTracks().forEach(t=>stream.addTrack(t));}catch(e){}}const mime=MediaRecorder.isTypeSupported('video/webm;codecs=vp9')?'video/webm;codecs=vp9':'video/webm';let mr;try{mr=new MediaRecorder(stream,{mimeType:mime})}catch(e){$('#mcReelStatus').textContent='ساخت ویدئو در این دستگاه در دسترس نیست.';return}const chunks=[];mr.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};mr.onstop=()=>{const blob=new Blob(chunks,{type:'video/webm'}),url=URL.createObjectURL(blob);$('#mcReelVideo').src=url;$('#mcReelVideo').classList.remove('mc-hidden');$('#mcReelDownload').href=url;$('#mcReelDownload').classList.remove('mc-hidden');stream.getTracks().forEach(t=>t.stop());audioCtx?.close();$('#mcReelStatus').textContent='ویدئوی WebM آماده دریافت است'};mr.start();$('#mcReelStatus').textContent='در حال رندر ۸ ثانیه...';let n=0;const timer=setInterval(()=>{n++;drawReel();if(n>=8){clearInterval(timer);mr.stop()}},1000)};
const tvPlayer=$('#mcTvPlayer'),tvStatus=$('#mcTvStatus'),tvChannel=$('#mcTvChannel'),playlistStatus=$('#mcPlaylistStatus');
const builtInTvEntries=[
{title:'آی‌فیلم فارسی · منبع ۱ Telewebion',group:'فارسی',url:'https://ncdn.telewebion.ir/ifilm/live/playlist.m3u8'},
{title:'آی‌فیلم فارسی · منبع ۲ PressTV',group:'فارسی',url:'https://live.presstv.co.uk/hls/ifilmfa.m3u8'},
{title:'ایران اینترنشنال · منبع ۱ FHD',group:'فارسی',url:'https://hlspackager.akamaized.net/live/DB/IRAN_INTERNATIONAL/HLS/IRAN_INTERNATIONAL.m3u8'},
{title:'ایران اینترنشنال · منبع ۲ HD',group:'فارسی',url:'https://live.livetvstream.co.uk/LS-63503-4/index.m3u8'},
{title:'GEM Food',group:'سرگرمی',url:'https://d2e40kvaojifd6.cloudfront.net/stream/gem_food/playlist.m3u8'},
{title:'یورتایم · منبع ۱',group:'فارسی',url:'https://live.yourtime.tv/hls/stream.m3u8'},
{title:'یورتایم · منبع ۲',group:'فارسی',url:'https://hls.yourtime.live/hls/stream.m3u8'}
];
const privateTvEntries=[
{title:'کانال خصوصی ۱',group:'خصوصی',url:'',privateId:'1'},
{title:'کانال خصوصی ۲',group:'خصوصی',url:'',privateId:'2'}
];
let playlistTvEntries=[],tvEntries=[...builtInTvEntries],hlsInstance=null;
function setTvStatus(msg){tvStatus.textContent=msg}
function stopTv(){tvPlayer.pause();tvPlayer.removeAttribute('src');tvPlayer.load();if(hlsInstance){hlsInstance.destroy();hlsInstance=null}}
function loadHlsLibrary(){return new Promise((resolve,reject)=>{if(window.Hls)return resolve();const script=document.createElement('script');script.src='https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js';script.onload=()=>window.Hls?resolve():reject(new Error('HLS library unavailable'));script.onerror=()=>reject(new Error('HLS library failed'));document.head.appendChild(script)})}
async function connectTv(url){
try{
const u=new URL(url);
if(!['http:','https:'].includes(u.protocol))throw new Error('protocol');
stopTv();
const isHls=/\.m3u8(?:$|[?#])/i.test(u.href);
if(isHls&&tvPlayer.canPlayType('application/vnd.apple.mpegurl')){
tvPlayer.src=u.href;
await tvPlayer.play();
setTvStatus('درخواست پخش HLS به مرورگر ارسال شد.');
}else if(isHls){
await loadHlsLibrary();
if(!window.Hls.isSupported())throw new Error('HLS unsupported');
hlsInstance=new window.Hls({enableWorker:true,lowLatencyMode:true});
hlsInstance.loadSource(u.href);
hlsInstance.attachMedia(tvPlayer);
hlsInstance.on(window.Hls.Events.MANIFEST_PARSED,()=>tvPlayer.play().then(()=>setTvStatus('پخش HLS آغاز شد.')).catch(()=>setTvStatus('استریم آماده است؛ دکمه پخش ویدئو را بزن.')));
hlsInstance.on(window.Hls.Events.ERROR,(_,data)=>{if(data.fatal)setTvStatus('پخش متوقف شد؛ منبع استریم یا دسترسی CORS را بررسی کن.')});
}else{
tvPlayer.src=u.href;
await tvPlayer.play();
setTvStatus('پخش مستقیم آغاز شد.');
}
}catch(e){setTvStatus('پخش انجام نشد؛ لینک، اینترنت، دسترسی منبع یا سازگاری فرمت را بررسی کن.')}
}
$('#mcTvConnect').onclick=()=>connectTv($('#mcReceiverUrl').value.trim());
$('#mcTvDisconnect').onclick=()=>{stopTv();setTvStatus('پخش متوقف شد.')};
function parsePlaylist(text,baseUrl){
const rows=text.split(/\r?\n/),entries=[];
let title='کانال',group='بدون دسته';
for(const line of rows){
const s=line.trim();
if(s.startsWith('#EXTINF')){
const comma=s.lastIndexOf(',');
title=(comma>=0?s.slice(comma+1).trim():'')||'کانال';
const g=s.match(/group-title="([^"]+)"/i);
group=g?.[1]||'بدون دسته';
const n=s.match(/tvg-name="([^"]+)"/i);
if(n)title=n[1];
}else if(s&&!s.startsWith('#')){
try{
const u=new URL(s,baseUrl||location.href);
if(['http:','https:'].includes(u.protocol))entries.push({title,group,url:u.href});
}catch(_){}
title='کانال';group='بدون دسته';
}
}
return entries;
}
function renderTvChannels(){
const q=$('#mcTvSearch').value.trim().toLowerCase();
const visibleEntries=privateNamesRevealed?[...tvEntries,...privateTvEntries]:tvEntries;
const filtered=visibleEntries.filter(x=>(x.title+' '+x.group).toLowerCase().includes(q));
const previous=tvChannel.value;
tvChannel.replaceChildren();
if(!filtered.length){
const empty=document.createElement('option');empty.value='';empty.textContent='کانالی پیدا نشد';tvChannel.appendChild(empty);
}else{
filtered.forEach(x=>{
const option=document.createElement('option');
option.value=String(visibleEntries.indexOf(x));
option.textContent=x.title+' · '+x.group;
tvChannel.appendChild(option);
});
if(previous&&filtered.some(x=>String(tvEntries.indexOf(x))===previous))tvChannel.value=previous;
}
playlistStatus.textContent=tvEntries.length+' کانال در فهرست؛ '+filtered.length+' نتیجه.';
}
function setPlaylist(text,base){
playlistTvEntries=parsePlaylist(text,base);
const merged=new Map();
[...builtInTvEntries,...playlistTvEntries].forEach(entry=>merged.set(entry.url,entry));
tvEntries=[...merged.values()];
renderTvChannels();
playlistStatus.textContent=playlistTvEntries.length
? '۸ کانال آماده + '+playlistTvEntries.length+' کانال واردشده؛ موارد تکراری یکی شده‌اند.'
: 'در فایل M3U کانالی پیدا نشد؛ کانال‌های آماده همچنان در فهرست هستند.';
}
renderTvChannels();
$('#mcTvPlaylist').onchange=async e=>{const f=e.target.files[0];if(!f)return;setPlaylist(await f.text(),null)};
$('#mcTvLoadUrl').onclick=async()=>{
const url=$('#mcTvPlaylistUrl').value.trim();
try{
const u=new URL(url);
const res=await fetch(u.href);
if(!res.ok)throw new Error('HTTP '+res.status);
setPlaylist(await res.text(),u.href);
}catch(e){playlistStatus.textContent='فهرست اینترنتی دریافت نشد؛ احتمالاً سرور CORS را بسته است. فایل M3U را مستقیم از گوشی بارگذاری کن.'}
};
$('#mcTvSearch').oninput=renderTvChannels;
$('#mcTvPlaySelected').onclick=()=>{
const visibleEntries=privateNamesRevealed?[...tvEntries,...privateTvEntries]:tvEntries;
const a=visibleEntries[Number(tvChannel.value)];
if(!a){setTvStatus('ابتدا یک کانال از فهرست انتخاب کن.');return}
if(a.privateId){
 if(!privateNamesRevealed){setTvStatus('ابتدا مرحله اول را تأیید کن.');return}
 selectedPrivateChannel=a.privateId;
 privateGateUnlocked=false;
 $('#mcPrivateStageTwo').classList.remove('mc-hidden');
 $('#mcPrivateSelected').textContent='کانال انتخاب‌شده: '+a.title;
 $('#mcPrivateError').textContent='برای پخش این کانال، رمز دوم را وارد کن.';
 $('#mcPrivateCodeTwo').focus();
 return;
}
$('#mcReceiverUrl').value=a.url;connectTv(a.url);
};

$('#mcCopyCaption').onclick=async()=>{try{await navigator.clipboard.writeText($('#mcCaption').value);$('#mcSocialStatus').textContent='کپشن کپی شد'}catch(e){$('#mcSocialStatus').textContent='کپی خودکار در این مرورگر مجاز نیست.'}};
})();