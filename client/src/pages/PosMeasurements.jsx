import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api';
import { inr } from '../lib/format';
import { useApp } from '../context/App';
import ExportCsv from '../components/ExportCsv';
import { PeriodFilter, periodRange, usePeriod } from '../components/PeriodFilter';
import { CM_FIELDS } from '../components/MeasureModal';
import { NECKS, OPTIONS, SLEEVE_L, SLEEVE_T, applyOptions, loadDesigns, neckDrawing, useDesigns } from './stitching/NeckPicker';
import { loadShop } from '../lib/waMessage';

// Measurements, in the HM Boutique layout: period + Export Excel + Preview, four status cards, a search card,
// then one row per bill (or open advance order) with a status menu, preview, print and delete; the row opens to the
// measurements of each item. Preview / Print make a measurement sheet: one A4 / A5 page or thermal slip per item.
const STATUS = { pending: ['Pending', 'amber'], completed: ['Completed', 'green'], cancelled: ['Cancelled', 'red'] };
const fmtDate = d => d ? new Date(String(d).length === 10 ? d + 'T00:00:00' : d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '-';
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const rupee = p => '₹' + (Number(p || 0) / 100).toLocaleString('en-IN');
const PAPERS = [['a4', 'A4'], ['a5', 'A5'], ['80', '80 mm'], ['58', '58 mm']];
const readPaper = () => { try { return localStorage.getItem('dhanya.measurePaper') || 'a4' } catch { return 'a4' } };

const I = ({ d, s = 16 }) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const EyeI = () => <I d={<><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>} />;
const PrintI = () => <I d={<><path d="M7 9V3h10v6M7 18H4v-7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v7h-3" /><path d="M7 14h10v7H7z" /></>} />;
const TrashI = () => <I d={<><path d="M4 7h16M10 3h4M6 7l1 13h10l1-13M10 11v6M14 11v6" /></>} />;
const ChevI = () => <I d={<path d="m6 9 6 6 6-6" />} />;
const RulerI = () => <I s={22} d={<><path d="m3 17 14-14 4 4L7 21z" /><path d="M7 13l2 2M10 10l2 2M13 7l2 2" /></>} />;

// The printable measurement sheet: one page (A4 / A5) or slip (thermal) per measured item.
function sheetHtml(list, paper, shop) {
  const shopName = shop?.name || 'DHANYA BOUTIQUE';
  const addr = Array.isArray(shop?.address) ? shop.address.join(', ') : shop?.address || '';
  const kv = (l, v) => `<div class="kv"><span>${esc(l)}</span><b>${esc(v)}</b></div>`;
  const out = [];
  if (paper === '80' || paper === '58') {
    const mm = +paper, fs = mm === 58 ? 10 : 11.5;
    list.forEach(r => r.items.forEach((it, idx) => {
      const m = it.measure || {}, filled = CM_FIELDS.filter(([k]) => m.cm?.[k]);
      out.push(`<section class="t">
        <div class="c shop">${esc(shopName)}</div>${addr ? `<div class="c sm">${esc(addr)}</div>` : ''}${shop?.phone ? `<div class="c sm">Ph: ${esc(shop.phone)}</div>` : ''}
        <div class="dash"></div><div class="c title">MEASUREMENT SHEET</div>
        ${kv(r.kind === 'advance' ? 'Advance' : 'Bill', '#' + r.invoiceNo)}${kv('Date', fmtDate(r.billDate))}${kv('Customer', r.customerName || 'Guest')}${r.customerPhone ? kv('Phone', r.customerPhone) : ''}
        <div class="dash"></div><div class="item">${esc(it.name || `Item ${idx + 1}`)}${r.items.length > 1 ? ` (${idx + 1}/${r.items.length})` : ''}</div>
        ${kv('Qty x Price', `${it.quantity || 1} x ${rupee(it.unitPrice)}`)}${m.dueDate ? kv('Due', fmtDate(m.dueDate)) : ''}
        ${[['Front Neck', m.frontNeck], ['Back Neck', m.backNeck], ['Sleeve', m.sleeveType], ['Sleeve Len', m.sleeveLength]].map(([l, v]) => v ? kv(l, v) : '').join('')}
        <div class="dash"></div><div class="c title">MEASUREMENTS (cm)</div>
        ${filled.length ? filled.map(([k, l]) => kv(l, m.cm[k])).join('') : '<div class="c sm">None recorded</div>'}
        ${m.remarks?.length ? `<div class="dash"></div><div class="title">REMARKS</div><ol class="rem">${m.remarks.map(x => `<li>${esc(x)}</li>`).join('')}</ol>` : ''}
        <div class="sig"><div class="line"></div><div class="sl">Authorized Signature</div></div>
        <div class="c sm foot">Powered by Cenexa Systems © ${new Date().getFullYear()}</div></section>`);
    }));
    return `<!doctype html><html><head><meta charset="utf-8"><title>Measurements</title><style>
      @page { size: ${mm}mm auto; margin: 0 } *{box-sizing:border-box}
      html,body{margin:0;padding:0;font-family:"Courier New",monospace;color:#000;-webkit-print-color-adjust:exact;print-color-adjust:exact}
      .t{width:${mm}mm;padding:3mm 3mm 7mm;font-size:${fs}px;line-height:1.35;page-break-after:always}.t:last-child{page-break-after:auto}
      .c{text-align:center}.shop{font-weight:900;font-size:${fs + 2}px;text-transform:uppercase;line-height:1.2}.sm{font-size:${fs - 1.5}px}
      .title{font-weight:800;letter-spacing:.06em;margin:1.5mm 0}.dash{border-top:1px dashed #000;margin:2mm 0}
      .kv{display:flex;justify-content:space-between;gap:2mm}.kv span{flex-shrink:0}.kv b{text-align:right;word-break:break-word}
      .item{font-weight:900;font-size:${fs + 1}px;margin-bottom:1mm;word-break:break-word}.rem{margin:1mm 0 0;padding-left:4mm}
      .sig{margin-top:10mm;text-align:center}.sig .line{border-top:1px solid #000;margin:0 4mm 1mm}.sl{font-weight:800}.foot{margin-top:3mm}
      @media screen{html,body{background:#d9dce1}body{padding:10px 0}.t{margin:0 auto 14px;background:#fff;box-shadow:0 6px 24px rgba(0,0,0,.22)}}
    </style></head><body>${out.join('')}</body></html>`;
  }
  list.forEach(r => r.items.forEach((it, idx) => {
    const m = it.measure || {}, filled = CM_FIELDS.filter(([k]) => m.cm?.[k]);
    out.push(`<section class="page">
      <header><div class="brand"><div><div class="shop">${esc(shopName)}</div>${addr ? `<div class="addr">${esc(addr)}</div>` : ''}
        ${shop?.phone ? `<div class="addr strong">Phone: ${esc(shop.phone)}</div>` : ''}${shop?.email ? `<div class="addr strong">Email: ${esc(shop.email)}</div>` : ''}</div>
        <div class="tagwrap"><span class="tag">MEASUREMENT SHEET</span><div class="no">#${esc(r.invoiceNo)}</div><div class="sub">${esc(fmtDate(r.billDate))}</div><div class="sub">Status: ${esc(STATUS[r.status]?.[0] || r.status)}</div></div></div>
        <div class="billed"><div><div class="lbl">${r.kind === 'advance' ? 'Advance order for' : 'Billed To'}</div><div class="cust">${esc(r.customerName || 'Guest')}</div>
          <div class="sub">${r.customerPhone ? esc(r.customerPhone) : ''}${r.customerAddress ? ` &nbsp;·&nbsp; ${esc(r.customerAddress)}` : ''}</div></div></div></header>
      <div class="item"><div class="row"><div class="name">${esc(it.name || `Item ${idx + 1}`)}<span class="cnt">${r.items.length > 1 ? ` (item ${idx + 1} of ${r.items.length})` : ''}</span></div>
        <div class="price">${it.quantity > 1 ? `${esc(it.quantity)} × ` : ''}${rupee(it.unitPrice)}${m.dueDate ? `<br><span class="due">Due: ${esc(fmtDate(m.dueDate))}</span>` : ''}</div></div>
        <div class="info">${[['Front Neck', m.frontNeck], ['Back Neck', m.backNeck], ['Sleeve Type', m.sleeveType], ['Sleeve Length', m.sleeveLength]].map(([l, v]) => `<div class="cell"><span>${l}</span><b>${esc(v || '-')}</b></div>`).join('')}</div></div>
      <div class="h">Measurements</div>
      ${filled.length ? `<div class="grid" style="grid-template-columns:repeat(${filled.length > 9 ? 4 : 3},1fr)">${filled.map(([k, l]) => `<div class="m"><span>${esc(l)}</span><b>${esc(m.cm[k])}<i> cm</i></b></div>`).join('')}</div>` : '<div class="none">No measurements recorded</div>'}
      <div class="h">Remarks</div><div class="remarks">${m.remarks?.length ? `<ol>${m.remarks.map(x => `<li>${esc(x)}</li>`).join('')}</ol>` : ''}</div>
      <div class="signrow"><div class="sign"><div class="sigline"></div><div class="siglabel">Authorized Signature</div><div class="sigshop">For ${esc(shopName)}</div></div></div>
      <div class="foot">Powered by Cenexa Systems © ${new Date().getFullYear()}</div></section>`);
  }));
  let html = `<!doctype html><html><head><meta charset="utf-8"><title>Measurements</title><style>
    @page { size: A4 portrait; margin: 6mm; } *{box-sizing:border-box}
    html,body{margin:0;padding:0;font-family:Arial,Helvetica,sans-serif;color:#000;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    .page{display:flex;flex-direction:column;height:285mm;overflow:hidden;page-break-after:always;padding:5mm 9mm}.page:last-child{page-break-after:auto}
    @media screen{html,body{background:#d9dce1}body{padding:10px 0}.page{width:210mm;height:297mm;margin:0 auto 14px;background:#fff;box-shadow:0 6px 28px rgba(0,0,0,.22);padding:10mm 12mm;page-break-after:auto}}
    header{border-bottom:3px solid #5a1560;padding-bottom:3mm;margin-bottom:4mm}
    .brand{display:flex;justify-content:space-between;align-items:flex-start;gap:8mm;padding-bottom:3mm;border-bottom:1px solid #ddd}
    .shop{font-size:20px;font-weight:900;text-transform:uppercase;line-height:1.15}
    .addr{font-size:11.5px;color:#444;margin-top:1mm;max-width:118mm;line-height:1.35}.addr.strong{color:#111;font-weight:700}
    .tagwrap{text-align:right;flex-shrink:0}.tag{display:inline-block;background:#f3e8f4;border:1px solid #d9b3dc;color:#5a1560;font-weight:900;font-size:11px;letter-spacing:.08em;padding:1.2mm 3mm;border-radius:2mm}
    .no{font-size:15px;font-weight:800;font-family:"Courier New",monospace;margin-top:2mm}.sub{font-size:12px;color:#444;margin-top:1mm}
    .billed{padding-top:3mm}.lbl{font-size:10px;font-weight:800;color:#64748b;letter-spacing:.1em;text-transform:uppercase}.cust{font-size:22px;font-weight:800;line-height:1.15;margin-top:1mm}
    .item{border-bottom:1px solid #ddd;padding-bottom:3mm;margin-bottom:5mm}.row{display:flex;justify-content:space-between;align-items:baseline;gap:6mm}
    .name{font-size:20px;font-weight:800}.cnt{font-size:13px;font-weight:600;color:#555}.price{text-align:right;font-size:16px;font-weight:700}.due{font-size:13px;font-weight:600;color:#B45309}
    .info{display:grid;grid-template-columns:repeat(4,1fr);gap:6mm;margin-top:3mm}
    .cell span{display:block;font-size:10px;font-weight:700;color:#555;text-transform:uppercase;letter-spacing:.05em}.cell b{display:block;font-size:15px;margin-top:1mm}
    .h{font-size:12px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:#5a1560;margin:1mm 0 2mm}
    .grid{display:grid;grid-template-columns:1fr 1fr!important;column-gap:12mm;margin-bottom:6mm}.m{display:flex;justify-content:space-between;align-items:baseline;gap:4mm;padding:2.2mm 0;border-bottom:1px solid #e4e4e4}
    .m span{font-size:12px;font-weight:700;color:#444;text-transform:uppercase;letter-spacing:.04em}.m b{font-size:18px;font-weight:800;white-space:nowrap}.m i{font-size:12px;font-style:normal;font-weight:600;color:#444}
    .none{font-size:14px;color:#777;margin-bottom:4mm}.remarks{padding:0 0 0 1mm;min-height:14mm;font-size:15px;margin-bottom:3mm}.remarks ol{margin:0;padding-left:6mm}.remarks li{margin-bottom:1mm}
    .notes{flex:1;min-height:6mm}.signrow{display:flex;justify-content:flex-end;margin-top:3mm}.sign{width:62mm;text-align:center}
    .sigline{border-top:1.5px solid #111;margin-top:11mm}.siglabel{font-size:12.5px;font-weight:800;margin-top:1.5mm}.sigshop{font-size:10.5px;color:#555;margin-top:.5mm}
    .foot{text-align:center;font-size:9.5px;color:#888;border-top:1px solid #e5e5e5;margin-top:4mm;padding-top:2mm}
  </style></head><body>${out.join('')}</body></html>`;
  if (paper === 'a5') html = html.replace('@page { size: A4 portrait; margin: 6mm; }', '@page { size: A5 portrait; margin: 4mm; } @media print{html{zoom:.69}}');
  return html;
}

function SheetPreview({ list, onClose }) {
  const [paper, setPaper] = useState(readPaper); const [shop, setShop] = useState(null); const frame = useRef();
  useEffect(() => { loadShop().then(setShop).catch(() => setShop({})) }, []);
  const html = useMemo(() => shop ? sheetHtml(list, paper, shop) : '', [list, paper, shop]);
  const pick = p => { setPaper(p); try { localStorage.setItem('dhanya.measurePaper', p) } catch { /* storage unavailable */ } };
  const full = () => { const u = URL.createObjectURL(new Blob([html], { type: 'text/html' })); window.open(u, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(u), 60000) };
  return (
    <div className="mss-ov" role="dialog" aria-modal="true" aria-label="Measurement preview" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className="mss">
        <div className="mss-bar">
          <b><i aria-hidden="true" />MEASUREMENT PREVIEW <span>{list.length === 1 ? `#${list[0].invoiceNo}` : `${list.length} bills`}</span></b>
          <div className="mss-papers" role="radiogroup" aria-label="Paper">{PAPERS.map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={paper === v} className={paper === v ? 'on' : ''} onClick={() => pick(v)}>{l}</button>)}</div>
          <button type="button" className="mss-print" disabled={!html} onClick={() => { const w = frame.current?.contentWindow; w?.focus(); w?.print() }}><PrintI /> Print</button>
          <button type="button" className="mss-full" disabled={!html} onClick={full}>Full Page ↗</button>
          <button type="button" className="mss-x" aria-label="Close preview" onClick={onClose}>✕</button>
        </div>
        {html ? <iframe ref={frame} title="Measurement preview" srcDoc={html} /> : <p className="muted" style={{ padding: 20 }}>Loading…</p>}
      </div>
    </div>
  );
}

