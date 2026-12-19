// Calendario impegni: sito indipendente.
// Con config.js vuoto usa il browser (localStorage); con Firebase configurato
// salva online, chiede l'accesso con Google e mostra il calendario solo agli invitati.
import { firebaseConfig } from './config.js';

const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const key = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const parse = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const weekStart = d => addDays(d, -((d.getDay() + 6) % 7));
const isKey = k => typeof k === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(k);
const isTime = t => typeof t === 'string' && /^\d{2}:\d{2}$/.test(t);
const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const GIORNI = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
const G3 = ['Dom', 'Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab'];
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const COLORS = [['Blu', '#2f6fdf'], ['Arancio', '#e07a1f'], ['Verde', '#22936a'], ['Magenta', '#c03a95'], ['Viola', '#6f52e0'], ['Senape', '#b38a00'], ['Ciano', '#0f8fa8'], ['Grigio', '#6b6b6b']];
const okColor = c => COLORS.some(x => x[1] === c) ? c : '#6b6b6b';
const NOCOL = '#8a837a';
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 10)).replace(/-/g, '').slice(0, 20);
const todayK = () => key(new Date());
const isEmail = s => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

/* ---------- festività ---------- */
function easter(y) { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1; return new Date(y, mo - 1, da); }
const FIXED = [['01-01', 'Capodanno'], ['01-06', 'Epifania'], ['04-25', 'Festa della Liberazione'], ['05-01', 'Festa del Lavoro'], ['06-02', 'Festa della Repubblica'], ['08-15', 'Ferragosto'], ['11-01', 'Ognissanti'], ['12-08', 'Immacolata Concezione'], ['12-25', 'Natale'], ['12-26', 'Santo Stefano']];
let holCache = {};
function hols(y) {
  if (holCache[y]) return holCache[y];
  const m = {};
  if (S.settings.showHol !== false) {
    FIXED.forEach(([md, n]) => m[y + '-' + md] = n);
    if (y >= 2026) m[y + '-10-04'] = 'San Francesco d\'Assisi';
    const e = easter(y); m[key(e)] = 'Pasqua'; m[key(addDays(e, 1))] = 'Lunedì dell\'Angelo';
  }
  (S.settings.custom || []).forEach(h => { if (h && /^\d{2}-\d{2}$/.test(h.md)) { const k = y + '-' + h.md; m[k] = m[k] ? m[k] + ' · ' + h.name : h.name; } });
  return holCache[y] = m;
}
const holOn = k => hols(+k.slice(0, 4))[k] || '';
const isRed = (k, d) => d.getDay() === 0 || !!holOn(k);

/* ---------- stato ---------- */
// mode: wait | auth (serve accesso) | denied (non invitato) | db (online) | local | err
const S = { tasks: {}, people: {}, settings: { showHol: true, custom: [] }, access: null, mode: 'wait', setFresh: false, me: '', pending: { tasks: 0, people: 0, settings: 0 } };
const V = { view: 'mese', cur: todayK(), sel: todayK(), filter: [], q: '' };
let fb = null;          // { db, auth, f: funzioni Firebase }
let unsubs = [];

/* ---------- salvataggio ---------- */
const LSK = 'calendario-impegni-v1';
function lsSave() { try { localStorage.setItem(LSK, JSON.stringify({ tasks: S.tasks, people: S.people, settings: S.settings })); } catch (e) { toast('Impossibile salvare in questo browser'); } }
function lsLoad() { try { const d = JSON.parse(localStorage.getItem(LSK) || '{}'); S.tasks = d.tasks || {}; S.people = d.people || {}; if (d.settings) S.settings = { ...S.settings, ...d.settings }; } catch (e) { } }
const ready = () => S.mode === 'db' || S.mode === 'local';
const failMsg = e => toast(e?.code === 'permission-denied' ? 'Non hai il permesso di modificare questo calendario' : 'Salvataggio non riuscito: controlla la connessione');
function save(col, id, obj) {
  if (!ready()) { toast('Attendi il caricamento del calendario'); return false; }
  S[col][id] = obj; holCache = {}; render();
  if (S.mode === 'db') fb.f.setDoc(fb.f.doc(fb.db, col, id), obj).catch(failMsg);
  else lsSave();
  return true;
}
function del(col, id) {
  if (!ready()) return;
  delete S[col][id]; render();
  if (S.mode === 'db') fb.f.deleteDoc(fb.f.doc(fb.db, col, id)).catch(failMsg);
  else lsSave();
}
function saveSettings() {
  if (!ready()) return;
  if (S.mode === 'db' && !S.setFresh) { toast('Impostazioni non ancora caricate, riprova tra poco'); return; }
  holCache = {}; render(); renderSet();
  if (S.mode === 'db') fb.f.setDoc(fb.f.doc(fb.db, 'settings', 'main'), S.settings).catch(failMsg);
  else lsSave();
}
function setStatus() {
  const el = $('status');
  const off = !navigator.onLine;
  const n = S.pending.tasks + S.pending.people + S.pending.settings;
  let t = { wait: 'Caricamento…', auth: '', denied: '', local: 'Salvato solo in questo browser', err: 'Impossibile caricare i dati' }[S.mode] || '';
  let cls = '';
  if (S.mode === 'slow') t = off ? 'Offline · apri il calendario una volta con la connessione' : 'Connessione lenta…';
  if (S.mode === 'db') {
    if (off) { t = n ? `Offline · ${n} ${n === 1 ? 'modifica' : 'modifiche'} in attesa` : 'Offline · ultima copia salvata'; cls = ' wait'; }
    else if (n) { t = 'Invio modifiche…'; cls = ' wait'; }
    else { t = 'Condiviso · salvato online'; cls = ' on'; }
  }
  el.className = 'status' + cls;
  el.title = S.mode === 'db' && (off || n) ? 'Le modifiche sono salvate in questo dispositivo e partono da sole quando torna la connessione.' : '';
  el.innerHTML = t ? '<b></b>' + esc(t) : '';
  const locked = !ready();
  document.body.classList.toggle('locked', locked);
  $('who').hidden = !S.me;
  $('whoMail').textContent = S.me;
  $('localNote').hidden = S.mode !== 'local';
}
function gate(kind) {
  const g = $('gate');
  if (!kind) { g.hidden = true; return; }
  g.hidden = false;
  if (kind === 'signin') {
    $('gTitle').textContent = 'Accedi al calendario';
    $('gText').textContent = 'Usa il tuo account Google. Vedrai il calendario solo se il proprietario ti ha invitato.';
    $('gIn').hidden = false; $('gOut').hidden = true;
  } else if (kind === 'denied') {
    $('gTitle').textContent = 'Non sei ancora stato invitato';
    $('gText').textContent = 'Sei entrato come ' + S.me + '. Chiedi a chi gestisce il calendario di aggiungere questo indirizzo in “Chi può aprire il calendario”, poi ricarica la pagina.';
    $('gIn').hidden = true; $('gOut').hidden = false;
  } else {
    $('gTitle').textContent = 'Qualcosa non ha funzionato';
    $('gText').textContent = kind;
    $('gIn').hidden = false; $('gOut').hidden = true;
  }
}

