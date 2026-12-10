import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ExportCsv from '../components/ExportCsv';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { inr } from '../lib/format';
import Modal from '../components/Modal';
import { Icon, TitleActions } from '../components/AdminShell';
import PrintSettings from '../components/PrintSettings';
import { Chips, PeriodFilter, chipValue, inPeriod, periodRange, todayStr, usePeriod } from '../components/PeriodFilter';
import { MODE, clock, longDate, money } from '../lib/invoiceFormat';
import PayPicker, { blankPay, payParts } from '../components/PayPicker';
import BillSummary from '../components/BillSummary';
import DoneSheet, { DoneCard, statsFor } from '../components/DoneSheet';
import { billMessage, billMessageFor, advanceMessageFor, openWhatsApp, shortMessage, useShop } from '../lib/waMessage';
import ReturnWindow from '../components/ReturnWindow';
import RowActions from '../components/RowActions';
import AdvanceInvoice from '../components/AdvanceInvoice';
import OrderDetailsModal from '../components/OrderDetailsModal';

// "Cash ₹500 · QR / GPay ₹500" for a {cash, upi, card} split.
const SPLIT_L = [['cash', 'Cash'], ['upi', 'QR / GPay'], ['card', 'Card']];
export const splitText = s => SPLIT_L.filter(([k]) => s?.[k] > 0).map(([k, l]) => `${l} ${money(s[k])}`).join(' · ');
const depSplit = a => a.depositSplit || { [a.depositMode]: a.deposit };

