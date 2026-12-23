// money.js - Bills and Money for Rumah Kita (added in version 0.2)
import {doc, getDoc, setDoc, collection, addDoc, updateDoc, deleteDoc, onSnapshot, serverTimestamp, arrayUnion, arrayRemove} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const CATS = ['Food', 'Household', 'Pets', 'Bills', 'Transport', 'Personal', 'Other'];
const COL = ['#2f7de1', '#10a38c', '#8a7ff0', '#f4a259', '#7fdbe6', '#e879a8', '#b6c2d9'];
const ICO = {Food: '🍽️', Household: '🧺', Pets: '🐾', Bills: '🧾', Transport: '🚗', Personal: '🛍️', Other: '✨'};
const REP = {'Monthly': 1, 'Every 2 months': 2, 'Quarterly': 3, 'Yearly': 12, 'One-time': 0};
const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const rm = n => 'RM ' + (+n || 0).toLocaleString('en-US', {maximumFractionDigits: 2});
const ym = d => d.getFullYear() + '-' + pad(d.getMonth() + 1);
const shift = (k, n) => { const [y, m] = k.split('-').map(Number); return ym(new Date(y, m - 1 + n, 1)); };
const lbl = k => k.length === 4 ? k : MN[+k.slice(5) - 1] + ' ' + k.slice(0, 4);
// Reads amounts the way people type them: 5000, 5,000, 5.000,50 or 1 234.50
function num(v) {
  let t = String(v || '').replace(/[^\d.,]/g, '');
  const lc = t.lastIndexOf(','), ld = t.lastIndexOf('.');
  if (lc > -1 && ld > -1) { const dec = lc > ld ? ',' : '.'; t = t.split(dec === ',' ? '.' : ',').join('').replace(dec, '.'); }
  else if (lc > -1) t = (t.match(/,/g).length > 1 || /,\d{3}$/.test(t)) ? t.replace(/,/g, '') : t.replace(',', '.');
  else if (ld > -1 && t.match(/\./g).length > 1) t = t.replace(/\./g, '');
  return parseFloat(t) || 0;
}
const sum = a => a.reduce((s, b) => s + (+b.amount || 0), 0);

const BCATS = ['Loan', 'Utility', 'Rent / Mortgage', 'Insurance', 'Subscription', 'Phone & Internet', 'Education', 'Credit card', 'Other'];

// Shrink a receipt photo so it is small enough to store (about 100 KB)
function shrinkPhoto(file) {
  return new Promise((res, rej) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, 1000 / Math.max(img.width, img.height)), cv = document.createElement('canvas');
      cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(url);
      res(cv.toDataURL('image/jpeg', 0.72));
    };
    img.onerror = rej;
    img.src = url;
  });
}