/* ---------- connessione ---------- */
function startLocal() { S.mode = 'local'; lsLoad(); holCache = {}; gate(null); setStatus(); render(); }

async function startFirebase() {
  try {
    const [app, auth, fs] = await Promise.all([import(FB + 'firebase-app.js'), import(FB + 'firebase-auth.js'), import(FB + 'firebase-firestore.js')]);
    const a = app.initializeApp(firebaseConfig);
    // Copia dei dati e coda delle modifiche salvate nel dispositivo (IndexedDB):
    // il calendario si legge e si modifica anche offline, e le modifiche
    // partono da sole quando torna la connessione, anche dopo aver chiuso la pagina.
    let db;
    try { db = fs.initializeFirestore(a, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) }); }
    catch (e) { db = fs.getFirestore(a); }
    fb = { auth: auth.getAuth(a), db, f: { ...auth, ...fs } };
  } catch (e) {
    S.mode = 'err'; setStatus(); gate('Non riesco a collegarmi a Firebase. Controlla la connessione e il contenuto di config.js.');
    return;
  }
  fb.auth.languageCode = 'it';
  fb.f.getRedirectResult(fb.auth).catch(e => {
    if (fb.auth.currentUser || e?.code === 'auth/network-request-failed') return;
    const m = authErr(e); gate(m === 'signin' ? 'signin' : m);
  });
  fb.f.onAuthStateChanged(fb.auth, u => {
    stopSubs();
    S.tasks = {}; S.people = {}; S.access = null; S.setFresh = false; S.pending = { tasks: 0, people: 0, settings: 0 };
    if (!u) { S.me = ''; S.mode = 'auth'; setStatus(); gate('signin'); return; }
    S.me = (u.email || '').toLowerCase();
    S.mode = 'wait'; setStatus(); gate(null);
    subscribe();
  });
}
function authErr(e) {
  const c = e?.code || '';
  if (c === 'auth/unauthorized-domain') return 'Questo indirizzo non è autorizzato in Firebase. Aggiungilo in Authentication › Settings › Authorized domains (vedi LEGGIMI.md).';
  if (c === 'auth/operation-not-allowed') return 'L\'accesso con Google non è attivo nel progetto Firebase (Authentication › Sign-in method).';
  if (c === 'auth/popup-closed-by-user' || c === 'auth/cancelled-popup-request') return 'signin';
  if (c === 'auth/network-request-failed') return 'Sei offline: per accedere la prima volta serve la connessione. Dopo il primo accesso il calendario funziona anche offline.';
  return 'Accesso non riuscito (' + c + ').';
}
async function signIn() {
  const p = new fb.f.GoogleAuthProvider();
  p.setCustomParameters({ prompt: 'select_account' });
  try { await fb.f.signInWithPopup(fb.auth, p); }
  catch (e) {
    if (e?.code === 'auth/popup-blocked') { fb.f.signInWithRedirect(fb.auth, p); return; }
    const m = authErr(e); gate(m === 'signin' ? 'signin' : m);
  }
}
function stopSubs() { unsubs.forEach(u => { try { u(); } catch (e) { } }); unsubs = []; }
function subscribe() {
  const { f, db } = fb;
  const timer = setTimeout(() => { if (S.mode === 'wait') { S.mode = 'slow'; setStatus(); } }, 10000);
  let pending = 3;
  const got = () => { if (--pending === 0) { clearTimeout(timer); S.mode = 'db'; setStatus(); render(); } };
  const fail = e => {
    clearTimeout(timer); stopSubs();
    if (e?.code === 'permission-denied') { S.mode = 'denied'; setStatus(); gate('denied'); }
    else { S.mode = 'err'; setStatus(); gate('Impossibile caricare i dati (' + (e?.code || 'errore') + '). Ricarica la pagina.'); }
  };
  const meta = { includeMetadataChanges: true };
  ['tasks', 'people'].forEach(c => {
    let first = true;
    unsubs.push(f.onSnapshot(f.collection(db, c), meta, s => {
      // Modifiche fatte qui e non ancora confermate dal server.
      const n = s.docs.filter(d => d.metadata.hasPendingWrites).length;
      S.pending[c] = s.metadata.hasPendingWrites ? Math.max(1, n) : 0;
      const changed = first || s.docChanges().length > 0;
      if (changed) { const m = {}; s.docs.forEach(d => { m[d.id] = d.data(); }); S[c] = m; }
      if (first) { first = false; got(); } else if (changed) render();
      setStatus();
    }, fail));
  });
  let firstSet = true;
  unsubs.push(f.onSnapshot(f.doc(db, 'settings', 'main'), meta, s => {
    S.pending.settings = s.metadata.hasPendingWrites ? 1 : 0;
    if (s.exists()) S.settings = { showHol: true, custom: [], ...s.data() };
    if (s.exists() || !s.metadata.fromCache) S.setFresh = true;
    holCache = {};
    if (firstSet) { firstSet = false; got(); } else { render(); renderSet(); }
    setStatus();
  }, fail));
  let tried = false;
  unsubs.push(f.onSnapshot(f.doc(db, 'meta', 'access'), s => {
    if (s.exists()) S.access = s.data();
    else if (!s.metadata.fromCache && !tried) {
      // Il primo accesso del proprietario crea l'elenco degli invitati.
      // Le regole lo permettono solo all'email scritta in firestore.rules.
      tried = true;
      f.setDoc(f.doc(db, 'meta', 'access'), { owner: S.me, members: [] }).catch(() => { });
    }
    renderSet();
  }, () => { }));
}
const isOwner = () => S.mode === 'db' && S.access?.owner === S.me;

