const test = require('node:test');
const assert = require('node:assert/strict');
const {createServer} = require('../server.js');

test('private TV requires both server-side PINs and grants only the selected channel',async()=>{
 process.env.PRIVATE_TV_FIRST_PIN='test-first-secret';
 process.env.PRIVATE_TV_SECOND_PIN='test-second-secret';
 const server=createServer();
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base=`http://127.0.0.1:${server.address().port}`;
 try{
  let r=await fetch(base+'/api/private-tv/verify-first',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({pin:'wrong'})});
  assert.equal(r.status,401);
  r=await fetch(base+'/api/private-tv/verify-first',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({pin:'test-first-secret'})});
  assert.equal(r.status,200);
  const cookie=r.headers.get('set-cookie').split(';')[0];
  r=await fetch(base+'/api/private-tv/verify-second',{method:'POST',headers:{'content-type':'application/json','cookie':cookie},body:JSON.stringify({pin:'test-second-secret',channelId:'1'})});
  assert.equal(r.status,200);
  assert.equal((await r.json()).channelId,'1');
  r=await fetch(base+'/api/private-tv/session',{headers:{cookie}});
  assert.equal((await r.json()).authorized,true);
  r=await fetch(base+'/api/private-tv/verify-second',{method:'POST',headers:{'content-type':'application/json','cookie':cookie},body:JSON.stringify({pin:'test-second-secret',channelId:'3'})});
  assert.equal(r.status,400);
 }finally{await new Promise(resolve=>server.close(resolve));delete process.env.PRIVATE_TV_FIRST_PIN;delete process.env.PRIVATE_TV_SECOND_PIN}
});