const toPaise = s => { const n = Math.round(parseFloat(String(s || '').replace(/,/g, '')) * 100); return Number.isFinite(n) && n > 0 ? n : 0 };
const Err = ({ children }) => children ? <p className="dpos-err" role="alert">{children}</p> : null;
const Empty = ({ children }) => <p className="dpos-empty">{children}</p>;
const waLink = (phone, text) => { const d = String(phone || '').replace(/\D/g, '').slice(-10); return `https://api.whatsapp.com/send?phone=${d.length === 10 ? '91' + d : ''}&text=${encodeURIComponent(text)}` };
const invoiceUrl = token => `${location.origin}/invoice/${token}`;
const dtShort = iso => ({ d: longDate(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(iso))), t: clock(iso) });
const Ico = ({ children, size = 17 }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;
const WaIcon = () => <Ico><path d="M20 12a8 8 0 0 1-11.9 7L4 20l1.1-4A8 8 0 1 1 20 12Z" /><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.2-1.7-1-.8.6a3.5 3.5 0 0 1-1.6-1.6l.6-.8-1-1.7Z" /></Ico>;
const DocIcon = () => <Ico><path d="M6 3h9l4 4v14H6z" /><path d="M9 13h7M9 17h7" /></Ico>;
const EyeIcon = () => <Ico><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></Ico>;
const RetIcon = () => <Ico><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></Ico>;
const EditIcon = () => <Ico><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /></Ico>;
const TrashIcon = () => <Ico><path d="M4 7h16M10 3h4M6 7l1 13h10l1-13M10 11v6M14 11v6" /></Ico>;

// ============================ order history ============================
export function OrderHistory({ tick, manager, openInvoice, onChanged }) {
  const [tab, setTab] = useState('all'); const [f, setF] = useState({ q: '', name: '', phone: '', gst: 'all', payment: 'all', status: 'all' }); const [per, setPer] = usePeriod('all'); const [preview, setPreview] = useState(null);
  const [rows, setRows] = useState(null); const [err, setErr] = useState(); const [n, setN] = useState(0);
  const [openNo, setOpenNo] = useState(null); const [detail, setDetail] = useState(null); const [editing, setEditing] = useState(null); const [returning, setReturning] = useState(null);
  const openEdit = r => api('/admin/pos/sales/' + encodeURIComponent(r.invoiceNo)).then(d => setEditing(d.sale || d)).catch(e => setErr(e.message));
  const toggle = no => { if (openNo === no) { setOpenNo(null); return } setOpenNo(no); setDetail(null); api('/admin/pos/sales/' + encodeURIComponent(no)).then(d => setDetail(d.sale || d)).catch(e => setErr(e.message)) };
  const [from, to] = periodRange(per);
  useEffect(() => {
    const t = setTimeout(() => {
      const p = new URLSearchParams({ q: f.q, name: f.name, phone: f.phone, source: tab, gst: f.gst, payment: f.payment, channel: 'retail' }); if (manager) { p.set('from', from); p.set('to', to) }
      api('/admin/pos/sales?' + p).then(r => { setRows(r); setErr() }).catch(e => setErr(e.message));
    }, 220);
    return () => clearTimeout(t);
  }, [f, from, to, tick, n, manager, tab]);
  const set = k => e => setF({ ...f, [k]: e.target.value });
  const voidIt = async r => {
    const reason = window.prompt(`Void ${r.invoiceNo}? Its stock goes back. Reason?`); if (!reason) return;
    try { await api(`/admin/pos/sales/${encodeURIComponent(r.invoiceNo)}/void`, { method: 'POST', body: { reason } }); setN(x => x + 1); onChanged?.() } catch (e) { setErr(e.message) }
  };
  const exportCsv = () => {
    const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [['Order ID', 'Date', 'Time', 'Customer', 'Mobile', 'Source', 'Type', 'Payment', 'Total (INR)', 'Status'].map(esc).join(',')]
      .concat((rows || []).map(r => [r.invoiceNo, r.billDate, clock(r.createdAt), r.customerName || 'Guest', r.customerPhone, r.source, r.isGst ? 'GST' : 'NON-GST', MODE[r.paymentMode], (r.total / 100).toFixed(2), r.status].map(esc).join(',')));
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' })); a.download = `order-history-${todayStr()}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };

  // Website orders: card list (customer, total, status, WhatsApp, Invoice, Details), newest first by default.
  const [sort, setSort] = useState('new'); const [shown, setShown] = useState(20); useEffect(() => setShown(20), [tab, f, from, to, sort]);
  const stageOf = r => ({ confirmed: 'pending', pending: 'pending', packed: 'packed', shipped: 'shipped', delivered: 'shipped', cancelled: 'cancelled' })[r.fulfilment || 'pending'] || 'pending';
  const NEXT = { pending: 'packed', packed: 'shipped' };
  const FulfilControl = ({ r }) => { const st = stageOf(r); const next = NEXT[st]; return (
    <span className="ol-fc"><span className={`ol-fs fs-${st}`}>{st === 'shipped' ? '✓' : '▣'} {st}</span>
      {next && manager && <button type="button" className="ol-mark" onClick={() => setFulfilment(r, next)}>Mark {next}</button>}</span>); };
  const setFulfilment = async (r, status) => {
    try { await api('/admin/orders/' + encodeURIComponent(r.orderNumber), { method: 'PATCH', body: { status } }); setRows(l => l.map(x => x.invoiceNo === r.invoiceNo ? { ...x, fulfilment: status } : x)); onChanged?.() } catch (e) { setErr(e.message) }
  };
  const onlineRows = useMemo(() => [...(rows || [])].filter(r => f.status === 'all' || (f.status === 'voided' ? r.status === 'voided' : f.status === 'returned' ? r.returnCount > 0 : r.status !== 'voided')).sort((a, b) => sort === 'old' ? a.createdAt.localeCompare(b.createdAt) : sort === 'high' ? b.total - a.total : sort === 'low' ? a.total - b.total : b.createdAt.localeCompare(a.createdAt)), [rows, sort, f.status]);
  const toProcess = (rows || []).filter(r => r.isWeb && r.status !== 'voided' && ['pending', 'packed'].includes(stageOf(r))).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const onlineList = (
    <>
      {tab !== 'offline' && toProcess.length > 0 && (
        <section className="ol-queue" aria-label="Website orders to process">
          <div className="ol-qh"><i className="ol-qz" aria-hidden="true"><svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M13 2 4 14h7l-1 8 9-12h-7z" /></svg></i><div><b>Online orders to process</b><span>{toProcess.length} order{toProcess.length === 1 ? '' : 's'} waiting to be packed or shipped</span></div></div>
          {toProcess.map(r => (
            <div className="ol-qr" key={r.invoiceNo}><span className="ol-qi"><b>{r.invoiceNo}</b><em>{r.customerName || 'Customer'} · {inr(r.total)}</em></span>
              <span className="ol-btns"><FulfilControl r={r} />
                <button type="button" className="ol-b inv" onClick={() => setPreview(r)}>INVOICE</button></span></div>))}
        </section>)}
    </>
  );
  return (
    <>
      <div className="dpos-bar-tools">
        {manager ? <PeriodFilter value={per} onChange={setPer} /> : <span className="sub">Cashiers see today’s bills. Owners and admins can search the full history.</span>}
        <button className="dpos-export" onClick={exportCsv} disabled={!rows?.length}><Ico size={15}><path d="M12 3v12m0 0-4-4m4 4 4-4M5 21h14" /></Ico>Export</button>
      </div>
      {(() => {
        const live = (rows || []).filter(r => r.status !== 'voided');
        const sales = live.reduce((t, r) => t + (r.total || 0), 0), returned = live.filter(r => r.returnCount > 0).length, voided = (rows || []).length - live.length;
        const k = (label, value, sub) => <div className="dpos-kpi ol-k"><span>{label}</span><b>{rows ? value : '…'}</b>{rows && <small>{sub}</small>}</div>;
        return <div className="dpos-kpis">
          {k('Orders', (rows || []).length, `${live.length} active · ${voided} voided`)}
          {k('Sales', money(sales), live.length ? `Average bill ${money(Math.round(sales / live.length))}` : 'No bills yet')}
          {k('With returns', returned, returned ? 'Bills with a return or exchange' : 'No returns')}
          {k('Online orders', (rows || []).filter(r => r.isWeb).length, 'Placed on the website')}
        </div>;
      })()}
      <section className="dpos-card dpos-filters">
        <label className="f">Search order ID<input type="search" value={f.q} onChange={set('q')} placeholder="e.g. DP-2026-…" /></label>
        <label className="f">Customer name<input value={f.name} onChange={set('name')} placeholder="Search name…" /></label>
        <label className="f">Customer phone<input value={f.phone} inputMode="tel" onChange={set('phone')} placeholder="Search phone…" /></label>
        <label className="f">Status<select value={f.status} onChange={set('status')}><option value="all">All statuses</option><option value="completed">Completed</option><option value="returned">Has returns</option><option value="voided">Voided</option></select></label>
      </section>
      <div className="dpos-filterbar">
        <span className="of-l">TYPE</span><Chips value={tab} onChange={t => { setTab(t); setRows(null) }} options={[['all', 'All bills'], ['online', 'Online (website)'], ['offline', 'In-store (billing)']]} />
        <Chips value={f.gst} onChange={v => setF({ ...f, gst: v })} options={[['all', 'All bills'], ['gst', 'GST invoices'], ['nongst', 'Non-GST bills']]} />
        {tab !== 'online' && <><span className="of-l">PAYMENT</span><Chips value={f.payment} onChange={v => setF({ ...f, payment: v })} options={[['all', 'All methods'], ['cash', 'Cash'], ['upi', 'GPay / UPI'], ['card', 'Card'], ['split', 'Split']]} /></>}
      <div className="of-end"><label className="ol-sort ol-inline"><small>SORT</small><select aria-label="Sort orders" value={sort} onChange={e => setSort(e.target.value)}><option value="new">Newest first</option><option value="old">Oldest first</option><option value="high">Total: High → Low</option><option value="low">Total: Low → High</option></select></label><span className="of-count">{rows ? `${rows.length} order${rows.length === 1 ? '' : 's'}` : '…'}</span></div></div>
      <Err>{err}</Err>
      {onlineList}
      <section className="dpos-card dpos-ordcard">
        {!rows ? <Empty>Loading…</Empty> : !rows.length ? <Empty>No orders match.</Empty> : (
          <div className="dpos-tw"><table className="dpos-ord"><thead><tr><th>Order ID</th><th>Date &amp; time</th><th>Customer name</th><th>Mobile number</th><th>Source</th><th>Total due</th><th className="r">Status</th></tr></thead>
            <tbody>{onlineRows.slice(0, shown).map(r => { const dt = dtShort(r.createdAt); return (
              <Fragment key={r.invoiceNo}><tr className={r.status === 'voided' ? 'voided' : ''}>
                <td className="oid">{r.invoiceNo}{r.returnCount > 0 && <span className="ret-badge" title={`${r.returnCount} return bill${r.returnCount > 1 ? 's' : ''}`}>{r.fullyReturned ? 'RETURNED' : 'PART RETURN'}</span>}</td>
                <td><b>{longDate(r.billDate)}</b><div className="muted small">{dt.t}</div></td>
                <td><b>{r.customerName || 'Guest'}</b></td>
                <td>{r.customerPhone || <span className="muted">—</span>}</td>
                <td><span className="ord-tags"><span className="dpos-tag">{r.isWeb ? 'online' : 'offline'}</span><span className="dpos-tag solid">{r.isGst ? 'GST' : 'NON-GST'}</span></span></td>
                <td className="due">{inr(r.total)}</td>
                <td className="r"><div className="dpos-rowact">
                  <span className={`dpos-pill ${r.status === 'voided' ? 'bad' : 'ok'}`}>{r.status === 'voided' ? 'Void' : 'Completed'}</span>{r.isWeb && r.status !== 'voided' && <FulfilControl r={r} />}
                  <button type="button" className="ra wa" title="Send invoice on WhatsApp" aria-label="Send on WhatsApp" onClick={() => openWhatsApp(r.customerPhone, () => billMessageFor(r.invoiceNo)).catch(e => setErr(e.message))}><WaIcon /></button>
                  <button className="ra doc" title="Invoice preview" aria-label="Invoice preview" onClick={() => setPreview(r)}><DocIcon /></button>
                  <button className="ra eye" title="Quick details" aria-label="Quick details" onClick={() => toggle(r.invoiceNo)}><EyeIcon /></button>
                  <button className="ra ret" title="Return items" aria-label="Return items" disabled={r.status === 'voided'} onClick={() => setReturning(r.invoiceNo)}><RetIcon /></button>
                  {manager && <button className="ra edit" title="Edit invoice" aria-label="Edit invoice" disabled={r.status === 'voided'} onClick={() => openEdit(r)}><EditIcon /></button>}
                  {manager && !r.isWeb && <button className="ra del" title="Void this invoice" aria-label="Void invoice" disabled={r.status === 'voided'} onClick={() => voidIt(r)}><TrashIcon /></button>}
                </div></td></tr>
</Fragment>) })}</tbody></table></div>)}
      {onlineRows.length > shown && <button type="button" className="ol-more" onClick={() => setShown(n => n + 20)}>Show more ({onlineRows.length - shown} remaining)</button>}
      </section>
      {openNo && <QuickDetails row={rows?.find(x => x.invoiceNo === openNo)} sale={detail} manager={manager} onClose={() => setOpenNo(null)} onView={r => { setOpenNo(null); setPreview(r) }} onEdit={() => setEditing(detail)} />}
      {returning && <ReturnWindow invoiceNo={returning} onClose={() => setReturning(null)} onDone={r => { setReturning(null); setN(x => x + 1); onChanged?.(); setPreview({ invoiceNo: r.invoiceNo, shareToken: r.shareToken, tab: r.returnNo }) }} />}
      {editing && <EditInvoice sale={editing} onClose={() => setEditing(null)} onSaved={sale => { setEditing(null); setDetail(sale); setN(x => x + 1); onChanged?.() }} />}
      {preview && <InvoicePreview row={preview} onClose={() => setPreview(null)} />}
    </>
  );
}

// The eye button: a read-only "Order Details" sheet for one invoice.
export function QuickDetails({ row, sale, onClose }) {
  const varText = i => [i.variant?.size, i.variant?.color && i.variant.color !== 'Default' ? i.variant.color : ''].filter(Boolean).join(', ');
  const rows = [];
  if (sale?.returns?.length) rows.push({ label: 'Returned (' + sale.returns.map(x => x.returnNo).join(', ') + ')', value: '-' + inr(sale.returns.reduce((t, x) => t + x.total, 0)), tone: 'bad' });
  return <OrderDetailsModal no={row?.invoiceNo || sale?.invoiceNo} loading={!sale} onClose={onClose} customer={sale?.customerName} phone={sale?.customerPhone} address={sale?.customerAddress}
    source={sale?.source || row?.source} isGst={sale?.isGst ?? row?.isGst} when={sale?.createdAt || row?.createdAt} subtotal={sale?.subtotal} discount={sale?.discount} delivery={sale?.deliveryFee}
    total={sale?.total} rows={rows} notes={sale?.notes} bill={sale || undefined}
    items={(sale?.items || []).map(i => ({ name: i.name, note: varText(i), qty: i.quantity, unit: i.unitPrice, total: i.lineTotal }))} />;
}

// Edit a bill after billing: everything the Billing panel has (customer, items, GST, discount, delivery, payment, notes) with a live bill total.
const dType0 = s => s.discountType === 'percent' ? s.discountValue : s.discountValue / 100;
function EditInvoice({ sale, onClose, onSaved }) {
  const [f, setF] = useState({ customerName: sale.customerName || '', customerPhone: sale.customerPhone || '', customerAddress: sale.customerAddress || '', billDate: sale.billDate || todayStr(), notes: sale.notes || '' });
  const canItems = !sale.isWeb && !sale.returns?.length && !sale.web_order_id;
  const incl0 = !!sale.taxInclusive;
  // prices are shown as the customer sees them: GST-inclusive bills keep gross prices
  const gross = i => incl0 ? Math.round((i.lineTotal + (i.tax || 0)) / i.quantity) : i.unitPrice;
  const [rows, setRows] = useState((sale.items || []).map(i => ({ id: i.id, name: i.name, variant: i.variant, qty: String(i.quantity), price: String(gross(i) / 100), rate: String(i.taxRate ?? 0), q0: i.quantity, p0: gross(i), r0: Number(i.taxRate ?? 0) })));
  const [isGst, setIsGst] = useState(!!sale.isGst); const [incl, setIncl] = useState(incl0);
  const [flat, setFlat] = useState(sale.gstRate != null ? String(sale.gstRate) : '');
  const [dType, setDType] = useState(sale.discountType || 'fixed'); const [dVal, setDVal] = useState(sale.discountValue ? String(dType0(sale)) : '');
  const [ship, setShip] = useState(sale.deliveryFee ? String(sale.deliveryFee / 100) : '');
  const [mode, setMode] = useState(sale.paymentMode); const [sOn, setSOn] = useState(['cash', 'upi']); const [sAmt, setSAmt] = useState('');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState();
  const [adds, setAdds] = useState([]); const [q, setQ] = useState(''); const [found, setFound] = useState([]);
  useEffect(() => {
    if (!q.trim()) { setFound([]); return }
    const t = setTimeout(() => api('/admin/pos/catalog?q=' + encodeURIComponent(q.trim())).then(r => setFound((r || []).slice(0, 8))).catch(() => setFound([])), 200);
    return () => clearTimeout(t);
  }, [q]);
  const addLine = v => { setAdds(a => a.some(x => x.variantId === v.variantId) ? a.map(x => x.variantId === v.variantId ? { ...x, qty: String(Math.min(v.stock, (parseInt(x.qty, 10) || 0) + 1)) } : x) : [...a, { ...v, qty: '1', rate: String(v.taxRate ?? 0) }]); setQ(''); setFound([]) };
  const toQ = v => Math.max(0, parseInt(v, 10) || 0), toP = v => { const n = Math.round(parseFloat(String(v).replace(/,/g, '')) * 100); return Number.isFinite(n) && n >= 0 ? n : 0 }, toR = v => Math.min(28, toQ(v));
  const addsOk = adds.filter(a => toQ(a.qty) > 0);
  const flatN = flat === '' ? null : toR(flat);
  const dv = dType === 'percent' ? Math.min(100, toQ(dVal)) : toP(dVal), fee = toP(ship);
  const lines = [...rows.map(r => ({ price: toP(r.price), qty: toQ(r.qty), rate: toR(r.rate) })), ...addsOk.map(a => ({ price: a.price, qty: toQ(a.qty), rate: toR(a.rate) }))].filter(l => l.qty > 0);
  // live bill total: the same maths as the Billing panel and the server
  const bill = (() => {
    const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0);
    const discount = Math.min(subtotal, dType === 'percent' ? Math.round(subtotal * dv / 100) : dv);
    let tax = 0, net = subtotal;
    if (isGst) for (const l of lines) {
      const g = l.price * l.qty, share = subtotal ? Math.floor(discount * g / subtotal) : 0, r = flatN ?? l.rate;
      const t = incl ? Math.round((g - share) * r / (100 + r)) : Math.round((g - share) * r / 100);
      tax += t; if (incl) net -= t;
    }
    return { subtotal: net, discount, tax, total: net - discount + tax + fee };
  })();
  const total0 = sale.total;
  const itemsChanged = canItems && (rows.some(r => toQ(r.qty) !== r.q0 || toP(r.price) !== r.p0 || (isGst && toR(r.rate) !== r.r0)) || addsOk.length > 0);
  const billChanged = canItems && (isGst !== !!sale.isGst || (isGst && (incl !== incl0 || flatN !== (sale.gstRate ?? null))) || dType !== (sale.discountType || 'fixed') || dv !== (sale.discountValue || 0) || fee !== (sale.deliveryFee || 0));
  const changed = itemsChanged || billChanged;
  const split = ({ cash: 'Cash', upi: 'GPay / UPI', card: 'Card' });
  const save = async e => {
    e.preventDefault(); setBusy(true); setErr();
    try {
      const body = { ...f, customerName: f.customerName.trim(), customerPhone: f.customerPhone.trim(), customerAddress: f.customerAddress.trim(), notes: f.notes.trim() };
      if (changed) {
        body.items = rows.map(r => ({ id: r.id, quantity: toQ(r.qty), unitPrice: toP(r.price), ...(isGst ? { taxRate: toR(r.rate) } : {}) }));
        body.billing = { isGst, gstRate: isGst ? flatN : null, gstInclusive: isGst && incl, discountType: dType, discountValue: dv, deliveryFee: fee };
        body.payment = mode === 'split' ? { mode, split: { cash: 0, upi: 0, card: 0, ...Object.fromEntries(sOn.map((k, n) => [k, n === 0 ? toP(sAmt) : null])) } } : { mode };
        if (addsOk.length) body.addItems = addsOk.map(a => ({ variantId: a.variantId, qty: toQ(a.qty) }));
      }
      onSaved(await api('/admin/pos/sales/' + encodeURIComponent(sale.invoiceNo), { method: 'PATCH', body }));
    } catch (x) { setErr(x.issues?.[0]?.message || x.message); setBusy(false) }
  };
  const sec = (t, kids, cls = '') => <section className={'ei-card ' + cls}><h4>{t}</h4>{kids}</section>;
  const g = isGst ? ' g' : '';
  return (
    <Modal title={`Edit bill · ${sale.invoiceNo}`} sub={canItems ? 'Change anything on the bill. Stock, GST and totals update by themselves.' : 'Details only: this bill has returns or is a website order (use Return for its items).'} className="cm cm-edit" onClose={onClose}>
      <form onSubmit={save} className="ei-form ei-two">
        <div className="ei-colL">
          {sec('Customer', <div className="ei-grid">
            <label className="f">Name<input value={f.customerName} onChange={e => setF({ ...f, customerName: e.target.value })} /></label>
            <label className="f">Mobile<input inputMode="tel" value={f.customerPhone} onChange={e => setF({ ...f, customerPhone: e.target.value })} /></label>
            <label className="f">Bill date<input type="date" max={todayStr()} value={f.billDate} onChange={e => setF({ ...f, billDate: e.target.value || todayStr() })} /></label>
            <label className="f">Address<input value={f.customerAddress} onChange={e => setF({ ...f, customerAddress: e.target.value })} /></label>
          </div>)}
          {canItems && sec('Add product', <div className="ei-add">
            <label className="ei-search"><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search name, colour or barcode…" aria-label="Search inventory to add an item" /></label>
            {found.length > 0 && <ul className="ei-found">{found.map(v => <li key={v.variantId}><button type="button" disabled={v.stock < 1} onClick={() => addLine(v)}>
              <span><b>{v.name}</b><small>{v.size}{v.color && v.color !== 'Default' ? ` · ${v.color}` : ''} · {v.stock < 1 ? 'Out of stock' : `${v.stock} in stock`}</small></span><em>{inr(v.price)}</em></button></li>)}</ul>}
            {q.trim() && !found.length && <p className="ei-none">No matching products in stock.</p>}
          </div>)}
          {canItems && sec('Products on this bill', <div className="ei-items">
            <div className={'ei-row ei-head' + g}><span>Item</span>{isGst && <span>GST %</span>}<span>Qty</span><span>Price ₹</span><span>Total</span></div>
            {rows.map((r, n) => <div className={'ei-row' + g} key={r.id}>
              <span className="ei-n">{r.name}{r.variant?.size ? <small> · {r.variant.size}{r.variant.color && r.variant.color !== 'Default' ? ', ' + r.variant.color : ''}</small> : null}</span>
              {isGst && <input type="number" min="0" max="28" value={flatN != null ? flatN : r.rate} disabled={flatN != null} onChange={e => setRows(x => x.map((y, k) => k === n ? { ...y, rate: e.target.value } : y))} aria-label={`GST % of ${r.name}`} />}
              <input type="number" min="0" inputMode="numeric" value={r.qty} onChange={e => setRows(x => x.map((y, k) => k === n ? { ...y, qty: e.target.value } : y))} aria-label={`Quantity of ${r.name}`} />
              <input inputMode="decimal" value={r.price} onChange={e => setRows(x => x.map((y, k) => k === n ? { ...y, price: e.target.value } : y))} aria-label={`Price of ${r.name}`} />
              <span className="ei-t">{inr(toQ(r.qty) * toP(r.price))}<button type="button" className="ei-del" title="Remove this line" aria-label={`Remove ${r.name}`} onClick={() => setRows(x => x.map((y, k) => k === n ? { ...y, qty: '0' } : y))}>✕</button></span></div>)}
            {adds.map((a, n) => <div className={'ei-row ei-new' + g} key={a.variantId}>
              <span className="ei-n">{a.name}<small> · {a.size}{a.color && a.color !== 'Default' ? ', ' + a.color : ''} · <em>new</em></small></span>
              {isGst && <input type="number" min="0" max="28" value={flatN != null ? flatN : a.rate} disabled={flatN != null} onChange={e => setAdds(x => x.map((y, k) => k === n ? { ...y, rate: e.target.value } : y))} aria-label={`GST % of ${a.name}`} />}
              <input type="number" min="0" max={a.stock} inputMode="numeric" value={a.qty} onChange={e => setAdds(x => x.map((y, k) => k === n ? { ...y, qty: e.target.value } : y))} aria-label={`Quantity of ${a.name}`} />
              <span className="ei-price">{inr(a.price)}</span>
              <span className="ei-t">{inr(toQ(a.qty) * a.price)}<button type="button" className="ei-del" aria-label={`Remove ${a.name}`} onClick={() => setAdds(x => x.filter((_, k) => k !== n))}>✕</button></span></div>)}
            <p className="ei-note">Quantity 0 removes a line.</p>
          </div>)}
        </div>
        <div className="ei-colR">
          {canItems && sec('Charges', <div className="ei-grid">
            <label className="f">Delivery charge ₹<input inputMode="decimal" value={ship} onChange={e => setShip(e.target.value)} placeholder="0" /></label>
            <label className="f">Manual discount<span className="ei-dd"><select value={dType} onChange={e => setDType(e.target.value)} aria-label="Discount type"><option value="fixed">₹</option><option value="percent">%</option></select><input inputMode="decimal" value={dVal} onChange={e => setDVal(e.target.value)} placeholder="0" /></span></label>
          </div>)}
          {canItems && sec('Invoice type', <div className="ei-gst">
            <div className="ei-seg"><button type="button" className={!isGst ? 'on' : ''} onClick={() => setIsGst(false)}>Non-GST</button><button type="button" className={isGst ? 'on' : ''} onClick={() => setIsGst(true)}>GST invoice</button></div>
            {isGst && <><label className="ei-chk"><input type="checkbox" checked={incl} onChange={e => setIncl(e.target.checked)} /> Prices include GST</label>
              <label className="f">GST % for whole bill<input type="number" min="0" max="28" value={flat} onChange={e => setFlat(e.target.value)} placeholder="Per product" /></label></>}
          </div>)}
          {canItems && changed && sec('Payment', <>
            <div className="ei-pay">{[['cash', 'Cash'], ['upi', 'UPI'], ['card', 'Card'], ['split', 'Split']].map(([k, l]) => <button type="button" key={k} className={mode === k ? 'on' : ''} onClick={() => setMode(k)}>{l}</button>)}</div>
            {mode === 'split' && <div className="ei-split"><span>Split between</span>{Object.keys(split).map(k => <button type="button" key={k} className={sOn.includes(k) ? 'on' : ''} onClick={() => setSOn(o => o.includes(k) ? (o.length > 2 ? o.filter(x => x !== k) : o) : [...o.slice(-1), k])}>{sOn.includes(k) ? '✓ ' : ''}{split[k]}</button>)}<label>{split[sOn[0]]} ₹<input inputMode="decimal" value={sAmt} onChange={e => setSAmt(e.target.value)} placeholder="0.00" /></label><small>{split[sOn[1]]} takes the rest.</small></div>}
          </>)}
          {sec('Notes', <textarea rows={2} maxLength={300} value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} placeholder="Shown on the bill" />)}
          {canItems && sec('Bill total', <div className="ei-sum">
            <p><span>Subtotal</span><b>{inr(bill.subtotal)}</b></p>
            {bill.discount > 0 && <p><span>Discount</span><b>− {inr(bill.discount)}</b></p>}
            {isGst && <p><span>GST</span><b>{inr(bill.tax)}</b></p>}
            {fee > 0 && <p><span>Delivery</span><b>{inr(fee)}</b></p>}
            <p className="tot"><span>Total</span><b>{inr(bill.total)}</b></p>
            {changed && bill.total !== total0 && <small>Was {inr(total0)}</small>}
          </div>, 'ei-totalc')}
        </div>
        {err && <p className="dpos-err" role="alert">{err}</p>}
        <div className="ei-foot"><span className="ei-hint">Exchange? Use <b>Return</b> and tick “This is an exchange”.</span><button type="button" className="dpos-btn ghost" onClick={onClose}>Cancel</button><button className="dpos-btn" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button></div>
      </form>
    </Modal>
  );
}

