'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(root, p));

test('all JS element IDs exist in HTML and are unique', () => {
  const appJs = read('app.js');
  const workJs = read('pro/workspace.js');
  const html = read('index.html');
  const htmlIds = [...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
  const set = new Set(htmlIds);
  const appIds = [...appJs.matchAll(/\$\('#([A-Za-z0-9_-]+)'\)/g)].map((m) => m[1]);
  const workIds = [...workJs.matchAll(/\$\('([A-Za-z0-9_-]+)'\)/g)].map((m) => m[1]);
  assert.ok(workIds.length > 30);
  const missing = [...new Set([...appIds, ...workIds])].filter((id) => !set.has(id));
  const duplicates = htmlIds.filter((id, i) => htmlIds.indexOf(id) !== i);
  assert.deepEqual(missing, []);
  assert.deepEqual(duplicates, []);
});

test('scripts load core.js before app.js, then snow.js', () => {
  const html = read('index.html');
  const coreAt = html.indexOf('<script src="core.js"></script>');
  const appAt = html.indexOf('<script src="app.js"></script>');
  const snowAt = html.indexOf('<script src="snow.js"></script>');
  assert.ok(coreAt > -1 && appAt > -1 && snowAt > -1);
  assert.ok(coreAt < appAt && appAt < snowAt);
  for (const f of ['pro/model.js', 'pro/wav.js', 'pro/dsp.js', 'pro/analysis.js', 'pro/sequencer.js', 'pro/mixer.js', 'pro/store.js', 'pro/recorder.js', 'pro/workspace.js', 'pro/pro.css', 'pro/gate-worklet.js']) {
    assert.ok(exists(f), 'missing ' + f);
  }
  assert.ok(html.includes('pro/workspace.js'));
  assert.ok(html.includes('pro/pro.css'));
  assert.ok(exists('ARCHITECTURE.md'));
});

test('navigation targets and page sections match', () => {
  const html = read('index.html');
  const js = read('app.js');
  const pageOrder = js.match(/const pageOrder=\[([^\]]+)\]/)[1].split(',').map((s) => s.replace(/['\s]/g, ''));
  assert.ok(pageOrder.includes('pro'));
  for (const page of pageOrder) {
    assert.ok(html.includes(`id="page-${page}"`), `missing page-${page}`);
  }
  for (const m of html.matchAll(/data-(?:page|go|book-page)="([^"]+)"/g)) {
    assert.ok(pageOrder.includes(m[1]), `unknown page target: ${m[1]}`);
  }
  assert.ok(html.includes('data-page="pro"'));
});

test('all local asset references are relative for /BOKAN-STUDIO/ hosting', () => {
  const html = read('index.html');
  for (const m of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    const value = m[1];
    assert.ok(!value.startsWith('/'), `absolute path is not allowed: ${value}`);
    const approvedExternal = new Set(['https://huggingface.co/mehdi-hf/tiny-ava']);
    assert.ok(!/^https?:\/\//.test(value) || approvedExternal.has(value), `unexpected external reference: ${value}`);
    if (!value.startsWith('#') && !approvedExternal.has(value)) assert.ok(exists(value), `missing file: ${value}`);
  }
  assert.ok(!read('sitemap.xml').includes('YOUR-DOMAIN'));
  assert.ok(read('sitemap.xml').includes('https://hamedrahmani2532-png.github.io/BOKAN-STUDIO/'));
});


test('assistant uses browser speech synthesis after a user gesture',()=>{
  const client=read('ai-engine/client.js');
  const architecture=read('ai-engine/assistant-architecture.js');
  assert.ok(client.includes('new SpeechSynthesisUtterance(text)'));
  assert.ok(client.includes('window.speechSynthesis.speak(utter)'));
  assert.ok(client.includes('function unlockAgentSpeech()'));
  assert.ok(client.includes('function sayAgentText(message)'));
  assert.ok(architecture.includes('createSpeechOutput'));
  assert.ok(client.includes('utter.onerror'));
});

test('assistant voice output reports browser voice availability without a model download',()=>{
  const client=read('ai-engine/client.js');
  assert.ok(client.includes('function refreshAgentVoiceStatus()'));
  assert.ok(client.includes('موتور گفتار مرورگر آماده است'));
  assert.ok(client.includes('speechSynthesis.resume()'));
  assert.ok(client.includes('agentVoiceTestBtn'));
});

test('PWA manifest is valid and icons exist with correct formats', () => {
  const manifest = JSON.parse(read('manifest.webmanifest'));
  assert.equal(manifest.start_url.startsWith('./'), true);
  const pngs = manifest.icons.filter((i) => i.type === 'image/png');
  assert.ok(pngs.some((i) => i.sizes === '192x192'));
  assert.ok(pngs.some((i) => i.sizes === '512x512'));
  for (const icon of manifest.icons) {
    assert.ok(exists(icon.src), `missing icon ${icon.src}`);
    assert.ok(!icon.src.startsWith('/'));
  }
  for (const [src, size] of [['icons/icon-192.png', 192], ['icons/icon-512.png', 512]]) {
    const buf = fs.readFileSync(path.join(root, src));
    assert.deepEqual([...buf.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
    assert.equal(buf.readUInt32BE(16), size);
    assert.equal(buf.readUInt32BE(20), size);
  }
});

test('service worker cache lists existing local assets and a fresh version', () => {
  const sw = read('sw.js');
  const version = sw.match(/const CACHE='([^']+)'/)[1];
  assert.notEqual(version, 'bokan-studio-v2-1-0');
  const assets = sw.match(/const ASSETS=\[([^\]]+)\]/)[1];
  for (const m of assets.matchAll(/'([^']+)'/g)) {
    const p = m[1];
    if (p === './') continue;
    assert.ok(exists(p.replace(/^\.\//, '')), `missing cached asset ${p}`);
  }
  assert.ok(assets.includes('./core.js'));
  assert.ok(assets.includes('./icons/icon-192.png'));
  assert.ok(assets.includes('./icons/icon-512.png'));
  assert.ok(sw.includes('res.ok'));
});

test('mobile studio agent UI and command execution are wired', () => {
  const html = read('index.html');
  const client = read('ai-engine/client.js');
  const sw = read('sw.js');
  for (const id of ['mobileAgentLog', 'mobileAgentForm', 'mobileAgentInput', 'agentVoiceEnabled', 'agentVoiceRate', 'agentVoicePitch', 'agentVoiceStatus']) {
    assert.ok(html.includes('id="' + id + '"'), 'missing agent UI ' + id);
  }
  for (const command of ['فایل صوتی را تحلیل کن', 'پردازش فعلی را', 'فایل را پخش کن', 'خروجی WAV بگیر']) {
    assert.ok(html.includes(command), 'missing agent shortcut ' + command);
  }
  for (const capability of ['window.BokanMobileAgent', 'async function agentRun', 'await analyze()', 'await render()', 'bokan-agent-master.wav', 'const agentPersona=', 'speechSynthesis', 'SpeechSynthesisUtterance', 'chooseAgentVoice', 'BokanAssistantArchitecture']) {
    assert.ok(client.includes(capability), 'missing agent capability ' + capability);
  }
  assert.ok(client.includes('speechErrorMessage'));
  assert.ok(client.includes('window.isSecureContext'));
  assert.ok(client.includes('service-not-allowed'));
  assert.ok(client.includes('language-not-supported'));
  assert.ok(client.includes('window.speechSynthesis.resume()'));
  assert.ok(client.includes('utter.onerror'));
  assert.ok(client.includes('درخواست دسترسی به میکروفون'));
  assert.ok(client.includes('data-agent-command'));
  assert.ok(!client.includes('fetch('), 'agent must not send user audio to a remote service');
  assert.ok(sw.includes('./ai-engine/client.js'));
});

test('GitHub Pages workflow is preserved and a test workflow exists', () => {
  const pages = read('.github/workflows/pages.yml');
  assert.ok(pages.includes('actions/configure-pages@v5'));
  assert.ok(pages.includes('actions/upload-pages-artifact@v3'));
  assert.ok(pages.includes('actions/deploy-pages@v4'));
  assert.ok(pages.includes('branches: [main]'));
  const tests = read('.github/workflows/tests.yml');
  assert.ok(tests.includes('node --test'));
  assert.ok(tests.includes('node --check'));
});

test('README shows current version', () => {
  assert.ok(read('README_FA.md').startsWith('# BOKAN STUDIO — نسخه 2.2'));
  assert.ok(read('README_FA.md').includes('OFFLINE MUSIC PRO'));
  assert.ok(read('README_FA.md').includes('https://hamedrahmani2532-png.github.io/BOKAN-STUDIO/'));
});

test('AI workspace uses the on-device mobile audio engine without a desktop bridge', () => {
  const html = read('index.html');
  const app = read('app.js');
  const client = read('ai-engine/client.js');
  const server = read('ai-engine/server.py');
  const sw = read('sw.js');
  for (const id of ['aiOverallStatus', 'mobileAudioFile', 'mobileAnalyzeBtn', 'mobileProcessBtn', 'mobilePlayBtn', 'mobileExportBtn', 'mobileAnalysis', 'mobileStatus', 'fxHighpass', 'fxLowpass', 'fxEqGain', 'fxThreshold', 'fxReverb']) {
    assert.ok(html.includes('id="' + id + '"'), 'missing mobile audio control ' + id);
  }
  assert.ok(app.includes("'composer','ai','library'"));
  assert.ok(html.includes('ai-engine/client.js'));
  assert.ok(html.includes('ai-engine/ui.css'));
  assert.ok(sw.includes('./ai-engine/client.js'));
  assert.ok(sw.includes('./ai-engine/ui.css'));
  assert.ok(client.includes('AudioContext'));
  assert.ok(client.includes('OfflineAudioContext'));
  assert.ok(client.includes('bokan-mobile-master.wav'));
  assert.ok(client.includes('createDynamicsCompressor'));
  assert.ok(!client.includes('/api/assistant'));
  assert.ok(!html.includes('id="aiApiBase"'));
  for (const route of ['/health', '/api/assistant', '/api/analyze', '/api/separate', '/api/denoise']) {
    assert.ok(server.includes(route), 'legacy backend route missing ' + route);
  }
});

test('local AI engine setup and launcher helpers are present', () => {
  for (const file of ['ai-engine/server.py', 'ai-engine/requirements.txt', 'ai-engine/README.md', 'ai-engine/setup_windows.bat', 'ai-engine/start_windows.bat', 'ai-engine/setup_mac_linux.sh', 'ai-engine/start_mac_linux.sh']) {
    assert.ok(exists(file), 'missing engine setup file ' + file);
  }
});


test('Media Center has no exposed client-side TV PIN or embedded stream token', () => {
  const media = read('media.js');
  assert.ok(media.includes('BOKAN SATELLITE TV') === false, 'obsolete fake password gate must be removed');
  assert.ok(!media.includes('2532'), 'TV PIN must not be embedded in public JavaScript');
  assert.ok(!media.includes('onetv202'), 'provider token must not be embedded in public JavaScript');
  assert.ok(media.includes('توجه امنیتی'));
  assert.ok(media.includes('mcTvConnect'));
});


test('BOKAN owner persona is loaded before the assistant and cached by the service worker',()=>{
  const html=read('index.html');
  const sw=read('sw.js');
  const persona=read('ai-engine/persona.js');
  const brain=read('ai-engine/local-brain.js');
  const personaAt=html.indexOf('<script src="ai-engine/persona.js"></script>');
  const coreAt=html.indexOf('<script src="ai-engine/agent-core.js"></script>');
  const brainAt=html.indexOf('<script src="ai-engine/local-brain.js"></script>');
  assert.ok(personaAt>=0 && personaAt<coreAt && coreAt<brainAt);
  assert.ok(sw.includes("'./ai-engine/persona.js'"));
  assert.ok(persona.includes("name:'رحمانی'"));
  assert.ok(persona.includes('رحمانی صاحب اختیار و مرجع نهایی تصمیم‌گیری'));
  assert.ok(brain.includes('window.BokanPersona?.systemPrompt'));
});

test('local model loader validates GPU features and fails cleanly on worker errors or timeout',()=>{
  const brain=read('ai-engine/local-brain.js');
  assert.ok(brain.includes('required_features'));
  assert.ok(brain.includes("worker.addEventListener('error',onWorkerError)"));
  assert.ok(brain.includes("worker.addEventListener('messageerror',onWorkerError)"));
  assert.ok(brain.includes('60000'));
  assert.ok(brain.includes('worker.terminate()'));
});

test('four-layer router bypasses Qwen for greetings and routes commands/design separately',()=>{
  const client=read('ai-engine/client.js');
  const architecture=read('ai-engine/assistant-architecture.js');
  const brain=read('ai-engine/local-brain.js');
  assert.ok(client.includes('const frontDoor=window.BokanAssistantArchitecture?.route(raw)'));
  assert.ok(client.includes("frontDoor?.type==='music_design'"));
  assert.ok(client.includes("frontDoor?.type==='conversation'"));
  assert.ok(architecture.includes("type:'studio_command'"));
  assert.ok(architecture.includes("type:'music_design'"));
  assert.ok(client.includes("route.invokeModel&&window.BokanLocalBrain?.isReady()"));
  assert.ok(brain.includes('buildContext(context)'));
  assert.ok(brain.includes('parseModelJSON'));
  assert.ok(brain.includes('historyWithin(Math.min(HISTORY_TOKEN_LIMIT,room))'));
});


test('direct studio commands bypass the local-model readiness gate',()=>{
  const architecture=require('../ai-engine/assistant-architecture.js');
  const client=read('ai-engine/client.js');
  const command=architecture.route('یک افکتار اعمال کن افکت');
  assert.equal(command.type,'studio_command');
  assert.equal(command.action,'render_audio');
  const directAt=client.indexOf('const isDirectStudioCommand=');
  const gateAt=client.indexOf("route.invokeModel&&!window.BokanLocalBrain?.isReady()");
  assert.ok(directAt>=0&&gateAt>directAt,'direct route must be established before the model gate');
  assert.ok(client.includes("if(isDirectStudioCommand)q=directCommandText[frontDoor.action].toLowerCase()"));
  assert.ok(client.includes('اعمال.{0,12}افکت|افکت.{0,12}اعمال'));
});

test('greetings remain local while direct audio commands have explicit routes',()=>{
  const architecture=require('../ai-engine/assistant-architecture.js');
  assert.deepEqual(
    [architecture.route('سلام').type,architecture.route('سلام').invokeModel],
    ['conversation',false]
  );
  assert.equal(architecture.route('فایل را پخش کن').action,'play_audio');
  assert.equal(architecture.route('خروجی WAV بگیر').action,'export_wav');
  assert.equal(architecture.route('آهنگ ساز رو باز کن').action,'open_composer');
  assert.equal(architecture.route('آهنگ‌ساز رو باز کن').action,'open_composer');
  assert.equal(architecture.route('برو به آهنگ ساز').action,'open_composer');
  assert.equal(architecture.route('برو یه آهنگ بساز').type,'music_design');
});
