// backup.js - Export and restore everything (added in version 1.5)
import {collection, doc, getDocs, getDoc, setDoc, writeBatch} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const COLS = ['tasks', 'bills', 'expenses', 'shopping', 'inventory', 'events', 'pets', 'petRecords', 'recipes', 'meals', 'mealSkips', 'wishes', 'goals', 'contributions', 'notes', 'homeItems', 'memories', 'memoryPhotos', 'nudges', 'income', 'receipts', 'usual', 'vehicles', 'vehicleRecords', 'skincare', 'skincareLog'];
const $ = s => document.querySelector(s);

export function initBackup(c) {
  const err = e => console.error(e);
  const uid = () => c.user().uid;
  const hcol = n => collection(c.db, 'household', 'main', n);

  async function exportAll() {
    try {
      c.toast('Preparing your backup…');
      const out = {app: 'Rumah Kita', format: 1, date: new Date().toISOString(), by: uid(), collections: {}};
      for (const n of COLS) { const s = await getDocs(hcol(n)); out.collections[n] = s.docs.map(d => ({id: d.id, data: d.data()})); }
      const h = await getDoc(doc(c.db, 'household', 'main'));
      out.household = h.exists() ? h.data() : {};
      const me = await getDoc(doc(c.db, 'people', uid()));
      out.myProfile = me.exists() ? me.data() : {};
      const pv = await getDocs(collection(c.db, 'people', uid(), 'private'));
      out.myPrivate = pv.docs.map(d => ({id: d.id, data: d.data()}));
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(out)], {type: 'application/json'}));
      a.download = 'rumah-kita-backup-' + c.ymd(new Date()) + '.json';
      document.body.appendChild(a); a.click(); a.remove();
      setDoc(c.hhRef(), {lastBackup: new Date().toISOString(), lastBackupBy: uid()}, {merge: true}).catch(err);
      c.toast('Backup saved ✓');
    } catch (e) { err(e); c.toast('Backup did not finish. Please try again.'); }
  }

  async function restore(file) {
    try {
      const b = JSON.parse(await file.text());
      if (b.app !== 'Rumah Kita' || !b.collections) { c.toast('That is not a Rumah Kita backup'); return; }
      const jobs = [];
      Object.entries(b.collections).forEach(([n, L]) => { if (COLS.includes(n)) L.forEach(x => jobs.push([doc(c.db, 'household', 'main', n, x.id), x.data, false])); });
      if (b.household) { const h = {...b.household}; delete h.lastBackup; jobs.push([c.hhRef(), h, true]); }
      if (b.myProfile && b.by === uid()) jobs.push([doc(c.db, 'people', uid()), b.myProfile, true]);
      if (b.myPrivate && b.by === uid()) b.myPrivate.forEach(x => jobs.push([doc(c.db, 'people', uid(), 'private', x.id), x.data, false]));
      if (!confirm('Restore ' + jobs.length + ' items from ' + (b.date || '').slice(0, 10) + '? Items with the same ID will be overwritten. Nothing else is deleted.')) return;
      c.toast('Restoring… please wait');
      let batch = writeBatch(c.db), n = 0, size = 0;
      for (const [ref, data, merge] of jobs) {
        const len = JSON.stringify(data).length;
        if (n >= 400 || size + len > 6e6) { await batch.commit(); batch = writeBatch(c.db); n = 0; size = 0; }
        merge ? batch.set(ref, data, {merge: true}) : batch.set(ref, data);
        n++; size += len;
      }
      await batch.commit();
      c.toast('Restore finished ✓');
    } catch (e) { err(e); c.toast('Restore did not finish. The file may be damaged.'); }
  }

  return {
    view() {
      const lb = c.hh().lastBackup;
      return `<h1>Backup</h1><div class="card"><p style="margin-top:0">Save a copy of everything: tasks, bills, expenses, shopping, inventory, calendar, pets, recipes, notes, memories and photos, plus your own private medical records. Your husband’s private records are saved from his own phone.</p><p class="mu">Last backup: ${lb ? new Date(lb).toLocaleString('en-GB') : 'never'}</p><button class="btn" data-a="bkexp">⬇ Export backup</button></div><div class="card"><h2>Restore</h2><p class="mu">Bring data back from a backup file. You will be asked to confirm first.</p><button class="btn g" data-a="bkres">Restore from a file</button></div>`;
    },
    actions: {
      bkexp: exportAll,
      bkres: () => c.sheet('Restore from a backup', '<p>Choose a Rumah Kita backup file, then tap Save to continue. You will be asked to confirm.</p><input id="bk-f" type="file" accept=".json,application/json">', () => {
        const f = $('#bk-f').files[0];
        if (!f) { c.toast('Please choose a backup file'); return false; }
        restore(f);
      })
    }
  };
}
