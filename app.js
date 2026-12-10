// Rumah Kita - version 0.1 (sign-in, Home, Tasks, basic settings)
import {initializeApp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {initializeFirestore, persistentLocalCache, persistentMultipleTabManager, doc, getDoc, setDoc, collection, addDoc, updateDoc, deleteDoc, onSnapshot, serverTimestamp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

import {initMoney} from "./money.js";
import {initRestock} from "./restock.js";
import {initCalendar} from "./calendar.js";
import {initPets} from "./pets.js";
import {initProfiles} from "./profiles.js";
import {initRecipes} from "./recipes.js";
import {initExtras} from "./extras.js";
import {initMemories} from "./memories.js";

const firebaseConfig = {
  apiKey: "AIzaSyBSqKhm9WlgwhyJMPGEJ3zGp66UE7ZjgwE",
  authDomain: "rumah-kita-ffdcb.firebaseapp.com",
  projectId: "rumah-kita-ffdcb",
  storageBucket: "rumah-kita-ffdcb.firebasestorage.app",
  messagingSenderId: "916628499721",
  appId: "1:916628499721:web:830a518866c761860937d8"
};
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = initializeFirestore(app, {localCache: persistentLocalCache({tabManager: persistentMultipleTabManager()})});
const VERSION = "1.4";

// Light / Dark / Auto (remembered on this phone only)
let theme = 'auto';
try { theme = localStorage.getItem('rk-theme') || 'auto'; } catch (e) {}
const applyTheme = () => theme === 'auto' ? document.documentElement.removeAttribute('data-theme') : document.documentElement.setAttribute('data-theme', theme);
applyTheme();

// ---------- small helpers ----------
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const pad = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const meta = a => a.filter(Boolean).map((x, i, r) => i < r.length - 1 ? x + '\u00a0· ' : x).join('');
const hh_ = () => doc(db, 'household', 'main');
const taskRef = id => doc(db, 'household', 'main', 'tasks', id);

let user = null, people = {}, hh = {}, tasks = [], tab = 'home', sub = '', filt = 'All', unsubs = [];
let open = {ov: 1, td: 1, up: 1, dn: 0};
const nameOf = u => (people[u] && people[u].name) || 'Partner';
const av = (u, c = '') => {
  if (!u) return '';
  const ph = people[u] && people[u].photo;
  if (ph) return `<img class="av ${c}" src="${ph}" alt="">`;
  const i = Object.keys(people).sort().indexOf(u);
  return `<span class="av a${i > 0 ? 1 : 0} ${c}">${esc(nameOf(u)[0] || '?')}</span>`;
};
const dueTxt = d => {
  if (!d) return '';
  const t = new Date(), tm = new Date(); tm.setDate(t.getDate() + 1);
  if (d === ymd(t)) return 'Today';
  if (d === ymd(tm)) return 'Tomorrow';
  return new Date(d + 'T00:00').toLocaleDateString('en-GB', {day: 'numeric', month: 'short'});
};
function toast(m) {
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = m;
  document.body.appendChild(t); setTimeout(() => t.remove(), 1800);
}

// Pick or take a photo, crop it to a square and shrink it so it is small enough to store
function pickPhoto(done) {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'image/*'; inp.style.display = 'none';
  document.body.appendChild(inp);
  inp.onchange = () => {
    const f = inp.files[0]; inp.remove();
    if (!f) return;
    const img = new Image(), url = URL.createObjectURL(f);
    img.onload = () => {
      const S = 256, side = Math.min(img.width, img.height), cv = document.createElement('canvas');
      cv.width = cv.height = S;
      cv.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, S, S);
      URL.revokeObjectURL(url);
      done(cv.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = () => toast('Could not read that photo');
    img.src = url;
  };
  inp.click();
}

// ---------- screens before sign-in ----------
function login(msg) {
  $('#app').innerHTML = `<div class="center"><div class="logo">🏡</div><h1>Rumah Kita</h1><p class="mu">Our private home for two.</p><button class="btn" id="gi">Sign in with Google</button><p class="mu">${esc(msg || '')}</p></div>`;
  $('#gi').onclick = async () => {
    try { await signInWithPopup(auth, new GoogleAuthProvider()); }
    catch (e) { login('Sign-in did not finish. Please try again.'); }
  };
}
function denied(email) {
  $('#app').innerHTML = `<div class="center"><div class="logo">🔒</div><h1>Private app</h1><p class="mu">${esc(email)} is not one of the two accounts allowed in Rumah Kita.</p><button class="btn" id="so">Sign out</button></div>`;
  $('#so').onclick = () => signOut(auth);
}

// ---------- sign-in handling ----------
onAuthStateChanged(auth, async u => {
  unsubs.forEach(f => f()); unsubs = []; user = u;
  people = {}; hh = {}; tasks = []; M.reset(); R.reset(); C.reset(); PT.reset(); PR.reset(); RC.reset(); X.reset(); MM.reset();
  if (!u) return login();
  try { await getDoc(hh_()); }
  catch (e) { if (e.code === 'permission-denied') return denied(u.email); }
  try {
    const s = await getDoc(doc(db, 'people', u.uid));
    if (!s.exists()) await setDoc(doc(db, 'people', u.uid), {name: (u.displayName || 'Me').split(' ')[0], created: serverTimestamp()});
  } catch (e) { console.error(e); }
  const err = e => console.error(e);
  unsubs.push(onSnapshot(collection(db, 'people'), s => { people = {}; s.forEach(d => people[d.id] = d.data()); draw(); }, err));
  unsubs.push(onSnapshot(hh_(), s => { hh = s.data() || {}; draw(); }, err));
  unsubs.push(onSnapshot(collection(db, 'household', 'main', 'tasks'), s => { tasks = s.docs.map(d => ({id: d.id, ...d.data()})); draw(); }, err));
  M.subscribe(unsubs);
  R.subscribe(unsubs);
  C.subscribe(unsubs);
  PT.subscribe(unsubs);
  PR.subscribe(unsubs);
  RC.subscribe(unsubs);
  X.subscribe(unsubs);
  MM.subscribe(unsubs);
  draw();
});

// ---------- drawing ----------
const IC = {
  home: '<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z"/>',
  tasks: '<circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/>',
  restock: '<path d="M5 7h14l-1.5 11h-11z"/><path d="M9 7a3 3 0 0 1 6 0"/>',
  calendar: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  more: '<circle cx="6" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18" cy="12" r="1.2"/>'
};
const pills = (a, cur, act) => `<div class="pills">${a.map(x => `<button class="pill ${x === cur ? 'on' : ''}" data-a="${act}" data-v="${x}">${x}</button>`).join('')}</div>`;
const byDue = (a, b) => (a.due || '9') < (b.due || '9') ? -1 : 1;
const M = initMoney({db, user: () => user, people: () => people, hh: () => hh, hhRef: hh_, esc, meta, pills, sheet, toast, ymd, nameOf, redraw: () => draw()});
const C = initCalendar({db, user: () => user, people: () => people, esc, meta, pills, sheet, toast, ymd, nameOf, redraw: () => draw()});
const MM = initMemories({db, user: () => user, esc, meta, pills, sheet, toast, ymd, nameOf, redraw: () => draw()});
const X = initExtras({db, user: () => user, people: () => people, esc, meta, pills, sheet, toast, ymd, nameOf, redraw: () => draw()});
const RC = initRecipes({db, pickPhoto, user: () => user, people: () => people, esc, meta, pills, sheet, toast, ymd, nameOf, redraw: () => draw()});
const PR = initProfiles({db, user: () => user, people: () => people, av, esc, meta, pills, sheet, toast, ymd, nameOf, redraw: () => draw()});
const PT = initPets({db, pickPhoto, user: () => user, esc, meta, pills, sheet, toast, ymd, nameOf, redraw: () => draw()});
const R = initRestock({db, user: () => user, people: () => people, esc, meta, pills, sheet, toast, ymd, nameOf, redraw: () => draw()});

function taskRow(x) {
  return `<div class="row ${x.done ? 'done' : ''}"><button class="chk ${x.done ? 'on' : ''}" data-a="tog" data-v="${x.id}">${x.done ? '✓' : ''}</button><div class="grow" data-a="edit" data-v="${x.id}"><b>${x.priority ? '❗ ' : ''}${esc(x.title)}</b><span class="mu">${meta([x.assignee ? nameOf(x.assignee) : 'Anyone', dueTxt(x.due), x.createdBy && 'by ' + nameOf(x.createdBy)])}</span></div>${av(x.assignee)}</div>`;
}
const grp = (k, t, a) => `<div class="card"><div class="gh" data-a="grp" data-v="${k}"><span>${t}</span><span class="mu">${a.length} ${open[k] ? '⌃' : '⌄'}</span></div>${open[k] ? a.map(taskRow).join('') || '<p class="mu">Nothing here 🎉</p>' : ''}</div>`;

function hero() {
  const ids = Object.keys(people).sort().slice(0, 2);
  const faces = ids.map(u => av(u, 'xl')).join('<span style="font-size:24px">💙</span>');
  if (!hh.relStart) return `<div class="hero"><div class="hr">${faces}</div><button class="btn" style="margin-top:14px" data-a="rel">Set our start date</button></div>`;
  const T = new Date(); T.setHours(0, 0, 0, 0);
  const r = new Date(hh.relStart + 'T00:00');
  const days = Math.round((T - r) / 864e5);
  let y = T.getFullYear() - r.getFullYear(), m = T.getMonth() - r.getMonth(), d = T.getDate() - r.getDate();
  if (d < 0) { m--; d += new Date(T.getFullYear(), T.getMonth(), 0).getDate(); }
  if (m < 0) { y--; m += 12; }
  const since = r.toLocaleDateString('en-GB', {day: 'numeric', month: 'short', year: 'numeric'});
  return `<div class="hero"><div class="hr">${faces}</div><div class="n">${days.toLocaleString()}</div><div style="font-weight:700">days together</div><div style="font-size:13px;font-weight:700;margin:10px 0 4px">${y} years · ${m} months · ${d} days</div><small>since ${since}</small></div>`;
}

// One "Coming up" list: future tasks, calendar events and pet reminders, soonest first
function comingUp() {
  const t = ymd(new Date());
  const L = [
    ...tasks.filter(x => !x.done && x.due && x.due > t).map(x => ({d: x.due, t: '', ic: '✅', text: x.title, sub: x.assignee ? nameOf(x.assignee) : 'Anyone'})),
    ...C.upcoming(), ...PT.upcoming(), ...PR.upcoming(), ...RC.upcoming(), ...X.upcoming()
  ].sort((a, b) => a.d !== b.d ? (a.d < b.d ? -1 : 1) : (a.t || '') < (b.t || '') ? -1 : 1);
  if (!L.length) return '';
  const rows = L.slice(0, 5).map(x => `<div class="row"><span class="ic">${x.ic}</span><div class="grow"><b>${esc(x.text)}</b><span class="mu">${meta([x.over ? '<span style="color:#d9534f;font-weight:700">Overdue</span>' : dueTxt(x.d), x.t, x.sub && esc(x.sub)])}</span></div></div>`).join('');
  return `<div class="card"><h2>Coming up</h2>${rows}${L.length > 5 ? `<p class="mu" style="margin:8px 0 0">+${L.length - 5} more</p>` : ''}</div>`;
}

function home() {
  const t = ymd(new Date());
  const td = tasks.filter(x => !x.done && x.due && x.due <= t).sort(byDue);
  return `<div class="mu">${new Date().toLocaleDateString('en-GB', {weekday: 'long', day: 'numeric', month: 'long'})}</div><h1>Hello, ${esc(nameOf(user.uid))} 🌤️</h1>${hero()}${M.homeCards()}<div class="card"><h2>Today</h2>${td.map(taskRow).join('') || '<p class="mu">Nothing due. Enjoy your day 🌿</p>'}</div>${comingUp()}`;
}

function tasksView() {
  const t = ymd(new Date());
  const f = tasks.filter(x => filt === 'All' || (filt === 'Mine' ? x.assignee === user.uid : filt === 'Partner' ? x.assignee && x.assignee !== user.uid : x.priority));
  const ov = f.filter(x => !x.done && x.due && x.due < t).sort(byDue);
  return `<h1>Tasks</h1>${pills(['All', 'Mine', 'Partner', 'Priority'], filt, 'flt')}${ov.length ? grp('ov', '⚠️ Overdue', ov) : ''}${grp('td', '☀️ Today', f.filter(x => !x.done && x.due === t))}${grp('up', '🗓️ Coming up', f.filter(x => !x.done && (!x.due || x.due > t)).sort(byDue))}${grp('dn', '✅ Done', f.filter(x => x.done))}`;
}

const soon = title => `<h1>${title}</h1><div class="card"><p>This part is coming in the next version. 🌱</p><p class="mu">Rumah Kita will grow one section at a time.</p></div>`;

function moreView() {
  return `<h1>More</h1><div class="card"><div class="row" data-a="sub" data-v="bills"><span class="ic">🧾</span><div class="grow"><b>Bills</b><span class="mu">Monthly bills and payments</span></div></div><div class="row" data-a="sub" data-v="money"><span class="ic">💸</span><div class="grow"><b>Money</b><span class="mu">Expenses, budget and summaries</span></div></div><div class="row" data-a="sub" data-v="pets"><span class="ic">🐾</span><div class="grow"><b>Pets</b><span class="mu">Profiles, health, food and appointments</span></div></div><div class="row" data-a="sub" data-v="profiles"><span class="ic">🫶</span><div class="grow"><b>Our Profiles</b><span class="mu">Personal profiles and private medical records</span></div></div><div class="row" data-a="sub" data-v="recipes"><span class="ic">🍳</span><div class="grow"><b>Recipes &amp; meal planner</b><span class="mu">Plan meals and fill your shopping list</span></div></div><div class="row" data-a="sub" data-v="wishlist"><span class="ic">🌟</span><div class="grow"><b>Wishlist</b><span class="mu">Things we would love to do or buy</span></div></div><div class="row" data-a="sub" data-v="savings"><span class="ic">🎯</span><div class="grow"><b>Savings</b><span class="mu">Goals and contributions</span></div></div><div class="row" data-a="sub" data-v="notes"><span class="ic">📝</span><div class="grow"><b>Notes &amp; checklists</b><span class="mu">Pin, share and archive</span></div></div><div class="row" data-a="sub" data-v="household"><span class="ic">🏡</span><div class="grow"><b>Household</b><span class="mu">Cleaning, appliances, warranties and contacts</span></div></div><div class="row" data-a="sub" data-v="memories"><span class="ic">📸</span><div class="grow"><b>Memories</b><span class="mu">Photos, albums and our timeline</span></div></div></div><div class="card"><div class="row" data-a="name"><span class="ic">👤</span><div class="grow"><b>My name</b><span class="mu">${esc(nameOf(user.uid))}</span></div></div><div class="row" data-a="myphoto">${av(user.uid)}<div class="grow"><b>My photo</b><span class="mu">Tap to take or choose a photo</span></div></div><div class="row" data-a="rel"><span class="ic">💙</span><div class="grow"><b>Relationship start date</b><span class="mu">${esc(hh.relStart || 'Not set yet')}</span></div></div></div><div class="card"><h2>Appearance</h2>${pills(['Light', 'Dark', 'Auto'], theme[0].toUpperCase() + theme.slice(1), 'theme')}<p class="mu">Saved on this phone only. Your husband can choose his own.</p></div><div class="card"><h2>Coming soon</h2><p class="mu">Phone reminders · Weekly summary · Backup and restore</p></div><div class="card"><div class="row" data-a="out"><span class="ic">🚪</span><div class="grow"><b>Sign out of this device</b><span class="mu">${esc(user.email)}</span></div></div></div><p class="mu" style="text-align:center">Rumah Kita v${VERSION}</p>`;
}

function draw() {
  if (!user) return;
  const subs = {bills: () => M.billsView(), money: () => M.moneyView(), pets: () => PT.view(), profiles: () => PR.view(), recipes: () => RC.view(), memories: () => MM.view(), ...X.views};
  const v = sub ? '<button class="pill" data-a="sub" data-v="">← More</button>' + subs[sub]() : {home, tasks: tasksView, restock: () => R.view(), calendar: () => C.view(), more: moreView}[tab]();
  const fab = sub === 'bills' ? '<button class="btn fab" data-a="newbill">+ Bill</button>' : sub === 'money' ? '<button class="btn fab" data-a="newexp">+ Expense</button>' : sub === 'pets' ? PT.fab() : sub === 'profiles' ? PR.fab() : sub === 'recipes' ? RC.fab() : sub === 'memories' ? MM.fab() : sub && X.views[sub] ? X.fab(sub) : !sub && tab === 'tasks' ? '<button class="btn fab" data-a="new">+ New task</button>' : !sub && tab === 'restock' ? R.fab() : !sub && tab === 'calendar' ? C.fab() : '';
  const nav = ['home', 'tasks', 'restock', 'calendar', 'more'].map(k => `<button class="${tab === k ? 'on' : ''}" data-a="tab" data-v="${k}"><svg class="i" viewBox="0 0 24 24">${IC[k]}</svg>${k[0].toUpperCase() + k.slice(1)}</button>`).join('');
  $('#app').innerHTML = `<div class="wrap">${v}</div>${fab}<nav>${nav}</nav>`;
}

// ---------- pop-up forms ----------
function sheet(title, body, save, del) {
  $('#ov').innerHTML = `<div class="ov"><div class="sheet"><h2>${title}</h2>${body}<div class="btns">${del ? '<button class="btn g red" id="sd">Delete</button>' : ''}<button class="btn g" id="sx">Cancel</button><button class="btn" id="ss">Save</button></div></div></div>`;
  const close = () => { $('#ov').innerHTML = ''; };
  $('#sx').onclick = close;
  $('#ss').onclick = () => { if (save() !== false) close(); };
  if (del) $('#sd').onclick = () => {
    const b = $('#sd');
    if (b.dataset.c) { del(); close(); } else { b.dataset.c = 1; b.textContent = 'Tap again to delete'; }
  };
}

function taskSheet(t) {
  const ids = Object.keys(people).sort();
  const body = `<label class="mu">Title</label><input id="f-t" value="${esc(t && t.title)}"><label class="mu">Note</label><textarea id="f-n" rows="2">${esc(t && t.note)}</textarea><label class="mu">Who is responsible</label><select id="f-a"><option value="">Anyone</option>${ids.map(u => `<option value="${u}" ${t && t.assignee === u ? 'selected' : ''}>${esc(nameOf(u))}</option>`).join('')}</select><label class="mu">Due date</label><input id="f-d" type="date" value="${esc(t && t.due)}"><label class="mu">Priority</label><select id="f-p"><option value="0">Normal</option><option value="1" ${t && t.priority ? 'selected' : ''}>High ❗</option></select>`;
  sheet(t ? 'Edit task' : 'New task', body, () => {
    const title = $('#f-t').value.trim();
    if (!title) { toast('Please add a title'); return false; }
    const data = {title, note: $('#f-n').value.trim(), assignee: $('#f-a').value, due: $('#f-d').value, priority: $('#f-p').value === '1', updatedBy: user.uid, updatedAt: serverTimestamp()};
    if (t) updateDoc(taskRef(t.id), data).catch(console.error);
    else addDoc(collection(db, 'household', 'main', 'tasks'), {...data, done: false, createdBy: user.uid, createdAt: serverTimestamp()}).catch(console.error);
  }, t && (() => deleteDoc(taskRef(t.id)).catch(console.error)));
}

function nameSheet() {
  sheet('My name', `<label class="mu">Display name</label><input id="f-n" value="${esc(nameOf(user.uid))}">`, () => {
    const n = $('#f-n').value.trim();
    if (!n) return false;
    setDoc(doc(db, 'people', user.uid), {name: n}, {merge: true}).catch(console.error);
  });
}
function relSheet() {
  sheet('Our start date', `<label class="mu">Relationship started on</label><input id="f-r" type="date" value="${esc(hh.relStart)}">`, () => {
    const v = $('#f-r').value;
    if (!v) return false;
    setDoc(hh_(), {relStart: v}, {merge: true}).catch(console.error);
  });
}

// ---------- taps ----------
document.addEventListener('click', e => {
  const el = e.target.closest('[data-a]');
  if (!el) return;
  const a = el.dataset.a, v = el.dataset.v;
  const act = {
    tab: () => { tab = v; sub = ''; draw(); },
    sub: () => { sub = v; draw(); },
    myphoto: () => pickPhoto(p => setDoc(doc(db, 'people', user.uid), {photo: p}, {merge: true}).then(() => toast('Photo saved ✓')).catch(console.error)),
    theme: () => { theme = v.toLowerCase(); try { localStorage.setItem('rk-theme', theme); } catch (e) {} applyTheme(); draw(); },
    flt: () => { filt = v; draw(); },
    grp: () => { open[v] = !open[v]; draw(); },
    tog: () => { const t = tasks.find(x => x.id === v); if (t) updateDoc(taskRef(v), {done: !t.done, doneBy: user.uid, doneAt: serverTimestamp(), updatedBy: user.uid, updatedAt: serverTimestamp()}).catch(console.error); },
    edit: () => taskSheet(tasks.find(x => x.id === v)),
    new: () => taskSheet(),
    rel: relSheet,
    name: nameSheet,
    out: () => signOut(auth),
    ...M.actions,
    ...R.actions,
    ...C.actions,
    ...PT.actions,
    ...PR.actions,
    ...RC.actions,
    ...X.actions,
    ...MM.actions
  }[a];
  if (act && (M.actions[a] || R.actions[a] || C.actions[a] || PT.actions[a] || PR.actions[a] || RC.actions[a] || X.actions[a] || MM.actions[a])) return act(v);
  if (act) act();
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
