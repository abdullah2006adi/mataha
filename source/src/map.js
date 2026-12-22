/* ===== خريطة المتاهة: الجدران والغرف والبوابات وشبكة المسارات =====
   المحور x لليمين و z باتجاه الكاميرا. وحدة القياس متر تقريبًا. */
const MAP = (() => {
  const T = .4, DOOR = 1.3; // نصف سماكة الجدار، نصف فتحة الباب
  const rooms = [
    { id: 0, x0: -6, x1: 6, z0: -19.5, z1: -9.5 },      // أعلى
    { id: 1, x0: -20.5, x1: -10.5, z0: -4, z1: 5 },     // يسار
    { id: 2, x0: 10.5, x1: 20.5, z0: -4, z1: 5 },       // يمين
    { id: 3, x0: -6, x1: 6, z0: 5.5, z1: 13 }           // أسفل
  ].map(r => ({ ...r, cx: (r.x0 + r.x1) / 2, doorZ: r.z1, pitX: (r.x0 + r.x1) / 2, pitZ: r.z1 - 4.25, pitW: 5.2, pitD: 3.9 }));
  const walls = [ // [x1,z1,x2,z2]
    // السور الخارجي
    [-25, -15, -13, -15], [-13, -15, -13, -12.8], [-13, -12.8, -6, -12.8], [6, -12.8, 13, -12.8], [13, -15, 13, -12.8], [13, -15, 25, -15],
    [-25, -15, -25, 17], [25, -15, 25, 17], [-25, 17, 25, 17],
    // الساحة الوسطى
    [-6, -6, -6, -.5], [6, -6, 6, -2.6], [-6, 3.2, -6, 5.5], [6, 3.2, 6, 5.5],
    // أعلى اليسار
    [-25, -7.5, -17.5, -7.5], [-13.5, -9.4, -13.5, -4],
    // أعلى اليمين
    [17.5, -7.5, 25, -7.5], [10.5, -9.2, 14, -9.2], [10.5, -9.2, 10.5, -4], [14, -9.2, 14, -4],
    // أسفل اليسار
    [-25, 8.7, -17.5, 8.7], [-13.5, 8.7, -6, 8.7], [-13.5, 8.7, -13.5, 13], [-13.5, 13, -6, 13],
    // أسفل اليمين
    [6, 8.7, 13, 8.7], [13, 8.7, 13, 13], [6, 13, 19.5, 13], [16.6, 8.7, 25, 8.7]
  ];
  for (const r of rooms) walls.push([r.x0, r.z0, r.x1, r.z0], [r.x0, r.z0, r.x0, r.z1], [r.x1, r.z0, r.x1, r.z1], [r.x0, r.z1, r.cx - DOOR, r.z1], [r.cx + DOOR, r.z1, r.x1, r.z1]);
  // أحواض النباتات (لا يمكن السير فوقها) [x0,z0,x1,z1]
  const beds = [
    [-5.6, -5.9, -3, -1], [3, -5.9, 5.6, -2.7], [-5.6, 3.7, -3.4, 5.1], [3.4, 3.7, 5.6, 5.1],
    [-24.6, -14.6, -21, -11], [-24.6, -11, -23.2, -7.9], [-13.1, -6.9, -11, -4.4], [10.9, -8.8, 13.6, -4.4],
    [-13.1, 9.1, -6.4, 12.6], [6.4, 9.1, 12.6, 12.6], [23, 9.1, 24.6, 12.2], [22.6, 15.2, 24.6, 16.6], [-24.6, 14.9, -23.4, 16.6],
    [13.4, -14.6, 15.6, -13.2], [23.6, -9.6, 24.6, -7.9]
  ];
  const portals = [{ x: -21.6, z: 10.9 }, { x: 20.6, z: -12.9 }].map((p, i) => ({ ...p, i, outX: p.x, outZ: p.z + 2.6 }));
  const start = { x: 0, z: 1.4 };
  // صناديق التصادم
  const boxes = walls.map(([a, b, c, d]) => ({ x0: Math.min(a, c) - T, x1: Math.max(a, c) + T, z0: Math.min(b, d) - T, z1: Math.max(b, d) + T }));
  for (const b of beds) boxes.push({ x0: b[0], z0: b[1], x1: b[2], z1: b[3], bed: 1 });
  for (const r of rooms) for (const s of [-1, 1]) { const x = r.cx + s * (DOOR + .02); boxes.push({ x0: x - .32, x1: x + .32, z0: r.doorZ - .5, z1: r.doorZ + .72 }); }
  for (const p of portals) boxes.push({ x0: p.x - 2.1, x1: p.x - 1.35, z0: p.z - .6, z1: p.z + .6 }, { x0: p.x + 1.35, x1: p.x + 2.1, z0: p.z - .6, z1: p.z + .6 }, { x0: p.x - 1.4, x1: p.x + 1.4, z0: p.z - .9, z1: p.z - .25 });

  /* دفع دائرة خارج كل الصناديق: يمنع اختراق الجدران ويسمح بالانزلاق على امتدادها */
  function collide(p, r, extra) {
    let hit = false;
    for (let it = 0; it < 4; it++) {
      let any = false;
      for (const list of [boxes, extra || []]) for (const b of list) {
        const cx = Math.max(b.x0, Math.min(p.x, b.x1)), cz = Math.max(b.z0, Math.min(p.z, b.z1)), dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        any = hit = true;
        if (d2 > 1e-9) { const d = Math.sqrt(d2), k = (r - d) / d; p.x += dx * k; p.z += dz * k; }
        else { const l = p.x - b.x0, R = b.x1 - p.x, u = p.z - b.z0, w = b.z1 - p.z, m = Math.min(l, R, u, w); if (m === l) p.x = b.x0 - r; else if (m === R) p.x = b.x1 + r; else if (m === u) p.z = b.z0 - r; else p.z = b.z1 + r; }
      }
      if (!any) break;
    }
    return hit;
  }
  // أبواب غرف الإجابات مغلقة أمام الوحوش
  const doorBlocks = rooms.map(r => ({ x0: r.cx - DOOR, x1: r.cx + DOOR, z0: r.doorZ - .4, z1: r.doorZ + .7 }));
  const inRoom = (x, z) => rooms.find(r => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);

  /* شبكة المسارات للوحوش */
  const CS = .5, GX = -25, GZ = -20, W = 101, H = 75, N = W * H, clear = new Float32Array(N);
  const cx = i => GX + (i % W) * CS, cz = i => GZ + Math.floor(i / W) * CS;
  const cell = (x, z) => { const a = Math.round((x - GX) / CS), b = Math.round((z - GZ) / CS); return a < 0 || b < 0 || a >= W || b >= H ? -1 : b * W + a; };
  const solid = boxes.concat(doorBlocks);
  for (let i = 0; i < N; i++) {
    const x = cx(i), z = cz(i); let d = 9;
    for (const b of solid) { const dx = Math.max(b.x0 - x, 0, x - b.x1), dz = Math.max(b.z0 - z, 0, z - b.z1); d = Math.min(d, Math.hypot(dx, dz)); }
    if (z < -14.7 || Math.abs(x) > 24.7 || z > 16.7 || inRoom(x, z) || (z < -12.7 && Math.abs(x) < 13)) d = 0;
    clear[i] = d;
  }
  const RAD = 1.02, open = i => i >= 0 && clear[i] >= RAD;
  const NB = [[1, 0, 10], [-1, 0, 10], [0, 1, 10], [0, -1, 10], [1, 1, 14], [1, -1, 14], [-1, 1, 14], [-1, -1, 14]];
  /* حقل مسافات من نقطة هدف (Dijkstra بسلال) مع تفضيل منتصف الممر */
  function field(x, z, out = new Uint16Array(N), max = 65535, extra = null) { // extra: كلفة إضافية لكل خلية (لتفريق المطاردين)
    out.fill(65535); const B = []; const push = (i, d) => { if (d < out[i] && d < max) { out[i] = d; (B[d] ||= []).push(i); } };
    let s = cell(x, z);
    if (open(s)) push(s, 0); else for (let r = 1; r < 7 && !B.length; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { const i = cell(x + a * CS, z + b * CS); if (open(i)) push(i, Math.round(Math.hypot(a, b) * 10)); }
    for (let d = 0; d < B.length; d++) if (B[d]) for (const i of B[d]) {
      if (out[i] !== d) continue; const ix = i % W;
      for (const [a, b, c] of NB) { const nx = ix + a; if (nx < 0 || nx >= W) continue; const j = i + a + b * W; if (j < 0 || j >= N || !open(j) || (a && b && (!open(i + a) || !open(i + b * W)))) continue; push(j, d + c + (clear[j] < 1.5 ? 6 : 0) + (extra ? extra[j] : 0)); }
    }
    return out;
  }
  function nearestOpen(x, z) { let best = -1, bd = 1e9; const c = cell(x, z); if (open(c)) return c; for (let a = -8; a <= 8; a++) for (let b = -8; b <= 8; b++) { const i = cell(x + a * CS, z + b * CS); if (open(i)) { const d = Math.hypot(cx(i) - x, cz(i) - z); if (d < bd) { bd = d; best = i; } } } return best; }
  /* الخطوة التالية: ننزل في الحقل عدة خلايا للأمام لنحصل على اتجاه ناعم */
  function descend(f, x, z, steps = 4) {
    let i = nearestOpen(x, z); if (i < 0) return null;
    for (let k = 0; k < steps; k++) { let b = i, bd = f[i]; const ix = i % W; for (const [a, c] of NB) { if (ix + a < 0 || ix + a >= W) continue; const j = i + a + c * W; if (j < 0 || j >= N || !open(j) || (a && c && (!open(i + a) || !open(i + c * W)))) continue; if (f[j] < bd) { bd = f[j]; b = j; } } if (b === i) break; i = b; }
    return { x: cx(i), z: cz(i), d: f[i] };
  }
  /* خط النظر: هل يوجد جدار بين نقطتين؟ (الأحواض منخفضة ولا تحجب) */
  const tall = boxes.filter(b => !b.bed);
  function sees(ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az;
    for (const b of tall) { let t0 = 0, t1 = 1; if (Math.abs(dx) < 1e-6) { if (ax < b.x0 || ax > b.x1) continue; } else { let p = (b.x0 - ax) / dx, q = (b.x1 - ax) / dx; if (p > q) [p, q] = [q, p]; t0 = Math.max(t0, p); t1 = Math.min(t1, q); } if (Math.abs(dz) < 1e-6) { if (az < b.z0 || az > b.z1) continue; } else { let p = (b.z0 - az) / dz, q = (b.z1 - az) / dz; if (p > q) [p, q] = [q, p]; t0 = Math.max(t0, p); t1 = Math.min(t1, q); } if (t0 <= t1) return false; }
    return true;
  }
  /* نقاط التجول: موزعة تلقائيًا على كل ممرات المتاهة */
  const nodes = [];
  { const c = []; for (let i = 0; i < N; i++) if (clear[i] >= 1.25) c.push(i); let cur = c.reduce((a, b) => cx(b) + cz(b) < cx(a) + cz(a) ? b : a); const d = new Map(c.map(i => [i, 1e9])); while (true) { nodes.push({ x: cx(cur), z: cz(cur), f: field(cx(cur), cz(cur)), t: 0 }); const f = nodes[nodes.length - 1].f; let best = -1, bd = 52; for (const i of c) { const v = Math.min(d.get(i), f[i]); d.set(i, v); if (v > bd) { bd = v; best = i; } } if (best < 0) break; cur = best; } }
  return { sees, nodes, T, DOOR, rooms, walls, beds, portals, start, boxes, collide, doorBlocks, field, descend, nearestOpen, cell, open, clear, inRoom, W, H, N, cx, cz };
})();
