import { useEffect, useState } from 'react';
import { gstRows, PAY_L } from './billSummary';
import { money } from './invoiceFormat';

// WhatsApp messages for bills, advance orders, measurement orders, online orders and returns, all in one layout:
// shop header → greeting → invoice no and date → numbered items → bill calculation (subtotal, discount, GST with CGST / SGST,
// delivery) → total → payment details (mode, split amounts, cash received, change, deposit and balance) → invoice link → shop contact.
const LINE = '━━━━━━━━━━━━━━';
const SUB = '      ↳ ';
const IST = { timeZone: 'Asia/Kolkata' };
const MODE_L = { cash: 'Cash', upi: 'QR / GPay', card: 'Card', split: 'Split' };
const MODE_E = { cash: '💵', upi: '📱', card: '💳', split: '🔀' };
const day = t => new Date(t).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', ...IST });
const time = t => new Date(t).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, ...IST }).toLowerCase();
const istDay = t => new Date(t).toLocaleDateString('en-CA', IST);
// The bill date with the time it was made; a back-dated bill shows its date only.
function stamp(billDate, createdAt) {
  if (billDate && /^\d{4}-\d{2}-\d{2}$/.test(billDate) && (!createdAt || istDay(createdAt) !== billDate)) return day(billDate + 'T12:00:00+05:30');
  const t = createdAt || billDate;
  return t ? `${day(t)}, ${time(t)}` : '';
}
const shortDay = t => t ? day(/^\d{4}-\d{2}-\d{2}$/.test(t) ? t + 'T12:00:00+05:30' : t) : '';
const pct = r => `${Number.isInteger(r) ? r : +r.toFixed(2)}%`;
const variantText = (size, color) => { const v = [size, color && color !== 'Default' ? color : ''].filter(Boolean).join(', '); return v ? ` (${v})` : '' };
const itemLine = (n, name, size, color, qty, rate, amount) => `${n}. ${name}${variantText(size, color)} × ${qty} @ ${money(rate)} = ${money(amount)}`;
const splitOf = s => PAY_L.filter(([k]) => s?.[k] > 0);
const howPaid = s => { const m = splitOf(s); return m.length > 1 ? 'split' : m[0]?.[0] || '' };
const splitLines = s => splitOf(s).length > 1 ? splitOf(s).map(([k, l]) => `${SUB}${l}: ${money(s[k])}`) : [];

function header(shopName) { return [`✨ *${shopName}* ✨`, ''] }
function footer(shop, shopName) {
  const addr = Array.isArray(shop?.address) ? shop.address.join(', ') : shop?.address || '';
  return [`🙏 Thank you for shopping with *${shopName}*!`, ...(shop?.phone ? [`📞 ${shop.phone}`] : []), ...(addr ? [`📍 ${addr}`] : [])];
}
const copyBlock = (link, what) => link ? [`📄 *Your ${what} Copy*`, `👉 ${link}`, '(open to view, download as PDF or print)', ''] : [];

// GST with its CGST / SGST halves, one block per rate.
function gstLines(b, reversed = false) {
  const rows = gstRows(b).filter(r => !r.label.startsWith('Total GST'));
  const word = reversed ? 'GST Reversed' : 'GST';
  const out = [];
  for (let n = 0; n < rows.length; n += 2) {
    const c = rows[n], s = rows[n + 1];
    const half = parseFloat(c.label.match(/\(([\d.]+)%\)/)?.[1]);
    const rate = Number.isFinite(half) ? half * 2 : null;
    const tot = c.value + (s?.value || 0);
    out.push(`🧾 ${word}${rate ? ` @ ${pct(rate)}` : ''}: ${money(tot)}`,
      `${SUB}CGST${rate ? ` @ ${pct(rate / 2)}` : ''}: ${money(c.value)}`,
      ...(s ? [`${SUB}SGST${rate ? ` @ ${pct(rate / 2)}` : ''}: ${money(s.value)}`] : []));
  }
  return out;
}