// Row tools for a website order on the Online orders page: the same fulfilment chip, next-step button and icon buttons as Order History
// (WhatsApp, invoice preview, details, return, edit). x = { orderNumber, status, invoiceNo, shareToken, phone, customerName }.
export function OnlineRowTools({ x, manager, onStatus, noStatus, canVoid, onChanged, waLines }) {
  const shop = useShop();
  const [preview, setPreview] = useState(null); const [returning, setReturning] = useState(null); const [editing, setEditing] = useState(null); const [detail, setDetail] = useState(null); const [err, setErr] = useState();
  const st = ({ confirmed: 'pending', pending: 'pending', packed: 'packed', shipped: 'shipped', delivered: 'shipped', cancelled: 'cancelled' })[x.status || 'pending'] || 'pending';
  const next = ({ pending: 'packed', packed: 'shipped' })[st];
  const mark = async status => { try { await api('/admin/orders/' + encodeURIComponent(x.orderNumber), { method: 'PATCH', body: { status } }); onStatus?.(x, status) } catch (e) { setErr(e.message) } };
  const load = (then) => api('/admin/pos/sales/' + encodeURIComponent(x.invoiceNo)).then(d => then(d.sale || d)).catch(e => setErr(e.message));
  const has = !!x.invoiceNo;
  const voidIt = async () => { const reason = window.prompt('Reason for deleting (voiding) this invoice? Stock will be returned.'); if (!reason) return; try { await api(`/admin/pos/sales/${encodeURIComponent(x.invoiceNo)}/void`, { method: 'POST', body: { reason } }); onChanged?.() } catch (e) { setErr(e.message) } };
  return (
    <div className="ol-tools" onClick={e => e.stopPropagation()}>
      {!noStatus && <span className="ol-fc"><span className={`ol-fs fs-${st}`}>{st === 'shipped' ? '✓' : '▣'} {st}</span>{next && manager && <button type="button" className="ol-mark" onClick={() => mark(next)}>Mark {next}</button>}</span>}
      <div className="dpos-rowact">
        {x.phone && (x.invoiceNo
          ? <button type="button" className="ra wa" title="Send on WhatsApp" aria-label="Send on WhatsApp" onClick={() => openWhatsApp(x.phone, () => billMessageFor(x.invoiceNo, { note: x.orderNumber && !noStatus ? `📦 Your order ${x.orderNumber} is *${st}*.` : '' })).catch(e => alert(e.message))}><WaIcon /></button>
          : <a className="ra wa" title="Send on WhatsApp" aria-label="Send on WhatsApp" href={waLink(x.phone, shortMessage(shop, x.customerName, waLines || [`📦 Your order *${x.orderNumber}* is *${st}*.`, st === 'shipped' ? '🚚 It is on the way to you!' : st === 'packed' ? '🎁 It is packed and will be shipped soon.' : '⏳ We are preparing it for you.']))} target="_blank" rel="noopener noreferrer"><WaIcon /></a>)}
        <button type="button" className="ra doc" title="Invoice preview" aria-label="Invoice preview" disabled={!has} onClick={() => setPreview({ invoiceNo: x.invoiceNo, shareToken: x.shareToken })}><DocIcon /></button>
        <button type="button" className="ra eye" title="Quick details" aria-label="Quick details" disabled={!has} onClick={() => load(s => setDetail(s))}><EyeIcon /></button>
        <button type="button" className="ra ret" title="Return items" aria-label="Return items" disabled={!has} onClick={() => setReturning(x.invoiceNo)}><RetIcon /></button>
        {manager && <button type="button" className="ra edit" title="Edit invoice" aria-label="Edit invoice" disabled={!has} onClick={() => load(s => setEditing(s))}><EditIcon /></button>}
        {canVoid && <button type="button" className="ra del" title="Delete (void) invoice" aria-label="Delete invoice" disabled={!has} onClick={voidIt}><TrashIcon /></button>}
      </div>
      {err && <small className="dpos-err" role="alert">{err}</small>}
      {preview && <InvoicePreview row={preview} onClose={() => setPreview(null)} />}
      {returning && <ReturnWindow invoiceNo={returning} onClose={() => setReturning(null)} onDone={r => { setReturning(null); onChanged?.(); setPreview({ invoiceNo: r.invoiceNo, shareToken: r.shareToken, tab: r.returnNo }) }} />}
      {editing && <EditInvoice sale={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); onChanged?.() }} />}
      {detail && <QuickDetails row={{ invoiceNo: x.invoiceNo, shareToken: x.shareToken }} sale={detail} manager={manager} onClose={() => setDetail(null)} onView={() => { setDetail(null); setPreview({ invoiceNo: x.invoiceNo, shareToken: x.shareToken }) }} onEdit={() => { setEditing(detail); setDetail(null) }} />}
    </div>
  );
}

