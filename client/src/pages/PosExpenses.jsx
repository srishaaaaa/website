import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { inr } from '../lib/format';
import { useApp } from '../context/App';
import { Icon, TitleActions } from '../components/AdminShell';
import { PeriodFilter, periodRange, todayStr, usePeriod } from '../components/PeriodFilter';
import { downloadCsv } from '../components/StockMovements';

const toPaise = s => { const n = Math.round(parseFloat(String(s || '').replace(/,/g, '')) * 100); return Number.isFinite(n) && n > 0 ? n : 0 };
const MODE = { cash: 'Cash', upi: 'UPI / GPay', card: 'Card' };
const dmy = d => d ? new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
const blank = () => ({ title: '', amount: '', date: todayStr(), category: '', mode: 'cash', notes: '', subtract: true });

// Expense Tracker: record what the shop spends; analytics takes it off sales for the real net profit.
// Tracker: figures, the expense log (search, category, sort, linked to analytics or not), spend by category and the analytics deduction by payment mode.
// Report: totals, net profit strip, by category, by payment mode and every entry, ready to download or print.
export default function PosExpenses() {
  const { toast } = useApp();
  const [tab, setTab] = useState('tracker');
  const [per, setPer] = usePeriod('month'); const [rows, setRows] = useState(null); const [cats, setCats] = useState([]); const [err, setErr] = useState();
  const [ded, setDed] = useState(null); const [sales, setSales] = useState(null);
  const [form, setForm] = useState(null); const [editId, setEditId] = useState(null); const [busy, setBusy] = useState(false);
  const [manage, setManage] = useState(false); const [newCat, setNewCat] = useState('');
  const [fc, setFc] = useState('all'); const [q, setQ] = useState(''); const [sort, setSort] = useState('date-desc');
  const [from, to] = periodRange(per);
  const load = useCallback(() => {
    api(`/admin/pos/expenses?from=${from}&to=${to}`).then(r => { setRows(r); setErr() }).catch(e => setErr(e.message));
    api(`/admin/pos/reports?from=${from}&to=${to}`).then(setSales).catch(() => setSales(false)); // staff without analytics: no net profit
  }, [from, to]);
  const loadCats = useCallback(() => api('/admin/pos/expense-categories').then(setCats).catch(e => setErr(e.message)), []);
  useEffect(() => { load() }, [load]);
  useEffect(() => { loadCats(); api('/admin/pos/expense-deduct').then(setDed).catch(() => {}) }, [loadCats]);

  const list = rows || [];
  const total = list.reduce((s, x) => s + x.amount, 0);
  const subtracted = list.filter(x => x.subtract).reduce((s, x) => s + x.amount, 0);
  const byCat = useMemo(() => { const m = new Map(); for (const x of list) m.set(x.category, (m.get(x.category) || 0) + x.amount); return [...m].sort((a, b) => b[1] - a[1]) }, [list]);
  const byMode = useMemo(() => Object.keys(MODE).map(k => [k, list.filter(x => x.paymentMode === k).reduce((s, x) => s + x.amount, 0), list.filter(x => x.paymentMode === k && x.subtract).reduce((s, x) => s + x.amount, 0)]), [list]);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    const out = list.filter(x => (fc === 'all' || x.category === fc) && (!t || `${x.title} ${x.category} ${x.notes || ''}`.toLowerCase().includes(t)));
    const cmp = { 'date-desc': (a, b) => b.date.localeCompare(a.date) || b.id - a.id, 'date-asc': (a, b) => a.date.localeCompare(b.date) || a.id - b.id, 'amount-desc': (a, b) => b.amount - a.amount, 'amount-asc': (a, b) => a.amount - b.amount }[sort];
    return out.sort(cmp);
  }, [list, fc, q, sort]);
  const logCats = [...new Set([...cats, ...list.map(x => x.category)])].sort();
  const revenue = sales ? (sales.revenue ?? 0) : null;
  const net = sales ? (sales.net ?? (revenue - subtracted)) : null;
  const perLabel = per.p === 'all' ? 'All time' : per.p === 'custom' ? 'Custom dates' : `This ${String(per.p).replace(/^this-?/, '')}`;

  const open = (x = null) => { setEditId(x?.id ?? null); setForm(x ? { title: x.title, amount: String(x.amount / 100), date: x.date, category: x.category, mode: x.paymentMode, notes: x.notes || '', subtract: x.subtract } : { ...blank(), category: '' }); setErr() };
  const save = async e => {
    e.preventDefault(); setBusy(true); setErr();
    try {
      const category = form.category.trim() || 'General';
      if (!cats.some(c => c.toLowerCase() === category.toLowerCase())) { try { setCats(await api('/admin/pos/expense-categories', { method: 'POST', body: { name: category } })) } catch { /* saved with the name anyway */ } }
      await api(editId ? '/admin/pos/expenses/' + editId : '/admin/pos/expenses', { method: editId ? 'PATCH' : 'POST', body: { title: form.title.trim(), category, amount: toPaise(form.amount), paymentMode: form.mode, date: form.date, notes: form.notes.trim(), subtract: form.subtract } });
      toast(editId ? 'Expense updated.' : 'Expense added.'); setForm(null); setEditId(null); load();
    } catch (x) { setErr(x.issues?.[0]?.message || (x.message === 'Validation failed' ? 'Enter what it was for and an amount above ₹0.' : x.message)) } finally { setBusy(false) }
  };
  const toggleLink = async x => {
    try { await api('/admin/pos/expenses/' + x.id, { method: 'PATCH', body: { title: x.title, category: x.category, amount: x.amount, paymentMode: x.paymentMode, date: x.date, notes: x.notes || '', subtract: !x.subtract } }); load() } catch (e) { setErr(e.message) }
  };
  const del = async x => { if (!confirm(`Delete expense “${x.title}”?`)) return; try { await api('/admin/pos/expenses/' + x.id, { method: 'DELETE' }); toast('Expense deleted.'); load() } catch (e) { setErr(e.message) } };
  const setMode = async (k, on) => { const modes = { ...ded.modes, [k]: on }; setDed({ ...ded, modes }); try { setDed(await api('/admin/pos/expense-deduct', { method: 'PUT', body: { modes } })); load() } catch (e) { setErr(e.message) } };
  const addCat = async e => { e.preventDefault(); try { setCats(await api('/admin/pos/expense-categories', { method: 'POST', body: { name: newCat.trim() } })); setNewCat(''); toast('Category added.') } catch (x) { setErr(x.message) } };
  const delCat = async name => { if (!confirm(`Remove the category “${name}”? Expenses already saved under it keep their name.`)) return; try { setCats(await api('/admin/pos/expense-categories?name=' + encodeURIComponent(name), { method: 'DELETE' })) } catch (x) { setErr(x.message) } };
  const csv = () => downloadCsv(`expenses-${from}-to-${to}.csv`, ['Date', 'Title', 'Category', 'Paid via', 'Subtracted in analytics', 'Amount (₹)', 'Notes'], shown.map(x => [x.date, x.title, x.category, MODE[x.paymentMode], x.subtract ? 'Yes' : 'No', (x.amount / 100).toFixed(2), x.notes || '']));

  const kpi = (label, value, sub, tone, icon) => <div className={`xk ${tone}`}><div className="xk-t"><span>{label}</span><i><Icon n={icon} size={16} /></i></div><b>{value}</b><small>{sub}</small></div>;

  return (
    <div className="xp">
      <TitleActions><div className="advh">{tab === 'tracker' ? <><button type="button" className="dpos-btn outline" onClick={() => setManage(true)}><Icon n="tag" size={15} />Categories</button><button type="button" className="dpos-btn" onClick={() => open()}><Icon n="plus" size={15} />Add expense</button></>
            : <><button type="button" className="dpos-btn outline" onClick={csv} disabled={!list.length}><Icon n="download" size={15} />Download CSV (Excel)</button><button type="button" className="dpos-btn outline" onClick={() => window.print()}><Icon n="doc" size={15} />Print / Save PDF</button></>}</div></TitleActions>
      <div className="xp-top">
        <div className="xp-tabs" role="tablist">{[['tracker', 'Tracker'], ['report', 'Report']].map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
        <PeriodFilter value={per} onChange={setPer} />

      </div>
      {err && !form && <p className="dpos-err" role="alert">{err}</p>}

      {tab === 'tracker' ? <>
        <div className="xk-row">
          {kpi('Net profit', net == null ? '…' : net === false || sales === false ? '—' : inr(net), sales === false ? 'Needs analytics access' : 'Revenue − expenses', 'green', 'trend')}
          {kpi('Total expenses', rows ? inr(total) : '…', `${perLabel}`, 'red', 'wallet')}
          {kpi('Entries', rows ? list.length : '…', 'Expenses recorded', 'ink', 'doc')}
          {kpi('Top category', byCat[0]?.[0] || '—', byCat[0] ? `${inr(byCat[0][1])} spent` : 'Highest spend', 'gold', 'tag')}
        </div>
        <div className="xp-main">
          <div className="xp-left">
            <div className="xp-filters">
              <label className="xp-search"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></svg><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search title, notes, category…" aria-label="Search expenses" /></label>
              <select value={fc} onChange={e => setFc(e.target.value)} aria-label="Category"><option value="all">All categories</option>{logCats.map(c => <option key={c}>{c}</option>)}</select>
              <select value={sort} onChange={e => setSort(e.target.value)} aria-label="Sort"><option value="date-desc">Date · Newest</option><option value="date-asc">Date · Oldest</option><option value="amount-desc">Amount · Highest</option><option value="amount-asc">Amount · Lowest</option></select>
            </div>
            <section className="xp-card xp-log">
              {!rows ? <p className="xp-empty">Loading…</p> : !shown.length ? <p className="xp-empty">No expenses in this period. <button type="button" className="xp-link" onClick={() => open()}>Add one</button></p> : (
                <div className="dpos-tw"><table>
                  <thead><tr><th>Date</th><th>Title</th><th>Category</th><th>Paid</th><th>Analytics</th><th className="r">Amount</th><th className="r">Action</th></tr></thead>
                  <tbody>{shown.map(x => <tr key={x.id}>
                    <td className="xp-date">{dmy(x.date)}</td>
                    <td><b>{x.title}</b>{x.notes && <small className="xp-note">{x.notes}</small>}</td>
                    <td><span className="xp-chip"><Icon n="tag" size={12} />{x.category}</span></td>
                    <td className="xp-paid">{MODE[x.paymentMode]}</td>
                    <td><button type="button" className={`xp-link-chip ${x.subtract ? 'on' : ''}`} title={x.subtract ? 'Subtracted in analytics. Click to stop.' : 'Not subtracted in analytics. Click to subtract.'} onClick={() => toggleLink(x)}>{x.subtract ? 'Linked' : 'Off'}</button></td>
                    <td className="r xp-amt">− {inr(x.amount)}</td>
                    <td className="r"><span className="dpos-rowact"><button type="button" className="ra edit" aria-label={`Edit ${x.title}`} onClick={() => open(x)}><Icon n="edit" size={16} /></button><button type="button" className="ra del" aria-label={`Delete ${x.title}`} onClick={() => del(x)}><Icon n="trash" size={16} /></button></span></td>
                  </tr>)}</tbody>
                  <tfoot><tr><td colSpan={5} className="r">TOTAL ({perLabel.toUpperCase()})</td><td className="r xp-amt">− {inr(shown.reduce((s, x) => s + x.amount, 0))}</td><td /></tr></tfoot>
                </table></div>)}
            </section>
          </div>
          <aside className="xp-side">
            <section className="xp-card xp-ded">
              <div className="xp-h"><span><Icon n="chart" size={16} />Analytics deduction</span></div>
              <p className="xp-sub">Expenses linked to analytics, by payment mode. Switch a mode off to stop deducting it.</p>
              <ul className="xp-modes">{byMode.map(([k, all, sub]) => <li key={k}><label className="xp-sw"><input type="checkbox" checked={ded?.modes?.[k] !== false} onChange={e => ded && setMode(k, e.target.checked)} /><i aria-hidden="true" /></label><span>{MODE[k]}</span><b>{all ? inr(sub) : '—'}</b></li>)}</ul>
              <div className="xp-subtr"><span>SUBTRACTED IN ANALYTICS</span><b>− {inr(subtracted)}</b></div>
              <p className="xp-tip">Use an expense's <b>Linked / Off</b> chip to include or leave it out.</p>
            </section>
            <section className="xp-card">
              <div className="xp-h"><span><Icon n="tag" size={16} />Spend by category</span></div>
              {!byCat.length ? <p className="xp-empty sm">Nothing in this period.</p> : <ul className="xp-bars">{byCat.map(([c, a]) => <li key={c}><div><span>{c}</span><b>{inr(a)} <small>{Math.round(a / (total || 1) * 100)}%</small></b></div><i><u style={{ width: `${a / byCat[0][1] * 100}%` }} /></i></li>)}</ul>}
            </section>
          </aside>
        </div>
      </> : (
        <div className="xp-report">
          <div className="xp-rh"><h2>Expenses report</h2><p>{perLabel} · generated {new Date().toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })}</p></div>
          <div className="xk-row">
            {kpi('Total expenses', inr(total), `${list.length} entries`, 'red', 'wallet')}
            {kpi('Entries', list.length, 'Expenses recorded', 'ink', 'doc')}
            {kpi('Average per entry', inr(list.length ? Math.round(total / list.length) : 0), 'Spend per expense', 'gold', 'chart')}
            {kpi('Largest expense', list.length ? inr(Math.max(...list.map(x => x.amount))) : '—', list.length ? [...list].sort((a, b) => b.amount - a.amount)[0].title : 'Nothing yet', 'ink', 'trend')}
          </div>
          {sales !== false && <div className="xp-strip"><Icon n="trend" size={18} /><span>Sales <b>{revenue == null ? '…' : inr(revenue)}</b> − Expenses <b>{inr(subtracted)}</b></span><strong>Net profit {net == null ? '…' : inr(net)}</strong></div>}
          <div className="xp-two">
            <section className="xp-card"><div className="xp-h"><span>By category</span></div>{!byCat.length ? <p className="xp-empty sm">Nothing in this period.</p> : <ul className="xp-bars">{byCat.map(([c, a]) => <li key={c}><div><span>{c}</span><b>{inr(a)} <small>{Math.round(a / (total || 1) * 100)}%</small></b></div><i><u style={{ width: `${a / byCat[0][1] * 100}%` }} /></i></li>)}</ul>}</section>
            <section className="xp-card"><div className="xp-h"><span>By payment mode</span></div>{!total ? <p className="xp-empty sm">Nothing in this period.</p> : <ul className="xp-bars">{byMode.filter(([, a]) => a).map(([k, a]) => <li key={k}><div><span>{MODE[k]}</span><b>{inr(a)} <small>{Math.round(a / total * 100)}%</small></b></div><i><u style={{ width: `${a / total * 100}%` }} /></i></li>)}</ul>}</section>
          </div>
          <section className="xp-card xp-log"><div className="xp-h"><span>All entries</span></div>
            {!list.length ? <p className="xp-empty">No expenses in this period.</p> : <div className="dpos-tw"><table><thead><tr><th>Date</th><th>Category</th><th>Title</th><th>Paid via</th><th className="r">Amount</th></tr></thead>
              <tbody>{[...list].sort((a, b) => b.date.localeCompare(a.date)).map(x => <tr key={x.id}><td className="xp-date">{dmy(x.date)}</td><td>{x.category}</td><td><b>{x.title}</b></td><td>{MODE[x.paymentMode]}</td><td className="r xp-amt">{inr(x.amount)}</td></tr>)}</tbody>
              <tfoot><tr><td colSpan={4} className="r">TOTAL</td><td className="r xp-amt">{inr(total)}</td></tr></tfoot></table></div>}
          </section>
        </div>
      )}

      {form && <div className="dpos-modal" role="dialog" aria-modal="true" aria-label={editId ? 'Edit expense' : 'Add expense'} onMouseDown={e => e.target === e.currentTarget && setForm(null)}>
        <form className="dpos-sheet xp-modal" onSubmit={save}>
          <div className="xp-mh"><span className="xp-mi"><Icon n="wallet" size={18} /></span><b>{editId ? 'Edit expense' : 'Add expense'}</b><button type="button" aria-label="Close" onClick={() => setForm(null)}>✕</button></div>
          <div className="xp-mb">
            <label className="xp-f">WHAT FOR?<input required autoFocus maxLength={120} value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="e.g. October shop rent" /></label>
            <div className="xp-g3">
              <label className="xp-f">AMOUNT (₹)<input required inputMode="decimal" value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value.replace(/[^\d.]/g, '') })} placeholder="0.00" /></label>
              <label className="xp-f">DATE<input type="date" max={todayStr()} value={form.date} onChange={e => setForm({ ...form, date: e.target.value || todayStr() })} /></label>
              <label className="xp-f">PAID VIA<select value={form.mode} onChange={e => setForm({ ...form, mode: e.target.value })}>{Object.entries(MODE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            </div>
            <label className="xp-f">CATEGORY<input list="xp-cats" maxLength={60} value={form.category} onChange={e => setForm({ ...form, category: e.target.value })} placeholder="Pick or type one" /></label>
            <datalist id="xp-cats">{cats.map(c => <option key={c} value={c} />)}</datalist>
            <div className="xp-chips">{cats.map(c => <button type="button" key={c} className={form.category === c ? 'on' : ''} onClick={() => setForm({ ...form, category: c })}>{c}</button>)}</div>
            <label className="xp-f">NOTES (OPTIONAL)<input maxLength={300} value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} placeholder="Supplier, bill no…" /></label>
            <label className="xp-check"><input type="checkbox" checked={form.subtract} onChange={e => setForm({ ...form, subtract: e.target.checked })} /><span><b>Subtract in analytics</b><small>Shows on POS Analytics as a deduction from sales (net profit).</small></span></label>
            {err && <p className="dpos-err" role="alert">{err}</p>}
          </div>
          <div className="xp-mf"><button type="button" className="dpos-btn ghost" onClick={() => setForm(null)}>Cancel</button><button className="dpos-btn" disabled={busy}><Icon n="plus" size={15} />{busy ? 'Saving…' : editId ? 'Save expense' : 'Add expense'}</button></div>
        </form>
      </div>}

      {manage && <div className="dpos-modal" role="dialog" aria-modal="true" aria-label="Expense categories" onMouseDown={e => e.target === e.currentTarget && setManage(false)}>
        <div className="dpos-sheet xp-modal">
          <div className="xp-mh"><span className="xp-mi"><Icon n="tag" size={18} /></span><b>Expense categories ({cats.length})</b><button type="button" aria-label="Close" onClick={() => setManage(false)}>✕</button></div>
          <div className="xp-mb">
            <form className="xp-addcat" onSubmit={addCat}><input required maxLength={60} value={newCat} onChange={e => setNewCat(e.target.value)} placeholder="New category, e.g. Packaging" /><button className="dpos-btn"><Icon n="plus" size={14} />Add</button></form>
            <ul className="xp-catlist">{cats.map(c => <li key={c}><span>{c}</span><button type="button" className="ra del" aria-label={`Remove ${c}`} onClick={() => delCat(c)}><Icon n="trash" size={15} /></button></li>)}</ul>
          </div>
        </div>
      </div>}
    </div>
  );
}