function discountLine(b, reversed = false) {
  if (!(b.discount > 0)) return [];
  const base = b.taxInclusive && b.isGst ? (b.subtotal || 0) + (b.tax || 0) : b.subtotal || 0;
  const p = b.discountType === 'percent' && b.discountValue ? `${b.discountValue}%` : base > 0 ? `${Number((b.discount * 100 / base).toFixed(2))}%` : '';
  const what = b.couponCode ? `Coupon Discount${reversed ? ' Reversed' : ''} (${[b.couponCode, p].filter(Boolean).join(' · ')})` : `Manual Discount${reversed ? ' Reversed' : ''}${p ? ` (${p})` : ''}`;
  return [`🏷️ ${what}: -${money(b.discount)}`];
}

function calcBlock(b, totalLabel) {
  return ['🧮 *Bill Calculation*', `▫️ Subtotal${b.isGst ? ' (excl. GST)' : ''}: ${money(b.subtotal)}`, ...discountLine(b),
    ...(b.isGst && b.tax > 0 ? gstLines(b) : []),
    ...(b.deliveryFee > 0 ? [`🚚 Delivery Charges: ${money(b.deliveryFee)}`] : []),
    LINE, `💰 *${totalLabel}: ${money(b.total)}*`, LINE, ''];
}

function payBlock(b, sale) {
  const out = ['💳 *Payment Details*'];
  if (b.status === 'voided') return [...out, '❌ *Bill cancelled (void) — nothing collected*', ''];
  if (b.status === 'cancelled') return [...out, '❌ *Advance order cancelled*', `↩️ Deposit to hand back: ${money(b.deposit)}`, ''];
  const a = b.advance ?? sale?.advance ?? null;
  if (a) { // a bill made from an advance order
    const dm = howPaid(a.depositSplit), bm = howPaid(a.balanceSplit);
    out.push(`🪙 Deposit Paid${a.depositAt ? ` (${shortDay(a.depositAt)}${dm ? ' · ' + MODE_L[dm] : ''})` : dm ? ` (${MODE_L[dm]})` : ''}: ${money(a.deposit)}`, ...splitLines(a.depositSplit),
      `${MODE_E[bm] || '💵'} Balance Paid${a.balanceAt ? ` (${shortDay(a.balanceAt)}${bm ? ' · ' + MODE_L[bm] : ''})` : bm ? ` (${MODE_L[bm]})` : ''}: ${money(a.balance)}`, ...splitLines(a.balanceSplit));
    if (a.balanceChange > 0) out.push(`💵 Cash Received: ${money(a.balanceCashGiven)}`, `🔁 Change Returned: ${money(a.balanceChange)}`);
    out.push(`✅ *Paid in Full: ${money(a.deposit + a.balance)}*`, '🎯 Remaining Balance: ₹0.00');
  } else if ('deposit' in b && !('paymentMode' in b)) { // an advance order still waiting for collection
    const dep = b.depositSplit || { [b.depositMode]: b.deposit };
    const m = howPaid(dep);
    out.push(`🪙 Deposit Paid (${shortDay(b.createdAt)}${m ? ' · ' + MODE_L[m] : ''}): ${money(b.deposit)}`, ...splitLines(dep),
      `⏳ *Balance Due: ${money(b.total - b.deposit)}*`, ...(b.deliveryDate ? [`📅 Due Date: ${shortDay(b.deliveryDate)}`] : []));
  } else { // a normal bill
    const split = { cash: b.payCash, upi: b.payUpi, card: b.payCard };
    out.push(`${MODE_E[b.paymentMode] || '💳'} Mode: ${b.paymentMode === 'split' ? `Split (${splitOf(split).map(([, l]) => l).join(' + ')})` : MODE_L[b.paymentMode] || b.paymentMode}`);
    if (b.paymentMode === 'split') out.push(...splitOf(split).map(([k, l]) => `${SUB}${l}: ${money(split[k])}`));
    if (b.cashTendered > 0 && (b.paymentMode === 'cash' || b.paymentMode === 'split')) {
      const due = b.paymentMode === 'cash' ? b.total : b.payCash;
      if (b.cashTendered > due) out.push(`💵 Cash Received: ${money(b.cashTendered)}`, `🔁 Change Returned: ${money(b.change || b.cashTendered - due)}`);
    }
    out.push(`✅ *Paid in Full: ${money(b.total)}*`);
  }
  if (b.returns?.length) {
    out.push('', '↩️ *Returns on this bill*', ...b.returns.map(r => `${SUB}${r.returnNo}: -${money(r.total)}`),
      `✅ *Net After Returns: ${money(b.total - b.returns.reduce((s, r) => s + r.total, 0))}*`);
  }
  return [...out, ''];
}

