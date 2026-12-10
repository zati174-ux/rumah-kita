// recipes.js - Recipes, meal planner and the link to Inventory and Shopping (added in version 1.0)
import {collection, doc, addDoc, updateDoc, setDoc, deleteDoc, onSnapshot, serverTimestamp, arrayUnion} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const CATS = ['Breakfast', 'Lunch', 'Dinner', 'Dessert', 'Snack', 'Drinks'];
const STYLES = ['Stir-fry', 'Baked', 'Soup', 'Grill', 'No-cook', 'Other'];
const SLOTS = ['Breakfast', 'Lunch', 'Dinner', 'Snack'];
const SI = {Breakfast: '🥞', Lunch: '🥗', Dinner: '🍝', Snack: '🍎'};
const UN = {g: 'g', gram: 'g', grams: 'g', kg: 'kg', ml: 'ml', l: 'L', litre: 'L', liter: 'L', pcs: 'pcs', pc: 'pcs', piece: 'pcs', pieces: 'pcs', pack: 'pack', packs: 'pack', bottle: 'bottle', bottles: 'bottle', can: 'can', cans: 'can', box: 'box', cup: 'cup', cups: 'cup', tbsp: 'tbsp', tsp: 'tsp'};
const SMALL = ['tsp', 'tbsp', 'cup'];   // small amounts are never added to shopping automatically
const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MFULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const RED = 'color:#d9534f;font-weight:700';
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const fmt = n => Math.round(n * 100) / 100;
const slug = k => k.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const site = u => { try { return new URL(/^https?:/.test(u) ? u : 'https://' + u).hostname.replace('www.', ''); } catch (e) { return u; } };
// kg and L are turned into g and ml so amounts can be added up and compared
const base = (q, u) => u === 'kg' ? {q: q * 1000, u: 'g'} : u === 'L' ? {q: q * 1000, u: 'ml'} : {q, u};
const fromBase = (q, u) => u === 'kg' || u === 'L' ? q / 1000 : q;

function parseIng(line) {
  const w = line.trim().replace(/^(\d+(?:\.\d+)?)([a-zA-Z]+)/, '$1 $2').split(/\s+/);
  if (!w[0]) return null;
  let qty = 1, i = 0;
  if (/^[\d.]+(\/[\d.]+)?$/.test(w[0])) { const [a, b] = w[0].split('/'); qty = b ? a / b : +a; i = 1; }
  let unit = 'pcs';
  const u = UN[(w[i] || '').toLowerCase()];
  if (u && w.length > i + 1) { unit = u; i++; }
  if ((w[i] || '').toLowerCase() === 'of') i++;
  const name = w.slice(i).join(' ');
  return name ? {name, qty, unit} : null;
}
const ingText = i => `${fmt(i.qty)}${i.unit === 'pcs' ? '' : ' ' + i.unit} ${i.name}`;

