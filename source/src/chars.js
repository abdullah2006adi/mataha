/* ===== حركات المغامر والوحوش وذكاء المطاردة ===== */
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), mixN = (a, b, t) => a + (b - a) * t, damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

function addSilhouette(ch, color, opacity) { // ظل ملوّن يظهر الشخصية عندما يحجبها جدار
  const m = new THREE.MeshBasicMaterial({ color, blending: THREE.CustomBlending, blendSrc: THREE.ConstantAlphaFactor, blendDst: THREE.OneMinusConstantAlphaFactor, blendAlpha: opacity, depthFunc: THREE.GreaterDepth, depthWrite: false, toneMapped: false });
  const s = new THREE.SkinnedMesh(ch.mesh.geometry, m); s.frustumCulled = false; s.renderOrder = 1; ch.mesh.renderOrder = 2; ch.root.add(s); s.bind(ch.mesh.skeleton, ch.mesh.bindMatrix); return s;
}

class Hero {
  constructor(scene) {
    this.c = Models.create('hero', { rough: .78, bump: .22, rim: '#ffe9c4' }); scene.add(this.c.root); this.sil = addSilhouette(this.c, '#fff1b8', .5);
    Object.assign(this, { x: 0, z: 0, y: 0, yaw: 0, tyaw: 0, speed: 0, phase: 0, crouch: 0, tcrouch: 0, t: 0, fall: 0, hit: 0, cheer: 0, scream: 0, look: 0, squash: 0, scale: 1, size: 1.27, blink: 0, sway: 0, onStep: null, r: .56 });
  }
  place(x, z, yaw = 0) { Object.assign(this, { x, z, y: 0, yaw, tyaw: yaw, speed: 0, fall: 0, hit: 0, cheer: 0, scream: 0, crouch: 0, tcrouch: 0, scale: 1 }); this.c.u.uFade.value = 0; this.c.u.uFlash.value = 0; this.c.root.visible = true; }
  update(dt) {
    const { b, rest, root } = this.c, t = this.t += dt, S = Math.sin, C = Math.cos;
    const dy = angDiff(this.yaw, this.tyaw); this.yaw += dy * (1 - Math.exp(-13 * dt)); this.sway = damp(this.sway, clamp(-dy * .35, -.25, .25) * Math.min(1, this.speed / 4), 9, dt);
    this.crouch = damp(this.crouch, this.tcrouch, 11, dt);
    const walk = clamp(this.speed / 1.4, 0, 1), run = clamp((this.speed - 3.6) / 2.6, 0, 1), cr = this.crouch, f = this.fall, h = this.hit, ch = this.cheer;
    // طور الخطوة مرتبط بالمسافة المقطوعة حتى لا تنزلق القدمان
    const stride = mixN(2.2, 3.7, run) * mixN(1, .75, cr), old = this.phase; this.phase += this.speed * dt / stride * Math.PI * 2; const ph = this.phase;
    if (walk > .3 && f < .1 && Math.floor((old - Math.PI / 2) / Math.PI) !== Math.floor((ph - Math.PI / 2) / Math.PI)) this.onStep && this.onStep(run);
    const A = walk * mixN(.56, .95, run), K = walk * mixN(.75, 1.55, run), sit = cr * .95, idle = 1 - walk, br = S(t * 2.1) * idle;
    const leg = (q, p) => {
      let th = -S(p) * A - sit, kn = Math.max(0, C(p)) * K + walk * .12 + sit * 1.55; const fl = S(t * 15 + (q === 'L' ? 0 : 2.6));
      th = mixN(th, -.5 + fl * .8, f); kn = mixN(kn, .8 + S(t * 15 + (q === 'L' ? 1.2 : 3.9)) * .7, f); th = mixN(th, -.9 + (q === 'L' ? .25 : 0), h); kn = mixN(kn, .7, h); th -= ch * Math.max(0, S(t * 9)) * .35; kn += ch * Math.max(0, S(t * 9)) * .9;
      b['th' + q].rotation.set(th, 0, (q === 'L' ? 1 : -1) * (cr * .16 + f * .3 + h * .25)); b['sh' + q].rotation.x = kn; b['ft' + q].rotation.x = -(th + kn) * mixN(.75, .35, Math.max(f, run * Math.max(0, C(p)))); return .40 * C(th) + .37 * C(th + kn);
    };
    const reach = Math.max(leg('L', ph), leg('R', ph + Math.PI)), hop = run * Math.abs(S(ph)) * .07 + ch * Math.abs(S(t * 9)) * .32;
    b.hips.position.y = rest.hips.y + (reach - .77) * (1 - f) + hop + br * .004; b.hips.rotation.set(0, S(ph) * .14 * walk, S(ph) * .03 * walk);
    b.spine.rotation.set(.03 * walk + run * .2 + cr * .72 + f * -.15 + h * -.1, 0, this.sway); b.chest.rotation.set(run * .06 + br * .015 + cr * .18, -S(ph) * .26 * walk, 0); b.chest.scale.set(1 + br * .008, 1, 1 + br * .018);
    const look = idle * (1 - cr) * (S(t * .7) * .35 + S(t * .31 + 1) * .25) * (1 - f) * (1 - ch); b.head.rotation.set(-run * .16 - cr * .62 + f * -.25 + h * .3 - ch * .25 + S(ph * 2) * .02 * walk, S(ph) * .10 * walk + look + f * S(t * 9) * .3, 0);
    b.hat.position.y = rest.hat.y + f * (.22 + S(t * 11) * .05); b.hat.rotation.set(run * -.04, 0, f * S(t * 8) * .14);
    const arm = (q, s, p) => {
      const sw = S(p) * walk * mixN(.55, 1.05, run); let x = sw - cr * .5, z = -.2 * s + s * run * .05, e = -(.18 + walk * .18 + run * 1.15 + cr * .7) - Math.max(0, -sw) * .3;
      x = mixN(x, -2.5 + S(t * 19 + s) * .55, f); z = mixN(z, s * (.55 + C(t * 17 + s * 2) * .4), f); e = mixN(e, -.35, f); x = mixN(x, -1.2, h); z = mixN(z, s * .7, h); x = mixN(x, -2.75 + S(t * 9) * .2, ch); z = mixN(z, s * .3, ch); e = mixN(e, -.35, ch);
      b['ua' + q].rotation.set(x, 0, z + s * br * .02); b['la' + q].rotation.set(e, 0, 0); b['ha' + q].rotation.x = -.1;
    };
    arm('L', 1, ph); arm('R', -1, ph + Math.PI);
    const o = clamp(this.scream, 0, 1); b.mouth.scale.setScalar(Math.max(.001, o * (1 + S(t * 24) * .08))); b.smile.scale.setScalar(Math.max(.001, 1 - o));
    root.position.set(this.x, this.y + .015, this.z); root.rotation.set(-h * 1.15 - f * .62, this.yaw, 0, 'YXZ'); if (h > 0) root.position.y += h * .22; root.scale.setScalar(this.scale * this.size);
    root.visible = this.blink > 0 ? S(t * 34) > -.35 : this.scale > .01; this.blink = Math.max(0, this.blink - dt); this.sil.visible = f < .02;
  }
}