// A bill (sale from the API), or an advance order that is not billed yet. `sale` is the bill an advance order turned into, when
// there is one; `note` is an extra line under the greeting (e.g. an online order's status).
export function billMessage(b, { shop, link, sale, note } = {}) {
  const name = b.customerName?.trim();
  const shopName = shop?.name || 'DHANYAS BOUTIQUE';
  const isAdvance = 'deposit' in b && !('paymentMode' in b);
  const items = (b.items || []).map((i, n) => i.variant !== undefined || i.quantity != null
    ? itemLine(n + 1, i.name, i.variant?.size, i.variant?.color, i.quantity, i.unitPrice ?? Math.round(i.lineTotal / (i.quantity || 1)), i.lineTotal)
    : itemLine(n + 1, i.name, i.size, i.color, i.qty, i.price, i.price * i.qty));
  const measured = (b.items || []).some(i => i.variant?.measure || i.measure);
  return [
    ...header(shopName),
    `Hi${name ? ' ' + name : ''} 👋`,
    isAdvance ? 'Thank you for your advance order! Here are your booking details 😊'
      : `Thank you for your purchase! Here is your ${b.isGst ? 'GST invoice' : 'invoice'} 😊`,
    ...(note ? [note] : []),
    ...(measured ? ['✂️ Includes stitching with your measurements'] : []),
    '',
    isAdvance ? `🧾 *Advance Order No:* ${b.code}` : `🧾 *${b.isGst ? 'Tax Invoice' : 'Invoice'} No:* ${b.invoiceNo}`,
    `📅 *Date:* ${stamp(b.billDate, b.createdAt)}`, '',
    `🛍️ *Items ${isAdvance ? 'Ordered' : 'Purchased'}*`, ...items, '',
    ...calcBlock(b, isAdvance ? 'Order Total' : 'Total Amount'),
    ...payBlock(b, sale),
    ...copyBlock(link, isAdvance ? 'Order' : 'Invoice'),
    ...(isAdvance && b.status !== 'cancelled' ? ['🔔 We will let you know as soon as your order is ready.', ''] : []),
    ...footer(shop, shopName),
  ].join('\n');
}

// A return invoice (credit note).
export function returnMessage(ret, { shop, link } = {}) {
  const name = ret.customerName?.trim();
  const shopName = shop?.name || 'DHANYAS BOUTIQUE';
  const split = { cash: ret.refundCash, upi: ret.refundUpi, card: ret.refundCard };
  const rm = ret.refundMode || 'cash';
  const gst = ret.isGst && ret.tax > 0
    ? gstLines({ isGst: true, tax: ret.tax, gstRate: ret.gstRate ?? null, items: (ret.returned || []).map(i => ({ lineTotal: i.amount, taxRate: i.taxRate })) }, true) : [];
  return [
    ...header(shopName),
    `Hi${name ? ' ' + name : ''} 👋`, 'Your return has been processed. Here is your return invoice 😊', '',
    `🧾 *Return Invoice No:* ${ret.returnNo}`, `📄 *Against Invoice:* ${ret.invoiceNo}`, `📅 *Date:* ${stamp(null, ret.createdAt)}`,
    ...(ret.reason ? [`📝 *Reason:* ${ret.reason}`] : []), '',
    '🛍️ *Items Returned*', ...(ret.returned || []).map((i, n) => itemLine(n + 1, i.name, i.variant?.size, i.variant?.color, i.qty, Math.round(i.amount / (i.qty || 1)), i.amount)), '',
    '🧮 *Refund Calculation*', `▫️ Returned Items Value${ret.isGst ? ' (excl. GST)' : ''}: ${money(ret.subtotal)}`, ...discountLine(ret, true), ...gst,
    LINE, `💰 *Refund Amount: ${money(ret.total)}*`, LINE, '',
    '💳 *Refund Details*',
    `${MODE_E[rm] || '💵'} Mode: ${rm === 'split' ? `Split (${splitOf(split).map(([, l]) => l).join(' + ')})` : MODE_L[rm] || rm}`,
    ...(rm === 'split' ? splitOf(split).map(([k, l]) => `${SUB}${l}: ${money(split[k])}`) : []),
    `✅ *Refunded: ${money(ret.total)}*`,
    ...(ret.deliveryFee > 0 ? [`🚚 Delivery charge of ${money(ret.deliveryFee)} is not refunded`] : []), '',
    ...copyBlock(link, 'Return Invoice'),
    ...footer(shop, shopName),
  ].join('\n');
}