export function initRecipes(c) {
  let recipes = [], meals = [], inv = [], shop = [], skips = new Set();
  const loaded = {};
  let tab = 'Recipes', openId = '', pv = 'Week', sel = c.ymd(new Date()), cm = sel.slice(0, 7);
  const col = n => collection(c.db, 'household', 'main', n);
  const dref = (n, id) => doc(c.db, 'household', 'main', n, id);
  const err = e => console.error(e);
  const uid = () => c.user().uid;
  const today = () => c.ymd(new Date());
  const P = d => new Date(d + 'T00:00');
  const dmy = d => { const x = P(d); return x.getDate() + ' ' + MN[x.getMonth()]; };
  const opt = (a, s) => a.map(x => `<option ${x === s ? 'selected' : ''}>${x}</option>`).join('');
  const recipe = id => recipes.find(r => r.id === id);

  // ----- the connection between meals, inventory and shopping -----
  const availOf = (name, bu) => inv.filter(i => i.name.toLowerCase() === name.toLowerCase() && base(1, i.unit).u === bu).reduce((s, i) => s + base(+i.qty || 0, i.unit).q, 0);
  function requirements() {
    const R = {}, t = today();
    meals.filter(m => m.status !== 'cooked' && m.date >= t && m.recipeId).forEach(m => {
      const r = recipe(m.recipeId); if (!r) return;
      const f = (m.servings || r.servings || 1) / (r.servings || 1);
      (r.ingredients || []).forEach(i => {
        if (SMALL.includes(i.unit)) return;
        const b = base(i.qty * f, i.unit), k = i.name.toLowerCase() + '|' + b.u;
        (R[k] = R[k] || {name: i.name, unit: i.unit, bu: b.u, q: 0}).q += b.q;
      });
    });
    return R;
  }
  const missing = () => Object.entries(requirements()).map(([k, x]) => ({k, ...x, have: availOf(x.name, x.bu), miss: x.q - availOf(x.name, x.bu)}));
  const ready = () => ['recipes', 'meals', 'inventory', 'shopping', 'skips'].every(k => loaded[k]);

  // Keeps recipe-made shopping items correct. It never touches items you added yourself.
  function sync() {
    if (!ready()) return;
    const want = {};
    missing().forEach(x => { if (x.miss > 0.0001 && !skips.has(x.k)) want['rcp-' + slug(x.k)] = {name: x.name, qty: fmt(fromBase(x.miss, x.unit)), unit: x.unit, key: x.k}; });
    const ex = {};
    shop.filter(s => s.source === 'recipe').forEach(s => { ex[s.id] = s; });
    Object.entries(want).forEach(([id, w]) => {
      const e = ex[id];
      if (!e || e.qty !== w.qty || e.done || e.name !== w.name) setDoc(dref('shopping', id), {name: w.name, category: 'Kitchen', qty: w.qty, unit: w.unit, note: 'For planned meals', link: '', source: 'recipe', key: w.key, done: false, addedBy: uid(), createdAt: serverTimestamp()}).catch(err);
    });
    Object.keys(ex).forEach(id => { if (!want[id]) deleteDoc(dref('shopping', id)).catch(err); });
  }

  // Cooking a meal takes its ingredients out of the inventory
  function cook(id) {
    const m = meals.find(x => x.id === id), r = m && recipe(m.recipeId);
    if (!m || m.status === 'cooked') return;
    if (r) {
      const f = (m.servings || r.servings || 1) / (r.servings || 1);
      (r.ingredients || []).forEach(i => {
        let left = base(i.qty * f, i.unit);
        inv.filter(x => x.name.toLowerCase() === i.name.toLowerCase() && base(1, x.unit).u === left.u).sort((a, b) => (a.expiry || '9') < (b.expiry || '9') ? -1 : 1).forEach(x => {
          if (left.q <= 0) return;
          const have = base(+x.qty || 0, x.unit).q, take = Math.min(have, left.q), nq = fmt(fromBase(have - take, x.unit));
          left.q -= take;
          if (take > 0) updateDoc(dref('inventory', x.id), {qty: nq, history: arrayUnion({d: today(), by: uid(), t: `used for ${m.name || r.name} (${x.qty} → ${nq})`}), updatedBy: uid(), updatedAt: serverTimestamp()}).catch(err);
        });
      });
    }
    updateDoc(dref('meals', id), {status: 'cooked', cookedAt: today()}).catch(err);
    c.toast('Cooked ✓ Inventory updated');
  }

  // ----- forms -----
  const F = (fields, v = {}) => fields.map(([k, l, t, o]) => `<label class="mu">${l}</label>` + (t === 'sel' ? `<select id="p-${k}">${opt(o, v[k])}</select>` : t === 'area' ? `<textarea id="p-${k}" rows="${k === 'ing' || k === 'steps' ? 5 : 2}">${c.esc(v[k])}</textarea>` : `<input id="p-${k}" type="${t || 'text'}" ${t === 'number' ? 'inputmode="decimal" step="any"' : ''} value="${c.esc(v[k])}">`)).join('');
  const read = fields => Object.fromEntries(fields.map(([k, , t]) => [k, t === 'number' ? (parseFloat($('#p-' + k).value) || 0) : $('#p-' + k).value.trim()]));
  const stamp = () => ({updatedBy: uid(), updatedAt: serverTimestamp()});

  const RF = [['name', 'Recipe name'], ['category', 'Food category', 'sel', CATS], ['style', 'Cooking style', 'sel', STYLES], ['prep', 'Preparation time (minutes)', 'number'], ['cook', 'Cooking time (minutes)', 'number'], ['servings', 'Servings', 'number'], ['ing', 'Ingredients (one per line, with amount and unit: 2 eggs, 200 g flour, 1 L milk)', 'area'], ['steps', 'Cooking steps (one per line)', 'area'], ['notes', 'Notes', 'area'], ['url', 'Reference URL (optional)', 'url']];
  function recipeForm(r) {
    const v = r ? {...r, ing: (r.ingredients || []).map(ingText).join('\n'), steps: (r.steps || []).join('\n')} : {category: 'Dinner', style: 'Other', servings: 2};
    c.sheet(r ? 'Edit recipe' : 'New recipe', F(RF, v), () => {
      const d = read(RF);
      if (!d.name) { c.toast('Please add a recipe name'); return false; }
      const data = {name: d.name, category: d.category, style: d.style, prep: d.prep, cook: d.cook, servings: d.servings || 2, ingredients: d.ing.split('\n').map(parseIng).filter(Boolean), steps: d.steps.split('\n').map(s => s.trim()).filter(Boolean), notes: d.notes, url: d.url};
      if (r) updateDoc(dref('recipes', r.id), {...data, ...stamp()}).catch(err);
      else addDoc(col('recipes'), {...data, favourite: false, createdBy: uid(), createdAt: serverTimestamp()}).catch(err);
    }, r && (() => { deleteDoc(dref('recipes', r.id)).catch(err); openId = ''; }));
  }
  const NONE = '(no recipe, type a name)';
  function mealForm(m, rid) {
    const ids = Object.keys(c.people()).sort(), forOpts = ['Both of us', ...ids.map(u => c.nameOf(u) + ' only')];
    const r0 = recipe(m ? m.recipeId : rid);
    const fields = [['date', 'Date', 'date'], ['slot', 'Meal time', 'sel', SLOTS], ['rec', 'Recipe from your collection', 'sel', [NONE, ...recipes.map(x => x.name)]], ['name', 'Meal name (if no recipe)'], ['servings', 'Servings', 'number'], ['for', 'Meal for', 'sel', forOpts]];
    const v = {date: m ? m.date : sel, slot: m ? m.slot : 'Dinner', rec: r0 ? r0.name : NONE, name: m && !m.recipeId ? m.name : '', servings: m ? m.servings : (r0 && r0.servings) || 2, for: m ? (m.for === 'both' ? forOpts[0] : c.nameOf(m.for) + ' only') : forOpts[0]};
    c.sheet(m ? 'Edit meal' : 'Plan a meal', F(fields, v), () => {
      const d = read(fields), rr = recipes.find(x => x.name === d.rec);
      if (!rr && !d.name) { c.toast('Pick a recipe or type a meal name'); return false; }
      const fi = forOpts.indexOf(d.for), data = {date: d.date || today(), slot: d.slot, recipeId: rr ? rr.id : '', name: rr ? rr.name : d.name, servings: d.servings || (rr && rr.servings) || 2, for: fi > 0 ? ids[fi - 1] : 'both'};
      if (m) updateDoc(dref('meals', m.id), {...data, ...stamp()}).catch(err);
      else addDoc(col('meals'), {...data, status: 'planned', createdBy: uid(), createdAt: serverTimestamp()}).catch(err);
    }, m && (() => deleteDoc(dref('meals', m.id)).catch(err)));
  }

  // ----- screens -----
  const heart = r => `<button class="chk" style="border:0;font-size:22px;color:#e0577a" data-a="rcfav" data-v="${r.id}">${r.favourite ? '♥' : '♡'}</button>`;
  function list() {
    const L = recipes.filter(r => tab !== 'Favourites' || r.favourite).sort((a, b) => a.name.localeCompare(b.name));
    return `<div class="card">${L.map(r => `<div class="row">${r.photo ? `<img class="av" style="width:42px;height:42px;border-radius:14px" src="${r.photo}" alt="">` : '<span class="ic">🍽️</span>'}<div class="grow" data-a="rcopen" data-v="${r.id}"><b>${c.esc(r.name)}</b><span class="mu">${c.meta([r.category, (r.prep + r.cook) ? (r.prep + r.cook) + ' min' : '', r.servings + ' servings'])}</span></div>${heart(r)}</div>`).join('') || `<p class="mu">${tab === 'Favourites' ? 'No favourites yet. Tap the ♡ on a recipe.' : 'No recipes yet. Tap + Recipe.'}</p>`}</div>`;
  }
  function detail() {
    const r = recipe(openId);
    if (!r) { openId = ''; return list(); }
    const ings = (r.ingredients || []).map(i => {
      if (SMALL.includes(i.unit)) return `<div class="row"><div class="grow"><b>${c.esc(ingText(i))}</b></div><span class="mu">pantry basics</span></div>`;
      const b = base(i.qty, i.unit), miss = b.q - availOf(i.name, b.u);
      return `<div class="row"><div class="grow"><b>${c.esc(ingText(i))}</b></div>${miss > 0.0001 ? `<span style="${RED};font-size:13px">need ${fmt(fromBase(miss, i.unit))} ${i.unit} more</span>` : '<span class="tag">✓ in stock</span>'}</div>`;
    }).join('');
    return `<button class="pill" data-a="rcback">← Recipes</button><div class="card" style="text-align:center;margin-top:10px">${r.photo ? `<img class="av" style="width:96px;height:96px;border-radius:24px" src="${r.photo}" alt="">` : '<div style="font-size:56px">🍽️</div>'}<h2>${c.esc(r.name)}</h2><span class="mu">${c.meta([r.category, r.style, r.prep ? 'prep ' + r.prep + ' min' : '', r.cook ? 'cook ' + r.cook + ' min' : '', r.servings + ' servings'])}</span><div class="pills" style="justify-content:center;padding:10px 0 0"><button class="pill on" data-a="rcplan" data-v="${r.id}">📅 Plan this meal</button><button class="pill" data-a="rcphoto" data-v="${r.id}">📷 Photo</button><button class="pill" data-a="rcedit" data-v="${r.id}">Edit</button>${heart(r)}</div></div><div class="card"><h2>Ingredients</h2>${ings || '<p class="mu">No ingredients yet.</p>'}<p class="mu">Compared with your inventory for ${r.servings} servings.</p></div><div class="card"><h2>Steps</h2>${(r.steps || []).map((s, i) => `<div class="row"><span class="ic">${i + 1}</span><div class="grow">${c.esc(s)}</div></div>`).join('') || '<p class="mu">No steps yet.</p>'}</div>${r.notes || r.url ? `<div class="card">${r.notes ? `<p style="margin:0 0 6px">${c.esc(r.notes)}</p>` : ''}${r.url ? `<a class="tag p" href="${c.esc(/^http/.test(r.url) ? r.url : 'https://' + r.url)}" target="_blank" rel="noopener">🔗 ${c.esc(site(r.url))}</a>` : ''}</div>` : ''}`;
  }
  const mealsOn = k => meals.filter(m => m.date === k).sort((a, b) => SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot));
  const mealRow = m => `<div class="row ${m.status === 'cooked' ? 'done' : ''}"><button class="chk ${m.status === 'cooked' ? 'on' : ''}" data-a="rccook" data-v="${m.id}">${m.status === 'cooked' ? '✓' : ''}</button><div class="grow" data-a="rcmeal" data-v="${m.id}"><b>${SI[m.slot] || ''} ${c.esc(m.name)}</b><span class="mu">${c.meta([m.slot, m.for === 'both' ? 'Both of us' : c.nameOf(m.for) + ' only', m.servings + ' servings', m.status === 'cooked' && 'cooked'])}</span></div></div>`;
  const dayCard = k => `<div class="card"><h2>${k === today() ? 'Today' : dmy(k)}</h2>${mealsOn(k).map(mealRow).join('') || '<p class="mu">Nothing planned.</p>'}</div>`;
  function planner() {
    let b;
    if (pv === 'Week') {
      const s = P(sel); s.setDate(s.getDate() - s.getDay());
      const days = [...Array(7)].map((_, i) => { const d = new Date(s); d.setDate(s.getDate() + i); return c.ymd(d); });
      b = `<div class="card"><div class="row" style="border:0;justify-content:space-between"><button class="pill" data-a="rcw" data-v="-7">‹</button><h2 style="margin:0">${dmy(days[0])} – ${dmy(days[6])}</h2><button class="pill" data-a="rcw" data-v="7">›</button></div></div>${days.map(dayCard).join('')}`;
    } else {
      const [y, m] = cm.split('-').map(Number), off = new Date(y, m - 1, 1).getDay(), dim = new Date(y, m, 0).getDate();
      let cells = ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(d => `<b>${d}</b>`).join('') + '<span></span>'.repeat(off);
      for (let d = 1; d <= dim; d++) { const k = cm + '-' + pad(d); cells += `<button class="${k === sel ? 'sel' : ''} ${k === today() ? 'td' : ''}" data-a="rcd" data-v="${k}">${d}<span class="dots">${mealsOn(k).length ? '<i style="background:#10a38c"></i>' : ''}</span></button>`; }
      b = `<div class="card"><div class="row" style="border:0;justify-content:space-between"><button class="pill" data-a="rcm" data-v="-1">‹</button><h2 style="margin:0">${MFULL[m - 1]} ${y}</h2><button class="pill" data-a="rcm" data-v="1">›</button></div><div class="cal">${cells}</div></div>${dayCard(sel)}`;
    }
    const hist = meals.filter(m => m.status === 'cooked').sort((a, b) => a.date < b.date ? 1 : -1).slice(0, 8);
    return `${c.pills(['Week', 'Month'], pv, 'rcpv')}${b}${hist.length ? `<div class="card"><h2>Meal history</h2>${hist.map(m => `<div class="row"><div class="grow"><b>${c.esc(m.name)}</b><span class="mu">${c.meta([dmy(m.date), m.slot])}</span></div></div>`).join('')}</div>` : ''}`;
  }
  function needs() {
    const M = missing(), buy = M.filter(x => x.miss > 0.0001 && !skips.has(x.k)), have = M.filter(x => x.miss <= 0.0001), sk = M.filter(x => skips.has(x.k));
    return `<div class="grid2"><div class="card"><span class="mu">Needed</span><div class="big">${M.length}</div></div><div class="card"><span class="mu">At home</span><div class="big">${have.length}</div></div></div><div class="card"><h2>Still to buy (${buy.length})</h2>${buy.map(x => `<div class="row"><div class="grow" data-a="rcskip" data-v="${c.esc(x.k)}"><b>${c.esc(x.name)}</b><span class="mu">need ${fmt(fromBase(x.q, x.unit))} ${x.unit} · have ${fmt(fromBase(x.have, x.unit))}</span></div><b style="${RED}">${fmt(fromBase(x.miss, x.unit))} ${x.unit}</b></div>`).join('') || '<p class="mu">Nothing to buy for your planned meals. 🎉</p>'}<p class="mu">Tap an item to mark it as already have or not needed.</p><button class="btn" data-a="tab" data-v="restock">Open shopping list</button></div>${have.length ? `<div class="card"><h2>Already at home</h2>${have.map(x => `<div class="row"><div class="grow"><b>${c.esc(x.name)}</b><span class="mu">need ${fmt(fromBase(x.q, x.unit))} ${x.unit}</span></div><span class="tag">✓</span></div>`).join('')}</div>` : ''}${sk.length ? `<div class="card"><h2>Skipped</h2>${sk.map(x => `<div class="row"><div class="grow"><b>${c.esc(x.name)}</b></div><button class="tag p" style="border:0" data-a="rcunskip" data-v="${c.esc(x.k)}">Undo</button></div>`).join('')}</div>` : ''}<p class="mu">Amounts like tsp, tbsp and cups are treated as pantry basics and are not added to shopping.</p>`;
  }

  return {
    view() {
      if (openId) return detail();
      return `<h1>Recipes</h1>${c.pills(['Recipes', 'Favourites', 'Planner', 'Shopping needs'], tab, 'rctab')}${tab === 'Planner' ? planner() : tab === 'Shopping needs' ? needs() : list()}`;
    },
    fab() {
      if (openId) return '';
      return tab === 'Planner' ? '<button class="btn fab" data-a="rcnewmeal">+ Plan meal</button>' : tab === 'Shopping needs' ? '' : '<button class="btn fab" data-a="rcnew">+ Recipe</button>';
    },
    upcoming() {
      const t = today(), lim = c.ymd(new Date(Date.now() + 7 * 864e5));
      return meals.filter(m => m.status !== 'cooked' && m.date >= t && m.date <= lim).map(m => ({d: m.date, t: '', ic: SI[m.slot] || '🍽️', text: m.name, sub: m.slot}));
    },
    search(q) {
      const h = s => String(s || '').toLowerCase().includes(q);
      return recipes.filter(r => h(r.name) || (r.ingredients || []).some(i => h(i.name))).map(r => ({ic: '🍽️', text: r.name, sub: 'Recipe', go: 'sub:recipes'}));
    },
    subscribe(u) {
      const f = (n, key, set) => u.push(onSnapshot(col(n), {includeMetadataChanges: true}, s => { set(s.docs.map(d => ({id: d.id, ...d.data()}))); if (!s.metadata.fromCache) loaded[key] = true; c.redraw(); if (key !== 'shopping') sync(); }, err));
      f('recipes', 'recipes', x => { recipes = x; });
      f('meals', 'meals', x => { meals = x; });
      f('inventory', 'inventory', x => { inv = x; });
      f('shopping', 'shopping', x => { shop = x; });
      f('mealSkips', 'skips', x => { skips = new Set(x.map(y => y.key)); });
    },
    reset() { recipes = []; meals = []; inv = []; shop = []; skips = new Set(); Object.keys(loaded).forEach(k => delete loaded[k]); openId = ''; },
    actions: {
      rctab: v => { tab = v; openId = ''; c.redraw(); },
      rcopen: id => { openId = id; c.redraw(); },
      rcback: () => { openId = ''; c.redraw(); },
      rcfav: id => { const r = recipe(id); if (r) updateDoc(dref('recipes', id), {favourite: !r.favourite}).catch(err); },
      rcnew: () => recipeForm(),
      rcedit: id => recipeForm(recipe(id)),
      rcplan: id => mealForm(null, id),
      rcphoto: id => c.pickPhoto(p => updateDoc(dref('recipes', id), {photo: p}).then(() => c.toast('Photo saved ✓')).catch(err)),
      rcpv: v => { pv = v; c.redraw(); },
      rcw: v => { const d = P(sel); d.setDate(d.getDate() + +v); sel = c.ymd(d); cm = sel.slice(0, 7); c.redraw(); },
      rcm: v => { const [y, m] = cm.split('-').map(Number); cm = c.ymd(new Date(y, m - 1 + +v, 1)).slice(0, 7); sel = cm + '-01'; c.redraw(); },
      rcd: v => { sel = v; c.redraw(); },
      rcnewmeal: () => mealForm(),
      rcmeal: id => mealForm(meals.find(x => x.id === id)),
      rccook: cook,
      rcskip: k => c.sheet('Ingredient', '<p>Mark this ingredient as <b>already have</b> or <b>not needed</b>? It will be taken off the recipe shopping list.</p>', () => { setDoc(dref('mealSkips', slug(k)), {key: k}).catch(err); }),
      rcunskip: k => deleteDoc(dref('mealSkips', slug(k))).catch(err)
    }
  };
}
