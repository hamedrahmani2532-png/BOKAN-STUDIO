'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, 'agent-core.js'), 'utf8');
const sandbox = { console };
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.runInNewContext(source, sandbox, { filename: 'agent-core.js' });

const core = sandbox.BokanAgentCore;
assert.ok(core, 'BokanAgentCore should be exported');

const conversational = core.understand('سلام دستیار خوبم خوبی بلدی موسیقی خوب بسازی');
assert.equal(conversational.intent, 'conversation');
assert.ok(conversational.confidence >= 0.9);
assert.match(conversational.reply, /می‌توانم/);

const directCommand = core.understand('لطفاً برام یک آهنگ خوب بساز');
assert.equal(directCommand.intent, 'create_music');

const plainGreeting = core.understand('سلام');
assert.equal(plainGreeting.intent, 'conversation');

const audioCheck = core.route('سلام صدا میاد');
assert.equal(audioCheck.route, 'chat');
assert.equal(audioCheck.invokeModel, false);
assert.match(audioCheck.reply, /آزمایش صدای دستیار/);

const ownerIntro = core.understand('من رحمانی هستم شناختی');
assert.equal(ownerIntro.intent, 'conversation');
assert.match(ownerIntro.reply, /رحمانی/);

console.log('PASS: mixed greeting + ability question routes to conversation');
console.log('PASS: explicit music creation command routes to create_music');
console.log('PASS: plain greeting routes to conversation');

const greeting = core.route('سلام دستیار خوبی؟');
assert.equal(greeting.route, 'chat');
assert.equal(greeting.invokeModel, false, 'greetings should be answered before Qwen');
assert.match(greeting.reply, /آماده‌ام/);

const abilityQuestion = core.route('سلام دستیار خوبم خوبی بلدی موسیقی خوب بسازی');
assert.equal(abilityQuestion.route, 'chat');
assert.equal(abilityQuestion.invokeModel, false);

const explicitCommand = core.route('فایل صوتی را تحلیل کن');
assert.equal(explicitCommand.route, 'command');
assert.equal(explicitCommand.invokeModel, false);

const unclear = core.route('این رو چطور بهتر کنم؟');
assert.equal(unclear.invokeModel, true);

console.log('PASS: small talk and ability questions bypass Qwen');
console.log('PASS: explicit studio commands bypass Qwen');
console.log('PASS: ambiguous questions may use Qwen for clarification');
