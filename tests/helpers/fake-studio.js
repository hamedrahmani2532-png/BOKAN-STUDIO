// SIMULATED harness: real assistant scripts, fake DOM, fake WebLLM engine and fake tokenizer.
'use strict';
// Runs the real assistant scripts against a minimal fake DOM and a fake WebLLM engine.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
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

// Real client + real brain; only the WebLLM engine is faked (1 token per 2 characters).
async function studio(reply, { ready = true, store } = {}) {
  const requests = [];
  class Worker { constructor() { Object.assign(this, element()); } terminate() {} }
  const webllm = {
    prebuiltAppConfig: { model_list: [{ model_id: 'Qwen3-1.7B-q4f32_1-MLC' }] },
    CreateWebWorkerMLCEngine: async () => ({
      tokenize: async (text) => { if (webllm.tokenizerBroken) throw Error('no tokenizer'); return new Array(Math.ceil(text.length / 2)); },
      chat: { completions: { create: async (request) => { requests.push(request); if (webllm.hold) await webllm.hold; if (webllm.overflowOnce) { webllm.overflowOnce = false; throw Error('Prompt tokens exceed context window size'); } return { choices: [{ finish_reason: webllm.finish || 'stop', message: { content: reply(requests.length) } }] }; } } },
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

module.exports={assert,fs,path,vm,root,read,tick,element,sandbox,client,offline,studio};
