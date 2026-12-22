/* ===== العالم ثلاثي الأبعاد: المتاهة والجزيرة والنباتات والمياه والسماء ===== */
const World = (() => {
  const { Vector3, Color } = THREE, TAU = Math.PI * 2;
  const time = { value: 0 };
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, rr = (a, b) => a + rnd() * (b - a);
  const scene = new THREE.Scene(), tex = {}, W = { scene, time, rooms: [], portals: [], tex };

  /* ---------- الأصول ---------- */
  function loadTextures(onProgress) {
    const names = Object.keys(ASSETS.tex); let done = 0;
    return Promise.all(names.map(n => new Promise((ok, bad) => {
      const im = new Image(); im.onload = () => {
        const t = new THREE.Texture(im); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
        if (!/N$|cloud|water/.test(n)) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; tex[n] = t; onProgress(++done / names.length); ok();
      }; im.onerror = () => bad(new Error('تعذر تحميل الخامة ' + n)); im.src = ASSETS.tex[n];
    })));
  }
  const canvasTex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };

  /* ---------- أدوات بناء الأشكال ---------- */
  class Geo { // مجمّع مثلثات بسيط بألوان ووزن رياح
    constructor() { this.p = []; this.n = []; this.c = []; this.w = []; this.u = []; this.i = []; }
    v(x, y, z, nx, ny, nz, c, w = 0, u = 0, v = 0) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(c.r, c.g, c.b); this.w.push(w); this.u.push(u, v); return this.p.length / 3 - 1; }
    tri(a, b, c) { this.i.push(a, b, c); }
    build(calc) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute(this.w, 1)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setIndex(this.i); if (calc) g.computeVertexNormals(); return g; }
  }
  const col = h => new Color(h), lerpC = (a, b, t) => a.clone().lerp(b, t);
  /* ورقة نبات منحنية بطيّة في المنتصف */
  function leaf(G, o) {
    const { x = 0, y = 0, z = 0, yaw, pitch, bend, len, wid, seg = 5, c0, c1, fold = .25, w0 = 0, w1 = 1, shape = 1 } = o; let px = 0, py = 0, a = pitch; const st = len / seg, cy = Math.cos(yaw), sy = Math.sin(yaw); let prev = null;
    for (let k = 0; k <= seg; k++) {
      const t = k / seg, w = wid * (shape === 1 ? Math.sin(Math.PI * (.12 + .88 * t)) ** .8 : 1 - t * .96) * (k === seg ? .04 : 1), c = lerpC(c0, c1, t), X = x + px * cy, Z = z + px * sy, Y = y + py, nx = -Math.sin(a) * cy, nz = -Math.sin(a) * sy, ny = Math.cos(a), ww = w0 + (w1 - w0) * t * t;
      const L = G.v(X - sy * w, Y + w * fold, Z + cy * w, nx * .6, ny * .6 + .5, nz * .6, c, ww), M = G.v(X, Y, Z, nx * .6, ny * .6 + .5, nz * .6, c.clone().multiplyScalar(.78), ww), R = G.v(X + sy * w, Y + w * fold, Z - cy * w, nx * .6, ny * .6 + .5, nz * .6, c, ww);
      if (prev) { const [l, m, r] = prev; G.tri(l, m, L); G.tri(m, M, L); G.tri(m, r, M); G.tri(r, R, M); } prev = [L, M, R]; px += Math.cos(a) * st; py += Math.sin(a) * st; a -= bend / seg;
    }
  }
  function windMat(o = {}) {
    const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, ...o.mat }), amp = o.amp ?? .12;
    m.onBeforeCompile = s => { s.uniforms.uT = time; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aW;uniform float uT;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
        vec2 ph=instanceMatrix[3].xz;
        #else
        vec2 ph=position.xz;
        #endif
        float g=sin(uT*1.3+ph.x*.35+ph.y*.2)*.6+sin(uT*2.7+ph.x*.9+position.x*1.5)*.3+sin(uT*4.3+position.z*3.+ph.y)*.14;
        transformed.x+=g*aW*${amp.toFixed(3)};transformed.z+=g*aW*${(amp * .5).toFixed(3)};transformed.y-=abs(g)*aW*${(amp * .25).toFixed(3)};`); s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;'); };
    m.customProgramCacheKey = () => 'wind' + amp; return m;
  }
  function instances(geo, mat, list, shadow = true, tint) {
    const m = new THREE.InstancedMesh(geo, mat, list.length), q = new THREE.Quaternion(), e = new THREE.Euler(), M = new THREE.Matrix4(), c = new Color();
    list.forEach((o, i) => { e.set(o.rx || 0, o.ry || 0, o.rz || 0); q.setFromEuler(e); const s = o.s ?? 1; M.compose(new Vector3(o.x, o.y || 0, o.z), q, new Vector3(s * (o.sx || 1), s * (o.sy || 1), s * (o.sx || 1))); m.setMatrixAt(i, M); if (tint) m.setColorAt(i, c.set(o.c || '#ffffff')); });
    m.castShadow = shadow; m.receiveShadow = true; m.frustumCulled = false; scene.add(m); return m;
  }

  /* ---------- الجدران ---------- */
  function buildWalls() {
    const H = 1.9, T = MAP.T, bp = [], bn = [], bu = [], bi = []; const caps = [];
    const quad = (a, b, h0, h1, nx, nz, u0, u1) => { const k = bp.length / 3; bp.push(a[0], h0, a[1], b[0], h0, b[1], b[0], h1, b[1], a[0], h1, a[1]); for (let j = 0; j < 4; j++) bn.push(nx, 0, nz); bu.push(u0, 0, u1, 0, u1, 1, u0, 1); bi.push(k, k + 1, k + 2, k, k + 2, k + 3); };
    const boxBody = (x0, z0, x1, z1, off) => { const S = 1 / 5.4; quad([x0, z1], [x1, z1], 0, H, 0, 1, x0 * S + off, x1 * S + off); quad([x1, z0], [x0, z0], 0, H, 0, -1, -x1 * S + off, -x0 * S + off); quad([x1, z1], [x1, z0], 0, H, 1, 0, -z1 * S + off, -z0 * S + off); quad([x0, z0], [x0, z1], 0, H, -1, 0, z0 * S + off, z1 * S + off); };
    const slab = (x, y, z, w, h, d, shade = 1, r = .07) => { const g = new THREE.RoundedBoxGeometry(w, h, d, 1, Math.min(r, h * .45)); const p = g.attributes.position, uv = g.attributes.uv, c = new Float32Array(p.count * 3), ox = rnd() * 3, base = shade * rr(.88, 1.06), wm = rr(-.03, .03); for (let i = 0; i < p.count; i++) { const X = p.getX(i) + x, Y = p.getY(i) + y, Z = p.getZ(i) + z; p.setXYZ(i, X, Y, Z); uv.setXY(i, (X + Y * .6) / 3.2 + ox, (Z + Y * .8) / 3.2); const s = base * (.8 + .2 * Math.min(1, Math.max(0, (Y - y) / h + .7))); c.set([s + wm, s, s - wm], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.deleteAttribute('aW'); caps.push(g.index ? g.toNonIndexed() : g); };
    W.slab = slab;
    const nodes = new Map();
    MAP.walls.forEach(([x1, z1, x2, z2], i) => {
      const a = Math.min(x1, x2), b = Math.max(x1, x2), c = Math.min(z1, z2), d = Math.max(z1, z2); boxBody(a - T, c - T, b + T, d + T, (i * .37) % 1);
      for (const [x, z] of [[x1, z1], [x2, z2]]) nodes.set(x + ',' + z, [x, z]);
      const horiz = b > a, L = horiz ? b - a : d - c, n = Math.max(1, Math.round((L - 1) / 1.5)), st = (L - 1.02) / n; let q = .51;
      for (let k = 0; k < n; k++) { const m = q + st / 2; q += st; slab(horiz ? a + m : a, H + .14 + rr(-.012, .02), horiz ? c : c + m, horiz ? st - .035 : 1.02 + rr(-.03, .03), .29, horiz ? 1.02 + rr(-.03, .03) : st - .035); }
    });
    for (const [x, z] of nodes.values()) { if (MAP.rooms.some(r => Math.abs(Math.abs(x - r.cx) - MAP.DOOR) < .01 && z === r.doorZ)) continue; slab(x, H + .16, z, 1.12, .34, 1.12, 1.03); }
    // بوابات الإجابات القصيرة: عمودان وعتبة أقصر من طول الشخصية
    for (const r of MAP.rooms) {
      for (const s of [-1, 1]) { const x = r.cx + s * (MAP.DOOR + .02), z = r.doorZ + .1; slab(x, .17, z, .84, .34, 1.42, .95); slab(x, .74, z, .62, .8, 1.2, 1.02); slab(x, 1.7, z, .62, 1.1, 1.2, .98); slab(x, 2.36, z, .8, .24, 1.36, 1.05); }
      slab(r.cx, 2.73, r.doorZ + .1, 4.1, .5, 1.4, 1.08, .1); slab(r.cx, 3.06, r.doorZ + .1, 3.3, .18, 1.1, 1.02);
    }
    // إطار حجري منخفض للأحواض
    for (const [x0, z0, x1, z1] of MAP.beds) { const e = .13; slab((x0 + x1) / 2, .11, z1, x1 - x0, .24, .26, .95, .05); slab((x0 + x1) / 2, .11, z0, x1 - x0, .24, .26, .95, .05); slab(x0, .11, (z0 + z1) / 2, .26, .23, z1 - z0 - 2 * e, .95, .05); slab(x1, .11, (z0 + z1) / 2, .26, .23, z1 - z0 - 2 * e, .95, .05); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(bn, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(bu, 2)); g.setIndex(bi);
    const wall = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex.wall, normalMap: tex.wallN, normalScale: new THREE.Vector2(1, 1), roughness: .86, envMapIntensity: .7 })); wall.castShadow = wall.receiveShadow = true; scene.add(wall);
    W.capGeos = caps;
  }
  function finishCaps() { const m = new THREE.Mesh(THREE.mergeGeometries(W.capGeos), new THREE.MeshStandardMaterial({ map: tex.cap, normalMap: tex.capN, vertexColors: true, roughness: .84, envMapIntensity: .7 })); m.castShadow = m.receiveShadow = true; scene.add(m); W.capGeos = null; }

  /* ---------- الأرضية ---------- */
  function buildFloor() {
    const X0 = -28, Z0 = -22, SX = 56, SZ = 42, PX = 20;
    const mask = canvasTex(SX * PX, SZ * PX, (c, w, h) => {
      c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); const R = b => [(b.x0 - X0) * PX, (b.z0 - Z0) * PX, (b.x1 - b.x0) * PX, (b.z1 - b.z0) * PX];
      for (const [bl, al] of [[26, .55], [9, .6]]) { c.shadowColor = `rgba(60,34,14,${al})`; c.shadowBlur = bl; c.fillStyle = '#7a5a3c'; for (const b of MAP.boxes) c.fillRect(...R(b)); } c.shadowBlur = 0;
      for (let i = 0; i < 90; i++) { const x = rr(0, w), y = rr(0, h), r = rr(20, 90), g = c.createRadialGradient(x, y, 0, x, y, r), a = rr(.04, .13); g.addColorStop(0, `rgba(${rnd() < .4 ? '110,130,60' : '120,80,44'},${a})`); g.addColorStop(1, 'rgba(120,80,44,0)'); c.fillStyle = g; c.fillRect(x - r, y - r, 2 * r, 2 * r); }
    }); mask.flipY = false; mask.colorSpace = THREE.NoColorSpace;
    const mat = W.floorMat = new THREE.MeshStandardMaterial({ color: '#e6cfae', map: tex.floor, normalMap: tex.floorN, normalScale: new THREE.Vector2(.8, .8), roughness: .88, envMapIntensity: .65 });
    mat.onBeforeCompile = s => { s.uniforms.uMask = { value: mask }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vWm;').replace('#include <begin_vertex>', `#include <begin_vertex>\nvWm=((modelMatrix*vec4(position,1.)).xz-vec2(${X0}.,${Z0}.))/vec2(${SX}.,${SZ}.);`); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vWm;uniform sampler2D uMask;').replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb*=texture2D(uMask,vWm).rgb;'); };
    const UV = 1 / 8.2, sh = new THREE.Shape([[-25.2, 17.2], [25.2, 17.2], [25.2, -15.2], [13, -15.2], [13, -13], [6.2, -13], [6.2, -19.7], [-6.2, -19.7], [-6.2, -13], [-13, -13], [-13, -15.2], [-25.2, -15.2]].map(p => new THREE.Vector2(p[0], -p[1])));
    for (const r of MAP.rooms) { const a = r.pitX - r.pitW / 2, b = r.pitX + r.pitW / 2, c = r.pitZ - r.pitD / 2, d = r.pitZ + r.pitD / 2; sh.holes.push(new THREE.Path([[a, -c], [b, -c], [b, -d], [a, -d]].map(p => new THREE.Vector2(...p)))); }
    const g = new THREE.ShapeGeometry(sh); g.rotateX(-Math.PI / 2); const p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) * UV, -p.getZ(i) * UV);
    const f = new THREE.Mesh(g, mat); f.receiveShadow = true; scene.add(f);
    // غرف الإجابات: غطاء أرضي + بلاطات منفصلة تنهار + حفرة عميقة
    const crackTex = canvasTex(512, 512, (c, w) => { c.translate(w / 2, w / 2); c.lineCap = 'round'; const br = (x, y, a, l, t) => { for (let k = 0; k < l; k++) { const nx = x + Math.cos(a) * rr(10, 24), ny = y + Math.sin(a) * rr(10, 24); if (Math.hypot(nx, ny) > w * .48) return; c.strokeStyle = 'rgba(30,14,4,.95)'; c.lineWidth = t; c.beginPath(); c.moveTo(x, y); c.lineTo(nx, ny); c.stroke(); c.strokeStyle = 'rgba(255,226,170,.35)'; c.lineWidth = t * .4; c.beginPath(); c.moveTo(x + 2, y + 3); c.lineTo(nx + 2, ny + 3); c.stroke(); x = nx; y = ny; a += rr(-.6, .6); t *= .9; if (rnd() < .3 && t > 1.2) br(x, y, a + rr(.5, 1.1) * (rnd() < .5 ? -1 : 1), l - k, t * .7); } }; for (let i = 0; i < 11; i++) br(0, 0, i / 11 * TAU + rr(-.2, .2), 14, rr(6, 9)); });
    for (const r of MAP.rooms) {
      const grp = new THREE.Group(); scene.add(grp); const plain = new THREE.PlaneGeometry(r.pitW, r.pitD); plain.rotateX(-Math.PI / 2); plain.translate(r.pitX, 0, r.pitZ); { const p = plain.attributes.position, u = plain.attributes.uv; for (let i = 0; i < 4; i++) u.setXY(i, p.getX(i) * UV, -p.getZ(i) * UV); }
      const cover = new THREE.Mesh(plain, mat); cover.receiveShadow = true; grp.add(cover);
      const tiles = [], tg = new THREE.Group(); tg.visible = false; grp.add(tg);
      for (let a = 0; a < 4; a++) for (let b = 0; b < 3; b++) { const g = new THREE.BoxGeometry(1.285, .42, 1.285), x = r.pitX - r.pitW / 2 + 1.3 * (a + .5), z = r.pitZ - r.pitD / 2 + 1.3 * (b + .5), p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, (x + p.getX(i) + p.getY(i)) * UV, -(z + p.getZ(i) + p.getY(i)) * UV); const m = new THREE.Mesh(g, mat); m.position.set(x, -.21, z); m.castShadow = m.receiveShadow = true; tg.add(m); tiles.push({ m, x, z, d: Math.hypot(x - r.pitX, z - r.pitZ) }); }
      const pg = new THREE.BoxGeometry(r.pitW + .02, 15, r.pitD + .02, 1, 6, 1); { const p = pg.attributes.position, c = new Float32Array(p.count * 3), u = pg.attributes.uv, a = col('#e0b080'), b = col('#160a04'); for (let i = 0; i < p.count; i++) { const t = Math.min(1, (7.5 - p.getY(i)) / 9), q = lerpC(a, b, Math.pow(t, .55)); c.set([q.r, q.g, q.b], i * 3); u.setXY(i, u.getX(i), u.getY(i) * 3); } pg.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
      const pit = new THREE.Mesh(pg, new THREE.MeshLambertMaterial({ map: tex.rock, vertexColors: true, side: THREE.BackSide })); pit.position.set(r.pitX, -7.52, r.pitZ); pit.visible = false; grp.add(pit);
      const fogs = []; for (let k = 0; k < 6; k++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(r.pitW, r.pitD), new THREE.MeshBasicMaterial({ color: '#0c0502', transparent: true, opacity: .16 + k * .1, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.set(r.pitX, -2.6 - k * 1.25, r.pitZ); m.visible = false; m.renderOrder = 5 - k * .1; grp.add(m); fogs.push(m); }
      const crack = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 5.4), new THREE.MeshBasicMaterial({ map: crackTex, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); crack.rotation.x = -Math.PI / 2; crack.position.set(r.pitX, .015, r.pitZ); crack.visible = false; grp.add(crack);
      const R = { ...r, cover, tiles, tg, pit, fogs, crack };
      R.crackTo = t => { crack.visible = t > 0; crack.material.opacity = Math.min(1, t * 2); const s = .25 + .75 * t; crack.scale.set(s, s * r.pitD / r.pitW, 1); };
      R.open = () => { cover.visible = false; tg.visible = pit.visible = true; fogs.forEach(f => f.visible = true); };
      R.reset = () => { cover.visible = true; tg.visible = pit.visible = false; fogs.forEach(f => f.visible = false); R.crackTo(0); tiles.forEach(t => { t.m.position.set(t.x, -.21, t.z); t.m.rotation.set(0, 0, 0); }); };
      W.rooms.push(R);
    }
  }

  /* ---------- الجزيرة ---------- */
  const N2 = (x, y) => Math.sin(x * 1.7 + Math.sin(y * 1.3) * 1.2) * .5 + Math.sin(x * 4.1 + y * 2.3) * .28 + Math.sin(x * 9.3 - y * 3.1) * .14;
  function cliff(outline, depth, cx, cz, top = 0, rows = 14, taper = .62) {
    const n = outline.length, G = new Geo(), a = col('#fff4e2'), b = col('#8a7f86'), moss = col('#9cc060'); let per = 0; const U = outline.map((p, i) => { const q = outline[(i + 1) % n]; const o = per; per += Math.hypot(q.x - p.x, q.y - p.y); return o; }), k = Math.round(per / 7) / per;
    for (let r = 0; r <= rows; r++) for (let i = 0; i <= n; i++) {
      const p = outline[i % n], t = r / rows, ang = Math.atan2(p.y - cz, p.x - cx), nn = N2(ang * 9, t * 3) + .7 * N2(ang * 23 + 4, t * 5), sh = 1 - taper * Math.pow(t, 1.5) + (r ? nn * .035 * (1 - t * .3) + (r % 3 === 1 ? .012 : 0) : 0), dy = depth * t * (1 + .35 * N2(ang * 5 + 2, 1) * t);
      const c = lerpC(a, b, t).multiplyScalar(.86 + .2 * nn); if (t < .12) c.lerp(moss, .5 * (1 - t / .12)); G.v(cx + (p.x - cx) * sh, top - dy, cz + (p.y - cz) * sh, 0, 0, 0, c, 0, (i === n ? per : U[i]) * k, -dy / 7);
    }
    const w = n + 1; for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) { const q = r * w + i; G.tri(q, q + 1, q + w); G.tri(q + 1, q + w + 1, q + w); }
    const g = G.build(true), e = g.attributes.normal; // إغلاق التماس بين البداية والنهاية
    for (let r = 0; r <= rows; r++) { const A = r * w, B = A + n, v = new Vector3(e.getX(A) + e.getX(B), e.getY(A) + e.getY(B), e.getZ(A) + e.getZ(B)).normalize(); e.setXYZ(A, v.x, v.y, v.z); e.setXYZ(B, v.x, v.y, v.z); }
    const out = new Vector3(e.getX(3), 0, e.getZ(3)), want = new Vector3(outline[3].x - cx, 0, outline[3].y - cz); if (out.dot(want) < 0) { const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const q = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = q; } for (let i = 0; i < e.array.length; i++) e.array[i] *= -1; }
    g.deleteAttribute('aW'); return g;
  }
  function grassTop(outline, y, hole) { const s = new THREE.Shape(outline.map(p => new THREE.Vector2(p.x, -p.y))); if (hole) for (const r of MAP.rooms) { const a = r.pitX - r.pitW / 2, b = r.pitX + r.pitW / 2, c = r.pitZ - r.pitD / 2, d = r.pitZ + r.pitD / 2; s.holes.push(new THREE.Path([[a, -c], [b, -c], [b, -d], [a, -d]].map(p => new THREE.Vector2(...p)))); } const g = new THREE.ShapeGeometry(s); g.rotateX(-Math.PI / 2); g.translate(0, y, 0); const p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / 5, p.getZ(i) / 5); return g; }
  const smooth = (pts, n, wob = .5) => { const c = new THREE.CatmullRomCurve3(pts.map(p => new Vector3(p[0], 0, p[1])), true, 'catmullrom', .35); return c.getSpacedPoints(n).slice(0, n).map((v, i) => new THREE.Vector2(v.x + N2(i * .5, 2) * wob, v.z + N2(i * .43, 7) * wob)); };
  const plants = { tuft: [], fern: [], flower: [], bush: [], palm: [], rock: [] };
  function buildIslands() {
    const rockMat = new THREE.MeshStandardMaterial({ map: tex.rock, normalMap: tex.rockN, vertexColors: true, roughness: .92, envMapIntensity: .8 }), grassMat = new THREE.MeshLambertMaterial({ map: tex.grass }); W.rockMat = rockMat; W.grassMat = grassMat;
    const main = smooth([[-27.6, -17.4], [-20, -17.9], [-14, -16.8], [-9.5, -16.6], [-8.4, -21.4], [0, -22.2], [8.4, -21.4], [9.5, -16.6], [14, -16.8], [20, -17.9], [27.6, -17.4], [28.4, -8], [27.8, 2], [28.6, 12], [28, 19.4], [18, 20.4], [6, 20], [-6, 20.5], [-18, 20], [-28, 19.4], [-28.6, 10], [-27.8, 0], [-28.4, -9]], 230, .45);
    const add = (g, m, cast = true) => { const o = new THREE.Mesh(g, m); o.receiveShadow = true; o.castShadow = cast; scene.add(o); return o; };
    add(cliff(main, 21, 0, 0, -.12), rockMat); add(grassTop(main, -.12, true), grassMat, false);
    // نباتات حول المتاهة
    main.forEach((p, i) => { const l = Math.hypot(p.x, p.y), ix = p.x * .957, iz = p.y * .957; if (i % 2 === 0) plants.tuft.push({ x: p.x * .985, z: p.y * .985, y: -.12, s: rr(.8, 1.4), ry: rr(0, 6) }); if (i % 5 === 0) plants.bush.push({ x: ix + rr(-.3, .3), z: iz, y: -.1, s: rr(.75, 1.35), ry: rr(0, 6), c: rnd() < .5 ? '#ffffff' : '#d8f0b0' }); if (i % 9 === 3) plants.fern.push({ x: ix, z: iz, y: -.1, s: rr(1, 1.5), ry: rr(0, 6) }); if (i % 8 === 6) plants.flower.push({ x: ix, z: iz, y: -.1, s: rr(1, 1.4), ry: rr(0, 6), c: ['#ff4f9a', '#fff0f6', '#ff7aa8', '#ffd75a'][i % 4] }); if (i % 13 === 5) plants.rock.push({ x: p.x * .99, z: p.y * .99, y: -.2, s: rr(.5, 1.2), ry: rr(0, 6), rx: rr(0, 6) }); if (i % 4 === 1) plants.rock.push({ x: p.x * rr(.95, .985), z: p.y * rr(.95, .985), y: rr(-7, -2), s: rr(1.2, 2.6), ry: rr(0, 6), rx: rr(0, 6), sy: 1.5 }); });
    for (const [x, z, s] of [[-18, -16.3, 1.05], [-26.6, -13, 1.1], [8.6, -14.8, 1.05], [26.7, -11, 1.1], [27, 5, .9], [27, 15.6, 1.05], [-27, 14.4, 1.05], [-26.9, -2.5, .9], [-8.6, -14.7, .8], [17.6, -16.6, .9]]) plants.palm.push({ x, z, y: -.15, s, ry: rr(0, 6) });
    for (const [x, z] of [[-10.2, -14.6], [10.8, -14.4], [-16, -16.4], [22, -16.5]]) plants.rock.push({ x, z, y: .3, s: rr(1.1, 1.7), ry: rr(0, 6), rx: rr(0, 1) });
    // الأحواض الداخلية
    MAP.beds.forEach((b, k) => { const w = b[2] - b[0], d = b[3] - b[1], A = w * d, g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2); g.translate((b[0] + b[2]) / 2, .13, (b[1] + b[3]) / 2); const p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / 4, p.getZ(i) / 4); add(g, grassMat, false); const P = (m = .35) => ({ x: rr(b[0] + m, b[2] - m), z: rr(b[1] + m, b[3] - m), y: .12, ry: rr(0, 6) });
      for (let i = 0; i < A * 3; i++) plants.tuft.push({ ...P(.22), s: rr(.5, .95) }); for (let i = 0; i < Math.max(1, A * .13); i++) plants.fern.push({ ...P(.5), s: rr(.75, 1.05) }); for (let i = 0; i < Math.max(2, A * .24); i++) plants.flower.push({ ...P(.4), s: rr(.8, 1.15), c: ['#ff3f8e', '#ff6aa6', '#fff2f7', '#ffcf40', '#ff5470'][(k + i) % 5] }); });
    for (const r of MAP.rooms) { const e = 1; for (const [x, z] of [[r.x0 + e, r.z0 + e], [r.x1 - e, r.z0 + e], [r.x0 + e, r.z1 - 1], [r.x1 - e, r.z1 - 1]]) { plants.fern.push({ x, z, y: 0, s: rr(.75, .95), ry: rr(0, 6) }); if (rnd() < .5) plants.flower.push({ x: x + (x < r.cx ? .7 : -.7), z, y: 0, s: .8, ry: rr(0, 6), c: rnd() < .5 ? '#ff5aa0' : '#ffffff' }); } }
    // الجزيرتان الجانبيتان بالأطلال والشلالات
    const cap = (...a) => W.slab(...a);
    for (const s of [-1, 1]) {
      const cx = s * 36.5, cz = -8, y = 1.2, o = smooth(Array.from({ length: 12 }, (_, i) => { const a = i / 12 * TAU, r = 6.4 + .9 * Math.sin(i * 2.3 + s); return [cx + Math.cos(a) * r * 1.02, cz + Math.sin(a) * r * 1.15]; }), 90, .35);
      add(cliff(o, 15, cx, cz, y, 12, .88), rockMat); add(grassTop(o, y), grassMat, false);
      const fx = cx - s * 1.6; // مجرى الماء
      const col3 = (x, z, h) => { cap(x, y + .2, z, 1.35, .4, 1.35, .95); const n = Math.round(h / .95); for (let i = 0; i < n; i++) cap(x, y + .4 + h / n * (i + .5), z, .86 + rr(-.03, .03), h / n - .02, .86, .97, .12); cap(x, y + .55 + h, z, 1.3, .32, 1.3, 1.05); };
      const ax = cx + s * 1.6; col3(ax - 1.7, cz - 2.6, 4.6); col3(ax + 1.7, cz - 2.6, 4.6); cap(ax, y + 5.55, cz - 2.6, 5, .6, 1.3, 1.02, .1); cap(ax, y + 6.1, cz - 2.6, 4, .5, 1.1, 1, .1); cap(ax + .3, y + 6.55, cz - 2.6, 2, .4, 1, .98, .1);
      for (let i = 0; i < 3; i++) cap(ax, y + .14 + i * .24, cz - .5 - i * .55, 2.9, .26, .8, .98); col3(cx - s * 4.3, cz - 2.2, 3.1); cap(cx + s * 4.2, y + .5, cz + 1.2, 1, 1, 1, .95, .12);
      const pool = new THREE.Mesh(new THREE.CircleGeometry(1, 36), waterMat(0)); pool.rotation.x = -Math.PI / 2; pool.scale.set(2.5, 3.4, 1); pool.position.set(fx, y + .1, cz + 2.9); scene.add(pool); for (let i = 0; i < 15; i++) { const a = i / 15 * TAU + .2; if (Math.sin(a) > .72) continue; plants.rock.push({ x: fx + Math.cos(a) * 2.6, z: cz + 2.9 + Math.sin(a) * 3.4, y: y + .05, s: rr(.35, .65), ry: rr(0, 6), rx: rr(0, 6) }); }
      waterfall(fx, y + .12, cz + 5.7, 3.3, 19);
      for (let i = 0; i < 9; i++) { const a = rr(0, TAU), r = rr(4.6, 6); if (Math.sin(a) > .5) continue; plants.bush.push({ x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r, y, s: rr(.8, 1.4), ry: rr(0, 6) }); } for (let i = 0; i < 46; i++) { const a = rr(0, TAU), r = rr(3.6, 6.3); plants.tuft.push({ x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r, y, s: rr(.7, 1.2), ry: rr(0, 6) }); } for (let i = 0; i < 5; i++) plants.flower.push({ x: cx + rr(-4, 4), z: cz + rr(0, 1.5), y, s: 1.2, ry: rr(0, 6), c: '#ff5aa0' });
      plants.palm.push({ x: cx + s * 4.4, z: cz - 3.2, y, s: .85, ry: rr(0, 6) });
      // شلالان من مقدمة الجزيرة الرئيسية
      const mx = s * 18.5; cap(mx - 1.25, -.75, 20.1, .55, 1.3, 1.1, .85, .1); cap(mx + 1.25, -.75, 20.1, .55, 1.3, 1.1, .85, .1); cap(mx, -.02, 20.1, 3.2, .4, 1.2, .9, .1); waterfall(mx, -1.05, 20.3, 2, 15);
    }
  }

  /* ---------- الماء ---------- */
  function waterMat(fall) {
    return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT: time, uN: { value: tex.water } }, vertexShader: 'varying vec2 vU;varying vec3 vW;void main(){vU=uv;vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
      fragmentShader: fall ? `uniform float uT;uniform sampler2D uN;varying vec2 vU;varying vec3 vW;void main(){float v=vU.y;float sp=uT*.55;vec3 a=texture2D(uN,vec2(vU.x*.9+vW.x*.07,v*2.2-sp)).rgb;vec3 b=texture2D(uN,vec2(vU.x*1.9+.3,v*1.3-sp*.7)).rgb;float f=smoothstep(.45,.95,a.g*.6+b.g*.5+v*.18+(1.-smoothstep(0.,.05,v))*.35);float ed=smoothstep(0.,.14,vU.x+(a.r-.5)*.12)*smoothstep(1.,.86,vU.x+(b.r-.5)*.12);vec3 c=mix(vec3(.10,.52,.78),vec3(.42,.84,.96),a.r);c=mix(c,vec3(1.),f);float al=ed*mix(.86,.62,v)*(1.-smoothstep(.55,1.,v));gl_FragColor=vec4(c,al);#include <colorspace_fragment>\n}`.replace('#include', '\n#include')
        : `uniform float uT;uniform sampler2D uN;varying vec2 vU;varying vec3 vW;void main(){vec2 p=vW.xz*.12;vec3 a=texture2D(uN,p+vec2(uT*.015,-uT*.06)).rgb;vec3 b=texture2D(uN,p*1.9+vec2(-uT*.02,-uT*.045)).rgb;float r=a.r*.6+b.r*.4;float d=length(vU-.5)*2.;vec3 c=mix(vec3(.05,.46,.70),vec3(.30,.80,.90),r);c=mix(c,vec3(.75,.93,1.),smoothstep(.62,.8,a.b*.5+b.b*.5)*.8);float foam=smoothstep(.80,1.,d+a.g*.22);c=mix(c,vec3(1.),foam*.75);gl_FragColor=vec4(c,.94);\n#include <colorspace_fragment>\n}` });
  }
  W.falls = [];
  function waterfall(x, y, z, w, h) {
    const n = 22, g = new THREE.PlaneGeometry(1, 1, 6, n), p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) { const t = 1 - (p.getY(i) + .5), k = Math.max(0, t - .06) / .94, X = p.getX(i) * w * (1 + .25 * k); p.setXYZ(i, x + X, y - (t < .06 ? t * 1.2 : .07 + h * k), z - .9 + (t < .06 ? t / .06 * .9 : .9 + 1.5 * Math.pow(k, .45)) - Math.abs(p.getX(i)) * .35); u.setY(i, t); }
    const m = new THREE.Mesh(g, waterMat(1)); m.renderOrder = 2; scene.add(m); const g2 = g.clone(); g2.translate(0, -.3, -.35); const m2 = new THREE.Mesh(g2, m.material); m2.renderOrder = 1; scene.add(m2); W.falls.push({ x, y, z: z + .3, w, h });
  }

  /* ---------- النباتات ---------- */
  function buildPlants() {
    const g1 = col('#3f7d1c'), g2 = col('#a5d84a');
    { const G = new Geo(); for (let i = 0; i < 7; i++) leaf(G, { x: rr(-.1, .1), z: rr(-.1, .1), yaw: i * .9 + rr(0, .5), pitch: rr(1, 1.4), bend: rr(.3, 1), len: rr(.28, .5), wid: .032, seg: 2, c0: col('#3c7a1a'), c1: col('#9fd048'), shape: 2 }); instances(G.build(), windMat({ amp: .1 }), plants.tuft, false); }
    { const G = new Geo(); for (let i = 0; i < 15; i++) leaf(G, { yaw: i * 2.4, pitch: 1.35 - (i / 15) * .8, bend: rr(.9, 1.5), len: rr(.75, 1.15), wid: .1, seg: 5, c0: col('#2f7a22'), c1: col('#86d24a') }); instances(G.build(), windMat({ amp: .1 }), plants.fern); }
    { const G = new Geo(), W1 = col('#ffffff'); for (let k = 0; k < 6; k++) { const a = k * 1.05, r = k ? rr(.18, .36) : 0, X = Math.cos(a) * r, Z = Math.sin(a) * r, Y = rr(.32, .52); for (let q = 0; q < 5; q++) { const c = new Color(1, 1, 1); c.isPetal = 1; leaf(G, { x: X, y: Y, z: Z, yaw: q * TAU / 5 + k, pitch: .55, bend: .8, len: .19, wid: .075, seg: 3, c0: col('#ffd9e6'), c1: W1, w0: .5, w1: .6 }); } }
      const petal = instances(G.build(), windMat({ amp: .08 }), plants.flower, true, true); const G2 = new Geo(); for (let i = 0; i < 9; i++) leaf(G2, { yaw: i * .75, pitch: .9, bend: .9, len: .42, wid: .085, seg: 3, c0: col('#2f7420'), c1: col('#6fbf3c'), w1: .5 }); for (let k = 0; k < 6; k++) leaf(G2, { x: Math.cos(k * 1.05) * .26, z: Math.sin(k * 1.05) * .26, y: .42, yaw: k, pitch: 1.4, bend: .4, len: .16, wid: .022, seg: 2, c0: col('#ffd23a'), c1: col('#ffe98a'), shape: 2 }); instances(G2.build(), windMat({ amp: .08 }), plants.flower); }
    { const G = new Geo(); for (let i = 0; i < 150; i++) { const u = rr(0, 1), a = rr(0, TAU), ph = Math.acos(1 - u * 1.05), r = rr(.62, .85), nx = Math.sin(ph) * Math.cos(a), ny = Math.cos(ph), nz = Math.sin(ph) * Math.sin(a), sh = .45 + .55 * Math.max(0, ny) * (r / .85); leaf(G, { x: nx * r * .8, y: .18 + ny * r * .8, z: nz * r * .8, yaw: a + rr(-.7, .7), pitch: Math.PI / 2 - ph + rr(-.3, .3), bend: .7, len: rr(.26, .4), wid: .09, seg: 2, c0: lerpC(g1, g2, sh * .4).multiplyScalar(.75), c1: lerpC(g1, g2, sh), w0: .3, w1: .5 }); } instances(G.build(), windMat({ amp: .07 }), plants.bush, true, true); }
    { // نخلة
      const G = new Geo(), H = 6, n = 9, m = 16, c0 = col('#6e4a28'), c1 = col('#b58a55'), bx = t => .9 * t * t; for (let r = 0; r <= m; r++) { const t = r / m, R = (.34 - .14 * t) * (1 + (r % 2 ? .13 : -.02)) * (r === 0 ? 1.4 : 1); for (let i = 0; i <= n; i++) { const a = i / n * TAU; G.v(bx(t) + Math.cos(a) * R, H * t, Math.sin(a) * R, Math.cos(a), .25, Math.sin(a), lerpC(c0, c1, r % 2 ? .9 : .25), t * t * .5); } } for (let r = 0; r < m; r++) for (let i = 0; i < n; i++) { const q = r * (n + 1) + i; G.tri(q, q + n + 1, q + 1); G.tri(q + 1, q + n + 1, q + n + 2); }
      const tx = bx(1); for (let f = 0; f < 15; f++) { const up = f < 5, yaw = f * 2.399, L = up ? 2.3 : 2.9, p0 = up ? 1.0 : .55 - (f % 3) * .18, bend = up ? 1.7 : 1.9; let px = 0, py = 0, a = p0; const S = 17, st = L / S, cy = Math.cos(yaw), sy = Math.sin(yaw), base = lerpC(col('#2f7a1c'), col('#4f9c26'), rnd()), tip = col('#a4d644'); for (let k = 0; k <= S; k++) { const t = k / S, X = tx + px * cy, Y = H + .05 + py, Z = px * sy; if (k > 1) for (const s of [-1, 1]) { const ll = .85 * Math.sin(Math.PI * (.14 + .8 * t)) ** .8, dx = -sy * s, dz = cy * s, w = .06, c = lerpC(base, tip, .25 + .6 * t), w0 = .5 + .9 * t * t; const A = G.v(X - cy * w, Y - Math.sin(a) * w, Z - sy * w, dx * .3, .9, dz * .3, c.clone().multiplyScalar(.7), w0), B = G.v(X + cy * w, Y + Math.sin(a) * w, Z + sy * w, dx * .3, .9, dz * .3, c.clone().multiplyScalar(.75), w0), C = G.v(X + dx * ll * .8 + cy * ll * .62, Y - ll * .34 + Math.sin(a) * .1, Z + dz * ll * .8 + sy * ll * .62, dx * .5, .7, dz * .5, c, w0 + .25); G.tri(A, B, C); } px += Math.cos(a) * st; py += Math.sin(a) * st; a -= bend / S; } }
      for (let i = 0; i < 5; i++) { const a = i * 1.26, c = col('#7a4a1c'), x = tx + Math.cos(a) * .22, z = Math.sin(a) * .22, y = H - .15, r = .17; const top = G.v(x, y + r, z, 0, 1, 0, c), bot = G.v(x, y - r, z, 0, -1, 0, c, .5), ring = [0, 1, 2, 3, 4, 5].map(k => G.v(x + Math.cos(k * TAU / 6) * r, y, z + Math.sin(k * TAU / 6) * r, Math.cos(k * TAU / 6), 0, Math.sin(k * TAU / 6), c, .5)); for (let k = 0; k < 6; k++) { G.tri(top, ring[(k + 1) % 6], ring[k]); G.tri(bot, ring[k], ring[(k + 1) % 6]); } }
      instances(G.build(), windMat({ amp: .3 }), plants.palm); }
    { const g = THREE.mergeVertices(new THREE.IcosahedronGeometry(1, 2).deleteAttribute('uv').deleteAttribute('normal')); const p = g.attributes.position, c = [], u = []; for (let i = 0; i < p.count; i++) { const v = new Vector3().fromBufferAttribute(p, i), k = 1 + .22 * Math.sin(v.x * 3.1 + 1) * Math.sin(v.y * 2.7) + .13 * Math.sin(v.z * 6 + v.x * 4) + .05 * Math.sin(v.y * 13 + v.z * 9); p.setXYZ(i, v.x * k, v.y * k * .78, v.z * k * .9); const s = 1.05 + .25 * v.y; c.push(s, s * .98, s * .95); u.push(v.x * .4 + v.z * .3, v.y * .4 + v.z * .2); } g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.computeVertexNormals(); instances(g, W.rockMat, plants.rock); }
  }

  /* ---------- البوابتان السحريتان ---------- */
  function buildPortals() {
    const stones = [], keep = W.capGeos; W.capGeos = stones; const runes = new Geo(), rc = col('#6ff0ff');
    // نبني القطع في مصفوفة منفصلة بخامة أبرد لونًا
    const block = (x, y, z, w, h, d, rz = 0) => { const g = new THREE.RoundedBoxGeometry(w, h, d, 1, .09), s = rr(.72, .98); g.rotateZ(rz); g.translate(x, y, z); const p = g.attributes.position, c = new Float32Array(p.count * 3), u = g.attributes.uv; for (let i = 0; i < p.count; i++) { c.set([s * .80, s * .92, s * 1.08], i * 3); u.setXY(i, (p.getX(i) + p.getZ(i)) / 2.6, p.getY(i) / 2.6); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); stones.push(g.index ? g.toNonIndexed() : g); };
    const rune = (x, y, z, rz) => { const e = new THREE.Matrix4().makeRotationZ(rz).setPosition(x, y, z), q = (a, b, w, h) => { const k = [[-w, -h], [w, -h], [w, h], [-w, h]].map(([i, j]) => { const v = new Vector3(a + i, b + j, 0).applyMatrix4(e); return runes.v(v.x, v.y, v.z, 0, 0, 1, rc); }); runes.tri(k[0], k[1], k[2]); runes.tri(k[0], k[2], k[3]); }; q(0, 0, .025, .15); const t = Math.floor(rnd() * 3); q(.07, .1, .07, .024); if (t > 0) q(-.07, 0, .07, .024); if (t > 1) q(.07, -.1, .07, .024); };
    for (const P of MAP.portals) {
      const { x, z } = P, R = 1.62, Y = 2.1; for (const s of [-1, 1]) { block(x + s * 1.72, .22, z, 1.02, .44, 1.3); for (let i = 0; i < 2; i++) { block(x + s * 1.7, .8 + i * .74, z, .84, .72, 1.05); rune(x + s * 1.7, .8 + i * .74, z + .535, 0); } block(x + s * 1.74, 2.0, z, 1, .24, 1.2); }
      for (let i = 0; i < 7; i++) { const a = (i + .5) / 7 * Math.PI, k = i === 3; block(x + Math.cos(a) * (R + .12 + (k ? .06 : 0)), Y + Math.sin(a) * (R + .12 + (k ? .06 : 0)), z, k ? .95 : .86, .78, k ? 1.18 : 1.05, a); rune(x + Math.cos(a) * (R + .14), Y + Math.sin(a) * (R + .14), z + (k ? .6 : .535), a - Math.PI / 2); }
      block(x, .1, z + .85, 3.4, .2, .9); block(x, .05, z + 1.5, 4, .1, .8);
      const sh = new THREE.Shape(); sh.moveTo(-1.34, 0); sh.lineTo(1.34, 0); sh.lineTo(1.34, 2.1); sh.absarc(0, 2.1, 1.34, 0, Math.PI); sh.lineTo(-1.34, 0); const u = { uT: time, uPow: { value: 1 } };
      const disc = new THREE.Mesh(new THREE.ShapeGeometry(sh, 24), new THREE.ShaderMaterial({ uniforms: u, side: THREE.DoubleSide, vertexShader: 'varying vec2 p;void main(){p=position.xy-vec2(0.,1.72);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec2 p;uniform float uT,uPow;void main(){vec2 q=p/vec2(1.34,1.72);float r=length(q),a=atan(q.y,q.x);float s=sin(a*2.+log(r+.06)*5.2+uT*2.6)*.5+.5;float s2=sin(a*5.-log(r+.05)*7.+uT*-3.4+s*2.)*.5+.5;float core=exp(-r*r*7.);vec3 c=mix(vec3(.005,.05,.42),vec3(.02,.36,1.),s);c=mix(c,vec3(.25,.85,1.),pow(s,4.)*.8+pow(s2,6.)*.45);c+=vec3(.75,.95,1.)*core*(.8+.25*sin(uT*5.));c+=vec3(.05,.45,1.)*smoothstep(.72,1.08,r)*1.1;gl_FragColor=vec4(c*uPow,1.);\n#include <colorspace_fragment>\n}` })); disc.position.set(x, .05, z - .05); scene.add(disc);
      // جسيمات تدور حول البوابة
      const n = 70, pp = new Float32Array(n * 3); for (let i = 0; i < n; i++) pp.set([rnd(), rnd(), rnd()], i * 3); const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pp, 3)); const pts = new THREE.Points(pg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...u, uS: W.pointScale }, vertexShader: 'uniform float uT,uS,uPow;varying float vA;void main(){float t=fract(uT*(.10+position.y*.16)+position.x);float a=position.z*6.283+uT*(1.+position.y)+t*4.;float r=mix(2.5,.35,t);vec3 q=vec3(cos(a)*r,1.9+sin(a)*r*1.12,.35+.9*(1.-t)*position.y);vA=sin(t*3.1416);vec4 m=modelViewMatrix*vec4(q,1.);gl_Position=projectionMatrix*m;gl_PointSize=uS*(.10+.16*position.y)*uPow/-m.z;}', fragmentShader: 'varying float vA;void main(){float d=length(gl_PointCoord-.5)*2.;float a=pow(max(0.,1.-d),1.8);gl_FragColor=vec4(vec3(.35,.8,1.)*1.4,a*vA);}' })); pts.position.set(x, 0, z); pts.frustumCulled = false; scene.add(pts);
      const halo = new THREE.Mesh(new THREE.PlaneGeometry(7, 7), new THREE.MeshBasicMaterial({ map: W.glowTex, color: '#1f8cff', transparent: true, opacity: .5, blending: THREE.AdditiveBlending, depthWrite: false })); halo.rotation.x = -Math.PI / 2; halo.position.set(x, .06, z + 1.6); scene.add(halo);
      W.portals.push({ ...P, u, halo });
    }
    const m = new THREE.Mesh(THREE.mergeGeometries(stones), new THREE.MeshStandardMaterial({ map: tex.cap, normalMap: tex.capN, vertexColors: true, roughness: .8 })); m.castShadow = m.receiveShadow = true; scene.add(m); W.capGeos = keep;
    const rm = new THREE.Mesh(runes.build(), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })); scene.add(rm); W.runes = rm;
  }

  /* ---------- لافتات الإجابات وتوهج الأبواب ---------- */
  function buildRoomsUI(PITCH) {
    for (const R of W.rooms) {
      const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(10.4, 5.2), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false, depthTest: false })); m.rotation.x = -PITCH; m.position.set(R.cx, 1.5, R.id === 0 ? R.doorZ - 3.9 : (R.z0 + R.z1) / 2 - .5); m.renderOrder = 8; scene.add(m); R.label = m; R.labelBase = 1.5;
      R.setText = (text, state) => {
        const x = c.getContext('2d'); x.clearRect(0, 0, 1024, 512); x.direction = 'rtl'; x.textAlign = 'center'; x.textBaseline = 'middle'; let fs = 150, lines; const words = String(text).trim().split(/\s+/);
        for (; fs > 44; fs -= 6) { x.font = `900 ${fs}px Cairo, Tahoma, sans-serif`; lines = []; let l = ''; for (const w of words) { const q = l ? l + ' ' + w : w; if (x.measureText(q).width > 900 && l) { lines.push(l); l = w; } else l = q; } lines.push(l); if (lines.length * fs * 1.22 < 470 && lines.every(q => x.measureText(q).width < 930) && (lines.length <= 2 || fs < 104)) break; }
        lines.forEach((l, i) => { const y = 256 + (i - (lines.length - 1) / 2) * fs * 1.22; x.lineJoin = 'round'; x.shadowColor = 'rgba(0,0,0,.45)'; x.shadowBlur = 14; x.shadowOffsetY = 8; x.strokeStyle = '#1c1008'; x.lineWidth = fs * .24; x.strokeText(l, 512, y); x.shadowColor = 'transparent'; x.fillStyle = state === 'wrong' ? '#ffb3a6' : '#ffffff'; x.fillText(l, 512, y); });
        if (state === 'wrong') { x.strokeStyle = '#1c1008'; x.lineWidth = 40; x.lineCap = 'round'; for (const [w, k] of [['#1c1008', 44], ['#ff4a35', 24]]) { x.strokeStyle = w; x.lineWidth = k; x.beginPath(); x.moveTo(470, 20 + 14); x.lineTo(554, 90); x.moveTo(554, 34); x.lineTo(470, 90); x.stroke(); } }
        t.needsUpdate = true;
      };
      const u = { uT: time, uC: { value: new Color('#ffd98a') }, uP: { value: .28 } }; const gate = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.4), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: u, vertexShader: 'varying vec2 vU;void main(){vU=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 vU;uniform float uT,uP;uniform vec3 uC;void main(){float s=.6+.4*sin(vU.y*14.-uT*2.4+sin(vU.x*9.+uT)*1.3);float e=smoothstep(.0,.5,abs(vU.x-.5)*1.1+.1)+.35;gl_FragColor=vec4(uC*s*e,uP*(1.1-vU.y*.7));}' })); gate.position.set(R.cx, 1.2, R.doorZ + .1); gate.renderOrder = 3; scene.add(gate);
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(6, 5), new THREE.MeshBasicMaterial({ map: W.glowTex, color: '#ffd98a', transparent: true, opacity: .22, blending: THREE.AdditiveBlending, depthWrite: false })); pool.rotation.x = -Math.PI / 2; pool.position.set(R.cx, .04, R.doorZ + 1.5); scene.add(pool);
      const big = new THREE.Mesh(new THREE.PlaneGeometry(15, 13), new THREE.MeshBasicMaterial({ map: W.glowTex, color: '#3dff7a', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })); big.rotation.x = -Math.PI / 2; big.position.set(R.cx, .07, (R.z0 + R.z1) / 2); scene.add(big);
      R.glow = (hex, p, b = 0) => { u.uC.value.set(hex); u.uP.value = p; pool.material.color.set(hex); pool.material.opacity = Math.min(1, p * .8); big.material.color.set(hex); big.material.opacity = b; };
      R.idle = () => R.glow('#ffd98a', .28); R.idle();
    }
  }

  /* ---------- السماء والسحب ---------- */
  function buildSky() {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { uT: time, uC: { value: tex.cloud }, uA: { value: 1.7 }, uO: { value: new THREE.Vector2() } }, vertexShader: 'varying vec2 u;void main(){u=position.xy;gl_Position=vec4(position.xy,1.,1.);}', fragmentShader: `varying vec2 u;uniform float uT,uA;uniform vec2 uO;uniform sampler2D uC;void main(){vec2 p=vec2(u.x*uA,u.y)*.30+uO;float a=texture2D(uC,p*.55+vec2(uT*.0035,.1)).r;float b=texture2D(uC,p*1.25+vec2(uT*.0065,.4)).r;float d=a*.68+b*.42;float k=smoothstep(.42,.86,d);float l=texture2D(uC,p*.55+vec2(uT*.0035-.012,.1+.022)).r;float sh=clamp((a-l)*3.2+.62,0.,1.);vec3 s=mix(vec3(.30,.66,.93),vec3(.10,.40,.80),smoothstep(-1.,1.,u.y));vec3 c=mix(vec3(.62,.77,.92),vec3(1.),sh);gl_FragColor=vec4(mix(s,c,k*.92),1.);}` })); m.frustumCulled = false; m.renderOrder = -100; scene.add(m); W.sky = m.material.uniforms;
    const t = tex.puff; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; W.puffs = []; for (let i = 0; i < 20; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, opacity: rr(.75, .98) })), side = i % 2 ? 1 : -1; const w = rr(14, 26); s.scale.set(w, w * .72, 1); s.position.set(side * rr(22, 62), rr(-25, -13), rr(-34, 34)); if (i > 13) s.position.set(rr(-40, 40), rr(-24, -17), rr(24, 34)); s.renderOrder = -50; s.userData.v = rr(.25, .7); scene.add(s); W.puffs.push(s); }
  }

  /* ---------- نظام الجسيمات ---------- */
  W.pointScale = { value: 900 };
  const PN = 900, P = { p: new Float32Array(PN * 3), c: new Float32Array(PN * 4), s: new Float32Array(PN), list: Array.from({ length: PN }, () => ({ life: 0 })), head: 0 };
  function buildParticles() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P.p, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aC', new THREE.BufferAttribute(P.c, 4).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aS', new THREE.BufferAttribute(P.s, 1).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uS: W.pointScale }, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader: 'attribute vec4 aC;attribute float aS;uniform float uS;varying vec4 v;void main(){v=aC;vec4 m=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;gl_PointSize=aS*uS/-m.z;}', fragmentShader: 'varying vec4 v;void main(){float d=length(gl_PointCoord-.5)*2.;float a=v.a<0.?step(d,.8):smoothstep(1.,.1,d);float k=abs(v.a);gl_FragColor=vec4(v.rgb,1.);\n#include <colorspace_fragment>\nif(k>1.)gl_FragColor=vec4(gl_FragColor.rgb*a*(k-1.),0.);else gl_FragColor=vec4(gl_FragColor.rgb*a*k,a*k);}' })); m.frustumCulled = false; m.renderOrder = 6; scene.add(m); P.g = g;
  }
  /* add=true إضاءة إضافية، grav جاذبية، conf قصاصات */
  W.emit = (n, f) => { n = Math.ceil(n * W.fx); for (let i = 0; i < n; i++) { const q = P.list[P.head]; P.head = (P.head + 1) % PN; Object.assign(q, { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 0, drag: 0, s0: .2, s1: 0, r: 1, G: 1, b: 1, a: 1, add: false, floor: false }, f(i, n)); q.life = q.max = q.t || 1; } }; W.fx = 1;
  W.rgb = h => { const c = col(h); return { r: c.r, G: c.g, b: c.b }; };
  W.particles = dt => { for (let i = 0; i < PN; i++) { const q = P.list[i]; if (q.life <= 0) { P.s[i] = 0; continue; } q.life -= dt; const t = 1 - Math.max(0, q.life) / q.max, k = Math.max(0, 1 - q.drag * dt); q.vy -= q.g * dt; q.vx *= k; q.vy *= k; q.vz *= k; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; if (q.floor && q.y < .05 && q.vy < 0) { q.y = .05; q.vy *= -.3; q.vx *= .6; q.vz *= .6; } P.p[i * 3] = q.x; P.p[i * 3 + 1] = q.y; P.p[i * 3 + 2] = q.z; P.s[i] = q.life > 0 ? q.s0 + (q.s1 - q.s0) * t : 0; const a = q.a * (t < .12 ? t / .12 : 1 - Math.pow((t - .12) / .88, 2)); P.c[i * 4] = q.r; P.c[i * 4 + 1] = q.G; P.c[i * 4 + 2] = q.b; P.c[i * 4 + 3] = q.add ? 1.001 + a : a; } for (const k in P.g.attributes) P.g.attributes[k].needsUpdate = true; };

  /* ---------- العملات ---------- */
  function buildCoins() { const g = new THREE.CylinderGeometry(.46, .46, .13, 22); g.rotateX(Math.PI / 2); const g2 = new THREE.TorusGeometry(.45, .075, 6, 22); const m = THREE.mergeGeometries([g.toNonIndexed(), g2.toNonIndexed()]); W.coins = new THREE.InstancedMesh(m, new THREE.MeshStandardMaterial({ color: '#ffc21a', metalness: .55, roughness: .28, emissive: '#a85a00', emissiveIntensity: .45 }), 14); W.coins.castShadow = true; W.coins.frustumCulled = false; scene.add(W.coins); }

  W.build = async (PITCH, progress) => {
    await loadTextures(p => progress(p * .5));
    W.glowTex = canvasTex(128, 128, (c) => { const g = c.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.4, 'rgba(255,255,255,.42)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); });
    const steps = [buildSky, buildWalls, buildFloor, buildIslands, buildPlants, buildPortals, finishCaps, () => buildRoomsUI(PITCH), buildParticles, buildCoins];
    for (let i = 0; i < steps.length; i++) { steps[i](); progress(.5 + .5 * (i + 1) / steps.length); await new Promise(r => setTimeout(r)); }
    const sun = W.sun = new THREE.DirectionalLight('#fff0d2', 3.1); sun.position.set(-20, 44, 17); sun.target.position.set(0, 0, -1); sun.castShadow = true; Object.assign(sun.shadow.camera, { left: -44, right: 44, top: 27, bottom: -27, near: 10, far: 95 }); sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0004; sun.shadow.normalBias = .035; sun.shadow.radius = 3; scene.add(sun, sun.target); scene.add(new THREE.HemisphereLight('#cfe8ff', '#b98a58', 1.25));
  };
  W.envFrom = renderer => { const s = new THREE.Scene(), m = new THREE.Mesh(new THREE.SphereGeometry(10, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 p;void main(){vec3 c=mix(vec3(.55,.42,.28),vec3(.45,.68,1.),smoothstep(-.25,.35,p.y));c+=vec3(3.,2.6,1.9)*pow(max(0.,dot(p,normalize(vec3(-.4,.85,.35)))),24.);gl_FragColor=vec4(c,1.);}' })); s.add(m); const g = new THREE.PMREMGenerator(renderer); scene.environment = g.fromScene(s, .02).texture; scene.environmentIntensity = .5; g.dispose(); };
  let spray = 0;
  W.update = (dt, cam) => {
    time.value += dt; for (const s of W.puffs) { s.position.x += s.userData.v * dt; if (s.position.x > 66) s.position.x = -66; }
    W.sky.uO.value.set(cam.position.x * .0016, -cam.position.z * .0016);
    const k = .75 + .25 * Math.sin(time.value * 2.2); W.runes.material.color.setScalar(k + .15);
    for (const R of W.rooms) R.label.position.y = R.labelBase + Math.sin(time.value * 1.4 + R.id * 1.7) * .07;
    spray += dt * 34 * W.fx; while (spray > 1) { spray--; const f = W.falls[Math.floor(Math.random() * W.falls.length)], low = Math.random() < .6; W.emit(1 / W.fx, () => ({ x: f.x + (Math.random() - .5) * f.w * (low ? 1.3 : 1), y: low ? f.y - f.h * .42 - Math.random() * 3 : f.y - .2, z: f.z + (low ? 1.3 : .3), vx: (Math.random() - .5) * 1.2, vy: low ? .5 : .6, vz: .6 + Math.random() * .6, g: low ? .4 : 2.4, s0: low ? .5 : .14, s1: low ? 1.7 : .3, a: low ? .22 : .6, t: 1.4, r: .95, G: .98, b: 1 })); }
  };
  return W;
})();
