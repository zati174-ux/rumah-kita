// Rumah Kita - version 0.1 (sign-in, Home, Tasks, basic settings)
import {initializeApp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {initializeFirestore, persistentLocalCache, persistentMultipleTabManager, doc, getDoc, setDoc, collection, addDoc, updateDoc, deleteDoc, onSnapshot, serverTimestamp, query, where} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

import {initMoney} from "./money.js";
import {initRestock} from "./restock.js";
import {initCalendar} from "./calendar.js";
import {initPets} from "./pets.js";
import {initProfiles} from "./profiles.js";
import {initRecipes} from "./recipes.js";
import {initExtras} from "./extras.js";
import {initMemories} from "./memories.js";
import {initSkincare} from "./skincare.js";
import {initMedicine} from "./medicine.js";
import {initVehicles} from "./vehicles.js";
import {initBackup} from "./backup.js";
import {initNotify} from "./notify.js";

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
const VERSION = "2.2";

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

let user = null, people = {}, hh = {}, tasks = [], nudges = [], tab = 'home', sub = '', filt = 'All', tcat = 'All categories', tdate = 'Any date', unsubs = [];
let open = {imp: 1, ov: 1, td: 1, up: 1, dn: 0};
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
  people = {}; hh = {}; tasks = []; nudges = []; M.reset(); R.reset(); C.reset(); PT.reset(); PR.reset(); RC.reset(); X.reset(); MM.reset(); SK.reset(); MD.reset(); VH.reset();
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
  unsubs.push(onSnapshot(query(collection(db, 'household', 'main', 'nudges'), where('to', '==', u.uid)), s => { nudges = s.docs.map(d => ({id: d.id, ...d.data()})).filter(n => !n.seen); draw(); }, err));
  M.subscribe(unsubs);
  R.subscribe(unsubs);
  C.subscribe(unsubs);
  PT.subscribe(unsubs);
  PR.subscribe(unsubs);
  RC.subscribe(unsubs);
  X.subscribe(unsubs);
  MM.subscribe(unsubs);
  SK.subscribe(unsubs);
  MD.subscribe(unsubs);
  VH.subscribe(unsubs);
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
// important (high priority) tasks first, then the soonest due date
const byDue = (a, b) => (b.priority ? 1 : 0) - (a.priority ? 1 : 0) || ((a.due || '9') < (b.due || '9') ? -1 : (a.due || '9') > (b.due || '9') ? 1 : 0);
const M = initMoney({db, user: () => user, people: () => people, hh: () => hh, hhRef: hh_, esc, meta, pills, sheet, toast, ymd, nameOf, redraw: () => draw()});
const C = initCalendar({db, user: () => user, people: () => people, esc, meta, pills, sheet, toast, ymd, nameOf, redraw: () => draw()});
const BK = initBackup({db, user: () => user, hh: () => hh, hhRef: hh_, toast, sheet, ymd});
const NF = initNotify({db, app, hh: () => hh, hhRef: hh_, sheet, user: () => user, people: () => people, esc, meta, pills, redraw: () => draw(), summary: () => summaryData()});
const MD = initMedicine({db, user: () => user, people: () => people, esc, meta, pills, sheet, toast, ymd, nameOf, redraw: () => draw()});
const VH = initVehicles({db, user: () => user, people: () => people, esc, meta, pills, sheet, toast, ymd, nameOf, redraw: () => draw()});
const SK = initSkincare({db, user: () => user, people: () => people, esc, meta, pills, sheet, toast, ymd, nameOf, redraw: () => draw()});
const MM = initMemories({db, user: () => user, esc, meta, pills, sheet, toast, ymd, nameOf, redraw: () => draw()});
const X = initExtras({db, user: () => user, people: () => people, esc, meta, pills, sheet, toast, ymd, nameOf, redraw: () => draw()});
const RC = initRecipes({db, pickPhoto, user: () => user, people: () => people, esc, meta, pills, sheet, toast, ymd, nameOf, redraw: () => draw()});
const PR = initProfiles({db, user: () => user, people: () => people, av, esc, meta, pills, sheet, toast, ymd, nameOf, redraw: () => draw()});
const PT = initPets({db, pickPhoto, user: () => user, esc, meta, pills, sheet, toast, ymd, nameOf, redraw: () => draw()});
const R = initRestock({db, user: () => user, people: () => people, esc, meta, pills, sheet, toast, ymd, nameOf, redraw: () => draw()});

const TCATS = ['Home', 'Bills', 'Pets', 'Shopping', 'Personal', 'Other'];
const repeats = t => t.repeat && t.repeat !== 'No repeat';
function nextDue(d, t) {
  const x = new Date(d + 'T00:00');
  if (t.repeat === 'Daily') x.setDate(x.getDate() + 1);
  else if (t.repeat === 'Weekly') x.setDate(x.getDate() + 7);
  else if (t.repeat === 'Custom') x.setDate(x.getDate() + (+t.every || 1));
  else x.setMonth(x.getMonth() + 1);
  return ymd(x);
}
function taskRow(x) {
  const rep = repeats(x);
  const wave = x.assignee && x.assignee !== user.uid && !x.done ? `<button class="qb" data-a="nudge" data-v="${x.id}" title="Send a wave">👋</button>` : '';
  return `<div class="row ${x.done ? 'done' : ''}"><button class="chk ${rep ? 'rec' : ''} ${x.done ? 'on' : ''}" data-a="tog" data-v="${x.id}">${x.done ? '✓' : ''}</button><div class="grow" data-a="edit" data-v="${x.id}"><b>${x.priority ? '❗ ' : ''}${esc(x.title)}</b><span class="mu">${meta([x.assignee ? nameOf(x.assignee) : 'Anyone', dueTxt(x.due), rep && (x.repeat === 'Custom' ? 'every ' + (x.every || 1) + ' days' : x.repeat), x.category, x.visibility === 'personal' && 'Personal · ' + nameOf(x.owner || x.createdBy), x.createdBy && 'by ' + nameOf(x.createdBy), x.updatedBy && x.updatedBy !== x.createdBy && 'edited by ' + nameOf(x.updatedBy), x.done && x.doneBy && 'done by ' + nameOf(x.doneBy)])}</span></div>${wave}${av(x.assignee)}</div>`;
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
    ...C.upcoming(), ...PT.upcoming(), ...PR.upcoming(), ...RC.upcoming(), ...X.upcoming(), ...VH.upcoming()
  ].sort((a, b) => a.d !== b.d ? (a.d < b.d ? -1 : 1) : (a.t || '') < (b.t || '') ? -1 : 1);
  if (!L.length) return '';
  const rows = L.slice(0, 5).map(x => `<div class="row"><span class="ic">${x.ic}</span><div class="grow"><b>${esc(x.text)}</b><span class="mu">${meta([x.over ? '<span style="color:#d9534f;font-weight:700">Overdue</span>' : dueTxt(x.d), x.t, x.sub && esc(x.sub)])}</span></div></div>`).join('');
  return `<div class="card"><h2>Coming up</h2>${rows}${L.length > 5 ? `<p class="mu" style="margin:8px 0 0">+${L.length - 5} more</p>` : ''}</div>`;
}

