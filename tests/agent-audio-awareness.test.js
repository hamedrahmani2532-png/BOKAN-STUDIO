'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
require('../ai-engine/agent-core.js');
const core=globalThis.BokanAgentCore;
test('agent measures a real audio buffer and exposes QC evidence',()=>{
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
test('agent reports stereo correlation for stereo audio',()=>{
 const sampleRate=11025,length=8192,left=new Float32Array(length),right=new Float32Array(length);
 for(let i=0;i<length;i++){left[i]=.2*Math.sin(2*Math.PI*220*i/sampleRate);right[i]=left[i]}
 const buffer={sampleRate,length,duration:length/sampleRate,numberOfChannels:2,getChannelData:c=>c?right:left};
 const r=core.understand('فایل را تحلیل کن',{hasFile:true,buffer});
 assert.equal(r.audio.stereoCorrelation,1);
});
