// restock.js - Shopping list and Inventory for Rumah Kita (added in version 0.3)
import {collection, doc, addDoc, updateDoc, deleteDoc, onSnapshot, serverTimestamp, arrayUnion} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const UNITS = ['pcs', 'g', 'kg', 'ml', 'L', 'pack', 'bottle', 'box', 'can'];
const SCATS = ['Kitchen', 'Household', 'Pets', 'Skincare', 'Hair care', 'Body care', 'Other'];
const LOCS = ['Fridge', 'Freezer', 'Pantry', 'Kitchen', 'Household', 'Pet supplies', 'Skincare', 'Hair care', 'Body care'];
const LOC_OF = {Kitchen: 'Pantry', Household: 'Household', Pets: 'Pet supplies', Skincare: 'Skincare', 'Hair care': 'Hair care', 'Body care': 'Body care', Other: 'Kitchen'};
const ICO = {Fridge: '🧊', Freezer: '❄️', Pantry: '🥫', Kitchen: '🍳', Household: '🧴', 'Pet supplies': '🐾', Skincare: '✨', 'Hair care': '💇', 'Body care': '🛁'};
const QUICK = [['Rice', 'Kitchen', 1, 'kg'], ['Eggs', 'Kitchen', 10, 'pcs'], ['Milk', 'Kitchen', 1, 'L'], ['Cooking oil', 'Kitchen', 1, 'bottle'], ['Pet food', 'Pets', 1, 'pack'], ['Cat litter', 'Pets', 1, 'pack'], ['Cleaning supplies', 'Household', 1, 'bottle'], ['Diapers & wipes', 'Household', 1, 'pack']];
const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const $ = s => document.querySelector(s);
const site = u => { try { return new URL(/^https?:/.test(u) ? u : 'https://' + u).hostname.replace('www.', ''); } catch (e) { return u; } };
const href = u => /^https?:/.test(u) ? u : 'https://' + u;
const dmy = d => { const x = new Date(d + 'T00:00'); return x.getDate() + ' ' + MN[x.getMonth()]; };

