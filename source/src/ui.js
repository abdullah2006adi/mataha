/* ===== الواجهة: الشاشات والعدادات ومحرر الأسئلة ===== */
const UI = (() => {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); let cur = 'load', back = null, zt;
  const store = { get(k) { try { return localStorage.getItem('maze-' + k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem('maze-' + k, v); } catch (e) {} } };
  const show = id => { document.querySelectorAll('.screen').forEach(s => s.classList.toggle('open', s.id === 'sc-' + id)); cur = id; const f = id && $('#sc-' + id + ' [data-focus]'); if (f) setTimeout(() => f.focus({ preventScroll: true }), 60); };
  const U = {
    show, modal: () => !!cur, progress: p => { $('#bar i').style.width = Math.round(p * 100) + '%'; }, ready() { $('#load').classList.add('done'); setTimeout(() => $('#load').remove(), 700); },
    fatal(e) { console.error(e); const l = $('#fatal'); l.hidden = false; $('#fatal p').textContent = e.message || 'حدث خطأ غير متوقع.'; },
    hud(pop) { $('#v-coin').textContent = Game.coins; $('#v-heart').textContent = Game.lives; $('#v-check').textContent = Game.correct; $('#v-level').textContent = Game.level; if (pop) { const e = $('#h-' + pop); e.classList.remove('pop'); void e.offsetWidth; e.classList.add('pop'); } $('#h-heart').classList.toggle('low', Game.lives <= 3); },
    board(on, q, n, of) { const b = $('#board'); b.classList.toggle('on', !!on); b.classList.toggle('big', !!on); if (q) { $('#qtext').textContent = q.q; $('#qnum').textContent = `السؤال ${n} من ${of}`; this.fitBoard(); } },
    dock() { $('#board').classList.remove('big'); this.fitBoard(); },
    fitBoard() { const t = $('#qtext'), b = $('#board'); if (!t.textContent) return; const H = $('#stage').clientHeight, big = b.classList.contains('big'); let s = big ? H * .085 : clamp(H * .05, 15, 40); const set = v => { t.style.fontSize = (s = v) + 'px'; }; set(s); if (big) { while (t.scrollHeight > H * .36 && s > 11) set(s - 1); return; } const pad = H * .023, low = Math.max(11.5, H * .036); while (t.scrollHeight - pad > s * 2 && s > low) set(s - 1); while (t.scrollHeight - pad > s * 3.2 && s > 11) set(s - .5); },
    toast(m, kind, sub = '') { const e = $('#toast'); e.className = ''; void e.offsetWidth; $('#toast b').textContent = m; $('#toast span').textContent = sub; e.className = 'on ' + kind; },
    flash(c) { const e = $('#flash'); e.className = ''; void e.offsetWidth; e.className = c; }, wipe(on) { $('#wipe').classList.toggle('on', on); },
    end(win) { const bk = 'best-' + Game.diff, best = Math.max(+store.get(bk) || 0, Game.correct); store.set(bk, best); $('#end-title').textContent = win ? 'أكملت المتاهة!' : 'انتهت الفرص'; $('#sc-end').classList.toggle('win', win); $('#end-sub').textContent = win ? 'أجبت عن كل الأسئلة بنجاح.' : 'خطوة جيدة، والمحاولة القادمة أقوى.'; $('#end-stats').innerHTML = [['إجابات صحيحة', Game.correct + ' / ' + Game.order.length], ['محاولات خاطئة', Game.wrong], ['اصطدام بالوحوش', Game.hits], ['العملات', Game.coins], ['المستوى', DIFFICULTY[Game.diff].name], ['أفضل نتيجة', best]].map(([a, b]) => `<div><b>${b}</b><span>${a}</span></div>`).join(''); show('end'); },
    escape() { if (cur === 'help' || cur === 'bank') return U.goBack(); if (cur === 'pause') return Game.pause(false); if (!cur) Game.pause(true); },
    goBack() { if (cur === 'bank') keep(); show(back || 'start'); back = null; }, mute() { Sound.setMuted(!Sound.muted); store.set('muted', Sound.muted ? 1 : ''); sync(); }, zoom() { Game.zoom = (Game.zoom + 1) % 3; store.set('zoom', Game.zoom); clearTimeout(zt); const e = $('#hint'); e.textContent = ['كاميرا قريبة', 'كاميرا متوسطة', 'المتاهة كاملة'][Game.zoom]; e.classList.add('on'); zt = setTimeout(() => e.classList.remove('on'), 1100); }
  };
  function sync() { document.body.classList.toggle('muted', Sound.muted || Sound.volume === 0); document.querySelectorAll('.vol').forEach(v => { v.value = Math.round(Sound.volume * 100); v.style.setProperty('--p', v.value + '%'); }); document.querySelectorAll('.mutelabel').forEach(e => e.textContent = Sound.muted ? 'تشغيل الصوت' : 'كتم الصوت'); }
  const setDiff = d => { if (!DIFFICULTY[d]) d = 'medium'; Game.diff = d; store.set('diff', d); document.querySelectorAll('#levels button').forEach(b => { b.setAttribute('aria-pressed', b.dataset.d === d); }); };
  const acts = {
    diff: b => setDiff(b.dataset.d),
    start: () => Game.start(), again: () => Game.start(), resume: () => Game.pause(false), pause: () => Game.pause(!Game.paused), mute: () => U.mute(), zoom: () => U.zoom(), menu: () => { Sound.suspend(false); Game.menu(); },
    help: () => { back = cur; show('help'); }, back: () => U.goBack(), bank: () => { back = cur; openBank(); }, reload: () => location.reload(),
    full: async () => { try { const d = document; if (d.fullscreenElement || d.webkitFullscreenElement) await (d.exitFullscreen || d.webkitExitFullscreen).call(d); else { const e = d.documentElement; await (e.requestFullscreen || e.webkitRequestFullscreen).call(e); try { await screen.orientation.lock('landscape'); } catch (_) {} } } catch (e) { const h = $('#hint'); h.textContent = 'ملء الشاشة غير متاح هنا'; h.classList.add('on'); setTimeout(() => h.classList.remove('on'), 1500); } },
    'q-new': () => addRow(), 'q-del': b => { const i = +b.closest('.qr').dataset.i; gone = { i, x: bank[i] }; bank.splice(i, 1); if (!bank.length) bank.push(Bank.newRow()); drawBank(); keep(); msg('حُذف السؤال.'); $('#q-undo').hidden = false; },
    'q-undo': () => { if (!gone) return; bank.splice(gone.i, 0, gone.x); gone = null; drawBank(); keep(); },
    'q-reset': e => { if (!e.dataset.sure) { e.dataset.sure = 1; e.textContent = 'اضغط للتأكيد'; setTimeout(() => { delete e.dataset.sure; e.textContent = 'استعادة الأصل'; }, 2500); return; } Bank.reset(); bank = structuredClone(Bank.rows); drawBank(); keep(); },
    'q-paste': () => pasteBtn(), 'q-unpaste': () => openBox(false),
    'q-add': () => doImport(false), 'q-replace': () => doImport(true), 'q-cancel': () => { pend = null; $('#bank-ask').hidden = true; },
    'q-copy': async () => { try { await navigator.clipboard.writeText(Bank.tsv(bank.filter(x => !Bank.blank(x)))); msg('نُسخ الجدول. الصقه في إكسل لحفظه.'); } catch (e) { msg('تعذر النسخ في هذا المتصفح.', 1); } }
  };
  document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (!b) return; Sound.init(); Sound.click(); acts[b.dataset.act](b); if (!cur) b.blur(); });
  document.querySelectorAll('.vol').forEach(v => v.addEventListener('input', () => { Sound.init(); if (Sound.muted) Sound.setMuted(false); Sound.setVolume(v.value / 100); store.set('vol', v.value); sync(); }));
  /* ---------- محرر الأسئلة ---------- */
  let bank = [], gone = null, pend = null, kt; const msg = (t, bad) => { const m = $('#bank-msg'); m.textContent = t; m.className = bad ? 'bad' : ''; $('#q-undo').hidden = true; }, body = $('#qbody');
  const HEAD = ['السؤال', 'الإجابة الصحيحة', 'إجابة خاطئة 1', 'إجابة خاطئة 2', 'إجابة خاطئة 3'];
  const slot = (x, k) => k === 1 ? x.c - 1 : [0, 1, 2, 3].filter(i => i !== x.c - 1)[k - 2], getC = (x, k) => k ? x.a[slot(x, k)] : x.q, setC = (x, k, v) => { if (k) x.a[slot(x, k)] = v; else x.q = v; };
  function openBank() { bank = structuredClone(Bank.rows); gone = pend = null; $('#bank-ask').hidden = true; openBox(false); show('bank'); drawBank(); status(); body.parentNode.scrollTop = 0; }
  const rowHTML = (x, i) => `<div class="qr" data-i="${i}"><i>${i + 1}</i>${HEAD.map((h, k) => `<textarea rows="1" data-k="${k}" class="k${k}" aria-label="${h}، سطر ${i + 1}" placeholder="${h}">${esc(getC(x, k))}</textarea>`).join('')}<select aria-label="الصعوبة، سطر ${i + 1}">${['سهل', 'متوسط', 'صعب'].map((t, k) => `<option value="${k + 1}"${x.d === k + 1 ? ' selected' : ''}>${t}</option>`).join('')}</select><button type="button" class="del" data-act="q-del" aria-label="حذف السؤال ${i + 1}" title="حذف"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/></svg></button></div>`;
  function fit(list) { list.forEach(t => { t.style.height = 'auto'; }); const h = list.map(t => t.scrollHeight); list.forEach((t, i) => { t.style.height = h[i] + 4 + 'px'; }); }
  const mark = r => { const x = bank[+r.dataset.i], e = Bank.blank(x); r.querySelectorAll('textarea').forEach(t => t.classList.toggle('need', !e && !t.value.trim())); };
  function drawBank() { body.innerHTML = bank.map(rowHTML).join(''); body.querySelectorAll('.qr').forEach(mark); fit([...body.querySelectorAll('textarea')]); }
  function addRow() { bank.push(Bank.newRow()); body.insertAdjacentHTML('beforeend', rowHTML(bank.at(-1), bank.length - 1)); const r = body.lastElementChild; fit([...r.querySelectorAll('textarea')]); r.scrollIntoView({ block: 'nearest' }); r.querySelector('textarea').focus(); status(); }
  function status() { const n = bank.filter(x => !Bank.blank(x)).length, ok = bank.filter(Bank.valid).length; $('#bank-count').textContent = ok; msg(!ok ? 'أكمل سؤالًا واحدًا على الأقل، وحتى ذلك الحين تُستخدم الأسئلة الأصلية.' : n > ok ? `محفوظ تلقائيًا. أسطر ناقصة لن تظهر في اللعبة: ${n - ok}` : 'محفوظ تلقائيًا. تظهر التعديلات عند بدء لعبة جديدة.', n > ok || !ok); }
  function keep() { clearTimeout(kt); const ok = Bank.set(bank); Game.played = false; status(); if (!ok) msg('تعذر الحفظ في هذا المتصفح، وستبقى الأسئلة حتى إغلاق الصفحة.', 1); }
  body.addEventListener('input', e => { const r = e.target.closest('.qr'), x = bank[+r.dataset.i]; if (e.target.tagName === 'SELECT') x.d = +e.target.value; else { setC(x, +e.target.dataset.k, e.target.value.replace(/\s*\n\s*/g, ' ')); fit([e.target]); mark(r); } clearTimeout(kt); kt = setTimeout(keep, 350); });
  body.addEventListener('keydown', e => { if (e.key !== 'Enter' || e.target.tagName !== 'TEXTAREA') return; e.preventDefault(); const all = [...body.querySelectorAll('textarea')], n = all[all.indexOf(e.target) + 1]; if (n) n.focus(); else addRow(); }); // Enter ينتقل للخانة التالية
  /* اللصق من إكسل: من الزر، أو Ctrl+V في أي مكان من الشاشة، أو داخل خانة */
  const box = $('#paste-box'), openBox = on => { box.hidden = !on; if (on) { $('#paste-in').value = ''; $('#paste-in').focus(); } };
  function clip(dt) { const h = dt.getData('text/html'); if (/<t[dh][\s>]/i.test(h)) { const t = [...new DOMParser().parseFromString(h, 'text/html').querySelectorAll('tr')].map(r => [...r.cells].map(c => c.textContent.replace(/\s+/g, ' ').trim())); if (t.length) return t; } const t = dt.getData('text/plain') || ''; return t ? Bank.cells(t) : []; }
  function offer(g) { const n = g.some(r => r.length > 1) ? Bank.fromCells(g) : []; if (!n.length) return false; openBox(false); pend = n; $('#ask-n').textContent = `عدد الأسئلة الملصقة: ${n.length}`; if (bank.every(Bank.blank)) doImport(true); else $('#bank-ask').hidden = false; return true; }
  const noTable = () => msg('لم أجد جدولًا. حدد الأعمدة الخمسة في إكسل وانسخها، ثم الصقها هنا.', 1);
  async function pasteBtn() { let t = ''; try { t = await navigator.clipboard.readText(); } catch (e) {} if (!t.includes('\t') || !offer(Bank.cells(t))) openBox(true); }
  document.addEventListener('paste', e => {
    if (cur !== 'bank' || !e.clipboardData) return; const g = clip(e.clipboardData), cell = e.target.closest?.('#qbody textarea'), wide = Math.max(0, ...g.map(r => r.length));
    if (cell && g.length < 2 && wide < 2) return; e.preventDefault(); // نص عادي داخل خانة: لصق عادي
    if (!cell || (cell.dataset.k === '0' && wide > 4)) { if (!offer(g)) noTable(); return; }
    const i0 = +cell.closest('.qr').dataset.i, k0 = +cell.dataset.k; g.forEach((r, a) => { const x = bank[i0 + a] ||= Bank.newRow(); r.forEach((v, b) => { if (k0 + b < 5) setC(x, k0 + b, v.trim()); }); }); drawBank(); keep(); // جزء من جدول: يملأ الخانات من مكان المؤشر
  });
  $('#paste-in').addEventListener('input', e => { const t = e.target.value; if (t.includes('\t') && !offer(Bank.cells(t))) noTable(); });
  $('#io-file').addEventListener('change', async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { pend = await Bank.readFile(f); } catch (er) { pend = null; return msg(er.message === 'xls' ? 'هذا ملف إكسل بالصيغة القديمة xls. احفظه بصيغة xlsx ثم أدرجه.' : 'تعذرت قراءة الملف. استخدم ملف إكسل xlsx أو CSV.', 1); } if (!pend.length) { pend = null; return msg('لم أجد أسئلة في الورقة الأولى من الملف.', 1); } $('#ask-n').textContent = `عدد الأسئلة في الملف: ${pend.length}`; $('#bank-ask').hidden = false; });
  function doImport(replace) { if (!pend) return; const old = bank.filter(x => !Bank.blank(x)), at = replace ? 0 : old.length; bank = replace ? pend : old.concat(pend); pend = gone = null; $('#bank-ask').hidden = true; drawBank(); keep(); body.children[at]?.scrollIntoView({ block: 'start' }); }
  U.init = () => { Sound.setVolume((store.get('vol') ?? 80) / 100); setDiff(store.get('diff')); if (store.get('muted')) Sound.setMuted(true); sync(); };
  return U;
})();
$('#board').addEventListener('transitionend', e => { if (e.propertyName === 'width') UI.fitBoard(); });
UI.init(); Game.boot();
