'use strict';
// SIMULATED: no real model, tokenizer, speech engine or device is involved.
const test = require('node:test');
const {assert,tick,studio}=require('./helpers/fake-studio.js');
const json=(reply,action=null)=>JSON.stringify({reply,action});
const clear=(box)=>{for(const fn of box.$('agentClearHistory').listeners.click)fn()};
const texts=(box)=>box.$('mobileAgentLog').children.map((c)=>c.textContent);

test('a failed command is recorded as failed and not repeated', async () => {
  const box=await studio(()=>json('x'),{ready:false});
  await box.run('پردازش را اجرا کن');
  assert.equal(box.context.BokanLocalBrain.lastCommand().ok,false);
  await box.run('دوباره انجامش بده');
  assert.match(box.last(),/موفق نبود/);
});

test('settings-changing commands are never repeated; safe successful ones are', async () => {
  const box=await studio(()=>json('x'),{ready:false});
  await box.run('افکت‌ها را بازنشانی کن'); await box.run('دوباره انجامش بده');
  assert.equal(box.$('mobileResetFx').clicks,1);
  assert.match(box.last(),/خودکار تکرار نمی‌شود/);
  await box.run('آهنگ‌ساز را باز کن'); await box.run('دوباره انجامش بده');
  assert.equal(box.$('[data-page="composer"]').clicks,2);
});

test('cut and over-long replies are marked incomplete', async () => {
  for (const output of ['{"reply":"وسط جمله', json('پ'.repeat(2500))]) {
    const box=await studio(()=>output);
    await box.run('توضیح بده');
    assert.match(box.last(),/^⚠️ پاسخ ناقص است/);
  }
});

test('finish_reason length marks a well-formed reply incomplete', async () => {
  const box=await studio(()=>json('x'));
  box.context.__webllm.finish='length';
  await box.run('توضیح بده');
  assert.match(box.last(),/^⚠️ پاسخ ناقص است/);
});

test('tokenizer failure is announced as an estimate', async () => {
  const box=await studio(()=>json('x'));
  box.context.__webllm.tokenizerBroken=true;
  await box.run('سلام دوست من، حجاز چیست');
  assert.ok(texts(box).some((t)=>t.includes('تخمین کاراکتری')));
});

test('dropped history and a retry without history are announced', async () => {
  const box=await studio(()=>json('ج'.repeat(400)));
  for(let i=0;i<6;i++)await box.run('مرحله '+i+' '+'تنظیم '.repeat(60));
  assert.ok(texts(box).some((t)=>t.includes('نوبت قدیمی در این پاسخ لحاظ نشد')));
  box.context.__webllm.overflowOnce=true;
  await box.run('ادامه بده');
  assert.ok(texts(box).some((t)=>t.includes('بدون تاریخچه اجرا شد')));
});

test('clearing while a reply is pending drops the reply, the queue and speech', async () => {
  const box=await studio(()=>json('پاسخ دیرهنگام'));
  let release,cancelled=0;
  box.context.__webllm.hold=new Promise((r)=>{release=r});
  box.context.speechSynthesis={cancel(){cancelled++},resume(){},speak(){},getVoices:()=>[]};
  const first=box.run('سؤال اول'); await box.run('سؤال دوم'); await tick();
  clear(box);
  release(); await first; await tick();
  assert.ok(cancelled>0,'speech cancelled');
  assert.equal(box.requests.length,1,'queued message never sent');
  assert.ok(!texts(box).some((t)=>t.includes('دیرهنگام')));
  assert.equal(box.context.localStorage.getItem('bokan.assistant.conversation.v2'),null);
});

test('a failed delete shows the real error and no success message', async () => {
  const data=new Map();
  const store={getItem:(k)=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:()=>{throw Error('SecurityError')}};
  const box=await studio(()=>json('x'),{store});
  await box.run('اسم من حامد است');
  clear(box);
  assert.match(box.last(),/ناموفق بود: SecurityError/);
  assert.notEqual(box.$('agentVoiceStatus').textContent,'گفتگوی ذخیره‌شده پاک شد.');
});
