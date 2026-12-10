// profiles.js - Our Profiles and private medical records for Rumah Kita (added in version 0.9)
// Privacy: everything below is saved in people/{your id}/private. The database rules let only
// the owner read it, unless the owner marks a record as shared.
import {collection, doc, addDoc, updateDoc, setDoc, deleteDoc, onSnapshot, query, where, serverTimestamp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const TABS = ['Overview', 'Records', 'Tracking', 'Appointments'];
const KINDS = ['Medical history', 'Condition', 'Allergy', 'Medication', 'Supplement', 'Doctor / clinic', 'Consultation note', 'Insurance', 'Medical expense', 'Check-up', 'Other'];
const ICON = {'Medical history': '📋', Condition: '🩺', Allergy: '⚠️', Medication: '💊', Supplement: '🌿', 'Doctor / clinic': '🏥', 'Consultation note': '📝', Insurance: '🛡️', 'Medical expense': '🧾', 'Check-up': '🔍', Other: '📄'};
const FILTERS = {All: null, Conditions: ['Medical history', 'Condition'], Allergies: ['Allergy'], Medication: ['Medication', 'Supplement'], Doctors: ['Doctor / clinic', 'Consultation note'], Insurance: ['Insurance'], Other: ['Medical expense', 'Check-up', 'Other']};
const GROUP = {Medication: 'med', Supplement: 'med', 'Doctor / clinic': 'doc', Insurance: 'ins', 'Medical expense': 'exp'};
const SHARE = ['Private (only me)', 'Shared with my partner'];
const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const RED = 'background:rgba(217,83,79,.14);color:#d9534f';
const $ = s => document.querySelector(s);

export function initProfiles(c) {
  let mine = [], theirs = [], otherId = '', unsubOther = null, who = 'me', tab = 'Overview', filt = 'All';
  const priv = u => collection(c.db, 'people', u, 'private');
  const pref = (u, id) => doc(c.db, 'people', u, 'private', id);
  const err = e => console.error(e);
  const uid = () => c.user().uid;
  const today = () => c.ymd(new Date());
  const dmy = d => { if (!d) return ''; const x = new Date(d + 'T00:00'); return x.getDate() + ' ' + MN[x.getMonth()]; };
  const opt = (a, sel) => a.map(x => `<option ${x === sel ? 'selected' : ''}>${x}</option>`).join('');
  const age = d => d ? Math.floor((new Date() - new Date(d + 'T00:00')) / 31557600000) : '';
  const tag = (t, red) => `<span class="tag ${red ? '' : 'p'}" ${red ? `style="${RED}"` : ''}>${t}</span>`;

  // Start listening to the partner's SHARED records only (the rules also enforce this)
  function ensurePartner() {
    const o = Object.keys(c.people()).find(u => u !== uid()) || '';
    if (o === otherId) return;
    if (unsubOther) unsubOther();
    otherId = o; theirs = []; unsubOther = null;
    if (o) unsubOther = onSnapshot(query(priv(o), where('shared', '==', true)), s => { theirs = s.docs.map(d => ({id: d.id, ...d.data()})); c.redraw(); }, err);
  }

  // ----- forms -----
  const F = (fields, v = {}) => fields.map(([k, l, t, o, g]) => `<div data-g="${g || ''}"><label class="mu">${l}</label>` + (t === 'sel' ? `<select id="p-${k}">${opt(o, v[k])}</select>` : t === 'area' ? `<textarea id="p-${k}" rows="2">${c.esc(v[k])}</textarea>` : `<input id="p-${k}" type="${t || 'text'}" ${t === 'number' ? 'inputmode="decimal" step="any"' : ''} value="${c.esc(v[k])}">`) + '</div>').join('');
  const read = fields => Object.fromEntries(fields.map(([k, , t]) => [k, t === 'number' ? (parseFloat($('#p-' + k).value) || 0) : $('#p-' + k).value.trim()]));
  const sharedOf = v => String(v || '').startsWith('Shared');
  function form(title, fields, v, required, save, del, sync) {
    c.sheet(title, F(fields, v), () => {
      const d = read(fields);
      if (!d[required]) { c.toast('Please fill in the first field'); return false; }
      save(d);
    }, del);
    if (sync) {
      const run = () => document.querySelectorAll('.sheet [data-g]').forEach(e => { e.style.display = !e.dataset.g || e.dataset.g === (GROUP[$('#p-kind').value] || '') ? '' : 'none'; });
      $('#p-kind').onchange = run; run();
    }
  }
  const stamp = () => ({updatedAt: serverTimestamp()});
  function put(type, r, d) {
    const data = {...d, shared: sharedOf(d.shared), type};
    if (r) updateDoc(pref(uid(), r.id), {...data, ...stamp()}).catch(err);
    else addDoc(priv(uid()), {...data, createdAt: serverTimestamp()}).catch(err);
  }
  const del = r => r && (() => deleteDoc(pref(uid(), r.id)).catch(err));
  const shareVal = r => r && r.shared ? SHARE[1] : SHARE[0];

  const RF = [['title', 'Title'], ['kind', 'Type', 'sel', KINDS], ['date', 'Date', 'date'], ['dosage', 'Dosage (e.g. 500 mg)', '', null, 'med'], ['frequency', 'How often (e.g. twice a day)', '', null, 'med'], ['start', 'Start date', 'date', null, 'med'], ['end', 'End date (optional)', 'date', null, 'med'], ['provider', 'Insurance provider', '', null, 'ins'], ['expiry', 'Policy expiry date', 'date', null, 'ins'], ['phone', 'Phone', '', null, 'doc'], ['amount', 'Amount (RM)', 'number', null, 'exp'], ['details', 'Details or notes', 'area'], ['shared', 'Who can see it', 'sel', SHARE]];
  const MF = [['value', 'Value (e.g. 62 or 120/80)'], ['kind', 'Measurement', 'sel', ['Weight (kg)', 'Blood pressure', 'Blood glucose', 'Other']], ['date', 'Date', 'date'], ['note', 'Note'], ['shared', 'Who can see it', 'sel', SHARE]];
  const AF = [['title', 'What (e.g. Dentist check-up)'], ['kind', 'Type', 'sel', ['Doctor', 'Dental', 'Eye check-up', 'Health screening', 'Other']], ['date', 'Date', 'date'], ['time', 'Time', 'time'], ['place', 'Clinic or place'], ['status', 'Status', 'sel', ['Upcoming', 'Done']], ['note', 'Notes', 'area'], ['shared', 'Who can see it', 'sel', SHARE]];
  const PF = [['name', 'Display name'], ['birth', 'Birthday', 'date'], ['gender', 'Gender', 'sel', ['Female', 'Male', 'Other', 'Prefer not to say']], ['blood', 'Blood group (optional)'], ['emergency', 'Emergency contact (name and phone)'], ['notes', 'Personal notes', 'area'], ['shared', 'Blood group, emergency contact and notes', 'sel', SHARE]];

  function recForm(type, r) {
    const t = {record: ['record', RF, 'title', {kind: 'Medication', date: today()}, true], measure: ['measurement', MF, 'value', {kind: 'Weight (kg)', date: today()}, false], appt: ['appointment', AF, 'title', {date: today(), status: 'Upcoming'}, false]}[type];
    const v = r ? {...r, shared: shareVal(r)} : t[3];
    form((r ? 'Edit ' : 'New ') + t[0], t[1], v, t[2], d => put(type, r, d), del(r), t[4]);
  }
  function profForm() {
    const p = c.people()[uid()] || {}, x = mine.find(r => r.type === 'profile') || {};
    form('My profile', PF, {name: p.name, birth: p.birth, gender: p.gender, blood: x.blood, emergency: x.emergency, notes: x.notes, shared: shareVal(x)}, 'name', d => {
      setDoc(doc(c.db, 'people', uid()), {name: d.name, birth: d.birth, gender: d.gender}, {merge: true}).catch(err);
      setDoc(pref(uid(), 'profile'), {type: 'profile', blood: d.blood, emergency: d.emergency, notes: d.notes, shared: sharedOf(d.shared)}, {merge: true}).catch(err);
    });
  }

  // ----- screens -----
  const list = () => (who === 'me' ? mine : theirs);
  const share = r => who === 'me' ? `<button class="tag ${r.shared ? '' : 'p'}" style="border:0" data-a="prshare" data-v="${r.id}">${r.shared ? 'Shared' : '🔒 Private'}</button>` : tag('Shared');
  const row = (ic, t, m, r, extra = '') => `<div class="row"><span class="ic">${ic}</span><div class="grow" ${who === 'me' ? `data-a="pred" data-v="${r.id}"` : ''}><b>${c.esc(t)}</b><span class="mu">${m}</span></div>${extra}${share(r)}</div>`;

  function body(vid) {
    const L = list(), p = c.people()[vid] || {}, t = today();
    if (tab === 'Overview') {
      const x = L.find(r => r.type === 'profile'), vis = who === 'me' || (x && x.shared);
      return `<div class="card" style="text-align:center">${c.av(vid, 'xl')}<h2 style="margin-top:8px">${c.esc(p.name || '')}</h2><span class="mu">${c.meta([p.birth && 'Age ' + age(p.birth), p.gender])}</span>${who === 'me' ? '<br><button class="btn g" data-a="prprof">Edit my profile</button>' : ''}</div><div class="card">${vis && x ? [['🩸', 'Blood group', x.blood], ['📞', 'Emergency contact', x.emergency], ['📝', 'Personal notes', x.notes]].filter(r => r[2]).map(r => `<div class="row"><span class="ic">${r[0]}</span><div class="grow"><b>${r[1]}</b><span class="mu">${c.esc(r[2])}</span></div></div>`).join('') || '<p class="mu">Nothing added yet.</p>' : '<p class="mu">🔒 These details are private.</p>'}</div><div class="card"><p class="mu" style="margin:0">🔒 Your medical records are private by default. Only you can see them, unless you choose to share a record. This is for personal organisation, not medical advice.</p></div>`;
    }
    if (tab === 'Records') {
      const kinds = FILTERS[filt], R = L.filter(r => r.type === 'record' && (!kinds || kinds.includes(r.kind))).sort((a, b) => (a.date || '') < (b.date || '') ? 1 : -1);
      return `${c.pills(Object.keys(FILTERS), filt, 'prf')}<div class="card">${R.map(r => row(ICON[r.kind] || '📄', r.title, c.meta([r.kind, r.date && dmy(r.date), r.dosage && c.esc(r.dosage), r.frequency && c.esc(r.frequency), r.start && 'from ' + dmy(r.start), r.end && 'to ' + dmy(r.end), r.provider && c.esc(r.provider), r.expiry && 'expires ' + dmy(r.expiry), r.amount && 'RM ' + r.amount, r.phone && c.esc(r.phone), r.details && c.esc(r.details)]), r, r.expiry && r.expiry < t ? tag('Expired', true) : '')).join('') || `<p class="mu">${who === 'me' ? 'No records yet. Tap + Record.' : 'Nothing has been shared with you here.'}</p>`}</div>`;
    }
    if (tab === 'Tracking') {
      const M = L.filter(r => r.type === 'measure').sort((a, b) => (a.date || '') < (b.date || '') ? 1 : -1), wt = M.filter(m => m.kind === 'Weight (kg)' && parseFloat(m.value)).slice(0, 8).reverse(), mx = Math.max(...wt.map(m => parseFloat(m.value)), 1);
      return `<div class="card"><h2>Weight (kg)</h2>${wt.length ? `<div class="bars">${wt.map(m => `<i style="height:${Math.max(8, parseFloat(m.value) / mx * 100)}%"></i>`).join('')}</div><span class="mu">${wt.map(m => m.value).join(' · ')}</span>` : '<p class="mu">Add weight measurements to see the chart.</p>'}</div><div class="card">${M.map(m => row('📈', m.value + ' · ' + m.kind, c.meta([dmy(m.date), m.note && c.esc(m.note)]), m)).join('') || '<p class="mu">Weight, blood pressure, blood glucose and other measurements go here.</p>'}</div>`;
    }
    const A = L.filter(r => r.type === 'appt'), up = A.filter(a => a.status !== 'Done').sort((a, b) => a.date < b.date ? -1 : 1), hs = A.filter(a => a.status === 'Done').sort((a, b) => a.date < b.date ? 1 : -1);
    const ar = a => `<div class="row ${a.status === 'Done' ? 'done' : ''}">${who === 'me' ? `<button class="chk ${a.status === 'Done' ? 'on' : ''}" data-a="prdone" data-v="${a.id}">${a.status === 'Done' ? '✓' : ''}</button>` : ''}<div class="grow" ${who === 'me' ? `data-a="pred" data-v="${a.id}"` : ''}><b>${c.esc(a.title)}</b><span class="mu">${c.meta([a.kind, dmy(a.date), a.time, a.place && c.esc(a.place), a.note && c.esc(a.note)])}</span></div>${a.status !== 'Done' && a.date < t ? tag('Overdue', true) : ''}${share(a)}</div>`;
    return `<div class="card"><h2>Upcoming</h2>${up.map(ar).join('') || '<p class="mu">Nothing planned.</p>'}</div><div class="card"><h2>History</h2>${hs.map(ar).join('') || '<p class="mu">Finished appointments appear here.</p>'}</div>`;
  }

  return {
    view() {
      ensurePartner();
      const vid = who === 'me' || !otherId ? uid() : otherId;
      if (!otherId) who = 'me';
      const names = [c.nameOf(uid()), ...(otherId ? [c.nameOf(otherId)] : [])];
      return `<h1>Our Profiles</h1>${c.pills(names, who === 'me' ? names[0] : names[1], 'prp')}${c.pills(TABS, tab, 'prt')}${body(vid)}`;
    },
    fab() {
      if (who !== 'me') return '';
      const a = {Records: ['record', '+ Record'], Tracking: ['measure', '+ Measurement'], Appointments: ['appt', '+ Appointment']}[tab];
      return a ? `<button class="btn fab" data-a="prnew" data-v="${a[0]}">${a[1]}</button>` : '';
    },
    // Only YOUR OWN appointments and insurance expiry dates, shown on your Home screen
    upcoming() {
      const out = [], t = today();
      mine.forEach(r => {
        if (r.type === 'appt' && r.status !== 'Done' && r.date) out.push({d: r.date, t: r.time || '', ic: '🩺', text: r.title, sub: 'Medical · private', over: r.date < t});
        if (r.type === 'record' && r.kind === 'Insurance' && r.expiry) out.push({d: r.expiry, t: '', ic: '🛡️', text: (r.title || 'Insurance') + ' expires', sub: 'Medical · private', over: r.expiry < t});
      });
      return out.filter(x => x.d <= c.ymd(new Date(Date.now() + 180 * 864e5)));
    },
    subscribe(u) {
      u.push(onSnapshot(priv(uid()), s => { mine = s.docs.map(d => ({id: d.id, ...d.data()})); c.redraw(); }, err));
      u.push(() => { if (unsubOther) unsubOther(); unsubOther = null; otherId = ''; theirs = []; });
    },
    reset() { mine = []; theirs = []; otherId = ''; who = 'me'; },
    actions: {
      prp: v => { who = v === c.nameOf(uid()) ? 'me' : 'other'; c.redraw(); },
      prt: v => { tab = v; c.redraw(); },
      prf: v => { filt = v; c.redraw(); },
      prnew: v => recForm(v),
      prprof: profForm,
      pred: id => { const r = mine.find(x => x.id === id); if (r) recForm(r.type, r); },
      prshare: id => { const r = mine.find(x => x.id === id); if (r) updateDoc(pref(uid(), id), {shared: !r.shared, ...stamp()}).catch(err); },
      prdone: id => { const r = mine.find(x => x.id === id); if (r) updateDoc(pref(uid(), id), {status: r.status === 'Done' ? 'Upcoming' : 'Done', ...stamp()}).catch(err); }
    }
  };
}
