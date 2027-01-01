/* ============================================================
   بنك الأسئلة — عدّل هنا مباشرة، أو من زر «بنك الأسئلة» داخل اللعبة
   q: نص السؤال | a: أربع إجابات | c: رقم الإجابة الصحيحة (1 إلى 4) | d: الصعوبة (1 سهل، 2 متوسط، 3 صعب)
   ترتيب الإجابات يتغير تلقائيًا بين الجولات، فلا علاقة للصواب بمكان البوابة.
   ============================================================ */
const DEFAULT_QUESTIONS = [
  { q: 'بشّر الله تعالى رسوله في سورة الشرح بـ:', a: ['العيش أكثر من مائة عام', 'اليُسر بعد العسر', 'الحياة بعد الموت', 'أنهار العسل في الدنيا'], c: 2, d: 1 },
  { q: 'كم عدد سور القرآن الكريم؟', a: ['114 سورة', '100 سورة', '120 سورة', '99 سورة'], c: 1, d: 1 },
  { q: 'ما أول أركان الإسلام؟', a: ['الصلاة', 'الزكاة', 'الشهادتان', 'الحج'], c: 3, d: 1 },
  { q: 'في أي شهر فُرض الصيام على المسلمين؟', a: ['شعبان', 'شوال', 'محرّم', 'رمضان'], c: 4, d: 1 },
  { q: 'ما أطول سورة في القرآن الكريم؟', a: ['آل عمران', 'البقرة', 'النساء', 'الأعراف'], c: 2, d: 1 },
  { q: 'أين نزل الوحي أول مرة على النبي ﷺ؟', a: ['غار حراء', 'غار ثور', 'جبل أحد', 'المسجد الأقصى'], c: 1, d: 1 },
  { q: 'إلى أي مدينة هاجر النبي ﷺ من مكة؟', a: ['الطائف', 'القدس', 'المدينة المنورة', 'الحبشة'], c: 3, d: 1 },
  { q: 'من أول الخلفاء الراشدين؟', a: ['عمر بن الخطاب', 'عثمان بن عفان', 'علي بن أبي طالب', 'أبو بكر الصديق'], c: 4, d: 2 },
  { q: 'أي سورة لا تبدأ بالبسملة؟', a: ['الأنفال', 'التوبة', 'يونس', 'هود'], c: 2, d: 2 },
  { q: 'في أي سنة هجرية وقعت غزوة بدر الكبرى؟', a: ['الثانية', 'الأولى', 'الثالثة', 'الخامسة'], c: 1, d: 2 },
  { q: 'إلى أين كان المسلمون يتجهون في صلاتهم قبل تحويل القبلة إلى الكعبة؟', a: ['المسجد النبوي', 'مسجد قباء', 'بيت المقدس', 'جبل الطور'], c: 3, d: 2 },
  { q: 'من النبي الذي ابتلعه الحوت؟', a: ['أيوب عليه السلام', 'يوسف عليه السلام', 'نوح عليه السلام', 'يونس عليه السلام'], c: 4, d: 1 }
];
const Bank = (() => {
  const KEY = 'maze-answers-bank-v1'; let list;
  const valid = x => x && typeof x.q === 'string' && x.q.trim() && Array.isArray(x.a) && x.a.length === 4 && x.a.every(s => String(s).trim()) && x.c >= 1 && x.c <= 4;
  const clean = x => ({ q: x.q.trim(), a: x.a.map(s => String(s).trim()), c: +x.c, d: clamp(+x.d || 1, 1, 3) });
  /* rows: كل أسطر الجدول حتى الناقصة، list: المكتمل منها فقط وهو ما يدخل اللعبة */
  let rows; const row = x => ({ q: String(x?.q ?? ''), a: [0, 1, 2, 3].map(i => String(x?.a?.[i] ?? '')), c: clamp(+x?.c || 1, 1, 4), d: clamp(+x?.d || 1, 1, 3) }), blank = x => !x.q.trim() && x.a.every(s => !s.trim());
  const use = r => { rows = r.map(row); list = rows.filter(valid).map(clean); if (!list.length) list = DEFAULT_QUESTIONS.map(clean); };
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (Array.isArray(s) && s.length) use(s); } catch (e) {}
  if (!rows) use(DEFAULT_QUESTIONS);
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(rows.filter(r => !blank(r)))); return true; } catch (e) { return false; } };
  const digits = s => String(s).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));

  /* جدول نصي (CSV أو منسوخ من إكسل) إلى خلايا، مع دعم النص بين علامتي اقتباس */
  function cells(txt) {
    txt = txt.replace(/^\uFEFF/, ''); const first = txt.split('\n')[0], sep = first.includes('\t') ? '\t' : (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : ','; const out = []; let r = [], c = '', q = false;
    for (let i = 0; i < txt.length; i++) { const ch = txt[i]; if (q) { if (ch === '"') { if (txt[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; } else if (ch === '"' && !c) q = true; else if (ch === sep) { r.push(c); c = ''; } else if (ch === '\n') { r.push(c); out.push(r); r = []; c = ''; } else if (ch !== '\r') c += ch; }
    if (c || r.length) { r.push(c); out.push(r); } return out;
  }
  /* قراءة ملف إكسل xlsx مباشرة في المتصفح: فك الضغط ثم قراءة أول ورقة */
  async function xlsx(buf) {
    const v = new DataView(buf), u8 = new Uint8Array(buf), td = new TextDecoder(); let e = buf.byteLength - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw Error('zip'); const files = {}; let p = v.getUint32(e + 16, true);
    for (let n = v.getUint16(e + 10, true); n--;) { const nl = v.getUint16(p + 28, true), name = td.decode(u8.subarray(p + 46, p + 46 + nl)); files[name.replace(/^\//, '')] = { m: v.getUint16(p + 10, true), s: v.getUint32(p + 20, true), o: v.getUint32(p + 42, true) }; p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true); }
    const xml = async n => { const f = files[n]; if (!f) return null; const st = f.o + 30 + v.getUint16(f.o + 26, true) + v.getUint16(f.o + 28, true); let d = u8.subarray(st, st + f.s); if (f.m) d = new Uint8Array(await new Response(new Blob([d]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()); return new DOMParser().parseFromString(td.decode(d), 'application/xml'); };
    const all = (n, t) => [...n.getElementsByTagNameNS('*', t)], text = n => all(n, 't').filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join('');
    const wb = await xml('xl/workbook.xml'), rel = await xml('xl/_rels/workbook.xml.rels'), ss = await xml('xl/sharedStrings.xml'), S = ss ? all(ss, 'si').map(text) : []; if (!wb) throw Error('xlsx');
    for (const sh of all(wb, 'sheet')) {
      const id = [...sh.attributes].find(a => a.localName === 'id')?.value, t = rel && all(rel, 'Relationship').find(r => r.getAttribute('Id') === id)?.getAttribute('Target'), doc = t && await xml(t[0] === '/' ? t.slice(1) : 'xl/' + t); if (!doc) continue;
      const out = all(doc, 'row').map(r => { const o = []; let k = 0; for (const c of all(r, 'c')) { const ref = (c.getAttribute('r') || '').match(/^[A-Z]+/); if (ref) k = [...ref[0]].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1; const ty = c.getAttribute('t'), val = all(c, 'v')[0]?.textContent ?? ''; o[k++] = ty === 's' ? S[+val] ?? '' : ty === 'inlineStr' ? text(c) : ty === 'e' ? '' : val; } return Array.from(o, x => x ?? ''); });
      if (out.some(r => r.some(c => c.trim()))) return out;
    }
    return [];
  }
  /* خلايا الجدول إلى أسئلة: السؤال، الصحيحة، ثم ثلاث خاطئة، ثم الصعوبة إن وجدت. ويتعرف على عناوين الأعمدة أيًا كان ترتيبها */
  function fromCells(t) {
    t = t.map(r => r.map(c => String(c).trim())).filter(r => r.some(Boolean)); if (!t.length) return [];
    let Q = 0, C = 1, W = [2, 3, 4], D = 5, N = -1; const h = t[0], isQ = c => /سؤال|أسئلة|اسئلة|question/i.test(c) && c.length < 30 && !/[؟?]/.test(c), isA = c => /إجاب|اجاب|جواب|أجوب|خيار|صحيح|خاط|خطأ|answer|correct|wrong/i.test(c);
    if (h.some(isQ) && h.some(c => isA(c) && c.length < 40)) {
      t = t.slice(1); Q = h.findIndex(isQ); N = h.findIndex(c => /رقم/.test(c) && /صحيح/.test(c)); C = h.findIndex((c, i) => i !== N && i !== Q && (/correct/i.test(c) && !/in/i.test(c) || /صحيح|صواب/.test(c) && !/غير|خاط|خطأ|رقم/.test(c))); D = h.findIndex(c => /صعوبة|مستوى|level/i.test(c));
      const A = h.map((c, i) => i).filter(i => i !== Q && i !== N && i !== D && i !== C && isA(h[i])); if (C < 0 && N < 0) C = A.shift(); W = A;
    } else if (t.length > 1 && t.every(r => /^\d+[.)]?$/.test(digits(r[0])))) { Q = 1; C = 2; W = [3, 4, 5]; D = 6; } // عمود ترقيم
    const lvl = s => /صعب/.test(s) ? 3 : /متوسط/.test(s) ? 2 : clamp(+digits(s || '') || 1, 1, 3);
    return t.map(r => N >= 0 ? row({ q: r[Q], a: W.map(i => r[i]), c: +digits(r[N] || ''), d: lvl(r[D]) }) : row({ q: r[Q], a: [r[C], ...W.map(i => r[i])], c: 1, d: lvl(r[D]) })).filter(x => !blank(x));
  }
  async function readFile(f) {
    const b = await f.arrayBuffer(), u = new Uint8Array(b); if (u[0] === 0x50 && u[1] === 0x4b) return fromCells(await xlsx(b)); if (u[0] === 0xd0 && u[1] === 0xcf) throw Error('xls');
    let t; try { t = new TextDecoder('utf-8', { fatal: true }).decode(u); } catch (e) { t = new TextDecoder('windows-1256').decode(u); } if (u[0] === 0xff && u[1] === 0xfe) t = new TextDecoder('utf-16le').decode(u); if (t.trim()[0] === '[') return JSON.parse(t).map(row); return fromCells(cells(t));
  }
  const tsv = r => [['السؤال', 'الإجابة الصحيحة', 'إجابة خاطئة 1', 'إجابة خاطئة 2', 'إجابة خاطئة 3', 'الصعوبة'], ...r.map(x => [x.q, x.a[x.c - 1], ...x.a.filter((_, i) => i !== x.c - 1), x.d])].map(l => l.map(c => String(c).replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\n');
  return { get list() { return list; }, get rows() { return rows; }, set(r) { use(r.filter(x => !blank(x))); return save(); }, reset() { use(DEFAULT_QUESTIONS); save(); }, valid, blank, cells, fromCells, readFile, tsv, newRow: () => row(),
    /* ترتيب اللعب: السؤال الأول ثابت في أول جولة، والبقية عشوائية متدرجة الصعوبة، بلا تكرار حتى تنتهي المجموعة */
    order(first) { const sh = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; }; const rest = first ? list.slice(1) : list, o = [1, 2, 3].flatMap(d => sh(rest.filter(x => x.d === d))); return first ? [list[0], ...o] : o; } };
})();
