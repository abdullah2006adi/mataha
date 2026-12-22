/* ===== إدارة اللعبة: الحالات والتحكم والكاميرا والجولات ===== */
const $ = s => document.querySelector(s), PITCH = 52 * Math.PI / 180, D2R = Math.PI / 180;
const Game = (() => {
  const LIVES = 10, START_COINS = 1000, WALK = 3.7, RUN = 6.7;
  const stage = $('#stage'), canvas = $('#view'); let renderer, camera, rot = false, vw = 1, vh = 1;
  const G = { state: 'boot', prev: '', lives: LIVES, coins: START_COINS, correct: 0, wrong: 0, hits: 0, qi: 0, order: [], slots: [0, 1, 2, 3], safe: 0, heroField: new Uint16Array(MAP.N), monsters: [], hero: null, zoom: 1, paused: false, diff: 'medium', ai: null, phases: 1, get phaseLen() { return Math.max(1, Math.ceil(this.order.length / 5)); }, get level() { return 1 + Math.floor(this.qi / this.phaseLen); }, get q() { return this.order[this.qi]; } };
  /* قوة الوحوش في المرحلة الحالية: تُقسم الأسئلة إلى خمس مراحل كحد أقصى، وتزيد القوة مع كل مرحلة */
  function tuneAI() { G.phases = Math.max(1, Math.ceil(G.order.length / G.phaseLen)); const p = G.phases > 1 ? clamp((G.level - 1) / (G.phases - 1), 0, 1) : 0, o = { cap: 6.55 }; for (const [k, v] of Object.entries(DIFFICULTY[G.diff])) if (Array.isArray(v)) o[k] = mixN(v[0], v[1], p); o.flank = Math.round(o.flank); G.ai = o; }
  const wait = s => ({ s }), rnd = (a, b) => a + Math.random() * (b - a), ease = t => t * t * (3 - 2 * t);

  /* ---------- مشاهد متسلسلة (coroutines) تتوقف مع الإيقاف المؤقت ---------- */
  let seqs = [];
  const run = g => { const s = { g, t: 0 }; seqs.push(s); return s; };
  const begin = (st, g) => { G.state = st; run(g); }; // تتغير الحالة فورًا فلا يبدأ حدثان معًا
  const stopAll = () => { seqs = []; };
  function stepSeqs(dt) { for (const s of seqs.slice()) { s.t -= dt; let guard = 0; while (s.t <= 0 && guard++ < 50) { s.dt = dt; const r = s.g.next(dt); if (r.done) { seqs = seqs.filter(x => x !== s); break; } if (r.value && r.value.s) s.t += r.value.s; else { s.t = 0; break; } } if (s.t <= 0) s.t = 1e-6; } }
  function* tween(sec, f) { let t = 0; while (t < 1) { const dt = yield; t = Math.min(1, t + (dt || .016) / sec); f(t); } }

  /* ---------- الكاميرا ---------- */
  const cam = { x: 0, y: 0, z: 0, yaw: 0, pitch: PITCH, d: 60, shake: 0, sx: 0, sy: 0 }, fit = { d: 60, z: 0 }; let focus = null, camRate = 3.2;
  const V = new THREE.Vector3();
  function applyCam(c) { const cp = Math.cos(c.pitch), sp = Math.sin(c.pitch); camera.position.set(c.x + Math.sin(c.yaw) * cp * c.d + c.sx, c.y + sp * c.d + c.sy, c.z + Math.cos(c.yaw) * cp * c.d); camera.lookAt(c.x + c.sx, c.y + c.sy, c.z); }
  function fitCamera() { // نحسب المسافة التي تُظهر المتاهة كاملة تحت لوحة السؤال
    const pts = [[-25, 2, -15], [25, 2, -15], [-6, 2.2, -19.8], [6, 2.2, -19.8], [-25.4, 0, 17.4], [25.4, 0, 17.4]], hi = .645, lo = -.985; let d = 60, z = 0; const c = { x: 0, y: 0, yaw: 0, pitch: PITCH, sx: 0, sy: 0 };
    for (let i = 0; i < 40; i++) { applyCam({ ...c, d, z }); camera.updateMatrixWorld(); let a = 9, b = -9, m = 0; for (const p of pts) { V.set(...p).project(camera); a = Math.min(a, V.y); b = Math.max(b, V.y); m = Math.max(m, Math.abs(V.x)); } d *= 1 + (Math.max((b - a) / (hi - lo), m / .99) - 1) * .7; z += ((hi + lo) / 2 - (a + b) / 2) * d * .24; if (!isFinite(d + z)) { d = 60; z = 0; break; } }
    fit.d = clamp(d, 40, 150); fit.z = z;
  }
  const ZOOMS = [.70, .84, 1];
  function gameCam() { const k = ZOOMS[G.zoom], h = G.hero, f = (1 - k) * 1.12; return { x: h.x * f, y: 0, z: fit.z + h.z * f - (1 - k) * 4, yaw: 0, pitch: PITCH, d: fit.d * k }; }
  let menuT = 0;
  function updateCam(dt) {
    let t; if (G.state === 'menu') { menuT += dt; const a = Math.sin(menuT * .11) * .4 + .3; t = { x: 8.6 * Math.cos(a), y: 1.6, z: 1.4 - 8.6 * Math.sin(a), yaw: a, pitch: (27 + 4 * Math.sin(menuT * .09)) * D2R, d: 34 }; G.hero.tyaw = a - .25; } else t = focus || gameCam();
    const k = 1 - Math.exp(-camRate * dt); for (const q of ['x', 'y', 'z', 'yaw', 'pitch', 'd']) cam[q] += (t[q] - cam[q]) * k;
    cam.shake = Math.max(0, cam.shake - dt * 1.1); const s = cam.shake * cam.shake * .5, T = World.time.value; cam.sx = Math.sin(T * 47) * s; cam.sy = Math.sin(T * 59 + 1) * s; applyCam(cam);
  }

  /* ---------- الإدخال ---------- */
  const keys = new Set(), joy = { on: false, id: null, x: 0, y: 0, cx: 0, cy: 0 }; let held = 0;
  const KEYMAP = { ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd', ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r' };
  const typing = e => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
  addEventListener('keydown', e => { if (typing(e)) return; const k = KEYMAP[e.code]; if (k) { keys.add(k); if (G.state !== 'menu' && !UI.modal()) e.preventDefault(); } if (e.repeat) return; if (e.code === 'Escape' || e.code === 'KeyP') UI.escape(); if (e.code === 'KeyM') UI.mute(); if (e.code === 'KeyC') UI.zoom(); });
  addEventListener('keyup', e => { const k = KEYMAP[e.code]; if (k) keys.delete(k); });
  addEventListener('blur', () => { keys.clear(); endJoy(); });
  const pt = e => rot ? { x: e.clientY, y: innerWidth - e.clientX } : { x: e.clientX, y: e.clientY };
  const jz = $('#joyzone'), jb = $('#joy'), jk = $('#knob');
  function endJoy() { joy.on = false; joy.id = null; joy.x = joy.y = 0; jk.style.transform = ''; jb.classList.remove('on'); jb.style.left = jb.style.top = jb.style.bottom = ''; }
  jz.addEventListener('pointerdown', e => { if (joy.on || (e.pointerType === 'mouse' && !document.body.classList.contains('touch'))) return; e.preventDefault(); try { jz.setPointerCapture(e.pointerId); } catch (_) {} const p = pt(e), r = jb.offsetWidth / 2; joy.on = true; joy.id = e.pointerId; joy.cx = clamp(p.x, r * .75, vw); joy.cy = clamp(p.y, r, vh - r * .75); jb.style.left = joy.cx - r + 'px'; jb.style.top = joy.cy - r + 'px'; jb.style.bottom = 'auto'; jb.classList.add('on'); moveJoy(p); });
  function moveJoy(p) { const R = jb.offsetWidth * .36; let dx = p.x - joy.cx, dy = p.y - joy.cy; const l = Math.hypot(dx, dy), m = Math.min(1, l / R); if (l > 1) { dx /= l; dy /= l; } jk.style.transform = `translate(${dx * m * R}px,${dy * m * R}px)`; const z = m < .16 ? 0 : m; joy.x = dx * z; joy.y = dy * z; }
  jz.addEventListener('pointermove', e => { if (joy.on && e.pointerId === joy.id) moveJoy(pt(e)); });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) jz.addEventListener(n, e => { if (e.pointerId === joy.id) endJoy(); });
  addEventListener('contextmenu', e => { if (e.target.closest('#stage') && !typing(e)) e.preventDefault(); });
  addEventListener('touchstart', () => document.body.classList.add('touch'), { once: true, passive: true });
  function input() { let x = (keys.has('r') ? 1 : 0) - (keys.has('l') ? 1 : 0), z = (keys.has('d') ? 1 : 0) - (keys.has('u') ? 1 : 0); if (x || z) { const l = Math.hypot(x, z); return { x: x / l, z: z / l, m: 1 }; } if (joy.on) { const m = Math.hypot(joy.x, joy.y); if (m > .01) return { x: joy.x / m, z: joy.y / m, m }; } return null; }

  /* ---------- حركة اللاعب ---------- */
  function moveHero(dt) {
    const h = G.hero, i = input(); let want = 0;
    if (i) { held += dt; const full = i.m > .82; want = full && held > .5 ? RUN : mixN(1.7, WALK, clamp(i.m / .8, 0, 1)); h.tyaw = Math.atan2(i.x, i.z); } else held = 0;
    h.speed = i ? damp(h.speed, want, h.speed < want ? 9 : 7, dt) : damp(h.speed, 0, 13, dt); if (!i && h.speed < .08) h.speed = 0;
    if (h.speed > 0) {
      const ox = h.x, oz = h.z, a = i ? h.tyaw : h.yaw, n = Math.max(1, Math.ceil(h.speed * dt / .2)); for (let k = 0; k < n; k++) { h.x += Math.sin(a) * h.speed * dt / n; h.z += Math.cos(a) * h.speed * dt / n; const hit = MAP.collide(h, h.r); if (hit && i) cornerAssist(h, i, dt / n); }
      const mv = Math.hypot(h.x - ox, h.z - oz) / dt; if (mv < h.speed * .6) h.speed = damp(h.speed, Math.max(mv, i ? .6 : 0), 14, dt); // لا يركض في مكانه أمام الجدار
    }
    h.x = clamp(h.x, -24.1, 24.1); h.z = clamp(h.z, -19, 16.1);
  }
  /* مساعدة عند الزوايا: ينزلق اللاعب حول حافة الجدار بدل أن يعلق بها */
  function cornerAssist(h, i, dt) { if (Math.abs(i.x) > .25 && Math.abs(i.z) > .25) return; const ax = Math.abs(i.x) > Math.abs(i.z); for (const s of [1, -1]) for (const o of [.35, .7]) { const p = ax ? { x: h.x + Math.sign(i.x) * .35, z: h.z + s * o } : { x: h.x + s * o, z: h.z + Math.sign(i.z) * .35 }, q = { ...p }; if (!MAP.collide(q, h.r * .96)) { if (ax) h.z += s * 2.6 * dt; else h.x += s * 2.6 * dt; return; } } }

  /* ---------- بوابات الانتقال ---------- */
  let portalLock = -1;
  function checkPortals() {
    const h = G.hero; if (portalLock >= 0) { const p = MAP.portals[portalLock]; if (Math.hypot(h.x - p.x, h.z - p.z - .2) > 2.05) portalLock = -1; return; }
    for (const p of MAP.portals) if (Math.abs(h.x - p.x) < 1.25 && h.z > p.z - .6 && h.z < p.z + .95) return void begin('teleport', teleport(p, MAP.portals[1 - p.i]));
  }
  const swirl = (x, z, n = 70) => World.emit(n, i => { const a = Math.random() * 6.28, r = rnd(.3, 1.5); return { x: x + Math.cos(a) * r, y: rnd(.1, 2.6), z: z + Math.sin(a) * r, vx: -Math.sin(a) * 4, vz: Math.cos(a) * 4, vy: rnd(.5, 2.6), drag: 1.6, s0: rnd(.18, .4), s1: 0, t: rnd(.4, .95), add: true, r: .25, G: .75, b: 1.5, a: 1 }; });
  function* teleport(a, b) {
    const h = G.hero; G.state = 'teleport'; h.speed = 0; Sound.teleport(); swirl(h.x, h.z); World.portals[a.i].u.uPow.value = 2; World.portals[b.i].u.uPow.value = 2; const x0 = h.x, z0 = h.z;
    yield* tween(.42, t => { h.scale = 1 - ease(t); h.tyaw += .35; h.yaw = h.tyaw; h.y = t * .8; h.x = mixN(x0, a.x, t); h.z = mixN(z0, a.z + .35, t); h.c.u.uFlash.value = t * .85; h.c.u.uFlashC.value.set('#5fd0ff'); });
    h.x = b.x; h.z = b.z + .5; portalLock = b.i; camRate = 5.5; yield wait(.2); swirl(b.outX, b.outZ, 60);
    yield* tween(.45, t => { h.scale = ease(t); h.y = (1 - t) * .8; h.z = mixN(b.z + .5, b.outZ, ease(t)); h.c.u.uFlash.value = (1 - t) * .85; h.yaw = h.tyaw = (1 - ease(t)) * 7; });
    h.y = 0; h.scale = 1; h.c.u.uFlash.value = 0; World.portals.forEach(p => p.u.uPow.value = 1); G.safe = 1.6; camRate = 3.2; G.state = 'play'; refreshField(true);
  }
  /* انتشار الوحوش: أماكن بداية متباعدة تتغير كل مرة، بعيدة عن اللاعب */
  function spreadMonsters() {
    refreshField(true); const far = MAP.nodes.filter(n => G.heroField[MAP.nearestOpen(n.x, n.z)] > (G.diff === 'easy' ? 200 : G.diff === 'medium' ? 175 : 150)), used = [];
    for (const m of G.monsters.slice().sort(() => Math.random() - .5)) { let best = far[0], bs = -1; for (const n of far) { const i = MAP.nearestOpen(n.x, n.z), s = Math.min(20, ...used.map(u => u.f[i] / 10)) + Math.random() * 5; if (!used.includes(n) && s > bs) { bs = s; best = n; } } used.push(best); m.home([best.x, best.z]); }
  }

  /* ---------- الاصطدام بالوحش ---------- */
  function checkMonsters() { if (G.safe > 0) return; const h = G.hero; for (const m of G.monsters) { const fx = Math.sin(m.yaw) * .7, fz = Math.cos(m.yaw) * .7; if (Math.hypot(h.x - m.x - fx, h.z - m.z - fz) < 1.5 || Math.hypot(h.x - m.x + fx, h.z - m.z + fz) < 1.35) return void begin('hit', hitBy(m)); } }
  function* hitBy(m) {
    const h = G.hero; G.state = 'hit'; G.hits++; h.speed = 0; m.speed = 0; m.tyaw = Math.atan2(h.x - m.x, h.z - m.z); m.jaw = 1.3; Sound.roar(m.kind, m.x, 0, 1.15); Sound.hit(); cam.shake = 1; const a = Math.atan2(h.x - m.x, h.z - m.z); h.yaw = h.tyaw = a + Math.PI; h.scream = 1;
    World.emit(46, () => { const q = Math.random() * 6.28, v = rnd(2, 7); return { x: h.x, y: 1.4, z: h.z, vx: Math.cos(q) * v, vz: Math.sin(q) * v, vy: rnd(1, 6), g: 9, drag: 1, floor: true, s0: rnd(.16, .38), s1: .03, t: rnd(.4, .9), add: true, r: 1.5, G: rnd(.4, 1), b: .15 }; }); World.emit(16, () => ({ x: h.x + rnd(-.5, .5), y: .2, z: h.z + rnd(-.5, .5), vx: rnd(-2, 2), vz: rnd(-2, 2), vy: rnd(.3, 1.4), drag: 2, s0: .5, s1: 1.7, t: .8, a: .4, r: .75, G: .58, b: .38 }));
    UI.flash('red'); loseLife(); focus = { x: h.x, y: .8, z: h.z, yaw: 0, pitch: PITCH, d: Math.max(27, fit.d * .4) }; camRate = 5;
    yield* tween(.5, t => { m.attack = Math.sin(Math.min(1, t * 1.6) * Math.PI); const v = (1 - t) * 6; h.x += Math.sin(a) * v * .016; h.z += Math.cos(a) * v * .016; MAP.collide(h, h.r); h.y = Math.sin(t * Math.PI) * 1.05; h.hit = Math.min(1, t * 1.8); h.c.u.uFlashC.value.set('#ff4030'); h.c.u.uFlash.value = (1 - t) * .7; });
    m.attack = 0; h.y = 0; h.scream = 0; Sound.thud(); cam.shake = .5; UI.toast('أمسك بك الوحش!', 'bad'); if (G.lives <= 0) { yield wait(1); return gameOver(); }
    yield wait(.95); yield* respawn(); G.state = 'play';
  }
  function loseLife() { G.lives = Math.max(0, G.lives - 1); Sound.heart(); UI.hud('heart'); }
  function* respawn() { UI.wipe(true); yield wait(.42); const h = G.hero; h.place(MAP.start.x, MAP.start.z); spreadMonsters(); World.rooms.forEach(r => { r.reset(); r.idle(); r.label.material.opacity = 1; }); focus = null; portalLock = -1; Object.assign(cam, gameCam()); camRate = 3.2; G.safe = Math.max(2.2, G.ai.grace); h.blink = 2.2; keysHeldReset(); refreshField(true); UI.wipe(false); yield wait(.25); }
  const keysHeldReset = () => { held = 0; };

  /* ---------- بوابات الإجابات ---------- */
  function checkGates() { const h = G.hero; h.tcrouch = 0; for (const r of World.rooms) { const dx = Math.abs(h.x - r.cx), dz = h.z - r.doorZ; if (dx < 1.05 && dz < 2 && dz > -.5) h.tcrouch = clamp((2 - dz) / .8, 0, 1); if (dx < .95 && dz < .62 && dz > -1) return void begin('enter', enterGate(r)); } }
  function* enterGate(r) {
    const slot = G.slots[r.id], right = slot === G.q.c - 1, h = G.hero; G.state = 'enter'; // الصواب مرتبط برقم الإجابة لا بمكان البوابة
    Sound.gate(); const D = Math.max(26, fit.d * .34); focus = { x: r.cx, y: .8, z: r.doorZ, yaw: 0, pitch: PITCH - .30, d: D }; camRate = 4.5; h.tcrouch = 1; if (right) { r.glow('#35ff74', .9, .15); World.emit(34, () => ({ x: r.cx + rnd(-1.2, 1.2), y: rnd(.1, 2.4), z: r.doorZ + rnd(-.2, .9), vy: rnd(.6, 2.2), s0: rnd(.14, .3), s1: 0, t: rnd(.5, 1.1), add: true, r: .3, G: 1.5, b: .5 })); } else r.glow('#ffe0a0', .55);
    const x0 = h.x, z0 = h.z, zi = r.doorZ - 1.35, L = Math.hypot(zi - z0, r.cx - x0), dur = L / 2.1; h.tyaw = Math.PI; // يدخل منحنيًا تحت العتبة
    run((function* () { yield* tween(dur, t => { r.label.material.opacity = 1 - t; }); })());
    yield* tween(dur, t => { h.x = mixN(x0, r.cx, ease(Math.min(1, t * 1.6))); h.z = mixN(z0, zi, t); h.speed = 2.1; });
    h.tcrouch = 0; focus = { x: r.cx, y: .4, z: r.pitZ + .3, yaw: 0, pitch: PITCH + (right ? -.02 : .13), d: D }; camRate = 3; const z1 = h.z; yield* tween(1.05, t => { h.z = mixN(z1, r.pitZ + .1, t); h.speed = 2.4 * (1 - t * .5); }); h.speed = 0;
    if (right) yield* success(r); else yield* failure(r);
  }
  function* success(r) {
    const h = G.hero; h.tyaw = 0; Sound.success(); G.correct++; const gain = 100 * G.q.d; G.coins += gain; let on = true;
    run((function* () { let t = 0; while (on) { t += (yield) || .016; r.glow('#35ff74', .95, .30 + .16 * Math.sin(t * 6)); } })());
    const CONF = ['#ffd23a', '#ff5a8a', '#4fd8ff', '#7dff6a', '#ffffff', '#ff9a3a'].map(World.rgb); const pop = n => World.emit(n, i => ({ ...CONF[i % 6], x: r.cx + (i % 2 ? 1 : -1) * rnd(2.4, 3.6), y: rnd(.2, 1), z: r.pitZ + rnd(-1, 1), vx: rnd(-3, 3), vz: rnd(-2, 2), vy: rnd(6, 12), g: 9.5, drag: .9, floor: true, s0: rnd(.24, .4), s1: .2, t: rnd(1.3, 2.4), a: -.999 })); const ring = () => World.emit(50, (i, n) => { const a = i / n * 6.28; return { x: r.cx, y: .4, z: r.pitZ, vx: Math.cos(a) * 6, vz: Math.sin(a) * 5, vy: 1.6, drag: 1.3, s0: .42, s1: .05, t: 1.1, add: true, r: .35, G: 1.5, b: .5 }; });
    pop(90); ring(); UI.flash('green'); UI.toast(['أحسنت! إجابة صحيحة', 'رائع! واصل التقدم', 'ممتاز! إجابة موفقة', 'بارك الله فيك'][G.correct % 4], 'good', '+' + gain); UI.hud('check'); yield wait(.35); Sound.point(); UI.hud('coin');
    yield* tween(.3, t => { h.cheer = t; }); yield wait(.55); pop(60); yield wait(.75); yield* tween(.3, t => { h.cheer = 1 - t; }); yield wait(.2); on = false;
    if (G.qi + 1 >= G.order.length) return victory(); G.qi++; yield* nextRound();
  }
  function* failure(r) {
    const h = G.hero; G.wrong++; h.tyaw = 0; yield wait(.42); Sound.rumble(1.9); // توقف قصير ثم اهتزاز الأرض
    let shaking = true; run((function* () { while (shaking) { yield; cam.shake = Math.max(cam.shake, .5); h.x = r.cx + Math.sin(World.time.value * 60) * .025; if (Math.random() < .3) World.emit(1, () => ({ x: r.pitX + rnd(-2.4, 2.4), y: .1, z: r.pitZ + rnd(-1.8, 1.8), vy: rnd(.8, 2), s0: .3, s1: 1, t: .7, a: .35, r: .78, G: .62, b: .42 })); } })());
    r.glow('#ff5030', .7, .1); h.scream = .35; Sound.crack(); yield* tween(.3, t => r.crackTo(t * .45)); yield wait(.2); Sound.crack(); yield* tween(.4, t => r.crackTo(.45 + t * .55));
    r.open(); const T0 = r.tiles.map(t => t.d * .16 + Math.random() * .16), rv = r.tiles.map(() => [rnd(-1.6, 1.6), rnd(-1.6, 1.6)]);
    yield* tween(.55, t => { r.tiles.forEach((q, i) => { q.m.position.y = -.21 - .55 * ease(t) * clamp(1.25 - q.d * .3, .3, 1); q.m.rotation.x = Math.sin(t * 20 + i) * .025 * t + (q.z - r.pitZ) * -.05 * t; q.m.rotation.z = (q.x - r.pitX) * .05 * t; }); h.y = -.5 * ease(t); });
    r.crackTo(0); Sound.collapse(); cam.shake = 1; shaking = false; const y0 = r.tiles.map(q => q.m.position.y);
    World.emit(60, () => ({ x: r.pitX + rnd(-2.5, 2.5), y: rnd(-.4, .4), z: r.pitZ + rnd(-1.9, 1.9), vx: rnd(-1, 1), vz: rnd(-1, 1), vy: rnd(1, 4), drag: 1.8, s0: rnd(.4, .8), s1: rnd(1.4, 2.6), t: rnd(.8, 1.6), a: .42, r: .78, G: .62, b: .43 }));
    run((function* () { let t = 0; while (t < 2) { t += (yield) || .016; r.tiles.forEach((q, i) => { const s = t - T0[i]; if (s > 0) { q.m.position.y = y0[i] - 9 * s * s; q.m.rotation.x = rv[i][0] * s; q.m.rotation.z = rv[i][1] * s; } }); } })());
    h.scream = 1; // لحظة معلّقة في الهواء ثم السقوط
    yield* tween(.42, t => { h.fall = t; h.y = -.5 + Math.sin(t * Math.PI) * .28; }); Sound.scream(); let v = 0; const ys = h.y; let yy = ys;
    yield* tween(1.75, t => { v += 9.5 * .0167; yy = ys - 11 * Math.pow(t, 1.9); h.y = yy; h.yaw = h.tyaw = Math.sin(t * 9) * .5; h.x = r.cx + Math.sin(t * 7) * .25; h.scale = 1 - t * .25; h.c.u.uFade.value = clamp((t - .35) / .5, 0, 1); });
    h.scale = 0; Sound.thud(); World.emit(18, () => ({ x: r.pitX + rnd(-1, 1), y: -1, z: r.pitZ + rnd(-.6, .6), vy: rnd(1, 2.4), s0: .5, s1: 1.8, t: 1.1, a: .3, r: .8, G: .66, b: .48 })); G.slotsWrong.add(r.id); loseLife(); UI.flash('red'); UI.toast('إجابة غير صحيحة', 'bad', G.lives ? 'حاول مرة أخرى' : ''); yield wait(1.35);
    if (G.lives <= 0) return gameOver(); yield* respawn(); paintAnswers(); G.state = 'play';
  }

  /* ---------- الجولات ---------- */
  const paintAnswers = () => World.rooms.forEach(r => r.setText(G.q.a[G.slots[r.id]], G.slotsWrong.has(r.id) ? 'wrong' : ''));
  function deal(first) { let s = [0, 1, 2, 3]; if (!first) { const old = G.slots.join(); do for (let i = 3; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [s[i], s[j]] = [s[j], s[i]]; } while (s.join() === old); } G.slots = s; G.slotsWrong = new Set(); paintAnswers(); World.rooms.forEach(r => { r.reset(); r.idle(); r.label.material.opacity = 1; }); scatterCoins(); }
  function* nextRound(first) {
    const h = G.hero; UI.wipe(true); UI.board(false); yield wait(.45); deal(first); h.place(MAP.start.x, MAP.start.z); tuneAI(); spreadMonsters(); portalLock = -1; focus = { x: 0, y: 0, z: fit.z, yaw: 0, pitch: PITCH, d: fit.d * 1.04 }; Object.assign(cam, focus, { d: fit.d * 1.2, pitch: PITCH - .12 }); camRate = 2.2; G.state = 'question'; UI.hud(); UI.wipe(false); yield wait(.15); Sound.question(); UI.board(true, G.q, G.qi + 1, G.order.length);
    let t = 0; const need = first ? 2.6 : 2.0; while (t < need) { t += (yield) || .016; if (t > .9 && input()) break; } UI.dock(); focus = null; camRate = 3; G.safe = G.ai.grace; refreshField(true); G.state = 'play'; if (G.qi && G.qi % G.phaseLen === 0) { UI.toast('الوحوش ازدادت قوة!', 'bad'); UI.hud('level'); }
  }
  function start() { Sound.init(); stopAll(); Object.assign(G, { lives: LIVES, coins: START_COINS, correct: 0, wrong: 0, hits: 0, qi: 0, paused: false }); G.order = Bank.order(!G.played); G.played = true; G.t0 = World.time.value; Sound.suspend(false); UI.show(null); document.body.classList.add('playing'); G.state = 'question'; run(nextRound(G.order[0] === Bank.list[0])); }
  function gameOver() { G.state = 'over'; stopAll(); Sound.over(); UI.end(false); }
  function victory() { G.state = 'win'; stopAll(); Sound.win(); UI.end(true); let t = 0; run((function* () { while (true) { yield wait(.5); const x = rnd(-12, 12), z = rnd(-8, 8), c = World.rgb(['#ffd23a', '#ff5a8a', '#4fd8ff', '#7dff6a'][t++ % 4]); World.emit(46, () => { const a = Math.random() * 6.28, p = Math.random() * 3.14, v = rnd(3, 7); return { ...c, x, y: 7, z, vx: Math.cos(a) * Math.sin(p) * v, vy: Math.cos(p) * v, vz: Math.sin(a) * Math.sin(p) * v, g: 4, drag: 1, s0: .5, s1: .05, t: rnd(.8, 1.4), add: true, r: c.r * 1.6, G: c.G * 1.6, b: c.b * 1.6 }; }); } })()); }
  function menu() { stopAll(); G.state = 'menu'; G.paused = false; focus = null; camRate = 1.4; document.body.classList.remove('playing'); UI.board(false); G.hero.place(MAP.start.x, MAP.start.z); G.monsters.forEach(m => m.home()); World.rooms.forEach(r => { r.reset(); r.idle(); r.label.material.opacity = 0; }); UI.show('start'); }
  function pause(p) { if (p === G.paused || (p && !/play|question|teleport|hit|enter/.test(G.state))) return; G.paused = p; keys.clear(); endJoy(); UI.show(p ? 'pause' : null); Sound.suspend(p); }

  /* ---------- العملات ---------- */
  let coins = []; const QT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -.55), M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), P3 = new THREE.Vector3(), S3 = new THREE.Vector3();
  function scatterCoins() { coins = []; let g = 0; while (coins.length < 14 && g++ < 900) { const i = Math.random() * MAP.N | 0; if (!MAP.open(i) || MAP.clear[i] < 1.3) continue; const x = MAP.cx(i), z = MAP.cz(i); if (Math.hypot(x, z - 1.4) < 3.5 || coins.some(c => Math.hypot(c.x - x, c.z - z) < 4.2) || MAP.portals.some(p => Math.hypot(p.x - x, p.z - z) < 2.5)) continue; coins.push({ x, z, s: 1 }); } }
  function updateCoins(dt) { const T = World.time.value, h = G.hero; for (let i = 0; i < 14; i++) { const c = coins[i]; if (c && c.s > .01 && !c.got && G.state === 'play' && Math.hypot(c.x - h.x, c.z - h.z) < .95) { c.got = true; G.coins += 10; Sound.coin(); UI.hud('coin'); World.emit(12, () => ({ x: c.x, y: 1, z: c.z, vx: rnd(-2, 2), vz: rnd(-2, 2), vy: rnd(1, 4), g: 6, s0: .22, s1: 0, t: .6, add: true, r: 1.5, G: 1, b: .2 })); } if (c && c.got) c.s = Math.max(0, c.s - dt * 4); Q.setFromAxisAngle(UP, T * 2.4 + i); Q.premultiply(QT); const s = c ? c.s : 0; M4.compose(P3.set(c ? c.x : 0, .85 + Math.sin(T * 2.2 + i) * .1 + (c && c.got ? (1 - s) * 1.6 : 0), c ? c.z : 0), Q, S3.setScalar(Math.max(.0001, s))); World.coins.setMatrixAt(i, M4); } World.coins.instanceMatrix.needsUpdate = true; World.coins.visible = G.state !== 'menu'; }

  /* ---------- الحلقة الرئيسية ---------- */
  let fieldT = 0; function refreshField(now) { if (!now && (fieldT -= .016) > 0) return; fieldT = .2; MAP.field(G.hero.x, G.hero.z, G.heroField, 1800); }
  function step(dt) {
    stepSeqs(dt); if (G.state === 'play') { G.safe = Math.max(0, G.safe - dt); moveHero(dt); fieldT -= dt; if (fieldT <= 0) refreshField(true); checkPortals(); if (G.state === 'play') checkGates(); if (G.state === 'play') checkMonsters(); } else if (G.state !== 'enter') G.hero.speed = damp(G.hero.speed, 0, 12, dt);
    const live = G.state === 'play' || G.state === 'question' || G.state === 'menu' || G.state === 'enter' || G.state === 'teleport'; for (const m of G.monsters) { if (live) m.think(dt, G); else { m.speed = damp(m.speed, 0, 8, dt); m.yaw += angDiff(m.yaw, m.tyaw) * Math.min(1, dt * 8); } m.animate(dt, G); }
    G.hero.update(dt); updateCoins(dt); World.particles(dt); updateCam(dt); World.update(dt, camera);
    const h = G.hero; Sound.update(dt, { x: h.x, quiet: G.state === 'menu', edge: Math.min(25 - Math.abs(h.x), 17 - h.z) + 1, portal: Math.min(...MAP.portals.map(p => Math.hypot(p.x - h.x, p.z - h.z))), monsters: G.monsters });
  }
  /* ضبط الجودة تلقائيًا حسب سرعة الجهاز */
  const Q0 = { level: 0, acc: 0, n: 0, cool: 3 }; const LV = [[2, 2048, 1], [1.5, 2048, .85], [1.15, 1024, .6], [.9, 1024, .4], [.7, 512, .3]];
  function setQuality(l) { Q0.level = l = clamp(l, 0, LV.length - 1); const [d, s, f] = LV[l]; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, d)); World.fx = f; const sh = World.sun.shadow; if (sh.mapSize.x !== s) { sh.mapSize.set(s, s); if (sh.map) { sh.map.dispose(); sh.map = null; } } resize(); }
  function watchFps(dt) { if (dt > .25 || document.hidden) return; Q0.cool -= dt; if (Q0.cool > 0) return; Q0.acc += dt; Q0.n++; if (Q0.acc > 1.6) { const fps = Q0.n / Q0.acc; Q0.acc = Q0.n = 0; if (fps < 44 && Q0.level < LV.length - 1) { setQuality(Q0.level + (fps < 22 ? 2 : 1)); Q0.cool = 1.5; } } }
  function resize() {
    const w = innerWidth, h = innerHeight; rot = h > w * 1.05 && matchMedia('(pointer:coarse)').matches; stage.classList.toggle('rot', rot); vw = rot ? h : w; vh = rot ? w : h; stage.style.width = vw + 'px'; stage.style.height = vh + 'px'; if (!renderer) return;
    renderer.setSize(vw, vh, false); camera.aspect = vw / vh; camera.fov = 26; camera.updateProjectionMatrix(); World.pointScale.value = vh * renderer.getPixelRatio() / (2 * Math.tan(13 * D2R)); World.sky.uA.value = vw / vh; fitCamera(); applyCam(cam); UI.fitBoard();
  }
  let last = 0; G.auto = true;
  function frame(t) { requestAnimationFrame(frame); if (!G.auto) return; const raw = (t - last) / 1000 || .016; last = t; try { if (!G.paused) { let d = Math.min(raw, .1); while (d > 0) { const s = Math.min(d, .034); step(s); d -= s; } watchFps(raw); renderer.render(World.scene, camera); } } catch (e) { G.auto = false; UI.fatal(e); } }
  async function boot() {
    try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); } catch (e) { return UI.fatal(new Error('هذا الجهاز أو المتصفح لا يدعم الرسوميات ثلاثية الأبعاد (WebGL).')); }
    renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.08; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; camera = new THREE.PerspectiveCamera(26, 1, 1, 400); canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); UI.fatal(new Error('توقفت بطاقة الرسوميات مؤقتًا.')); });
    try {
      await Promise.race([Promise.all(['900 40px Cairo', '700 40px Cairo', '40px Lalezar'].map(f => document.fonts.load(f, 'أبج 123'))), new Promise(r => setTimeout(r, 3000))]).catch(() => {});
      await World.build(PITCH, p => UI.progress(p * .85)); World.envFrom(renderer); G.hero = new Hero(World.scene); G.hero.onStep = r => { Sound.step(r); const h = G.hero; if (r > .5) World.emit(2, () => ({ x: h.x + rnd(-.2, .2), y: .08, z: h.z + rnd(-.2, .2), vy: .5, s0: .16, s1: .55, t: .45, a: .3, r: .8, G: .66, b: .46 })); }; UI.progress(.9); await new Promise(r => setTimeout(r));
      G.order = Bank.order(true); tuneAI(); G.monsters = Object.keys(MONSTERS).map(k => new Monster(World.scene, k)); const small = Math.min(innerWidth, innerHeight) < 520; G.zoom = small ? 0 : 1; setQuality(matchMedia('(pointer:coarse)').matches ? 1 : 0); refreshField(true); menu(); Object.assign(cam, { x: 0, y: 0, z: 0, yaw: .8, pitch: .5, d: fit.d * .9 }); UI.progress(1); UI.ready(); requestAnimationFrame(frame);
    } catch (e) { UI.fatal(e); }
  }
  addEventListener('resize', resize); addEventListener('orientationchange', () => setTimeout(resize, 250)); document.addEventListener('visibilitychange', () => { if (document.hidden) pause(true); });
  return Object.assign(G, { boot, start, menu, pause, resize, step, input, cam, ZOOMS, render: () => renderer.render(World.scene, camera), info: () => renderer.info.render, coinsList: () => coins, portalLock: () => portalLock, setQuality, run, tuneAI, spreadMonsters, scatterCoins, getFit: () => fit, camera: () => camera, setFocus: f => { focus = f; } });
})();