function Info({ label, value, neck }) {
  return <div className="mse-info"><span>{label}</span><b>{neck && value && <i className="mse-draw">{neckDrawing(value)}</i>}{value || '-'}</b></div>;
}

// Options (HM Boutique): add, rename and remove every neck type, sleeve type and sleeve length offered in the measurement window.
const KINDS = [['neck', 'Neck Types'], ['sleeve_type', 'Sleeve Types'], ['sleeve_length', 'Sleeve Lengths']];
function OptionsManager({ onClose }) {
  const [lists, setLists] = useState(null); const [err, setErr] = useState(); const [kind, setKind] = useState('neck'); const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false); const [draft, setDraft] = useState(''); const [edit, setEdit] = useState(null); const [busy, setBusy] = useState(false);
  const [undo, setUndo] = useState(null); const undoT = useRef();
  useEffect(() => { loadDesigns(true).then(() => setLists({ neck: NECKS.map(([n]) => n), sleeve_type: [...SLEEVE_T], sleeve_length: [...SLEEVE_L] })) }, []);
  useEffect(() => () => clearTimeout(undoT.current), []);
  const save = async next => {
    setBusy(true); setErr();
    try { const out = await api('/admin/pos/measure-options', { method: 'PUT', body: next }); applyOptions(out); setLists(out); return true }
    catch (e) { setErr(e.issues?.[0]?.message || e.message); return false } finally { setBusy(false) }
  };
  if (!lists) return <section className="mso"><p className="muted">Loading…</p></section>;
  const title = KINDS.find(([k]) => k === kind)[1], one = title.toLowerCase().replace(/s$/, '');
  const list = lists[kind], shown = list.filter(n => n.toLowerCase().includes(q.trim().toLowerCase()));
  const exists = (name, except) => list.some(n => n !== except && n.toLowerCase() === name.trim().toLowerCase());
  const add = async e => { e.preventDefault(); const t = draft.trim(); if (!t) return; if (exists(t)) return setErr(`"${t}" already exists`); if (await save({ ...lists, [kind]: [...list, t] })) { setDraft(''); setAdding(false) } };
  const rename = async (old, e) => { e.preventDefault(); const t = edit.value.trim(); if (!t || t === old) return setEdit(null); if (exists(t, old)) return setErr(`"${t}" already exists`); if (await save({ ...lists, [kind]: list.map(n => n === old ? t : n) })) setEdit(null) };
  const remove = async name => {
    const before = lists;
    if (await save({ ...lists, [kind]: list.filter(n => n !== name) })) { clearTimeout(undoT.current); setUndo({ name, before }); undoT.current = setTimeout(() => setUndo(null), 5000) }
  };
  return (
    <section className="mso" aria-label="Manage options">
      <div className="mso-head"><div><h3>Manage Options</h3><p>Add, rename or remove any option. Changes appear in the measurement form in the Billing Panel.</p></div><button type="button" className="mso-x" aria-label="Close" onClick={onClose}>✕</button></div>
      {err && <p className="dpos-err" role="alert">{err}</p>}
      <div className="mso-tabs" role="tablist">{KINDS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={kind === k} className={kind === k ? 'on' : ''} onClick={() => { setKind(k); setQ(''); setAdding(false); setEdit(null) }}>{l}<i>{lists[k].length}</i></button>)}</div>
      <div className="mso-bar"><span className="mse-in"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg><input value={q} onChange={e => setQ(e.target.value)} placeholder={`Search ${title.toLowerCase()}...`} /></span>
        <button type="button" className="mso-add" onClick={() => setAdding(true)}>+ Add {one}</button></div>
      <ul className="mso-list">
        {adding && <li className="adding"><form onSubmit={add}><input autoFocus value={draft} maxLength={60} onChange={e => setDraft(e.target.value)} onKeyDown={e => e.key === 'Escape' && (setAdding(false), setDraft(''))} placeholder={`New ${one} name`} /><button className="ok" disabled={busy || !draft.trim()} aria-label="Save">✓</button><button type="button" aria-label="Cancel" onClick={() => { setAdding(false); setDraft('') }}>✕</button></form></li>}
        {!shown.length && !adding && <li className="none">{list.length ? 'No matches.' : `No ${title.toLowerCase()} yet. Use "Add ${one}".`}</li>}
        {shown.map(n => (
          <li key={n}>
            {kind === 'neck' && <span className="mso-ic">{neckDrawing(n)}</span>}
            {edit?.name === n ? <form className="mso-edit" onSubmit={e => rename(n, e)}><input autoFocus value={edit.value} maxLength={60} onChange={e => setEdit({ name: n, value: e.target.value })} onKeyDown={e => e.key === 'Escape' && setEdit(null)} /><button className="ok" disabled={busy} aria-label="Save">✓</button><button type="button" aria-label="Cancel" onClick={() => setEdit(null)}>✕</button></form>
              : <><button type="button" className="mso-name" onClick={() => setEdit({ name: n, value: n })}>{n}</button>
                <button type="button" className="mso-ib" aria-label={`Rename ${n}`} onClick={() => setEdit({ name: n, value: n })}><I s={15} d={<path d="M4 20h4L19 9l-4-4L4 16z" />} /></button>
                <button type="button" className="mso-ib del" aria-label={`Remove ${n}`} disabled={busy} onClick={() => remove(n)}><TrashI /></button></>}
          </li>))}
      </ul>
      {undo && <div className="mso-undo"><span>Removed “{undo.name}”</span><button type="button" onClick={async () => { clearTimeout(undoT.current); const u = undo; setUndo(null); await save(u.before) }}>↶ Undo</button></div>}
      <p className="mso-note">Saved measurements that already use a removed option keep their value.{OPTIONS.saved ? '' : ' These are the built-in lists until you change one.'}</p>
    </section>
  );
}