function completedCard() {
  const wk = Date.now() / 1000 - 7 * 86400, ids = Object.keys(people).sort();
  return `<div class="card"><h2>Completed this week</h2><div class="row" style="border:0">${ids.map(u => `${av(u)}<b>${esc(nameOf(u))} · ${tasks.filter(x => x.done && x.doneBy === u && x.doneAt && x.doneAt.seconds > wk).length}</b>`).join('<span style="flex:1"></span>')}</div></div>`;
}
const safe = f => { try { return f(); } catch (e) { console.error(e); return ''; } };

function home() {
  const t = ymd(new Date());
  const td = tasks.filter(x => !x.done && !x.archived && x.due && x.due <= t).sort(byDue);
  const waves = nudges.map(n => `<div class="card" style="display:flex;align-items:center;gap:10px"><span style="font-size:24px">👋</span><div class="grow"><b>${esc(nameOf(n.from))} waved at you</b><br><span class="mu">${esc(n.title || '')}</span></div><button class="btn g" data-a="nseen" data-v="${n.id}">OK</button></div>`).join('');
  const quick = `<div class="pills"><button class="pill" data-a="new">+ Task</button><button class="pill" data-a="newexp">+ Expense</button><button class="pill" data-a="newshop">+ Shopping</button><button class="pill" data-a="newev">+ Event</button><button class="pill" data-a="qlog">🐾 Pet log</button><button class="pill" data-a="sub" data-v="profiles">🫶 Profiles</button></div>`;
  return `<div class="mu">${new Date().toLocaleDateString('en-GB', {weekday: 'long', day: 'numeric', month: 'long'})}</div><h1>Hello, ${esc(nameOf(user.uid))} 🌤️</h1><button class="sb" data-a="search">🔍 Search everything</button>${waves}${hero()}${quick}${safe(() => M.homeCards())}${safe(() => SK.homeCard())}${safe(() => MD.homeCard())}<div class="card"><h2>Today</h2>${td.map(taskRow).join('') || '<p class="mu">Nothing due. Enjoy your day 🌿</p>'}</div>${safe(comingUp)}${safe(completedCard)}`;
}

