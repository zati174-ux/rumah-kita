// skincare.js - Skincare, hair care and body care routines for Rumah Kita (version 2.2)
import {collection, doc, addDoc, updateDoc, setDoc, deleteDoc, onSnapshot, query, where, serverTimestamp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const AREAS = ['Skin', 'Hair', 'Body'];
const TYPES = {
  Skin: ['Cleanser', 'Oil cleanser', 'Toner', 'Essence', 'Serum', 'Treatment', 'Eye cream', 'Moisturiser', 'Sunscreen', 'Mask', 'Exfoliant', 'Lip care', 'Other'],
  Hair: ['Shampoo', 'Conditioner', 'Hair mask', 'Scalp treatment', 'Hair oil', 'Serum', 'Leave-in', 'Heat protectant', 'Styling', 'Other'],
  Body: ['Body wash', 'Scrub', 'Lotion / moisturiser', 'Body oil', 'Deodorant', 'Sunscreen', 'Hand cream', 'Foot care', 'Other']
};
const CAT = {Skin: 'Skincare', Hair: 'Hair care', Body: 'Body care'};   // inventory and shopping category
const AICO = {Skin: '🧴', Hair: '💇', Body: '🛁'};
const DN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SHOW = [1, 2, 3, 4, 5, 6, 0];          // week shown Monday first
const RED = 'background:rgba(217,83,79,.14);color:#d9534f';
const $ = s => document.querySelector(s);

export function initSkincare(c) {
  let steps = [], inv = [], shop = [], logs = [], who = '', routine = 'Day', area = 'Skin';
  const col = n => collection(c.db, 'household', 'main', n);
  const dref = (n, id) => doc(c.db, 'household', 'main', n, id);
  const err = e => console.error(e);
  const uid = () => c.user().uid;
  const today = () => c.ymd(new Date());
  const opt = (a, s) => a.map(x => `<option ${x === s ? 'selected' : ''}>${x}</option>`).join('');
  const partner = () => Object.keys(c.people()).find(u => u !== uid()) || '';
  const viewId = () => (who === 'other' && partner()) || uid();
  const areaOf = s => s.area || 'Skin';
  const stepsOf = (u, r, a = area) => steps.filter(s => s.owner === u && s.routine === r && areaOf(s) === a).sort((x, y) => (x.order || 0) - (y.order || 0));
  const daysOf = s => s.days && s.days.length ? s.days : [0, 1, 2, 3, 4, 5, 6];
  const activeToday = s => daysOf(s).includes(new Date().getDay());
  const daysLabel = s => daysOf(s).length === 7 ? '' : SHOW.filter(d => daysOf(s).includes(d)).map(d => DN[d]).join(', ');
  const doneToday = s => logs.some(l => l.stepId === s.id);
  const stockOf = name => inv.find(i => i.name.toLowerCase() === String(name || '').trim().toLowerCase());

  function status(s) {
    const i = stockOf(s.product);
    if (!i) return 'none';
    const d = i.expiry ? Math.round((new Date(i.expiry + 'T00:00') - new Date(today() + 'T00:00')) / 864e5) : null;
    if (d !== null && d < 0) return 'expired';
    if ((+i.low > 0 && +i.qty <= +i.low) || +i.qty <= 0) return 'low';
    return 'ok';
  }
  function addToInventory(name, a) {
    if (!name || stockOf(name)) return;
    addDoc(col('inventory'), {name, category: CAT[a], location: CAT[a], qty: 1, unit: 'pcs', expiry: '', purchased: today(), low: 0, note: '', history: [{d: today(), by: uid(), t: 'added from my routine'}], createdBy: uid(), createdAt: serverTimestamp()}).catch(err);
  }
  function addToShopping(name, a) {
    if (shop.find(s => !s.done && s.source !== 'recipe' && s.name.toLowerCase() === name.toLowerCase())) { c.toast('Already on your list ✓'); return; }
    addDoc(col('shopping'), {name, category: CAT[a], qty: 1, unit: 'pcs', note: '', link: '', source: 'manual', done: false, addedBy: uid(), createdAt: serverTimestamp()}).catch(err);
    c.toast('Added to your shopping list ✓');
  }

  // ----- form -----
  function stepForm(s) {
    const a = s ? areaOf(s) : area;
    const v = s || {step: TYPES[a][0], routine, product: '', note: ''};
    const on = s ? daysOf(s) : [0, 1, 2, 3, 4, 5, 6];
    c.sheet(s ? 'Edit step' : `New ${a.toLowerCase()} care step`, `<label class="mu">Step</label><select id="k-s">${opt(TYPES[a], v.step)}</select><label class="mu">Product name</label><input id="k-p" value="${c.esc(v.product)}" placeholder="e.g. Gentle foaming cleanser"><label class="mu">Routine</label><select id="k-r">${opt(['Day', 'Night'], v.routine)}</select><label class="mu">Active days (tick the days you use it)</label><div style="display:flex;flex-wrap:wrap;gap:6px 14px;margin:6px 0 12px">${SHOW.map(d => `<label style="display:inline-flex;align-items:center;gap:4px"><input type="checkbox" class="kd" value="${d}" ${on.includes(d) ? 'checked' : ''} style="width:auto;margin:0">${DN[d]}</label>`).join('')}</div><label class="mu">Notes (optional)</label><input id="k-n" value="${c.esc(v.note)}" placeholder="e.g. leave on for 3 minutes">${s ? '' : '<label class="mu">Add the product to Inventory?</label><select id="k-i"><option>Yes</option><option>No</option></select>'}`, () => {
      const product = $('#k-p').value.trim(), days = [...document.querySelectorAll('.sheet .kd:checked')].map(x => +x.value);
      if (!product) { c.toast('Please add the product name'); return false; }
      if (!days.length) { c.toast('Please tick at least one day'); return false; }
      const data = {area: a, step: $('#k-s').value, product, routine: $('#k-r').value, days, note: $('#k-n').value.trim(), updatedBy: uid(), updatedAt: serverTimestamp()};
      if (s) updateDoc(dref('skincare', s.id), data).catch(err);
      else {
        const order = Math.max(0, ...stepsOf(uid(), data.routine, a).map(x => x.order || 0)) + 1;
        addDoc(col('skincare'), {...data, owner: uid(), order, createdAt: serverTimestamp()}).catch(err);
        if ($('#k-i') && $('#k-i').value === 'Yes') addToInventory(product, a);
      }
    }, s && (() => deleteDoc(dref('skincare', s.id)).catch(err)));
  }
  function move(id, d) {
    const s = steps.find(x => x.id === id); if (!s) return;
    const list = stepsOf(s.owner, s.routine, areaOf(s)), i = list.findIndex(x => x.id === id), j = i + d;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    list.forEach((x, k) => { if (x.order !== k + 1) updateDoc(dref('skincare', x.id), {order: k + 1}).catch(err); });
  }

  // ----- screens -----
  function row(s, k, mine) {
    const st = status(s), act = activeToday(s), done = doneToday(s);
    const tag = st === 'ok' ? '<span class="tag">✓ in stock</span>' : st === 'none' ? (mine ? `<button class="tag p" style="border:0" data-a="skinv" data-v="${s.id}">+ Inventory</button>` : '<span class="tag p">Not in inventory</span>') : (mine ? `<button class="tag" style="border:0;${RED}" data-a="sksl" data-v="${s.id}">${st === 'low' ? 'Low' : 'Expired'} · + Shopping</button>` : `<span class="tag" style="${RED}">${st === 'low' ? 'Low' : 'Expired'}</span>`);
    const lead = mine && act ? `<button class="chk ${done ? 'on' : ''}" data-a="skdone" data-v="${s.id}">${done ? '✓' : ''}</button>` : `<span class="ic" style="opacity:.5">${k + 1}</span>`;
    return `<div class="row ${done ? 'done' : ''}">${lead}<div class="grow" ${mine ? `data-a="skedit" data-v="${s.id}"` : ''}><b>${c.esc(s.step)} · ${c.esc(s.product)}</b><span class="mu">${c.meta([daysLabel(s), !act && 'not today', s.note && c.esc(s.note)])}</span><br>${tag}</div>${mine ? `<span style="display:flex;flex-direction:column;gap:4px"><button class="qb" data-a="skup" data-v="${s.id}">↑</button><button class="qb" data-a="skdn" data-v="${s.id}">↓</button></span>` : ''}</div>`;
  }
  return {
    view() {
      const vid = viewId(), mine = vid === uid(), other = partner();
      const names = [c.nameOf(uid()), ...(other ? [c.nameOf(other)] : [])];
      const L = stepsOf(vid, routine), todayN = L.filter(activeToday), doneN = todayN.filter(doneToday).length;
      return `<h1>Self care</h1>${c.pills(names, mine ? names[0] : names[1], 'skwho')}${c.pills(AREAS.map(a => a), area, 'skarea')}${c.pills(['Day', 'Night'], routine, 'skrt')}<div class="card"><h2 style="margin:0">${AICO[area]} ${area} care · ${routine === 'Day' ? '☀️ Day' : '🌙 Night'}</h2><span class="mu">${L.length} step${L.length === 1 ? '' : 's'}${mine && todayN.length ? ` · ${doneN} of ${todayN.length} done today` : ''}</span>${L.map((s, k) => row(s, k, mine)).join('') || `<p class="mu">${mine ? 'No steps yet. Tap + Step to build this routine.' : 'No steps added yet.'}</p>`}</div><p class="mu">Tick each step as you do it. Products you add also go into <b>Restock → Inventory</b>, so you get low-stock and expiry warnings.</p>`;
    },
    fab: () => viewId() === uid() ? '<button class="btn fab" data-a="sknew">+ Step</button>' : '',
    homeCard() {
      const sec = (r, a) => { const L = stepsOf(uid(), r, a).filter(activeToday); return L.length ? `<p class="mu" style="margin:8px 0 0"><b>${AICO[a]} ${a} · ${r === 'Day' ? '☀️ Day' : '🌙 Night'}</b></p>` + L.map(s => `<div class="row ${doneToday(s) ? 'done' : ''}"><button class="chk ${doneToday(s) ? 'on' : ''}" data-a="skdone" data-v="${s.id}">${doneToday(s) ? '✓' : ''}</button><div class="grow" data-a="sub" data-v="skincare"><b>${c.esc(s.step)}</b><span class="mu">${c.esc(s.product)}</span></div></div>`).join('') : ''; };
      const out = AREAS.map(a => sec('Day', a) + sec('Night', a)).join('');
      return out ? `<div class="card"><h2>Self care today</h2>${out}</div>` : '';
    },
    search(q) {
      const h = s => String(s || '').toLowerCase().includes(q);
      return steps.filter(s => h(s.product) || h(s.step)).map(s => ({ic: AICO[areaOf(s)], text: s.product, sub: areaOf(s) + ' care · ' + s.step + ' · ' + c.nameOf(s.owner), go: 'sub:skincare'}));
    },
    subscribe(u) {
      const f = (q, set) => u.push(onSnapshot(q, s => { set(s.docs.map(d => ({id: d.id, ...d.data()}))); c.redraw(); }, err));
      f(col('skincare'), x => { steps = x; });
      f(col('inventory'), x => { inv = x; });
      f(col('shopping'), x => { shop = x; });
      f(query(col('skincareLog'), where('date', '==', today())), x => { logs = x.filter(l => l.owner === uid()); });
    },
    reset() { steps = []; inv = []; shop = []; logs = []; who = ''; },
    actions: {
      skwho: v => { who = v === c.nameOf(uid()) ? '' : 'other'; c.redraw(); },
      skarea: v => { area = v; c.redraw(); },
      skrt: v => { routine = v; c.redraw(); },
      sknew: () => stepForm(),
      skedit: id => stepForm(steps.find(x => x.id === id)),
      skup: id => move(id, -1),
      skdn: id => move(id, 1),
      skinv: id => { const s = steps.find(x => x.id === id); if (s) { addToInventory(s.product, areaOf(s)); c.toast('Added to your inventory ✓'); } },
      sksl: id => { const s = steps.find(x => x.id === id); if (s) addToShopping(s.product, areaOf(s)); },
      skdone: id => {
        const lid = `${uid()}_${today()}_${id}`;
        if (logs.some(l => l.stepId === id)) deleteDoc(dref('skincareLog', lid)).catch(err);
        else setDoc(dref('skincareLog', lid), {owner: uid(), date: today(), stepId: id, at: serverTimestamp()}).catch(err);
      }
    }
  };
}
