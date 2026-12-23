'use strict';
// Runs the real assistant scripts against a minimal fake DOM and a fake WebLLM engine.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const tick = () => new Promise((r) => setTimeout(r, 15));

function element() {
  const listeners = {};
  return {
    value: '', textContent: '', checked: false, disabled: false, dataset: {}, children: [], clicks: 0,
    classList: { toggle() {} }, listeners,
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    removeEventListener(type, fn) { listeners[type] = (listeners[type] || []).filter((x) => x !== fn); },
    dispatchEvent() {}, setAttribute() {}, scrollIntoView() {}, focus() {},
    appendChild(child) { this.children.push(child); }, click() { this.clicks++; },
  };
}

function sandbox(extra = {}) {
  const elements = new Map(), store = new Map();
  const $ = (id) => { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); };
  const context = {
    console, setTimeout, clearTimeout, URL, Event: class Event {},
    document: { getElementById: $, createElement: element, querySelector: (s) => $(s), querySelectorAll: () => [], body: element() },
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) },
    navigator: {}, location: { hostname: 'localhost' }, ...extra,
  };
  context.window = context;
  context.isSecureContext = true;
  vm.createContext(context);
  const load = (file, transform = (s) => s) => vm.runInContext(transform(read(file)), context, { filename: file });
  return { context, $, load };
}

function client(brain) {
  const box = sandbox({ BokanLocalBrain: brain });
  for (const f of ['ai-engine/assistant-architecture.js', 'ai-engine/agent-core.js', 'ai-engine/client.js']) box.load(f);
  box.log = () => box.$('mobileAgentLog').children.map((c) => [c.className.replace('agent-message ', ''), c.textContent]);
  box.run = (text) => box.context.BokanMobileAgent.run(text);
  return box;
}
const offline = { isReady: () => false, interpret: () => { throw Error('model must not be called'); } };

test('direct commands run without the model', async () => {
  const box = client(offline);
  for (const command of ['آهنگ‌ساز را باز کن', 'باز کن آهنگ‌ساز را', 'کتابخانه را باز کن', 'ریورب را روی ۲۰ درصد تنظیم کن', 'افکت‌ها را بازنشانی کن', 'راهنما', 'وضعیت فایل فعلی را بگو', 'فایل را انتخاب کن', 'افکت‌شناسی فایل', 'تحلیل آواشناسی']) await box.run(command);
  assert.equal(box.$('[data-page="composer"]').clicks, 2);
  assert.equal(box.$('[data-page="library"]').clicks, 1);
  assert.equal(box.$('mobileResetFx').clicks, 1);
  assert.equal(box.$('mobileAudioFile').clicks, 1);
  assert.ok(box.log().every(([, text]) => !text.includes('فعال‌سازی مغز هوشمند')), JSON.stringify(box.log()));
  assert.ok(box.log().some(([, text]) => text.includes('ریورب روی 20 درصد')));
});

test('every quick command button works without the model', async () => {
  const commands = [...read('index.html').matchAll(/data-agent-command="([^"]+)"/g)].map((m) => m[1]);
  for (const command of commands) {
    const box = client(offline);
    await box.run(command);
    assert.ok(box.log().every(([, text]) => !text.includes('فعال‌سازی مغز هوشمند')), command);
    assert.equal(box.context.BokanAssistantArchitecture.route(command).type, 'studio_command', command);
  }
});

test('questions are not mistaken for commands', () => {
  const box = client(offline);
  const route = box.context.BokanAssistantArchitecture.route;
  for (const q of ['چرا پخش کن کار نمی‌کند؟', 'ریورب چیست', 'راهنما درباره مقام حجاز بده', 'تحلیل فایل یعنی چه', 'یک پخش کننده خوب معرفی کن', 'قبل از اینکه پخش کنم نظرت را بگو', 'یک آهنگ شاد پخش کن', 'رندر کنم بهتر است یا نه', 'درباره تحلیل صداها بگو']) assert.equal(route(q).type, 'conversation', q);
});

test('a ready model answer is shown, and a typed command quoted by the assistant is not dropped', async () => {
  const box = client({ isReady: () => true, interpret: async () => ({ route: 'chat', reply: 'بعد بنویس: ریورب را روی ۱۰ درصد تنظیم کن' }) });
  await box.run('مقام حجاز را توضیح بده');
  await box.run('ریورب را روی ۱۰ درصد تنظیم کن');
  assert.deepEqual(box.log()[1], ['agent-system', 'بعد بنویس: ریورب را روی ۱۰ درصد تنظیم کن']);
  assert.ok(box.log().some(([, text]) => text.includes('ریورب روی 10 درصد')));
});

