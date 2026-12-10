// memories.js - Memories, photo albums and timeline for Rumah Kita (added in version 1.3)
// Photos are shrunk on your phone (about 100 KB each) and saved in the database,
// so no payment card is needed. Each memory keeps a tiny cover picture for fast lists.
import {collection, doc, setDoc, updateDoc, deleteDoc, getDocs, onSnapshot, query, where, serverTimestamp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const CATS = ['Couple memories', 'Pet memories', 'Special occasions', 'Birthdays', 'Anniversaries', 'Travel', 'Everyday moments'];
const MFULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const $ = s => document.querySelector(s);

// Shrink a photo: "full" for viewing (longest side 1000 px) and a small square "thumb" for lists
function shrink(file) {
  return new Promise((res, rej) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, 1000 / Math.max(img.width, img.height)), a = document.createElement('canvas');
      a.width = Math.round(img.width * k); a.height = Math.round(img.height * k);
      a.getContext('2d').drawImage(img, 0, 0, a.width, a.height);
      const side = Math.min(img.width, img.height), b = document.createElement('canvas');
      b.width = b.height = 240;
      b.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 240, 240);
      URL.revokeObjectURL(url);
      res({full: a.toDataURL('image/jpeg', 0.72), thumb: b.toDataURL('image/jpeg', 0.7)});
    };
    img.onerror = rej;
    img.src = url;
  });
}

