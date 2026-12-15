// skincare.js - Daily skincare routines for Rumah Kita (added in version 1.9)
import {collection, doc, addDoc, updateDoc, setDoc, deleteDoc, onSnapshot, query, where, serverTimestamp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const TYPES = ['Cleanser', 'Oil cleanser', 'Toner', 'Essence', 'Serum', 'Treatment', 'Eye cream', 'Moisturiser', 'Sunscreen', 'Mask', 'Exfoliant', 'Lip care', 'Other'];
const FREQ = ['Every day', 'Every other day', '2–3 times a week', 'Once a week', 'When needed'];
const RED = 'background:rgba(217,83,79,.14);color:#d9534f';
const $ = s => document.querySelector(s);

export function initSkincare(c) {
  let steps = [], inv = [], shop = [], logs = [], who = '', routine = 'Day';
  const col = n => collection(c.db, 'household', 'main', n);
  const dref = (n, id) => doc(c.db, 'household', 'main', n, id);
  const err = e => console.error(e);
  const uid = () => c.user().uid;
  const today = () => c.ymd(new Date());
  const opt = (a, s) => a.map(x => `<option ${x === s ? 'selected' : ''}>${x}</option>`).join('');
  const partner = () => Object.keys(c.people()).find(u => u !== uid()) || '';
  const viewId = () => (who === 'other' && partner()) || uid();
  const stepsOf = (u, r) => steps.filter(s => s.owner === u && s.routine === r).sort((a, b) => (a.order || 0) - (b.order || 0));
  const stockOf = name => inv.find(i => i.name.toLowerCase() === String(name || '').trim().toLowerCase());
  const doneToday = (u, r) => logs.some(l => l.owner === u && l.routine === r);

  // Is the product in the inventory, and is it fine?
  function status(s) {
    const i = stockOf(s.product);
    if (!i) return 'none';
    const d = i.expiry ? Math.round((new Date(i.expiry + 'T00:00') - new Date(today() + 'T00:00')) / 864e5) : null;
    if (d !== null && d < 0) return 'expired';
    if ((+i.low > 0 && +i.qty <= +i.low) || +i.qty <= 0) return 'low';
    return 'ok';
  }
  function addToInventory(name) {
    if (!name || stockOf(name)) return;
    addDoc(col('inventory'), {name, category: 'Skincare', location: 'Skincare', qty: 1, unit: 'pcs', expiry: '', purchased: today(), low: 0, note: '', history: [{d: today(), by: uid(), t: 'added from skincare routine'}], createdBy: uid(), createdAt: serverTimestamp()}).catch(err);
  }
  function addToShopping(name) {
    if (shop.find(s => !s.done && s.source !== 'recipe' && s.name.toLowerCase() === name.toLowerCase())) { c.toast('Already on your list ✓'); return; }
    addDoc(col('shopping'), {name, category: 'Skincare', qty: 1, unit: 'pcs', note: '', link: '', source: 'manual', done: false, addedBy: uid(), createdAt: serverTimestamp()}).catch(err);
    c.toast('Added to your shopping list ✓');
  }

  // ----- form -----
  function stepForm(s) {
    const v = s || {step: 'Cleanser', routine, freq: 'Every day'};
    c.sheet(s ? 'Edit step' : 'New skincare step', `<label class="mu">Step</label><select id="k-s">${opt(TYPES, v.step)}</select><label class="mu">Product name</label><input id="k-p" value="${c.esc(v.product)}" placeholder="e.g. Gentle foaming cleanser"><label class="mu">Routine</label><select id="k-r">${opt(['Day', 'Night'], v.routine)}</select><label class="mu">How often</label><select id="k-f">${opt(FREQ, v.freq)}</select><label class="mu">Notes (optional)</label><input id="k-n" value="${c.esc(v.note)}" placeholder="e.g. wait 1 minute before the next step">${s ? '' : '<label class="mu">Add the product to Inventory?</label><select id="k-i"><option>Yes</option><option>No</option></select>'}`, () => {
      const product = $('#k-p').value.trim();
      if (!product) { c.toast('Please add the product name'); return false; }
      const data = {step: $('#k-s').value, product, routine: $('#k-r').value, freq: $('#k-f').value, note: $('#k-n').value.trim(), updatedBy: uid(), updatedAt: serverTimestamp()};
      if (s) updateDoc(dref('skincare', s.id), data).catch(err);
      else {
        const order = Math.max(0, ...stepsOf(uid(), data.routine).map(x => x.order || 0)) + 1;
        addDoc(col('skincare'), {...data, owner: uid(), order, createdAt: serverTimestamp()}).catch(err);
        if ($('#k-i') && $('#k-i').value === 'Yes') addToInventory(product);
      }
    }, s && (() => deleteDoc(dref('skincare', s.id)).catch(err)));
  }
  function move(id, d) {
    const s = steps.find(x => x.id === id); if (!s) return;
    const list = stepsOf(s.owner, s.routine), i = list.findIndex(x => x.id === id), j = i + d;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    list.forEach((x, k) => { if (x.order !== k + 1) updateDoc(dref('skincare', x.id), {order: k + 1}).catch(err); });
  }

  // ----- screens -----
  function row(s, k, mine) {
    const st = status(s);
    const tag = st === 'ok' ? '<span class="tag">✓ in stock</span>' : st === 'none' ? (mine ? `<button class="tag p" style="border:0" data-a="skinv" data-v="${s.id}">+ Inventory</button>` : '<span class="tag p">Not in inventory</span>') : (mine ? `<button class="tag" style="border:0;${RED}" data-a="sksl" data-v="${s.id}">${st === 'low' ? 'Low' : 'Expired'} · + Shopping</button>` : `<span class="tag" style="${RED}">${st === 'low' ? 'Low' : 'Expired'}</span>`);
    return `<div class="row"><span class="ic">${k + 1}</span><div class="grow" ${mine ? `data-a="skedit" data-v="${s.id}"` : ''}><b>${c.esc(s.step)} · ${c.esc(s.product)}</b><span class="mu">${c.meta([s.freq !== 'Every day' && s.freq, s.note && c.esc(s.note)])}</span><br>${tag}</div>${mine ? `<span style="display:flex;flex-direction:column;gap:4px"><button class="qb" data-a="skup" data-v="${s.id}">↑</button><button class="qb" data-a="skdn" data-v="${s.id}">↓</button></span>` : ''}</div>`;
  }
  return {
    view() {
      const vid = viewId(), mine = vid === uid(), other = partner();
      const names = [c.nameOf(uid()), ...(other ? [c.nameOf(other)] : [])];
      const L = stepsOf(vid, routine);
      return `<h1>Skincare</h1>${c.pills(names, mine ? names[0] : names[1], 'skwho')}${c.pills(['Day', 'Night'], routine, 'skrt')}<div class="card"><div class="row" style="border:0;padding-top:0"><div class="grow"><h2 style="margin:0">${routine === 'Day' ? '☀️ Day routine' : '🌙 Night routine'}</h2><span class="mu">${L.length} step${L.length === 1 ? '' : 's'}</span></div>${mine && L.length ? `<button class="chk ${doneToday(vid, routine) ? 'on' : ''}" data-a="skdone" data-v="${routine}">${doneToday(vid, routine) ? '✓' : ''}</button><span class="mu">Done today</span>` : ''}</div>${L.map((s, k) => row(s, k, mine)).join('') || `<p class="mu">${mine ? 'No steps yet. Tap + Step to build your routine.' : 'No steps added yet.'}</p>`}</div><p class="mu">Products you add also go into <b>Restock → Inventory</b> (location: Skincare), so you get low-stock and expiry warnings.</p>`;
    },
    fab: () => viewId() === uid() ? '<button class="btn fab" data-a="sknew">+ Step</button>' : '',
    homeCard() {
      const R = ['Day', 'Night'].filter(r => stepsOf(uid(), r).length);
      if (!R.length) return '';
      return `<div class="card"><h2>Skincare today</h2>${R.map(r => `<div class="row"><button class="chk ${doneToday(uid(), r) ? 'on' : ''}" data-a="skdone" data-v="${r}">${doneToday(uid(), r) ? '✓' : ''}</button><div class="grow" data-a="sub" data-v="skincare"><b>${r === 'Day' ? '☀️ Day routine' : '🌙 Night routine'}</b><span class="mu">${stepsOf(uid(), r).length} steps</span></div></div>`).join('')}</div>`;
    },
    search(q) {
      const h = s => String(s || '').toLowerCase().includes(q);
      return steps.filter(s => h(s.product) || h(s.step)).map(s => ({ic: '🧴', text: s.product, sub: 'Skincare · ' + s.step + ' · ' + c.nameOf(s.owner), go: 'sub:skincare'}));
    },
    subscribe(u) {
      const f = (q, set) => u.push(onSnapshot(q, s => { set(s.docs.map(d => ({id: d.id, ...d.data()}))); c.redraw(); }, err));
      f(col('skincare'), x => { steps = x; });
      f(col('inventory'), x => { inv = x; });
      f(col('shopping'), x => { shop = x; });
      f(query(col('skincareLog'), where('date', '==', today())), x => { logs = x; });
    },
    reset() { steps = []; inv = []; shop = []; logs = []; who = ''; },
    actions: {
      skwho: v => { who = v === c.nameOf(uid()) ? '' : 'other'; c.redraw(); },
      skrt: v => { routine = v; c.redraw(); },
      sknew: () => stepForm(),
      skedit: id => stepForm(steps.find(x => x.id === id)),
      skup: id => move(id, -1),
      skdn: id => move(id, 1),
      skinv: id => { const s = steps.find(x => x.id === id); if (s) { addToInventory(s.product); c.toast('Added to your inventory ✓'); } },
      sksl: id => { const s = steps.find(x => x.id === id); if (s) addToShopping(s.product); },
      skdone: r => {
        const id = `${uid()}_${today()}_${r}`;
        if (doneToday(uid(), r)) deleteDoc(dref('skincareLog', id)).catch(err);
        else setDoc(dref('skincareLog', id), {owner: uid(), date: today(), routine: r, at: serverTimestamp()}).catch(err);
      }
    }
  };
}
