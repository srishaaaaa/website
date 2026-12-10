import { useEffect, useState } from 'react';
import ReturnWindow from '../components/ReturnWindow';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useApp } from '../context/App';
import { DEFAULT_LOGO } from '../components/Wordmark';
import PrintSettings, { readPrintPrefs } from '../components/PrintSettings';
import { PrintIcon } from '../components/PrintIcon';
import { CHANNEL, MODE, clock, inWords, longDate, money, num2 } from '../lib/invoiceFormat';
import { brand } from '../config/content';
import { measureSummary } from '../components/MeasureModal';
import { billRows, modeName, returnRows } from '../lib/billSummary';
import { billMessage, returnMessage } from '../lib/waMessage';
import Modal from '../components/Modal';
import '../invoice.css';

const phoneShown = p => { const d = String(p || '').replace(/\D/g, ''); return d.length === 10 ? `+91 ${d}` : p || '' };
const amt = v => v < 0 ? `- ${money(-v)}` : money(v);

// The full A4 / A5 invoice. Also draws the balance invoice of an advance order that is not billed yet
// (an advance has a deposit and no payment mode yet; see advanceAsBill).
// An advance order (not billed yet) in the shape the invoice layouts read.
export const advanceAsBill = a => ({
  ...a, invoiceNo: a.code, billDate: new Date(a.createdAt).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }),
  items: (a.items || []).map(i => ({ name: i.name, variant: { size: i.size, color: i.color, measure: i.measure }, quantity: i.qty, unitPrice: i.price, lineTotal: i.price * i.qty, taxRate: i.taxRate })),
  notes: [`Advance order ${a.code}`, a.deliveryDate && `Delivery ${a.deliveryDate.split('-').reverse().join('-')}`, a.notes].filter(Boolean).join(' · '),
});

// Shared pieces of the sheet (A4 / A5) documents: header with a title badge, billed-to strip and the footer line.
function SheetHead({ shop, title, no, date, mode, showGst, edited }) {
  return (
    <header className="bd-head">
      <div className="bd-brand">
        <div className="bd-name"><img src={shop.logo || DEFAULT_LOGO} alt="" /><h1>{shop.name}</h1></div>
        <p className="bd-addr">{(shop.address || []).join(', ')}</p>
        {shop.phone && <p>Phone: {phoneShown(shop.phone)}</p>}
        {shop.email && <p>Email: {shop.email}</p>}
        {showGst && <p>GSTIN: {shop.gstin}</p>}
      </div>
      <div className="bd-meta">
        <h2>{title}</h2>
        <p className="bd-no">#{no}</p>
        <p>{date}</p>
        <p className="bd-mode">MODE: {mode}</p>
        {edited && <p className="inv-edited">EDITED</p>}
      </div>
    </header>
  );
}
const BilledTo = ({ name, phone, address, shop }) => (
  <section className="bd-bill">
    <div><p className="bd-l">BILLED TO</p><b>{name || 'Walk-in Customer'}</b>{phone && <p>{phoneShown(phone)}</p>}{address && <p>{address}</p>}</div>
    <div className="bd-r"><p className="bd-l">PLACE OF SUPPLY</p><b>{shop.state}</b></div>
  </section>
);
const SheetFoot = ({ shop }) => <footer className="bd-end">© {new Date().getFullYear()} {shop.name} • Powered by {brand.credit}</footer>;
const SumRow = ({ r }) => <div className={`bd-k-${r.kind}`}><span>{r.label}{r.note && <small> {r.note}</small>}</span>{r.value != null && <b>{amt(r.value)}</b>}</div>;
const PayLine = ({ l, v, cls = '' }) => <div className={cls}><span>{l}</span><b>{v}</b></div>;
const variantText = v => v?.size ? ` (${v.size}${v.color && v.color !== 'Default' ? `, ${v.color}` : ''})` : '';