const MONSTERS = {
  purple: { name: 'بنفسجي', zone: [-24.5, -14.5, -1, -4.6], home: [-9.6, -10], pts: [[-9.6, -10.6], [-15.4, -11.4], [-19, -10.4], [-15.6, -5.8], [-8.2, -7.6], [-3, -7.6]], walk: 1.45, chase: 4.3, swing: .42, stride: 2.4, scale: 1.32, weight: 1, rim: '#d9a8ff' },
  dragon: { name: 'أخضر', zone: [1, -14.5, 24.5, -4.6], home: [15.6, -10.8], pts: [[15.6, -11], [8.3, -9.8], [19, -10], [15.6, -6], [3, -7.6], [8.2, -5.6], [22.6, -5.8]], walk: 1.75, chase: 4.6, swing: .5, stride: 2.2, scale: 1.32, weight: .7, rim: '#d0ffa0' },
  fire: { name: 'ناري', zone: [7, -3.5, 24.5, 12.6], home: [14.6, 6.9], pts: [[14.6, 6.9], [8.3, 2], [21.6, 6.8], [14.8, 10.8], [21, 10.9], [22.6, 1], [8.4, 6.6]], walk: 1.6, chase: 4.4, swing: .44, stride: 2.3, scale: 1.32, weight: .9, rim: '#ffb060' },
  blue: { name: 'أزرق', zone: [-24.5, 5.2, 4, 16.6], home: [-15.6, 13.6], pts: [[-15.6, 14.6], [-18.6, 12], [-15.5, 7], [-8.4, 6.8], [-8, 15], [2, 15], [-22.6, 6.8]], walk: 2.0, chase: 4.9, swing: .56, stride: 2.1, scale: 1.32, weight: .45, rim: '#c8f2ff' }
};
class Monster {
  constructor(scene, kind) {
    this.kind = kind; this.k = MONSTERS[kind]; this.c = Models.create(kind, { rough: kind === 'dragon' ? .55 : .7, bump: .4, rim: this.k.rim, glow: kind === 'fire' ? 1.25 : 1 }); scene.add(this.c.root); this.sil = addSilhouette(this.c, { purple: '#a050e0', dragon: '#50d050', fire: '#ff7020', blue: '#40b0ff' }[kind], .38);
    this.r = 1.0; this.phase = Math.random() * 6; this.t = Math.random() * 20; this.fields = this.k.pts.map(p => MAP.field(p[0], p[1])); this.speed = 0; this.jaw = 0; this.lookY = 0; this.attack = 0; this.voice = 2 + Math.random() * 5; this.home();
  }
  home() { [this.x, this.z] = this.k.home; this.state = 'idle'; this.wait = 1 + Math.random() * 2; this.goal = 0; this.yaw = this.tyaw = Math.random() * 6; this.cool = 0; this.chaseT = 0; this.speed = 0; this.attack = 0; this.stuck = 0; }
  inZone(x, z, m = 0) { const q = this.k.zone; return x > q[0] - m && x < q[2] + m && z > q[1] - m && z < q[3] + m; }
  think(dt, G) {
    const h = G.hero, active = G.state === 'play' && G.safe <= 0, d = Math.hypot(h.x - this.x, h.z - this.z); this.dist = d; this.cool = Math.max(0, this.cool - dt); let sp = 0, tgt = null;
    const path = G.heroField[MAP.nearestOpen(this.x, this.z)] / 10;
    if (this.state !== 'chase' && active && !this.cool && d < 7.5 && path < 10 && this.inZone(h.x, h.z)) { this.state = 'chase'; this.chaseT = 0; this.alert = .45; Sound.roar(this.kind, this.x, d, .9); this.jaw = 1; G.onAlert(this); }
    if (this.state === 'chase') {
      this.chaseT += dt; this.alert = Math.max(0, this.alert - dt);
      if (!active || this.chaseT > 8 || path > 14 || !this.inZone(h.x, h.z, 1) || !this.inZone(this.x, this.z, 1.2)) { this.state = 'walk'; this.cool = active ? 2.6 : .8; this.goal = this.nearGoal(); }
      else if (!this.alert) { sp = this.k.chase * G.monsterSpeed; tgt = d < 2.6 && path < 3.6 ? { x: h.x, z: h.z } : MAP.descend(G.heroField, this.x, this.z, 4); } else this.tyaw = Math.atan2(h.x - this.x, h.z - this.z);
    } else if (this.state === 'idle') { this.wait -= dt; if (this.wait <= 0) { this.state = 'walk'; let g; do g = Math.floor(Math.random() * this.fields.length); while (g === this.goal); this.goal = g; } }
    else { const s = MAP.descend(this.fields[this.goal], this.x, this.z, 4); if (!s || this.fields[this.goal][MAP.nearestOpen(this.x, this.z)] < 14) { this.state = 'idle'; this.wait = 1.2 + Math.random() * 2.6; } else { tgt = s; sp = this.k.walk * (this.inZone(this.x, this.z, 1) ? 1 : 1.6); } }
    if (tgt) { const a = Math.atan2(tgt.x - this.x, tgt.z - this.z); this.tyaw = a; const off = Math.abs(angDiff(this.yaw, a)); sp *= clamp(1.35 - off * .75, .12, 1); }
    this.speed = damp(this.speed, sp, sp > this.speed ? 5 : 9, dt); this.yaw += clamp(angDiff(this.yaw, this.tyaw) * 8, -4.6, 4.6) * dt;
    if (this.speed > .02) {
      const px = this.x, pz = this.z; if (tgt) { const dx = tgt.x - this.x, dz = tgt.z - this.z, l = Math.hypot(dx, dz) || 1, st = Math.min(l, this.speed * dt); this.x += dx / l * st; this.z += dz / l * st; }
      for (const o of G.monsters) if (o !== this) { const dx = this.x - o.x, dz = this.z - o.z, l = Math.hypot(dx, dz); if (l < 2.4 && l > .01) { const k = (2.4 - l) * .5 * Math.min(1, dt * 8); this.x += dx / l * k; this.z += dz / l * k; } }
      MAP.collide(this, this.r, MAP.doorBlocks); const ux = tgt ? tgt.x - this.x : 0, uz = tgt ? tgt.z - this.z : 0, ul = Math.hypot(ux, uz) || 1; // الرأس لا يدخل الجدار، دون أن يعيق التقدم
      for (const [k, r] of [[1.2, .45], [-1, .45]]) { const n = { x: this.x + Math.sin(this.yaw) * k, z: this.z + Math.cos(this.yaw) * k }, nx = n.x, nz = n.z; if (MAP.collide(n, r, MAP.doorBlocks)) { let dx = (n.x - nx) * .7, dz = (n.z - nz) * .7; const back = Math.min(0, (dx * ux + dz * uz) / ul); dx -= ux / ul * back; dz -= uz / ul * back; this.x += dx; this.z += dz; } }
      MAP.collide(this, this.r, MAP.doorBlocks); const mv = Math.hypot(this.x - px, this.z - pz); this.moved = mv; this.stuck = mv < this.speed * dt * .15 ? this.stuck + dt : 0; if (this.stuck > 1.6 && this.state === 'walk') { this.state = 'idle'; this.wait = .6; this.stuck = 0; }
    } else this.moved = 0;
    // صوت دوري خاص بكل وحش
    this.voice -= dt; if (this.voice <= 0) { this.voice = (this.state === 'chase' ? 2.2 : 5.5) + Math.random() * 4; if (d < 17) { Sound.roar(this.kind, this.x, d, this.state === 'chase' ? .7 : .34); this.jaw = 1; } }
  }
  nearGoal() { const i = MAP.nearestOpen(this.x, this.z); let b = 0; this.fields.forEach((f, k) => { if (f[i] < this.fields[b][i]) b = k; }); return b; }
  animate(dt, G) {
    const { b, rest, root } = this.c, S = Math.sin, C = Math.cos, t = this.t += dt, mv = clamp(this.speed / 1.2, 0, 1), run = clamp((this.speed - 2.2) / 2.2, 0, 1); this.phase += (this.moved || 0) / (this.k.stride * 1.18 * mixN(1, 1.35, run)) * Math.PI * 2; this.moved = 0; const ph = this.phase, A = mv * this.k.swing * mixN(1, 1.4, run), br = S(t * mixN(1.7, 4, run)), at = this.attack;
    const leg = (u, l, f, p, hind) => { const th = -S(p) * A, kn = Math.max(0, C(p)) * mv * mixN(.7, 1.05, run); b[u].rotation.x = th - at * (hind ? .1 : .9); b[l].rotation.x = kn + at * (hind ? 0 : .5); b[f].rotation.x = -(th + kn) * .7; };
    leg('fuL', 'flL', 'ffL', ph); leg('fuR', 'flR', 'ffR', ph + Math.PI); leg('buL', 'blL', 'bfL', ph + Math.PI + .35, 1); leg('buR', 'blR', 'bfR', ph + .35, 1);
    b.hips.position.y = rest.hips.y + Math.abs(S(ph)) * .06 * mv - .035 * mv + br * .012; b.hips.rotation.set(-at * .28 + S(ph * 2) * .025 * mv, 0, S(ph) * .045 * mv); b.chest.scale.set(1 + br * .022, 1 + br * .012, 1 + br * .01); b.chest.rotation.set(-at * .12, S(ph) * .06 * mv, -S(ph) * .05 * mv);
    let ly; if (this.state === 'chase' || (this.dist < 9 && G.state === 'play')) ly = clamp(angDiff(this.yaw, Math.atan2(G.hero.x - this.x, G.hero.z - this.z)), -.85, .85); else ly = S(t * .8) * .5 + S(t * .37 + 2) * .35; this.lookY = damp(this.lookY, ly, 5, dt);
    b.head.rotation.set(-this.jaw * .22 - at * .2 + S(t * 1.1) * .05 + run * .10, this.lookY, S(t * .9) * .06); this.jaw = damp(this.jaw, at > .1 ? 1.2 : 0, 2.6, dt); b.jaw.rotation.x = .05 + Math.max(0, br) * .05 + this.jaw * .5 + run * .12;
    for (let i = 1; i <= 4; i++) if (b['t' + i]) b['t' + i].rotation.set(S(t * 1.5 - i * .5) * .07 + (this.kind === 'blue' ? .03 : 0), S(t * mixN(1.8, 5, run) - i * .75) * (.12 + .05 * i), 0);
    const s = this.k.scale; root.scale.set(s, s, s); root.position.set(this.x, 0, this.z); root.rotation.y = this.yaw; this.c.u.uGlow.value = this.kind === 'fire' ? 1.15 + .35 * S(t * 3.1) + .15 * S(t * 7.7) : 1 + this.jaw * .5;
    // لهب الوحش الناري وبخار الوحش الأزرق
    if (this.kind === 'fire') { this.fxT = (this.fxT || 0) + dt * 26 * World.fx; const q = this._v ||= new THREE.Vector3(); while (this.fxT > 1) { this.fxT--; const tail = Math.random() < .6; (tail ? b.t4 : b.chest).getWorldPosition(q); World.emit(1 / World.fx, () => ({ x: q.x + (Math.random() - .5) * (tail ? .25 : .9), y: q.y + (tail ? .1 : .3), z: q.z + (Math.random() - .5) * (tail ? .25 : .9), vy: 1.1 + Math.random() * 1.2, vx: (Math.random() - .5) * .5, vz: (Math.random() - .5) * .5, s0: tail ? .42 : .14, s1: .04, t: .4 + Math.random() * .45, add: true, r: 1.4, G: .42 + Math.random() * .3, b: .06, a: .85 })); } }
    if (this.kind === 'blue' && this.jaw > .4 && Math.random() < dt * 22) { const q = this._v ||= new THREE.Vector3(); b.jaw.getWorldPosition(q); World.emit(1, () => ({ x: q.x + S(this.yaw) * .4, y: q.y, z: q.z + C(this.yaw) * .4, vx: S(this.yaw) * 2, vz: C(this.yaw) * 2, vy: .3, s0: .2, s1: .8, t: .7, a: .4, r: .8, G: .95, b: 1 })); }
  }
}
