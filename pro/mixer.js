/* BOKAN STUDIO PRO — Web Audio mixing console, effect chains, presets and offline mix render. */
(function (root, factory) {
  var ns = root ? (root.BokanPro = root.BokanPro || {}) : require('./model.js');
  var deps = {
    model: root ? ns : require('./model.js'),
    wav: root ? ns : require('./wav.js')
  };
  var api = factory(deps);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) Object.assign(ns, api);
})(typeof window !== 'undefined' ? window : null, function (deps) {
  'use strict';
  var M = deps.model, W = deps.wav;

  var TRACK_PRESETS = {
    flat: {},
    vocal: {
      volume: 1, eq: { low: -2, mid: 1, high: 1.5 },
      comp: { enabled: true, threshold: -20, ratio: 4, attack: 0.005, release: 0.15 },
      gate: { enabled: true, threshold: -45, attack: 0.005, release: 0.08 },
      effects: { reverb: { enabled: true, decay: 1.8, mix: 0.18 } }
    },
    drum: {
      volume: 0.95, eq: { low: 3, mid: -1, high: 1.5 },
      comp: { enabled: true, threshold: -14, ratio: 5, attack: 0.003, release: 0.12 },
      effects: { distortion: { enabled: true, drive: 0.15, mix: 0.08 } }
    },
    warm: {
      eq: { low: 1.5, mid: -0.5, high: -1 },
      effects: {
        distortion: { enabled: true, drive: 0.2, mix: 0.1 },
        reverb: { enabled: true, decay: 2.5, mix: 0.2 }
      }
    },
    bright: { eq: { low: -1, mid: 0, high: 2.5 } },
    space: {
      effects: {
        delay: { enabled: true, time: 0.3, feedback: 0.35, mix: 0.2 },
        reverb: { enabled: true, decay: 3, mix: 0.3 }
      }
    },
    synth: {
      comp: { enabled: true, threshold: -18, ratio: 3 },
      effects: {
        chorus: { enabled: true, rate: 1.2, depth: 0.004, mix: 0.25 },
        delay: { enabled: true, time: 0.25, feedback: 0.25, mix: 0.12 }
      }
    }
  };

  var workletCache = typeof WeakMap !== 'undefined' ? new WeakMap() : null;

  function param(node, name, value) {
    if (!node) return;
    if (node.parameters && typeof node.parameters.get === 'function' && node.parameters.get(name)) {
      node.parameters.get(name).value = value;
    } else if (node[name] && typeof node[name] === 'object') {
      node[name].value = value;
    } else if (name) {
      node[name] = value;
    }
  }
  function makeCurve(drive) {
    var n = 2048, curve = new Float32Array(n), k = 1 + Math.max(0, Math.min(1, drive)) * 14;
    var norm = Math.tanh(k);
    for (var i = 0; i < n; i++) {
      var x = (i / (n - 1)) * 2 - 1;
      curve[i] = Math.tanh(k * x) / norm;
    }
    return curve;
  }
  function makeImpulse(ctx, seconds, decay) {
    var sr = ctx.sampleRate || 44100;
    var len = Math.max(1, Math.floor(Math.max(0.1, seconds || 2) * sr));
    var buf = ctx.createBuffer(2, len, sr);
    for (var c = 0; c < 2; c++) {
      var data = buf.getChannelData(c);
      for (var i = 0; i < len; i++) {
        var env = Math.pow(1 - i / len, Math.max(0.2, decay || 2));
        data[i] = (Math.random() * 2 - 1) * env;
      }
    }
    return buf;
  }

  function addGateModule(ctx, url) {
    if (!ctx.audioWorklet || typeof AudioWorkletNode === 'undefined' || !url) return Promise.resolve(false);
    var cache = workletCache && workletCache.get(ctx);
    if (!cache) {
      cache = ctx.audioWorklet.addModule(url).then(function () { return true; }).catch(function () { return false; });
      if (workletCache) workletCache.set(ctx, cache);
    }
    return cache;
  }

  async function createGateStage(ctx, gate, opts) {
    var input = ctx.createGain();
    var output = ctx.createGain();
    var bypassGain = ctx.createGain();
    var wetGain = ctx.createGain();
    input.connect(bypassGain); bypassGain.connect(output);
    var mode = 'bypass', node = null, sp = null, spEnv = 0, spCfg = { threshold: -45, attack: 0.005, release: 0.08 };
    var hasWorklet = opts && opts.workletUrl && ctx.audioWorklet && typeof AudioWorkletNode !== 'undefined';
    if (hasWorklet) {
      var ready = await addGateModule(ctx, opts.workletUrl);
      if (ready) {
        try {
          node = new AudioWorkletNode(ctx, 'bokan-gate', {
            numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2],
            channelCount: 2, channelCountMode: 'explicit'
          });
          mode = 'worklet';
        } catch (e) { node = null; }
      }
    }
    if (!node && typeof ctx.createScriptProcessor === 'function') {
      try {
        sp = ctx.createScriptProcessor(256, 2, 2);
        sp.onaudioprocess = function (ev) {
          var inp = ev.inputBuffer, out = ev.outputBuffer;
          var threshold = Math.pow(10, spCfg.threshold / 20);
          var atk = 1 - Math.exp(-1 / ((ctx.sampleRate || 44100) * Math.max(0.0005, spCfg.attack)));
          var rel = 1 - Math.exp(-1 / ((ctx.sampleRate || 44100) * Math.max(0.005, spCfg.release)));
          for (var c = 0; c < out.numberOfChannels; c++) {
            var src = inp.getChannelData(Math.min(c, inp.numberOfChannels - 1));
            var dst = out.getChannelData(c);
            for (var i = 0; i < dst.length; i++) {
              var target = Math.abs(src[i]) >= threshold ? 1 : 0;
              spEnv += (target - spEnv) * (target > spEnv ? atk : rel);
              dst[i] = src[i] * spEnv;
            }
          }
        };
        mode = 'script';
      } catch (e) { sp = null; }
    }
    var audioNode = node || sp;
    if (audioNode) { input.connect(audioNode); audioNode.connect(wetGain); wetGain.connect(output); }
    var stage = {
      input: input, output: output, mode: mode,
      setConfig: function (g) {
        g = g || {};
        var enabled = !!g.enabled;
        bypassGain.gain.value = enabled ? 0 : 1;
        wetGain.gain.value = enabled && audioNode ? 1 : 0;
        approach(g);
      }
    };
    var gateCfg = { threshold: -45, attack: 0.005, release: 0.08 };
    function approach(g) {
      gateCfg.threshold = Number(g.threshold); if (!isFinite(gateCfg.threshold)) gateCfg.threshold = -45;
      gateCfg.attack = Math.max(0.0005, Number(g.attack) || 0.005);
      gateCfg.release = Math.max(0.005, Number(g.release) || 0.08);
      spCfg = gateCfg;
      if (node) {
        param(node, 'threshold', gateCfg.threshold);
        param(node, 'attack', gateCfg.attack);
        param(node, 'release', gateCfg.release);
      }
    }
    stage.approach = approach;
    approach(gate || {});
    return stage;
  }

  function makeEffectsChain(ctx) {
    // Distortion
    var distInput = ctx.createGain(), distDry = ctx.createGain(), distShaper = ctx.createWaveShaper(), distWet = ctx.createGain(), distOut = ctx.createGain();
    distInput.connect(distDry); distDry.connect(distOut);
    distInput.connect(distShaper); distShaper.connect(distWet); distWet.connect(distOut);
    distShaper.curve = makeCurve(0.3); if ('oversample' in distShaper) distShaper.oversample = '2x';

    // Chorus
    var chInput = ctx.createGain(), chDry = ctx.createGain(), chDelay = ctx.createDelay(0.2), chWet = ctx.createGain(), chOut = ctx.createGain();
    var chLfo = ctx.createOscillator(), chLfoGain = ctx.createGain();
    chInput.connect(chDry); chDry.connect(chOut);
    chInput.connect(chDelay); chDelay.connect(chWet); chWet.connect(chOut);
    chLfo.type = 'sine'; chLfo.frequency.value = 1.2; chLfoGain.gain.value = 0.004;
    chDelay.delayTime.value = 0.02; chLfo.connect(chLfoGain); chLfoGain.connect(chDelay.delayTime); chLfo.start();

    // Flanger
    var flInput = ctx.createGain(), flDry = ctx.createGain(), flDelay = ctx.createDelay(0.1), flWet = ctx.createGain(), flOut = ctx.createGain();
    var flLfo = ctx.createOscillator(), flLfoGain = ctx.createGain(), flFb = ctx.createGain();
    flInput.connect(flDry); flDry.connect(flOut);
    flInput.connect(flDelay); flDelay.connect(flWet); flWet.connect(flOut);
    flLfo.type = 'sine'; flLfo.frequency.value = 0.25; flLfoGain.gain.value = 0.003;
    flDelay.delayTime.value = 0.005; flFb.gain.value = 0.5;
    flLfo.connect(flLfoGain); flLfoGain.connect(flDelay.delayTime);
    flDelay.connect(flFb); flFb.connect(flDelay); flLfo.start();

    // Delay
    var dlInput = ctx.createGain(), dlDry = ctx.createGain(), dlDelay = ctx.createDelay(2), dlWet = ctx.createGain(), dlOut = ctx.createGain(), dlFb = ctx.createGain();
    dlInput.connect(dlDry); dlDry.connect(dlOut);
    dlInput.connect(dlDelay); dlDelay.connect(dlWet); dlWet.connect(dlOut);
    dlDelay.delayTime.value = 0.25; dlFb.gain.value = 0.3;
    dlDelay.connect(dlFb); dlFb.connect(dlDelay);

    // Reverb
    var rvInput = ctx.createGain(), rvDry = ctx.createGain(), rvConv = ctx.createConvolver(), rvWet = ctx.createGain(), rvOut = ctx.createGain();
    rvInput.connect(rvDry); rvDry.connect(rvOut);
    rvInput.connect(rvConv); rvConv.connect(rvWet); rvWet.connect(rvOut);
    try { rvConv.buffer = makeImpulse(ctx, 2.2, 2); } catch (e) { /* offline/unsupported */ }

    return {
      dist: { input: distInput, output: distOut, dry: distDry, wet: distWet, shaper: distShaper },
      chorus: { input: chInput, output: chOut, dry: chDry, wet: chWet, delay: chDelay, lfo: chLfo, lfoGain: chLfoGain },
      flanger: { input: flInput, output: flOut, dry: flDry, wet: flWet, delay: flDelay, lfo: flLfo, lfoGain: flLfoGain, fb: flFb },
      delay: { input: dlInput, output: dlOut, dry: dlDry, wet: dlWet, delay: dlDelay, fb: dlFb },
      reverb: { input: rvInput, output: rvOut, dry: rvDry, wet: rvWet, conv: rvConv, ctx: ctx }
    };
  }

  function configureEffects(fx, effects, master, bypass) {
    var e = effects || {};
    var off = !!bypass;
    function mixOf(name) { return (!off && e[name] && e[name].enabled) ? Math.max(0, Math.min(1, Number(e[name].mix) || 0)) : 0; }
    var dm = mixOf('distortion');
    fx.dist.wet.gain.value = dm; fx.dist.dry.gain.value = 1 - dm;
    var drive = e.distortion ? e.distortion.drive : 0.3;
    if (fx.dist.lastDrive !== drive) { fx.dist.lastDrive = drive; fx.dist.shaper.curve = makeCurve(drive); }
    var cm = mixOf('chorus');
    fx.chorus.wet.gain.value = cm; fx.chorus.dry.gain.value = 1 - cm;
    if (e.chorus) {
      param(fx.chorus.lfo, 'frequency', Math.max(0.05, Number(e.chorus.rate) || 1.2));
      param(fx.chorus.lfoGain, 'gain', Math.max(0.0005, Number(e.chorus.depth) || 0.004));
    }
    var fm = mixOf('flanger');
    fx.flanger.wet.gain.value = fm; fx.flanger.dry.gain.value = 1 - fm;
    if (e.flanger) {
      param(fx.flanger.lfo, 'frequency', Math.max(0.05, Number(e.flanger.rate) || 0.25));
      param(fx.flanger.lfoGain, 'gain', Math.max(0.0005, Number(e.flanger.depth) || 0.003));
      param(fx.flanger.fb, 'gain', Math.max(0, Math.min(0.9, Number(e.flanger.feedback) || 0.5)));
    }
    var lm = mixOf('delay');
    fx.delay.wet.gain.value = lm; fx.delay.dry.gain.value = 1 - lm;
    if (e.delay) {
      param(fx.delay.delay, 'delayTime', Math.max(0.01, Math.min(1.9, Number(e.delay.time) || 0.25)));
      param(fx.delay.fb, 'gain', Math.max(0, Math.min(0.9, Number(e.delay.feedback) || 0.3)));
    }
    var rm = mixOf('reverb');
    fx.reverb.wet.gain.value = rm; fx.reverb.dry.gain.value = 1 - rm;
    if (e.reverb && fx.reverb.lastDecay !== e.reverb.decay) {
      fx.reverb.lastDecay = e.reverb.decay;
      try { fx.reverb.conv.buffer = makeImpulse(fx.reverb.ctx, Number(e.reverb.decay) || 2.2, 2); } catch (err) { /* ignore */ }
    }
    void master;
  }

  async function buildMixerGraph(ctx, project, options) {
    var opts = options || {};
    var masterMix = (project.mixer && project.mixer.master) || M.createMasterMix();
    var masterIn = ctx.createGain();
    var masterComp = ctx.createDynamicsCompressor();
    var limiter = ctx.createDynamicsCompressor();
    var masterVol = ctx.createGain();
    var analyser = null;
    masterComp.threshold.value = masterMix.comp && masterMix.comp.enabled ? masterMix.comp.threshold : 0;
    masterComp.ratio.value = masterMix.comp && masterMix.comp.enabled ? masterMix.comp.ratio : 1;
    masterComp.attack.value = masterMix.comp ? (masterMix.comp.attack || 0.01) : 0.01;
    masterComp.release.value = masterMix.comp ? (masterMix.comp.release || 0.2) : 0.2;
    limiter.threshold.value = masterMix.limiter ? (masterMix.limiterThreshold !== undefined ? masterMix.limiterThreshold : -1) : 0;
    limiter.ratio.value = masterMix.limiter ? 20 : 1;
    limiter.knee.value = 0;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.1;
    masterVol.gain.value = masterMix.volume !== undefined ? masterMix.volume : 1;
    masterIn.connect(masterComp); masterComp.connect(limiter); limiter.connect(masterVol);
    masterVol.connect(opts.destination || ctx.destination);
    if (typeof ctx.createAnalyser === 'function' && !opts.forOffline) {
      analyser = ctx.createAnalyser(); analyser.fftSize = 2048;
      masterVol.connect(analyser);
    }

    var busNodes = {};
    Object.keys(project.mixer && project.mixer.buses ? project.mixer.buses : {}).forEach(function (id) {
      var cfg = project.mixer.buses[id];
      var g = ctx.createGain(), p = ctx.createStereoPanner();
      g.gain.value = cfg.volume !== undefined ? cfg.volume : 1;
      p.pan.value = cfg.pan || 0;
      g.connect(p); p.connect(masterIn);
      busNodes[id] = { gain: g, pan: p };
    });

    var solo = M.anySolo(project);
    var trackNodes = {}, trackInputs = {};
    var gateModes = {};
    for (var i = 0; i < project.tracks.length; i++) {
      var track = project.tracks[i];
      var input = ctx.createGain();
      var gateStage = await createGateStage(ctx, track.gate, opts);
      gateModes[track.id] = gateStage.mode;
      var eqLow = ctx.createBiquadFilter(); eqLow.type = 'lowshelf'; eqLow.frequency.value = 180;
      var eqMid = ctx.createBiquadFilter(); eqMid.type = 'peaking'; eqMid.frequency.value = 1000; eqMid.Q.value = 1;
      var eqHigh = ctx.createBiquadFilter(); eqHigh.type = 'highshelf'; eqHigh.frequency.value = 4500;
      var comp = ctx.createDynamicsCompressor(); comp.knee.value = 6;
      var fx = makeEffectsChain(ctx);
      var panner = ctx.createStereoPanner();
      var vol = ctx.createGain();
      input.connect(gateStage.input);
      gateStage.output.connect(eqLow); eqLow.connect(eqMid); eqMid.connect(eqHigh); eqHigh.connect(comp);
      comp.connect(fx.dist.input); fx.dist.output.connect(fx.chorus.input); fx.chorus.output.connect(fx.flanger.input);
      fx.flanger.output.connect(fx.delay.input); fx.delay.output.connect(fx.reverb.input);
      fx.reverb.output.connect(panner); panner.connect(vol);
      var routeTarget = track.route === 'busA' || track.route === 'busB' ? busNodes[track.route].gain : masterIn;
      vol.connect(routeTarget);
      trackNodes[track.id] = {
        input: input, gateStage: gateStage, eqLow: eqLow, eqMid: eqMid, eqHigh: eqHigh, comp: comp,
        fx: fx, panner: panner, volume: vol, route: track.route === 'busA' || track.route === 'busB' ? track.route : 'master'
      };
      trackInputs[track.id] = input;
      applyTrackParams(trackNodes[track.id], track, solo, project, busNodes, masterIn);
    }

    var graph = {
      ctx: ctx, master: { input: masterIn, comp: masterComp, limiter: limiter, volume: masterVol }, analyser: analyser,
      buses: busNodes, trackNodes: trackNodes, trackInputs: trackInputs, gateModes: gateModes,
      getRouteTarget: function (route) { return route === 'busA' || route === 'busB' ? busNodes[route].gain : masterIn; },
      updateTrack: function (trackId, updated) {
        var n = trackNodes[trackId]; if (!n) return;
        var soloNow = M.anySolo(project);
        var target = (updated.route === 'busA' || updated.route === 'busB') ? busNodes[updated.route].gain : masterIn;
        if (n.route !== (updated.route === 'busA' || updated.route === 'busB' ? updated.route : 'master')) {
          try { n.volume.disconnect(); } catch (e) { /* ignore */ }
          n.volume.connect(target);
          n.route = updated.route === 'busA' || updated.route === 'busB' ? updated.route : 'master';
        }
        applyTrackParams(n, updated, soloNow, project, busNodes, masterIn);
      },
      updateMaster: function (mix) {
        masterVol.gain.value = mix.volume !== undefined ? mix.volume : 1;
        limiter.threshold.value = mix.limiter ? (mix.limiterThreshold !== undefined ? mix.limiterThreshold : -1) : 0;
        limiter.ratio.value = mix.limiter ? 20 : 1;
        masterComp.threshold.value = mix.comp && mix.comp.enabled ? mix.comp.threshold : 0;
        masterComp.ratio.value = mix.comp && mix.comp.enabled ? mix.comp.ratio : 1;
      },
      updateBus: function (id, cfg) {
        var b = busNodes[id]; if (!b) return;
        b.gain.gain.value = cfg.volume !== undefined ? cfg.volume : 1;
        b.pan.pan.value = cfg.pan || 0;
      },
      disconnect: function () {
        try { masterVol.disconnect(); } catch (e) { /* ignore */ }
        Object.keys(trackNodes).forEach(function (id) {
          try { trackNodes[id].input.disconnect(); } catch (e) { /* ignore */ }
        });
      }
    };
    return graph;
  }

  function applyTrackParams(n, track, solo, project, busNodes, masterIn) {
    var gain = M.trackGain(track, solo);
    n.volume.gain.value = (Number(track.volume) || 0) * gain;
    n.panner.pan.value = Math.max(-1, Math.min(1, Number(track.pan) || 0));
    n.eqLow.gain.value = (track.eq && Number(track.eq.low)) || 0;
    n.eqMid.gain.value = (track.eq && Number(track.eq.mid)) || 0;
    n.eqHigh.gain.value = (track.eq && Number(track.eq.high)) || 0;
    var c = track.comp || {};
    n.comp.threshold.value = c.enabled ? (Number(c.threshold) || -18) : 0;
    n.comp.ratio.value = c.enabled ? Math.max(1, Number(c.ratio) || 3) : 1;
    n.comp.attack.value = Math.max(0.0001, Number(c.attack) || 0.01);
    n.comp.release.value = Math.max(0.01, Number(c.release) || 0.2);
    n.gateStage.setConfig({ enabled: !!(track.gate && track.gate.enabled) && !(track.effects && track.effects.bypass), threshold: track.gate ? track.gate.threshold : -45, attack: track.gate ? track.gate.attack : 0.005, release: track.gate ? track.gate.release : 0.08 });
    configureEffects(n.fx, track.effects, null, track.effects && track.effects.bypass);
    void project; void busNodes; void masterIn;
  }

  /* Live clip scheduling. Returns handles that can be stopped. */
  function schedulePlayback(ctx, graph, plan, getBuffer, whenOffset, onEnded) {
    var sources = [];
    plan.forEach(function (entry) {
      var buffer = getBuffer(entry.assetId);
      var input = graph.trackInputs[entry.trackId];
      if (!buffer || !input) return;
      if (entry.offset >= buffer.duration) return;
      var src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(input);
      var dur = Math.min(entry.duration, buffer.duration - entry.offset);
      if (dur <= 0) return;
      try { src.start((whenOffset || 0) + entry.when, entry.offset, dur); } catch (e) { return; }
      if (onEnded) src.onended = onEnded;
      sources.push(src);
    });
    return {
      sources: sources,
      stop: function () { sources.forEach(function (s) { try { s.stop(); } catch (e) { /* already ended */ } try { s.disconnect(); } catch (e) { /* ignore */ } }); }
    };
  }

  async function renderMix(project, runtimeAssets, options) {
    var o = options || {};
    var sr = Number(o.sampleRate) || 44100;
    var channels = Number(o.channels) || 2;
    var bitDepth = Number(o.bitDepth) || 16;
    var region = o.region || null;
    var onlyTrack = o.trackId || null;
    var Offline = o.OfflineAudioContext || (typeof OfflineAudioContext !== 'undefined' ? OfflineAudioContext : null);
    if (!Offline) throw new Error('OFFLINE_AUDIO_UNSUPPORTED');
    var duration = M.projectDurationForRegion(project, region) + Math.max(0, Number(o.tail) || 0);
    if (!(duration > 0)) duration = 0.1;
    var off = new Offline(channels, Math.max(1, Math.ceil(duration * sr)), sr);
    var graph = await buildMixerGraph(off, project, { forOffline: true, workletUrl: o.workletUrl });
    var plan = M.planPlayback(project, region, onlyTrack);
    plan.forEach(function (entry) {
      var asset = runtimeAssets && runtimeAssets[entry.assetId];
      if (!asset) return;
      var buffer = W.makeAudioBuffer(off, asset);
      if (!buffer || entry.offset >= buffer.duration) return;
      var input = graph.trackInputs[entry.trackId];
      if (!input) return;
      var src = off.createBufferSource();
      src.buffer = buffer;
      src.connect(input);
      var dur = Math.min(entry.duration, buffer.duration - entry.offset);
      if (dur > 0) src.start(entry.when, entry.offset, dur);
    });
    var rendered = await off.startRendering();
    return { buffer: rendered, bitDepth: bitDepth, sampleRate: sr, channels: channels, duration: duration, wav: W.encodeWav(rendered, bitDepth) };
  }

  return {
    TRACK_PRESETS: TRACK_PRESETS,
    makeCurve: makeCurve,
    buildMixerGraph: buildMixerGraph,
    schedulePlayback: schedulePlayback,
    renderMix: renderMix
  };
});