const filterRows = () => pills(['All', 'Mine', 'Partner', 'Priority', 'Archived'], filt, 'flt') + pills(['All categories', ...TCATS], tcat, 'tcat') + pills(['Any date', 'Today', 'This week'], tdate, 'tdate');
function tasksView() {
  const t = ymd(new Date()), wk = ymd(new Date(Date.now() + 7 * 864e5));
  const f = tasks.filter(x => (filt === 'Archived' ? x.archived : !x.archived)
    && (filt === 'All' || filt === 'Archived' || (filt === 'Mine' ? x.assignee === user.uid : filt === 'Partner' ? x.assignee && x.assignee !== user.uid : x.priority))
    && (tcat === 'All categories' || x.category === tcat)
    && (tdate === 'Any date' || (tdate === 'Today' ? x.due === t : x.due && x.due >= t && x.due <= wk)));
  if (filt === 'Archived') return `<h1>Tasks</h1>${filterRows()}<div class="card">${f.map(taskRow).join('') || '<p class="mu">No archived tasks.</p>'}</div>`;
  const imp = f.filter(x => !x.done && x.priority).sort(byDue), g = f.filter(x => x.done || !x.priority);
  const ov = g.filter(x => !x.done && x.due && x.due < t).sort(byDue), dn = g.filter(x => x.done);
  return `<h1>Tasks</h1>${filterRows()}${imp.length ? grp('imp', '❗ Important', imp) : ''}${ov.length ? grp('ov', '⚠️ Overdue', ov) : ''}${grp('td', '☀️ Today', g.filter(x => !x.done && x.due === t).sort(byDue))}${grp('up', '🗓️ Coming up', g.filter(x => !x.done && (!x.due || x.due > t)).sort(byDue))}${grp('dn', '✅ Done', dn)}${dn.length ? '<button class="btn g" data-a="archdone">Archive done tasks</button>' : ''}`;
}

const soon = title => `<h1>${title}</h1><div class="card"><p>This part is coming in the next version. 🌱</p><p class="mu">Rumah Kita will grow one section at a time.</p></div>`;

