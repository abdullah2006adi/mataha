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
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (Array.isArray(s)) { const v = s.filter(valid).map(clean); if (v.length) list = v; } } catch (e) {}
  list ||= DEFAULT_QUESTIONS.map(clean);
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(list)); return true; } catch (e) { return false; } };
  const digits = s => String(s).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
  /* الاستيراد: JSON أو جدول منسوخ من Excel أو نص بسيط */
  function parse(txt) {
    txt = txt.trim(); const ok = [], bad = []; if (!txt) return { ok, bad };
    if (txt[0] === '[') { try { JSON.parse(txt).forEach((x, i) => valid(x) ? ok.push(clean(x)) : bad.push(i + 1)); } catch (e) { bad.push('الملف غير مكتمل'); } return { ok, bad }; }
    if (txt.includes('\t')) { txt.split(/\r?\n/).filter(l => l.trim()).forEach((l, i) => { const p = l.split('\t').map(s => s.trim()), x = { q: p[0], a: p.slice(1, 5), c: +digits(p[5] || ''), d: +digits(p[6] || '') || 1 }; if (valid(x)) ok.push(clean(x)); else if (i || /\d|[٠-٩]/.test(p[5] || '')) bad.push(i + 1); }); return { ok, bad }; }
    txt.split(/\r?\n\s*\r?\n/).forEach((b, i) => { const L = b.split(/\r?\n/).map(s => s.trim()).filter(Boolean), x = { q: L[0], a: [], c: 0, d: 1 }; for (const l of L.slice(1)) { const m = digits(l).match(/^(?:الصعوبة|مستوى)\s*[:：]\s*(\d)/); if (m) { x.d = +m[1]; continue; } if (/^[*✓✔]/.test(l)) x.c = x.a.length + 1; x.a.push(l.replace(/^[*✓✔\-–•]\s*/, '').replace(/^[\d٠-٩]+\s*[.)\-]\s+/, '')); } valid(x) ? ok.push(clean(x)) : bad.push(i + 1); });
    return { ok, bad };
  }
  return { get list() { return list; }, set(l) { list = l.filter(valid).map(clean); return save(); }, reset() { list = DEFAULT_QUESTIONS.map(clean); save(); }, parse, valid, json: () => JSON.stringify(list, null, 1),
    /* ترتيب اللعب: السؤال الأول ثابت في أول جولة، والبقية عشوائية متدرجة الصعوبة، بلا تكرار حتى تنتهي المجموعة */
    order(first) { const sh = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; }; const rest = first ? list.slice(1) : list, o = [1, 2, 3].flatMap(d => sh(rest.filter(x => x.d === d))); return first ? [list[0], ...o] : o; } };
})();
