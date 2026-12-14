// Rumah Kita reminders - Cloudflare Worker (paste this into Cloudflare, NOT into GitHub)
// Secrets and settings live in Cloudflare: SERVICE_ACCOUNT, FIREBASE_PROJECT_ID,
// ALLOWED_ORIGIN, ALLOWED_EMAILS, TZ_OFFSET. Nothing secret is written in this file.

const enc = new TextEncoder();
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const REP = {'Monthly': 1, 'Every 2 months': 2, 'Quarterly': 3, 'Yearly': 12, 'One-time': 0};
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const pad = n => String(n).padStart(2, '0');
const dayDiff = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5);
const addDays = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);

// ---------- Google sign-in for the Worker itself (service account) ----------
let tokenCache = null;
async function accessToken(env) {
  if (tokenCache && tokenCache.exp > Date.now() + 60000) return tokenCache.t;
  const sa = JSON.parse(env.SERVICE_ACCOUNT), now = Math.floor(Date.now() / 1000);
  const head = b64u(enc.encode(JSON.stringify({alg: 'RS256', typ: 'JWT'})));
  const body = b64u(enc.encode(JSON.stringify({iss: sa.client_email, scope: 'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600})));
  const pem = sa.private_key.replace(/-----[A-Z ]+-----/g, '').replace(/\s/g, '');
  const key = await crypto.subtle.importKey('pkcs8', unb64u(pem), {name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256'}, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(head + '.' + body));
  const r = await fetch('https://oauth2.googleapis.com/token', {method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'}, body: 'grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=' + head + '.' + body + '.' + b64u(sig)});
  const j = await r.json();
  if (!j.access_token) throw new Error('service account sign-in failed');
  tokenCache = {t: j.access_token, exp: Date.now() + 3300e3};
  return tokenCache.t;
}

// ---------- Firestore (the database) over its web address ----------
const dbBase = env => `https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents`;
function fromV(v) {
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromV);
  if ('mapValue' in v) return fields(v.mapValue.fields);
  return null;
}
const fields = f => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, fromV(v)]));
const toDoc = d => ({id: d.name.split('/').pop(), ...fields(d.fields)});
const hdr = async env => ({Authorization: 'Bearer ' + await accessToken(env), 'Content-Type': 'application/json'});
async function list(env, path) {
  let out = [], pt = '';
  do {
    const r = await fetch(`${dbBase(env)}/${path}?pageSize=300${pt ? '&pageToken=' + pt : ''}`, {headers: await hdr(env)});
    const j = await r.json();
    out.push(...(j.documents || []).map(toDoc));
    pt = j.nextPageToken || '';
  } while (pt);
  return out;
}
async function since(env, coll, field, iso) {
  const r = await fetch(`${dbBase(env)}/household/main:runQuery`, {method: 'POST', headers: await hdr(env), body: JSON.stringify({structuredQuery: {from: [{collectionId: coll}], where: {fieldFilter: {field: {fieldPath: field}, op: 'GREATER_THAN_OR_EQUAL', value: {timestampValue: iso}}}}})});
  const j = await r.json();
  return Array.isArray(j) ? j.filter(x => x.document).map(x => toDoc(x.document)) : [];
}
// Makes a "sent already" note. Returns false if one exists, so nothing is sent twice.
async function claim(env, key) {
  const id = key.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 200);
  const r = await fetch(`${dbBase(env)}/notified?documentId=${id}`, {method: 'POST', headers: await hdr(env), body: JSON.stringify({fields: {at: {timestampValue: new Date().toISOString()}}})});
  return r.status !== 409;
}

// ---------- Push messages ----------
async function push(env, token, title, body) {
  const r = await fetch(`https://fcm.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/messages:send`, {method: 'POST', headers: await hdr(env), body: JSON.stringify({message: {token, data: {title, body, url: './'}, webpush: {headers: {Urgency: 'high', TTL: '86400'}}}})});
  return r.status;
}
async function deliver(env, uid, devices, title, body) {
  for (const d of devices) {
    const st = await push(env, d.token, title, body);
    if (st === 404 || st === 400) await fetch(`${dbBase(env)}/people/${uid}/devices/${d.id}`, {method: 'DELETE', headers: await hdr(env)});
  }
}

// ---------- Checking who is asking (only your two accounts) ----------
let jwks = null;
async function verify(req, env) {
  if (req.headers.get('Origin') !== env.ALLOWED_ORIGIN) throw {status: 403};
  const tok = (req.headers.get('Authorization') || '').replace('Bearer ', ''), [h, p, s] = tok.split('.');
  if (!s) throw {status: 401};
  const head = JSON.parse(atob(h.replace(/-/g, '+').replace(/_/g, '/'))), pay = JSON.parse(atob(p.replace(/-/g, '+').replace(/_/g, '/')));
  const find = () => (jwks || []).find(k => k.kid === head.kid);
  if (!find()) jwks = (await (await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')).json()).keys;
  const jwk = find();
  if (!jwk) throw {status: 401};
  const key = await crypto.subtle.importKey('jwk', jwk, {name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256'}, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, unb64u(s), enc.encode(h + '.' + p));
  const pid = env.FIREBASE_PROJECT_ID;
  if (!ok || pay.aud !== pid || pay.iss !== 'https://securetoken.google.com/' + pid || pay.exp < Date.now() / 1000 || !pay.sub) throw {status: 401};
  const allowed = env.ALLOWED_EMAILS.toLowerCase().split(',').map(x => x.trim());
  if (!pay.email_verified || !allowed.includes((pay.email || '').toLowerCase())) throw {status: 403};
  return {uid: pay.sub, email: pay.email};
}

async function handle(req, env) {
  const cors = {'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN, 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Vary': 'Origin'};
  const reply = (obj, status = 200) => new Response(JSON.stringify(obj), {status, headers: {...cors, 'Content-Type': 'application/json'}});
  if (req.method === 'OPTIONS') return new Response(null, {status: 204, headers: cors});
  const path = new URL(req.url).pathname;
  if (req.method !== 'POST') return new Response('Rumah Kita reminders are running.', {status: 200});
  try {
    const who = await verify(req, env), b = await req.json();
    if (path === '/register') {
      const id = [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(b.token)))].map(x => pad(x.toString(16))).join('').slice(0, 40);
      await fetch(`${dbBase(env)}/people/${who.uid}/devices/${id}`, {method: 'PATCH', headers: await hdr(env), body: JSON.stringify({fields: {token: {stringValue: b.token}, label: {stringValue: String(b.label || '').slice(0, 80)}, at: {timestampValue: new Date().toISOString()}}})});
      return reply({ok: true});
    }
    if (path === '/unregister') {
      const id = [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(b.token)))].map(x => pad(x.toString(16))).join('').slice(0, 40);
      await fetch(`${dbBase(env)}/people/${who.uid}/devices/${id}`, {method: 'DELETE', headers: await hdr(env)});
      return reply({ok: true});
    }
    if (path === '/notify') {
      const devs = await list(env, `people/${who.uid}/devices`);
      await deliver(env, who.uid, devs, '🔔 Rumah Kita', 'Test notification. Alerts are working on this phone.');
      return reply({sent: devs.length});
    }
    return reply({error: 'not found'}, 404);
  } catch (e) { return reply({error: e.msg || 'not allowed'}, e.status || 500); }
}

// ---------- The 5-minute check ----------
const occurs = (e, k) => {
  if (e.date === k) return true;
  if (!e.date || e.date > k) return false;
  if (e.repeat === 'Yearly') return e.date.slice(5) === k.slice(5);
  if (e.repeat === 'Monthly') return e.date.slice(8) === k.slice(8);
  if (e.repeat === 'Weekly') return dayDiff(k, e.date) % 7 === 0;
  return false;
};
function billDue(b, mk) {
  if (!b.due) return null;
  const [y, m] = mk.split('-').map(Number), [y0, m0] = b.due.slice(0, 7).split('-').map(Number), diff = (y * 12 + m) - (y0 * 12 + m0), n = REP[b.repeat] ?? 1;
  if (diff < 0 || (n ? diff % n : diff) !== 0) return null;
  return mk + '-' + pad(Math.min(+b.due.slice(8), new Date(Date.UTC(y, m, 0)).getUTCDate()));
}
const latestDue = H => { const m = {}; H.forEach(r => { const k = r.petId + '|' + r.kind; if (!m[k] || r.date > m[k].date) m[k] = r; }); return Object.values(m).filter(r => r.nextDue); };

async function run(env) {
  const nowL = new Date(Date.now() + Number(env.TZ_OFFSET || 8) * 3600e3), today = nowL.toISOString().slice(0, 10), mins = nowL.getUTCHours() * 60 + nowL.getUTCMinutes(), dow = nowL.getUTCDay();
  const cache = {}, L = p => cache[p] || (cache[p] = list(env, p));
  const people = await L('people'), uids = people.map(p => p.id), dev = {};
  await Promise.all(uids.map(async u => { dev[u] = await list(env, `people/${u}/devices`); }));
  const name = u => (people.find(p => p.id === u) || {}).name || 'Your partner', other = u => uids.find(x => x !== u);
  const Q = [], add = (u, cat, key, title, body) => { if (u && dev[u] && dev[u].length) Q.push({u, cat, key: key + '-' + u.slice(0, 6), title, body}); };
  const both = (cat, key, title, body) => uids.forEach(u => add(u, cat, key, title, body));
  const isPersonal = d => d.visibility === 'personal';
  const cut = new Date(Date.now() - 12 * 60000).toISOString();

  // 1. Waves and things your partner added or changed
  for (const n of await since(env, 'nudges', 'at', cut)) add(n.to, 'tasks', 'nudge-' + n.id, `👋 ${name(n.from)} waved at you`, n.title || '');
  for (const [coll, cat, word] of [['tasks', 'tasks', 'a task'], ['expenses', 'expenses', 'an expense'], ['shopping', 'restock', 'a shopping item'], ['events', 'events', 'an event'], ['notes', 'notes', 'a note'], ['bills', 'tasks', 'a bill']]) {
    for (const d of await since(env, coll, 'createdAt', cut)) {
      const by = d.createdBy || d.addedBy;
      if (!by || d.source === 'recipe' || d.source === 'low-stock' || d.billId || isPersonal(d)) continue;
      add(other(by), cat, `new-${coll}-${d.id}`, `${name(by)} added ${word}`, d.title || d.name || d.description || '');
    }
  }
  for (const [coll, cat, word] of [['tasks', 'tasks', 'task'], ['events', 'events', 'event']]) {
    for (const d of await since(env, coll, 'updatedAt', cut)) {
      if (!d.updatedBy || d.updatedAt === d.createdAt || isPersonal(d)) continue;
      const actor = d.done && d.doneBy ? d.doneBy : d.updatedBy, to = other(d.updatedBy);
      if (d.done && to === actor) continue;
      add(to, cat, `upd-${coll}-${d.id}-${d.updatedAt}`, `${name(actor)} ${d.done ? 'completed' : 'updated'} a ${word}`, d.title || '');
    }
  }

  // 2. Events starting in about an hour
  const events = await L('household/main/events');
  for (const e of events) {
    if (!e.time || (e.status && e.status !== 'Upcoming') || !occurs(e, today)) continue;
    const delta = Number(e.time.slice(0, 2)) * 60 + Number(e.time.slice(3, 5)) - mins;
    if (delta < 55 || delta > 65) continue;
    const msg = [`⏰ In 1 hour: ${e.title}`, [e.time, e.place].filter(Boolean).join(' · ')];
    if (isPersonal(e)) add(e.owner || e.createdBy, 'events', `ev1h-${e.id}-${today}`, ...msg); else both('events', `ev1h-${e.id}-${today}`, ...msg);
  }

  // 3. Morning (8:00) and evening (6:00 pm) reminders
  if (mins >= 480 && mins < 510) {
    const tasks = await L('household/main/tasks');
    for (const u of uids) {
      const mine = tasks.filter(t => !t.done && !t.archived && t.due && (t.assignee === u || !t.assignee) && !(isPersonal(t) && (t.owner || t.createdBy) !== u));
      const td = mine.filter(t => t.due === today), od = mine.filter(t => t.due < today);
      const ev = events.filter(e => (!e.status || e.status === 'Upcoming') && occurs(e, today) && !(isPersonal(e) && (e.owner || e.createdBy) !== u));
      if (td.length + od.length + ev.length) add(u, 'tasks', `morning-${today}`, `☀️ Good morning, ${name(u)}`, [td.length && `${td.length} task${td.length > 1 ? 's' : ''} today: ${td.slice(0, 3).map(t => t.title).join(', ')}`, od.length && `${od.length} overdue`, ev.length && `Events: ${ev.slice(0, 3).map(e => e.title).join(', ')}`].filter(Boolean).join('. '));
    }
    const mk = today.slice(0, 7);
    for (const b of await L('household/main/bills')) {
      const d = billDue(b, mk);
      if (!d || (b.paid || []).includes(mk)) continue;
      const n = dayDiff(d, today);
      if (![3, 1, 0, -1].includes(n)) continue;
      const msg = [`💳 ${n > 0 ? 'Bill due in ' + n + ' day' + (n > 1 ? 's' : '') : n === 0 ? 'Bill due today' : 'Bill overdue'}`, `${b.name} · RM ${b.amount}`];
      if (b.payer) add(b.payer, 'tasks', `bill-${b.id}-${mk}-${n}`, ...msg); else both('tasks', `bill-${b.id}-${mk}-${n}`, ...msg);
    }
    const pets = await L('household/main/pets'), recs = await L('household/main/petRecords'), pn = id => (pets.find(p => p.id === id) || {}).name || 'Pet';
    latestDue(recs.filter(r => r.type === 'health')).forEach(r => { const n = dayDiff(r.nextDue, today); if ([7, 3, 1, 0, -1].includes(n)) both('pets', `pet-${r.id}-${n}`, `🐾 ${pn(r.petId)}: ${r.title}`, n > 0 ? `Due in ${n} day${n > 1 ? 's' : ''}` : n === 0 ? 'Due today' : 'Overdue'); });
    recs.filter(r => r.type === 'appt' && r.status !== 'Done').forEach(r => { const n = dayDiff(r.date, today); if (n === 0 || n === 1) both('pets', `petappt-${r.id}-${n}`, `🐾 ${pn(r.petId)}: ${r.title}`, n === 0 ? 'Today' + (r.time ? ' at ' + r.time : '') : 'Tomorrow'); });
    for (const i of await L('household/main/inventory')) {
      if (i.expiry) { const n = dayDiff(i.expiry, today); if (n >= -1 && n <= 3) both('restock', `exp-${i.id}-${i.expiry}`, `🧊 ${i.name} ${n < 0 ? 'has expired' : n === 0 ? 'expires today' : 'expires in ' + n + ' day' + (n > 1 ? 's' : '')}`, i.location || ''); }
      if (+i.low > 0 && +i.qty <= +i.low) both('restock', `low-${i.id}-${mk}-w${Math.floor(+today.slice(8) / 7)}`, `🛒 Running low: ${i.name}`, `${i.qty} ${i.unit} left`);
    }
    for (const u of uids) {
      for (const r of await L(`people/${u}/private`)) {
        if (r.type === 'appt' && r.status !== 'Done' && r.date) { const n = dayDiff(r.date, today); if (n === 0 || n === 1) add(u, 'medical', `mappt-${r.id}-${n}`, '🩺 Appointment reminder', `${r.title} · ${n === 0 ? 'today' : 'tomorrow'}${r.time ? ' ' + r.time : ''}`); }
        if (r.type === 'record' && r.kind === 'Insurance' && r.expiry) { const n = dayDiff(r.expiry, today); if ([30, 7, 1, 0].includes(n)) add(u, 'medical', `ins-${r.id}-${n}`, '🛡️ Insurance reminder', `${r.title} ${n === 0 ? 'expires today' : 'expires in ' + n + ' days'}`); }
        if (r.type === 'record' && (r.kind === 'Medication' || r.kind === 'Supplement') && (!r.start || r.start <= today) && (!r.end || r.end >= today)) add(u, 'medical', `med-${r.id}-${today}`, '💊 Medication reminder', [r.title, r.dosage, r.frequency].filter(Boolean).join(' · '));
      }
    }
  }
  if (mins >= 1080 && mins < 1110) {
    const tm = addDays(today, 1);
    for (const e of events) if ((!e.status || e.status === 'Upcoming') && occurs(e, tm)) {
      const msg = [`📅 Tomorrow: ${e.title}`, [e.time || 'All day', e.place].filter(Boolean).join(' · ')];
      if (isPersonal(e)) add(e.owner || e.createdBy, 'events', `evtm-${e.id}-${tm}`, ...msg); else both('events', `evtm-${e.id}-${tm}`, ...msg);
    }
  }

  // 4. Weekly summary at each person's chosen day and time
  for (const p of people) {
    const w = (p.notif || {}).weekly || {}, day = w.day ? DAYS.indexOf(w.day) : 0, t = (w.time || '09:00').split(':').map(Number), at = t[0] * 60 + t[1];
    if (w.on === false || dow !== day || mins < at || mins >= at + 30) continue;
    const tasks = await L('household/main/tasks'), bills = await L('household/main/bills'), shop = await L('household/main/shopping'), recs = await L('household/main/petRecords');
    const ago = new Date(Date.now() - 7 * 864e5).toISOString(), mk = today.slice(0, 7), l7 = addDays(today, 7);
    const done = uids.map(u => `${name(u)} ${tasks.filter(t => t.done && t.doneBy === u && t.doneAt > ago).length}`).join(' · ');
    const unpaid = bills.filter(b => { const d = billDue(b, mk); return d && !(b.paid || []).includes(mk); }).length;
    const nev = events.filter(e => (!e.status || e.status === 'Upcoming') && [...Array(7)].some((_, i) => occurs(e, addDays(today, i)))).length;
    const npet = latestDue(recs.filter(r => r.type === 'health')).filter(r => r.nextDue <= l7).length + recs.filter(r => r.type === 'appt' && r.status !== 'Done' && r.date >= today && r.date <= l7).length;
    add(p.id, 'tasks', `weekly-${today}`, '📊 Your week in Rumah Kita', `Tasks done: ${done}. Unpaid bills: ${unpaid}. Events next 7 days: ${nev}. Pet reminders: ${npet}. Shopping list: ${shop.filter(s => !s.done).length} items.`);
  }

  // 5. Send (quiet hours and your choices are respected; nothing is sent twice)
  let sent = 0;
  for (const m of Q) {
    if (sent >= 8) break;
    const pr = (people.find(p => p.id === m.u) || {}).notif || {};
    if ((pr.cats || {})[m.cat] === false) continue;
    const q = pr.quiet || {};
    if (q.on === true) {
      const [sh, sm] = (q.start || '22:00').split(':').map(Number), [eh, em] = (q.end || '07:00').split(':').map(Number), s = sh * 60 + sm, e = eh * 60 + em;
      if (s > e ? (mins >= s || mins < e) : (mins >= s && mins < e)) continue;
    }
    if (!(await claim(env, m.key))) continue;
    await deliver(env, m.u, dev[m.u], m.title, m.body);
    sent++;
  }
}

export default {
  fetch: (req, env) => handle(req, env),
  scheduled: (event, env, ctx) => { ctx.waitUntil(run(env).catch(e => console.log('run failed', e && e.message))); }
};
