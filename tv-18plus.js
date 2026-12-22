(()=>{'use strict';
if(window.__bokanTv18Plus)return;window.__bokanTv18Plus=true;
const adultChannels=[
{title:'AdultIPTV · Latina (18+)',group:'مثبت ۱۸',url:'https://cdn.adultiptv.net/latina.m3u8'},
{title:'AdultIPTV · Live Cams (18+)',group:'مثبت ۱۸',url:'https://cdn.adultiptv.net/livecams.m3u8'}
];
const $=s=>document.querySelector(s);
const channelSelect=$('#mcTvChannel');
if(!channelSelect)return;
const baseTotal=[...channelSelect.options].filter(o=>o.value!=='').length;
const search=$('#mcTvSearch');
const status=$('#mcPlaylistStatus');
const help=[...document.querySelectorAll('.media-center .mc-help')].find(el=>el.textContent.includes('کانال‌های آماده'));
if(help)help.textContent='کانال‌های آماده: آی‌فیلم فارسی، ایران اینترنشنال، GEM Food، یورتایم و دو کانال گروه «مثبت ۱۸» (فقط برای بزرگسالان)؛ برای هرکدام گزینه‌های منبع جداگانه در فهرست انتخاب کانال قرار دارد.';
const prefix='bokan-adult-';
let busy=false;
const playBtn=$('#mcTvPlaySelected');
const originalPlay=playBtn?playBtn.onclick:null;
if(playBtn){
playBtn.onclick=function(e){
const value=channelSelect.value;
if(value&&value.startsWith(prefix)){
const entry=adultChannels[Number(value.slice(prefix.length))];
if(entry){const input=$('#mcReceiverUrl');if(input)input.value=entry.url;const connect=$('#mcTvConnect');if(connect)connect.click();return;}
}
if(originalPlay)return originalPlay.call(this,e);
};
}
const fa='۰۱۲۳۴۵۶۷۸۹';
const toEn=s=>String(s).replace(/[۰-۹]/g,d=>fa.indexOf(d));
const toFa=s=>String(s).replace(/[0-9]/g,d=>fa[Number(d)]);
function updateStatus(){
if(!status)return;
const text=status.textContent||'';
const prepared=text.match(/^([0-9۰-۹]+) کانال آماده \+ ([0-9۰-۹]+) کانال واردشده؛/);
if(prepared){
status.textContent=toFa(baseTotal+adultChannels.length)+' کانال آماده + '+prepared[2]+' کانال واردشده؛ موارد تکراری یکی شده‌اند.';
return;
}
const listed=text.match(/^([0-9۰-۹]+) کانال در فهرست؛ ([0-9۰-۹]+) نتیجه\./);
if(listed){
const q=(search?.value||'').trim().toLowerCase();
const adultMatches=adultChannels.filter(x=>(x.title+' '+x.group).toLowerCase().includes(q)).length;
const baseResults=[...channelSelect.options].filter(o=>o.value!==''&&!o.value.startsWith(prefix)).length;
status.textContent=(baseTotal+adultChannels.length)+' کانال در فهرست؛ '+(baseResults+adultMatches)+' نتیجه.';
}
}
function addAdultOptions(){
if(busy)return;busy=true;
try{
const q=(search?.value||'').trim().toLowerCase();
const wanted=adultChannels.map((x,i)=>({x,i})).filter(({x})=>(x.title+' '+x.group).toLowerCase().includes(q));
const previous=channelSelect.value;
const existing=new Set([...channelSelect.options].map(o=>o.value));
[...channelSelect.options].forEach(o=>{if(o.value.startsWith(prefix)&&!wanted.some(({i})=>prefix+i===o.value))o.remove();});
if(wanted.length)[...channelSelect.options].forEach(o=>{if(o.value===''&&o.textContent==='کانالی پیدا نشد')o.remove();});
wanted.forEach(({x,i})=>{
const value=prefix+i;
if(!existing.has(value)){
const option=document.createElement('option');
option.value=value;option.textContent=x.title+' · '+x.group;
channelSelect.appendChild(option);
}
});
if(previous&&[...channelSelect.options].some(o=>o.value===previous))channelSelect.value=previous;
updateStatus();
}finally{busy=false;if(observer)observer.takeRecords();}
}
const observer=new MutationObserver(()=>{if(!busy)addAdultOptions();});
observer.observe(channelSelect,{childList:true});
if(search)search.addEventListener('input',()=>setTimeout(addAdultOptions,0));
addAdultOptions();
})();