// How a bill was (or will be) paid, shown under the amount in words.
function Paid({ sale, open }) {
  if (sale.status === 'voided') return <PayLine l="VOID — this bill was cancelled" v="" />;
  if (open && sale.status === 'cancelled') return <PayLine l="Deposit to hand back:" v={money(sale.deposit)} />;
  const parts = split => Object.entries(split || {}).filter(([, v]) => v > 0);
  const via = (mode, split) => mode === 'split' ? parts(split).map(([k]) => MODE[k] || k).join(' + ') : (MODE[mode] || mode || '');
  const subs = split => parts(split).length > 1 && parts(split).map(([k, v]) => <PayLine key={k} l={MODE[k] || k} v={money(v)} cls="sub" />);
  if (open) return <>
    <PayLine l="Bill Total:" v={money(sale.total)} />
    <PayLine l="Advance Paid:" v={money(sale.deposit)} />
    <PayLine l="Advance Paid Via:" v={via(sale.depositMode, sale.depositSplit)} />{subs(sale.depositSplit)}
    <PayLine l="Balance Due:" v={money(sale.total - sale.deposit)} cls="due" />
    {sale.deliveryDate && <PayLine l="Delivery Date:" v={longDate(sale.deliveryDate)} />}
  </>;
  const a = sale.advance;
  if (a) return <>
    <PayLine l={`Advance Paid (${via(null, a.depositSplit) || parts(a.depositSplit).map(([k]) => MODE[k] || k).join(' + ')}):`} v={money(a.deposit)} />{subs(a.depositSplit)}
    <PayLine l={`Balance Paid (${parts(a.balanceSplit).map(([k]) => MODE[k] || k).join(' + ')}):`} v={money(a.balance)} />{subs(a.balanceSplit)}
    {a.balanceChange > 0 && <><PayLine l="Cash received" v={money(a.balanceCashGiven)} cls="sub" /><PayLine l="Amount returned" v={money(a.balanceChange)} cls="sub" /></>}
    <PayLine l="Amount Paid:" v={money(a.deposit + a.balance)} />
    <PayLine l="Balance Due:" v={money(0)} cls="ok" />
  </>;
  const split = { cash: sale.payCash, upi: sale.payUpi, card: sale.payCard };
  return <>
    <PayLine l="Paid Via:" v={via(sale.paymentMode, split)} />{sale.paymentMode === 'split' && subs(split)}
    {sale.paymentMode === 'cash' && sale.cashTendered > sale.total && <><PayLine l="Cash received" v={money(sale.cashTendered)} cls="sub" /><PayLine l="Amount returned" v={money(sale.change || sale.cashTendered - sale.total)} cls="sub" /></>}
    <PayLine l="Amount Paid:" v={money(sale.total)} />
    <PayLine l="Balance Due:" v={money(0)} cls="ok" />
  </>;
}