// In-page invoice preview: the real invoice page in a frame, so nothing navigates away. One tab for the original bill and one for each return invoice
// (RTN-00000001 …); every tab can be printed or saved as a PDF. "Open Full Page" goes to /invoice/<token>.
export function InvoicePreview({ row, onClose }) {
  const nav = useNavigate();
  const [rets, setRets] = useState([]); const [tab, setTab] = useState(row.tab || 'orig'); const frame = useRef(); const [ps, setPs] = useState(false); const [pq, setPq] = useState('');
  useEffect(() => { api('/admin/pos/sales/' + encodeURIComponent(row.invoiceNo)).then(d => setRets((d.sale || d).returns || [])).catch(() => {}) }, [row.invoiceNo, row.tab]);
  const cur = tab === 'orig' ? { no: row.invoiceNo, token: row.shareToken } : rets.find(r => r.returnNo === tab) ? { no: tab, token: rets.find(r => r.returnNo === tab).shareToken } : { no: row.invoiceNo, token: row.shareToken };
  // Print asks thermal / A4 / A5 first, then reloads the invoice in that format and prints it.
  const print = () => setPs(true);
  const printAs = ({ type, paper }) => { setPs(false); setPq(`?fmt=${type === 'thermal' ? 'thermal' : 'a4'}&size=${paper}&print=1&t=${Date.now()}`) };
  return (
    <div className="dpos-modal" role="dialog" aria-modal="true" aria-label="Invoice preview" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className="dpos-sheet invprev">
        <div className="invprev-bar"><b><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ marginRight: 10, verticalAlign: '-2px' }}><path d="M6 9V3h12v6M6 18H4a1 1 0 0 1-1-1v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6a1 1 0 0 1-1 1h-2M6 14h12v7H6z" /></svg>INVOICE PREVIEW • #{row.invoiceNo}</b><span><button type="button" onClick={print}>Print</button><button type="button" onClick={() => nav('/invoice/' + cur.token)}>Open Full Page ↗</button><button type="button" aria-label="Close" onClick={onClose}>✕</button></span></div>
        {rets.length > 0 && <div className="invprev-tabs" role="tablist"><button type="button" role="tab" aria-selected={tab === 'orig'} className={tab === 'orig' ? 'on' : ''} onClick={() => { setTab('orig'); setPq('') }}>Original bill</button>
          {rets.map(r => <button key={r.returnNo} type="button" role="tab" aria-selected={tab === r.returnNo} className={tab === r.returnNo ? 'on' : ''} onClick={() => { setTab(r.returnNo); setPq('') }}>{r.returnNo}</button>)}</div>}
        <iframe ref={frame} key={cur.token + pq} title={`Invoice ${cur.no}`} src={`/invoice/${cur.token}${pq}`} />
        {ps && <PrintSettings sheetOnly={tab !== 'orig'} onClose={() => setPs(false)} onPrint={printAs} />}
      </div>
    </div>
  );
}