test('messages sent while busy are processed once, in order', async () => {
  const seen = [], waiting = [];
  const box = client({ isReady: () => true, interpret: (message) => { seen.push(message); return new Promise((r) => waiting.push(() => r({ route: 'chat', reply: 'پاسخ ' + seen.length }))); } });
  const submit = async (text) => {
    box.$('mobileAgentInput').value = text;
    for (const fn of box.$('mobileAgentForm').listeners.submit) fn({ preventDefault() {}, stopPropagation() {} });
    await tick();
  };
  await submit('سؤال اول'); await submit('سؤال دوم'); await submit('سؤال سوم');
  waiting[0](); await tick();
  await submit('سؤال چهارم');
  for (let i = 1; i < 4; i++) { waiting[i](); await tick(); }
  assert.deepEqual(seen, ['سؤال اول', 'سؤال دوم', 'سؤال سوم', 'سؤال چهارم']);
  assert.deepEqual(box.log().filter(([k]) => k === 'agent-system').map(([, t]) => t), ['پاسخ 1', 'پاسخ 2', 'پاسخ 3', 'پاسخ 4']);
});

// Real client + real brain; only the WebLLM engine is faked (1 token per 2 characters).
async function studio(reply, { ready = true, store } = {}) {
  const requests = [];
  class Worker { constructor() { Object.assign(this, element()); } terminate() {} }
  const webllm = {
    prebuiltAppConfig: { model_list: [{ model_id: 'Qwen3-1.7B-q4f32_1-MLC' }] },
    CreateWebWorkerMLCEngine: async () => ({
      tokenize: async (text) => new Array(Math.ceil(text.length / 2)),
      chat: { completions: { create: async (request) => { requests.push(request); return { choices: [{ message: { content: reply(requests.length) } }] }; } } },
    }),
  };
  const box = sandbox({ Worker, __webllm: webllm, Event: class Event {}, navigator: { gpu: { requestAdapter: async () => ({ features: new Set() }) } } });
  if (store) box.context.localStorage = store;
  box.load('ai-engine/assistant-architecture.js');
  box.load('ai-engine/agent-core.js');
  box.load('ai-engine/local-brain.js', (s) => s.replace("await import('https://esm.run/@mlc-ai/web-llm@0.2.89')", 'window.__webllm'));
  box.load('ai-engine/client.js');
  if (ready) await box.context.BokanLocalBrain.initialize();
  box.run = (text) => box.context.BokanMobileAgent.run(text);
  box.last = () => box.$('mobileAgentLog').children.at(-1).textContent;
  box.past = () => requests.at(-1).messages.slice(1, -1).map((m) => m.content);
  box.requests = requests;
  return box;
}
const json = (reply, action = null) => JSON.stringify({ reply, action });

test('the model receives earlier chat turns and executed commands with their results', async () => {
  const box = await studio((n) => json('پاسخ ' + n));
  await box.run('یک تنظیم برای آهنگ حجاز پیشنهاد بده');
  await box.run('ریورب را روی ۲۰ درصد تنظیم کن');
  await box.run('درباره همان تنظیم بیشتر بگو');
  const past = box.past();
  assert.equal(past.length, 4);
  assert.match(past[0], /حجاز/);
  assert.match(past[1], /پاسخ 1/);
  assert.match(past[3], /گزارش فرمان.*ریورب روی 20 درصد/);
});

test('history stays within the token budget, drops oldest whole turns, never cuts the current message', async () => {
  const box = await studio(() => json('ج'.repeat(300)));
  for (let i = 1; i <= 8; i++) await box.run('سؤال شماره ' + i + ' ' + 'ب'.repeat(100));
  const past = box.past();
  assert.ok(past.length >= 2 && past.length < 14 && past.length % 2 === 0, String(past.length));
  assert.ok(past.reduce((n, t) => n + Math.ceil(t.length / 2) + 8, 0) <= 900);
  assert.match(past.at(-2), /شماره 7/);
  assert.ok(!past.some((t) => t.includes('شماره 1 ')));
  const long = 'کلمه '.repeat(300).trim();
  await box.run(long);
  assert.ok(box.requests.at(-1).messages.at(-1).content.includes(long));
  const before = box.requests.length;
  await box.run('ا'.repeat(9000));
  assert.equal(box.requests.length, before);
  assert.match(box.last(), /خیلی بلند/);
});

test('a very long latest answer is shortened and marked instead of erasing memory', async () => {
  const box = await studio((n) => json(n === 1 ? 'د'.repeat(1800) : 'باشه'));
  await box.run('توضیح کامل بده');
  await box.run('همان را خلاصه کن');
  assert.equal(box.past().length, 2);
  assert.match(box.past()[1], /ادامه حذف شد/);
});

