// medicine.js - Medicine routine for Rumah Kita (added in version 2.0)
// Private: saved in people/{your id}/private, which only you can read.
import {collection, doc, setDoc, addDoc, updateDoc, deleteDoc, onSnapshot, query, where, serverTimestamp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const DN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SHOW = [1, 2, 3, 4, 5, 6, 0];
const SCHED = ['Every day', 'Cycle (days on, then days off)', 'Specific days'];
const SKEY = {'Every day': 'daily', 'Cycle (days on, then days off)': 'cycle', 'Specific days': 'days'};
const $ = s => document.querySelector(s);

export function initMedicine(c) {
  let meds = [], logs = [];
  const uid = () => c.user().uid;
  const priv = () => collection(c.db, 'people', uid(), 'private');
  const pref = id => doc(c.db, 'people', uid(), 'private', id);
  const err = e => console.error(e);
  const today = () => c.ymd(new Date());
  const diff = (a, b) => Math.round((new Date(b + 'T00:00') - new Date(a + 'T00:00')) / 864e5);
  const addD = (d, n) => { const x = new Date(d + 'T00:00'); x.setDate(x.getDate() + n); return c.ymd(x); };
  const opt = (a, s) => a.map(x => `<option ${x === s ? 'selected' : ''}>${x}</option>`).join('');
  const slots = m => { const t = String(m.times || '').split(',').map(x => x.trim()).filter(Boolean); return t.length ? t : ['']; };
  const lid = (m, d, t) => `ml_${m.id}_${d}_${t.replace(':', '') || 'x'}`;
  const taken = (m, d, t) => logs.some(l => l.id === lid(m, d, t));

  // Is this medicine due on day d? Handles daily, specific days and on/off cycles (like a 21 + 7 pill pack)
  function plan(m, d) {
    if (m.start && d < m.start) return {on: false, label: 'Starts ' + m.start};
    if (m.end && d > m.end) return {on: false, label: 'Finished'};
    if (m.schedule === 'cycle') {
      const on = +m.on || 21, off = +m.off || 7, pos = diff(m.start || d, d) % (on + off);
      return pos < on ? {on: true, label: `Day ${pos + 1} of ${on}`, cycle: true} : {on: false, label: `Break day ${pos - on + 1} of ${off}`, cycle: true};
    }
    if (m.schedule === 'days') return {on: (m.days || []).includes(new Date(d + 'T00:00').getDay()), label: ''};
    return {on: true, label: ''};
  }
  const describe = m => m.schedule === 'cycle' ? `${m.on || 21} days on, ${m.off || 7} days off` : m.schedule === 'days' ? SHOW.filter(d => (m.days || []).includes(d)).map(d => DN[d]).join(', ') : 'Every day';

  // ----- form -----
  function form(m) {
    const v = m || {schedule: 'daily', on: 21, off: 7, start: today(), times: '09:00', days: [1, 2, 3, 4, 5, 6, 0]};
    const sel = Object.keys(SKEY).find(k => SKEY[k] === v.schedule);
    c.sheet(m ? 'Edit medicine' : 'New medicine', `<label class="mu">Medicine name</label><input id="m-n" value="${c.esc(v.name)}" placeholder="e.g. Birth control pill"><label class="mu">Dose</label><input id="m-d" value="${c.esc(v.dose)}" placeholder="e.g. 1 tablet"><label class="mu">Schedule</label><select id="m-s">${opt(SCHED, sel)}</select><div data-g="cycle"><label class="mu">Days taking it</label><input id="m-on" type="number" inputmode="numeric" value="${v.on || 21}"><label class="mu">Break days (then it starts again)</label><input id="m-off" type="number" inputmode="numeric" value="${v.off || 7}"></div><div data-g="days"><label class="mu">Days of the week</label><div style="display:flex;flex-wrap:wrap;gap:6px 14px;margin:6px 0 12px">${SHOW.map(d => `<label style="display:inline-flex;align-items:center;gap:4px"><input type="checkbox" class="md" value="${d}" ${(v.days || []).includes(d) ? 'checked' : ''} style="width:auto;margin:0">${DN[d]}</label>`).join('')}</div></div><label class="mu">First day of this pack or course</label><input id="m-st" type="date" value="${c.esc(v.start)}"><label class="mu">Stop date (optional)</label><input id="m-en" type="date" value="${c.esc(v.end)}"><label class="mu">Time(s) of day (e.g. 08:00, 20:00)</label><input id="m-t" value="${c.esc(v.times)}"><label class="mu">Notes</label><input id="m-no" value="${c.esc(v.note)}"><p class="mu">🔒 Private. Only you can see your medicines.</p>`, () => {
      const name = $('#m-n').value.trim(), schedule = SKEY[$('#m-s').value];
      if (!name) { c.toast('Please add the medicine name'); return false; }
      const days = [...document.querySelectorAll('.sheet .md:checked')].map(x => +x.value);
      if (schedule === 'days' && !days.length) { c.toast('Please tick at least one day'); return false; }
      const data = {type: 'medroutine', name, dose: $('#m-d').value.trim(), schedule, on: parseInt($('#m-on').value) || 21, off: parseInt($('#m-off').value) || 7, days, start: $('#m-st').value || today(), end: $('#m-en').value, times: $('#m-t').value.trim(), note: $('#m-no').value.trim(), shared: false, updatedAt: serverTimestamp()};
      if (m) updateDoc(pref(m.id), data).catch(err);
      else addDoc(priv(), {...data, createdAt: serverTimestamp()}).catch(err);
    }, m && (() => deleteDoc(pref(m.id)).catch(err)));
    const run = () => document.querySelectorAll('.sheet [data-g]').forEach(e => { e.style.display = e.dataset.g === SKEY[$('#m-s').value] ? '' : 'none'; });
    $('#m-s').onchange = run; run();
  }

  // ----- screens -----
  function todayRows(withBreaks) {
    const t = today();
    return meds.flatMap(m => {
      const p = plan(m, t);
      if (!p.on) return withBreaks && p.cycle ? [`<div class="row"><span class="ic">☕</span><div class="grow"><b>${c.esc(m.name)}</b><span class="mu">${p.label} · nothing to take today</span></div></div>`] : [];
      return slots(m).map(s => `<div class="row ${taken(m, t, s) ? 'done' : ''}"><button class="chk ${taken(m, t, s) ? 'on' : ''}" data-a="mdtake" data-v="${m.id}|${s}">${taken(m, t, s) ? '✓' : ''}</button><div class="grow" data-a="sub" data-v="medicine"><b>${c.esc(m.name)}${m.dose ? ' · ' + c.esc(m.dose) : ''}</b><span class="mu">${c.meta([s || 'Anytime', p.label])}</span></div></div>`);
    });
  }
  function week(m) {
    const t = today();
    return [6, 5, 4, 3, 2, 1, 0].map(i => {
      const d = addD(t, -i), p = plan(m, d), all = slots(m).every(s => taken(m, d, s));
      const sym = !p.on ? '○' : all ? '✓' : d === t ? '·' : '✗';
      return `<span style="text-align:center;min-width:30px"><span class="mu" style="display:block;font-size:11px">${DN[new Date(d + 'T00:00').getDay()][0]}</span><b style="${sym === '✗' ? 'color:#d9534f' : sym === '✓' ? 'color:var(--te)' : 'color:var(--mu)'}">${sym}</b></span>`;
    }).join('');
  }
  return {
    view() {
      const t = today();
      const cards = meds.map(m => {
        const p = plan(m, t);
        return `<div class="card"><div style="display:flex;justify-content:space-between;gap:8px"><div class="grow" data-a="mded" data-v="${m.id}"><b>${c.esc(m.name)}</b>${m.dose ? ' · ' + c.esc(m.dose) : ''}<br><span class="mu">${c.meta([describe(m), m.times && c.esc(m.times), m.start && 'from ' + m.start, m.end && 'until ' + m.end, m.note && c.esc(m.note)])}</span></div></div><p class="mu" style="margin:8px 0 4px">${p.on ? '💊 Today: ' : p.cycle ? '☕ Today: ' : '○ Today: '}${p.label || (p.on ? 'take it' : 'not scheduled')}</p><div style="display:flex;gap:6px;margin:6px 0">${week(m)}</div><span class="mu">✓ taken · ✗ missed · ○ not due</span>${m.schedule === 'cycle' ? `<div class="pills" style="padding:10px 0 0"><button class="pill" data-a="mdnew" data-v="${m.id}">Start a new pack today</button></div>` : ''}</div>`;
      }).join('');
      return `<h1>Medicine</h1><div class="card"><h2>Today</h2>${todayRows(true).join('') || '<p class="mu">Nothing to take today.</p>'}</div>${cards || '<div class="card"><p class="mu">No medicines yet. Tap + Medicine. You can set a daily routine, or a cycle such as 21 days on and 7 days off.</p></div>'}<p class="mu">🔒 Private. Only you can see this page. It is a reminder tool, not medical advice.</p>`;
    },
    fab: () => '<button class="btn fab" data-a="mdadd">+ Medicine</button>',
    homeCard() {
      const rows = todayRows(false);
      return rows.length ? `<div class="card"><h2>Medicine today</h2>${rows.join('')}</div>` : '';
    },
    subscribe(u) {
      u.push(onSnapshot(query(priv(), where('type', '==', 'medroutine')), s => { meds = s.docs.map(d => ({id: d.id, ...d.data()})); c.redraw(); }, err));
      u.push(onSnapshot(query(priv(), where('date', '>=', addD(today(), -30))), s => { logs = s.docs.map(d => ({id: d.id, ...d.data()})).filter(l => l.type === 'medlog'); c.redraw(); }, err));
    },
    reset() { meds = []; logs = []; },
    actions: {
      mdadd: () => form(),
      mded: id => form(meds.find(x => x.id === id)),
      mdtake: v => {
        const [id, s] = v.split('|'), m = meds.find(x => x.id === id); if (!m) return;
        const key = lid(m, today(), s || '');
        if (taken(m, today(), s || '')) deleteDoc(pref(key)).catch(err);
        else setDoc(pref(key), {type: 'medlog', medId: id, date: today(), time: s || '', shared: false, at: serverTimestamp()}).catch(err);
      },
      mdnew: id => { updateDoc(pref(id), {start: today(), updatedAt: serverTimestamp()}).catch(err); c.toast('New pack started today ✓'); }
    }
  };
}
