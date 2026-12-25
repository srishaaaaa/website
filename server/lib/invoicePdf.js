import { fileURLToPath } from 'node:url';
import { one } from '../db/index.js';

// The A4 invoice of a WEBSITE order as a PDF file, for the confirmation email. Same layout, wording and figures as the invoice page
// (client/src/pages/InvoicePage.jsx, A4Doc). Money is integer paise.
const asset = f => fileURLToPath(new URL('../assets/' + f, import.meta.url));
const num = p => (p / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const rs = p => '₹' + (p % 100 === 0 ? num(p).replace(/\.00$/, '') : num(p));
export const longDate = d => d ? new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '';
const clock = t => new Date(t).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: true }).toLowerCase();
const phoneShown = p => { const d = String(p || '').replace(/\D/g, ''); return d.length === 10 ? `+91 ${d}` : p || '' };

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const two = n => n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + ONES[n % 10] : '');
const three = n => (n >= 100 ? ONES[Math.floor(n / 100)] + ' Hundred' + (n % 100 ? ' ' : '') : '') + (n % 100 ? two(n % 100) : '');
export function inWords(paise) {
  const r = Math.floor(paise / 100), ps = paise % 100;
  const w = [[Math.floor(r / 10000000), 'Crore'], [Math.floor(r / 100000) % 100, 'Lakh'], [Math.floor(r / 1000) % 100, 'Thousand'], [r % 1000, '']].filter(([n]) => n > 0).map(([n, u]) => (u ? two(n) + ' ' + u : three(n))).join(' ');
  return `${w || 'Zero'} Rupees${ps ? ` and ${two(ps)} Paise` : ''} Only`;
}

// GST per rate, each half CGST and half SGST
const gstByRate = sale => Object.values(sale.items.reduce((m, i) => {
  const r = sale.gstRate ?? i.taxRate ?? 0, base = i.lineTotal - (i.discount || 0), g = m[r] ??= { rate: r, taxable: 0, tax: 0 };
  g.taxable += base; g.tax += i.tax ?? Math.round(base * r / 100); return m;
}, {})).filter(g => g.rate > 0).sort((a, b) => a.rate - b.rate).map(g => ({ ...g, cgst: Math.floor(g.tax / 2), sgst: g.tax - Math.floor(g.tax / 2) }));

// The split-up above the total, in the same order and words as the invoice page.
export function sumRows(sale) {
  const gst = sale.isGst && sale.tax > 0, half = r => `${Number.isInteger(r / 2) ? r / 2 : (r / 2).toFixed(1)}%`, out = [['Subtotal', sale.subtotal, sale.isGst ? 'EXCL. GST' : '']];
  if (sale.discount > 0) {
    const pct = sale.discountType === 'percent' && sale.discountValue ? sale.discountValue : sale.discount * 100 / sale.subtotal, t = `${Number.isInteger(pct) ? pct : Number(pct.toFixed(2))}%`;
    out.push([sale.couponCode ? `Coupon discount (${sale.couponCode} · ${t})` : `Manual discount (${t})`, -sale.discount]);
  }
  if (gst) {
    const g = gstByRate(sale); out.push(['TAXABLE VALUE', sale.subtotal - (sale.discount || 0)]);
    for (const x of g) out.push([`CGST (${half(x.rate)})`, x.cgst], [`SGST (${half(x.rate)})`, x.sgst]);
    out.push([`Total GST${g.length === 1 ? ` (${g[0].rate}%)` : ''}`, sale.tax]);
  }
  if (sale.deliveryFee > 0) out.push(['Delivery charge', sale.deliveryFee]);
  return out;
}

// The shop's own logo if it is a JPG / PNG (PDFs cannot hold WebP), else the standard one.
async function logoOf(db, shop) {
  const id = /^\/api\/media\/(\d+)/.exec(shop.logo || '')?.[1];
  const m = id && await one(db, "SELECT data FROM media_files WHERE id = $1 AND mime IN ('image/jpeg', 'image/png')", [Number(id)]).catch(() => null);
  if (m) return Buffer.from(m.data);
  if (/^https:\/\/[a-z0-9-]+\.public\.blob\.vercel-storage\.com\/\S+\.(jpe?g|png)$/i.test(shop.logo || '')) {
    const r = await fetch(shop.logo, { signal: AbortSignal.timeout(5000) }).catch(() => null);
    if (r?.ok) return Buffer.from(await r.arrayBuffer());
  }
  return asset('logo.jpg');
}