function moreView() {
  return `<h1>More</h1><div class="card"><div class="row" data-a="sub" data-v="bills"><span class="ic">🧾</span><div class="grow"><b>Bills</b><span class="mu">Monthly bills and payments</span></div></div><div class="row" data-a="sub" data-v="money"><span class="ic">💸</span><div class="grow"><b>Money</b><span class="mu">Expenses, budget and summaries</span></div></div><div class="row" data-a="sub" data-v="pets"><span class="ic">🐾</span><div class="grow"><b>Pets</b><span class="mu">Profiles, health, food and appointments</span></div></div><div class="row" data-a="sub" data-v="profiles"><span class="ic">🫶</span><div class="grow"><b>Our Profiles</b><span class="mu">Personal profiles and private medical records</span></div></div><div class="row" data-a="sub" data-v="recipes"><span class="ic">🍳</span><div class="grow"><b>Recipes &amp; meal planner</b><span class="mu">Plan meals and fill your shopping list</span></div></div><div class="row" data-a="sub" data-v="wishlist"><span class="ic">🌟</span><div class="grow"><b>Wishlist</b><span class="mu">Things we would love to do or buy</span></div></div><div class="row" data-a="sub" data-v="savings"><span class="ic">🎯</span><div class="grow"><b>Savings</b><span class="mu">Goals and contributions</span></div></div><div class="row" data-a="sub" data-v="notes"><span class="ic">📝</span><div class="grow"><b>Notes &amp; checklists</b><span class="mu">Pin, share and archive</span></div></div><div class="row" data-a="sub" data-v="household"><span class="ic">🏡</span><div class="grow"><b>Household</b><span class="mu">Cleaning, appliances, warranties and contacts</span></div></div><div class="row" data-a="sub" data-v="memories"><span class="ic">📸</span><div class="grow"><b>Memories</b><span class="mu">Photos, albums and our timeline</span></div></div><div class="row" data-a="sub" data-v="skincare"><span class="ic">🧴</span><div class="grow"><b>Skincare, hair &amp; body</b><span class="mu">Day and night routines with your products</span></div></div><div class="row" data-a="sub" data-v="medicine"><span class="ic">💊</span><div class="grow"><b>Medicine routine</b><span class="mu">Daily doses and cycles, private to you</span></div></div><div class="row" data-a="sub" data-v="vehicles"><span class="ic">🚗</span><div class="grow"><b>Vehicles</b><span class="mu">Cars and motorcycles: service, tax, insurance, fuel</span></div></div><div class="row" data-a="sub" data-v="summary"><span class="ic">📊</span><div class="grow"><b>Weekly summary</b><span class="mu">A look at the week</span></div></div><div class="row" data-a="sub" data-v="notify"><span class="ic">🔔</span><div class="grow"><b>Notifications</b><span class="mu">Choose what you are told about</span></div></div><div class="row" data-a="sub" data-v="backup"><span class="ic">💾</span><div class="grow"><b>Backup &amp; restore</b><span class="mu">Save a copy of everything</span></div></div></div><div class="card"><div class="row" data-a="name"><span class="ic">👤</span><div class="grow"><b>My name</b><span class="mu">${esc(nameOf(user.uid))}</span></div></div><div class="row" data-a="myphoto">${av(user.uid)}<div class="grow"><b>My photo</b><span class="mu">Tap to take or choose a photo</span></div></div><div class="row" data-a="rel"><span class="ic">💙</span><div class="grow"><b>Relationship start date</b><span class="mu">${esc(hh.relStart || 'Not set yet')}</span></div></div></div><div class="card"><h2>Appearance</h2>${pills(['Light', 'Dark', 'Auto'], theme[0].toUpperCase() + theme.slice(1), 'theme')}<p class="mu">Saved on this phone only. Your husband can choose his own.</p></div><div class="card"><h2>Coming soon</h2><p class="mu">Push alerts on your phone (next step) · Receipt photos</p></div><div class="card"><div class="row" data-a="out"><span class="ic">🚪</span><div class="grow"><b>Sign out of this device</b><span class="mu">${esc(user.email)}</span></div></div></div><p class="mu" style="text-align:center">Rumah Kita v${VERSION}</p>`;
}