export function A4Doc({ sale, shop }) {
  const open = 'deposit' in sale && !('paymentMode' in sale);
  const showGst = shop.gstin && shop.showGst?.[sale.channel];
  const terms = String(shop.terms || '').split('\n').map(t => t.trim()).filter(Boolean);
  // GST columns and the GST-by-rate table (GST bills only)
  const gst = !!sale.isGst && sale.tax > 0;
  const rateOf = i => sale.gstRate ?? i.taxRate ?? 0;
  const gstTable = gst ? Object.values(sale.items.reduce((m, i) => {
    const r = rateOf(i), base = (i.lineTotal || 0) - (i.discount || 0); const g = m[r] ??= { rate: r, taxable: 0, tax: 0 };
    g.taxable += base; g.tax += i.tax ?? Math.round(base * r / 100); return m;
  }, {})).filter(g => g.rate > 0).sort((a, b) => a.rate - b.rate).map(g => { const c = Math.floor(g.tax / 2); return { ...g, cgst: c, sgst: g.tax - c } }) : [];
  const rows = billRows(sale);
  const t = rows.findIndex(r => r.kind === 'total');
  const after = rows.filter(r => /^(Less: returned|NET AFTER)/.test(r.label));
  const mode = sale.status === 'voided' ? 'VOID' : open ? (sale.status === 'cancelled' ? 'ADVANCE CANCELLED' : 'ADVANCE') : sale.advance ? 'ADVANCE + BALANCE' : (MODE[sale.paymentMode] || sale.paymentMode || '').toUpperCase();
  return (
    <article className="bill-doc">
      {sale.status === 'voided' && <div className="inv-void" aria-hidden="true">VOID</div>}
      <SheetHead shop={shop} title={open ? 'ADVANCE RECEIPT' : sale.isGst ? 'TAX INVOICE' : 'INVOICE'} no={sale.invoiceNo} date={longDate(sale.billDate)} mode={mode} showGst={showGst} edited={sale.editedAt} />
      {sale.returns?.length > 0 && <div className="inv-retbanner" role="note"><b>{sale.items.every(i => (i.returnedQty || 0) >= i.quantity) ? 'RETURNED: every item on this bill has been returned' : 'PARTLY RETURNED: some items on this bill have been returned'}</b>
        <span>{sale.returns.map(r => <a key={r.returnNo} href={`/invoice/${r.shareToken}`}>{r.returnNo} · {money(r.total)}</a>)}</span></div>}
      <BilledTo name={sale.customerName} phone={sale.customerPhone} address={sale.customerAddress} shop={shop} />
      <table className="bd-items">
        <thead><tr><th>#</th><th>ITEM DESCRIPTION</th>{shop.hsn && <th className="c">HSN</th>}{gst && <th className="c">GST %</th>}{gst && <th className="r">MRP (₹)</th>}<th className="c">QTY</th><th className="r">RATE (₹)</th><th className="r">TOTAL (₹)</th></tr></thead>
        <tbody>{sale.items.map((i, n) => (
          <tr key={n}><td className="n">{n + 1}</td>
            <td className="d">{i.name}{variantText(i.variant)}{i.variant?.measure && <span className="inv-msr">{measureSummary(i.variant.measure)}</span>}</td>
            {shop.hsn && <td className="c" data-l="HSN">{shop.hsn}</td>}{gst && <td className="c" data-l="GST">{rateOf(i)}%</td>}{gst && <td className="r m" data-l="MRP">{money(Math.round(sale.taxInclusive ? ((i.lineTotal || 0) + (i.tax || 0)) / i.quantity : i.unitPrice * (100 + rateOf(i)) / 100))}</td>}<td className="c" data-l="QTY">{i.quantity}{i.returnedQty > 0 && <small className="inv-ret">returned {i.returnedQty}</small>}</td><td className="r m" data-l="RATE">{money(i.unitPrice)}</td><td className="r m b" data-l="TOTAL">{money(i.lineTotal)}</td></tr>))}</tbody>
      </table>
      {gst && gstTable.length > 0 && (
        <table className="bd-gst">
          <thead><tr><th>GST RATE</th><th className="r">TAXABLE VALUE</th><th className="r">CGST</th><th className="r">SGST</th><th className="r">TOTAL TAX</th></tr></thead>
          <tbody>{gstTable.map(g => <tr key={g.rate}><td>{g.rate}%</td><td className="r">{money(g.taxable)}</td><td className="r">{money(g.cgst)} <small>@{g.rate / 2}%</small></td><td className="r">{money(g.sgst)} <small>@{g.rate / 2}%</small></td><td className="r">{money(g.cgst + g.sgst)}</td></tr>)}</tbody>
        </table>)}
      <section className="bd-foot">
        <div className="bd-left">
          <p className="bd-l">AMOUNT IN WORDS</p>
          <p className="bd-wd">{inWords(sale.total)}</p>
          <div className="bd-pay"><Paid sale={sale} open={open} /></div>
          {(terms.length > 0 || sale.notes) && <div className="bd-terms"><b>Terms &amp; Notes:</b>{terms.map((x, i) => <p key={i}>• {x}</p>)}{sale.notes && <p>• {sale.notes}</p>}</div>}
        </div>
        <div className="bd-sum">
          {rows.slice(0, t).map((r, n) => <SumRow key={n} r={r} />)}
          {!gst && <div className="bd-k-muted"><span>GST</span><b>Non-GST bill</b></div>}
          <div className="bd-total"><span>TOTAL</span><b>{money(rows[t].value)}</b></div>
          {after.map((r, n) => <SumRow key={n} r={r} />)}
        </div>
      </section>
      <SheetFoot shop={shop} />
    </article>
  );
}