export async function invoicePdf(db, sale, shop) {
  const { default: PDFDocument } = await import('pdfkit');
  const R = asset('Archivo-Regular.ttf'), B = asset('Archivo-Bold.ttf'), logo = await logoOf(db, shop);
  const doc = new PDFDocument({ size: 'A4', margin: 0, font: R, info: { Title: `Invoice ${sale.invoiceNo}`, Author: shop.name } });
  const parts = []; doc.on('data', d => parts.push(d)); const done = new Promise((ok, no) => { doc.on('end', () => ok(Buffer.concat(parts))); doc.on('error', no) });
  const L = 48, RT = 595.28 - 48, W = RT - L, INK = '#18181b', MUTE = '#8b8594', LINE = '#e8e6ec', BRAND = '#330533', GOLD = '#a8843a', BOTTOM = 841.89 - 48;
  // text at an exact place; returns the y below it
  const T = (s, x, y, o = {}) => { doc.font(o.b ? B : R).fontSize(o.s || 9.5).fillColor(o.c || INK); const opt = { width: o.w || W, align: o.a || 'left', characterSpacing: o.sp || 0, lineGap: o.g ?? 1.5 }; doc.text(String(s), x, y, opt); return doc.y };
  const rule = y => doc.moveTo(L, y).lineTo(RT, y).lineWidth(0.7).strokeColor(LINE).stroke();
  const room = (y, h) => { if (y + h <= BOTTOM) return y; doc.addPage(); return 48 };
  const lab = (s, x, y, o = {}) => T(s, x, y, { s: 7, b: true, c: MUTE, sp: 1.1, ...o });
  const gst = sale.isGst && sale.tax > 0;

  // header
  try { doc.save(); doc.roundedRect(L, 44, 40, 40, 7).clip(); doc.image(logo, L, 44, { cover: [40, 40], align: 'center', valign: 'center' }); doc.restore() } catch { doc.restore() }
  T(shop.name.toUpperCase(), L + 50, 48, { s: 15, b: true, w: 270 }); lab('BOUTIQUE & TAILORING', L + 50, 68, { sp: 1.6 });
  T(sale.isGst ? 'TAX INVOICE' : 'INVOICE', L, 46, { s: 9.5, b: true, c: GOLD, a: 'right', sp: 1.8 }); T('#' + sale.invoiceNo, L, 61, { s: 10, b: true, a: 'right' });
  T(`${longDate(sale.billDate)} · ${clock(sale.createdAt)}`, L, 76, { s: 8.5, c: '#6b6573', a: 'right' });
  let y = 96; if (shop.gstin && shop.showGst?.retail) y = T(`GSTIN: ${shop.gstin}`, L, y, { s: 8.5 }) + 8;
  rule(y); y += 18;

  // billed to / payment
  lab('BILLED TO', L, y); lab('PAYMENT', L, y, { a: 'right' });
  let a = T(sale.customerName || 'Customer', L, y + 14, { s: 11, b: true, w: 290 }) + 2;
  if (sale.customerPhone) a = T(phoneShown(sale.customerPhone), L, a, { c: '#3f3f46', w: 290 }) + 1;
  if (sale.customerAddress) a = T(sale.customerAddress, L, a, { s: 9, c: '#3f3f46', w: 290 });
  let b = T('GPay / UPI', L, y + 14, { s: 11, b: true, a: 'right' }) + 4;
  const pill = (t, right, fill, stroke, ink) => { doc.font(B).fontSize(7); const w = doc.widthOfString(t) + 0.6 * t.length + 16; doc.roundedRect(right - w, b, w, 16, 4).lineWidth(0.7).fillAndStroke(fill, stroke); T(t, right - w + 8, b + 4.8, { s: 7, b: true, c: ink, sp: 0.6, w: w }); return right - w - 6 };
  pill('PAID', pill('ONLINE', RT, '#f1eff4', '#f1eff4', '#3f3f46'), '#e9f9f0', '#a9e3c3', '#11663c'); b += 22;
  if (shop.state) b = T(`Place of supply: ${shop.state}`, L, b, { s: 8, c: '#6b6573', a: 'right' });
  y = Math.max(a, b) + 16; rule(y); y += 14;

  // items
  const cols = gst ? [['GST %', 250, 45, 'center'], ['MRP (₹)', 295, 65, 'right'], ['QTY', 365, 35, 'center'], ['RATE', 400, 65, 'right'], ['AMOUNT', 465, RT - 465, 'right']] : [['QTY', 340, 40, 'center'], ['RATE', 385, 70, 'right'], ['AMOUNT', 460, RT - 460, 'right']];
  const nameW = cols[0][1] - L - 26;
  const head = () => { lab('#', L, y, { w: 16 }); lab('ITEM', L + 20, y, { w: 120 }); for (const [t, x, w, al] of cols) lab(t, x, y, { w, a: al, sp: 0.5 }); y += 15; rule(y); y += 10 };
  head();
  sale.items.forEach((i, n) => {
    const v = i.variant, name = i.name + (v?.size ? ` (${v.size}${v.color && v.color !== 'Default' ? `, ${v.color}` : ''})` : ''), rate = sale.gstRate ?? i.taxRate ?? 0;
    doc.font(B).fontSize(9.5); const h = doc.heightOfString(name, { width: nameW, lineGap: 1.5 });
    if (y + h > BOTTOM) { doc.addPage(); y = 48; head() }
    T(n + 1, L, y, { c: GOLD, w: 16 }); T(name, L + 20, y, { b: true, w: nameW });
    const cells = gst ? [`${rate}%`, rs(Math.round(i.unitPrice * (100 + rate) / 100)), i.quantity, rs(i.unitPrice), rs(i.lineTotal)] : [i.quantity, rs(i.unitPrice), rs(i.lineTotal)];
    cells.forEach((t, k) => T(t, cols[k][1], y, { w: cols[k][2], a: cols[k][3], b: k === cells.length - 1, c: k === cells.length - 1 ? INK : '#52525b' })); y += h + 9;
  });
  y += 4;

  // GST by rate
  const rates = gst ? gstByRate(sale) : [];
  if (rates.length) {
    const h = 24 + rates.length * 19 + 4; y = room(y, h); doc.roundedRect(L, y, W, h, 7).fill('#faf9fc');
    const g = [['GST RATE', L + 10, 80, 'left'], ['TAXABLE VALUE', L + 90, 100, 'right'], ['CGST', L + 200, 95, 'right'], ['SGST', L + 300, 95, 'right'], ['TOTAL TAX', L + 400, W - 410, 'right']];
    for (const [t, x, w, al] of g) lab(t, x, y + 9, { w, a: al, sp: 0.6 });
    rates.forEach((r, k) => [`${r.rate}%`, rs(r.taxable), `${rs(r.cgst)}  @${r.rate / 2}%`, `${rs(r.sgst)}  @${r.rate / 2}%`, rs(r.tax)].forEach((t, c) => T(t, g[c][1], y + 25 + k * 19, { s: 9, w: g[c][2], a: g[c][3] }))); y += h;
  }
  y += 18;

  // words, payment and terms on the left; split-up and total on the right
  const rows = sumRows(sale), rx = 330, rw = RT - rx; y = room(y, Math.max(rows.length * 18 + 50, 130)); const top = y; let page = doc.page;
  for (const [l, v, note] of rows) {
    T(l, rx, y, { s: 9.5, c: '#3f3f46', w: rw }); if (note) { doc.font(R).fontSize(9.5); const w = doc.widthOfString(l); T(note, rx + w + 4, y + 2, { s: 7, c: MUTE, w: 80 }) }
    T(v < 0 ? `- ${rs(-v)}` : rs(v), rx, y, { a: 'right', w: rw }); y += 18;
  }
  y += 2; doc.roundedRect(rx, y, rw, 36, 8).fill(BRAND); T('TOTAL', rx + 12, y + 13, { s: 8.5, b: true, c: '#fff', sp: 1.2 }); T(rs(sale.total), rx, y + 9, { s: 15, b: true, c: '#fff', a: 'right', w: rw - 12 }); const right = y + 36;
  const lw = rx - L - 28; let l = top;
  lab('AMOUNT IN WORDS', L, l); l = T(inWords(sale.total), L, l + 13, { b: true, w: lw }) + 8;
  const thin = yy => doc.moveTo(L, yy).lineTo(L + lw, yy).lineWidth(0.7).strokeColor(LINE).stroke();
  thin(l); T('Paid via GPay / UPI', L, l + 8, { s: 9, c: '#52525b', w: lw }); T(rs(sale.total), L, l + 8, { b: true, a: 'right', w: lw }); l += 28; thin(l); l += 9;
  l = T('Computer-generated invoice — no signature required.', L, l, { s: 8.5, c: '#6b6573', w: lw }) + 8;
  const terms = [...String(shop.terms || '').split('\n').map(t => t.trim()).filter(Boolean), sale.notes].filter(Boolean);
  if (terms.length) { l = T('Terms & Notes:', L, l, { s: 8, b: true, w: lw }) + 2; for (const t of terms) { if (l > BOTTOM - 14) { doc.addPage(); l = 48 } l = T('• ' + t, L, l, { s: 8, c: '#52525b', w: lw }) + 1 } }
  y = (doc.page === page ? Math.max(right, l) : l) + 24;

  // thank you
  const ct = [[shop.email, shop.phone && phoneShown(shop.phone)].filter(Boolean).join(' · '), (shop.address || []).join(', ')].filter(Boolean);
  y = room(y, 58 + ct.length * 13); doc.rect(L, y, W, 46 + ct.length * 13).fill('#fbf7f2'); y = T(`Thank you for shopping with ${shop.name}!`, L, y + 12, { s: 10.5, b: true, a: 'center' }) + 3;
  for (const t of ct) y = T(t, L + 20, y, { s: 8.5, c: '#6b6573', a: 'center', w: W - 40 }) + 1;
  T('Powered by Cenexa Systems', L, y + 1, { s: 7.5, c: MUTE, a: 'center' });
  doc.end(); return done;
}
