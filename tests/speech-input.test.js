'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../ai-engine/speech-input-core.js'),'utf8');
const sandbox={window:{}};vm.runInNewContext(source,sandbox);
const create=sandbox.window.BokanSpeechInputCore.createTranscriptBuffer;

function result(transcript,isFinal){return {0:{transcript},isFinal}}
const buffer=create();
let view=buffer.update({resultIndex:0,results:[result('سلام',false)]});
assert.equal(view.finalText,'');
assert.equal(view.interimText,'سلام');
view=buffer.update({resultIndex:0,results:[result('سلام حامد',true)]});
assert.equal(view.finalText,'سلام حامد');
view=buffer.update({resultIndex:0,results:[result('سلام حامد',true)]});
assert.equal(view.finalText,'سلام حامد','repeated Chrome result at same index must replace, not append');
buffer.commitSession();
view=buffer.update({resultIndex:0,results:[result('خوبی؟',true)]});
assert.equal(view.finalText,'خوبی؟');
buffer.commitSession();
assert.equal(buffer.getText(),'سلام حامد خوبی؟');
assert.equal(buffer.finish(),'سلام حامد خوبی؟');
assert.equal(buffer.finish(),'','a transcript can only be submitted once');

buffer.reset();
buffer.update({results:[result('یک جمله',true)]});
buffer.commitSession();
buffer.update({results:[result('یک جمله',true)]});
buffer.commitSession();
assert.equal(buffer.getText(),'یک جمله','identical adjacent final segment across a restarted session is deduplicated');
console.log('PASS: interim text is previewed but not committed');
console.log('PASS: only isFinal results enter the transcript');
console.log('PASS: repeated Chrome result indexes do not duplicate text');
console.log('PASS: adjacent duplicate final segments across restarts are deduplicated');
console.log('PASS: final transcript is submitted at most once');

const client=fs.readFileSync(require('node:path').join(__dirname,'../ai-engine/client.js'),'utf8');
const html=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const sw=fs.readFileSync(require('node:path').join(__dirname,'../sw.js'),'utf8');
assert.match(client,/agentRecognition\.continuous=true/);
assert.match(client,/agentRecognition\.interimResults=true/);
assert.match(client,/agentTranscript\?\.finish\?\.\(\)/);
assert.ok(html.indexOf('ai-engine/speech-input-core.js')<html.indexOf('ai-engine/client.js'),'transcript helper must load before client');
assert.ok(sw.includes("'./ai-engine/speech-input-core.js'"),'service worker must precache transcript helper');
console.log('PASS: continuous/interim recognition is wired and helper is loaded/cached');

assert.match(client,/agentStopFinalizeTimer=window\.setTimeout\(\(\)=>\{agentStopFinalizeTimer=null;if\(!agentSpeechFinalized\)submitAgentTranscript\(\)\},1200\)/);
assert.match(client,/try\{await agentRun\(transcript\)\}/);
console.log('PASS: stopping speech auto-submits even if recognition onend is delayed');

assert.match(client,/function scheduleAgentSpeechAutoSubmit\(\)/);
assert.match(client,/\},1700\)/);
assert.match(client,/if\(view\.finalText\)\{agentRestartAttempts=0;scheduleAgentSpeechAutoSubmit\(\)\}/);
console.log('PASS: final speech is automatically submitted after 1.7 seconds of silence');