// Advance receipt on a thermal roll: bill details, an Item / Qty / Rate / Amount table, the total between double rules, then what was paid.
function AdvanceThermal({ sale, shop, paper }) {
  const showGst = shop.gstin && shop.showGst?.[sale.channel];
  const row = (l, v, cls = '') => <div className={`inv-tr ${cls}`}><span>{l}</span><span>{v}</span></div>;
  const rows = billRows(sale);
  const extras = rows.slice(0, rows.findIndex(r => r.kind === 'total')).filter(r => r.value != null && !/^sub ?total/i.test(r.label));
  const qty = sale.items.reduce((n, i) => n + i.quantity, 0);
  const via = sale.depositMode === 'split' ? Object.entries(sale.depositSplit || {}).filter(([, v]) => v > 0).map(([k, v]) => `${MODE[k] || k} ${num2(v)}`).join(' + ') : (MODE[sale.depositMode] || sale.depositMode);
  return (
    <article className={`inv-th adv w${paper}`}>
      <h1>{shop.name}</h1>
      <p className="c">{(shop.address || []).join(', ')}</p>
      {shop.phone && <p className="c">Ph: {phoneShown(shop.phone)}</p>}
      {shop.email && <p className="c">{shop.email}</p>}
      {showGst && <p className="c">GSTIN: {shop.gstin}</p>}
      <hr />
      <p className="c title">ADVANCE RECEIPT</p>
      <hr />
      <p>Bill No: {sale.invoiceNo}</p>
      {row(`Date: ${longDate(sale.billDate)}`, clock(sale.createdAt))}
      <p>Name: {sale.customerName || 'Walk-in'}{sale.customerPhone ? ` · ${sale.customerPhone}` : ''}</p>
      <hr />
      <table className="inv-tt"><thead><tr><th>Item</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead>
        <tbody>{sale.items.map((i, n) => <tr key={n}><td>{i.name}{i.variant?.size ? ` (${i.variant.size})` : ''}</td><td>{i.quantity}</td><td>{num2(i.unitPrice)}</td><td>{num2(i.lineTotal)}</td></tr>)}</tbody></table>
      <hr />
      {row(`Items: ${sale.items.length}   Qty: ${qty}`, money(sale.items.reduce((n, i) => n + i.lineTotal, 0)))}
      {extras.map((r, n) => <div key={n}>{row(r.label, r.value < 0 ? `- ${num2(-r.value)}` : num2(r.value))}</div>)}
      <hr className="dbl" />
      {row('TOTAL', money(sale.total), 'tot')}
      <hr className="dbl" />
      {row('Advance Paid:', money(sale.deposit), 'b')}
      {via && row('Advance Paid Via:', via)}
      {row('Balance Due:', money(sale.total - sale.deposit), 'b')}
      {sale.deliveryDate && row('Delivery Date:', longDate(sale.deliveryDate))}
      <hr />
      <p className="c b">thank you — come again</p>
      <p className="c">* * *</p>
    </article>
  );
}