export function initRestock(c) {
  let shop = [], inv = [], usual = [], rt = 'Shopping', loc = 'All';
  const col = n => collection(c.db, 'household', 'main', n);
  const dref = (n, id) => doc(c.db, 'household', 'main', n, id);
  const err = e => console.error(e);
  const uid = () => c.user().uid;
  const opt = (a, sel) => a.map(x => `<option ${x === sel ? 'selected' : ''}>${x}</option>`).join('');
  const isLow = i => +i.low > 0 && +i.qty <= +i.low;
  const daysLeft = i => { if (!i.expiry) return null; const t = new Date(); t.setHours(0, 0, 0, 0); return Math.round((new Date(i.expiry + 'T00:00') - t) / 864e5); };
  const note = (i, t) => arrayUnion({d: c.ymd(new Date()), by: uid(), t});

  // ----- Shopping -----
  function addShop(o) {
    if (shop.find(s => !s.done && s.source !== 'recipe' && s.name.toLowerCase() === o.name.toLowerCase())) return 'Already on your list ✓';
    addDoc(col('shopping'), {category: 'Other', qty: 1, unit: 'pcs', note: '', link: '', source: 'manual', ...o, done: false, addedBy: uid(), createdAt: serverTimestamp()}).catch(err);
    return 'Added ✓';
  }

  function shopView() {
    const rows = shop.slice().sort((a, b) => (a.done ? 1 : 0) - (b.done ? 1 : 0) || a.name.localeCompare(b.name)).map(s => `<div class="row ${s.done ? 'done' : ''}"><button class="chk ${s.done ? 'on' : ''}" data-a="sb" data-v="${s.id}">${s.done ? '✓' : ''}</button><div class="grow" data-a="se" data-v="${s.id}"><b>${c.esc(s.name)}</b><span class="mu">${c.meta([s.qty + ' ' + s.unit, s.category, s.note && c.esc(s.note), 'added by ' + c.nameOf(s.addedBy), s.source === 'low-stock' ? 'low stock' : ''])}</span></div>${s.link ? `<a class="tag p" href="${c.esc(href(s.link))}" target="_blank" rel="noopener">🔗 ${c.esc(site(s.link))}</a>` : ''}${s.done ? (s.stocked ? '<span class="tag">✓ in stock</span>' : `<button class="tag" style="border:0" data-a="ts" data-v="${s.id}">+ stock</button>`) : ''}</div>`).join('');
    const nDone = shop.filter(s => s.done).length;
    return `<div class="pills">${QUICK.map((q, i) => `<button class="pill" data-a="qa" data-v="${i}">+ ${c.esc(q[0])}</button>`).join('') + usual.map(u => `<button class="pill" data-a="qu" data-v="${u.id}">+ ${c.esc(u.name)}</button>`).join('') + '<button class="pill" data-a="usman">⚙️ Usual items</button>'}</div><div class="card">${rows || '<p class="mu">Your list is empty. Tap a quick-add above, or + Add item.</p>'}${nDone ? `<button class="btn g" data-a="clr">Clear ${nDone} bought item${nDone > 1 ? 's' : ''}</button>` : ''}</div><p class="mu">Tick an item when you buy it and it is added to your inventory automatically. Untick to undo.</p>`;
  }

  function shopSheet(s) {
    c.sheet(s ? 'Edit item' : 'Add shopping item', `<label class="mu">Item name</label><input id="s-n" value="${c.esc(s && s.name)}"><label class="mu">Category</label><select id="s-c">${opt(SCATS, s && s.category)}</select><label class="mu">Quantity</label><input id="s-q" type="number" inputmode="decimal" value="${s ? s.qty : 1}"><label class="mu">Unit</label><select id="s-u">${opt(UNITS, s && s.unit)}</select><label class="mu">Note</label><input id="s-t" value="${c.esc(s && s.note)}"><label class="mu">Shop link (optional)</label><input id="s-l" type="url" value="${c.esc(s && s.link)}">${s ? '' : '<label class="mu">Remember as a usual item?</label><select id="s-r"><option>No</option><option>Yes</option></select>'}`, () => {
      const name = $('#s-n').value.trim();
      if (!name) { c.toast('Please add an item name'); return false; }
      const data = {name, category: $('#s-c').value, qty: parseFloat($('#s-q').value) || 1, unit: $('#s-u').value, note: $('#s-t').value.trim(), link: $('#s-l').value.trim()};
      if (s) updateDoc(dref('shopping', s.id), {...data, updatedBy: uid(), updatedAt: serverTimestamp()}).catch(err);
      else { const m = addShop(data); if (m.startsWith('Already')) { c.toast('That item is already on your list'); return false; } if ($('#s-r') && $('#s-r').value === 'Yes' && !usual.find(u => u.name.toLowerCase() === name.toLowerCase())) addDoc(col('usual'), {name, category: data.category, qty: data.qty, unit: data.unit}).catch(err); }
    }, s && (() => deleteDoc(dref('shopping', s.id)).catch(err)));
  }

  // Adds (sign = 1) or takes back (sign = -1) a bought item in the inventory
  function stockIn(s, sign) {
    const q = (+s.qty || 0) * sign, today = c.ymd(new Date());
    const have = inv.find(i => i.name.toLowerCase() === s.name.toLowerCase() && i.unit === s.unit);
    if (have) {
      const n = Math.max(0, (+have.qty || 0) + q);
      updateDoc(dref('inventory', have.id), {qty: n, ...(sign > 0 ? {purchased: today} : {}), history: note(have, `${sign > 0 ? 'bought' : 'undo bought'} ${s.qty} (${have.qty} → ${n})`), updatedBy: uid(), updatedAt: serverTimestamp()}).catch(err);
    } else if (sign > 0) {
      addDoc(col('inventory'), {name: s.name, category: s.category, location: LOC_OF[s.category] || 'Kitchen', qty: +s.qty || 1, unit: s.unit, expiry: '', purchased: today, low: 0, note: s.note || '', history: [{d: today, by: uid(), t: `bought ${s.qty} ${s.unit}`}], createdBy: uid(), createdAt: serverTimestamp()}).catch(err);
    }
  }

  // Ticking an item = bought: it goes into the inventory automatically. Unticking undoes it.
  function bought(id) {
    const s = shop.find(x => x.id === id);
    if (!s) return;
    const buy = !s.done;
    updateDoc(dref('shopping', id), {done: buy, stocked: buy, updatedBy: uid(), updatedAt: serverTimestamp()}).catch(err);
    if (buy) { stockIn(s, 1); c.toast('Bought ✓ Added to your inventory'); }
    else if (s.stocked) stockIn(s, -1);
  }

  // For items ticked in an earlier version that never reached the inventory
  function usualManage() {
    c.sheet('Usual items', usual.map(u => `<div class="row"><div class="grow"><b>${c.esc(u.name)}</b><span class="mu">${u.qty} ${u.unit} · ${u.category}</span></div><button class="tag p" style="border:0" data-a="usdel" data-v="${u.id}">Remove</button></div>`).join('') || '<p class="mu">No usual items yet. When you add a shopping item, choose “Remember as a usual item”.</p>', () => {});
  }

  function toStock(id) {
    const s = shop.find(x => x.id === id);
    if (!s) return;
    stockIn(s, 1);
    updateDoc(dref('shopping', id), {stocked: true}).catch(err);
    c.toast('Added to your inventory ✓');
  }

  // ----- Inventory -----
  function invView() {
    const low = inv.filter(isLow), soon = inv.filter(i => { const d = daysLeft(i); return d !== null && d <= 3; });
    const list = inv.filter(i => loc === 'All' || i.location === loc).sort((a, b) => (a.expiry || '9999') < (b.expiry || '9999') ? -1 : 1);
    const rows = list.map(i => {
      const d = daysLeft(i), tags = (isLow(i) ? '<span class="tag" style="background:rgba(217,83,79,.14);color:#d9534f">Low stock</span> ' : '') + (d !== null && d < 0 ? '<span class="tag" style="background:rgba(217,83,79,.14);color:#d9534f">Expired</span>' : d !== null && d <= 3 ? '<span class="tag" style="background:rgba(217,83,79,.14);color:#d9534f">Expires soon</span>' : '');
      return `<div class="row"><span class="ic">${ICO[i.location] || '🍳'}</span><div class="grow" data-a="ie" data-v="${i.id}"><b>${c.esc(i.name)}</b><span class="mu">${c.meta([isLow(i) ? `<span style="color:#d9534f;font-weight:700">${i.qty} ${i.unit}</span>` : i.qty + ' ' + i.unit, i.location, i.expiry && (d !== null && d <= 3 ? `<span style="color:#d9534f;font-weight:700">exp ${dmy(i.expiry)}</span>` : 'exp ' + dmy(i.expiry))])}</span>${tags}</div><button class="qb" data-a="ia" data-v="${i.id}|-1">−</button><button class="qb" data-a="ia" data-v="${i.id}|1">+</button></div>`;
    }).join('');
    const alert = (low.length || soon.length) ? `<div class="card"><b style="color:#d9534f">⚠️ Needs attention</b><p style="margin:4px 0;font-size:13px;color:#d9534f">${c.meta([low.length && low.length + ' running low', soon.length && soon.length + ' expiring soon or expired'])}</p>${low.length ? '<button class="btn" style="font-size:13px;padding:9px 16px;background:#40609a" data-a="low">Add low-stock items to shopping list</button>' : ''}</div>` : '';
    return `${alert}${c.pills(['All', ...LOCS], loc, 'loc')}<div class="card">${rows || '<p class="mu">Nothing here yet. Tap + Add to stock.</p>'}<p class="mu">Use − and + to change quantities quickly. Tap a name to edit.</p></div>`;
  }

  function invSheet(i) {
    const hist = i && (i.history || []).slice(-5).reverse().map(h => c.esc(`${h.d} · ${c.nameOf(h.by)} · ${h.t}`)).join('<br>');
    c.sheet(i ? 'Edit stock item' : 'Add to stock', `<label class="mu">Item name</label><input id="i-n" value="${c.esc(i && i.name)}"><label class="mu">Category</label><select id="i-c">${opt(SCATS, i && i.category)}</select><label class="mu">Storage location</label><select id="i-l">${opt(LOCS, i && i.location)}</select><label class="mu">Quantity</label><input id="i-q" type="number" inputmode="decimal" value="${i ? i.qty : 1}"><label class="mu">Unit</label><select id="i-u">${opt(UNITS, i && i.unit)}</select><label class="mu">Expiry date (optional)</label><input id="i-e" type="date" value="${c.esc(i && i.expiry)}"><label class="mu">Purchase date (optional)</label><input id="i-p" type="date" value="${c.esc(i ? i.purchased : c.ymd(new Date()))}"><label class="mu">Low-stock alert at (quantity)</label><input id="i-w" type="number" inputmode="decimal" value="${i ? i.low : 0}"><label class="mu">Notes</label><input id="i-t" value="${c.esc(i && i.note)}">${hist ? `<p class="mu"><b>Recent changes</b><br>${hist}</p>` : ''}`, () => {
      const name = $('#i-n').value.trim(), location = $('#i-l').value, qty = parseFloat($('#i-q').value);
      if (!name || !(qty >= 0)) { c.toast('Please add a name and quantity'); return false; }
      if (inv.find(x => x.id !== (i && i.id) && x.name.toLowerCase() === name.toLowerCase() && x.location === location)) { c.toast('Already in stock. Edit that item instead.'); return false; }
      const data = {name, category: $('#i-c').value, location, qty, unit: $('#i-u').value, expiry: $('#i-e').value, purchased: $('#i-p').value, low: parseFloat($('#i-w').value) || 0, note: $('#i-t').value.trim(), updatedBy: uid(), updatedAt: serverTimestamp()};
      if (i) updateDoc(dref('inventory', i.id), {...data, ...(qty !== +i.qty ? {history: note(i, `${i.qty} → ${qty}`)} : {})}).catch(err);
      else addDoc(col('inventory'), {...data, history: [{d: c.ymd(new Date()), by: uid(), t: `added ${qty} ${data.unit}`}], createdBy: uid(), createdAt: serverTimestamp()}).catch(err);
    }, i && (() => deleteDoc(dref('inventory', i.id)).catch(err)));
  }

  function adjust(v) {
    const [id, d] = v.split('|'), i = inv.find(x => x.id === id);
    if (!i) return;
    const q = Math.max(0, (+i.qty || 0) + +d);
    updateDoc(dref('inventory', id), {qty: q, history: note(i, `${i.qty} → ${q}`), updatedBy: uid(), updatedAt: serverTimestamp()}).catch(err);
    if (isLow({...i, qty: q}) && +d < 0) c.toast('Running low');
  }

  function addLow() {
    let n = 0;
    inv.filter(isLow).forEach(i => {
      if (shop.find(s => !s.done && s.name.toLowerCase() === i.name.toLowerCase())) return;
      addDoc(col('shopping'), {name: i.name, category: i.category || 'Other', qty: 1, unit: i.unit, note: '', link: '', source: 'low-stock', done: false, addedBy: uid(), createdAt: serverTimestamp()}).catch(err);
      n++;
    });
    c.toast(n ? n + ' item' + (n > 1 ? 's' : '') + ' added to your list ✓' : 'Already on your list ✓');
  }

  return {
    view: () => `<h1>Restock</h1>${c.pills(['Shopping', 'Inventory'], rt, 'rt')}${rt === 'Shopping' ? shopView() : invView()}`,
    fab: () => rt === 'Inventory' ? '<button class="btn fab" data-a="newinv">+ Add to stock</button>' : '<button class="btn fab" data-a="newshop">+ Add item</button>',
    search(q) {
      const h = s => String(s || '').toLowerCase().includes(q);
      return [...shop.filter(s => h(s.name)).map(s => ({ic: '🛒', text: s.name, sub: 'Shopping list', go: 'tab:restock'})), ...inv.filter(i => h(i.name)).map(i => ({ic: ICO[i.location] || '🍳', text: i.name, sub: 'Inventory · ' + i.qty + ' ' + i.unit, go: 'tab:restock'}))];
    },
    stats() {
      return {shop: shop.filter(s => !s.done).length, low: inv.filter(isLow).length, soon: inv.filter(i => { const d = daysLeft(i); return d !== null && d <= 3; }).length};
    },
    subscribe(u) {
      const f = (n, set) => u.push(onSnapshot(col(n), s => { set(s.docs.map(d => ({id: d.id, ...d.data()}))); c.redraw(); }, err));
      f('shopping', x => { shop = x; });
      f('inventory', x => { inv = x; });
      f('usual', x => { usual = x; });
    },
    reset() { shop = []; inv = []; usual = []; },
    actions: {
      rt: v => { rt = v; c.redraw(); },
      loc: v => { loc = v; c.redraw(); },
      qu: id => { const u = usual.find(x => x.id === id); if (u) c.toast(addShop({name: u.name, category: u.category, qty: u.qty, unit: u.unit})); },
      usman: usualManage,
      usdel: id => { deleteDoc(dref('usual', id)).catch(err); const b = document.querySelector(`[data-a="usdel"][data-v="${id}"]`); if (b) b.closest('.row').remove(); },
      qa: v => { const q = QUICK[+v]; c.toast(addShop({name: q[0], category: q[1], qty: q[2], unit: q[3]})); },
      sb: bought,
      se: id => shopSheet(shop.find(x => x.id === id)),
      newshop: () => shopSheet(),
      ts: toStock,
      clr: () => shop.filter(s => s.done).forEach(s => deleteDoc(dref('shopping', s.id)).catch(err)),
      ie: id => invSheet(inv.find(x => x.id === id)),
      newinv: () => invSheet(),
      ia: adjust,
      low: addLow
    }
  };
}