// ============================ advance order: booking window (opened from Billing) ============================
const ClockIcon = () => <Ico size={16}><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></Ico>;

export function AdvanceModal({ total, onClose, onSave }) {
  const [dep, setDep] = useState(''); const [pay, setPay] = useState(blankPay); const [date, setDate] = useState(''); const [notes, setNotes] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState();
  const deposit = toPaise(dep);
  const submit = async e => {
    e.preventDefault(); setErr();
    if (!(deposit > 0)) return setErr('Enter the deposit amount received.');
    if (deposit > total) return setErr('The deposit cannot be more than the order total.');
    const pp = payParts(pay, deposit); if (pp.problem) return setErr(pp.problem);
    setBusy(true);
    try { await onSave({ deposit, depositMode: pp.mode, depositSplit: pp.split, deliveryDate: date || null, notes: notes.trim() || undefined }) } catch (x) { setErr(x.issues?.[0]?.message || x.message); setBusy(false) }
  };
  return (
    <Modal className="adv" title="Save as Advance Order" sub="Not counted as revenue until fully paid" onClose={onClose}>
      <form onSubmit={submit} className="adv-form">
        <div className="adv-total"><span>ORDER TOTAL</span><b>{inr(total)}</b></div>
        <label className="adv-l">DEPOSIT AMOUNT (₹) *<input autoFocus inputMode="decimal" value={dep} onChange={e => setDep(e.target.value)} placeholder="0.00" />{deposit > 0 && deposit <= total && <small className="adv-due">Balance due: {inr(total - deposit)}</small>}</label>
        <div><p className="adv-l">DEPOSIT PAYMENT MODE</p>
          <PayPicker value={pay} onChange={setPay} amount={deposit} label="Deposit payment mode" /></div>
        <label className="adv-l">EXPECTED DELIVERY DATE<input type="date" min={todayStr()} value={date} onChange={e => setDate(e.target.value)} /></label>
        <label className="adv-l">NOTES (OPTIONAL)<textarea rows={2} maxLength={500} value={notes} onChange={e => setNotes(e.target.value)} placeholder="e.g. Colour preference, follow-up needed…" /></label>
        <Err>{err}</Err>
        <button className="adv-go" disabled={busy}><ClockIcon /> {busy ? 'SAVING…' : 'CONFIRM ADVANCE ORDER'}</button>
      </form>
    </Modal>
  );
}