test('"do it again" repeats the last command, even without the model', async () => {
  const box = await studio(() => json('x'), { ready: false });
  await box.run('آهنگ‌ساز را باز کن');
  await box.run('دوباره انجامش بده');
  assert.equal(box.$('[data-page="composer"]').clicks, 2);
});

test('a model action that is rejected is not presented as done', async () => {
  const box = await studio(() => json('انجام شد', { name: 'set_reverb', params: { value: 30 } }));
  await box.run('کمی بیشترش کن');
  assert.match(box.last(), /هیچ فرمانی اجرا نشد/);
  assert.equal(box.$('fxReverb').value, '');
});

test('history survives a reload and the clear button really removes it', async () => {
  const data = new Map();
  const store = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k) };
  await (await studio(() => json('یادم ماند'), { store })).run('اسم قطعه من سپیده است');
  const box = await studio(() => json('باشه'), { store });
  await box.run('اسم قطعه چه بود');
  assert.match(box.past()[0], /سپیده/);
  for (const fn of box.$('agentClearHistory').listeners.click) fn();
  assert.equal(data.size, 0);
  await box.run('اسم قطعه چه بود');
  assert.equal(box.past().length, 0);
});

async function brain(outputs, timers = {}) {
  const workers = [], requests = [];
  class Worker extends Object {
    constructor() { super(); const e = element(); Object.assign(this, e); this.terminated = false; workers.push(this); }
    terminate() { this.terminated = true; }
  }
  const webllm = {
    prebuiltAppConfig: { model_list: [{ model_id: 'Qwen3-1.7B-q4f32_1-MLC' }] },
    CreateWebWorkerMLCEngine: async () => ({ chat: { completions: { create: (request) => {
      requests.push(request);
      const next = outputs.shift();
      return next === null ? new Promise(() => {}) : Promise.resolve({ choices: [{ message: { content: next } }] });
    } } } }),
  };
  const box = sandbox({ Worker, __webllm: webllm, navigator: { gpu: { requestAdapter: async () => ({ features: new Set() }) } }, ...timers });
  box.load('ai-engine/assistant-architecture.js');
  box.load('ai-engine/local-brain.js', (s) => s.replace("await import('https://esm.run/@mlc-ai/web-llm@0.2.89')", 'window.__webllm'));
  const api = box.context.BokanLocalBrain;
  assert.equal(api.isReady(), false);
  await api.initialize();
  assert.equal(api.isReady(), true);
  return { api, workers, requests, box };
}

test('imperfect model output still yields the real reply, never an invented action', async () => {
  const { api, requests } = await brain([
    '```json\n{"reply":"الف","action":null}\n```',
    'حتماً. {"reply":"ب","action":{"name":"delete_all"}}',
    '{"reply":"پاسخ ناتمام',
    'متن ساده',
    '{"action":',
  ]);
  for (const expected of ['الف', 'ب', 'پاسخ ناتمام', 'متن ساده']) {
    const result = await api.interpret('سؤال');
    assert.equal(result.route, 'chat');
    assert.equal(result.reply, expected);
  }
  await assert.rejects(api.interpret('سؤال'));
  assert.equal(requests[0].messages.length, 2);
});

test('a Worker crash after loading clears isReady', async () => {
  const { api, workers } = await brain([null]);
  const pending = api.interpret('سؤال');
  await tick();
  for (const fn of workers[0].listeners.error) fn({ message: 'crash' });
  await assert.rejects(pending, /Worker/);
  assert.equal(api.isReady(), false);
  assert.equal(workers[0].terminated, true);
});

test('a hung reply times out instead of locking the chat', async () => {
  const fast = (fn, ms) => setTimeout(fn, ms === 180000 ? 5 : ms);
  const { api } = await brain([null], { setTimeout: fast });
  await assert.rejects(api.interpret('سؤال'), /۳ دقیقه/);
  assert.equal(api.isReady(), false);
});

test('service worker update keeps downloaded model caches', async () => {
  const deleted = [], handlers = {};
  let done;
  vm.runInNewContext(read('sw.js'), {
    URL, location: { origin: 'https://x' },
    self: { addEventListener: (t, fn) => { handlers[t] = fn; }, skipWaiting() {}, clients: { claim() {} } },
    caches: { keys: async () => ['bokan-studio-v1', 'webllm/model', 'webllm/config', 'webllm/wasm', 'transformers-cache'], delete: async (k) => deleted.push(k) },
  });
  handlers.activate({ waitUntil: (p) => { done = p; } });
  await done;
  assert.deepEqual(deleted, ['bokan-studio-v1']);
});
