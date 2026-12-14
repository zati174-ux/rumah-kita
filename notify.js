// notify.js - Weekly summary preview and notification settings (added in version 1.5)
// Your choices are saved in the database. The phone alerts themselves are sent by the
// Cloudflare reminder service, which we set up in a later step.
const $ = s => document.querySelector(s);
import {doc, setDoc} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const CATS = [['tasks', 'Tasks and bills'], ['restock', 'Restock'], ['events', 'Events'], ['pets', 'Pets'], ['medical', 'Our Profiles and medical reminders'], ['memories', 'Memories and recipes'], ['wishes', 'Wishlist and savings'], ['notes', 'Notes'], ['expenses', 'Expenses'], ['household', 'Household management']];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const FB = 'https://www.gstatic.com/firebasejs/13.4.0/';

export function initNotify(c) {
  const cfg = () => (c.hh().push || {});
  const call = async (path, body) => {
    const idt = await c.user().getIdToken();
    const r = await fetch(cfg().url.replace(/\/$/, '') + path, {method: 'POST', headers: {Authorization: 'Bearer ' + idt, 'Content-Type': 'application/json'}, body: JSON.stringify(body)});
    if (!r.ok) throw new Error('The reminder service said ' + r.status);
    return r.json();
  };
  const ready = () => cfg().url && cfg().vapid;
  async function enable() {
    if (!ready()) { c.toast('Please save the push setup first'); return; }
    try {
      const m = await import(FB + 'firebase-messaging.js');
      if (!(await m.isSupported()) || !('Notification' in window)) { c.toast('Open the app from the home screen first (iPhone needs this)'); return; }
      if ((await Notification.requestPermission()) !== 'granted') { c.toast('Notifications were not allowed'); return; }
      const reg = await navigator.serviceWorker.ready;
      const token = await m.getToken(m.getMessaging(c.app), {vapidKey: cfg().vapid, serviceWorkerRegistration: reg});
      if (!token) throw new Error('No token');
      await call('/register', {token, label: navigator.userAgent});
      localStorage.setItem('rk-push-token', token);
      c.toast('Alerts are on for this phone ✓'); c.redraw();
    } catch (e) { console.error(e); c.toast('Could not turn on alerts: ' + String(e.message || e).slice(0, 70)); }
  }
  async function disable() {
    try {
      const token = localStorage.getItem('rk-push-token');
      if (token) { await call('/unregister', {token}); const m = await import(FB + 'firebase-messaging.js'); await m.deleteToken(m.getMessaging(c.app)); }
      localStorage.removeItem('rk-push-token');
      c.toast('Alerts are off for this phone'); c.redraw();
    } catch (e) { console.error(e); c.toast('Could not turn off alerts'); }
  }
  async function test() {
    try { const r = await call('/notify', {kind: 'test'}); c.toast(r.sent ? 'Test sent. It should arrive in a moment.' : 'No phone is registered yet'); }
    catch (e) { console.error(e); c.toast('Test failed: ' + String(e.message || e).slice(0, 60)); }
  }
  function setup() {
    c.sheet('Push setup (one time)', `<label class="mu">Reminder service address (from Cloudflare)</label><input id="ps-u" type="url" placeholder="https://rumah-kita-reminders.…workers.dev" value="${c.esc(cfg().url)}"><label class="mu">Web push key (from Firebase)</label><input id="ps-k" value="${c.esc(cfg().vapid)}"><p class="mu">Both are saved for the two of you, so your husband does not need to enter them.</p>`, () => {
      const url = $('#ps-u').value.trim(), vapid = $('#ps-k').value.trim();
      if (!/^https:\/\//.test(url) || vapid.length < 40) { c.toast('Please check both boxes'); return false; }
      setDoc(c.hhRef(), {push: {url, vapid}}, {merge: true}).catch(console.error);
    });
  }

  const mine = () => (c.people()[c.user().uid] || {}).notif || {};
  const save = obj => setDoc(doc(c.db, 'people', c.user().uid), {notif: obj}, {merge: true}).catch(console.error);
  const dmy = d => { const x = new Date(d + 'T00:00'); return x.getDate() + ' ' + MN[x.getMonth()]; };
  const sw = (a, v, on) => `<div class="sw" style="display:flex;justify-content:space-between;align-items:center;padding:8px 0"><span>${v}</span><button class="tag ${on ? '' : 'p'}" style="border:0;min-width:52px" data-a="${a[0]}" data-v="${a[1]}">${on ? 'On' : 'Off'}</button></div>`;
  const line = x => `<div class="row"><span class="ic">${x.ic}</span><div class="grow"><b>${c.esc(x.text)}</b><span class="mu">${c.meta([dmy(x.d), x.t, x.sub && c.esc(x.sub)])}</span></div></div>`;

  // Time boxes save when you change them
  document.addEventListener('change', e => {
    const k = e.target.dataset && e.target.dataset.n;
    if (!k) return;
    if (k === 'qs') save({quiet: {start: e.target.value}});
    if (k === 'qe') save({quiet: {end: e.target.value}});
    if (k === 'wt') save({weekly: {time: e.target.value}});
  });

  return {
    settingsView() {
      const p = mine(), cats = p.cats || {}, q = p.quiet || {}, w = p.weekly || {};
      return `<h1>Notifications</h1><div class="card"><h2>Alerts on this phone</h2><p class="mu">${localStorage.getItem('rk-push-token') ? '🔔 On for this phone.' : '🔕 Off for this phone.'} ${ready() ? 'Push setup is saved.' : 'Push setup is not done yet.'}</p><div class="pills" style="padding:0"><button class="pill" data-a="pushsetup">Push setup</button><button class="pill on" data-a="pushon">Turn on</button><button class="pill" data-a="pushtest">Send a test</button><button class="pill" data-a="pushoff">Turn off</button></div>${sw(['nsnd', ''], 'Sound inside the app', localStorage.getItem('rk-sound') !== 'off')}</div><div class="card"><h2>What to be told about</h2>${CATS.map(x => sw(['nt', x[0]], x[1], cats[x[0]] !== false)).join('')}</div><div class="card"><h2>Quiet hours</h2>${sw(['nq', ''], 'No alerts during quiet hours', q.on === true)}<label class="mu">From</label><input type="time" data-n="qs" value="${q.start || '22:00'}"><label class="mu">Until</label><input type="time" data-n="qe" value="${q.end || '07:00'}"></div><div class="card"><h2>Weekly summary</h2>${sw(['nw', ''], 'Send me a weekly summary', w.on !== false)}${c.pills(DAYS, w.day || 'Sunday', 'nday')}<label class="mu">Time</label><input type="time" data-n="wt" value="${w.time || '09:00'}"><button class="btn g" data-a="sub" data-v="summary">Preview this week’s summary</button></div><p class="mu">Each of you has your own choices.</p>`;
    },
    summaryView() {
      const s = c.summary();
      return `<h1>Weekly summary</h1><p class="mu">A preview of what we would send you.</p><div class="card"><h2>✅ Completed tasks this week</h2>${s.done.map(x => `<div class="row"><b class="grow">${c.esc(x.name)}</b><b>${x.n}</b></div>`).join('')}</div><div class="card"><h2>🗓️ Next 7 days</h2>${s.events.map(line).join('') || '<p class="mu">No events.</p>'}</div><div class="card"><h2>🧾 Money</h2><div class="row"><span class="grow">Unpaid bills this month</span><b>${s.money.unpaid} · RM ${Math.round(s.money.unpaidAmt)}</b></div><div class="row"><span class="grow">Spent this month</span><b>RM ${Math.round(s.money.spent)}</b></div></div><div class="card"><h2>🐾 Pet reminders</h2>${s.pets.map(line).join('') || '<p class="mu">Nothing due this week.</p>'}</div><div class="card"><h2>🛒 Shopping and stock</h2><div class="row"><span class="grow">Items on the shopping list</span><b>${s.stock.shop}</b></div><div class="row"><span class="grow">Running low</span><b>${s.stock.low}</b></div><div class="row"><span class="grow">Expiring soon</span><b>${s.stock.soon}</b></div></div><div class="card"><h2>🎂 Important dates (30 days)</h2>${s.important.map(line).join('') || '<p class="mu">None coming up.</p>'}</div>`;
    },
    actions: {
      pushsetup: setup, pushon: enable, pushoff: disable, pushtest: test,
      nt: k => save({cats: {[k]: (mine().cats || {})[k] === false}}),
      nq: () => save({quiet: {on: !((mine().quiet || {}).on === true)}}),
      nw: () => save({weekly: {on: (mine().weekly || {}).on === false}}),
      nday: v => save({weekly: {day: v}}),
      nsnd: () => { localStorage.setItem('rk-sound', localStorage.getItem('rk-sound') === 'off' ? 'on' : 'off'); c.redraw(); }
    }
  };
}