function draw() {
  if (!user) return;
  const subs = {bills: () => M.billsView(), money: () => M.moneyView(), pets: () => PT.view(), profiles: () => PR.view(), recipes: () => RC.view(), memories: () => MM.view(), skincare: () => SK.view(), medicine: () => MD.view(), vehicles: () => VH.view(), backup: () => BK.view(), summary: () => NF.summaryView(), notify: () => NF.settingsView(), ...X.views};
  let v;
  try { v = sub ? '<button class="pill" data-a="sub" data-v="">← More</button>' + subs[sub]() : {home, tasks: tasksView, restock: () => R.view(), calendar: () => C.view(), more: moreView}[tab](); } catch (e) { console.error(e); v = '<div class="card"><h2>Something went wrong on this page</h2><p class="mu">' + esc(String(e.message || e)) + '</p></div>'; }
  let fab = '';
  try { fab = sub === 'bills' ? '<button class="btn fab" data-a="newbill">+ Bill</button>' : sub === 'money' ? '<button class="btn fab" data-a="newexp">+ Expense</button>' : sub === 'pets' ? PT.fab() : sub === 'profiles' ? PR.fab() : sub === 'recipes' ? RC.fab() : sub === 'memories' ? MM.fab() : sub === 'skincare' ? SK.fab() : sub === 'medicine' ? MD.fab() : sub === 'vehicles' ? VH.fab() : sub && X.views[sub] ? X.fab(sub) : !sub && tab === 'tasks' ? '<button class="btn fab" data-a="new">+ New task</button>' : !sub && tab === 'restock' ? R.fab() : !sub && tab === 'calendar' ? C.fab() : ''; } catch (e) { console.error(e); }
  const nav = ['home', 'tasks', 'restock', 'calendar', 'more'].map(k => `<button class="${tab === k ? 'on' : ''}" data-a="tab" data-v="${k}"><svg class="i" viewBox="0 0 24 24">${IC[k]}</svg>${k[0].toUpperCase() + k.slice(1)}</button>`).join('');
  $('#app').innerHTML = `<div class="wrap">${v}</div>${fab}<nav>${nav}</nav>`;
}

// ---------- pop-up forms ----------
// Going back: swiping back (or the back button) returns to the page before instead of leaving the app
let sheetOpen = false, skipPop = 0;
function closeOv() { $('#ov').innerHTML = ''; if (sheetOpen) { sheetOpen = false; skipPop++; history.back(); } }
function nav(t, s) { if (t === tab && s === sub) return; tab = t; sub = s; history.pushState({tab, sub}, ''); draw(); }
window.addEventListener('popstate', e => {
  if (skipPop > 0) { skipPop--; return; }
  if (sheetOpen) { sheetOpen = false; $('#ov').innerHTML = ''; return; }
  const st = e.state;
  if (!st || st.sheet) return;
  tab = st.tab; sub = st.sub; draw();
});
history.replaceState({tab: 'home', sub: ''}, '');

function sheet(title, body, save, del) {
  $('#ov').innerHTML = `<div class="ov"><div class="sheet"><h2>${title}</h2>${body}<div class="btns">${del ? '<button class="btn g red" id="sd">Delete</button>' : ''}<button class="btn g" id="sx">Cancel</button><button class="btn" id="ss">Save</button></div></div></div>`;
  history.pushState({sheet: 1}, ''); sheetOpen = true;
  const close = closeOv;
  $('#sx').onclick = close;
  $('#ss').onclick = () => { if (save() !== false) close(); };
  if (del) $('#sd').onclick = () => {
    const b = $('#sd');
    if (b.dataset.c) { del(); close(); } else { b.dataset.c = 1; b.textContent = 'Tap again to delete'; }
  };
}