export function initMemories(c) {
  let mems = [], photos = [], unsubPhotos = null, openId = '', mv = 'Timeline', mc = 'All';
  const col = n => collection(c.db, 'household', 'main', n);
  const dref = (n, id) => doc(c.db, 'household', 'main', n, id);
  const err = e => console.error(e);
  const uid = () => c.user().uid;
  const today = () => c.ymd(new Date());
  const dmy = d => { if (!d) return ''; const x = new Date(d + 'T00:00'); return x.getDate() + ' ' + MN[x.getMonth()] + ' ' + x.getFullYear(); };
  const opt = (a, s) => a.map(x => `<option ${x === s ? 'selected' : ''}>${x}</option>`).join('');
  const mem = id => mems.find(m => m.id === id);

  function watchPhotos(id) {
    if (unsubPhotos) unsubPhotos();
    photos = [];
    unsubPhotos = id ? onSnapshot(query(col('memoryPhotos'), where('memoryId', '==', id)), s => { photos = s.docs.map(d => ({id: d.id, ...d.data()})); c.redraw(); }, err) : null;
  }

  // ----- add / edit form with photo picking -----
  function form(m) {
    let pending = [], busy = 0;
    const v = m || {date: today(), category: 'Everyday moments'};
    c.sheet(m ? 'Edit memory' : 'New memory', `<label class="mu">Title</label><input id="m-t" value="${c.esc(v.title)}"><label class="mu">Date</label><input id="m-d" type="date" value="${c.esc(v.date)}"><label class="mu">Category</label><select id="m-c">${opt(CATS, v.category)}</select><label class="mu">Album (optional, e.g. Langkawi 2026)</label><input id="m-a" value="${c.esc(v.album)}"><label class="mu">Caption</label><input id="m-p" value="${c.esc(v.caption)}"><label class="mu">Notes</label><textarea id="m-n" rows="2">${c.esc(v.notes)}</textarea><label class="mu">Photos</label><div class="pills" style="padding:0 0 8px"><button class="pill" id="m-cam" type="button">📷 Take photo</button><button class="pill" id="m-gal" type="button">🖼️ From gallery</button></div><div id="m-prev"></div><p class="mu" id="m-msg"></p>`, () => {
      const title = $('#m-t').value.trim();
      if (!title) { c.toast('Please add a title'); return false; }
      if (busy) { c.toast('Photos are still loading…'); return false; }
      const data = {title, date: $('#m-d').value || today(), category: $('#m-c').value, album: $('#m-a').value.trim(), caption: $('#m-p').value.trim(), notes: $('#m-n').value.trim()};
      const ref = m ? dref('memories', m.id) : doc(col('memories'));
      const extra = pending.length ? {photoCount: ((m && m.photoCount) || 0) + pending.length, cover: (m && m.cover) || pending[0].thumb} : {};
      if (m) updateDoc(ref, {...data, ...extra, updatedBy: uid(), updatedAt: serverTimestamp()}).catch(err);
      else setDoc(ref, {...data, photoCount: pending.length, cover: pending.length ? pending[0].thumb : '', favourite: false, createdBy: uid(), createdAt: serverTimestamp()}).catch(err);
      pending.forEach(p => setDoc(doc(col('memoryPhotos')), {memoryId: ref.id, data: p.full, date: p.date || data.date, caption: (p.caption || '').trim(), by: uid(), createdAt: serverTimestamp()}).catch(err));
    }, m && (() => {
      getDocs(query(col('memoryPhotos'), where('memoryId', '==', m.id))).then(s => s.forEach(d => deleteDoc(d.ref).catch(err))).catch(err);
      deleteDoc(dref('memories', m.id)).catch(err); openId = ''; watchPhotos('');
    }));
    // each new photo gets its own date and caption (photos are not always from the same day)
    const addPrev = i => $('#m-prev').insertAdjacentHTML('beforeend', `<div class="row"><img src="${pending[i].thumb}" style="width:52px;height:52px;border-radius:14px;object-fit:cover;flex:none" alt=""><div class="grow"><input type="date" data-i="${i}" data-k="d" value="${pending[i].date}" style="margin:0 0 6px"><input data-i="${i}" data-k="c" placeholder="Caption for this photo (optional)" style="margin:0"></div></div>`);
    $('#m-prev').oninput = e => { const t = e.target, i = t.dataset.i; if (i === undefined) return; if (t.dataset.k === 'd') pending[i].date = t.value; else pending[i].caption = t.value; };
    const pick = (multiple, camera) => {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = 'image/*'; inp.multiple = multiple; inp.style.display = 'none';
      if (camera) inp.setAttribute('capture', 'environment');
      document.body.appendChild(inp);
      inp.onchange = async () => {
        const files = [...inp.files]; inp.remove();
        busy += files.length; $('#m-msg').textContent = 'Getting your photos ready…';
        for (const f of files) {
          try { const p = await shrink(f); p.date = f.lastModified ? c.ymd(new Date(f.lastModified)) : ($('#m-d').value || today()); p.caption = ''; pending.push(p); addPrev(pending.length - 1); } catch (e) { err(e); }
          busy--;
        }
        $('#m-msg').textContent = pending.length + ' new photo' + (pending.length === 1 ? '' : 's') + ' ready';
      };
      inp.click();
    };
    $('#m-cam').onclick = () => pick(false, true);
    $('#m-gal').onclick = () => pick(true, false);
  }

  // ----- screens -----
  const heart = m => `<button class="chk" style="border:0;font-size:22px;color:#e0577a" data-a="mmfav" data-v="${m.id}">${m.favourite ? '♥' : '♡'}</button>`;
  const card = m => `<div class="row">${m.cover ? `<img src="${m.cover}" style="width:52px;height:52px;border-radius:14px;object-fit:cover;flex:none" alt="">` : '<span class="ic">📸</span>'}<div class="grow" data-a="mmopen" data-v="${m.id}"><b>${c.esc(m.title)}</b><span class="mu">${c.meta([dmy(m.date), m.category, m.album && c.esc(m.album), (m.photoCount || 0) + ' photos'])}</span></div>${heart(m)}</div>`;
  const sorted = L => L.slice().sort((a, b) => a.date < b.date ? 1 : -1);

  function list() {
    let L = sorted(mems).filter(m => (mc === 'All' || m.category === mc) && (mv !== 'Favourites' || m.favourite));
    if (mv === 'Albums') {
      const g = {};
      L.forEach(m => (g[m.album || 'No album'] = g[m.album || 'No album'] || []).push(m));
      return Object.keys(g).sort().map(k => `<div class="card"><h2>${c.esc(k)}</h2>${g[k].map(card).join('')}</div>`).join('') || '<div class="card"><p class="mu">No albums yet. Add an album name when you create a memory.</p></div>';
    }
    let last = '';
    const out = L.map(m => { const x = new Date(m.date + 'T00:00'), h = MFULL[x.getMonth()] + ' ' + x.getFullYear(), head = h !== last ? `<h2 style="margin:14px 4px 6px">${h}</h2>` : ''; last = h; return head + `<div class="card" style="padding:4px 16px">${card(m)}</div>`; }).join('');
    return out || `<div class="card"><p class="mu">${mv === 'Favourites' ? 'No favourites yet. Tap the ♡ on a memory.' : 'No memories yet. Tap + Memory.'}</p></div>`;
  }
  function detail() {
    const m = mem(openId);
    if (!m) { openId = ''; watchPhotos(''); return list(); }
    return `<button class="pill" data-a="mmback">← Memories</button><div class="card" style="margin-top:10px"><div style="display:flex;justify-content:space-between;align-items:center"><h2 style="margin:0">${c.esc(m.title)}</h2>${heart(m)}</div><span class="mu">${c.meta([dmy(m.date), m.category, m.album && c.esc(m.album), 'added by ' + c.nameOf(m.createdBy)])}</span>${m.caption ? `<p style="margin:10px 0 0">${c.esc(m.caption)}</p>` : ''}${m.notes ? `<p class="mu" style="white-space:pre-wrap">${c.esc(m.notes)}</p>` : ''}<div class="pills" style="padding:10px 0 0"><button class="pill on" data-a="mmedit" data-v="${m.id}">✏️ Edit &amp; add photos</button></div></div><div class="card"><div class="photos2">${photos.slice().sort((a, b) => (a.date || '') < (b.date || '') ? -1 : 1).map(p => `<div><img src="${p.data}" data-a="mmview" data-v="${p.id}" alt=""><span class="mu" style="display:block;margin-top:4px">${c.meta([p.date && dmy(p.date), p.caption && c.esc(p.caption)])}</span></div>`).join('')}</div>${!photos.length ? '<p class="mu">' + (m.photoCount ? 'Loading photos…' : 'No photos yet. Tap Edit &amp; add photos.') + '</p>' : ''}</div>`;
  }

  return {
    view() {
      if (openId) return detail();
      return `<h1>Memories</h1>${c.pills(['Timeline', 'Albums', 'Favourites'], mv, 'mmv')}${c.pills(['All', ...CATS], mc, 'mmc')}${list()}`;
    },
    fab: () => openId ? '' : '<button class="btn fab" data-a="mmnew">+ Memory</button>',
    search(q) {
      const h = s => String(s || '').toLowerCase().includes(q);
      return mems.filter(m => h(m.title) || h(m.caption) || h(m.notes) || h(m.album)).map(m => ({ic: '📸', text: m.title, sub: 'Memory · ' + dmy(m.date), go: 'sub:memories'}));
    },
    subscribe(u) { u.push(onSnapshot(col('memories'), s => { mems = s.docs.map(d => ({id: d.id, ...d.data()})); c.redraw(); }, err)); u.push(() => watchPhotos('')); },
    reset() { mems = []; photos = []; openId = ''; if (unsubPhotos) unsubPhotos(); unsubPhotos = null; },
    actions: {
      mmv: v => { mv = v; c.redraw(); },
      mmc: v => { mc = v; c.redraw(); },
      mmnew: () => form(),
      mmopen: id => { openId = id; watchPhotos(id); c.redraw(); },
      mmback: () => { openId = ''; watchPhotos(''); c.redraw(); },
      mmedit: id => form(mem(id)),
      mmfav: id => { const m = mem(id); if (m) updateDoc(dref('memories', id), {favourite: !m.favourite}).catch(err); },
      mmview: id => {
        const p = photos.find(x => x.id === id); if (!p) return;
        $('#ov').innerHTML = `<div class="ov" style="align-items:center"><div class="sheet" style="border-radius:26px;margin:12px;text-align:center"><img src="${p.data}" style="max-width:100%;max-height:50vh;border-radius:16px" alt=""><label class="mu" style="display:block;text-align:left;margin-top:8px">Date of this photo</label><input id="pv-d" type="date" value="${c.esc(p.date || '')}"><label class="mu" style="display:block;text-align:left">Caption</label><input id="pv-c" value="${c.esc(p.caption || '')}"><div class="btns"><button class="btn g red" data-a="mmdel" data-v="${id}">Delete</button><button class="btn g" data-a="mmx">Close</button><button class="btn" data-a="mmsave" data-v="${id}">Save</button></div></div></div>`;
      },
      mmsave: id => { updateDoc(dref('memoryPhotos', id), {date: $('#pv-d').value, caption: $('#pv-c').value.trim()}).catch(err); $('#ov').innerHTML = ''; c.toast('Saved ✓'); },
      mmx: () => { $('#ov').innerHTML = ''; },
      mmdel: id => { deleteDoc(dref('memoryPhotos', id)).catch(err); const m = mem(openId); if (m) updateDoc(dref('memories', m.id), {photoCount: Math.max(0, (m.photoCount || 1) - 1)}).catch(err); $('#ov').innerHTML = ''; }
    }
  };
}