// Shown right after an advance order is saved: the receipt for the deposit, then the order lives in Advance Orders (and in Order History once billed).
export function AdvanceDone({ adv, shop, onClose, onView }) {
  const who = adv.customerName?.trim() || 'Guest';
  const [ps, setPs] = useState(false);
  const text = billMessage(adv, { shop });
  // Asks thermal / A4 / A5 first, then prints the receipt sized for that paper.
  const print = ({ paper }) => {
    setPs(false);
    const w = window.open('', '_blank', 'width=420,height=640'); if (!w) return;
    const sheet = paper === 'a4' || paper === 'a5';
    const pageCss = `<style>@page{size:${({ a4: 'A4; margin: 15mm', a5: 'A5; margin: 10mm', 80: '80mm auto; margin: 2mm', 58: '58mm auto; margin: 2mm' })[paper] || 'A4'}}body{max-width:${sheet ? (paper === 'a4' ? '170mm' : '125mm') : paper === '58' ? '50mm' : '72mm'}!important;margin:${sheet ? '0 auto' : '0'}!important;font-size:${sheet ? 15 : paper === '58' ? 10 : 12}px}${sheet ? 'h3{font-size:24px}' : ''}</style>`;
    const esc = s => String(s ?? '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    w.document.write(`<!doctype html><title>Advance receipt ${esc(adv.code)}</title><body style="font-family:Arial,sans-serif;max-width:300px;margin:16px auto;color:#111"><h3 style="margin:0 0 4px;text-align:center">${esc(shop?.name || '')}</h3><p style="text-align:center;margin:0 0 12px;font-size:12px">ADVANCE RECEIPT · ${esc(adv.code)}</p><p style="margin:0 0 8px;font-size:13px">Customer: ${esc(who)}${adv.customerPhone ? ' · ' + esc(adv.customerPhone) : ''}</p><hr><p style="display:flex;justify-content:space-between;margin:8px 0"><span>Order total</span><b>${money(adv.total)}</b></p><p style="display:flex;justify-content:space-between;margin:8px 0"><span>Deposit paid</span><b>${money(adv.deposit)}</b></p><p style="margin:-2px 0 6px;font-size:12px;color:#555">${esc(splitText(depSplit(adv)))}</p><p style="display:flex;justify-content:space-between;margin:8px 0;font-size:16px"><b>Balance due</b><b>${money(adv.balance)}</b></p>${adv.deliveryDate ? '<p style="font-size:12px">Expected: ' + esc(adv.deliveryDate) + '</p>' : ''}<hr><p style="font-size:11px;text-align:center">Not a tax invoice. The bill is issued when the order is collected.</p>${pageCss}<script>onload=()=>{print()}<\/script>`);
    w.document.close();
  };
  const printIco = <Ico size={15}><path d="M7 9V3h10v6M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2" /><rect x="7" y="14" width="10" height="7" rx="1" /></Ico>;
  return (
    <>
      <DoneSheet label={`Advance order saved for ${who}`} title="Advance Order Saved" tag="DEPOSIT" code={adv.code} onClose={ps ? undefined : onClose}
        headAction={<button type="button" className="dn-new" onClick={onClose}><Icon n="plus" size={14} />New sale</button>}
        stats={statsFor(adv)}
        actions={<>
          <button type="button" className="dn-btn" onClick={() => setPs(true)}>{printIco}Print receipt</button>
          <a className="dn-btn wa" href={waLink(adv.customerPhone, text)} target="_blank" rel="noopener noreferrer"><WaIcon />WhatsApp</a>
          <button type="button" className="dn-btn dark" onClick={onClose}><Icon n="plus" size={14} />New sale</button>
        </>}
        footer={<button type="button" className="link-u" onClick={onView}>View in Advance Orders →</button>}>
        <DoneCard title="ORDER SPLIT-UP"><BillSummary bill={adv} /></DoneCard>
      </DoneSheet>
      {ps && <PrintSettings onClose={() => setPs(false)} onPrint={print} />}
    </>
  );
}

const ADV_STATUS = { pending: ['Pending', 'warn'], ready: ['Ready', 'ok'], completed: ['Billed', 'ok'], cancelled: ['Cancelled', 'bad'] };

// Advance orders: the eye opens the same read-only Order Details sheet (edit / bill lives behind the document icon).
function AdvanceQuick({ code, onClose }) {
  const [a, setA] = useState(null); const [sale, setSale] = useState(null);
  useEffect(() => { api('/admin/pos/advances/' + encodeURIComponent(code)).then(setA).catch(onClose) }, [code, onClose]);
  useEffect(() => { if (a?.invoiceNo) api('/admin/pos/sales/' + encodeURIComponent(a.invoiceNo)).then(d => setSale(d.sale || d)).catch(() => {}) }, [a?.invoiceNo]);
  return <OrderDetailsModal no={code} loading={!a} onClose={onClose} customer={a?.customerName} phone={a?.customerPhone} address={a?.customerAddress} source="offline" isGst={a?.isGst} when={a?.createdAt}
    subtotal={a?.subtotal} discount={a?.discount} delivery={a?.deliveryFee} total={a?.total} notes={a?.notes}
    bill={a ? (sale || a) : undefined}
    items={(a?.items || []).map(i => ({ name: i.name, note: i.size ? [i.size, i.color && i.color !== 'Default' ? i.color : ''].filter(Boolean).join(', ') : '', qty: i.qty, unit: i.price, total: i.price * i.qty }))} />;
}

function AdvanceDetail({ code, manager, onClose, onChanged, onBilled }) {

  const [invPv, setInvPv] = useState(null);
  const nav = useNavigate();
  const [a, setA] = useState(null); const [err, setErr] = useState(); const [pay, setPay] = useState(blankPay); const [busy, setBusy] = useState(false); const [given, setGiven] = useState('');
  const load = useCallback(() => api('/admin/pos/advances/' + encodeURIComponent(code)).then(x => { setA(x); setErr() }).catch(e => setErr(e.message)), [code]);
  useEffect(() => { load() }, [load]);
  const act = async fn => { setBusy(true); setErr(); try { await fn(); await load(); onChanged() } catch (e) { setErr(e.message) } finally { setBusy(false) } };
  const setStatus = s => act(() => api(`/admin/pos/advances/${encodeURIComponent(code)}/status`, { method: 'PATCH', body: { status: s } }));
  const bill = () => { const pp = payParts(pay, a.balance); if (pp.problem) return setErr(pp.problem); const cashPart = pp.mode === 'cash' ? a.balance : pp.split?.cash || 0; const got = given.trim() ? toPaise(given) : null; if (got != null && cashPart && got < cashPart) return setErr(`Cash received is less than ${inr(cashPart)}`); act(async () => { const out = await api(`/admin/pos/advances/${encodeURIComponent(code)}/finalize`, { method: 'POST', body: { balanceMode: pp.mode, balanceSplit: pp.split, ...(got != null && cashPart ? { cashReceived: got } : {}) } }); onBilled(out.sale) }) };
  const open = a && (a.status === 'pending' || a.status === 'ready');
  const [sale, setSale] = useState(null);
  useEffect(() => { if (a?.invoiceNo) api('/admin/pos/sales/' + encodeURIComponent(a.invoiceNo)).then(d => setSale(d.sale || d)).catch(() => {}) }, [a?.invoiceNo]);
  const [lab, tone] = a ? ADV_STATUS[a.status] : [];
  return (
    <Modal title={a ? (open ? 'Receive Remaining Payment' : `Advance order ${a.code}`) : 'Advance order'} sub={a ? (open ? a.code : `${a.customerName || 'Walk-in customer'}${a.customerPhone ? ' · ' + a.customerPhone : ''}`) : ''} wide className={open ? 'cm cm-pay-w' : ''} onClose={onClose}>
      <Err>{err}</Err>
      {!a ? <Empty>Loading…</Empty> : open ? (
        <div className="rrp rrp-two">
          <div className="rrp-col">
          <div className="rrp-box"><small>CUSTOMER</small><b>{a.customerName || 'Walk-in customer'}</b>{a.customerPhone && <span>{a.customerPhone}</span>}</div>
          {a.items.map((i, n) => <div className="rrp-box rrp-item" key={n}><div><b>{i.name}{i.size ? ` (${i.size}${i.color && i.color !== 'Default' ? `, ${i.color}` : ''})` : ''}</b><span>Qty: {i.qty} × {inr(i.price)}</span></div><b>{inr(i.price * i.qty)}</b></div>)}
          <div className="rrp-tiles"><div><small>TOTAL</small><b>{inr(a.total)}</b></div><div className="ok"><small>PAID</small><b>{inr(a.deposit)}</b></div><div className="bad"><small>BALANCE</small><b>{inr(a.balance)}</b></div></div>
          <div className="rrp-info">Deposit {inr(a.deposit)} via {a.depositMode === 'split' ? splitText(depSplit(a)) : (MODE[a.depositMode] || a.depositMode)}</div>
          </div>
          <div className="rrp-col">
          <p className="rrp-l">PAYMENT METHOD</p>
          <PayPicker value={pay} onChange={setPay} amount={a.balance} label="Balance paid by" />{(() => { const pp = payParts(pay, a.balance); const cashPart = pp.mode === 'cash' ? a.balance : pp.split?.cash || 0; const got = given.trim() ? toPaise(given) : 0; return cashPart > 0 && <label className="adv-l adv-given">CASH RECEIVED (OPTIONAL)<input inputMode="decimal" value={given} onChange={e => setGiven(e.target.value.replace(/[^\d.]/g, ''))} placeholder={`${(cashPart / 100).toFixed(2)}`} />{got > cashPart && <small>Return {inr(got - cashPart)} to the customer</small>}</label> })()}
          <div className="rrp-final"><small>FINAL AMOUNT TO COLLECT</small><b>{inr(a.balance)}</b></div>
          <p className="rrp-note">Confirmation marks the order Completed, creates one official invoice, and recognizes the full {inr(a.total)} as revenue.</p>
          </div>
          <div className="rrp-foot">
            <button className="dpos-btn ghost" disabled={busy} onClick={() => setStatus(a.status === 'pending' ? 'ready' : 'pending')}>{a.status === 'pending' ? 'Mark ready for collection' : 'Back to pending'}</button>
            {manager && <button className="dpos-btn danger" disabled={busy} onClick={() => confirm(`Cancel ${a.code}? Remember to hand back the ${inr(a.deposit)} advance.`) && setStatus('cancelled')}>Cancel order</button>}
            <button className="dpos-cta" disabled={busy} onClick={bill}>{busy ? 'Billing…' : `Collect ${inr(a.balance)} & generate bill`}</button>
          </div>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 14 }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}><span className={`dpos-pill ${tone}`}>{lab}</span>{a.deliveryDate && <span className="muted small">Delivery {longDate(a.deliveryDate)}</span>}{a.isGst && <span className="dpos-pill">GST</span>}{a.invoiceNo && <button className="link-u small" onClick={() => onBilled(null, a.invoiceNo)}>Billed as {a.invoiceNo}</button>}</div>
          <div className="dpos-tw"><table><thead><tr><th>Item</th><th className="r">Qty</th><th className="r">Price</th><th className="r">Amount</th></tr></thead>
            <tbody>{a.items.map((i, n) => <tr key={n}><td><b>{i.name}</b>{i.size ? <span className="muted small"> ({i.size}{i.color && i.color !== 'Default' ? `, ${i.color}` : ''})</span> : null}</td><td className="r">{i.qty}</td><td className="r">{inr(i.price)}</td><td className="r">{inr(i.price * i.qty)}</td></tr>)}</tbody></table></div>
          <div className="dpos-box"><BillSummary bill={a} sale={sale} /></div>
          {a.notes && <p className="sub">Note: {a.notes}</p>}
          {open && <div className="dpos-box" style={{ display: 'grid', gap: 10 }}>
            <p className="muted small" style={{ fontWeight: 800, letterSpacing: '.1em', margin: 0 }}>BALANCE RECEIVED BY</p>
            <PayPicker value={pay} onChange={setPay} amount={a.balance} label="Balance paid by" />{(() => { const pp = payParts(pay, a.balance); const cashPart = pp.mode === 'cash' ? a.balance : pp.split?.cash || 0; const got = given.trim() ? toPaise(given) : 0; return cashPart > 0 && <label className="adv-l adv-given">CASH RECEIVED (OPTIONAL)<input inputMode="decimal" value={given} onChange={e => setGiven(e.target.value.replace(/[^\d.]/g, ''))} placeholder={`${(cashPart / 100).toFixed(2)}`} />{got > cashPart && <small>Return {inr(got - cashPart)} to the customer</small>}</label> })()}
            <button className="dpos-cta" disabled={busy} onClick={bill}>{busy ? 'Billing…' : `Collect ${inr(a.balance)} & generate bill`}</button></div>}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            {open && <button className="dpos-btn ghost" disabled={busy} onClick={() => setStatus(a.status === 'pending' ? 'ready' : 'pending')}>{a.status === 'pending' ? 'Mark ready for collection' : 'Back to pending'}</button>}
            {open && manager && <button className="dpos-btn danger" disabled={busy} onClick={() => confirm(`Cancel ${a.code}? Remember to hand back the ${inr(a.deposit)} advance.`) && setStatus('cancelled')}>Cancel order</button>}
            {a.invoiceNo && <button className="dpos-btn" onClick={() => api('/admin/pos/sales/' + encodeURIComponent(a.invoiceNo)).then(x => setInvPv({ invoiceNo: a.invoiceNo, shareToken: (x.sale || x).shareToken })).catch(e => setErr(e.message))}>View invoice</button>}
          </div>
        </div>)}
      {invPv && <InvoicePreview row={invPv} onClose={() => setInvPv(null)} />}
    </Modal>
  );
}