function taskSheet(t) {
  const ids = Object.keys(people).sort(), vis = ['Shared', ...ids.map(u => 'Personal – ' + nameOf(u))];
  const cur = t && t.visibility === 'personal' ? 'Personal – ' + nameOf(t.owner || t.createdBy) : 'Shared';
  const o = (a, s) => a.map(x => `<option ${x === s ? 'selected' : ''}>${x}</option>`).join('');
  const REP = ['No repeat', 'Daily', 'Weekly', 'Monthly', 'Custom'];
  const body = `<label class="mu">Title</label><input id="f-t" value="${esc(t && t.title)}"><label class="mu">Note</label><textarea id="f-n" rows="2">${esc(t && t.note)}</textarea><label class="mu">Who is responsible</label><select id="f-a"><option value="">Anyone</option>${ids.map(u => `<option value="${u}" ${t && t.assignee === u ? 'selected' : ''}>${esc(nameOf(u))}</option>`).join('')}</select><label class="mu">Due date</label><input id="f-d" type="date" value="${esc(t && t.due)}"><label class="mu">Priority</label><select id="f-p"><option value="0">Normal</option><option value="1" ${t && t.priority ? 'selected' : ''}>High ❗</option></select><label class="mu">Repeat</label><select id="f-r">${o(REP, t && t.repeat)}</select><label class="mu">If Custom: repeat every … days</label><input id="f-e" type="number" inputmode="numeric" value="${t && t.every ? t.every : ''}"><label class="mu">Category</label><select id="f-c">${o(TCATS, t && t.category)}</select><label class="mu">Shared or personal</label><select id="f-v">${o(vis, cur)}</select><label class="mu">Status</label><select id="f-s">${o(['Active', 'Archived'], t && t.archived ? 'Archived' : 'Active')}</select>`;
  sheet(t ? 'Edit task' : 'New task', body, () => {
    const title = $('#f-t').value.trim();
    if (!title) { toast('Please add a title'); return false; }
    const v = $('#f-v').value, owner = ids.find(u => 'Personal – ' + nameOf(u) === v) || '';
    const data = {title, note: $('#f-n').value.trim(), assignee: $('#f-a').value, due: $('#f-d').value, priority: $('#f-p').value === '1', repeat: $('#f-r').value, every: parseInt($('#f-e').value) || 1, category: $('#f-c').value, visibility: owner ? 'personal' : 'shared', owner, archived: $('#f-s').value === 'Archived', updatedBy: user.uid, updatedAt: serverTimestamp()};
    if (t) updateDoc(taskRef(t.id), data).catch(console.error);
    else addDoc(collection(db, 'household', 'main', 'tasks'), {...data, done: false, createdBy: user.uid, createdAt: serverTimestamp()}).catch(console.error);
  }, t && (() => deleteDoc(taskRef(t.id)).catch(console.error)));
}

// Search everything: the box and its results live in their own pop-up so typing is never interrupted
function searchSheet() {
  $('#ov').innerHTML = `<div class="ov" style="align-items:flex-start"><div class="sheet" style="border-radius:0 0 26px 26px;max-height:92dvh"><input id="s-q" placeholder="Search everything" style="margin-top:0"><div id="s-r"><p class="mu">Search tasks, bills, expenses, events, notes, recipes, pets and more.</p></div><div class="btns"><button class="btn g" data-a="closeov">Close</button></div></div></div>`;
  history.pushState({sheet: 1}, ''); sheetOpen = true;
  const inp = $('#s-q');
  inp.oninput = () => {
    const q = inp.value.trim().toLowerCase();
    if (q.length < 2) { $('#s-r').innerHTML = '<p class="mu">Type at least 2 letters.</p>'; return; }
    const res = [...tasks.filter(t => (t.title + ' ' + (t.note || '')).toLowerCase().includes(q)).map(t => ({ic: '✅', text: t.title, sub: 'Task', go: 'tab:tasks'})), ...M.search(q), ...R.search(q), ...C.search(q), ...PT.search(q), ...RC.search(q), ...X.search(q), ...MM.search(q), ...SK.search(q), ...VH.search(q)].slice(0, 30);
    $('#s-r').innerHTML = res.map(x => `<div class="row" data-a="gosearch" data-v="${x.go}"><span class="ic">${x.ic}</span><div class="grow"><b>${esc(x.text)}</b><span class="mu">${esc(x.sub)}</span></div></div>`).join('') || '<p class="mu">Nothing found.</p>';
  };
  inp.focus();
}