// Any other message (coupon, enquiry reply, order update) in the same frame: shop header, greeting, the lines, shop contact.
export function shortMessage(shop, name, lines) {
  const shopName = shop?.name || 'DHANYAS BOUTIQUE';
  return [...header(shopName), `Hi${name?.trim() ? ' ' + name.trim() : ''} 👋`, ...lines, '', ...footer(shop, shopName)].join('\n');
}

// A message the shop wrote itself (e.g. the birthday offer, which has its own greeting): only the shop header and the contact
// lines are added; the phone is left out when the text already has it.
export function wrapMessage(shop, text) {
  const shopName = shop?.name || 'DHANYAS BOUTIQUE';
  const body = String(text || '').trim();
  const foot = footer(shop, shopName).filter(l => !(l.startsWith('📞') && shop?.phone && body.includes(shop.phone)));
  return [...header(shopName), body, '', ...foot].join('\n');
}

// Shop details for a page that builds WhatsApp links (null until loaded).
export function useShop() {
  const [shop, setShop] = useState(null);
  useEffect(() => { let on = true; loadShop().then(s => on && setShop(s)).catch(() => {}); return () => { on = false } }, []);
  return shop;
}

// Opens WhatsApp for a message that has to be loaded first. The tab is opened straight away (so the browser does not block it)
// and pointed at WhatsApp when the text is ready.
export async function openWhatsApp(phone, makeText) {
  const tab = window.open('', '_blank');
  try {
    const text = await makeText();
    const d = String(phone || '').replace(/\D/g, '').slice(-10);
    const url = `https://api.whatsapp.com/send?phone=${d.length === 10 ? '91' + d : ''}&text=${encodeURIComponent(text)}`;
    if (tab) tab.location.href = url; else window.location.href = url;
  } catch (e) { tab?.close(); throw e }
}

// Shop details for messages sent from list rows (loaded once).
let shopP = null;
export const loadShop = () => (shopP ??= import('./api').then(m => m.api('/admin/pos/shop')).catch(e => { shopP = null; throw e }));
const invoiceLink = token => token ? `${location.origin}/invoice/${token}` : '';
// A bill by its number, ready to send.
export async function billMessageFor(invoiceNo, { note } = {}) {
  const { api } = await import('./api');
  const [d, shop] = await Promise.all([api('/admin/pos/sales/' + encodeURIComponent(invoiceNo)), loadShop()]);
  const s = d.sale || d;
  return billMessage(s, { shop, link: invoiceLink(s.shareToken), note });
}
// An advance order by its code: once billed, the final invoice; before that, the booking with deposit and balance.
export async function advanceMessageFor(code) {
  const { api } = await import('./api');
  const [a, shop] = await Promise.all([api('/admin/pos/advances/' + encodeURIComponent(code)), loadShop()]);
  if (a.invoiceNo) return billMessageFor(a.invoiceNo);
  return billMessage(a, { shop });
}
