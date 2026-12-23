const CACHE='bokan-studio-v22-assistant-stability';
const ASSETS=['./','./index.html','./styles.css','./core.js','./app.js','./snow.js','./display.js','./manifest.webmanifest','./favicon.svg','./icons/icon-192.png','./icons/icon-512.png','./pro/pro.css','./pro/model.js','./pro/wav.js','./pro/dsp.js','./pro/analysis.js','./pro/sequencer.js','./pro/mixer.js','./pro/store.js','./pro/recorder.js','./pro/workspace.js','./pro/gate-worklet.js','./ai-engine/ui.css','./ai-engine/vocal-analysis.js','./ai-engine/phonetics.js','./ai-engine/effects-analysis.js','./ai-engine/assistant-architecture.js','./ai-engine/persona.js','./ai-engine/agent-core.js','./ai-engine/local-brain.js','./ai-engine/speech-input-core.js','./ai-engine/assistant-worker.js','./ai-engine/client.js','./ai-engine/tts-worker.js','./media.css','./media.js'];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)))});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('bokan-studio-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
  e.respondWith(fetch(e.request).then(res=>{if(res&&res.ok){const copy=res.clone();caches.open(CACHE).then(c=>c.put(e.request,copy))}return res}).catch(()=>caches.match(e.request).then(hit=>hit||caches.match('./index.html'))));
});