export function initMoney(c) {
  let bills = [], exps = [], income = [], mview = 'Combined', bm = ym(new Date()), mp = 'Month', mk = ym(new Date()), bcat = 'All';
  const col = n => collection(c.db, 'household', 'main', n);
  const dref = (n, id) => doc(c.db, 'household', 'main', n, id);
  const err = e => console.error(e);
  const ids = () => Object.keys(c.people()).sort();
  const opts = sel => ids().map(u => `<option value="${u}" ${u === sel ? 'selected' : ''}>${c.esc(c.nameOf(u))}</option>`).join('');
  const nav = (a, t) => `<div class="row" style="border:0;justify-content:space-between"><button class="pill" data-a="${a}" data-v="-1">‹</button><b>${t}</b><button class="pill" data-a="${a}" data-v="1">›</button></div>`;

  // Is a bill due in month k? (works out repeats from the first due date)
  const dueIn = (b, k) => {
    const [y, m] = k.split('-').map(Number), [y0, m0] = b.due.slice(0, 7).split('-').map(Number);
    const diff = (y * 12 + m) - (y0 * 12 + m0), n = REP[b.repeat] ?? 1;
    if (diff < 0) return false;
    return n ? diff % n === 0 : diff === 0;
  };
  const dueDate = (b, k) => {
    const [y, m] = k.split('-').map(Number), last = new Date(y, m, 0).getDate();
    return k + '-' + pad(Math.min(+b.due.slice(8), last));
  };
  const isPaid = (b, k) => (b.paid || []).includes(k);

  // ----- Bills -----
  function billsView() {
    const k = bm, t = c.ymd(new Date());
    const L = bills.filter(b => b.due && dueIn(b, k) && (bcat === 'All' || b.category === bcat)).sort((a, b) => dueDate(a, k) < dueDate(b, k) ? -1 : 1);
    const pdL = L.filter(b => isPaid(b, k)), od = L.filter(b => !isPaid(b, k) && dueDate(b, k) < t).length;
    const hist = exps.filter(e => e.billId).sort((a, b) => a.date < b.date ? 1 : -1).slice(0, 8);
    const rows = L.map(b => {
      const d = dueDate(b, k), p = isPaid(b, k);
      return `<div class="row ${p ? 'done' : ''}"><button class="chk ${p ? 'on' : ''}" data-a="bp" data-v="${b.id}">${p ? '✓' : ''}</button><div class="grow" data-a="be" data-v="${b.id}"><b>${c.esc(b.name)}</b><span class="mu">${c.meta([rm(b.amount), b.category, 'due ' + (+d.slice(8)) + ' ' + MN[+d.slice(5, 7) - 1], c.nameOf(b.payer) + ' pays', b.repeat])}</span></div><span class="tag ${p ? '' : 'p'}">${p ? 'Paid' : d < t ? 'Overdue' : 'Unpaid'}</span></div>`;
    }).join('');
    return `<h1>Bills</h1>${nav('bm', lbl(k))}${c.pills(['All', ...BCATS], bcat, 'bcat')}<div class="card"><b>${rm(sum(pdL))} of ${rm(sum(L))} paid</b><div class="bar"><i style="width:${L.length ? sum(pdL) / sum(L) * 100 : 0}%"></i></div><span class="mu">${pdL.length} of ${L.length} paid · ${L.length - pdL.length} remaining${od ? ' · ' + od + ' overdue' : ''}</span></div><div class="card">${rows || '<p class="mu">No bills due this month. Tap + Bill to add one.</p>'}<p class="mu">Tap a bill name to edit it. Ticking a bill as paid also records one expense, so nothing is counted twice.</p></div><div class="card"><h2>Payment history</h2>${hist.map(e => `<div class="row"><span class="ic">🧾</span><div class="grow"><b>${c.esc(e.description)}</b><span class="mu">${c.meta([e.date, c.nameOf(e.paidBy) + ' paid'])}</span></div><b>${rm(e.amount)}</b></div>`).join('') || '<p class="mu">Paid bills will appear here.</p>'}</div>`;
  }

  function togglePay(id) {
    const b = bills.find(x => x.id === id), k = bm;
    if (!b) return;
    const eid = `bill-${id}-${k}`;
    if (isPaid(b, k)) {
      updateDoc(dref('bills', id), {paid: arrayRemove(k)}).catch(err);
      deleteDoc(dref('expenses', eid)).catch(err);
    } else {
      updateDoc(dref('bills', id), {paid: arrayUnion(k)}).catch(err);
      setDoc(dref('expenses', eid), {amount: b.amount, category: 'Bills', date: c.ymd(new Date()), paidBy: b.payer || c.user().uid, shared: true, description: b.name, billId: id, billMonth: k, createdBy: c.user().uid, createdAt: serverTimestamp()}).catch(err);
    }
  }

  function billSheet(b) {
    c.sheet(b ? 'Edit bill' : 'New bill', `<label class="mu">Bill name</label><input id="b-n" value="${c.esc(b && b.name)}"><label class="mu">Amount (RM)</label><input id="b-a" type="text" inputmode="decimal" value="${b ? b.amount : ''}"><label class="mu">Due date (first or next)</label><input id="b-d" type="date" value="${c.esc(b ? b.due : c.ymd(new Date()))}"><label class="mu">What it is for</label><select id="b-k">${BCATS.map(k => `<option ${(b && b.category) === k ? 'selected' : ''}>${k}</option>`).join('')}</select><label class="mu">Who pays</label><select id="b-p">${opts(b && b.payer)}</select><label class="mu">Repeats</label><select id="b-r">${Object.keys(REP).map(r => `<option ${b && b.repeat === r ? 'selected' : ''}>${r}</option>`).join('')}</select><label class="mu">Notes</label><input id="b-t" value="${c.esc(b && b.note)}">`, () => {
      const name = $('#b-n').value.trim(), amount = num($('#b-a').value), due = $('#b-d').value;
      if (!name || !(amount >= 0) || !due) { c.toast('Please add a name, amount and date'); return false; }
      const data = {name, amount, due, category: $('#b-k').value, payer: $('#b-p').value, repeat: $('#b-r').value, note: $('#b-t').value.trim(), updatedBy: c.user().uid, updatedAt: serverTimestamp()};
      if (b) updateDoc(dref('bills', b.id), data).catch(err);
      else addDoc(col('bills'), {...data, paid: [], createdBy: c.user().uid, createdAt: serverTimestamp()}).catch(err);
    }, b && (() => deleteDoc(dref('bills', b.id)).catch(err)));
  }

  // ----- Money -----
  function moneyView() {
    const yr = mp === 'Year', p = yr ? mk.slice(0, 4) : mk, two = ids();
    const person = mview === 'Combined' ? '' : (two.find(u => c.nameOf(u) === mview) || '');
    // Carried over = all income minus all spending from the first month with income up to the month before this one
    const startKey = yr ? p + '-01' : p;
    const carryFor = u => {
      const I2 = income.filter(i => !u || i.person === u), first = I2.reduce((m, i) => !m || i.month < m ? i.month : m, '');
      if (!first || first >= startKey) return 0;
      return sum(I2.filter(i => i.month >= first && i.month < startKey)) - sum(exps.filter(e => (!u || e.paidBy === u) && e.date.slice(0, 7) >= first && e.date.slice(0, 7) < startKey));
    };
    const E = exps.filter(e => (e.date || '').startsWith(p) && (!person || e.paidBy === person)), tot = sum(E);
    const I = income.filter(i => (i.month || '').startsWith(p) && (!person || i.person === person)), inc = sum(I);
    const by = f => sum(E.filter(f)), b = c.hh().budget || 0, bud = yr ? b * 12 : b, carry = carryFor(person), left = carry + inc - tot;
    let acc = 0;
    const seg = CATS.map((k, i) => { const v = tot ? by(e => e.category === k) / tot * 100 : 0, s = `${COL[i]} ${acc}% ${acc + v}%`; acc += v; return s; }).join(',');
    const legend = CATS.map((k, i) => by(e => e.category === k) ? `<span class="mu" style="white-space:nowrap"><span style="color:${COL[i]}">●</span>&nbsp;${k}&nbsp;${rm(by(e => e.category === k))}</span> ` : '').join('');
    const good = n => n >= 0 ? 'var(--te)' : '#d9534f', neg = n => (n < 0 ? '− ' : '') + rm(Math.abs(n));
    // money flow: income minus what was spent
    const flow = `<div class="card"><h2>Money flow${person ? ' · ' + c.esc(mview) : ''}</h2>${carry ? `<div class="row"><span class="grow">↪️ Carried over from ${yr ? 'before this year' : 'last month'}</span><b style="color:${good(carry)}">${neg(carry)}</b></div>` : ''}<div class="row"><span class="grow">💰 Income</span><b style="color:var(--te)">${rm(inc)}</b></div><div class="row"><span class="grow">💸 Spent</span><b>− ${rm(tot)}</b></div><div class="row"><span class="grow"><b>Left</b></span><b style="color:${good(left)}">${neg(left)}</b></div>${carry + inc > 0 ? `<div class="bar"><i style="width:${Math.min(100, tot / (carry + inc) * 100)}%"></i></div><span class="mu">${Math.round(tot / (carry + inc) * 100)}% of the money you had has been spent</span>` : '<span class="mu">Add income to see your money flow.</span>'}<br><button class="btn" style="margin-top:10px" data-a="newinc">+ Income</button></div>`;
    const each = !person && two.length ? `<div class="card"><h2>Each of you</h2>${two.map(u => { const i2 = sum(income.filter(x => (x.month || '').startsWith(p) && x.person === u)), s2 = sum(exps.filter(e => (e.date || '').startsWith(p) && e.paidBy === u)), cv = carryFor(u), l2 = cv + i2 - s2; return `<div class="row"><div class="grow"><b>${c.esc(c.nameOf(u))}</b><span class="mu">${cv ? 'Carried over ' + neg(cv) + ' · ' : ''}Income ${rm(i2)} · Spent ${rm(s2)}</span></div><b style="color:${good(l2)}">${neg(l2)} left</b></div>`; }).join('')}</div>` : '';
    const incList = `<div class="card"><h2>Income</h2>${I.slice().sort((a, b) => a.month < b.month ? 1 : -1).map(i => `<div class="row"><span class="ic">💰</span><div class="grow" data-a="ei" data-v="${i.id}"><b>${c.esc(i.source || 'Income')}</b><span class="mu">${c.meta([lbl(i.month), c.nameOf(i.person), i.note && c.esc(i.note)])}</span></div><b style="color:var(--te)">${rm(i.amount)}</b></div>`).join('') || '<p class="mu">No income in this period. Tap + Income.</p>'}</div>`;
    const budget = `<div class="card"><b>Budget</b>${bud ? `<div class="bar"><i style="width:${Math.min(100, tot / bud * 100)}%"></i></div><span class="mu">${rm(tot)} of ${rm(bud)} · ${tot > bud ? 'over budget' : rm(bud - tot) + ' left'}</span>` : '<p class="mu">No budget set yet.</p>'}<br><button class="btn" style="margin-top:10px" data-a="bud">${b ? 'Change' : 'Set'} monthly budget</button></div>`;
    const byPerson = `<div class="card"><h2>Spending by person</h2>${two.map(u => { const v = by(e => e.paidBy === u); return `<div class="row"><b style="width:64px">${c.esc(c.nameOf(u))}</b><div class="grow"><div class="bar"><i style="width:${tot ? v / tot * 100 : 0}%"></i></div></div><b>${rm(v)}</b></div>`; }).join('')}<span class="mu">Shared ${rm(by(e => e.shared))} · Personal ${rm(by(e => !e.shared))}</span></div>`;
    const shared = E.filter(e => e.shared), st = sum(shared);
    let bal = '';
    if (two.length === 2 && st > 0) {
      const diff = sum(shared.filter(e => e.paidBy === two[0])) - st / 2;
      bal = `<div class="card"><h2>Shared expenses</h2><b>${Math.abs(diff) < 0.5 ? 'All even ✓' : `${c.esc(c.nameOf(diff > 0 ? two[1] : two[0]))} owes ${c.esc(c.nameOf(diff > 0 ? two[0] : two[1]))} ${rm(Math.abs(diff))}`}</b><br><span class="mu">Shared spending of ${rm(st)} split equally between you, for this period.</span></div>`;
    }
    const list = E.slice().sort((a, b) => a.date < b.date ? 1 : -1).map(e => `<div class="row"><span class="ic">${e.billId ? '🔗' : ICO[e.category] || '✨'}</span><div class="grow" data-a="ee" data-v="${e.id}"><b>${c.esc(e.description || e.category)}</b><span class="mu">${c.meta([c.nameOf(e.paidBy) + ' paid', e.shared ? 'Shared' : 'Personal', e.category, e.date.slice(5), e.receipt && '🧾'])}</span></div><b>${rm(e.amount)}</b></div>`).join('');
    return `<h1>Money</h1>${c.pills(['Combined', ...two.map(u => c.nameOf(u))], mview, 'mview')}${c.pills(['Month', 'Year'], mp, 'mp')}${nav('mn', lbl(p))}${flow}${each}<div class="card" style="text-align:center"><div class="donut" style="background:conic-gradient(${tot ? seg : '#b6c2d9 0 100%'})"><div>${rm(tot)}</div></div>${legend}</div>${person ? '' : budget + byPerson + bal}${incList}<div class="card"><h2>Expenses</h2>${person ? `<p class="mu" style="margin-top:0">What ${c.esc(mview)} paid.</p>` : ''}${list || '<p class="mu">No expenses in this period.</p>'}<button class="btn g" data-a="csv">⬇ Export all as CSV</button></div>`;
  }

  function incSheet(i) {
    const two = ids(), def = i ? i.person : (two.find(u => c.nameOf(u) === mview) || c.user().uid);
    c.sheet(i ? 'Edit income' : 'Add income', `<label class="mu">Amount (RM)</label><input id="n-a" type="text" inputmode="decimal" value="${i ? i.amount : ''}"><label class="mu">For which month</label><input id="n-m" type="month" value="${c.esc(i ? i.month : (mp === 'Year' ? ym(new Date()) : mk))}"><label class="mu">Who earned it</label><select id="n-p">${two.map(u => `<option ${u === def ? 'selected' : ''}>${c.esc(c.nameOf(u))}</option>`).join('')}</select><label class="mu">Source</label><select id="n-s">${['Salary', 'Bonus', 'Allowance', 'Business', 'Gift', 'Other'].map(x => `<option ${(i && i.source) === x ? 'selected' : ''}>${x}</option>`).join('')}</select><label class="mu">Note</label><input id="n-n" value="${c.esc(i && i.note)}">${i ? '' : '<label class="mu">Also add the same amount for the next … months (0 = just this month)</label><input id="n-r" type="number" inputmode="numeric" value="0">'}`, () => {
      const amount = num($('#n-a').value), month = $('#n-m').value;
      if (!(amount > 0) || !/^\d{4}-\d{2}$/.test(month)) { c.toast('Please add an amount and a month'); return false; }
      const base = {amount, person: two.find(u => c.nameOf(u) === $('#n-p').value) || c.user().uid, source: $('#n-s').value, note: $('#n-n').value.trim()};
      mp = 'Month'; mk = month; if (mview !== 'Combined') mview = c.nameOf(base.person);
      c.toast(`Income saved: ${rm(amount)} for ${lbl(month)} (${c.nameOf(base.person)})`); c.redraw();
      if (i) updateDoc(dref('income', i.id), {...base, month, updatedAt: serverTimestamp()}).catch(err);
      else for (let k = 0; k <= Math.min(11, parseInt($('#n-r').value) || 0); k++) addDoc(col('income'), {...base, month: shift(month, k), createdBy: c.user().uid, createdAt: serverTimestamp()}).catch(err);
    }, i && (() => deleteDoc(dref('income', i.id)).catch(err)));
  }

  function showReceipt(id) {
    getDoc(dref('receipts', id)).then(s => {
      if (!s.exists()) { c.toast('Receipt not found'); return; }
      const d = document.createElement('div');
      d.className = 'ov'; d.style.cssText = 'align-items:center;z-index:30';
      d.innerHTML = `<img src="${s.data().data}" style="max-width:94%;max-height:86vh;border-radius:16px" alt="">`;
      d.onclick = () => d.remove();
      document.body.appendChild(d);
    }).catch(err);
  }

  function expSheet(e) {
    let receipt = null, busy = false;
    c.sheet(e ? 'Edit expense' : 'Add expense', `<label class="mu">Amount (RM)</label><input id="e-a" type="text" inputmode="decimal" value="${e ? e.amount : ''}"><label class="mu">Category</label><select id="e-c">${CATS.map(k => `<option ${e && e.category === k ? 'selected' : ''}>${k}</option>`).join('')}</select><label class="mu">Date</label><input id="e-d" type="date" value="${c.esc(e ? e.date : c.ymd(new Date()))}"><label class="mu">Who paid</label><select id="e-p">${opts(e ? e.paidBy : c.user().uid)}</select><label class="mu">Shared or personal</label><select id="e-s"><option value="1">Shared</option><option value="0" ${e && !e.shared ? 'selected' : ''}>Personal</option></select><label class="mu">Description</label><input id="e-t" value="${c.esc(e && e.description)}"><label class="mu">Receipt photo (optional)</label><div class="pills" style="padding:0 0 8px"><button class="pill" id="e-cam" type="button">📷 Take photo</button><button class="pill" id="e-gal" type="button">🖼️ From gallery</button>${e && e.receipt ? '<button class="pill" id="e-view" type="button">🧾 View receipt</button>' : ''}</div><p class="mu" id="e-msg"></p>`, () => {
      const amount = num($('#e-a').value), date = $('#e-d').value;
      if (!(amount > 0) || !date) { c.toast('Please add an amount and date'); return false; }
      const data = {amount, category: $('#e-c').value, date, paidBy: $('#e-p').value, shared: $('#e-s').value === '1', description: $('#e-t').value.trim(), updatedBy: c.user().uid, updatedAt: serverTimestamp()};
      if (busy) { c.toast('The photo is still loading…'); return false; }
      const ref = e ? dref('expenses', e.id) : doc(col('expenses')), flag = receipt ? {receipt: true} : {};
      if (e) updateDoc(ref, {...data, ...flag}).catch(err);
      else setDoc(ref, {...data, ...flag, createdBy: c.user().uid, createdAt: serverTimestamp()}).catch(err);
      if (receipt) setDoc(dref('receipts', ref.id), {data: receipt, by: c.user().uid, at: serverTimestamp()}).catch(err);
    }, e && (() => { deleteDoc(dref('expenses', e.id)).catch(err); if (e.receipt) deleteDoc(dref('receipts', e.id)).catch(err); }));
    const pick = camera => {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = 'image/*'; inp.style.display = 'none';
      if (camera) inp.setAttribute('capture', 'environment');
      document.body.appendChild(inp);
      inp.onchange = async () => {
        const f = inp.files[0]; inp.remove();
        if (!f) return;
        busy = true; $('#e-msg').textContent = 'Getting your photo ready…';
        try { receipt = await shrinkPhoto(f); $('#e-msg').textContent = '🧾 Receipt photo ready'; } catch (x) { err(x); $('#e-msg').textContent = 'Could not read that photo'; }
        busy = false;
      };
      inp.click();
    };
    $('#e-cam').onclick = () => pick(true);
    $('#e-gal').onclick = () => pick(false);
    if (e && e.receipt) $('#e-view').onclick = () => showReceipt(e.id);
  }

  function budSheet() {
    c.sheet('Monthly budget', `<label class="mu">Budget per month (RM)</label><input id="u-b" type="text" inputmode="decimal" value="${c.hh().budget || ''}">`, () => {
      const v = num($('#u-b').value);
      if (!(v >= 0)) return false;
      setDoc(c.hhRef(), {budget: v}, {merge: true}).catch(err);
    });
  }

  function csv() {
    const q = s => '"' + String(s ?? '').replace(/"/g, '""') + '"';
    const rows = [['Date', 'Amount', 'Category', 'Paid by', 'Shared or personal', 'Description'], ...exps.slice().sort((a, b) => a.date < b.date ? -1 : 1).map(e => [e.date, e.amount, e.category, c.nameOf(e.paidBy), e.shared ? 'Shared' : 'Personal', e.description]), ...income.map(i => [i.month, i.amount, 'Income: ' + (i.source || ''), c.nameOf(i.person), '', i.note])];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(q).join(',')).join('\n')], {type: 'text/csv'}));
    a.download = 'rumah-kita-expenses.csv';
    a.click();
  }

  return {
    billsView, moneyView,
    homeCards() {
      const k = ym(new Date()), tot = sum(exps.filter(e => (e.date || '').startsWith(k)));
      const L = bills.filter(b => b.due && dueIn(b, k)), pd = L.filter(b => isPaid(b, k)), b = c.hh().budget || 0;
      return `<div class="grid2"><div class="card" data-a="sub" data-v="money"><span class="mu">Spent this month</span><div class="big">${rm(tot)}</div><span class="mu">${b ? 'of ' + rm(b) : 'tap to set a budget'}</span></div><div class="card" data-a="sub" data-v="bills"><span class="mu">Bills paid</span><div class="big">${pd.length} / ${L.length}</div><div class="bar"><i style="width:${L.length ? pd.length / L.length * 100 : 0}%"></i></div></div></div>`;
    },
    search(q) {
      const h = s => String(s || '').toLowerCase().includes(q);
      return [...bills.filter(b => h(b.name)).map(b => ({ic: '🧾', text: b.name, sub: 'Bill · ' + rm(b.amount), go: 'sub:bills'})), ...exps.filter(e => h(e.description) || h(e.category)).map(e => ({ic: '💸', text: e.description || e.category, sub: 'Expense · ' + rm(e.amount), go: 'sub:money'}))];
    },
    stats() {
      const k = ym(new Date()), L = bills.filter(b => b.due && dueIn(b, k) && !isPaid(b, k));
      return {spent: sum(exps.filter(e => (e.date || '').startsWith(k))), unpaid: L.length, unpaidAmt: sum(L)};
    },
    subscribe(u) {
      const f = (n, set) => u.push(onSnapshot(col(n), s => { set(s.docs.map(d => ({id: d.id, ...d.data()}))); c.redraw(); }, err));
      f('bills', x => { bills = x; });
      f('expenses', x => { exps = x; });
      f('income', x => { income = x; });
    },
    reset() { bills = []; exps = []; income = []; mview = 'Combined'; },
    actions: {
      bm: v => { bm = shift(bm, +v); c.redraw(); },
      bcat: v => { bcat = v; c.redraw(); },
      bp: id => togglePay(id),
      be: id => billSheet(bills.find(x => x.id === id)),
      newbill: () => billSheet(),
      mp: v => { mp = v; c.redraw(); },
      mn: v => { mk = mp === 'Year' ? (+mk.slice(0, 4) + +v) + mk.slice(4) : shift(mk, +v); c.redraw(); },
      bud: budSheet,
      newexp: () => expSheet(),
      newinc: () => incSheet(),
      ei: id => incSheet(income.find(x => x.id === id)),
      mview: v => { mview = v; c.redraw(); },
      ee: id => { const e = exps.find(x => x.id === id); if (!e) return; if (e.billId) c.toast('This comes from a bill. Change it in Bills.'); else expSheet(e); },
      csv
    }
  };
}