// Period pills with the From / To dates always shown (the header row of Advance Orders).
const ADV_PERIODS = [['all', 'All time'], ['today', 'Today'], ['week', 'This week'], ['month', 'This month'], ['year', 'This year'], ['custom', 'Custom']];
function PeriodDates({ value, onChange }) {
  return (
    <div className="advh-per">
      <div className="advh-pills" role="radiogroup" aria-label="Period"><span>PERIOD:</span>{ADV_PERIODS.map(([p, l]) => <button key={p} type="button" role="radio" aria-checked={value.p === p} className={value.p === p ? 'on' : ''} onClick={() => onChange(chipValue(p))}>{l}</button>)}</div>
      {value.p === 'custom' && <div className="advh-dates"><label>FROM:<input type="date" max={todayStr()} value={value.from || ''} onChange={e => onChange({ ...value, p: 'custom', from: e.target.value })} aria-label="From date" /></label>
        <label>TO:<input type="date" max={todayStr()} value={value.to || ''} onChange={e => onChange({ ...value, p: 'custom', to: e.target.value })} aria-label="To date" /></label></div>}
    </div>
  );
}
const PrintIco = () => <Ico size={17}><path d="M7 9V3h10v6M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2" /><rect x="7" y="14" width="10" height="7" rx="1" /></Ico>;

export function AdvanceOrders({ manager, tick, onBilled, initialCode }) {
  const [st, setSt] = useState('all'); const [f, setF] = useState({ id: '', name: '', phone: '' }); const [per, setPer] = usePeriod('all');
  const [rows, setRows] = useState(null); const [err, setErr] = useState(); const [sel, setSel] = useState(initialCode || null); const [view, setView] = useState(null); const [n, setN] = useState(0);
  const [invPv, setInvPv] = useState(null); const [advInv, setAdvInv] = useState(null);
  const setAdvStatus = async (r, status) => { try { await api(`/admin/pos/advances/${encodeURIComponent(r.code)}/status`, { method: 'PATCH', body: { status } }); setN(x => x + 1) } catch (e) { setErr(e.message) } };
  const cancelAdv = async r => { if (!confirm(`Cancel ${r.code}? Remember to hand back the ${inr(r.deposit)} advance.`)) return; try { await api(`/admin/pos/advances/${encodeURIComponent(r.code)}/status`, { method: 'PATCH', body: { status: 'cancelled' } }); setN(x => x + 1) } catch (e) { setErr(e.message) } };
  const setDue = async (r, due) => { if (!due) return; try { await api('/admin/pos/stitching/due', { method: 'PATCH', body: { kind: 'advance', ref: r.code, due } }); setN(x => x + 1) } catch (e) { setErr(e.message) } };
  useEffect(() => { api('/admin/pos/advances?q=').then(r => { setRows(r); setErr() }).catch(e => setErr(e.message)) }, [tick, n]);
  const today = todayStr();
  const has = (v, w) => !w.trim() || String(v || '').toLowerCase().includes(w.trim().toLowerCase());
  const shown = useMemo(() => (rows || []).filter(r => inPeriod(r.createdAt, per) && (st === 'all' || r.status === st) && has(r.code, f.id) && has(r.customerName, f.name) && (!f.phone.trim() || String(r.customerPhone || '').replace(/\D/g, '').includes(f.phone.replace(/\D/g, '')))), [rows, per, st, f]); // eslint-disable-line react-hooks/exhaustive-deps
  // The three money boxes follow the period filter (by booking date) but not the other filters.
  const inP = (rows || []).filter(r => inPeriod(r.createdAt, per));
  const openP = inP.filter(r => ['pending', 'ready'].includes(r.status)), doneP = inP.filter(r => r.status === 'completed');
  const sum = (list, k) => list.reduce((s, r) => s + (r[k] || 0), 0);
  const when = t => t ? new Date(t) : null;
  return (
    <>
      <div className="dpos-bar-tools">
        <PeriodFilter value={per} onChange={setPer} />
        <ExportCsv name="advance-orders" header={['Deposit ID', 'Date', 'Customer', 'Mobile', 'Delivery date', 'Items', 'Total (₹)', 'Paid (₹)', 'Balance (₹)', 'Status']} rows={shown.map(r => [r.code, String(r.createdAt || '').slice(0, 10), r.customerName || '', r.customerPhone || '', r.deliveryDate || '', r.itemsText || r.itemCount, (r.total / 100).toFixed(2), (r.deposit / 100).toFixed(2), (r.balance / 100).toFixed(2), ADV_STATUS[r.status]?.[0] || r.status])} />
      </div>
      <div className="advk">
        <div className="advk-c"><div><span>OUTSTANDING BALANCE</span><b>{rows ? money(sum(openP, 'balance')) : '…'}</b></div><i className="rose"><Ico size={20}><path d="M7 5h10M7 9h10M9 5c4 0 6 2 6 4s-2 4-6 4H7l7 6" /></Ico></i></div>
        <div className="advk-c"><div><span>READY FOR COLLECTION</span><b>{rows ? inP.filter(r => r.status === 'ready').length : '…'}</b></div><i className="blue"><Ico size={20}><path d="M21 8 12 3 3 8v8l9 5 9-5Z" /><path d="M3 8l9 5 9-5M12 13v8" /></Ico></i></div>
        <div className="advk-c"><div><span>COMPLETED DEPOSITS</span><b>{rows ? doneP.length : '…'}</b></div><i className="green"><Ico size={20}><circle cx="12" cy="12" r="8.5" /><path d="m8.5 12.3 2.4 2.4 4.6-5" /></Ico></i></div>
      </div>
      <div className="advs">
        <label>SEARCH DEPOSIT ID<span className="advs-in"><Ico size={16}><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></Ico><input value={f.id} onChange={e => setF({ ...f, id: e.target.value })} placeholder="e.g. DEP-..." /></span></label>
        <label>CUSTOMER NAME<input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder="Search name..." /></label>
        <label>CUSTOMER PHONE<input inputMode="tel" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} placeholder="Search phone..." /></label>
        <label>ORDER STATUS<select value={st} onChange={e => setSt(e.target.value)}><option value="all">All Statuses</option><option value="pending">Pending</option><option value="ready">Ready</option><option value="completed">Billed</option><option value="cancelled">Cancelled</option></select></label>
      </div>
      <Err>{err}</Err>
      <section className="advt">
        {!rows ? <Empty>Loading…</Empty> : !shown.length ? <Empty>No advance orders here. Add items in Billing and press “Save as advance order”.</Empty> : (
          <div className="dpos-tw"><table><thead><tr><th>Deposit ID</th><th>Date &amp; Time</th><th>Customer Name</th><th>Mobile Number</th><th>Total Due</th><th>Delivery</th><th className="r">Status</th></tr></thead>
            <tbody>{shown.map(r => { const open = ['pending', 'ready'].includes(r.status); const late = r.deliveryDate && r.deliveryDate < today && open; const [lab] = ADV_STATUS[r.status]; const t = when(r.createdAt); return (
              <tr key={r.code}>
                <td className="advt-id">{r.code}</td>
                <td><b>{t ? t.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '—'}</b><div className="muted small">{t ? clock(r.createdAt) : ''}</div></td>
                <td><b>{r.customerName || 'Guest'}</b></td>
                <td className="advt-ph">{r.customerPhone || '—'}</td>
                <td className="advt-due"><b>{money(r.total)}</b><small className="ok">Paid {money(r.status === 'completed' ? r.total : r.deposit)}</small>{r.status === 'cancelled' ? <small className="bad">Hand back {money(r.deposit)}</small> : r.status !== 'completed' && <small className="bad">Balance {money(r.balance)}</small>}</td>
                <td>{open ? <input type="date" className={`advt-date ${late ? 'late' : ''}`} value={r.deliveryDate || ''} aria-label={`Delivery date for ${r.code}`} onChange={e => setDue(r, e.target.value)} /> : <span className="muted">{r.deliveryDate ? longDate(r.deliveryDate) : '—'}</span>}</td>
                <td className="r"><div className="advt-st">
                  {open ? <select className={`advt-pill ${r.status}`} value={r.status} aria-label={`Status of ${r.code}`} onChange={e => e.target.value === 'cancelled' ? cancelAdv(r) : e.target.value === 'completed' ? setSel(r.code) : setAdvStatus(r, e.target.value)}><option value="pending">Pending</option><option value="completed">Completed</option><option value="ready">Ready</option>{manager && <option value="cancelled">Cancel order</option>}</select>
                    : <span className={`advt-pill ${r.status}`}>{lab}</span>}
                  <div className="dpos-rowact">
                    {r.customerPhone && <button type="button" className="ra wa" title="Send on WhatsApp" aria-label={`Send ${r.code} on WhatsApp`} onClick={() => openWhatsApp(r.customerPhone, () => advanceMessageFor(r.code)).catch(e => setErr(e.message))}><WaIcon /></button>}
                    <button type="button" className="ra doc" title="Invoice preview" aria-label={`Preview ${r.code}`} onClick={() => r.invoiceNo ? api('/admin/pos/sales/' + encodeURIComponent(r.invoiceNo)).then(x => setInvPv({ invoiceNo: r.invoiceNo, shareToken: (x.sale || x).shareToken })).catch(e => setErr(e.message)) : setAdvInv({ code: r.code })}><DocIcon /></button>
                    <button type="button" className="ra print" title="Print" aria-label={`Print ${r.code}`} onClick={() => setAdvInv({ code: r.code, print: true })}><PrintIco /></button>
                    <button type="button" className="ra eye" title="Quick details" aria-label={`Details of ${r.code}`} onClick={() => setView(r.code)}><EyeIcon /></button>
                    {open && <button type="button" className="ra pay" title="Collect remaining payment" aria-label={`Collect payment for ${r.code}`} onClick={() => setSel(r.code)}><Ico size={18}><path d="M7 5h10M7 9h10M9 5c4 0 6 2 6 4s-2 4-6 4H7l7 6" /></Ico></button>}
                    {manager && open && <button type="button" className="ra del" title="Cancel order" aria-label={`Cancel ${r.code}`} onClick={() => cancelAdv(r)}><Ico size={17}><path d="M4 7h16M10 3h4M6 7l1 13h10l1-13M10 11v6M14 11v6" /></Ico></button>}
                  </div></div></td></tr>) })}</tbody></table></div>)}
      </section>
      {view && <AdvanceQuick code={view} onClose={() => setView(null)} />}
      {invPv && <InvoicePreview row={invPv} onClose={() => setInvPv(null)} />}
      {advInv && <AdvanceInvoice code={advInv.code} autoPrint={advInv.print} onClose={() => setAdvInv(null)} />}
      {sel && <AdvanceDetail code={sel} manager={manager} onClose={() => setSel(null)} onChanged={() => setN(x => x + 1)} onBilled={(sale, invoiceNo) => { setSel(null); setN(x => x + 1); onBilled(sale, invoiceNo) }} />}
    </>
  );
}

