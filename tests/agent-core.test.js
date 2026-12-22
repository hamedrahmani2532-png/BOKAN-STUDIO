'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
require('../ai-engine/agent-core.js');
const core=globalThis.BokanAgentCore;

test('agent identifies audio analysis and file prerequisites',()=>{
 const r=core.understand('فایل را تحلیل موسیقی کن',{hasFile:false});
 assert.equal(r.intent,'analyze_audio');
 assert.ok(r.missing.some(x=>x.includes('فایل صوتی')));
});
test('agent extracts BPM and reverb controls',()=>{
 const r=core.understand('تمپو ۱۲۸ BPM و ریورب ۲۵ درصد',{hasFile:true});
 assert.equal(r.bpm,128);
 assert.equal(r.reverb,25);
});
test('agent detects wordless vocal and instrument relationships',()=>{
 const r=core.understand('یک قطعه دبکه با تحریر بی کلام و زرنا و دربوکا بساز');
 assert.equal(r.vocal,'wordless');
 assert.ok(r.roles.includes('zurna'));
 assert.ok(r.roles.includes('darbuka'));
 assert.ok(r.relationships.length>=2);
});
test('agent identifies contradictory vocal requirements',()=>{
 const r=core.understand('یک موسیقی بی کلام با تحریر وکال بساز');
 assert.ok(r.conflicts.some(x=>x.includes('تعارض')));
});
test('creative request produces three alternatives and critique',()=>{
 const r=core.understand('یک قطعه سینمایی حماسی با تحریر بی کلام بساز');
 assert.equal(r.options.length,3);
 assert.ok(r.critique.length>0);
 assert.match(core.format(r),/سه معماری پیشنهادی/);
});
test('unknown request returns a useful creative brief without claiming generation',()=>{
 const r=core.understand('برای این ایده چه ساختاری پیشنهاد می‌کنی؟');
 const out=core.format(r);
 assert.match(out,/مرز اجرایی/);
 assert.match(out,/تولید کامل موسیقی/);
});


test('agent treats owner introduction as conversation, not music design',()=>{
 const r=core.understand('من رحمانی هستم مالک تو');
 assert.equal(r.intent,'conversation');
 assert.match(r.reply,/مالک|معرفی|خوش آمدید/);
 assert.doesNotMatch(core.format(r),/سه معماری پیشنهادی/);
});
test('greetings and thanks do not become creative briefs',()=>{
 assert.equal(core.understand('سلام').intent,'conversation');
 assert.equal(core.understand('ممنون').intent,'conversation');
});
test('ambiguous ordinary statement asks for clarification instead of inventing music',()=>{
 const r=core.understand('امروز می‌خواهم درباره یک موضوع صحبت کنم');
 assert.equal(r.intent,'conversation');
 assert.match(r.reply,/منظورت|درخواست/);
});
test('explicit music structure request remains a creative brief',()=>{
 const r=core.understand('برای این ایده چه ساختاری پیشنهاد می‌کنی؟');
 assert.equal(r.intent,'creative_brief');
 assert.equal(r.options.length,3);
});

test('owner introduction is recognized with punctuation and a greeting prefix',()=>{
 for(const phrase of ['من رحمانی هستم، مالک تو','سلام، من رحمانی هستم مالک تو','من مالک این استودیو هستم','اینجانب رحمانی مدیر بوکان استودیو هستم','من رحمانی هستم']){
  const r=core.understand(phrase);
  assert.equal(r.intent,'conversation',phrase);
  assert.match(r.reply,/مالک BOKAN STUDIO/);
 }
});
test('ordinary introduction without an owner claim stays conversational',()=>{
 const r=core.understand('من رحمانی هستم');
 assert.equal(r.intent,'conversation');
 assert.doesNotMatch(r.reply,/معماری|آهنگ/);
});
test('owner conversation never creates a music architecture even when the model is active',()=>{
 const r=core.understand('من رحمانی هستم مالک تو');
 assert.equal(r.options.length,0);
 assert.equal(r.needsFile,false);
});


test('audio-aware agent reports measured mono buffer metrics',()=>{
 const sampleRate=11025,length=8192,data=new Float32Array(length);
 for(let i=0;i<length;i++)data[i]=.25*Math.sin(2*Math.PI*440*i/sampleRate);
 const buffer={sampleRate,length,duration:length/sampleRate,numberOfChannels:1,getChannelData:()=>data};
 const r=core.understand('این فایل را تحلیل کن',{hasFile:true,buffer});
 assert.ok(r.audio);
 assert.equal(r.audio.sampleRate,sampleRate);
 assert.ok(r.audio.rmsDb<0&&r.audio.rmsDb>-30);
 assert.ok(r.audio.centroidHz>300&&r.audio.centroidHz<600);
 assert.ok(Number.isFinite(r.audio.dynamicRangeDb));
 assert.match(core.format(r),/شواهد اندازه‌گیری‌شده از فایل/);
});
test('audio-aware agent reports stereo correlation for stereo audio',()=>{
 const sampleRate=11025,length=8192,left=new Float32Array(length),right=new Float32Array(length);
 for(let i=0;i<length;i++){left[i]=.2*Math.sin(2*Math.PI*220*i/sampleRate);right[i]=left[i]}
 const buffer={sampleRate,length,duration:length/sampleRate,numberOfChannels:2,getChannelData:c=>c?right:left};
 const r=core.understand('فایل را تحلیل کن',{hasFile:true,buffer});
 assert.equal(r.audio.stereoCorrelation,1);
});


test('greeting with a direct complaint still receives a natural conversational reply',()=>{
 for(const phrase of ['سلام خوبی جوابی نداری بدی','سلام، خوبی؟ چرا جواب نمیدی؟','درود خوبی جواب بده']){
  const r=core.route(phrase);
  assert.equal(r.route,'chat',phrase);
  assert.equal(r.invokeModel,false,phrase);
  assert.match(r.reply,/سلام|آماده‌ام/);
 }
});
