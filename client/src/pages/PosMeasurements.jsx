import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { InvoicePreview, QuickDetails } from './PosOrders';
import { EyeIcon, DocIcon } from '../components/RowActions';
import { api } from '../lib/api';
import { inr } from '../lib/format';
import ExportCsv from '../components/ExportCsv';
import { PeriodFilter, periodRange, usePeriod } from '../components/PeriodFilter';
import { CM_FIELDS, measureSummary } from '../components/MeasureModal';
import { BACK_NECKS, FRONT_NECKS, useDesigns } from './stitching/NeckPicker';

const dmy = d => d ? String(d).slice(0, 10).split('-').reverse().join('-') : '';
const TILES = [['all', 'TOTAL BILLS', 'plum'], ['pending', 'PENDING', 'amber'], ['completed', 'COMPLETED', 'green'], ['cancelled', 'CANCELLED', 'red']];
const drawing = (list, name) => list.find(([n]) => n.toLowerCase() === String(name || '').toLowerCase())?.[1];

// Measurements: one card per bill that has stitching lines, with the neck drawings, sizes and a Pending / Completed status.
export default function PosMeasurements() {
  useDesigns();
  const [per, setPer] = usePeriod('all'); const [f, setF] = useState({ q: '', name: '', phone: '' }); const [status, setStatus] = useState('all');
  const [data, setData] = useState(null); const [err, setErr] = useState(); const [open, setOpen] = useState({}); const [n, setN] = useState(0);
  const [from, to] = periodRange(per);
  useEffect(() => {
    const t = setTimeout(() => api(`/admin/pos/measurements?from=${from}&to=${to}&status=${status}&q=${encodeURIComponent(f.q)}&name=${encodeURIComponent(f.name)}&phone=${encodeURIComponent(f.phone)}`).then(d => { setData(d); setErr() }).catch(e => setErr(e.message)), 200);
    return () => clearTimeout(t);
  }, [from, to, status, f, n]);
  const setTailoring = async (b, s) => { try { await api(`/admin/pos/sales/${encodeURIComponent(b.invoiceNo)}/tailoring`, { method: 'PATCH', body: { status: s } }); setN(x => x + 1) } catch (e) { setErr(e.message) } };
  const [pv, setPv] = useState(null);
  const [det, setDet] = useState(null); // Order Details window (eye)
  const openDetails = no => { setDet({ no, sale: null }); api('/admin/pos/sales/' + encodeURIComponent(no)).then(d => setDet({ no, sale: d.sale || d })).catch(() => setDet(null)) };
  const bills = data?.bills || [];
  const rows = bills.flatMap(b => b.items.map(i => [b.invoiceNo, b.customerName, b.customerPhone, dmy(b.billDate), b.status, i.name, i.measure?.frontNeck ?? '', i.measure?.backNeck ?? '', measureSummary(i.measure)]));
  return (
    <div className="msp">
      <div className="msp-top"><span />
        <div className="msp-tools"><PeriodFilter value={per} onChange={setPer} />
          <ExportCsv name="measurements" header={['Invoice', 'Customer', 'Phone', 'Date', 'Status', 'Item', 'Front neck', 'Back neck', 'Measurements']} rows={rows} /><Link className="dpos-btn outline" to="/admin/stitching/designs">Options</Link></div></div>
      {err && <p className="dpos-err" role="alert">{err}</p>}
      <div className="msp-tiles">{TILES.map(([k, l, c]) => (
        <button key={k} type="button" className={`msp-tile ${c} ${status === k ? 'on' : ''}`} aria-pressed={status === k} onClick={() => setStatus(k)}>
          <div><span>{l}</span><b>{data ? data.counts[k] : '…'}</b><small>{k === 'all' ? 'Bills with measurements' : k === 'pending' ? 'Stitching in progress' : k === 'completed' ? 'Delivered / finished' : 'Cancelled bills'}</small></div>
          <i className={c}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{k === 'completed' ? <path d="m5 12.5 4.5 4.5L19 7.5" /> : k === 'cancelled' ? <path d="M6 6l12 12M18 6 6 18" /> : k === 'pending' ? <><circle cx="12" cy="12" r="8" /><path d="M12 8v4l3 2" /></> : <path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />}</svg></i>
        </button>))}</div>
      <div className="msp-filters">
        <label>Search order ID<input value={f.q} onChange={e => setF({ ...f, q: e.target.value })} placeholder="INV-…" /></label>
        <label>Customer name<input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></label>
        <label>Customer phone<input inputMode="tel" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></label>
        <label>Status<select value={status} onChange={e => setStatus(e.target.value)}><option value="all">All statuses</option><option value="pending">Pending</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select></label>
      </div>
      {!data ? <p className="muted">Loading…</p> : !bills.length ? <p className="dpos-empty">No bills with measurements yet. Add a service line with measurements in Billing.</p> : (
        <div className="msp-list">{bills.map(b => (
          <article key={b.invoiceNo} className={`msp-card ${b.status}`}>
            <header className="msp-row">
              <div className="msp-c id"><b className="oid">{b.invoiceNo}</b><small>{dmy(b.billDate)}</small></div>
              <div className="msp-c who"><b>{b.customerName || 'Walk-in customer'}</b><small>{b.customerPhone || '—'}</small></div>
              <div className="msp-c items">{b.items.map(i => i.name).slice(0, 2).join(', ')}{b.items.length > 2 ? ` +${b.items.length - 2}` : ''}<small>{b.items.length} {b.items.length === 1 ? 'item' : 'items'}</small></div>
              <div className="msp-c st">{b.status === 'cancelled' ? <span className="msp-pill red">Cancelled</span>
                : <select className={`msp-sel ${b.status}`} value={b.status} aria-label={`Status of ${b.invoiceNo}`} onChange={e => setTailoring(b, e.target.value)}><option value="pending">Pending</option><option value="completed">Completed</option></select>}</div>
              <div className="msp-c act"><span className="dpos-rowact">
                <button type="button" className="ra eye" title="Order details" aria-label="Order details" onClick={() => openDetails(b.invoiceNo)}><EyeIcon /></button>
                {b.shareToken && <button type="button" className="ra doc" title="Invoice preview" aria-label="Invoice preview" onClick={() => setPv({ invoiceNo: b.invoiceNo, shareToken: b.shareToken })}><DocIcon /></button>}
                <button type="button" className={`msp-tog ${open[b.invoiceNo] ? 'on' : ''}`} aria-expanded={!!open[b.invoiceNo]} aria-label={open[b.invoiceNo] ? 'Hide measurements' : 'Show measurements'} title="Measurements" onClick={() => setOpen(o => ({ ...o, [b.invoiceNo]: !o[b.invoiceNo] }))}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg></button>
              </span></div>
            </header>
            {open[b.invoiceNo] && (
              <div className="msp-body">
                {b.customerAddress && <p className="muted small">{b.customerAddress}</p>}
                {b.items.map((i, k) => (
                  <section key={k} className="msp-item">
                    <div className="msp-ih"><b>{i.name}</b><span>{inr(i.lineTotal)}</span></div>
                    <div className="msp-necks">
                      {[['FRONT NECK', i.measure?.frontNeck, FRONT_NECKS], ['BACK NECK', i.measure?.backNeck, BACK_NECKS]].map(([l, v, list]) => v && <div key={l}><em>{l}</em><span className="msp-draw">{drawing(list, v)}</span><b>{v}</b></div>)}
                      {(i.measure?.sleeveType || i.measure?.sleeveLength) && <div><em>SLEEVE</em><b>{[i.measure.sleeveType, i.measure.sleeveLength].filter(Boolean).join(', ')}</b></div>}
                      {i.measure?.dueDate && <div><em>DUE DATE</em><b>{dmy(i.measure.dueDate)}</b></div>}
                    </div>
                    <div className="msp-cm">{CM_FIELDS.filter(([key]) => i.measure?.cm?.[key]).map(([key, label]) => <div key={key}><em>{label.toUpperCase()}</em><b>{i.measure.cm[key]} cm</b></div>)}</div>
                    {i.measure?.remarks?.length > 0 && <div className="msp-rem"><em>REMARKS</em><ul>{i.measure.remarks.map((r, x) => <li key={x}>{r}</li>)}</ul></div>}
                  </section>))}
              </div>)}
          </article>))}</div>)}
      {pv && <InvoicePreview row={pv} onClose={() => setPv(null)} />}
      {det && <QuickDetails row={{ invoiceNo: det.no }} sale={det.sale} onClose={() => setDet(null)} />}
    </div>
  );
}