/* ---------- impegni ---------- */
const isRep = t => t.repeat && t.repeat !== 'none';
function occurs(t, k, d) {
  if (!isKey(t.date) || k < t.date) return false;
  if (t.until && isKey(t.until) && k > t.until) return false;
  if (t.skip && t.skip.includes(k)) return false;
  const s = parse(t.date);
  switch (t.repeat || 'none') {
    case 'none': return k === t.date;
    case 'daily': return true;
    case 'weekdays': { const w = d.getDay(); return w > 0 && w < 6; }
    case 'weekly': return d.getDay() === s.getDay();
    case 'biweekly': return Math.round((d - s) / 864e5) % 14 === 0;
    case 'monthly': return d.getDate() === s.getDate();
    case 'yearly': return d.getDate() === s.getDate() && d.getMonth() === s.getMonth();
  }
  return false;
}
const isDone = (t, k) => isRep(t) ? (t.doneDates || []).includes(k) : !!t.done;
const tPeople = t => (Array.isArray(t.people) ? t.people : []).filter(id => S.people[id]);
function pass(t) {
  if (!V.filter.length) return true;
  const p = tPeople(t);
  return V.filter.some(f => f === '_none' ? p.length === 0 : p.includes(f));
}
let memo = {};
function on(k, all) {
  const mk = k + (all ? '*' : '');
  if (memo[mk]) return memo[mk];
  const d = parse(k);
  const r = Object.entries(S.tasks).filter(([, t]) => t && (all || pass(t)) && occurs(t, k, d)).map(([id, t]) => ({ id, t, k }));
  r.sort((a, b) => (a.t.start || '').localeCompare(b.t.start || '') || String(a.t.title).localeCompare(String(b.t.title)));
  return memo[mk] = r;
}
const colorOf = t => { const p = tPeople(t)[0]; return p ? okColor(S.people[p].color) : NOCOL; };
const timeTxt = t => isTime(t.start) ? (t.start + (isTime(t.end) ? '–' + t.end : '')) : '';
const peopleSorted = () => Object.entries(S.people).sort((a, b) => (a[1].order || 0) - (b[1].order || 0) || String(a[1].name).localeCompare(String(b[1].name)));

function item(o, opts = {}) {
  const { id, t, k } = o, done = isDone(t, k), c = colorOf(t);
  const ps = tPeople(t).map(p => `<span class="p"><i class="dot" style="--c:${okColor(S.people[p].color)}"></i>${esc(S.people[p].name)}</span>`).join('');
  const tm = timeTxt(t);
  const dd = parse(k);
  const dateTxt = opts.date ? G3[dd.getDay()] + ' ' + dd.getDate() + ' ' + MESI[dd.getMonth()].slice(0, 3) : '';
  return `<div class="it${done ? ' done' : ''}" data-id="${esc(id)}" data-k="${k}" style="--c:${c}">
  <button type="button" class="ck" data-act="toggle" aria-label="${done ? 'Segna da fare' : 'Segna come fatto'}: ${esc(t.title)}" aria-pressed="${done}"></button>
  <div class="itb"><span class="ti">${t.prio ? '<span class="flag" title="Importante">! </span>' : ''}${esc(t.title)}</span>
  ${(tm || ps || dateTxt || isRep(t)) ? `<span class="meta">${dateTxt ? `<span>${dateTxt}</span>` : ''}${tm ? `<span>${tm}</span>` : ''}${opts.noPeople ? '' : ps}${isRep(t) ? '<span title="Si ripete">↻</span>' : ''}</span>` : ''}</div>
 </div>`;
}
function toggle(id, k) {
  const t = S.tasks[id]; if (!t) return;
  const n = { ...t };
  if (isRep(t)) { const s = new Set(t.doneDates || []); s.has(k) ? s.delete(k) : s.add(k); n.doneDates = [...s].filter(x => x >= key(addDays(new Date(), -400))); }
  else n.done = !t.done;
  n.updated = Date.now();
  save('tasks', id, n);
}