function summaryData() {
  const wk = Date.now() / 1000 - 7 * 86400, l7 = ymd(new Date(Date.now() + 7 * 864e5)), l30 = ymd(new Date(Date.now() + 30 * 864e5));
  return {
    done: Object.keys(people).sort().map(u => ({name: nameOf(u), n: tasks.filter(x => x.done && x.doneBy === u && x.doneAt && x.doneAt.seconds > wk).length})),
    events: C.upcoming().filter(x => x.d <= l7),
    pets: PT.upcoming().filter(x => x.d <= l7),
    important: C.upcoming().filter(x => (x.cat === 'Birthday' || x.cat === 'Anniversary') && x.d <= l30),
    money: M.stats(), stock: R.stats()
  };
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
    tab: () => nav(v, ''),
    sub: () => nav(tab, v),
    tcat: () => { tcat = v; draw(); },
    tdate: () => { tdate = v; draw(); },
    archdone: () => tasks.filter(x => x.done && !x.archived).forEach(x => updateDoc(taskRef(x.id), {archived: true}).catch(console.error)),
    nudge: () => {
      const t = tasks.find(x => x.id === v); if (!t || !t.assignee) return;
      addDoc(collection(db, 'household', 'main', 'nudges'), {to: t.assignee, from: user.uid, taskId: t.id, title: t.title, seen: false, at: serverTimestamp()}).catch(console.error);
      toast('👋 Wave sent to ' + nameOf(t.assignee));
    },
    nseen: () => updateDoc(doc(db, 'household', 'main', 'nudges', v), {seen: true}).catch(console.error),
    qlog: () => PT.hasPets() ? PT.actions.plog() : toast('Add a pet first (More → Pets)'),
    search: searchSheet,
    closeov: () => closeOv(),
    gosearch: () => { const [k, id] = v.split(':'); sheetOpen = false; $('#ov').innerHTML = ''; if (k === 'tab') nav(id, ''); else nav(tab, id); },
    myphoto: () => pickPhoto(p => setDoc(doc(db, 'people', user.uid), {photo: p}, {merge: true}).then(() => toast('Photo saved ✓')).catch(console.error)),
    theme: () => { theme = v.toLowerCase(); try { localStorage.setItem('rk-theme', theme); } catch (e) {} applyTheme(); draw(); },
    flt: () => { filt = v; draw(); },
    grp: () => { open[v] = !open[v]; draw(); },
    tog: () => {
      const t = tasks.find(x => x.id === v); if (!t) return;
      // Unticking just reopens the task
      if (t.done) { updateDoc(taskRef(v), {done: false, updatedBy: user.uid, updatedAt: serverTimestamp()}).catch(console.error); return; }
      // Ticking asks who actually did it
      const ids = Object.keys(people).sort();
      sheet('Who did it?', `<label class="mu">${esc(t.title)}</label><select id="f-w">${ids.map(u => `<option value="${u}" ${u === (t.assignee || user.uid) ? 'selected' : ''}>${esc(nameOf(u))}</option>`).join('')}</select>`, () => {
        const who = $('#f-w').value, again = repeats(t) && !t.spawned && t.due;
        updateDoc(taskRef(v), {done: true, doneBy: who, doneAt: serverTimestamp(), updatedBy: user.uid, updatedAt: serverTimestamp(), ...(again ? {spawned: true} : {})}).catch(console.error);
        if (again) addDoc(collection(db, 'household', 'main', 'tasks'), {title: t.title, note: t.note || '', assignee: t.assignee || '', due: nextDue(t.due, t), priority: !!t.priority, category: t.category || 'Home', visibility: t.visibility || 'shared', owner: t.owner || '', repeat: t.repeat, every: t.every || 1, archived: false, done: false, createdBy: t.createdBy || user.uid, createdAt: serverTimestamp(), updatedBy: user.uid, updatedAt: serverTimestamp()}).catch(console.error);
      });
    },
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
    ...MM.actions,
    ...SK.actions,
    ...MD.actions,
    ...VH.actions,
    ...BK.actions,
    ...NF.actions
  }[a];
  if (act && (M.actions[a] || R.actions[a] || C.actions[a] || PT.actions[a] || PR.actions[a] || RC.actions[a] || X.actions[a] || MM.actions[a] || SK.actions[a] || MD.actions[a] || VH.actions[a] || BK.actions[a] || NF.actions[a])) return act(v);
  if (act) act();
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