// The thermal roll receipt (58 or 80 mm).
export function Thermal({ sale, shop, paper }) {
  if ('deposit' in sale && !('paymentMode' in sale) && sale.status !== 'cancelled') return <AdvanceThermal sale={sale} shop={shop} paper={paper} />;
  const showGst = shop.gstin && shop.showGst?.[sale.channel];
  const row = (l, v, cls = '') => <div className={`inv-tr ${cls}`}><span>{l}</span><span>{v}</span></div>;
  return (
    <article className={`inv-th w${paper}`}>
      {sale.status === 'voided' && <p className="inv-th-void">*** VOID ***</p>}
      <h1>{shop.name}</h1>
      <p className="c">{(shop.address || []).join(', ')}</p>
      {shop.phone && <p className="c">Ph: {phoneShown(shop.phone)}</p>}
      {showGst && <p className="c">GSTIN: {shop.gstin}</p>}
      <hr />
      {row('INVOICE', `#${sale.invoiceNo}`, 'b')}
      {row('Date:', `${longDate(sale.billDate)} ${clock(sale.createdAt)}`)}
      {row('Customer:', sale.customerName || 'Guest', 'cb')}
      <hr />
      <div className="inv-tr b"><span>Item / Qty x Rate</span><span>Amount</span></div>
      <hr className="soft" />
      {sale.items.map((i, n) => (
        <div key={n} className="inv-ti"><p>{i.name}{i.variant?.size ? ` (${i.variant.size})` : ''}</p>{row(`${i.quantity} x ${num2(i.unitPrice)}`, num2(i.lineTotal))}</div>))}
      <hr />
      {billRows(sale).map((r, n) => {
        if (r.kind === 'total') return <div key={n}><hr className="dbl" />{row('TOTAL', money(r.value), 'tot')}<hr className="dbl" /></div>;
        // short labels, with any date on its own small line, so the amounts stay in one straight column
        const [label, when] = r.label.replace('Manual discount', 'Discount').replace('Coupon discount', 'Coupon').replace('Final Balance Paid', 'Balance Paid').replace('Remaining Balance (Fully Settled)', 'Balance Due').split(/ · (?=\d{2} )/);
        return <div key={n}>{row(label, r.value == null ? '' : r.value < 0 ? `- ${num2(-r.value)}` : num2(r.value), r.kind === 'paysub' ? 'ind' : r.kind === 'pay' || r.kind === 'strong' ? 'b' : '')}{when && <p className="inv-when">{when}</p>}</div>;
      })}
      <hr className="soft" />
      <p className="c words">{inWords(sale.total).toUpperCase()}</p>
      <p className="c thanks">Thank you for your business!</p>
    </article>
  );
}