/* ---------- render ---------- */
function render() {
  memo = {};
  renderTop();
  if (!ready()) return;
  renderChips();
  const v = V.view;
  if (v === 'mese') renderMonth(); else if (v === 'settimana') renderWeek(); else if (v === 'persone') renderPeople(); else renderAgenda();
  renderSide();
}
function renderTop() {
  const c = parse(V.cur);
  let t;
  if (V.view === 'mese') t = `${cap(MESI[c.getMonth()])} <span>${c.getFullYear()}</span>`;
  else if (V.view === 'agenda') t = 'Prossimi impegni';
  else { const a = weekStart(c), b = addDays(a, 6); t = a.getMonth() === b.getMonth() ? `${a.getDate()}–${b.getDate()} ${MESI[b.getMonth()]} <span>${b.getFullYear()}</span>` : `${a.getDate()} ${MESI[a.getMonth()].slice(0, 3)} – ${b.getDate()} ${MESI[b.getMonth()].slice(0, 3)} <span>${b.getFullYear()}</span>`; }
  $('ttl').innerHTML = t;
  document.querySelectorAll('#tabs a').forEach(a => { if (a.dataset.v === V.view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  const nav = V.view !== 'agenda'; $('prev').hidden = !nav; $('next').hidden = !nav;
}
function renderChips() {
  const ps = peopleSorted();
  V.filter = V.filter.filter(f => f === '_none' || S.people[f]);
  let h = `<button type="button" class="chip" data-f="" aria-pressed="${!V.filter.length}">Tutti</button>`;
  h += ps.map(([id, p]) => `<button type="button" class="chip" data-f="${esc(id)}" aria-pressed="${V.filter.includes(id)}"><i class="dot" style="--c:${okColor(p.color)}"></i>${esc(p.name)}</button>`).join('');
  if (ps.length) h += `<button type="button" class="chip" data-f="_none" aria-pressed="${V.filter.includes('_none')}"><i class="dot" style="--c:${NOCOL}"></i>Senza persona</button>`;
  h += `<button type="button" class="chip add" id="chipAdd">+ ${ps.length ? 'Gestisci persone' : 'Aggiungi persone per dividere gli impegni'}</button>`;
  $('chips').innerHTML = h;
}
function renderMonth() {
  const c = parse(V.cur), first = new Date(c.getFullYear(), c.getMonth(), 1), start = weekStart(first), tk = todayK();
  let cells = '';
  for (let i = 0; i < 42; i++) {
    const d = addDays(start, i), k = key(d), hol = holOn(k), list = on(k), red = isRed(k, d);
    const cls = ['cell', d.getMonth() !== c.getMonth() ? 'out' : '', red ? 'red' : '', hol ? 'redd' : '', k === tk ? 'today' : '', k === V.sel ? 'sel' : ''].join(' ');
    const evs = list.slice(0, 3).map(o => `<div class="ev${isDone(o.t, k) ? ' done' : ''}" style="--c:${colorOf(o.t)}" data-id="${esc(o.id)}" data-k="${k}"><i class="dot"></i>${isTime(o.t.start) ? `<b>${o.t.start}</b>` : ''}<span>${esc(o.t.title)}</span></div>`).join('');
    const more = list.length > 3 ? `<div class="more">+${list.length - 3} altri</div>` : '';
    const dots = list.slice(0, 5).map(o => `<i class="dot" style="--c:${colorOf(o.t)}"></i>`).join('');
    cells += `<div class="${cls}" data-day="${k}" tabindex="0" role="button" aria-label="${GIORNI[d.getDay()]} ${d.getDate()} ${MESI[d.getMonth()]}${hol ? ', ' + esc(hol) : ''}${list.length ? ', ' + list.length + ' impegni' : ''}">
   <div class="dn"><span>${d.getDate()}</span>${hol ? `<em>${esc(hol)}</em>` : ''}</div>
   <div class="evs">${evs}${more}</div><div class="mdots">${dots}</div></div>`;
    if (i === 34 && addDays(start, 35).getMonth() !== c.getMonth()) break;
  }
  $('view').innerHTML = `<div class="mhead">${['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'].map(x => `<div>${x}</div>`).join('')}</div><div class="mgrid">${cells}</div>`;
}
function renderWeek() {
  const a = weekStart(parse(V.cur)), tk = todayK();
  let n = 0;
  const cols = [...Array(7)].map((_, i) => {
    const d = addDays(a, i), k = key(d), hol = holOn(k), list = on(k); n += list.length;
    return `<div class="wd${isRed(k, d) ? ' red' : ''}${k === tk ? ' today' : ''}">
   <div class="wh" data-day="${k}" role="button" tabindex="0"><small>${cap(GIORNI[d.getDay()])}</small><strong>${d.getDate()}</strong></div>
   ${hol ? `<div class="hl">${esc(hol)}</div>` : ''}
   <div class="wb">${list.map(o => item(o)).join('')}<button type="button" class="wadd" data-add="${k}">+ Aggiungi</button></div></div>`;
  }).join('');
  $('view').innerHTML = `<div class="tool"><span class="sp">${n ? n + (n === 1 ? ' impegno' : ' impegni') + ' questa settimana' : 'Nessun impegno questa settimana'}</span><button type="button" class="sbtn" id="copyTxt">Copia come testo</button></div><div class="week">${cols}</div>`;
}
function renderPeople() {
  const a = weekStart(parse(V.cur)), tk = todayK(), days = [...Array(7)].map((_, i) => addDays(a, i));
  const rows = [...peopleSorted().map(([id, p]) => ({ id, name: p.name, c: okColor(p.color) })), { id: '_none', name: 'Senza persona', c: NOCOL }];
  const vis = V.filter.length ? rows.filter(r => V.filter.includes(r.id)) : rows;
  const head = `<tr><th></th>${days.map(d => { const k = key(d); return `<th class="${isRed(k, d) ? 'red' : ''}${k === tk ? ' today' : ''}">${G3[d.getDay()]}<strong>${d.getDate()}</strong></th>`; }).join('')}</tr>`;
  const body = vis.map(r => {
    let tot = 0;
    const tds = days.map(d => { const k = key(d); const l = on(k, true).filter(o => r.id === '_none' ? tPeople(o.t).length === 0 : tPeople(o.t).includes(r.id)); tot += l.length; return `<td class="${holOn(k) ? 'hd' : ''}">${l.map(o => item(o, { noPeople: true })).join('')}</td>`; }).join('');
    return `<tr><th><span class="p"><i class="dot" style="--c:${r.c}"></i>${esc(r.name)}</span><small>${tot} ${tot === 1 ? 'impegno' : 'impegni'}</small></th>${tds}</tr>`;
  }).join('');
  const hint = peopleSorted().length ? '' : `<div class="tool"><span class="sp">Aggiungi le persone per vedere gli impegni divisi per ognuna.</span><button type="button" class="sbtn" data-open="set">Aggiungi persone</button></div>`;
  $('view').innerHTML = hint + `<div class="scroll"><table><thead>${head}</thead><tbody>${body}</tbody></table></div>`;
}
function agendaData() {
  const tk = todayK(), q = V.q.trim().toLowerCase(), out = [];
  const match = t => !q || String(t.title).toLowerCase().includes(q) || String(t.notes || '').toLowerCase().includes(q) || tPeople(t).some(p => String(S.people[p].name).toLowerCase().includes(q));
  const late = Object.entries(S.tasks).filter(([, t]) => t && !isRep(t) && !t.done && isKey(t.date) && t.date < tk && pass(t) && match(t)).map(([id, t]) => ({ id, t, k: t.date })).sort((a, b) => a.k.localeCompare(b.k));
  let d = new Date();
  for (let i = 0; i < 120; i++, d = addDays(d, 1)) { const k = key(d), l = on(k).filter(o => match(o.t)), h = holOn(k); if (l.length || (h && !q)) out.push({ k, d, l, h }); }
  return { late, out };
}
function renderAgenda() {
  const { late, out } = agendaData();
  const lateH = late.length ? `<div class="agd late"><div class="dl"><strong>${late.length}</strong><small>in ritardo</small></div><div>${late.map(o => item(o, { date: true })).join('')}</div></div>` : '';
  const body = out.map(({ k, d, l, h }) => `<div class="agd${isRed(k, d) ? ' red' : ''}"><div class="dl"><strong>${d.getDate()}</strong><small>${k === todayK() ? 'Oggi' : cap(GIORNI[d.getDay()])} · ${MESI[d.getMonth()].slice(0, 3)}</small></div><div>${h ? `<div class="hl">${esc(h)}</div>` : ''}${l.map(o => item(o)).join('')}</div></div>`).join('');
  const prev = document.activeElement && document.activeElement.id === 'q';
  const sel = prev ? [$('q').selectionStart, $('q').selectionEnd] : null;
  $('view').innerHTML = `<div class="tool"><input type="search" class="search" id="q" placeholder="Cerca per titolo, nota o persona" value="${esc(V.q)}" aria-label="Cerca"><button type="button" class="sbtn" id="copyTxt">Copia come testo</button></div><div class="ag">${lateH}${body || '<p class="empty">Nessun impegno nei prossimi 4 mesi.</p>'}</div>`;
  if (prev) { const q = $('q'); q.focus(); try { q.setSelectionRange(sel[0], sel[1]); } catch (e) { } }
}
function renderSide() {
  const k = V.sel, d = parse(k), hol = holOn(k), list = on(k);
  const label = (k === todayK() ? 'Oggi, ' : '') + GIORNI[d.getDay()] + ' ' + d.getDate() + ' ' + MESI[d.getMonth()];
  let h = `<div class="card"><h2>${cap(label)}</h2>${hol ? `<p class="hol">${esc(hol)}</p>` : ''}
  <div>${list.length ? list.map(o => item(o)).join('') : '<p class="empty">Niente in programma.</p>'}</div>
  <button type="button" class="addday" data-add="${k}">+ Aggiungi impegno</button></div>`;
  const ps = peopleSorted();
  const a = weekStart(parse(V.view === 'mese' ? V.sel : V.cur));
  if (ps.length) {
    const st = ps.map(([id, p]) => { let tot = 0, dn = 0; for (let i = 0; i < 7; i++) { const kk = key(addDays(a, i)); on(kk, true).forEach(o => { if (tPeople(o.t).includes(id)) { tot++; if (isDone(o.t, kk)) dn++; } }); } return { p, tot, dn }; });
    const mx = Math.max(1, ...st.map(s => s.tot));
    h += `<div class="card"><h2>Settimana del ${a.getDate()} ${MESI[a.getMonth()].slice(0, 3)}</h2><p class="sub">Impegni per persona, la parte piena è già fatta</p><div class="bars">${st.map(s => `<div class="br" style="--c:${okColor(s.p.color)}"><span class="n"><i class="dot"></i>${esc(s.p.name)}</span><span class="tr"><i style="width:${s.tot / mx * 100}%"></i><u style="width:${s.dn / mx * 100}%"></u></span><span class="v">${s.dn}/${s.tot}</span></div>`).join('')}</div></div>`;
  }
  if (!ps.length || !Object.keys(S.tasks).length) {
    const share = S.mode === 'db' ? (isOwner() ? '<a href="#" data-open="set">Invita</a> chi deve vedere il calendario (serve un account Google)' : 'Il calendario è condiviso con chi è stato invitato') : 'Per condividerlo, configura Firebase come spiegato in LEGGIMI.md';
    h += `<div class="card"><h2>Per iniziare</h2><ol class="steps">
   <li>${ps.length ? 'Persone aggiunte ✓' : '<a href="#" data-open="set">Aggiungi le persone</a> (te, famiglia, colleghi)'}</li>
   <li>${Object.keys(S.tasks).length ? 'Primo impegno creato ✓' : '<a href="#" data-add="' + k + '">Crea il primo impegno</a> con data e orario'}</li>
   <li>${share}</li></ol>
   <p class="sub" style="margin-top:10px">Le festività italiane sono già segnate in rosso.</p></div>`;
  }
  const tk = todayK();
  const nextHol = (() => { let dd = new Date(); for (let i = 0; i < 370; i++, dd = addDays(dd, 1)) { const kk = key(dd), hh = holOn(kk); if (hh && kk >= tk) return { hh, dd, i }; } })();
  if (nextHol) h += `<div class="card"><p class="sub" style="margin:0">Prossima festa</p><h2 style="color:var(--red)">${esc(nextHol.hh)}</h2><p class="sub" style="margin:0">${cap(GIORNI[nextHol.dd.getDay()])} ${nextHol.dd.getDate()} ${MESI[nextHol.dd.getMonth()]}${nextHol.i === 0 ? ' · oggi' : nextHol.i === 1 ? ' · domani' : ' · tra ' + nextHol.i + ' giorni'}</p></div>`;
  $('side').innerHTML = h;
}

/* ---------- impostazioni ---------- */
function renderSet() {
  if (!$('dset').open) return;
  const ps = peopleSorted();
  $('sPeople').innerHTML = ps.length ? ps.map(([id, p]) => `<div class="prow" data-pid="${esc(id)}"><i class="dot" style="--c:${okColor(p.color)}"></i>
  <input type="text" value="${esc(p.name)}" data-pf="name" aria-label="Nome">
  <select data-pf="color" aria-label="Colore">${COLORS.map(([n, c]) => `<option value="${c}"${okColor(p.color) === c ? ' selected' : ''}>${n}</option>`).join('')}</select>
  <button type="button" class="x" data-pdel="${esc(id)}" aria-label="Rimuovi ${esc(p.name)}">×</button></div>`).join('') : '<p class="note">Ancora nessuna persona.</p>';
  $('showHol').checked = S.settings.showHol !== false;
  const cu = S.settings.custom || [];
  $('sHol').innerHTML = cu.map((h, i) => { const [m, d] = h.md.split('-').map(Number); return `<div class="hrow"><span style="color:var(--red);font-weight:600">${d} ${MESI[m - 1]?.slice(0, 3) || ''}</span><span>${esc(h.name)}</span><button type="button" class="x" data-hdel="${i}" aria-label="Rimuovi ${esc(h.name)}">×</button></div>`; }).join('');
  renderMembers();
}
function renderMembers() {
  const box = $('sMembers'), form = $('addMember');
  if (S.mode === 'local') {
    box.innerHTML = '<p class="note">Il calendario ora è solo in questo browser. Per condividerlo con altre persone configura Firebase seguendo LEGGIMI.md.</p>';
    form.hidden = true; return;
  }
  const owner = isOwner(), acc = S.access || { members: [] };
  const list = [...(acc.owner ? [acc.owner] : []), ...(acc.members || [])];
  box.innerHTML = (owner ? '<p class="note">Aggiungi l\'indirizzo Google di chi deve vedere e modificare il calendario, poi mandagli il link di questa pagina.</p>' : '<p class="note">Solo il proprietario può invitare altre persone.</p>') +
    list.map((m, i) => `<div class="mrow"><span>${esc(m)}${i === 0 && acc.owner ? '<span class="tag">proprietario</span>' : ''}${m === S.me ? '<span class="tag">tu</span>' : ''}</span>${owner && !(i === 0 && acc.owner) ? `<button type="button" class="x" data-mdel="${esc(m)}" aria-label="Rimuovi ${esc(m)}">×</button>` : '<span></span>'}</div>`).join('');
  form.hidden = !owner;
}
function saveAccess(members) {
  const a = { owner: S.access.owner, members };
  const prev = S.access; S.access = a; renderSet();
  fb.f.setDoc(fb.f.doc(fb.db, 'meta', 'access'), a).catch(e => { S.access = prev; renderSet(); failMsg(e); });
}
$('addMember').addEventListener('submit', e => {
  e.preventDefault();
  if (!isOwner()) return;
  const m = $('newMember').value.trim().toLowerCase();
  if (!isEmail(m)) { toast('Scrivi un indirizzo email valido'); return; }
  const cur = S.access.members || [];
  if (m === S.access.owner || cur.includes(m)) { toast('Questo indirizzo è già nell\'elenco'); return; }
  saveAccess([...cur, m]); $('newMember').value = '';
  toast('Invitato: ora può accedere con ' + m);
});
$('dset').addEventListener('change', e => {
  const r = e.target.closest('.prow');
  if (r) { const id = r.dataset.pid, p = S.people[id]; if (!p) return; const f = e.target.dataset.pf; const v = f === 'name' ? e.target.value.trim() : e.target.value; if (f === 'name' && !v) { e.target.value = p.name; return; } save('people', id, { ...p, [f]: v.slice(0, 40) }); renderSet(); }
  if (e.target.id === 'showHol') { S.settings = { ...S.settings, showHol: e.target.checked }; saveSettings(); }
});
$('dset').addEventListener('click', e => {
  const pd = e.target.closest('[data-pdel]');
  if (pd) { const id = pd.dataset.pdel, p = S.people[id]; if (!p) return; del('people', id); renderSet(); toast(p.name + ' rimosso', () => { save('people', id, p); renderSet(); }); }
  const hd = e.target.closest('[data-hdel]');
  if (hd) { const cu = [...(S.settings.custom || [])]; const [x] = cu.splice(+hd.dataset.hdel, 1); S.settings = { ...S.settings, custom: cu }; saveSettings(); toast('Festa rimossa', () => { S.settings = { ...S.settings, custom: [...(S.settings.custom || []), x] }; saveSettings(); }); }
  const md = e.target.closest('[data-mdel]');
  if (md && isOwner()) { const m = md.dataset.mdel, before = S.access.members || []; saveAccess(before.filter(x => x !== m)); toast(m + ' non può più aprire il calendario', () => saveAccess(before)); }
});
$('addPerson').addEventListener('submit', e => {
  e.preventDefault(); const n = $('newPerson').value.trim(); if (!n) return;
  const used = Object.values(S.people).map(p => p.color);
  const c = (COLORS.find(x => !used.includes(x[1])) || COLORS[Object.keys(S.people).length % COLORS.length])[1];
  const order = Math.max(0, ...Object.values(S.people).map(p => p.order || 0)) + 1;
  if (save('people', uid(), { name: n.slice(0, 40), color: c, order })) { $('newPerson').value = ''; renderSet(); $('newPerson').focus(); }
});
$('addHol').addEventListener('submit', e => {
  e.preventDefault(); const d = $('newHolDate').value, n = $('newHolName').value.trim();
  if (!isKey(d) || !n) { toast('Scegli un giorno e scrivi un nome'); return; }
  S.settings = { ...S.settings, custom: [...(S.settings.custom || []), { md: d.slice(5), name: n.slice(0, 60) }] };
  saveSettings(); $('newHolDate').value = ''; $('newHolName').value = '';
});
function openSet() { if (!ready()) return; if (!$('dset').open) $('dset').showModal(); renderSet(); if (!peopleSorted().length) $('newPerson').focus(); }
$('sClose').onclick = () => $('dset').close();

/* ---------- backup ---------- */
function backupJSON() {
  return JSON.stringify({ app: 'calendario-impegni', version: 1, saved: new Date().toISOString(), tasks: S.tasks, people: S.people, settings: S.settings }, null, 1);
}
$('bkDown').onclick = () => {
  const b = new Blob([backupJSON()], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(b); a.download = 'calendario-backup-' + todayK() + '.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};
$('bkCopy').onclick = () => {
  navigator.clipboard?.writeText(backupJSON()).then(() => toast('Backup copiato'), () => toast('Copia non consentita: usa “Scarica backup”'));
};
let pendingImport = null;
function prepareImport(text) {
  let d;
  try { d = JSON.parse(text); } catch (e) { toast('Questo testo non è un backup valido'); return; }
  const obj = x => x && typeof x === 'object' && !Array.isArray(x) ? x : {};
  const tasks = Object.fromEntries(Object.entries(obj(d.tasks)).filter(([id, t]) => /^[\w-]{1,60}$/.test(id) && t && typeof t.title === 'string' && isKey(t.date)));
  const people = Object.fromEntries(Object.entries(obj(d.people)).filter(([id, p]) => /^[\w-]{1,60}$/.test(id) && p && typeof p.name === 'string'));
  const settings = d.settings && typeof d.settings === 'object' ? { showHol: d.settings.showHol !== false, custom: Array.isArray(d.settings.custom) ? d.settings.custom.filter(h => h && /^\d{2}-\d{2}$/.test(h.md) && typeof h.name === 'string') : [] } : null;
  const nt = Object.keys(tasks).length, np = Object.keys(people).length;
  if (!nt && !np && !settings) { toast('Nel backup non ho trovato impegni né persone'); return; }
  pendingImport = { tasks, people, settings };
  $('impMsg').textContent = `Importare ${nt} ${nt === 1 ? 'impegno' : 'impegni'} e ${np} ${np === 1 ? 'persona' : 'persone'}${settings && settings.custom.length ? ' e ' + settings.custom.length + ' feste personali' : ''}?`;
  $('impBox').hidden = false; $('impGo').focus();
}
$('bkFile').addEventListener('change', async e => {
  const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
  if (f.size > 5e6) { toast('File troppo grande'); return; }
  const t = await f.text(); $('bkText').value = ''; prepareImport(t);
});
$('bkText').addEventListener('input', e => { const v = e.target.value.trim(); if (v.startsWith('{') && v.endsWith('}')) prepareImport(v); });
$('impNo').onclick = () => { pendingImport = null; $('impBox').hidden = true; };
$('impGo').onclick = async () => {
  if (!pendingImport || !ready()) return;
  const { tasks, people, settings } = pendingImport; pendingImport = null; $('impBox').hidden = true; $('bkText').value = '';
  const merged = settings ? { showHol: S.settings.showHol, custom: [...(S.settings.custom || []), ...settings.custom.filter(h => !(S.settings.custom || []).some(x => x.md === h.md && x.name === h.name))] } : null;
  if (S.mode === 'local') {
    Object.assign(S.tasks, tasks); Object.assign(S.people, people); if (merged) S.settings = merged;
    lsSave(); holCache = {}; render(); renderSet(); toast('Backup importato'); return;
  }
  // Le scritture valgono subito in questo dispositivo; il server le riceve
  // appena c'è connessione, quindi non aspettiamo la sua conferma.
  const ops = [...Object.entries(people).map(([id, v]) => ['people', id, v]), ...Object.entries(tasks).map(([id, v]) => ['tasks', id, v])];
  if (merged) ops.push(['settings', 'main', merged]);
  for (let i = 0; i < ops.length; i += 400) {
    const b = fb.f.writeBatch(fb.db);
    ops.slice(i, i + 400).forEach(([c, id, v]) => b.set(fb.f.doc(fb.db, c, id), v));
    b.commit().catch(failMsg);
  }
  toast(navigator.onLine ? 'Backup importato' : 'Backup importato: verrà inviato appena torni online');
};

/* ---------- form impegno ---------- */
let edit = null, fPeople = new Set();
function renderFP() {
  const ps = peopleSorted();
  $('fPeople').innerHTML = ps.length ? ps.map(([id, p]) => `<button type="button" class="chip" data-fp="${esc(id)}" aria-pressed="${fPeople.has(id)}"><i class="dot" style="--c:${okColor(p.color)}"></i>${esc(p.name)}</button>`).join('') : '<span class="note">Nessuna persona: aggiungile da “Persone e impostazioni”.</span>';
}
function syncRep() { const r = $('fRepeat').value !== 'none'; $('untilL').hidden = !r; $('repNote').hidden = !(r && edit?.id); }
function openForm(id, k) {
  if (!ready()) return;
  const t = id ? S.tasks[id] : null;
  if (id && !t) return;
  edit = { id: id || null, k: k || V.sel };
  const src = t || {};
  $('fHead').textContent = id ? 'Modifica impegno' : 'Nuovo impegno';
  $('fTitle').value = src.title || '';
  $('fDate').value = src.date || edit.k;
  $('fStart').value = src.start || ''; $('fEnd').value = src.end || '';
  $('fRepeat').value = src.repeat || 'none'; $('fUntil').value = src.until || '';
  $('fPrio').checked = !!src.prio; $('fNotes').value = src.notes || '';
  fPeople = new Set(src.people || (V.filter.length === 1 && V.filter[0] !== '_none' ? [V.filter[0]] : []));
  $('fDel').hidden = !id; $('delOpts').hidden = true;
  renderFP(); syncRep();
  if (!$('dlg').open) $('dlg').showModal();
  if (!id) $('fTitle').focus();
}
$('fRepeat').addEventListener('change', syncRep);
$('fPeople').addEventListener('click', e => { const b = e.target.closest('[data-fp]'); if (!b) return; const id = b.dataset.fp; fPeople.has(id) ? fPeople.delete(id) : fPeople.add(id); b.setAttribute('aria-pressed', fPeople.has(id)); });
$('form').addEventListener('submit', e => {
  e.preventDefault();
  const v = { title: $('fTitle').value, date: $('fDate').value, start: $('fStart').value, end: $('fEnd').value, repeat: $('fRepeat').value, until: $('fUntil').value, prio: $('fPrio').checked, notes: $('fNotes').value, people: [...fPeople] };
  if (!v.title.trim()) { $('fTitle').focus(); toast('Scrivi cosa c\'è da fare'); return; }
  if (!isKey(v.date)) { $('fDate').focus(); toast('Scegli una data'); return; }
  const old = edit.id ? S.tasks[edit.id] : {};
  const o = { ...old, title: v.title.trim().slice(0, 200), date: v.date, start: isTime(v.start) ? v.start : '', end: isTime(v.start) && isTime(v.end) ? v.end : '', repeat: v.repeat, until: v.repeat !== 'none' && isKey(v.until) ? v.until : '', prio: v.prio, notes: v.notes.slice(0, 2000), people: v.people, updated: Date.now() };
  if (!edit.id) { o.created = Date.now(); o.done = false; o.doneDates = []; o.skip = []; }
  const isNew = !edit.id, id = edit.id || uid();
  if (save('tasks', id, o)) {
    $('dlg').close();
    if (isNew) { V.sel = v.date; if (V.view !== 'agenda') V.cur = v.date; render(); }
    toast(isNew ? 'Impegno aggiunto' : 'Impegno aggiornato');
  }
});
$('fCancel').onclick = () => $('dlg').close();
$('dlg').addEventListener('close', () => { edit = null; });
$('fDel').onclick = () => {
  const t = S.tasks[edit.id]; if (!t) return;
  if (isRep(t)) { $('delOpts').hidden = false; $('delOne').focus(); return; }
  const id = edit.id; del('tasks', id); $('dlg').close(); toast('Impegno eliminato', () => save('tasks', id, t));
};
$('delOne').onclick = () => { const id = edit.id, t = S.tasks[id], k = edit.k; if (!t) return; save('tasks', id, { ...t, skip: [...(t.skip || []), k] }); $('dlg').close(); toast('Eliminato solo per questo giorno', () => save('tasks', id, t)); };
$('delAll').onclick = () => { const id = edit.id, t = S.tasks[id]; if (!t) return; del('tasks', id); $('dlg').close(); toast('Serie eliminata', () => save('tasks', id, t)); };

/* ---------- toast ---------- */
let tt;
function toast(msg, undo) {
  $('toastMsg').textContent = msg; $('toastBtn').hidden = !undo; $('toastBtn').onclick = () => { undo && undo(); $('toast').hidden = true; };
  $('toast').hidden = false; clearTimeout(tt); tt = setTimeout(() => $('toast').hidden = true, undo ? 6000 : 2500);
}

/* ---------- copia come testo ---------- */
function asText() {
  const line = o => { const t = o.t, ps = tPeople(t).map(p => S.people[p].name).join(', '); return `  ${isDone(t, o.k) ? '✓' : '•'} ${timeTxt(t) ? timeTxt(t) + ' ' : ''}${t.title}${ps ? ' (' + ps + ')' : ''}`; };
  const day = (k, l) => { const d = parse(k), h = holOn(k); return `${cap(GIORNI[d.getDay()])} ${d.getDate()} ${MESI[d.getMonth()]}${h ? ' — ' + h : ''}\n` + (l.length ? l.map(line).join('\n') : '  —'); };
  if (V.view === 'agenda') { const { late, out } = agendaData(); return (late.length ? 'In ritardo\n' + late.map(line).join('\n') + '\n\n' : '') + out.slice(0, 30).map(x => day(x.k, x.l)).join('\n\n'); }
  const a = weekStart(parse(V.cur)); return [...Array(7)].map((_, i) => { const k = key(addDays(a, i)); return day(k, on(k)); }).join('\n\n');
}

/* ---------- eventi ---------- */
document.addEventListener('click', e => {
  if (e.target.closest('dialog')) { if (!e.target.closest('[data-act=toggle]')) return; }
  const tg = e.target.closest('[data-act=toggle]');
  if (tg) { const it = tg.closest('.it'); toggle(it.dataset.id, it.dataset.k); return; }
  const add = e.target.closest('[data-add]');
  if (add) { e.preventDefault(); openForm(null, add.dataset.add); return; }
  if (e.target.closest('[data-open=set]') || e.target.closest('#chipAdd')) { e.preventDefault(); openSet(); return; }
  const it = e.target.closest('.it,.ev');
  if (it) { openForm(it.dataset.id, it.dataset.k); return; }
  const day = e.target.closest('[data-day]');
  if (day) { V.sel = day.dataset.day; if (V.view !== 'mese') V.cur = V.sel; render(); if (matchMedia('(max-width:1020px)').matches) $('side').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth', block: 'start' }); return; }
  const f = e.target.closest('[data-f]');
  if (f) { const v = f.dataset.f; if (!v) V.filter = []; else V.filter = V.filter.includes(v) ? V.filter.filter(x => x !== v) : [...V.filter, v]; saveView(); render(); return; }
  if (e.target.id === 'copyTxt') { const b = e.target; if (!navigator.clipboard) { toast('Copia non disponibile'); return; } navigator.clipboard.writeText(asText()).then(() => { b.textContent = 'Copiato ✓'; setTimeout(() => b.textContent = 'Copia come testo', 1800); }, () => toast('Copia non consentita')); }
});
document.addEventListener('dblclick', e => { const d = e.target.closest('.cell[data-day]'); if (d && !e.target.closest('.ev')) openForm(null, d.dataset.day); });
document.addEventListener('keydown', e => {
  const d = e.target.closest?.('[data-day]');
  if (d && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); d.click(); return; }
  if (e.target.matches('input,textarea,select') || document.querySelector('dialog[open]') || !ready()) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'ArrowLeft' && V.view !== 'agenda') move(-1);
  else if (e.key === 'ArrowRight' && V.view !== 'agenda') move(1);
  else if (e.key === 'n' || e.key === 'N') { e.preventDefault(); openForm(null, V.sel); }
  else if (e.key === 't' || e.key === 'T') goToday();
});
document.addEventListener('input', e => { if (e.target.id === 'q') { V.q = e.target.value; renderAgenda(); } });
function move(n) {
  const c = parse(V.cur);
  if (V.view === 'mese') { const m = new Date(c.getFullYear(), c.getMonth() + n, 1); V.cur = key(m); const t = new Date(); V.sel = m.getMonth() === t.getMonth() && m.getFullYear() === t.getFullYear() ? todayK() : key(m); }
  else { V.cur = key(addDays(c, 7 * n)); V.sel = V.cur; }
  render();
}
function goToday() { V.cur = V.sel = todayK(); render(); }
$('prev').onclick = () => move(-1); $('next').onclick = () => move(1); $('today').onclick = goToday;
$('btnNew').onclick = () => openForm(null, V.sel);
$('btnSet').onclick = openSet;
$('gIn').onclick = () => fb && signIn();
$('gOut').onclick = () => fb && fb.f.signOut(fb.auth);
$('btnOut').onclick = () => fb && fb.f.signOut(fb.auth);
const VIEWS = ['mese', 'settimana', 'persone', 'agenda'];
function fromHash() { const h = location.hash.slice(1); if (VIEWS.includes(h) && h !== V.view) { V.view = h; if (h !== 'mese') V.cur = V.sel; saveView(); render(); } }
addEventListener('hashchange', fromHash);

// Ricorda vista e filtro in questo browser (solo comodità).
const VK = 'calendario-impegni-vista';
function saveView() { try { localStorage.setItem(VK, JSON.stringify({ view: V.view, filter: V.filter })); } catch (e) { } }
function loadView() { try { const v = JSON.parse(localStorage.getItem(VK) || '{}'); if (VIEWS.includes(v.view)) V.view = v.view; if (Array.isArray(v.filter)) V.filter = v.filter.filter(x => typeof x === 'string'); } catch (e) { } }

/* ---------- avvio ---------- */
addEventListener('online', setStatus);
addEventListener('offline', setStatus);
// Copia del sito nel browser, così si apre anche senza connessione (sw.js).
if ('serviceWorker' in navigator && window.isSecureContext) {
  addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => { }));
}
loadView();
{ const h = location.hash.slice(1); if (VIEWS.includes(h)) V.view = h; }
setStatus(); render();
if (firebaseConfig && firebaseConfig.apiKey && firebaseConfig.projectId) startFirebase();
else startLocal();
