// pets.js - Pet management for Rumah Kita (added in version 0.6)
import {collection, doc, addDoc, updateDoc, deleteDoc, onSnapshot, serverTimestamp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const SPECIES = {Cat: '🐱', Dog: '🐶', Rabbit: '🐰', Bird: '🐦', Other: '🐾'};
const TABS = ['Pet', 'Growth', 'Health', 'Documents', 'Appointments', 'Food'];
const HKINDS = ['Vaccination', 'Deworming', 'Flea & tick', 'Vet visit', 'Medical condition', 'Allergy', 'Medication', 'Dental', 'Grooming', 'Observation'];
const AKINDS = ['Vet visit', 'Vaccination', 'Deworming', 'Flea & tick', 'Medicine', 'Grooming', 'Other'];
const FTYPES = ['Kibble', 'Wet food', 'Treats', 'Supplement'];
const LOGS = ['Fed', 'Water', 'Litter box cleaned', 'Walk or play', 'Behaviour', 'Other'];
const UNITS = ['pcs', 'g', 'kg', 'can', 'pack', 'bag'];
const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const RED = 'background:rgba(217,83,79,.14);color:#d9534f';
const $ = s => document.querySelector(s);

export function initPets(c) {
  let pets = [], recs = [], pid = '', tab = 'Pet';
  const col = n => collection(c.db, 'household', 'main', n);
  const dref = (n, id) => doc(c.db, 'household', 'main', n, id);
  const err = e => console.error(e);
  const uid = () => c.user().uid;
  const today = () => c.ymd(new Date());
  const dmy = d => { if (!d) return ''; const x = new Date(d + 'T00:00'); return x.getDate() + ' ' + MN[x.getMonth()]; };
  const opt = (a, sel) => a.map(x => `<option ${x === sel ? 'selected' : ''}>${x}</option>`).join('');
  const pet = () => pets.find(p => p.id === pid) || pets[0];
  const mine = type => recs.filter(r => r.petId === (pet() || {}).id && r.type === type);
  const age = d => { if (!d) return ''; const t = new Date(), b = new Date(d + 'T00:00'); const m = (t.getFullYear() - b.getFullYear()) * 12 + t.getMonth() - b.getMonth() - (t.getDate() < b.getDate() ? 1 : 0); return m >= 12 ? Math.floor(m / 12) + 'y ' + m % 12 + 'm' : Math.max(0, m) + 'm'; };
  // Only the newest record of each kind counts, so an old vaccination does not stay "overdue" after the new one is done
  const latestDue = H => { const m = {}; H.forEach(r => { const k = r.petId + '|' + r.kind; if (!m[k] || r.date > m[k].date) m[k] = r; }); return Object.values(m).filter(r => r.nextDue); };
  const tag = (t, red) => `<span class="tag ${red ? '' : 'p'}" ${red ? `style="${RED}"` : ''}>${t}</span>`;

  // Small form helpers so every pop-up is short
  const F = (fields, v = {}) => fields.map(([k, l, t, o]) => `<label class="mu">${l}</label>` + (t === 'sel' ? `<select id="p-${k}">${opt(o, v[k])}</select>` : t === 'area' ? `<textarea id="p-${k}" rows="2">${c.esc(v[k])}</textarea>` : `<input id="p-${k}" type="${t || 'text'}" ${t === 'number' ? 'inputmode="decimal" step="any"' : ''} value="${c.esc(v[k])}">`)).join('');
  const read = fields => Object.fromEntries(fields.map(([k, , t]) => [k, t === 'number' ? (parseFloat($('#p-' + k).value) || 0) : $('#p-' + k).value.trim()]));
  function form(title, fields, v, required, save, del) {
    c.sheet(title, F(fields, v), () => {
      const d = read(fields);
      if (!d[required]) { c.toast('Please fill in the first field'); return false; }
      save(d);
    }, del);
  }
  const stamp = () => ({updatedBy: uid(), updatedAt: serverTimestamp()});
  function saveRec(type, r, d) {
    if (r) updateDoc(dref('petRecords', r.id), {...d, ...stamp()}).catch(err);
    else addDoc(col('petRecords'), {...d, type, petId: pet().id, createdBy: uid(), createdAt: serverTimestamp()}).catch(err);
  }
  const delRec = r => r && (() => deleteDoc(dref('petRecords', r.id)).catch(err));

  // ----- Forms -----
  const PF = [['name', 'Pet name'], ['species', 'Species', 'sel', Object.keys(SPECIES)], ['gender', 'Gender', 'sel', ['Female', 'Male', 'Unknown']], ['breed', 'Breed'], ['colour', 'Colour'], ['birth', 'Birthdate or adoption date', 'date'], ['neutered', 'Neutered', 'sel', ['Yes', 'No', 'Not sure']], ['chip', 'Microchip (clinic or year only, not the full number)'], ['personality', 'Personality'], ['diet', 'Dietary restrictions'], ['notes', 'Special notes', 'area']];
  function petForm(p) {
    c.sheet(p ? 'Edit pet' : 'Add a pet', F(PF, p) + '<p class="mu">⚠️ Please don’t store ID card numbers, bank details or passwords here.</p>', () => {
      const d = read(PF);
      if (!d.name) { c.toast('Please add a name'); return false; }
      if (p) updateDoc(dref('pets', p.id), {...d, ...stamp()}).catch(err);
      else addDoc(col('pets'), {...d, createdBy: uid(), createdAt: serverTimestamp()}).then(r => { pid = r.id; c.redraw(); }).catch(err);
    }, p && (() => { if (confirm('Delete this pet and all its records?')) { recs.filter(r => r.petId === p.id).forEach(r => deleteDoc(dref('petRecords', r.id)).catch(err)); deleteDoc(dref('pets', p.id)).catch(err); pid = ''; } }));
  }
  const GF = [['date', 'Date measured', 'date'], ['weight', 'Weight (kg)', 'number'], ['length', 'Length (cm, optional)', 'number'], ['note', 'Note']];
  const HF = [['title', 'What (e.g. Rabies booster)'], ['kind', 'Type', 'sel', HKINDS], ['date', 'Date', 'date'], ['nextDue', 'Next due (optional)', 'date'], ['note', 'Notes', 'area']];
  const AF = [['title', 'What (e.g. Vet check-up)'], ['kind', 'Type', 'sel', AKINDS], ['date', 'Date', 'date'], ['time', 'Time', 'time'], ['status', 'Status', 'sel', ['Upcoming', 'Done']], ['note', 'Notes', 'area']];
  const FF = [['brand', 'Brand or name'], ['ftype', 'Type', 'sel', FTYPES], ['flavour', 'Flavour'], ['qty', 'Quantity', 'number'], ['unit', 'Unit', 'sel', UNITS], ['expiry', 'Expiry date (optional)', 'date'], ['low', 'Low-stock alert at (quantity)', 'number']];
  const recForm = (type, r) => {
    const t = {growth: ['measurement', GF, 'date', {date: today()}], health: ['health record', HF, 'title', {date: today(), kind: 'Vaccination'}], appt: ['appointment', AF, 'title', {date: today(), status: 'Upcoming'}], food: ['food item', FF, 'brand', {qty: 1, unit: 'pack'}]}[type];
    form((r ? 'Edit ' : 'New ') + t[0], t[1], r || t[3], t[2], d => saveRec(type, r, d), delRec(r));
  };
  const feedForm = () => { const p = pet(); form('Feeding', [['feedTimes', 'Feeding times (e.g. 8am and 6pm)'], ['feedQty', 'Amount per meal (e.g. 60 g)'], ['appetite', 'Appetite and favourite foods', 'area'], ['transition', 'Food changes (what, when)', 'area']], p, 'feedTimes', d => updateDoc(dref('pets', p.id), {...d, ...stamp()}).catch(err)); };
  const vetForm = () => { const p = pet(); form('Vet clinic', [['vet', 'Clinic name'], ['vetPhone', 'Clinic phone'], ['vetAddr', 'Clinic address', 'area'], ['emName', 'Emergency vet name'], ['emPhone', 'Emergency vet phone']], p, 'vet', d => updateDoc(dref('pets', p.id), {...d, ...stamp()}).catch(err)); };
  const logForm = () => form('Quick log', [['kind', 'What happened', 'sel', LOGS], ['note', 'Note (optional)']], {}, 'kind', d => saveRec('log', null, {...d, date: today(), at: new Date().toISOString()}));
  const expForm = () => form('Pet expense', [['amount', 'Amount (RM)', 'number'], ['description', 'What for (vet, food, grooming…)']], {}, 'amount', d => addDoc(col('expenses'), {amount: d.amount, category: 'Pets', date: today(), paidBy: uid(), shared: true, description: (pet().name + ': ' + d.description).trim(), petId: pet().id, createdBy: uid(), createdAt: serverTimestamp()}).catch(err));

  // ----- Screens -----
  function vaccine() {
    const v = mine('health').filter(r => r.kind === 'Vaccination').sort((a, b) => a.date < b.date ? 1 : -1)[0];
    if (!v) return tag('No records');
    if (!v.nextDue) return tag('Recorded');
    return v.nextDue < today() ? tag('Overdue', true) : tag('Up to date · next ' + dmy(v.nextDue));
  }
  const rec = (ic, t, m, r, extra = '') => `<div class="row"><span class="ic">${ic}</span><div class="grow" data-a="prec" data-v="${r.id}"><b>${c.esc(t)}</b><span class="mu">${m}</span></div>${extra}</div>`;
  const copy = (ic, label, val) => val ? `<div class="row"><span class="ic">${ic}</span><div class="grow"><b>${c.esc(val)}</b><span class="mu">${label}</span></div><button class="tag p" style="border:0" data-a="cp" data-v="${c.esc(val)}">Copy</button></div>` : '';

  function body(p) {
    const gr = mine('growth').sort((a, b) => a.date < b.date ? 1 : -1), t = today();
    if (tab === 'Pet') {
      const logs = mine('log').sort((a, b) => (a.at || '') < (b.at || '') ? 1 : -1).slice(0, 5);
      return `<div class="card" style="text-align:center">${p.photo ? `<img class="av" style="width:96px;height:96px" src="${p.photo}" alt="">` : `<div style="font-size:60px">${SPECIES[p.species] || '🐾'}</div>`}<h2>${c.esc(p.name)}</h2><span class="mu">${c.meta([p.species, p.gender, age(p.birth), gr[0] && gr[0].weight && gr[0].weight + ' kg'])}</span><br><button class="btn g" data-a="pphoto">📷 Pet photo</button><button class="btn g" data-a="editpet">Edit profile</button></div><div class="card"><div class="row"><span class="ic">💉</span><div class="grow"><b>Vaccinations</b></div>${vaccine()}</div>${[['🐾', 'Breed & colour', c.meta([p.breed && c.esc(p.breed), p.colour && c.esc(p.colour)])], ['✂️', 'Neutered', p.neutered], ['🔖', 'Microchip', p.chip && c.esc(p.chip)], ['😺', 'Personality', p.personality && c.esc(p.personality)], ['🍗', 'Dietary restrictions', p.diet && c.esc(p.diet)], ['📝', 'Notes', p.notes && c.esc(p.notes)]].filter(r => r[2]).map(r => `<div class="row"><span class="ic">${r[0]}</span><div class="grow"><b>${r[1]}</b><span class="mu">${r[2]}</span></div></div>`).join('')}</div><div class="card"><h2>Daily log</h2><div class="pills" style="padding:0 0 8px"><button class="pill" data-a="plog">+ Quick log</button><button class="pill" data-a="pexp">+ Pet expense</button></div>${logs.map(l => `<div class="row"><div class="grow"><b>${c.esc(l.kind)}</b><span class="mu">${c.meta([dmy(l.date), c.nameOf(l.createdBy), l.note && c.esc(l.note)])}</span></div></div>`).join('') || '<p class="mu">Feeding, water, litter box and walks you log appear here.</p>'}</div>`;
    }
    if (tab === 'Growth') {
      const pts = gr.filter(g => g.weight).slice(0, 8).reverse(), mx = Math.max(...pts.map(g => g.weight), 1);
      return `<div class="card"><h2>Weight (kg)</h2>${pts.length ? `<div class="bars">${pts.map(g => `<i style="height:${Math.max(8, g.weight / mx * 100)}%" title="${g.weight}"></i>`).join('')}</div><span class="mu">${pts.map(g => g.weight).join(' · ')}</span>` : '<p class="mu">Add a measurement to see the chart.</p>'}</div><div class="card">${gr.map(g => rec('📏', (g.weight ? g.weight + ' kg' : '') + (g.length ? ' · ' + g.length + ' cm' : ''), c.meta([dmy(g.date), g.note && c.esc(g.note)]), g)).join('') || '<p class="mu">No measurements yet.</p>'}</div>`;
    }
    if (tab === 'Health') {
      const H = mine('health'), due = latestDue(H).sort((a, b) => a.nextDue < b.nextDue ? -1 : 1);
      return `${due.length ? `<div class="card"><h2>Next due</h2>${due.slice(0, 5).map(h => rec('⏰', h.title, c.meta([h.kind, dmy(h.nextDue)]), h, h.nextDue < t ? tag('Overdue', true) : '')).join('')}</div>` : ''}<div class="card"><h2>History</h2>${H.sort((a, b) => a.date < b.date ? 1 : -1).map(h => rec('🩺', h.title, c.meta([h.kind, dmy(h.date), h.note && c.esc(h.note)]), h)).join('') || '<p class="mu">Vaccinations, deworming, flea &amp; tick, vet visits, allergies, medicines, dental and grooming go here.</p>'}</div>`;
    }
    if (tab === 'Documents') {
      return `<div class="card"><h2>Vet clinic</h2>${p.vet ? `<div class="row"><span class="ic">🏥</span><div class="grow"><b>${c.esc(p.vet)}</b></div></div>` + copy('📞', 'Clinic phone', p.vetPhone) + copy('📍', 'Clinic address', p.vetAddr) : '<p class="mu">No clinic added yet.</p>'}<button class="btn g" data-a="vet">${p.vet ? 'Edit' : 'Add'} clinic details</button></div><div class="card"><h2>Emergency vet</h2>${p.emName ? copy('🚑', p.emName, p.emPhone) || `<b>${c.esc(p.emName)}</b>` : '<p class="mu">Add an emergency vet in the clinic details.</p>'}</div><div class="card"><p class="mu">📎 Uploading reports, vaccination cards and receipts comes with the photo step.</p><p class="mu">⚠️ Please don’t store ID card numbers, bank details or passwords.</p></div>`;
    }
    if (tab === 'Appointments') {
      const A = mine('appt'), up = A.filter(a => a.status !== 'Done').sort((a, b) => a.date < b.date ? -1 : 1), hs = A.filter(a => a.status === 'Done').sort((a, b) => a.date < b.date ? 1 : -1);
      const row = a => `<div class="row ${a.status === 'Done' ? 'done' : ''}"><button class="chk ${a.status === 'Done' ? 'on' : ''}" data-a="pdone" data-v="${a.id}">${a.status === 'Done' ? '✓' : ''}</button><div class="grow" data-a="prec" data-v="${a.id}"><b>${c.esc(a.title)}</b><span class="mu">${c.meta([a.kind, dmy(a.date), a.time, a.note && c.esc(a.note)])}</span></div>${a.status !== 'Done' && a.date < t ? tag('Overdue', true) : ''}</div>`;
      return `<div class="card"><h2>Upcoming</h2>${up.map(row).join('') || '<p class="mu">Nothing planned.</p>'}</div><div class="card"><h2>History</h2>${hs.map(row).join('') || '<p class="mu">Finished appointments appear here.</p>'}</div>`;
    }
    const FD = mine('food'), low = f => +f.low > 0 && +f.qty <= +f.low, days = f => f.expiry ? Math.round((new Date(f.expiry + 'T00:00') - new Date(t + 'T00:00')) / 864e5) : null;
    return `<div class="card"><h2>Feeding</h2>${[['🕗', 'Times', p.feedTimes], ['🥣', 'Amount per meal', p.feedQty], ['😋', 'Appetite & favourites', p.appetite], ['🔄', 'Food changes', p.transition]].filter(r => r[2]).map(r => `<div class="row"><span class="ic">${r[0]}</span><div class="grow"><b>${r[1]}</b><span class="mu">${c.esc(r[2])}</span></div></div>`).join('') || '<p class="mu">No feeding details yet.</p>'}<button class="btn g" data-a="feed">Edit feeding details</button></div><div class="card"><h2>Food stock</h2>${FD.map(f => { const d = days(f); return rec('🥫', f.brand + (f.flavour ? ' · ' + f.flavour : ''), c.meta([`${low(f) ? `<span style="color:#d9534f;font-weight:700">${f.qty} ${f.unit}</span>` : f.qty + ' ' + f.unit}`, f.ftype, f.expiry && 'exp ' + dmy(f.expiry)]), f, (low(f) ? tag('Low stock', true) : '') + (d !== null && d <= 7 ? tag(d < 0 ? 'Expired' : 'Expires soon', true) : '')); }).join('') || '<p class="mu">Add the food you keep for your pet.</p>'}</div>`;
  }

  return {
    view() {
      const p = pet();
      const chips = c.pills([...pets.map(x => x.name), '+ Add pet'], p ? p.name : '', 'pet');
      if (!p) return `<h1>Pets</h1>${chips}<div class="card"><p>No pets yet. Tap <b>+ Add pet</b> to start. 🐾</p></div>`;
      return `<h1>Pets</h1>${chips}${c.pills(TABS, tab, 'ptab')}${body(p)}`;
    },
    fab() {
      if (!pet()) return '';
      const a = {Pet: ['plog', '+ Quick log'], Growth: ['padd', '+ Measurement', 'growth'], Health: ['padd', '+ Health record', 'health'], Appointments: ['padd', '+ Appointment', 'appt'], Food: ['padd', '+ Food item', 'food']}[tab];
      return a ? `<button class="btn fab" data-a="${a[0]}" data-v="${a[2] || ''}">${a[1]}</button>` : '';
    },
    // Pet items for the Home "Coming up" card
    upcoming() {
      const t = today(), out = [];
      latestDue(recs.filter(r => r.type === 'health')).forEach(r => { const p = pets.find(x => x.id === r.petId); if (p) out.push({d: r.nextDue, t: '', ic: '🐾', text: p.name + ': ' + r.title, sub: r.kind, over: r.nextDue < t}); });
      recs.filter(r => r.type === 'appt' && r.status !== 'Done' && r.date).forEach(r => { const p = pets.find(x => x.id === r.petId); if (p) out.push({d: r.date, t: r.time || '', ic: '🐾', text: p.name + ': ' + r.title, sub: r.kind, over: r.date < t}); });
      return out;
    },
    hasPets: () => pets.length > 0,
    search(q) {
      const h = s => String(s || '').toLowerCase().includes(q);
      return [...pets.filter(p => h(p.name) || h(p.breed)).map(p => ({ic: SPECIES[p.species] || '🐾', text: p.name, sub: 'Pet', go: 'sub:pets'})), ...recs.filter(r => h(r.title) || h(r.brand) || h(r.note)).map(r => { const p = pets.find(x => x.id === r.petId); return {ic: '🐾', text: r.title || r.brand, sub: (p ? p.name + ' · ' : '') + r.type, go: 'sub:pets'}; })];
    },
    subscribe(u) {
      const f = (n, set) => u.push(onSnapshot(col(n), s => { set(s.docs.map(d => ({id: d.id, ...d.data()}))); c.redraw(); }, err));
      f('pets', x => { pets = x.sort((a, b) => a.name.localeCompare(b.name)); });
      f('petRecords', x => { recs = x; });
    },
    reset() { pets = []; recs = []; pid = ''; },
    actions: {
      pet: v => { if (v === '+ Add pet') petForm(); else { const p = pets.find(x => x.name === v); if (p) pid = p.id; c.redraw(); } },
      ptab: v => { tab = v; c.redraw(); },
      editpet: () => petForm(pet()),
      pphoto: () => c.pickPhoto(ph => updateDoc(dref('pets', pet().id), {photo: ph, ...stamp()}).then(() => c.toast('Photo saved ✓')).catch(err)),
      plog: logForm, pexp: expForm, feed: feedForm, vet: vetForm,
      padd: v => recForm(v),
      prec: id => { const r = recs.find(x => x.id === id); if (r) recForm(r.type, r); },
      pdone: id => { const r = recs.find(x => x.id === id); if (r) updateDoc(dref('petRecords', id), {status: r.status === 'Done' ? 'Upcoming' : 'Done', ...stamp()}).catch(err); },
      cp: v => { navigator.clipboard && navigator.clipboard.writeText(v).then(() => c.toast('Copied ✓')).catch(() => c.toast('Could not copy')); }
    }
  };
}
