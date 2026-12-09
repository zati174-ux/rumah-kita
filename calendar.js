// calendar.js - Calendar and events for Rumah Kita (added in version 0.5)
import {collection, doc, addDoc, updateDoc, deleteDoc, onSnapshot, serverTimestamp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const CATS = {Birthday: ['🎂', 'Pink'], Anniversary: ['💞', 'Pink'], Appointment: ['🩺', 'Blue'], 'Date night': ['🍝', 'Purple'], Family: ['👪', 'Orange'], Travel: ['✈️', 'Teal'], Other: ['📌', 'Grey']};
const COLORS = {Blue: '#2f7de1', Teal: '#10a38c', Purple: '#8a7ff0', Orange: '#f4a259', Pink: '#e879a8', Grey: '#5b7191'};
const REPEATS = ['No repeat', 'Yearly', 'Monthly', 'Weekly'];
const STATUS = ['Upcoming', 'Completed', 'Cancelled'];
const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MFULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DN = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const $ = s => document.querySelector(s);
const P = d => new Date(d + 'T00:00');
const pad = n => String(n).padStart(2, '0');
const colorName = hex => Object.keys(COLORS).find(k => COLORS[k] === hex) || 'Blue';

export function initCalendar(c) {
  let events = [], view = 'Month', sel = c.ymd(new Date()), cm = sel.slice(0, 7);
  const col = () => collection(c.db, 'household', 'main', 'events');
  const dref = id => doc(c.db, 'household', 'main', 'events', id);
  const err = e => console.error(e);
  const uid = () => c.user().uid;
  const opt = (a, sel) => a.map(x => `<option ${x === sel ? 'selected' : ''}>${x}</option>`).join('');
  const dmy = d => { const x = P(d); return x.getDate() + ' ' + MN[x.getMonth()]; };
  // Shared, or personal for either of you
  const ownerOpts = e => {
    const own = e && e.visibility === 'personal' ? (e.owner || e.createdBy) : '';
    return `<option value="shared" ${e && e.visibility !== 'personal' ? 'selected' : ''}>Shared</option>` + Object.keys(c.people()).sort().map(u => `<option value="p:${u}" ${own === u ? 'selected' : ''}>Personal – ${c.esc(c.nameOf(u))}</option>`).join('');
  };
  const today0 = () => { const t = new Date(); t.setHours(0, 0, 0, 0); return t; };

  // Does event e happen on day k? (handles yearly, monthly and weekly repeats)
  const occurs = (e, k) => {
    if (e.date === k) return true;
    if (e.date > k) return false;
    const a = P(e.date), b = P(k);
    if (e.repeat === 'Yearly') return a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
    if (e.repeat === 'Monthly') return a.getDate() === b.getDate();
    if (e.repeat === 'Weekly') return Math.round((b - a) / 864e5) % 7 === 0;
    return false;
  };
  const evOn = k => events.filter(e => occurs(e, k)).sort((a, b) => (a.time || '') < (b.time || '') ? -1 : 1);

  // ----- Add to Google Calendar link and .ics file -----
  const stamp = (d, t) => d.replace(/-/g, '') + (t ? 'T' + t.replace(':', '') + '00' : '');
  const plusHour = (d, t) => { const x = new Date(d + 'T' + t + ':00'); x.setHours(x.getHours() + 1); return c.ymd(x) + ' ' + pad(x.getHours()) + ':' + pad(x.getMinutes()); };
  const nextDay = d => { const x = P(d); x.setDate(x.getDate() + 1); return c.ymd(x); };
  const RR = {Yearly: 'FREQ=YEARLY', Monthly: 'FREQ=MONTHLY', Weekly: 'FREQ=WEEKLY'};
  function gcal(e) {
    let dates;
    if (e.time) { const [ed, et] = plusHour(e.date, e.time).split(' '); dates = stamp(e.date, e.time) + '/' + stamp(ed, et); }
    else dates = stamp(e.date) + '/' + stamp(nextDay(e.date));
    return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(e.title) + '&dates=' + dates + '&location=' + encodeURIComponent(e.place || '') + '&details=' + encodeURIComponent(e.note || '') + '&ctz=Asia/Kuala_Lumpur' + (RR[e.repeat] ? '&recur=' + encodeURIComponent('RRULE:' + RR[e.repeat]) : '');
  }
  function ics(id) {
    const e = events.find(x => x.id === id);
    if (!e) return;
    const esc = s => String(s || '').replace(/\\/g, '\\\\').replace(/[,;]/g, m => '\\' + m).replace(/\n/g, '\\n');
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Rumah Kita//EN', 'BEGIN:VEVENT', 'UID:' + e.id + '@rumah-kita', 'DTSTAMP:' + new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z'];
    if (e.time) { const [ed, et] = plusHour(e.date, e.time).split(' '); L.push('DTSTART:' + stamp(e.date, e.time), 'DTEND:' + stamp(ed, et)); }
    else L.push('DTSTART;VALUE=DATE:' + stamp(e.date), 'DTEND;VALUE=DATE:' + stamp(nextDay(e.date)));
    L.push('SUMMARY:' + esc(e.title));
    if (e.place) L.push('LOCATION:' + esc(e.place));
    if (e.note) L.push('DESCRIPTION:' + esc(e.note));
    if (RR[e.repeat]) L.push('RRULE:' + RR[e.repeat]);
    L.push('END:VEVENT', 'END:VCALENDAR');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([L.join('\r\n')], {type: 'text/calendar'}));
    a.download = (e.title || 'event').replace(/[^\w-]+/g, '-') + '.ics';
    a.click();
  }

  // ----- Screens -----
  function evRow(e) {
    const [ic] = CATS[e.category] || CATS.Other, cancelled = e.status === 'Cancelled', done = e.status === 'Completed';
    const who = e.visibility === 'personal' ? 'Personal · ' + c.nameOf(e.owner || e.createdBy) : 'Shared';
    return `<div class="row ${cancelled || done ? 'done' : ''}"><span class="ic">${ic}</span><div class="grow" data-a="ev" data-v="${e.id}"><b><span style="color:${c.esc(e.color || COLORS.Blue)}">●</span> ${c.esc(e.title)}</b><span class="mu">${c.meta([e.time || 'All day', e.place && c.esc(e.place), who, 'by ' + c.nameOf(e.createdBy), e.repeat !== 'No repeat' && e.repeat, cancelled && 'Cancelled', done && 'Completed'])}</span></div><span style="display:flex;flex-direction:column;gap:4px"><a class="tag" href="${c.esc(gcal(e))}" target="_blank" rel="noopener">+ Google</a><button class="tag p" style="border:0" data-a="ics" data-v="${e.id}">.ics file</button></span></div>`;
  }
  const dayCard = k => `<div class="card"><h2>${k === c.ymd(new Date()) ? 'Today' : dmy(k)}</h2>${evOn(k).map(evRow).join('') || '<p class="mu">A quiet day 🌿</p>'}</div>`;

  function monthView() {
    const [y, m] = cm.split('-').map(Number), off = new Date(y, m - 1, 1).getDay(), dim = new Date(y, m, 0).getDate(), t = c.ymd(new Date());
    let cells = DN.map(d => `<b>${d}</b>`).join('') + '<span></span>'.repeat(off);
    for (let d = 1; d <= dim; d++) {
      const k = cm + '-' + pad(d), E = evOn(k).filter(e => e.status !== 'Cancelled').slice(0, 3);
      cells += `<button class="${k === sel ? 'sel' : ''} ${k === t ? 'td' : ''}" data-a="cd" data-v="${k}">${d}<span class="dots">${E.map(e => `<i style="background:${c.esc(e.color || COLORS.Blue)}"></i>`).join('')}</span></button>`;
    }
    return `<div class="card"><div class="row" style="border:0;justify-content:space-between"><button class="pill" data-a="cm" data-v="-1">‹</button><h2 style="margin:0">${MFULL[m - 1]} ${y}</h2><button class="pill" data-a="cm" data-v="1">›</button></div><div class="cal">${cells}</div></div>${dayCard(sel)}`;
  }
  function weekView() {
    const s = P(sel); s.setDate(s.getDate() - s.getDay());
    const days = [...Array(7)].map((_, i) => { const d = new Date(s); d.setDate(s.getDate() + i); return c.ymd(d); });
    return `<div class="card"><div class="row" style="border:0;justify-content:space-between"><button class="pill" data-a="cw" data-v="-7">‹</button><h2 style="margin:0">${dmy(days[0])} – ${dmy(days[6])}</h2><button class="pill" data-a="cw" data-v="7">›</button></div></div>${days.map(k => dayCard(k)).join('')}`;
  }
  function countdowns() {
    const t = today0();
    const L = events.filter(e => e.repeat === 'Yearly' && (e.category === 'Birthday' || e.category === 'Anniversary') && e.status !== 'Cancelled').map(e => {
      const a = P(e.date); let d = new Date(t.getFullYear(), a.getMonth(), a.getDate());
      if (d < t) d = new Date(t.getFullYear() + 1, a.getMonth(), a.getDate());
      return {e, n: Math.round((d - t) / 864e5)};
    }).sort((a, b) => a.n - b.n).slice(0, 5);
    if (!L.length) return '';
    return `<div class="card"><h2>Birthdays &amp; anniversaries</h2>${L.map(x => `<div class="row"><span class="ic">${CATS[x.e.category][0]}</span><div class="grow"><b>${c.esc(x.e.title)}</b><span class="mu">${dmy(x.e.date)}</span></div><b>${x.n ? 'in ' + x.n + ' day' + (x.n > 1 ? 's' : '') : 'Today 🎉'}</b></div>`).join('')}</div>`;
  }

  // ----- Add / edit form -----
  function evSheet(e) {
    const cat = e ? e.category : 'Appointment';
    c.sheet(e ? 'Edit event' : 'New event', `<label class="mu">Title</label><input id="v-t" value="${c.esc(e && e.title)}"><label class="mu">Date</label><input id="v-d" type="date" value="${c.esc(e ? e.date : sel)}"><label class="mu">Time (leave empty for an all-day event)</label><input id="v-m" type="time" value="${c.esc(e && e.time)}"><label class="mu">Place</label><input id="v-p" value="${c.esc(e && e.place)}"><label class="mu">Category</label><select id="v-c">${opt(Object.keys(CATS), cat)}</select><label class="mu">Repeat</label><select id="v-r">${opt(REPEATS, e ? e.repeat : 'No repeat')}</select><label class="mu">Shared or personal</label><select id="v-s">${ownerOpts(e)}</select><label class="mu">Colour</label><select id="v-k">${opt(Object.keys(COLORS), e ? colorName(e.color) : CATS[cat][1])}</select><label class="mu">Status</label><select id="v-u">${opt(STATUS, e && e.status)}</select><label class="mu">Note</label><textarea id="v-n" rows="2">${c.esc(e && e.note)}</textarea>`, () => {
      const title = $('#v-t').value.trim(), date = $('#v-d').value;
      if (!title || !date) { c.toast('Please add a title and date'); return false; }
      const data = {title, date, time: $('#v-m').value, place: $('#v-p').value.trim(), category: $('#v-c').value, repeat: $('#v-r').value, visibility: $('#v-s').value === 'shared' ? 'shared' : 'personal', owner: $('#v-s').value.startsWith('p:') ? $('#v-s').value.slice(2) : '', color: COLORS[$('#v-k').value], status: $('#v-u').value, note: $('#v-n').value.trim(), updatedBy: uid(), updatedAt: serverTimestamp()};
      if (e) updateDoc(dref(e.id), data).catch(err);
      else addDoc(col(), {...data, createdBy: uid(), createdAt: serverTimestamp()}).catch(err);
    }, e && (() => deleteDoc(dref(e.id)).catch(err)));
    // Birthdays and anniversaries usually repeat every year, so suggest that
    $('#v-c').onchange = () => {
      const k = $('#v-c').value;
      $('#v-k').value = CATS[k][1];
      if (k === 'Birthday' || k === 'Anniversary') $('#v-r').value = 'Yearly';
    };
  }

  return {
    view: () => `<h1>Calendar</h1>${c.pills(['Month', 'Week'], view, 'cv')}${view === 'Month' ? monthView() : weekView()}${countdowns()}`,
    fab: () => '<button class="btn fab" data-a="newev">+ New event</button>',
    homeCard() {
      const out = [], t = today0();
      for (let i = 0; i < 14; i++) {
        const d = new Date(t); d.setDate(t.getDate() + i);
        const k = c.ymd(d);
        evOn(k).filter(e => e.status === 'Upcoming' || !e.status).forEach(e => out.push({e, k, i}));
      }
      if (!out.length) return '';
      return `<div class="card"><h2>Coming up</h2>${out.slice(0, 3).map(x => `<div class="row"><span class="ic">${(CATS[x.e.category] || CATS.Other)[0]}</span><div class="grow"><b>${c.esc(x.e.title)}</b><span class="mu">${c.meta([x.i === 0 ? 'Today' : x.i === 1 ? 'Tomorrow' : dmy(x.k), x.e.time, x.e.place && c.esc(x.e.place)])}</span></div></div>`).join('')}${out.length > 3 ? `<p class="mu" style="margin:8px 0 0">+${out.length - 3} more</p>` : ''}</div>`;
    },
    subscribe(u) { u.push(onSnapshot(col(), s => { events = s.docs.map(d => ({id: d.id, ...d.data()})); c.redraw(); }, err)); },
    reset() { events = []; },
    actions: {
      cv: v => { view = v; c.redraw(); },
      cd: v => { sel = v; c.redraw(); },
      cm: v => { const [y, m] = cm.split('-').map(Number), d = new Date(y, m - 1 + +v, 1); cm = c.ymd(d).slice(0, 7); sel = cm + '-01'; c.redraw(); },
      cw: v => { const d = P(sel); d.setDate(d.getDate() + +v); sel = c.ymd(d); cm = sel.slice(0, 7); c.redraw(); },
      newev: () => evSheet(),
      ev: id => evSheet(events.find(x => x.id === id)),
      ics
    }
  };
}
