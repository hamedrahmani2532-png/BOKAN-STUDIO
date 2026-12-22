import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';

const ROOT=path.dirname(fileURLToPath(import.meta.url));
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json','.txt':'text/plain; charset=utf-8','.xml':'application/xml; charset=utf-8','.woff2':'font/woff2'};
const sessions=new Map();
const attempts=new Map();
const SESSION_TTL=5*60*1000;
const AUTH_TTL=15*60*1000;
const MAX_ATTEMPTS=8;
const WINDOW=10*60*1000;

function safeEqual(a,b){
 if(typeof a!=='string'||typeof b!=='string')return false;
 const aa=Buffer.from(a,'utf8'),bb=Buffer.from(b,'utf8');
 return aa.length===bb.length&&crypto.timingSafeEqual(aa,bb);
}
function getCookie(req,name){
 const raw=req.headers.cookie||'';
 for(const item of raw.split(';')){
  const i=item.trim().indexOf('=');
  if(i>0&&item.trim().slice(0,i)===name)return decodeURIComponent(item.trim().slice(i+1));
 }
 return '';
}
function rateAllowed(ip){
 const now=Date.now(),entry=attempts.get(ip);
 if(!entry||now-entry.start>WINDOW){attempts.set(ip,{start:now,count:0});return true}
 return entry.count<MAX_ATTEMPTS;
}
function countAttempt(ip){const e=attempts.get(ip);if(e)e.count++}
function send(res,status,data,headers={}){
 res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers});
 res.end(JSON.stringify(data));
}
async function readJson(req){
 let body='';for await(const chunk of req){body+=chunk;if(body.length>2048)throw new Error('body-too-large')}
 try{return JSON.parse(body||'{}')}catch{return null}
}
function cookieHeader(token,req,maxAge=300){
 const secure=req.headers['x-forwarded-proto']==='https'||!!req.socket.encrypted;
 return `bokan_tv_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure?'; Secure':''}`;
}
function clearCookie(req){return cookieHeader('',req,0)}

export function createServer(){
 return http.createServer(async(req,res)=>{
  const url=new URL(req.url||'/', 'http://localhost');
  if(req.method==='GET'&&url.pathname==='/healthz')return send(res,200,{ok:true,service:'bokan-private-tv'});
  if(req.method==='POST'&&(url.pathname==='/api/private-tv/verify-first'||url.pathname==='/api/private-tv/verify-second')){
   const ip=(req.headers['x-forwarded-for']||req.socket.remoteAddress||'unknown').toString().split(',')[0].trim();
   if(!rateAllowed(ip))return send(res,429,{error:'تعداد تلاش‌ها زیاد است؛ چند دقیقه بعد دوباره امتحان کن.'});
   const body=await readJson(req).catch(()=>null);
   if(!body)return send(res,400,{error:'درخواست نامعتبر است.'});
   if(url.pathname.endsWith('verify-first')){
    const expected=process.env.PRIVATE_TV_FIRST_PIN;
    if(!expected)return send(res,503,{error:'تنظیمات دسترسی خصوصی هنوز روی سرور ثبت نشده است.'});
    if(!safeEqual(body.pin,expected)){countAttempt(ip);return send(res,401,{error:'رمز مرحله اول صحیح نیست.'})}
    const token=crypto.randomBytes(32).toString('base64url');
    sessions.set(token,{firstAt:Date.now(),authorizedChannel:null,authorizedUntil:0});
    return send(res,200,{ok:true},{'Set-Cookie':cookieHeader(token,req,300)});
   }
   const token=getCookie(req,'bokan_tv_session'),session=sessions.get(token);
   if(!token||!session||Date.now()-session.firstAt>SESSION_TTL){if(token)sessions.delete(token);return send(res,401,{error:'مهلت مرحله اول پایان یافته است؛ دوباره از ابتدا وارد شو.'},{'Set-Cookie':clearCookie(req)})}
   const expected=process.env.PRIVATE_TV_SECOND_PIN;
   if(!expected)return send(res,503,{error:'تنظیمات مرحله دوم هنوز روی سرور ثبت نشده است.'});
   if(!safeEqual(body.pin,expected)){countAttempt(ip);return send(res,401,{error:'رمز مرحله دوم صحیح نیست.'})}
   if(!['1','2'].includes(String(body.channelId)))return send(res,400,{error:'شناسه کانال معتبر نیست.'});
   session.authorizedChannel=String(body.channelId);
   session.authorizedUntil=Date.now()+AUTH_TTL;
   return send(res,200,{ok:true,channelId:session.authorizedChannel,expiresIn:AUTH_TTL/1000},{'Set-Cookie':cookieHeader(token,req,Math.ceil(AUTH_TTL/1000))});
  }
  if(req.method==='GET'&&url.pathname==='/api/private-tv/session'){
   const token=getCookie(req,'bokan_tv_session'),s=sessions.get(token);
   const active=!!(s&&s.authorizedChannel&&s.authorizedUntil>Date.now());
   return send(res,200,{authorized:active,channelId:active?s.authorizedChannel:null});
  }
  if(req.method!=='GET'&&req.method!=='HEAD')return send(res,405,{error:'Method not allowed'});
  let pathname=decodeURIComponent(url.pathname);
  if(pathname==='/')pathname='/index.html';
  const file=path.resolve(ROOT,'.'+pathname);
  if(!file.startsWith(ROOT+path.sep))return send(res,403,{error:'Forbidden'});
  fs.stat(file,(err,st)=>{
   if(err||!st.isFile())return send(res,404,{error:'Not found'});
   res.writeHead(200,{'Content-Type':MIME[path.extname(file)]||'application/octet-stream','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin'});
   if(req.method==='HEAD')return res.end();
   fs.createReadStream(file).pipe(res);
  });
 });
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const server=createServer();
 const port=Number(process.env.PORT||3000);
 server.listen(port,'0.0.0.0',()=>console.log(`BOKAN STUDIO listening on ${port}`));
}
