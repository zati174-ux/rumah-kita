// extras.js - Wishlist, Savings, Notes and Household for Rumah Kita (added in version 1.1)
import {collection, doc, addDoc, updateDoc, deleteDoc, onSnapshot, serverTimestamp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const WC = ['Travel', 'Food', 'Shopping', 'Plans', 'Experiences', 'Other'];
const NC = ['Home', 'Ideas', 'Gifts', 'Lists', 'Other'];
const HT = {'Cleaning schedule': '🧹', 'Appliance maintenance': '🔧', 'Warranty / purchase': '🧾', 'Home maintenance reminder': '🏠', 'Important contact': '📞', 'Emergency contact': '🚨', 'Home expense': '💸', 'Shared note': '📝'};
const DATED = ['Appliance maintenance', 'Warranty / purchase', 'Home maintenance reminder'];
const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const RED = 'color:#d9534f;font-weight:700';
const $ = s => document.querySelector(s);
const pc = (a, b) => b > 0 ? Math.min(100, Math.round(a / b * 100)) : 0;
const rm = n => 'RM ' + (+n || 0).toLocaleString('en-US', {maximumFractionDigits: 2});
const site = u => { try { return new URL(/^https?:/.test(u) ? u : 'https://' + u).hostname.replace('www.', ''); } catch (e) { return u; } };
const href = u => /^https?:/.test(u) ? u : 'https://' + u;

export function initExtras(c) {
  let wishes = [], goals = [], contribs = [], notes = [], items = [];
  let wc = 'All', wp = 'Anyone', ws = 'Newest', nf = 'All';
  const col = n => collection(c.db, 'household', 'main', n);
  const dref = (n, id) => doc(c.db, 'household', 'main', n, id);
  const err = e => console.error(e);
  const uid = () => c.user().uid;
  const ids = () => Object.keys(c.people()).sort();
  const today = () => c.ymd(new Date());
  const dmy = d => { if (!d) return ''; const x = new Date(d + 'T00:00'); return x.getDate() + ' ' + MN[x.getMonth()]; };
  const opt = (a, s) => a.map(x => `<option ${x === s ? 'selected' : ''}>${x}</option>`).join('');
  const stamp = () => ({updatedBy: uid(), updatedAt: serverTimestamp()});
  const tag = (t, p) => `<span class="tag ${p ? 'p' : ''}">${t}</span>`;

  // Shared, or personal for either of you (a label: both of you can see everything here)
  const visOpts = () => ['Shared', ...ids().map(u => 'Personal – ' + c.nameOf(u))];
  const visVal = r => r && r.visibility === 'personal' ? 'Personal – ' + c.nameOf(r.owner || r.createdBy) : 'Shared';
  const visParse = label => { const u = ids().find(x => 'Personal – ' + c.nameOf(x) === label); return u ? {visibility: 'personal', owner: u} : {visibility: 'shared', owner: ''}; };
  const visTxt = r => r.visibility === 'personal' ? 'Personal · ' + c.nameOf(r.owner || r.createdBy) : 'Shared';

  const F = (fields, v = {}) => fields.map(([k, l, t, o]) => `<label class="mu">${l}</label>` + (t === 'sel' ? `<select id="p-${k}">${opt(o, v[k])}</select>` : t === 'area' ? `<textarea id="p-${k}" rows="${k === 'body' ? 5 : 2}">${c.esc(v[k])}</textarea>` : `<input id="p-${k}" type="${t || 'text'}" ${t === 'number' ? 'inputmode="decimal" step="any"' : ''} value="${c.esc(v[k])}">`)).join('');
  const read = fields => Object.fromEntries(fields.map(([k, , t]) => [k, t === 'number' ? (parseFloat($('#p-' + k).value) || 0) : $('#p-' + k).value.trim()]));
  function form(title, fields, v, required, save, del) {
    c.sheet(title, F(fields, v), () => {
      const d = read(fields);
      if (!d[required]) { c.toast('Please fill in the first field'); return false; }
      save(d);
    }, del);
  }
  const put = (name, r, d) => r ? updateDoc(dref(name, r.id), {...d, ...stamp()}).catch(err) : addDoc(col(name), {...d, createdBy: uid(), createdAt: serverTimestamp()}).catch(err);
  const rm_ = (name, r) => r && (() => deleteDoc(dref(name, r.id)).catch(err));
  const byId = (a, id) => a.find(x => x.id === id);

  // ----- Wishlist -----
  function wishForm(w) {
    const F1 = [['title', 'Wish'], ['category', 'Category', 'sel', WC], ['note', 'Note'], ['link', 'Link (optional)', 'url'], ['cost', 'Estimated cost (RM)', 'number'], ['vis', 'Shared or personal', 'sel', visOpts()], ['status', 'Status', 'sel', ['Not done', 'Done']]];
    form(w ? 'Edit wish' : 'New wish', F1, w ? {...w, vis: visVal(w), status: w.done ? 'Done' : 'Not done'} : {category: 'Travel', vis: 'Shared'}, 'title', d => put('wishes', w, {title: d.title, category: d.category, note: d.note, link: d.link, cost: d.cost, ...visParse(d.vis), done: d.status === 'Done', ...(w ? {} : {addedBy: uid()})}), rm_('wishes', w));
  }
  function wishView() {
    const L = wishes.filter(w => (wc === 'All' || w.category === wc) && (wp === 'Anyone' || c.nameOf(w.addedBy) === wp));
    if (ws === 'Cost') L.sort((a, b) => (b.cost || 0) - (a.cost || 0));
    else if (ws === 'A–Z') L.sort((a, b) => a.title.localeCompare(b.title));
    else L.sort((a, b) => (b.createdAt ? b.createdAt.seconds : 9e9) - (a.createdAt ? a.createdAt.seconds : 9e9));
    const names = ids().map(u => c.nameOf(u));
    return `<h1>Wishlist</h1>${c.pills(['All', ...WC], wc, 'xwc')}${c.pills(['Anyone', ...names], wp, 'xwp')}${c.pills(['Newest', 'Cost', 'A–Z'], ws, 'xws')}<div class="card">${L.map(w => `<div class="row ${w.done ? 'done' : ''}"><button class="chk ${w.done ? 'on' : ''}" data-a="xwd" data-v="${w.id}">${w.done ? '✓' : ''}</button><div class="grow" data-a="xwe" data-v="${w.id}"><b>${c.esc(w.title)}</b><span class="mu">${c.meta([w.category, w.cost ? rm(w.cost) : '', 'added by ' + c.nameOf(w.addedBy), visTxt(w), w.note && c.esc(w.note)])}</span></div>${w.link ? `<a class="tag p" href="${c.esc(href(w.link))}" target="_blank" rel="noopener">🔗 ${c.esc(site(w.link))}</a>` : ''}</div>`).join('') || '<p class="mu">Nothing here yet. Tap + Wish.</p>'}</div>`;
  }

  // ----- Savings -----
  const savedOf = g => (+g.saved || 0) + contribs.filter(x => x.goalId === g.id).reduce((s, x) => s + (+x.amount || 0), 0);
  function goalForm(g) {
    form(g ? 'Edit goal' : 'New savings goal', [['name', 'Goal name'], ['target', 'Target amount (RM)', 'number'], ['targetDate', 'Target date (optional)', 'date'], ['saved', 'Already saved before using the app (RM)', 'number'], ['note', 'Notes']], g || {}, 'name', d => put('goals', g, d), rm_('goals', g));
  }
  function contribForm(goalId, x) {
    const g = byId(goals, goalId || (x && x.goalId));
    form(x ? 'Edit contribution' : 'Add to ' + (g ? g.name : 'goal'), [['amount', 'Amount (RM)', 'number'], ['date', 'Date', 'date'], ['who', 'Who contributed', 'sel', ids().map(u => c.nameOf(u))], ['note', 'Note']], x ? {...x, who: c.nameOf(x.by)} : {date: today(), who: c.nameOf(uid())}, 'amount', d => put('contributions', x, {goalId: g.id, amount: d.amount, date: d.date || today(), by: ids().find(u => c.nameOf(u) === d.who) || uid(), note: d.note}), rm_('contributions', x));
  }
  function savView() {
    const T = goals.reduce((s, g) => s + (+g.target || 0), 0), A = goals.reduce((s, g) => s + savedOf(g), 0);
    const per = ids().map(u => c.nameOf(u) + ' ' + rm(contribs.filter(x => x.by === u).reduce((s, x) => s + (+x.amount || 0), 0))).join(' · ');
    const cards = goals.map(g => {
      const s = savedOf(g), L = contribs.filter(x => x.goalId === g.id).sort((a, b) => a.date < b.date ? 1 : -1);
      return `<div class="card"><div class="top" style="display:flex;justify-content:space-between"><h2>${c.esc(g.name)}</h2><b>${pc(s, g.target)}%</b></div><div class="bar"><i style="width:${pc(s, g.target)}%"></i></div><span class="mu">${c.meta([rm(s) + ' of ' + rm(g.target), g.targetDate && 'by ' + g.targetDate, g.target > s && rm(g.target - s) + ' to go', g.note && c.esc(g.note)])}</span>${L.slice(0, 3).map(x => `<div class="row"><span class="ic">💰</span><div class="grow" data-a="xce" data-v="${x.id}"><b>${rm(x.amount)}</b><span class="mu">${c.meta([dmy(x.date), c.nameOf(x.by) + ' contributed', x.note && c.esc(x.note)])}</span></div></div>`).join('')}<div class="pills" style="padding:8px 0 0"><button class="pill on" data-a="xgc" data-v="${g.id}">+ Contribution</button><button class="pill" data-a="xge" data-v="${g.id}">Edit goal</button></div></div>`;
    }).join('');
    return `<h1>Savings</h1><div class="card"><b>Overall: ${rm(A)} of ${rm(T)}</b><div class="bar"><i style="width:${pc(A, T)}%"></i></div><span class="mu">${pc(A, T)}% · contributions: ${per}</span></div>${cards || '<div class="card"><p class="mu">No goals yet. Tap + Goal.</p></div>'}`;
  }

  // ----- Notes -----
  function noteForm(n) {
    const fields = [['title', 'Title'], ['kind', 'Type', 'sel', ['Note', 'Checklist']], ['body', 'Text, or checklist items (one per line)', 'area'], ['category', 'Category', 'sel', NC], ['vis', 'Shared or personal', 'sel', visOpts()], ['pin', 'Pin to the top', 'sel', ['No', 'Yes']], ['status', 'Status', 'sel', ['Active', 'Archived']]];
    const v = n ? {...n, body: n.kind === 'Checklist' ? (n.items || []).map(i => i.t).join('\n') : n.body, vis: visVal(n), pin: n.pinned ? 'Yes' : 'No', status: n.archived ? 'Archived' : 'Active'} : {kind: 'Note', category: 'Home', vis: 'Shared', pin: 'No', status: 'Active'};
    form(n ? 'Edit note' : 'New note', fields, v, 'title', d => {
      const data = {title: d.title, kind: d.kind, category: d.category, pinned: d.pin === 'Yes', archived: d.status === 'Archived', ...visParse(d.vis)};
      if (d.kind === 'Checklist') { const old = (n && n.items) || []; data.items = d.body.split('\n').map(t => t.trim()).filter(Boolean).map(t => ({t, d: !!(old.find(o => o.t === t) || {}).d})); data.body = ''; }
      else { data.body = d.body; data.items = []; }
      put('notes', n, data);
    }, rm_('notes', n));
  }
  function noteView() {
    const L = notes.filter(n => nf === 'Archived' ? n.archived : !n.archived && (nf === 'All' || (nf === 'Pinned' ? n.pinned : nf === 'Personal' ? n.visibility === 'personal' : n.kind === 'Checklist'))).sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
    return `<h1>Notes</h1>${c.pills(['All', 'Pinned', 'Personal', 'Checklist', 'Archived'], nf, 'xnf')}${L.map(n => `<div class="card"><div style="display:flex;justify-content:space-between;gap:8px"><div class="grow" data-a="xne" data-v="${n.id}"><b>${n.pinned ? '📌 ' : ''}${c.esc(n.title)}</b><br><span class="mu">${c.meta([n.category, visTxt(n), 'by ' + c.nameOf(n.createdBy), 'edited by ' + c.nameOf(n.updatedBy || n.createdBy)])}</span></div>${n.archived ? '<span class="tag p">Archived</span>' : ''}</div>${n.kind === 'Checklist' ? (n.items || []).map((i, k) => `<div class="row ${i.d ? 'done' : ''}"><button class="chk ${i.d ? 'on' : ''}" data-a="xnc" data-v="${n.id}|${k}">${i.d ? '✓' : ''}</button><div class="grow"><b>${c.esc(i.t)}</b></div></div>`).join('') : n.body ? `<p style="margin:8px 0 0;white-space:pre-wrap">${c.esc(n.body)}</p>` : ''}</div>`).join('') || '<div class="card"><p class="mu">Nothing here. Tap + Note.</p></div>'}`;
  }

  // ----- Household -----
  function homeForm(h) {
    const who = ['Both', ...ids().map(u => c.nameOf(u))];
    const fields = [['type', 'Type', 'sel', Object.keys(HT)], ['title', 'Title'], ['date', 'Date or due (optional)', 'date'], ['who', 'Assigned to', 'sel', who], ['amount', 'Amount (RM), if any', 'number'], ['phone', 'Phone or link, if any'], ['note', 'Notes', 'area'], ['task', 'Also add to Tasks?', 'sel', ['No', 'Yes']]];
    form(h ? 'Edit household item' : 'Add to household', fields, h ? {...h, task: 'No'} : {type: 'Cleaning schedule', who: 'Both', task: 'No'}, 'title', d => {
      put('homeItems', h, {type: d.type, title: d.title, date: d.date, who: d.who, amount: d.amount, phone: d.phone, note: d.note});
      const as = ids().find(u => c.nameOf(u) === d.who) || '';
      if (d.task === 'Yes') addDoc(col('tasks'), {title: d.title, note: d.note, assignee: as, due: d.date, priority: false, done: false, createdBy: uid(), createdAt: serverTimestamp(), updatedBy: uid(), updatedAt: serverTimestamp()}).catch(err);
      if (d.type === 'Home expense' && d.amount > 0 && !h) addDoc(col('expenses'), {amount: d.amount, category: 'Household', date: d.date || today(), paidBy: uid(), shared: true, description: d.title, createdBy: uid(), createdAt: serverTimestamp()}).catch(err);
    }, rm_('homeItems', h));
  }
  function homeView() {
    const g = {};
    items.forEach(h => (g[h.type] = g[h.type] || []).push(h));
    return `<h1>Household</h1>${Object.keys(HT).filter(k => g[k]).map(k => `<div class="card"><h2>${k}</h2>${g[k].map(h => `<div class="row"><span class="ic">${HT[k]}</span><div class="grow" data-a="xhe" data-v="${h.id}"><b>${c.esc(h.title)}</b><span class="mu">${c.meta([h.date && (h.date.length === 10 ? dmy(h.date) : h.date), h.who && h.who !== 'Both' && h.who, h.amount ? rm(h.amount) : '', h.phone && c.esc(h.phone), h.note && c.esc(h.note)])}</span></div>${h.phone ? `<button class="tag p" style="border:0" data-a="xcp" data-v="${c.esc(h.phone)}">Copy</button>` : ''}</div>`).join('')}</div>`).join('') || '<div class="card"><p class="mu">Cleaning schedules, appliance and warranty records, contacts and home expenses go here. Tap + Add.</p></div>'}<p class="mu">Cleaning and maintenance items can also be added to Tasks when you create them.</p>`;
  }

  return {
    views: {wishlist: wishView, savings: savView, notes: noteView, household: homeView},
    fab(sub) {
      const a = {wishlist: ['xwn', '+ Wish'], savings: ['xgn', '+ Goal'], notes: ['xnn', '+ Note'], household: ['xhn', '+ Add']}[sub];
      return a ? `<button class="btn fab" data-a="${a[0]}">${a[1]}</button>` : '';
    },
    // dated household items (maintenance, warranty) for the Home "Coming up" card
    upcoming() {
      const lim = c.ymd(new Date(Date.now() + 180 * 864e5)), t = today();
      return items.filter(h => DATED.includes(h.type) && h.date && h.date.length === 10 && h.date <= lim).map(h => ({d: h.date, t: '', ic: HT[h.type], text: h.title, sub: h.type, over: h.date < t}));
    },
    search(q) {
      const h = s => String(s || '').toLowerCase().includes(q);
      return [...wishes.filter(w => h(w.title)).map(w => ({ic: '🌟', text: w.title, sub: 'Wishlist', go: 'sub:wishlist'})), ...goals.filter(g => h(g.name)).map(g => ({ic: '🎯', text: g.name, sub: 'Savings goal', go: 'sub:savings'})), ...notes.filter(n => h(n.title) || h(n.body) || (n.items || []).some(i => h(i.t))).map(n => ({ic: '📝', text: n.title, sub: 'Note', go: 'sub:notes'})), ...items.filter(i => h(i.title) || h(i.note)).map(i => ({ic: HT[i.type] || '🏡', text: i.title, sub: 'Household · ' + i.type, go: 'sub:household'}))];
    },
    subscribe(u) {
      const f = (n, set) => u.push(onSnapshot(col(n), s => { set(s.docs.map(d => ({id: d.id, ...d.data()}))); c.redraw(); }, err));
      f('wishes', x => { wishes = x; });
      f('goals', x => { goals = x; });
      f('contributions', x => { contribs = x; });
      f('notes', x => { notes = x; });
      f('homeItems', x => { items = x; });
    },
    reset() { wishes = []; goals = []; contribs = []; notes = []; items = []; },
    actions: {
      xwc: v => { wc = v; c.redraw(); }, xwp: v => { wp = v; c.redraw(); }, xws: v => { ws = v; c.redraw(); },
      xwn: () => wishForm(), xwe: id => wishForm(byId(wishes, id)),
      xwd: id => { const w = byId(wishes, id); if (w) updateDoc(dref('wishes', id), {done: !w.done, ...stamp()}).catch(err); },
      xgn: () => goalForm(), xge: id => goalForm(byId(goals, id)), xgc: id => contribForm(id), xce: id => contribForm(null, byId(contribs, id)),
      xnf: v => { nf = v; c.redraw(); }, xnn: () => noteForm(), xne: id => noteForm(byId(notes, id)),
      xnp: id => { const n = byId(notes, id); if (n) updateDoc(dref('notes', id), {pinned: !n.pinned}).catch(err); },
      xna: id => { const n = byId(notes, id); if (n) updateDoc(dref('notes', id), {archived: !n.archived}).catch(err); },
      xnc: v => { const [id, k] = v.split('|'), n = byId(notes, id); if (!n) return; const it = (n.items || []).map((x, i) => i === +k ? {...x, d: !x.d} : x); updateDoc(dref('notes', id), {items: it, ...stamp()}).catch(err); },
      xhn: () => homeForm(), xhe: id => homeForm(byId(items, id)),
      xcp: v => { navigator.clipboard && navigator.clipboard.writeText(v).then(() => c.toast('Copied ✓')).catch(() => c.toast('Could not copy')); }
    }
  };
}
