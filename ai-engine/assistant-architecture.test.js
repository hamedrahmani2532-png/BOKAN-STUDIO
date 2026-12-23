'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const A=require('./assistant-architecture.js');
test('router separates greeting, studio command and music design',()=>{
 assert.equal(A.route('سلام').type,'conversation');
 assert.equal(A.route('فایل را پخش کن').type,'studio_command');
 assert.equal(A.route('یک ملودی بساز').type,'music_design');
 assert.equal(A.route('آهنگ‌ساز رو باز کن').action,'open_composer');
 assert.equal(A.route('بریم تو آهنگ‌ساز').action,'open_composer');
 assert.equal(A.route('کتابخانه رو باز کن').action,'open_library');
 assert.equal(A.route('برو به پروژه‌ها').action,'open_projects');
 assert.equal(A.route('چرا پاسخ تکراری است؟').type,'conversation');
});
test('compact context excludes raw audio and limits fields',()=>{
 const c=A.buildContext({fileName:'song.wav',duration:12,sampleRate:48000,channels:2,language:'fa-IR',effects:['reverb'],buffer:{secret:true}});
 assert.deepEqual(Object.keys(c),['activeFileName','activeFileDuration','activeFileSampleRate','activeFileChannels','language','activeEffects']);
 assert.equal('buffer' in c,false);
});
test('model output must be strict JSON with reply and allowlisted action',()=>{
 assert.deepEqual(A.parseModelJSON('{"reply":"آماده‌ام","action":null}'),{reply:'آماده‌ام',action:null});
 assert.throws(()=>A.parseModelJSON('سلام'),/JSON/);
 assert.throws(()=>A.parseModelJSON('{"reply":"x","action":{"name":"run_js","params":{}}}'),/فهرست مجاز/);
});
test('speech input submits final transcript once and ignores interim text',()=>{
 class FakeRecognition{start(){}stop(){this.onend?.()}abort(){}}
 let received=[];
 const speech=A.createSpeechInput(x=>received.push(x),{Recognition:FakeRecognition});
 speech.start();
 speech.recognition.onresult({resultIndex:0,results:[{isFinal:false,0:{transcript:'سلام'}}]});
 speech.recognition.onresult({resultIndex:0,results:[{isFinal:true,0:{transcript:'سلام بوکان'}}]});
 speech.stop();
 assert.deepEqual(received,['سلام بوکان']);
});
test('speech output requires unlock and uses browser TTS',()=>{
 const calls=[];
 class FakeUtterance{constructor(text){this.text=text}}
 const synth={cancel(){calls.push('cancel')},resume(){},speak(u){calls.push(u.text)}};
 const voice=A.createSpeechOutput({synth,Utterance:FakeUtterance});
 assert.throws(()=>voice.speak('test'),/دکمه/);
 voice.unlock();voice.speak('test');
 assert.deepEqual(calls,['cancel','test']);
});