// ============================ "Bill generated" window after Complete sale ============================
export function BillDone({ sale, shop, onClose }) {
  const nav = useNavigate(); const [pv, setPv] = useState(null);
  const [ps, setPs] = useState(false);
  const received = sale.paymentMode === 'cash' ? (sale.cashTendered || sale.total) : sale.total;
  const link = invoiceUrl(sale.shareToken);
  const printIco = <Ico size={15}><path d="M7 9V3h10v6M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2" /><rect x="7" y="14" width="10" height="7" rx="1" /></Ico>;
  return (
    <>
      <DoneSheet label="Bill generated" title="Bill Generated" tag={sale.advance ? 'ADVANCE · PAID' : sale.isGst ? 'GST' : 'NON-GST'} code={sale.invoiceNo} onClose={ps || pv ? undefined : onClose}
        headAction={<button type="button" className="dn-new" onClick={onClose}><Icon n="plus" size={14} />New sale</button>}
        stats={statsFor(sale)}
        actions={<>
          <button type="button" className="dn-btn" onClick={() => setPs(true)}>{printIco}Print receipt</button>
          <button type="button" className="dn-btn" onClick={() => setPv({ invoiceNo: sale.invoiceNo, shareToken: sale.shareToken })}><EyeIcon />View</button>
          <a className="dn-btn wa" href={waLink(sale.customerPhone, billMessage(sale, { shop, link }))} target="_blank" rel="noopener noreferrer"><WaIcon />WhatsApp</a>
        </>}>
        <DoneCard title="ITEMS SOLD">{sale.items.map((i, n) => <div key={n} className="dn-item"><span><b>{i.name}</b> <small>× {i.quantity}</small></span><b>{money(i.lineTotal)}</b></div>)}</DoneCard>
        <DoneCard title="BILL SPLIT-UP"><BillSummary bill={sale} /></DoneCard>
      </DoneSheet>
      {pv && <InvoicePreview row={pv} onClose={() => setPv(null)} />}
      {ps && <PrintSettings onClose={() => setPs(false)} onPrint={({ type, paper }) => { setPs(false); window.open(`/invoice/${sale.shareToken}?fmt=${type === 'thermal' ? 'thermal' : 'a4'}&size=${paper}&print=1`, '_blank') }} />}
    </>
  );
}

// ============================ analytics -> Coupons tab: Discount Summary + Promo Campaign Performance ============================
export function CouponPanel({ rep, openInvoice }) {
  const [q, setQ] = useState('');
  if (!rep) return <Empty>Loading…</Empty>;
  const t = q.trim().toLowerCase();
  const list = rep.discountedList.filter(r => !t || [r.invoiceNo, r.customerName, r.customerPhone, r.couponCode, (r.discount / 100).toString(), String(r.discount / 100)].some(v => String(v ?? '').toLowerCase().includes(t)));
  const avg = rep.discountedBills ? Math.round(rep.discounts / rep.discountedBills) : 0;
  return (
    <div className="dpos-cp">
      <section className="dpos-card"><h2>Discount Summary</h2>
        <div className="dpos-cp-stats">
          <div className="dpos-cp-s"><span>TOTAL DISCOUNTS GIVEN <i>%</i></span><b className="acc">{inr(rep.discounts)}</b></div>
          <div className="dpos-cp-s"><span>DISCOUNTED ORDERS</span><b>{rep.discountedBills}</b></div>
          <div className="dpos-cp-s"><span>AVG DISCOUNT PER ORDER</span><b>{inr(avg)}</b></div>
        </div>
      </section>
      <section className="dpos-card">
        <div className="dpos-head" style={{ marginBottom: 12 }}><h2 style={{ marginBottom: 0 }}>Promo Campaign Performance</h2>
          <label className="dpos-search"><Ico size={16}><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></Ico><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Code or mobile…" aria-label="Search discounted orders" /></label></div>
        {!list.length ? <p className="dpos-empty dark">No promotional discounts given in this period.</p> : (
          <div className="dpos-tw"><table><thead><tr><th>Order</th><th>Date</th><th>Customer</th><th>Mobile</th><th>Coupon</th><th className="r">Discount</th><th className="r">Bill total</th></tr></thead>
            <tbody>{list.map(r => (
              <tr key={r.invoiceNo} className="click" tabIndex={0} onClick={() => openInvoice(r.invoiceNo, r)} onKeyDown={e => e.key === 'Enter' && openInvoice(r.invoiceNo, r)}>
                <td className="oid">{r.invoiceNo}</td><td>{longDate(r.billDate)}</td><td>{r.customerName || 'Guest'}</td><td>{r.customerPhone || '—'}</td>
                <td>{r.couponCode ? <span className="dpos-tag solid">{r.couponCode}</span> : <span className="dpos-tag">Manual</span>}</td><td className="r due">{inr(r.discount)}</td><td className="r">{inr(r.total)}</td></tr>))}</tbody></table></div>)}
      </section>
    </div>
  );
}