// The credit note for a return: what came back, what the customer kept, and the refund. Same layout as the invoice.
function ReturnDoc({ ret, shop }) {
  const rows = returnRows(ret);
  const t = rows.findIndex(r => r.kind === 'total');
  const split = [['cash', ret.refundCash], ['upi', ret.refundUpi], ['card', ret.refundCard]].filter(([, v]) => v > 0);
  const items = (list, kept) => (
    <table className="bd-items">
      <thead><tr><th>#</th><th>ITEM DESCRIPTION</th><th className="c">QTY</th><th className="r">RATE (₹)</th><th className="r">TOTAL (₹)</th></tr></thead>
      <tbody>{list.map((i, n) => <tr key={n}><td className="n">{n + 1}</td><td className="d">{i.name}{variantText(i.variant)}</td><td className="c" data-l="QTY">{i.qty} of {i.sold}</td><td className="r m" data-l="RATE">{money(i.unitPrice)}</td><td className="r m b" data-l="TOTAL">{kept ? '—' : money(i.amount)}</td></tr>)}</tbody>
    </table>);
  return (
    <article className="bill-doc">
      <div className="inv-retbanner" role="note"><b>RETURN INVOICE for bill #{ret.invoiceNo}</b>{ret.origToken && <span><a href={`/invoice/${ret.origToken}`}>View the original bill #{ret.invoiceNo}</a>{ret.otherReturns?.map(o => <i key={o.returnNo}> · {o.returnNo}</i>)}</span>}</div>
      <SheetHead shop={shop} title="RETURN INVOICE" no={ret.returnNo} date={longDate(String(ret.createdAt).slice(0, 10))} mode={(MODE[ret.refundMode] || ret.refundMode || 'cash').toUpperCase()} />
      <BilledTo name={ret.customerName} phone={ret.customerPhone} shop={shop} />
      <p className="bd-l bd-sec">ITEMS RETURNED</p>
      {items(ret.returned)}
      <p className="bd-l bd-sec">ITEMS NOT RETURNED (KEPT BY THE CUSTOMER)</p>
      {ret.kept.length ? items(ret.kept, true) : <p className="bd-none">Nothing — every item on invoice #{ret.invoiceNo} has now been returned.</p>}
      <section className="bd-foot">
        <div className="bd-left">
          <p className="bd-l">REFUND IN WORDS</p>
          <p className="bd-wd">{inWords(ret.total)}</p>
          <div className="bd-pay">
            <PayLine l="Original Bill:" v={`#${ret.invoiceNo} · ${longDate(ret.billDate)}`} />
            <PayLine l="Refund Via:" v={ret.refundMode === 'split' ? split.map(([k]) => MODE[k] || k).join(' + ') : (MODE[ret.refundMode] || ret.refundMode || 'Cash')} />
            {ret.refundMode === 'split' && split.map(([k, v]) => <PayLine key={k} l={MODE[k] || k} v={money(v)} cls="sub" />)}
            <PayLine l="Amount Refunded:" v={money(ret.total)} cls="ok" />
          </div>
          <div className="bd-terms"><b>Terms &amp; Notes:</b>
            {ret.reason && <p>• Reason: {ret.reason}</p>}
            {ret.approvedBy && <p>• Refund approved by {ret.approvedBy}</p>}
            <p>• {ret.deliveryFee > 0 ? `Delivery charge of ${money(ret.deliveryFee)} is not refunded.` : 'Delivery charges are not refunded on returns or exchanges.'}</p>
            {ret.otherReturns?.map(r => <p key={r.returnNo}>• Also returned: {r.returnNo} · {money(r.total)}</p>)}
          </div>
        </div>
        <div className="bd-sum">
          {rows.slice(0, t).map((r, n) => <SumRow key={n} r={r} />)}
          <div className="bd-total"><span>{rows[t].label}</span><b>{money(rows[t].value)}</b></div>
        </div>
      </section>
      <SheetFoot shop={shop} />
    </article>
  );
}

// The return (credit note) on a thermal roll.
function ReturnThermal({ ret, shop, paper }) {
  const row = (l, v, cls = '') => <div className={`inv-tr ${cls}`}><span>{l}</span><span>{v}</span></div>;
  return (
    <article className={`inv-th w${paper}`}>
      <h1>{shop.name}</h1>
      <p className="c">{(shop.address || []).join(', ')}</p>
      {shop.phone && <p className="c">Ph: {phoneShown(shop.phone)}</p>}
      <hr />
      {row('RETURN INVOICE', `#${ret.returnNo}`, 'b')}
      {row('Date:', `${longDate(String(ret.createdAt).slice(0, 10))} ${clock(ret.createdAt)}`)}
      {row('Against bill:', `#${ret.invoiceNo}`)}
      {row('Customer:', ret.customerName || 'Guest', 'cb')}
      <hr />
      <div className="inv-tr b"><span>Returned</span><span className="q">Qty</span><span>Amt</span></div>
      <hr className="soft" />
      {ret.returned.map((i, n) => <div key={n} className="inv-ti"><div className="inv-tr"><span className="nm">{i.name}</span><span className="q">{i.qty}</span><span>{num2(i.amount)}</span></div><hr className="soft" /></div>)}
      {returnRows(ret).map((r, n) => r.kind === 'total'
        ? <div key={n}><hr />{row(`${r.label}:`, money(r.value), 'tot')}<hr /></div>
        : <div key={n}>{row(r.kind === 'paysub' ? `  ${r.label}` : r.label, r.value == null ? '' : r.value < 0 ? `- ${num2(-r.value)}` : num2(r.value), r.kind === 'paysub' || r.kind === 'muted' ? 'sub' : r.kind === 'pay' || r.kind === 'strong' ? 'b' : '')}</div>)}
      {ret.reason && <p className="c words">Reason: {ret.reason}</p>}
      <p className="c words">{inWords(ret.total).toUpperCase()}</p>
      <p className="c thanks">Credit note against invoice #{ret.invoiceNo}</p>
    </article>
  );
}

export const PAGE = { a4: 'A4; margin: 10mm', a5: 'A5; margin: 8mm', 80: '80mm auto; margin: 2mm', 58: '58mm auto; margin: 2mm' };
// A4 / A5 print the invoice exactly as it looks on screen (860 px wide), scaled down to the printable width.
export const FIT = { a4: 190 / 860, a5: 132 / 860 };
export const SHEET_CSS = z => `@media print { .bill-doc { width: 860px !important; max-width: none !important; padding: 40px 44px 34px !important; border: 0 !important; border-radius: 0 !important; box-shadow: none !important; zoom: ${(z * 96 / 25.4).toFixed(4)} } }`;

export default function InvoicePage() {
  const { token } = useParams(); const [qs] = useSearchParams(); const { user } = useApp();
  const [d, setD] = useState(null); const [err, setErr] = useState(); const [copied, setCopied] = useState(false); const [ps, setPs] = useState(false); const [busy, setBusy] = useState(false); const [ret, setRet] = useState(false); const nav = useNavigate();
  const wantsThermal = qs.get('fmt') === 'thermal';
  const [fmt, setFmt] = useState(wantsThermal ? 'thermal' : 'a4');
  const [paper, setPaper] = useState(qs.get('size') || (wantsThermal ? readPrintPrefs().paper : 'a4'));
  const load = () => api('/invoice/' + encodeURIComponent(token)).then(setD).catch(e => setErr(e.message));
  useEffect(() => { load() }, [token]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { // the paper the browser prints on
    let el = document.getElementById('inv-page-size'); if (!el) { el = document.createElement('style'); el.id = 'inv-page-size'; document.head.appendChild(el) }
    el.textContent = `@page { size: ${PAGE[paper] || PAGE.a4} }` + (FIT[paper] || !PAGE[paper] ? SHEET_CSS(FIT[paper] || FIT.a4) : '');
  }, [paper]);
  useEffect(() => { if (d && qs.get('print') === '1') { if (!qs.get('size')) { setPs(true); return } const t = setTimeout(() => window.print(), 700); return () => clearTimeout(t) } }, [d]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { // Ctrl+P / Cmd+P asks the paper first too
    const k = e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p' && window.self === window.top) { e.preventDefault(); setPs(true) } };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, []);
  useEffect(() => { document.title = d ? (d.kind === 'return' ? `Return ${d.ret.returnNo} · ${d.shop.name}` : `Invoice ${d.sale.invoiceNo} · ${d.shop.name}`) : 'Invoice' }, [d]);

  if (err) return <div className="inv-page"><p className="inv-err">{err}</p></div>;
  if (!d) return <div className="inv-page"><p className="inv-err" style={{ visibility: 'hidden' }}>Loading invoice…</p></div>;
  const { shop } = d;
  if (d.kind === 'return') return (
    <div className="inv-page">
      {window.self === window.top && !!user && ['owner', 'admin', 'cashier'].includes(user.role) && <div className="inv-bar"><Link className="inv-btn" to={`/invoice/${d.ret.invoiceNo ? '' : ''}`} onClick={e => { e.preventDefault(); history.back() }}>← Back</Link><span className="inv-grow" />{d.ret.customerPhone && <a className="inv-btn" href={`https://api.whatsapp.com/send?phone=${String(d.ret.customerPhone).replace(/\D/g, '').slice(-10).replace(/^(\d{10})$/, '91$1')}&text=${encodeURIComponent(returnMessage(d.ret, { shop, link: `${location.origin}/invoice/${token}` }))}`} target="_blank" rel="noopener noreferrer">Share WhatsApp</a>}<button className="inv-btn dark" onClick={() => setPs(true)}><PrintIcon size={15} /> Print</button></div>}
      {fmt === 'thermal' ? <ReturnThermal ret={d.ret} shop={shop} paper={paper} /> : <ReturnDoc ret={d.ret} shop={shop} />}
      {ps && <PrintSettings onClose={() => setPs(false)} onPrint={({ type, paper: p }) => { setFmt(type === 'thermal' ? 'thermal' : 'a4'); setPaper(p); setPs(false); setTimeout(() => window.print(), 350) }} />}
    </div>
  );
  const { sale } = d;
  const staff = !!user && ['owner', 'admin', 'cashier'].includes(user.role), manager = !!user && ['owner', 'admin'].includes(user.role);
  const link = `${location.origin}/invoice/${token}`;
  const digits = String(sale.customerPhone || '').replace(/\D/g, '').slice(-10);
  const wa = `https://api.whatsapp.com/send?phone=${digits.length === 10 ? '91' + digits : ''}&text=${encodeURIComponent(billMessage(sale, { shop, link }))}`;
  const copy = async () => { try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1800) } catch { window.prompt('Copy this link', link) } };
  const printNow = ({ type, paper: p }) => { setFmt(type === 'thermal' ? 'thermal' : 'a4'); setPaper(p); setPs(false); setTimeout(() => window.print(), 350) };
  const voidIt = async () => {
    const reason = window.prompt('Reason for voiding this invoice? Stock will be returned.'); if (!reason) return;
    setBusy(true);
    try { await api(`/admin/pos/sales/${encodeURIComponent(sale.invoiceNo)}/void`, { method: 'POST', body: { reason } }); await load() } catch (e) { window.alert(e.message) } finally { setBusy(false) }
  };
  return (
    <div className="inv-page">
      {window.self === window.top && staff && <div className="inv-bar">
        {staff ? <Link className="inv-btn" to="/admin/billing/orders">← Return to POS</Link> : <Link className="inv-btn" to="/">← {shop.name}</Link>}
        <span className="inv-grow" />
        <a className="inv-btn" href={wa} target="_blank" rel="noopener noreferrer">Share WhatsApp</a>
        <button className="inv-btn" onClick={copy}>{copied ? 'Link copied ✓' : 'Copy Link'}</button>
        {manager && sale.status === 'completed' && sale.items.some(i => i.quantity > (i.returnedQty || 0)) && <button className="inv-btn" onClick={() => setRet(true)}>↩ Return items</button>}
        {manager && sale.status === 'completed' && !(sale.returns?.length) && <button className="inv-btn bad" onClick={voidIt} disabled={busy}>Void</button>}
        <button className="inv-btn dark" onClick={() => setPs(true)}><PrintIcon size={15} /> Print</button>
      </div>}
      {fmt === 'thermal' ? <Thermal sale={sale} shop={shop} paper={paper} /> : <A4Doc sale={sale} shop={shop} />}
      {ret && <ReturnWindow invoiceNo={sale.invoiceNo} onClose={() => setRet(false)} onDone={r => { setRet(false); nav('/invoice/' + r.shareToken) }} />}
      {ps && <PrintSettings onClose={() => setPs(false)} onPrint={printNow} />}
    </div>
  );
}
