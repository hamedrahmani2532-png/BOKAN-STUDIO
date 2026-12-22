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

console.log('PASS: mixed greeting + ability question routes to conversation');
console.log('PASS: explicit music creation command routes to create_music');
console.log('PASS: plain greeting routes to conversation');
