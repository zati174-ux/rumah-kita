// vehicles.js - Cars and motorcycles for Rumah Kita (added in version 2.0)
import {collection, doc, setDoc, addDoc, updateDoc, deleteDoc, onSnapshot, serverTimestamp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const KINDS = ['Service', 'Tyres', 'Repair / maintenance', 'Fuel', 'Road tax', 'Insurance', 'Other'];
const TABS = ['Overview', 'Service', 'Fuel', 'Documents'];
const GROUP = {Service: ['Service', 'Tyres', 'Repair / maintenance', 'Other'], Fuel: ['Fuel'], Documents: ['Road tax', 'Insurance']};
const FIRST = {Overview: 'Service', Service: 'Service', Fuel: 'Fuel', Documents: 'Road tax'};
const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const RED = 'background:rgba(217,83,79,.14);color:#d9534f';
const rm = n => 'RM ' + (+n || 0).toLocaleString('en-US', {maximumFractionDigits: 2});
const km = n => (+n || 0).toLocaleString('en-US') + ' km';
const $ = s => document.querySelector(s);

export function initVehicles(c) {
  let vehicles = [], recs = [], vid = '', tab = 'Overview';
  const col = n => collection(c.db, 'household', 'main', n);
  const dref = (n, id) => doc(c.db, 'household', 'main', n, id);
  const err = e => console.error(e);
  const uid = () => c.user().uid;
  const today = () => c.ymd(new Date());
  const opt = (a, s) => a.map(x => `<option ${x === s ? 'selected' : ''}>${x}</option>`).join('');
  const dmy = d => { if (!d) return ''; const x = new Date(d + 'T00:00'); return x.getDate() + ' ' + MN[x.getMonth()] + ' ' + x.getFullYear(); };
  const left = d => Math.round((new Date(d + 'T00:00') - new Date(today() + 'T00:00')) / 864e5);
  const vehicle = () => vehicles.find(v => v.id === vid) || vehicles[0];
  const icon = v => v && v.type === 'Motorcycle' ? '🏍️' : '🚗';
  const mine = () => recs.filter(r => r.vehicleId === (vehicle() || {}).id);
  const latest = (list, kind) => list.filter(r => r.kind === kind).sort((a, b) => a.date < b.date ? 1 : -1)[0];
  const tag = (t, red) => `<span class="tag ${red ? '' : 'p'}" ${red ? `style="${RED}"` : ''}>${t}</span>`;
  const dueTag = d => { if (!d) return ''; const n = left(d); return n < 0 ? tag('Expired', true) : n <= 30 ? tag(n + ' days left', true) : tag(n + ' days left'); };
  const odoNow = v => Math.max(+v.odometer || 0, ...mine().map(r => +r.odometer || 0));

  // Fuel use: kilometres driven since the last fill-up divided by the litres put in
  function fuelRows(list) {
    const F = list.filter(r => r.kind === 'Fuel').sort((a, b) => (a.date + (a.odometer || 0)) < (b.date + (b.odometer || 0)) ? -1 : 1);
    return F.map((r, i) => {
      const p = i ? F[i - 1] : null;
      return {...r, kmL: p && +r.odometer > +p.odometer && +r.litres > 0 ? (r.odometer - p.odometer) / r.litres : null};
    });
  }

  // ----- forms -----
  const F = (fields, v = {}) => fields.map(([k, l, t, o]) => `<label class="mu">${l}</label>` + (t === 'sel' ? `<select id="v-${k}">${opt(o, v[k])}</select>` : `<input id="v-${k}" type="${t || 'text'}" ${t === 'number' ? 'inputmode="decimal" step="any"' : ''} value="${c.esc(v[k])}">`)).join('');
  const read = fields => Object.fromEntries(fields.map(([k, , t]) => [k, t === 'number' ? (parseFloat($('#v-' + k).value) || 0) : $('#v-' + k).value.trim()]));

  const VF = [['name', 'Name (e.g. Myvi, Honda EX5)'], ['type', 'Type', 'sel', ['Car', 'Motorcycle']], ['plate', 'Plate number'], ['model', 'Make, model and year'], ['colour', 'Colour'], ['odometer', 'Odometer now (km)', 'number'], ['fuelType', 'Fuel', 'sel', ['Petrol RON95', 'Petrol RON97', 'Diesel', 'Electric', 'Hybrid']], ['note', 'Notes']];
  function vehicleForm(v) {
    c.sheet(v ? 'Edit vehicle' : 'Add a vehicle', F(VF, v || {type: 'Car'}) + '<p class="mu">⚠️ Please don’t store ID card numbers, bank details or passwords here.</p>', () => {
      const d = read(VF);
      if (!d.name) { c.toast('Please add a name'); return false; }
      if (v) updateDoc(dref('vehicles', v.id), {...d, updatedAt: serverTimestamp()}).catch(err);
      else { const ref = doc(col('vehicles')); vid = ref.id; setDoc(ref, {...d, createdBy: uid(), createdAt: serverTimestamp()}).catch(err); }
    }, v && (() => { recs.filter(r => r.vehicleId === v.id).forEach(r => deleteDoc(dref('vehicleRecords', r.id)).catch(err)); deleteDoc(dref('vehicles', v.id)).catch(err); vid = ''; }));
  }

  function recForm(r, kind) {
    const v = vehicle(), ids = Object.keys(c.people()).sort();
    const val = r ? {...r, paidBy: c.nameOf(r.paidBy || uid())} : {kind: kind || 'Service', date: today(), odometer: odoNow(v) || '', paidBy: c.nameOf(uid()), addExp: 'Yes'};
    const RF = [['kind', 'Type', 'sel', KINDS], ['date', 'Date', 'date'], ['odometer', 'Odometer (km)', 'number'], ['cost', 'Cost (RM)', 'number'], ['litres', 'Litres (for fuel only)', 'number'], ['place', 'Workshop, station or company'], ['nextDue', 'Next due or expiry date', 'date'], ['nextOdo', 'Next service at (km)', 'number'], ['note', 'Notes'], ['paidBy', 'Who paid', 'sel', ids.map(u => c.nameOf(u))], ['addExp', r && r.expenseId ? 'Linked to Money (kept up to date)' : 'Also add to Money as an expense?', 'sel', ['Yes', 'No']]];
    c.sheet(r ? 'Edit record' : 'New record', F(RF, val), () => {
      const d = read(RF);
      if (!d.date) { c.toast('Please add a date'); return false; }
      const payer = ids.find(u => c.nameOf(u) === d.paidBy) || uid();
      const data = {vehicleId: v.id, kind: d.kind, date: d.date, odometer: d.odometer, cost: d.cost, litres: d.litres, place: d.place, nextDue: d.nextDue, nextOdo: d.nextOdo, note: d.note, paidBy: payer, updatedAt: serverTimestamp()};
      const ref = r ? dref('vehicleRecords', r.id) : doc(col('vehicleRecords'));
      const exp = {amount: d.cost, category: 'Transport', date: d.date, paidBy: payer, shared: true, description: `${v.name}: ${d.kind}`, vehicleId: v.id};
      let expenseId = r && r.expenseId;
      if (d.addExp === 'Yes' && d.cost > 0) {
        if (expenseId) updateDoc(dref('expenses', expenseId), exp).catch(err);
        else { const er = doc(col('expenses')); expenseId = er.id; setDoc(er, {...exp, createdBy: uid(), createdAt: serverTimestamp()}).catch(err); }
      } else if (expenseId && d.addExp === 'No') { deleteDoc(dref('expenses', expenseId)).catch(err); expenseId = ''; }
      if (r) updateDoc(ref, {...data, expenseId: expenseId || ''}).catch(err);
      else setDoc(ref, {...data, expenseId: expenseId || '', createdBy: uid(), createdAt: serverTimestamp()}).catch(err);
    }, r && (() => { deleteDoc(dref('vehicleRecords', r.id)).catch(err); if (r.expenseId) deleteDoc(dref('expenses', r.expenseId)).catch(err); }));
  }

  // ----- screens -----
  const row = (ic, t, m, r, extra = '') => `<div class="row"><span class="ic">${ic}</span><div class="grow" data-a="vhrec" data-v="${r.id}"><b>${c.esc(t)}</b><span class="mu">${m}</span></div>${extra}</div>`;
  function body(v) {
    const list = mine(), year = today().slice(0, 4), month = today().slice(0, 7);
    if (tab === 'Overview') {
      const tax = latest(list, 'Road tax'), ins = latest(list, 'Insurance'), svc = latest(list, 'Service');
      const fr = fuelRows(list).filter(r => r.kmL).slice(-5), avg = fr.length ? fr.reduce((s, r) => s + r.kmL, 0) / fr.length : 0;
      const fuelMonth = list.filter(r => r.kind === 'Fuel' && r.date.startsWith(month)).reduce((s, r) => s + (+r.cost || 0), 0);
      const yearCost = list.filter(r => r.date.startsWith(year)).reduce((s, r) => s + (+r.cost || 0), 0);
      const odo = odoNow(v), svcLeft = svc && +svc.nextOdo ? svc.nextOdo - odo : null;
      return `<div class="card" style="text-align:center"><div style="font-size:56px">${icon(v)}</div><h2>${c.esc(v.name)}</h2><span class="mu">${c.meta([v.plate && c.esc(v.plate), v.model && c.esc(v.model), v.colour && c.esc(v.colour), v.fuelType])}</span><br><b>${odo ? km(odo) : ''}</b><br><button class="btn g" data-a="vhedit">Edit vehicle</button></div><div class="card"><h2>Reminders</h2>${[['🧾', 'Road tax', tax && tax.nextDue, tax], ['🛡️', 'Insurance', ins && ins.nextDue, ins]].map(x => `<div class="row"><span class="ic">${x[0]}</span><div class="grow"><b>${x[1]}</b><span class="mu">${x[2] ? 'expires ' + dmy(x[2]) : 'no date saved yet'}</span></div>${dueTag(x[2])}</div>`).join('')}<div class="row"><span class="ic">🔧</span><div class="grow"><b>Next service</b><span class="mu">${svc && (svc.nextDue || svc.nextOdo) ? c.meta([svc.nextDue && dmy(svc.nextDue), +svc.nextOdo && 'at ' + km(svc.nextOdo), svcLeft !== null && (svcLeft > 0 ? km(svcLeft) + ' to go' : 'overdue by ' + km(-svcLeft))]) : 'add a Service record with a next due date or km'}</span></div>${svc && svc.nextDue ? dueTag(svc.nextDue) : svcLeft !== null && svcLeft <= 500 ? tag(svcLeft <= 0 ? 'Due' : 'Soon', true) : ''}</div></div><div class="card"><h2>Costs and fuel</h2><div class="row"><span class="grow">Fuel this month</span><b>${rm(fuelMonth)}</b></div><div class="row"><span class="grow">All costs this year</span><b>${rm(yearCost)}</b></div><div class="row"><span class="grow">Average fuel use (last fill-ups)</span><b>${avg ? avg.toFixed(1) + ' km/L' : '—'}</b></div></div>`;
    }
    const kinds = GROUP[tab], L = list.filter(r => kinds.includes(r.kind)).sort((a, b) => a.date < b.date ? 1 : -1);
    if (tab === 'Fuel') {
      const FR = fuelRows(list).reverse();
      return `<div class="card">${FR.map(r => row('⛽', `${rm(r.cost)}${r.litres ? ' · ' + r.litres + ' L' : ''}`, c.meta([dmy(r.date), +r.odometer && km(r.odometer), r.kmL && r.kmL.toFixed(1) + ' km/L', r.place && c.esc(r.place)]), r)).join('') || '<p class="mu">No fuel records yet. Tap + Fuel.</p>'}</div>`;
    }
    return `<div class="card">${L.map(r => row({Service: '🔧', Tyres: '🛞', 'Road tax': '🧾', Insurance: '🛡️'}[r.kind] || '🛠️', r.kind + (r.note ? ' · ' + r.note : ''), c.meta([dmy(r.date), +r.odometer && km(r.odometer), +r.cost && rm(r.cost), r.place && c.esc(r.place), r.nextDue && 'next/expiry ' + dmy(r.nextDue), +r.nextOdo && 'next at ' + km(r.nextOdo), r.expenseId && '🔗 in Money']), r, r.nextDue && (r.kind === 'Road tax' || r.kind === 'Insurance') ? dueTag(r.nextDue) : '')).join('') || `<p class="mu">${tab === 'Documents' ? 'Add your road tax and insurance with their expiry dates to get reminders.' : 'Service, tyre and repair history goes here.'}</p>`}</div>`;
  }

  return {
    view() {
      const v = vehicle();
      const chips = c.pills([...vehicles.map(x => x.name), '+ Add vehicle'], v ? v.name : '', 'vhsel');
      if (!v) return `<h1>Vehicles</h1>${chips}<div class="card"><p>No vehicles yet. Tap <b>+ Add vehicle</b> for your car or motorcycle. 🚗🏍️</p></div>`;
      return `<h1>Vehicles</h1>${chips}${c.pills(TABS, tab, 'vhtab')}${body(v)}`;
    },
    fab() {
      if (!vehicle()) return '';
      const a = {Overview: '+ Record', Service: '+ Service', Fuel: '+ Fuel', Documents: '+ Tax / insurance'}[tab];
      return `<button class="btn fab" data-a="vhnew">${a}</button>`;
    },
    // road tax, insurance and service dates coming up (or passed) for the Home "Coming up" card
    upcoming() {
      const out = [];
      vehicles.forEach(v => {
        const list = recs.filter(r => r.vehicleId === v.id);
        [['Road tax', '🧾', 'Road tax expires'], ['Insurance', '🛡️', 'Insurance expires'], ['Service', '🔧', 'Service due']].forEach(([k, ic, text]) => {
          const r = latest(list, k);
          if (r && r.nextDue && left(r.nextDue) <= 60) out.push({d: r.nextDue, t: '', ic, text: `${v.name}: ${text}`, sub: icon(v), over: left(r.nextDue) < 0});
        });
      });
      return out;
    },
    search(q) {
      const h = s => String(s || '').toLowerCase().includes(q);
      return vehicles.filter(v => h(v.name) || h(v.plate) || h(v.model)).map(v => ({ic: icon(v), text: v.name, sub: 'Vehicle' + (v.plate ? ' · ' + v.plate : ''), go: 'sub:vehicles'}));
    },
    subscribe(u) {
      const f = (n, set) => u.push(onSnapshot(col(n), s => { set(s.docs.map(d => ({id: d.id, ...d.data()}))); c.redraw(); }, err));
      f('vehicles', x => { vehicles = x.sort((a, b) => (a.name || '').localeCompare(b.name || '')); });
      f('vehicleRecords', x => { recs = x; });
    },
    reset() { vehicles = []; recs = []; vid = ''; },
    actions: {
      vhsel: v => { if (v === '+ Add vehicle') vehicleForm(); else { const x = vehicles.find(y => y.name === v); if (x) vid = x.id; c.redraw(); } },
      vhtab: v => { tab = v; c.redraw(); },
      vhedit: () => vehicleForm(vehicle()),
      vhnew: () => recForm(null, FIRST[tab]),
      vhrec: id => { const r = recs.find(x => x.id === id); if (r) recForm(r); }
    }
  };
}