export default function PosMeasurements() {
  useDesigns();
  const { user } = useApp();
  const canDelete = !!user && ['owner', 'admin'].includes(user.role);
  const [per, setPer] = usePeriod('all'); const [f, setF] = useState({ q: '', name: '', phone: '' }); const [status, setStatus] = useState('all');
  const [data, setData] = useState(null); const [err, setErr] = useState(); const [open, setOpen] = useState(null); const [n, setN] = useState(0); const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(null); const [showOpts, setShowOpts] = useState(false);
  const [from, to] = periodRange(per);
  useEffect(() => {
    setBusy(true);
    const t = setTimeout(() => api(`/admin/pos/measurements?from=${from}&to=${to}&q=${encodeURIComponent(f.q)}&name=${encodeURIComponent(f.name)}&phone=${encodeURIComponent(f.phone)}`)
      .then(d => { setData(d); setErr() }).catch(e => setErr(e.message)).finally(() => setBusy(false)), 200);
    return () => clearTimeout(t);
  }, [from, to, f, n]);
  const all = data?.bills || [];
  const visible = status === 'all' ? all : all.filter(b => b.status === status);
  const counts = data?.counts || { all: 0, pending: 0, completed: 0, cancelled: 0 };

  const changeStatus = async (b, s) => {
    setData(d => ({ ...d, bills: d.bills.map(x => x.invoiceNo === b.invoiceNo ? { ...x, status: s } : x) }));
    try { await api(`/admin/pos/sales/${encodeURIComponent(b.invoiceNo)}/tailoring`, { method: 'PATCH', body: { status: s, kind: b.kind } }); setN(x => x + 1) }
    catch (e) { setErr(e.message); setN(x => x + 1) }
  };
  const remove = async b => {
    if (!window.confirm(`Delete the measurements for ${b.invoiceNo}? The bill itself is kept.`)) return;
    try { await api(`/admin/pos/measurements/${encodeURIComponent(b.invoiceNo)}?kind=${b.kind}`, { method: 'DELETE' }); setN(x => x + 1) } catch (e) { setErr(e.message) }
  };
  const rows = visible.flatMap(b => b.items.map(i => {
    const m = i.measure || {};
    return [b.invoiceNo, b.kind === 'advance' ? 'Advance' : 'Invoice', fmtDate(b.billDate), b.customerName, b.customerPhone, STATUS[b.status]?.[0] || b.status, i.name, i.quantity, (i.unitPrice || 0) / 100,
      m.dueDate ? fmtDate(m.dueDate) : '', m.frontNeck || '', m.backNeck || '', m.sleeveType || '', m.sleeveLength || '', ...CM_FIELDS.map(([k]) => m.cm?.[k] ?? ''), (m.remarks || []).map((r, x) => `${x + 1}. ${r}`).join(' | ')];
  }));
  const header = ['Order ID', 'Bill Type', 'Date', 'Customer', 'Phone', 'Status', 'Item', 'Qty', 'Price (₹)', 'Due Date', 'Front Neck', 'Back Neck', 'Sleeve Type', 'Sleeve Length', ...CM_FIELDS.map(([, l]) => `${l} (cm)`), 'Remarks'];

  return (
    <div className="mse">
      <div className="mse-top">
        <PeriodFilter value={per} onChange={setPer} />
        <div className="mse-acts">
          <ExportCsv name="measurements" header={header} rows={rows} />
        </div>
      </div>

      <div className="mse-cards">
        {[['all', 'Total Bills', ''], ['pending', 'Pending', 'amber'], ['completed', 'Completed', 'green'], ['cancelled', 'Cancelled', 'red']].map(([k, l, c]) => (
          <button key={k} type="button" className={`mse-card ${status === k ? 'on' : ''}`} aria-pressed={status === k} onClick={() => setStatus(k)}>
            <span>{l}</span><b className={c}>{data ? counts[k] : '…'}</b>
          </button>))}
      </div>

      <div className="mse-search">
        <label>Search Order ID<span className="mse-in"><I d={<><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>} /><input value={f.q} onChange={e => setF({ ...f, q: e.target.value })} placeholder="e.g. INV-..." /></span></label>
        <label>Customer Name<input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder="Search name..." /></label>
        <label>Customer Phone<input inputMode="tel" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} placeholder="Search phone..." /></label>
        <label>Status<select value={status} onChange={e => setStatus(e.target.value)}><option value="all">All Statuses</option><option value="pending">Pending</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select></label>
        <div className="mse-sbtns">
<button type="button" className={`mse-opt ${showOpts ? 'on' : ''}`} aria-pressed={showOpts} onClick={() => setShowOpts(v => !v)}><I s={14} d={<><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></>} />OPTIONS</button>
          <button type="button" className="mse-ref" aria-label="Refresh" onClick={() => setN(x => x + 1)}><span className={busy ? 'spin' : ''}><I s={14} d={<path d="M20 11a8 8 0 0 0-14-4M4 5v3h3M4 13a8 8 0 0 0 14 4M20 19v-3h-3" />} /></span></button>
        </div>
      </div>

      {showOpts && <OptionsManager onClose={() => setShowOpts(false)} />}

      {err && <p className="dpos-err" role="alert">{err}</p>}

      {!data ? <p className="muted">Loading…</p> : !visible.length ? (
        <div className="mse-empty"><RulerI /><b>No measurements found</b><p>Add measurements with the ruler icon on a billing item. They appear here once the bill is completed or saved as an advance order.</p></div>
      ) : (
        <div className="mse-list"><div className="mse-head" aria-hidden="true"><span>Customer</span><span>Order ID</span><span>Phone</span><span>Date</span><span>Items</span><span>Status</span><span>Actions</span></div>{visible.map(b => {
          const isOpen = open === b.invoiceNo; const [sl, sc] = STATUS[b.status] || [b.status, ''];
          return (
            <article key={b.kind + b.invoiceNo} className="mse-row">
              <div className="mse-rh">
                <button type="button" className="mse-who" onClick={() => setOpen(isOpen ? null : b.invoiceNo)}>
                  <span className="mse-l1"><b>{b.customerName || 'Guest'}</b><span className="mse-no"><em className="mse-chip">{b.invoiceNo}</em>{b.kind === 'advance' && <em className="mse-adv">ADVANCE</em>}</span></span>
                  <span className="mse-l2">{b.customerPhone && <span className="mse-ph">☏ {b.customerPhone}</span>}<span className="mse-dt">▦ {fmtDate(b.billDate)}</span><span className="mse-ct">{b.items.length} item{b.items.length === 1 ? '' : 's'}</span></span>
                </button>
                {b.status === 'cancelled' && !b.manualCancel ? <span className={`mse-st ${sc}`} title={b.kind === 'advance' ? 'The advance order was cancelled' : 'The bill was voided'}>{sl}</span>
                  : <select className={`mse-st ${sc}`} value={b.status} aria-label={`Status of ${b.invoiceNo}`} onChange={e => changeStatus(b, e.target.value)}><option value="pending">Pending</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select>}
                <button type="button" className="mse-ib eye" title="Preview" aria-label="Preview" onClick={() => setPreview([b])}><EyeI /></button>
                <button type="button" className="mse-ib print" title="Print" aria-label="Print" onClick={() => setPreview([b])}><PrintI /></button>
                {canDelete && <button type="button" className="mse-ib del" title="Delete measurements" aria-label="Delete measurements" onClick={() => remove(b)}><TrashI /></button>}
                <button type="button" className={`mse-ib chev ${isOpen ? 'on' : ''}`} aria-expanded={isOpen} aria-label="Toggle details" onClick={() => setOpen(isOpen ? null : b.invoiceNo)}><ChevI /></button>
              </div>
              {isOpen && (
                <div className="mse-body">
                  {b.customerAddress && <p className="mse-addr">Address: {b.customerAddress}</p>}
                  {b.items.map((it, k) => {
                    const m = it.measure || {}; const filled = CM_FIELDS.filter(([key]) => m.cm?.[key]);
                    return (
                      <section key={k} className="mse-item">
                        <div className="mse-ih"><b>{it.name || `Item ${k + 1}`}</b><span>{it.quantity > 1 ? `${it.quantity} × ` : ''}{inr(it.unitPrice)}{m.dueDate && <em>Due {fmtDate(m.dueDate)}</em>}</span></div>
                        <div className="mse-infos"><Info label="Front Neck" value={m.frontNeck} neck /><Info label="Back Neck" value={m.backNeck} neck /><Info label="Sleeve Type" value={m.sleeveType} /><Info label="Sleeve Length" value={m.sleeveLength} /></div>
                        {filled.length > 0 && <div className="mse-cm">{filled.map(([key, l]) => <div key={key}><span>{l}</span><b>{m.cm[key]} cm</b></div>)}</div>}
                        {m.remarks?.length > 0 && <div className="mse-rem"><span>Remarks</span><ul>{m.remarks.map((r, x) => <li key={x}>{r}</li>)}</ul></div>}
                      </section>);
                  })}
                </div>)}
            </article>);
        })}</div>)}
      {preview && <SheetPreview list={preview} onClose={() => setPreview(null)} />}
    </div>
  );
}
