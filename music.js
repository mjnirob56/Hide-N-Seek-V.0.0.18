/* School Hide & Seek - procedural music engine. Created by NH Nirob.
   No audio files: everything is synthesised with WebAudio, so it loads instantly and never fails to download.
   Themes: menu, hide, play, chase, final, win, lose.  MUS.auto(state) picks the theme from the match situation. */
(function (g) {
  'use strict';
  var mtof = function (n) { return 440 * Math.pow(2, (n - 69) / 12); };
  var CH = { M: [0, 4, 7], m: [0, 3, 7], M7: [0, 4, 7, 11], m7: [0, 3, 7, 10] };
  var chord = function (c) { return CH[c.t].map(function (i) { return c.r + i; }); };

  // 16 steps per bar. kick/snare/hat = step lists, bass = step list (root), arp = chord-tone index per step (-1 = rest)
  var TH = {
    menu: { bpm: 88, vol: .9, prog: [{ r: 48, t: 'M7' }, { r: 45, t: 'm7' }, { r: 53, t: 'M7' }, { r: 55, t: 'M' }],
      kick: [0, 8], kv: .35, snare: [], hat: [4, 12], hv: .05, bass: [0, 10], bt: 'sine', bv: .3, bf: 600,
      arp: [0, -1, 2, -1, 1, -1, 3, -1, 0, -1, 2, -1, 1, -1, 2, -1], at: 'triangle', av: .13, ao: 24, af: 3200, pad: { t: 'triangle', v: .06, f: 1400, o: 12 } },
    hide: { bpm: 98, vol: .85, prog: [{ r: 45, t: 'm' }, { r: 45, t: 'm' }, { r: 41, t: 'M' }, { r: 40, t: 'M' }],
      kick: [0, 3], kv: .5, snare: [], hat: [2, 6, 10, 14], hv: .035, bass: [0, 4, 8, 12], bt: 'sawtooth', bv: .16, bf: 260,
      arp: [-1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, 2, -1], at: 'sine', av: .09, ao: 36, af: 4000, pad: { t: 'sawtooth', v: .035, f: 500, o: 12 } },
    play: { bpm: 118, vol: 1, prog: [{ r: 50, t: 'm' }, { r: 46, t: 'M' }, { r: 53, t: 'M' }, { r: 48, t: 'M' }],
      kick: [0, 4, 8, 12], kv: .62, snare: [4, 12], sv: .3, hat: [0, 2, 4, 6, 8, 10, 12, 14], hv: .05, bass: [0, 2, 3, 6, 8, 10, 11, 14], bt: 'sawtooth', bv: .2, bf: 520,
      arp: [0, -1, 1, -1, 2, -1, 1, -1, 0, -1, 1, 2, 3, -1, 2, -1], at: 'square', av: .06, ao: 24, af: 2600, pad: { t: 'sawtooth', v: .03, f: 900, o: 12 } },
    chase: { bpm: 148, vol: 1.05, prog: [{ r: 52, t: 'm' }, { r: 48, t: 'M' }, { r: 50, t: 'M' }, { r: 47, t: 'M' }],
      kick: [0, 4, 8, 10, 12], kv: .7, snare: [4, 12, 15], sv: .34, hat: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], hv: .04, bass: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], bt: 'sawtooth', bv: .17, bf: 700,
      arp: [0, 1, 2, 1, 0, 1, 2, 3, 0, 1, 2, 1, 2, 3, 2, 1], at: 'sawtooth', av: .055, ao: 24, af: 3400, pad: { t: 'sawtooth', v: .04, f: 1200, o: 12 } },
    final: { bpm: 132, vol: 1.05, prog: [{ r: 47, t: 'm' }, { r: 43, t: 'M' }, { r: 45, t: 'M' }, { r: 42, t: 'M' }],
      kick: [0, 4, 8, 12], kv: .68, snare: [4, 12], sv: .32, hat: [0, 2, 4, 6, 8, 10, 12, 14], hv: .05, bass: [0, 2, 4, 6, 8, 10, 12, 14], bt: 'sawtooth', bv: .19, bf: 600,
      arp: [0, 2, 1, 2, 0, 2, 1, 3, 0, 2, 1, 2, 3, 2, 1, 2], at: 'square', av: .055, ao: 24, af: 3000, pad: { t: 'sawtooth', v: .035, f: 1000, o: 12 }, alarm: [0, 4, 8, 12] },
    // HARDCORE mode: darker, faster, industrial (no radar, no helpers - the music says so)
    hard: { bpm: 152, vol: 1.05, prog: [{ r: 48, t: 'm' }, { r: 49, t: 'M' }, { r: 48, t: 'm' }, { r: 46, t: 'M' }],
      kick: [0, 3, 4, 8, 10, 12, 14], kv: .72, snare: [4, 12], sv: .4, hat: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], hv: .042, bass: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], bt: 'sawtooth', bv: .2, bf: 900,
      arp: [0, -1, 1, -1, 0, -1, 2, 1, 0, -1, 1, -1, 2, 1, 0, 3], at: 'square', av: .06, ao: 24, af: 3000, pad: { t: 'sawtooth', v: .045, f: 700, o: 0 }, alarm: [0, 8] },
    hardchase: { bpm: 174, vol: 1.1, prog: [{ r: 47, t: 'm' }, { r: 48, t: 'M' }, { r: 47, t: 'm' }, { r: 45, t: 'M' }],
      kick: [0, 2, 4, 6, 8, 10, 12, 14], kv: .78, snare: [4, 12, 14, 15], sv: .42, hat: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], hv: .05, bass: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], bt: 'sawtooth', bv: .21, bf: 1100,
      arp: [0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 2, 3, 1, 2, 3, 0], at: 'sawtooth', av: .06, ao: 36, af: 3800, pad: { t: 'sawtooth', v: .05, f: 900, o: 0 }, alarm: [0, 4, 8, 12] },
    // one-shot jingles, afterwards the engine returns to the menu theme
    win: { bpm: 100, vol: 1, jingle: [[72, 0, .2], [76, .17, .2], [79, .34, .2], [84, .5, .6], [79, .9, .18], [84, 1.05, .9], [88, 1.4, 1.4]], jt: 'triangle', after: 'menu', len: 3.4 },
    lose: { bpm: 80, vol: .95, jingle: [[67, 0, .4], [64, .45, .4], [62, .9, .4], [57, 1.35, 1.6]], jt: 'sawtooth', after: 'menu', len: 3.6 }
  };

  var MUS = { TH: TH, ctx: null, master: null, theme: null, enabled: true, vol: .5, running: false, _step: 0, _next: 0, _timer: null, _cur: null, _buses: {}, notes: 0, _noise: null, _hold: 0, _lastSwitch: 0, _chaseUntil: 0 };

  MUS.init = function () {
    if (MUS.ctx) return true;
    var AC = g.AudioContext || g.webkitAudioContext;
    if (!AC) return false;
    try {
      var c = new AC();
      var m = c.createGain(); m.gain.value = MUS.enabled ? MUS.vol * .55 : 0;
      var comp = c.createDynamicsCompressor ? c.createDynamicsCompressor() : null;
      if (comp) { m.connect(comp); comp.connect(c.destination); } else m.connect(c.destination);
      MUS.ctx = c; MUS.master = m;
      var n = c.createBuffer(1, c.sampleRate, c.sampleRate), d = n.getChannelData(0);
      for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      MUS._noise = n;
    } catch (e) { MUS.ctx = null; return false; }
    return true;
  };
  MUS.unlock = function () {
    if (!MUS.init()) return;
    try { if (MUS.ctx.state === 'suspended') MUS.ctx.resume(); } catch (e) { }
    if (!MUS.theme && MUS._want) MUS.set(MUS._want);
  };
  MUS.setVolume = function (v) {
    MUS.vol = Math.max(0, Math.min(1, +v || 0));
    if (MUS.master) MUS.master.gain.setTargetAtTime(MUS.enabled ? MUS.vol * .55 : 0, MUS.ctx.currentTime, .08);
  };
  MUS.setEnabled = function (on) {
    MUS.enabled = !!on;
    if (MUS.master) MUS.master.gain.setTargetAtTime(MUS.enabled ? MUS.vol * .55 : 0, MUS.ctx.currentTime, .08);
  };
  // quieter while the game is paused / voice is talking
  MUS.duck = function (on) { if (MUS.master) MUS.master.gain.setTargetAtTime(MUS.enabled ? MUS.vol * (on ? .18 : .55) : 0, MUS.ctx.currentTime, .15); };

  function bus(name) {
    var c = MUS.ctx;
    if (!MUS._buses[name]) { var b = c.createGain(); b.gain.value = 0; b.connect(MUS.master); MUS._buses[name] = b; }
    return MUS._buses[name];
  }
  function env(c, out, t, a, d, v) { var gn = c.createGain(); gn.gain.setValueAtTime(0.0001, t); gn.gain.linearRampToValueAtTime(v, t + a); gn.gain.exponentialRampToValueAtTime(0.0001, t + a + d); gn.connect(out); return gn; }
  function osc(type, f, t, dur, out, a, v, lp) {
    var c = MUS.ctx, o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t);
    var dest = out;
    if (lp) { var fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = lp; fl.connect(out); dest = fl; }
    var gn = env(c, dest, t, a, dur, v); o.connect(gn); o.start(t); o.stop(t + a + dur + .05); MUS.notes++;
  }
  function kick(t, v, out) {
    var c = MUS.ctx, o = c.createOscillator(), gn = c.createGain(); o.type = 'sine';
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + .12);
    gn.gain.setValueAtTime(v, t); gn.gain.exponentialRampToValueAtTime(0.001, t + .22); o.connect(gn); gn.connect(out); o.start(t); o.stop(t + .25); MUS.notes++;
  }
  function noise(t, dur, v, hp, out, bp) {
    var c = MUS.ctx, s = c.createBufferSource(); s.buffer = MUS._noise;
    var f = c.createBiquadFilter(); f.type = bp ? 'bandpass' : 'highpass'; f.frequency.value = hp;
    var gn = c.createGain(); gn.gain.setValueAtTime(v, t); gn.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(gn); gn.connect(out); s.start(t); s.stop(t + dur + .02); MUS.notes++;
  }
  function inList(a, i) { return a && a.indexOf(i) >= 0; }

  function schedStep(th, step, t, out) {
    var bar = Math.floor(step / 16) % th.prog.length, s = step % 16, ch = th.prog[bar], tones = chord(ch), sd = 60 / th.bpm / 4;
    if (inList(th.kick, s)) kick(t, th.kv, out);
    if (inList(th.snare, s)) { noise(t, .13, th.sv, 1800, out, true); osc('triangle', 190, t, .09, out, .002, th.sv * .5); }
    if (inList(th.hat, s)) noise(t, s % 4 === 2 ? .07 : .035, th.hv, 7000, out);
    if (inList(th.bass, s)) osc(th.bt, mtof(ch.r - 12 + (th.bass.length > 12 && s % 4 === 2 ? 12 : 0)), t, sd * 1.7, out, .004, th.bv, th.bf);
    var ai = th.arp[s]; if (ai >= 0) osc(th.at, mtof(tones[ai % tones.length] + th.ao), t, sd * 1.5, out, .003, th.av, th.af);
    if (s === 0) { // pad chord, one per bar
      var dur = sd * 16 * .98;
      for (var i = 0; i < tones.length; i++) {
        var f = mtof(tones[i] + th.pad.o), c = MUS.ctx, o = c.createOscillator(), fl = c.createBiquadFilter(), gn = c.createGain();
        o.type = th.pad.t; o.frequency.setValueAtTime(f, t); o.detune.value = (i - 1) * 6; fl.type = 'lowpass'; fl.frequency.value = th.pad.f;
        gn.gain.setValueAtTime(0.0001, t); gn.gain.linearRampToValueAtTime(th.pad.v, t + dur * .25); gn.gain.linearRampToValueAtTime(0.0001, t + dur);
        o.connect(fl); fl.connect(gn); gn.connect(out); o.start(t); o.stop(t + dur + .05); MUS.notes++;
      }
    }
    if (th.alarm && inList(th.alarm, s)) osc('square', s % 8 === 0 ? 1568 : 1318, t, .06, out, .002, .035, 5000);
  }

  MUS._tick = function () {
    var c = MUS.ctx, th = MUS.theme && TH[MUS.theme];
    if (!c || !th || th.jingle || !MUS.running) return;
    var out = MUS._cur, sd = 60 / th.bpm / 4;
    while (MUS._next < c.currentTime + .25) { schedStep(th, MUS._step, MUS._next, out); MUS._next += sd; MUS._step++; }
  };
  function stopTimer() { if (MUS._timer) { clearInterval(MUS._timer); MUS._timer = null; } if (MUS._jt) { clearTimeout(MUS._jt); MUS._jt = null; } }

  MUS.set = function (name) {
    MUS._want = name;
    if (!TH[name] || !MUS.ctx) return false;
    if (MUS.theme === name && MUS.running) return false;
    var c = MUS.ctx, now = c.currentTime, th = TH[name];
    // fade the previous theme out, the new one in
    Object.keys(MUS._buses).forEach(function (k) { if (k !== name) { var b = MUS._buses[k]; b.gain.cancelScheduledValues(now); b.gain.setTargetAtTime(0, now, .35); } });
    var nb = bus(name); nb.gain.cancelScheduledValues(now); nb.gain.setValueAtTime(Math.max(0, nb.gain.value || 0), now); nb.gain.setTargetAtTime(th.vol, now, .3);
    stopTimer(); MUS.theme = name; MUS._cur = nb; MUS._step = 0; MUS._next = now + .06; MUS.running = true; MUS._lastSwitch = Date.now();
    if (th.jingle) {
      th.jingle.forEach(function (n) { osc(th.jt, mtof(n[0]), now + .05 + n[1], n[2], nb, .01, .16, 3000); osc('sine', mtof(n[0] - 12), now + .05 + n[1], n[2], nb, .01, .12); });
      if (name === 'win') [72, 76, 79].forEach(function (m) { osc('triangle', mtof(m), now + 1.4, 1.8, nb, .2, .06, 2500); });
      MUS._jt = setTimeout(function () { if (MUS.theme === name) MUS.set(th.after); }, th.len * 1000);
    } else {
      MUS._timer = setInterval(MUS._tick, 30); MUS._tick();
    }
    return true;
  };
  MUS.stop = function () { stopTimer(); MUS.running = false; MUS.theme = null; var c = MUS.ctx; if (c) Object.keys(MUS._buses).forEach(function (k) { MUS._buses[k].gain.setTargetAtTime(0, c.currentTime, .2); }); };

  // ---- situation -> theme ----------------------------------------------------------------------------------------
  // s = { ph: 'menu'|'rps'|'hide'|'play'|'end', t: seconds left, near: someone dangerous / prey is close, won: local side won, spec: spectating }
  MUS.pick = function (s, nowMs) {
    nowMs = nowMs || Date.now();
    if (!s || !s.ph || s.ph === 'menu' || s.ph === 'load') return 'menu';
    if (s.ph === 'end') return s.won ? 'win' : 'lose';
    if (s.ovl) return 'menu';                          // settings / options open: music plays
    if (s.mm !== true) return 'off';                   // while a match runs: no music (only footsteps, item sounds, ambience)
    if (s.ph === 'rps' || s.ph === 'hide') return 'hide';
    if (s.ph === 'play') {
      if (s.t != null && s.t <= 60) return s.hard ? 'hardchase' : 'final';
      if (s.near) MUS._chaseUntil = nowMs + 5000;       // chase theme stays 5 s after the danger passed (no flicker)
      if (nowMs < MUS._chaseUntil) return s.hard ? 'hardchase' : 'chase';
      return s.spec ? 'hide' : (s.hard ? 'hard' : 'play');
    }
    return 'menu';
  };
  MUS.auto = function (s, nowMs) {
    nowMs = nowMs || Date.now();
    var ended = !!(s && s.ph === 'end'); if (!ended) MUS._jd = false;
    var want = MUS.pick(s, nowMs);
    if (ended && MUS._jd) want = 'menu';
    if (want === 'off') { MUS._want = 'off'; if (MUS.running || MUS.theme) MUS.stop(); return 'off'; }               // the jingle was already played for this match end
    MUS._want = want;
    if (!MUS.ctx || want === MUS.theme) return want;
    var jingle = want === 'win' || want === 'lose';
    if (!jingle && MUS.running && nowMs - MUS._lastSwitch < 3500 && MUS.theme !== 'win' && MUS.theme !== 'lose') return MUS.theme; // never flip faster than 3.5 s
    if (jingle) MUS._jd = true;
    MUS.set(want); return want;
  };

  if (g.document && g.document.addEventListener) {
    g.document.addEventListener('visibilitychange', function () {
      if (!MUS.ctx) return;
      try { if (g.document.hidden) MUS.ctx.suspend(); else if (MUS.enabled) MUS.ctx.resume(); } catch (e) { }
    });
    ['pointerdown', 'touchstart', 'keydown'].forEach(function (ev) { g.document.addEventListener(ev, function () { MUS.unlock(); }, { passive: true }); });
  }
  g.MUS = MUS;
  if (typeof module !== 'undefined') module.exports = MUS;
})(typeof window !== 'undefined' ? window : globalThis);
