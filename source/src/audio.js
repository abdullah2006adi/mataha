/* ===== الأصوات: كلها مولّدة برمجيًا بتقنية Web Audio ===== */
const Sound = (() => {
  let ac, master, bus = {}, rev, noise, brown, crackle, vol = .8, muted = false, loops = {}, ready = false; const R = Math.random;
  const buf = (sec, fn) => { const n = ac.sampleRate * sec | 0, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0); fn(d, n); return b; };
  function init() {
    if (ac) { if (ac.state === 'suspended') ac.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try {
      ac = new AC(); master = ac.createGain(); master.gain.value = 0; const cp = ac.createDynamicsCompressor(); cp.threshold.value = -16; cp.ratio.value = 5; cp.attack.value = .004; cp.release.value = .2; master.connect(cp); cp.connect(ac.destination);
      for (const [k, g] of Object.entries({ amb: .5, sfx: .9, mon: .62, ui: .75 })) { bus[k] = ac.createGain(); bus[k].gain.value = g; bus[k].connect(master); }
      rev = ac.createConvolver(); const n = ac.sampleRate * 1.7 | 0, ir = ac.createBuffer(2, n, ac.sampleRate); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (R() * 2 - 1) * Math.pow(1 - i / n, 3.2); } rev.buffer = ir; const rg = ac.createGain(); rg.gain.value = .3; rev.connect(rg); rg.connect(master);
      noise = buf(2, (d, n) => { for (let i = 0; i < n; i++) d[i] = R() * 2 - 1; }); brown = buf(4, (d, n) => { let l = 0; for (let i = 0; i < n; i++) { l = (l + .02 * (R() * 2 - 1)) / 1.02; d[i] = l * 3.5; } for (let i = 0; i < 4000; i++) d[i] = d[i] * i / 4000 + d[n - 4000 + i] * (1 - i / 4000); });
      crackle = buf(3, (d, n) => { for (let k = 0; k < 130; k++) { const p = R() * (n - 900) | 0, a = R() ** 3 * .9, l = 80 + R() * 700; for (let i = 0; i < l; i++) d[p + i] += (R() * 2 - 1) * a * Math.exp(-i / l * 5); } });
      ambience(); ready = true; apply();
    } catch (e) { console.warn('الصوت غير متاح', e); ac = null; }
  }
  const apply = () => { if (ac && master) master.gain.setTargetAtTime(muted ? 0 : vol, ac.currentTime, .04); };
  const G = (v, to) => { const g = ac.createGain(); g.gain.value = v; g.connect(to); return g; };
  const F = (type, f, q, to) => { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; };
  const pan = (x, to) => { if (!ac.createStereoPanner) return to; const p = ac.createStereoPanner(); p.pan.value = clamp(x, -.8, .8); p.connect(to); return p; };
  const src = (b, to, o = {}) => { const s = ac.createBufferSource(); s.buffer = b; s.loop = !!o.loop; s.playbackRate.value = o.rate || 1; s.connect(to); s.start(o.at || 0, R() * (b.duration - .1)); if (o.len) s.stop((o.at || ac.currentTime) + o.len); return s; };
  const osc = (type, f, to, at, len) => { const o = ac.createOscillator(); o.type = type; o.frequency.value = f; o.connect(to); o.start(at); o.stop(at + len); return o; };
  const env = (p, at, a, peak, d) => { p.setValueAtTime(.0001, at); p.exponentialRampToValueAtTime(peak, at + a); p.exponentialRampToValueAtTime(.0001, at + a + d); };
  const shaper = k => { const w = ac.createWaveShaper(), c = new Float32Array(512); for (let i = 0; i < 512; i++) { const x = i / 256 - 1; c[i] = Math.tanh(x * k); } w.curve = c; return w; };
  function burst(at, f0, f1, len, g, to, type = 'bandpass', q = .9) { const e = G(0, to); env(e.gain, at, Math.min(.012, len * .2), g, len); const f = F(type, f0, q, e); f.frequency.setValueAtTime(f0, at); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), at + len); src(noise, f, { at, len: len + .1 }); }
  function tone(at, f, len, g, to, type = 'sine', f2) { const e = G(0, to); env(e.gain, at, .008, g, len); const o = osc(type, f, e, at, len + .05); if (f2) o.frequency.exponentialRampToValueAtTime(f2, at + len); return o; }

  /* البيئة: ماء وشلالات ورياح وطيور */
  function ambience() {
    const mk = (b, rate, chain) => { const g = G(0, bus.amb), f = chain(g); src(b, f, { loop: true, rate }); return g; };
    loops.fall = mk(noise, .6, g => F('lowpass', 900, .3, g)); loops.fall2 = mk(brown, 1.3, g => F('highpass', 160, .3, g)); loops.stream = mk(noise, .9, g => { const a = F('bandpass', 1900, 1.2, g), l = ac.createOscillator(), lg = ac.createGain(); l.frequency.value = 2.7; lg.gain.value = 700; l.connect(lg); lg.connect(a.frequency); l.start(); return a; });
    loops.wind = mk(brown, .8, g => { const a = F('bandpass', 420, .8, g), l = ac.createOscillator(), lg = ac.createGain(); l.frequency.value = .11; lg.gain.value = 230; l.connect(lg); lg.connect(a.frequency); l.start(); return a; });
    // طنين البوابة
    const pg = loops.portal = G(0, bus.amb), pf = F('lowpass', 900, 3, pg); for (const [f, t] of [[110, 'sawtooth'], [165.6, 'triangle'], [221, 'sine'], [331, 'sine']]) { const o = ac.createOscillator(), a = G(.16, pf); o.type = t; o.frequency.value = f; o.connect(a); o.start(); } const l = ac.createOscillator(), lg = ac.createGain(); l.frequency.value = .8; lg.gain.value = 520; l.connect(lg); lg.connect(pf.frequency); l.start();
    // حلقات الوحوش
    const mon = (k, build) => { const g = G(0, bus.mon), p = ac.createStereoPanner ? ac.createStereoPanner() : ac.createGain(); p.connect(g); build(p); loops[k] = g; g.pn = p.pan; };
    const am = (to, rate, depth, base) => { const g = G(base, to), o = ac.createOscillator(), q = ac.createGain(); o.frequency.value = rate; q.gain.value = depth; o.connect(q); q.connect(g.gain); o.start(); return g; };
    const drone = (type, f, to) => { const o = ac.createOscillator(); o.type = type; o.frequency.value = f; o.connect(to); o.start(); return o; };
    mon('purple', p => { const a = am(F('lowpass', 260, 1, p), .45, .45, .5); drone('sawtooth', 43, a); drone('sawtooth', 44.7, a); src(brown, a, { loop: true, rate: .7 }); });
    mon('dragon', p => { const a = am(F('bandpass', 1500, .8, p), .62, .25, .26); src(noise, a, { loop: true, rate: .7 }); const b = am(F('lowpass', 420, 2, p), 13, .3, .35); drone('sawtooth', 62, b); });
    mon('fire', p => { src(crackle, F('highpass', 500, .5, G(1.3, p)), { loop: true }); const a = am(F('lowpass', 380, .7, p), 3.1, .25, .75); src(brown, a, { loop: true, rate: 1.4 }); drone('sawtooth', 51, F('lowpass', 180, 1, G(.5, p))); });
    mon('blue', p => { const a = am(F('bandpass', 700, 1.4, p), 24, .4, .42); drone('sawtooth', 96, a); const b = am(F('bandpass', 4300, 9, p), .8, .2, .2); src(noise, b, { loop: true }); });
  }
  let bird = 4;
  function update(dt, s) { // s: مسافات العناصر من اللاعب
    if (!ready) return; const T = ac.currentTime, set = (k, v) => loops[k].gain.setTargetAtTime(v, T, .15), q = s.quiet ? .45 : 1, w = 1 - clamp((s.edge - 1) / 17, 0, 1);
    set('fall', (.05 + w * .15) * q); set('fall2', (.06 + w * .14) * q); set('stream', (.008 + w * .02) * q); set('wind', .26 * q); set('portal', Math.pow(1 - clamp(s.portal / 8, 0, 1), 1.6) * .55);
    for (const m of s.monsters) { set(m.kind, s.quiet ? 0 : Math.pow(1 - clamp((m.dist || 30) / 15, 0, 1), 1.7) * .62); loops[m.kind].pn && loops[m.kind].pn.setTargetAtTime(clamp((m.x - s.x) / 14, -.8, .8), T, .1); }
    bird -= dt; if (bird < 0) { bird = 5 + R() * 9; const p = pan(R() * 1.6 - .8, bus.amb), n = 2 + R() * 4 | 0, f = 2300 + R() * 1500; for (let i = 0; i < n; i++) { const at = T + i * (.11 + R() * .05), e = G(0, p); env(e.gain, at, .02, .07, .08); const o = osc('sine', f, e, at, .14); o.frequency.setValueAtTime(f * .9, at); o.frequency.exponentialRampToValueAtTime(f * (1.15 + R() * .3), at + .05); o.frequency.exponentialRampToValueAtTime(f * .85, at + .1); } }
  }
  function step(run, stone = 1) { if (!ready) return; const T = ac.currentTime, g = .27 + run * .2, k = .88 + R() * .26, p = pan(R() * .2 - .1, bus.sfx); burst(T, 2300 * k, 700 * k, .055 + run * .02, g * 1.15, p, 'bandpass', 1.1); burst(T + .018, 4600 * k, 3000, .03, g * .4, p); tone(T, 145 * k, .07, g * 1.1, p, 'sine', 62); if (R() < .5) burst(T + .05, 3300, 1500, .05, g * .22, p); }
  /* زئير بصوت مختلف لكل وحش */
  const VOX = { purple: { f: 74, e: 38, len: 1.25, fm: [330, 720, 1900], am: 27, n: .5, d: 5, g: 1 }, dragon: { f: 160, e: 72, len: 1.05, fm: [620, 1500, 3100], am: 46, n: 1.0, d: 4, g: .8 }, fire: { f: 96, e: 44, len: 1.2, fm: [420, 980, 2300], am: 34, n: .8, d: 8, g: .9 }, blue: { f: 310, e: 128, len: .8, fm: [900, 1900, 3900], am: 58, n: .55, d: 3, g: .62 } };
  function roar(k, x, dist, power = 1) {
    if (!ready) return; const v = VOX[k], T = ac.currentTime + .01, a = Math.pow(1 - clamp(dist / 19, 0, 1), 1.3) * power * v.g; if (a < .02) return; const L = v.len * (.8 + R() * .35), k2 = .92 + R() * .16, out = pan((x - (update.x || 0)) / 14, bus.mon), e = G(0, out); e.connect(rev); e.gain.setValueAtTime(.0001, T); e.gain.exponentialRampToValueAtTime(a, T + .07); e.gain.setValueAtTime(a, T + L * .45); e.gain.exponentialRampToValueAtTime(.0001, T + L);
    const ws = shaper(v.d), am = G(.6, ws), lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = v.am; lg.gain.value = .45; lfo.connect(lg); lg.connect(am.gain); lfo.start(T); lfo.stop(T + L); v.fm.forEach((f, i) => { const b = F('bandpass', f * k2, i ? 4 : 2.2, e); b.frequency.setValueAtTime(f * .75, T); b.frequency.linearRampToValueAtTime(f * 1.2 * k2, T + L * .3); b.frequency.linearRampToValueAtTime(f * .7, T + L); ws.connect(b); }); ws.connect(F('lowpass', 210, .7, e));
    for (const [d, t] of [[1, 'sawtooth'], [1.013, 'sawtooth'], [.5, 'square']]) { const o = osc(t, v.f, G(.34, am), T, L); o.frequency.setValueAtTime(v.f * d * k2 * .8, T); o.frequency.linearRampToValueAtTime(v.f * d * k2 * 1.25, T + L * .22); o.frequency.exponentialRampToValueAtTime(v.e * d, T + L); } src(noise, G(v.n * .5, am), { at: T, len: L, rate: .7 });
    if (k === 'fire') burst(T + .1, 500, 1900, L * .8, a * .6, out, 'bandpass', .5); if (k === 'blue') for (let i = 0; i < 3; i++) tone(T + .1 + i * .07, 2600 + R() * 1500, .18, a * .07, out, 'triangle');
  }
  function scream() { // صرخة كرتونية «آآآه» تنزلق للأسفل مع الابتعاد
    if (!ready) return; const T = ac.currentTime, L = 1.9, e = G(0, bus.sfx), lp = F('lowpass', 5200, .3, e); e.connect(rev); lp.frequency.setValueAtTime(5200, T); lp.frequency.exponentialRampToValueAtTime(600, T + L); e.gain.setValueAtTime(.0001, T); e.gain.exponentialRampToValueAtTime(.75, T + .05); e.gain.setValueAtTime(.7, T + .8); e.gain.exponentialRampToValueAtTime(.0001, T + L); const mixg = G(1, lp), vb = ac.createOscillator(), vg = ac.createGain(); vb.frequency.value = 7.5; vg.gain.value = 16; vb.connect(vg); vb.start(T); vb.stop(T + L); const inn = shaper(1.6);
    for (const [f, q, g] of [[820, 7, 1], [1250, 8, .75], [2900, 10, .4], [3700, 10, .2]]) { const b = F('bandpass', f, q, G(g * 2.1, mixg)); inn.connect(b); } inn.connect(G(.12, mixg)); for (const d of [1, 1.006]) { const o = osc('sawtooth', 430, G(.42, inn), T, L); o.frequency.setValueAtTime(360 * d, T); o.frequency.exponentialRampToValueAtTime(620 * d, T + .16); o.frequency.setValueAtTime(610 * d, T + .5); o.frequency.exponentialRampToValueAtTime(175 * d, T + L); vg.connect(o.frequency); } src(noise, G(.06, inn), { at: T, len: L });
  }
  const S = {
    init, update: (dt, s) => { update.x = s.x; update(dt, s); }, step, roar, scream, get ctx() { return ac; },
    setVolume(v) { vol = v; apply(); }, setMuted(m) { muted = m; apply(); }, get muted() { return muted; }, get volume() { return vol; },
    click() { if (!ready) return; const T = ac.currentTime; tone(T, 520, .06, .22, bus.ui, 'triangle', 300); burst(T, 2600, 1200, .03, .16, bus.ui); },
    coin() { if (!ready) return; const T = ac.currentTime; tone(T, 1318, .09, .16, bus.ui, 'square'); tone(T + .07, 1976, .32, .16, bus.ui, 'square'); tone(T + .07, 3952, .2, .05, bus.ui); },
    point() { if (!ready) return; const T = ac.currentTime; [0, 1, 2].forEach(i => tone(T + i * .06, 1046 * Math.pow(1.26, i), .25, .16, bus.ui, 'triangle')); },
    heart() { if (!ready) return; const T = ac.currentTime; tone(T, 420, .28, .32, bus.ui, 'triangle', 190); tone(T + .2, 300, .42, .32, bus.ui, 'triangle', 95); burst(T, 1400, 300, .2, .16, bus.ui); },
    question() { if (!ready) return; const T = ac.currentTime; burst(T, 400, 3600, .42, .16, bus.ui, 'bandpass', .7); [523, 659, 784].forEach((f, i) => tone(T + .24 + i * .1, f, .6, .13, bus.ui, 'sine')); },
    success() { if (!ready) return; const T = ac.currentTime, o = G(1, bus.sfx); o.connect(rev); [523, 659, 784, 1046, 1318, 1568].forEach((f, i) => { tone(T + i * .085, f, .75, .17, o, 'triangle'); tone(T + i * .085, f * 2.01, .5, .05, o); }); for (let i = 0; i < 16; i++) tone(T + .5 + R() * 1.1, 2100 + R() * 3200, .28, .035, o); burst(T + .45, 2500, 8000, 1, .07, o, 'highpass'); },
    gate() { if (!ready) return; const T = ac.currentTime; burst(T, 260, 120, .7, .32, bus.sfx, 'lowpass'); tone(T, 196, .9, .14, bus.sfx, 'triangle', 392); },
    rumble(len = 1.6) { if (!ready) return; const T = ac.currentTime, e = G(0, bus.sfx); e.gain.setValueAtTime(.001, T); e.gain.linearRampToValueAtTime(.95, T + .3); e.gain.setValueAtTime(.95, T + len * .6); e.gain.linearRampToValueAtTime(.001, T + len); src(brown, F('lowpass', 210, .8, e), { at: T, len, rate: .9 }); for (let i = 0; i < 9; i++) burst(T + R() * len * .8, 900 + R() * 1600, 300, .08 + R() * .1, .16 + R() * .16, bus.sfx); },
    crack() { if (!ready) return; const T = ac.currentTime; for (let i = 0; i < 7; i++) burst(T + i * .045 + R() * .03, 3200 * (.6 + R()), 600, .05, .42 * (1 - i * .09), bus.sfx, 'bandpass', 1.4); tone(T, 120, .22, .5, bus.sfx, 'sine', 45); },
    collapse() { if (!ready) return; const T = ac.currentTime; burst(T, 900, 90, 1.2, .8, bus.sfx, 'lowpass', .6); for (let i = 0; i < 13; i++) { const t = T + R() * 1.1; burst(t, 500 + R() * 1200, 180, .12, .3, bus.sfx); tone(t, 150 + R() * 70, .12, .22, bus.sfx, 'sine', 50); } const w = tone(T + .15, 900, 1.6, .10, bus.sfx, 'sine', 130); },
    thud() { if (!ready) return; const T = ac.currentTime; tone(T, 95, .4, .7, bus.sfx, 'sine', 30); burst(T, 300, 80, .35, .4, bus.sfx, 'lowpass'); },
    hit() { if (!ready) return; const T = ac.currentTime; tone(T, 210, .22, .8, bus.sfx, 'sine', 48); burst(T, 1900, 260, .18, .75, bus.sfx, 'bandpass', .6); burst(T + .12, 700, 200, .22, .3, bus.sfx); const v = tone(T + .05, 520, .3, .16, bus.sfx, 'sawtooth', 240); },
    teleport() { if (!ready) return; const T = ac.currentTime, o = G(1, bus.sfx); o.connect(rev); burst(T, 300, 5200, .55, .4, o, 'bandpass', 2.4); burst(T + .5, 5200, 350, .7, .32, o, 'bandpass', 2.4); [440, 554, 659, 880, 1108].forEach((f, i) => { tone(T + i * .05, f, .55, .11, o, 'sine', f * 2); tone(T + .5 + i * .05, f * 2, .7, .08, o, 'triangle', f); }); tone(T, 60, 1.1, .4, o, 'sine', 130); },
    over() { if (!ready) return; const T = ac.currentTime, o = G(1, bus.ui); o.connect(rev); [392, 349, 311, 233].forEach((f, i) => { tone(T + i * .3, f, .8, .2, o, 'triangle'); tone(T + i * .3, f / 2, .9, .2, o, 'sine'); }); },
    win() { if (!ready) return; S.success(); const T = ac.currentTime + .8, o = G(1, bus.ui); o.connect(rev); [523, 659, 784, 1046].forEach(f => tone(T, f, 1.8, .12, o, 'triangle')); },
    suspend(s) { if (ac) (s ? ac.suspend() : ac.resume()).catch(() => {}); }
  };
  return S;
})();
