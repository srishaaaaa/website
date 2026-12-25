import crypto from 'node:crypto';
import { rows, one } from '../db/index.js';
import { HttpError } from './http.js';
import { hasCostColumns, hasDepositSplit, hasVariantCost } from './cost.js';
import { audit } from './orders.js';
import { returnsFor } from './returns.js';

const TZ = 'Asia/Kolkata';
const istDate = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
const istYear = () => Number(istDate().slice(0, 4));
const PREFIX = { retail: 'DP', wholesale: 'DW', advance: 'AO' };
// Last 10 digits, so formatting differences never create duplicate customers. Returns '' when there is no usable number.
export const normPhone = v => { const d = String(v ?? '').replace(/\D/g, ''); return d.length >= 7 ? d.slice(-10) : '' };
export const PHONE_SQL = c => `right(regexp_replace(${c}, '\\D', '', 'g'), 10)`;

// Bill maths, all in integer paise. Mirrors IGMOLS: taxable = subtotal - discount; total = taxable + GST + delivery.
// The bill discount is shared across lines in proportion to their value (remainder paise go to the first lines) so GST
// is charged on what the customer actually pays, line by line.
export function computeBill(lines, { isGst = true, gstRate = null, discountType = 'fixed', discountValue = 0, deliveryFee = 0, inclusive = false } = {}) {
  const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0);
  const discount = discountType === 'percent' ? Math.round(subtotal * discountValue / 100) : discountValue;
  if (discountType === 'percent' && discountValue > 100) throw new HttpError(400, 'Discount cannot exceed 100%', 'bad_discount');
  if (discount > subtotal) throw new HttpError(400, 'Discount cannot exceed the bill subtotal', 'bad_discount');
  const out = lines.map(l => ({ ...l, lineTotal: l.price * l.qty, alloc: subtotal ? Math.floor(discount * l.price * l.qty / subtotal) : 0 }));
  let rest = discount - out.reduce((s, l) => s + l.alloc, 0);
  for (let i = 0; rest > 0; i = (i + 1) % out.length, rest--) out[i].alloc++;
  if (isGst && inclusive) {
    // Prices already include GST: the tax is the part of each (discounted) price that is GST, and the total stays what the prices add up to.
    for (const l of out) {
      if (gstRate != null) l.taxRate = gstRate;
      const gross = l.lineTotal; l.tax = Math.round((gross - l.alloc) * l.taxRate / (100 + l.taxRate));
      l.lineTotal = gross - l.tax; l.price = Math.round(l.lineTotal / l.qty);
    }
    const sub = out.reduce((s, l) => s + l.lineTotal, 0), tx = out.reduce((s, l) => s + l.tax, 0);
    return { lines: out, subtotal: sub, discount, tax: tx, deliveryFee, total: sub - discount + tx + deliveryFee };
  }
  for (const l of out) { if (isGst && gstRate != null) l.taxRate = gstRate; l.tax = isGst ? Math.round((l.lineTotal - l.alloc) * l.taxRate / 100) : 0 }
  const tax = out.reduce((s, l) => s + l.tax, 0);
  return { lines: out, subtotal, discount, tax, deliveryFee, total: subtotal - discount + tax + deliveryFee };
}

// Splits the bill total over payment methods and validates it. Returns the amounts to store.
export function settle(total, { mode, cash = 0, upi = 0, card = 0, tendered }) {
  if (mode === 'split') {
    if (cash + upi + card !== total) throw new HttpError(400, 'Split payments must add up exactly to the bill total', 'bad_split');
    return { cash, upi, card, tendered: cash, change: 0 };
  }
  if (mode === 'cash') {
    const given = tendered ?? total;
    if (given < total) throw new HttpError(400, 'Cash received is less than the bill total', 'short_cash');
    return { cash: total, upi: 0, card: 0, tendered: given, change: given - total };
  }
  return { cash: 0, upi: mode === 'upi' ? total : 0, card: mode === 'card' ? total : 0, tendered: 0, change: 0 };
}

// Returns the reason a coupon cannot be used for this subtotal, or null if it is valid.
export function couponProblem(c, subtotal) {
  if (!c || !c.active) return 'That coupon code is not valid';
  if (c.expires_on && String(c.expires_on).slice(0, 10) < istDate()) return 'That coupon has expired';
  if (c.usage_limit != null && c.used_count >= c.usage_limit) return 'That coupon has reached its usage limit';
  if (subtotal < c.min_order) return `This coupon needs a minimum bill of ₹${(c.min_order / 100).toLocaleString('en-IN')}`;
  return null;
}

// A "sent only" coupon works only for a phone it was sent to from the Coupons page.
export async function couponAccessProblem(q, c, phone) {
  if (!c || !c.sent_only) return null;
  const p = normPhone(phone);
  if (!p) return "Enter the customer's mobile number first: this coupon is only for the customers it was sent to";
  const hit = await one(q, 'SELECT 1 AS x FROM pos_coupon_sends WHERE coupon_id = $1 AND phone = $2', [c.id, p]);
  return hit ? null : 'This coupon is only for the customers it was sent to';
}

// Short, easy-to-read references: INV-2026-G3AKL for bills, DEP-2026-48207 for advance orders. Look-alike characters (0/O, 1/I) are left out.
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const randCode = n => Array.from(crypto.randomBytes(n), b => CODE_CHARS[b % CODE_CHARS.length]).join('');
export const invoiceNo = async (t, channel) => {
  const y = istYear();
  if (channel === 'wholesale') { // older wholesale bills keep their numbered series
    const { last } = await one(t, 'INSERT INTO pos_counters (year, channel, last) VALUES ($1, $2, 1) ON CONFLICT (year, channel) DO UPDATE SET last = pos_counters.last + 1 RETURNING last', [y, channel]);
    return `${PREFIX[channel]}-${y}-${String(last).padStart(6, '0')}`;
  }
  for (let i = 0; i < 12; i++) {
    const no = `INV-${y}-${randCode(5)}`;
    if (!await one(t, 'SELECT 1 AS x FROM pos_sales WHERE invoice_no = $1', [no])) return no;
  }
  throw new HttpError(500, 'Could not create an invoice number. Please try again.');
};

// Variants for the retail billing screen and inventory panel: price and stock come straight from the shared catalogue tables.
export const searchVariants = (db, q = '', limit = 40) => {
  limit = Math.min(Math.max(limit, 1), 300);
  const like = `%${q.replace(/[\\%_]/g, m => '\\' + m)}%`;
  return rows(db, `
    SELECT v.id AS "variantId", p.id AS "productId", p.name, v.sku, v.size, v.color, c.name AS category,
           COALESCE(v.price_override, p.base_price) AS price, v.stock_quantity AS stock, p.tax_rate AS "taxRate",
           (SELECT image_url FROM product_images i WHERE i.product_id = p.id ORDER BY i.display_order, i.id LIMIT 1) AS image
    FROM product_variants v JOIN products p ON p.id = v.product_id LEFT JOIN categories c ON c.id = p.category_id
    WHERE v.active AND p.status = 'active'
      AND ($1 = '' OR p.name ILIKE $2 OR v.sku ILIKE $2 OR v.size ILIKE $2 OR v.color ILIKE $2 OR c.name ILIKE $2 OR upper(c.code) = upper($1))
    ORDER BY p.name, v.size, v.color LIMIT $3`, [q.trim(), like, limit]);
};

export async function getSaleByToken(q, token) {
  const r = await one(q, 'SELECT invoice_no FROM pos_sales WHERE share_token = $1', [String(token).slice(0, 64)]);
  return r ? getSale(q, r.invoice_no) : null;
}

// {cash, upi, card} for one payment: a single mode takes the whole amount; a split must add up exactly.
function splitOf(mode, amount, split, what) {
  if (mode === 'split') {
    const s = { cash: split?.cash ?? 0, upi: split?.upi ?? 0, card: split?.card ?? 0 };
    if (s.cash + s.upi + s.card !== amount) throw new HttpError(400, `The split ${what} must add up exactly to ${(amount / 100).toLocaleString('en-IN')}`, 'bad_split');
    return s;
  }
  return { cash: 0, upi: 0, card: 0, [mode]: amount };
}
const depositSplitOf = a => {
  const s = a.dsplit ?? a.depositSplit;
  return s ? { cash: s.cash ?? 0, upi: s.upi ?? 0, card: s.card ?? 0 } : { cash: 0, upi: 0, card: 0, [a.deposit_mode ?? a.depositMode]: a.deposit };
};

export async function getSale(q, invoice) {
  const sale = await one(q, `
    SELECT s.id, s.invoice_no AS "invoiceNo", s.channel, s.status, s.customer_name AS "customerName", s.customer_phone AS "customerPhone",
           s.is_gst AS "isGst", s.subtotal, s.discount_type AS "discountType", s.discount_value AS "discountValue", s.discount_amount AS discount,
           s.tax_amount AS tax, s.delivery_fee AS "deliveryFee", s.total_amount AS total, s.payment_mode AS "paymentMode",
           s.pay_cash AS "payCash", s.pay_upi AS "payUpi", s.pay_card AS "payCard", s.cash_tendered AS "cashTendered", s.change_given AS change,
           s.payment_ref AS "paymentRef", s.customer_dob::text AS "customerDob", s.coupon_code AS "couponCode", s.notes,
           s.share_token AS "shareToken", s.bill_date::text AS "billDate", s.customer_address AS "customerAddress", s.source, s.gst_rate AS "gstRate", s.tax_inclusive AS "taxInclusive", s.web_order_id IS NOT NULL AS "isWeb", s.created_at AS "createdAt", s.edited_at AS "editedAt", s.tailoring_status AS "tailoringStatus", s.voided_at AS "voidedAt", s.void_reason AS "voidReason", pr.full_name AS cashier
    FROM pos_sales s LEFT JOIN profiles pr ON pr.id = s.cashier_id WHERE s.invoice_no = $1`, [invoice]);
  if (!sale) return null;
  sale.items = await rows(q, `
    SELECT id, name_snapshot AS name, sku_snapshot AS sku, variant_snapshot AS variant, unit_price AS "unitPrice", quantity,
           line_total AS "lineTotal", discount_alloc AS discount, tax_rate AS "taxRate", tax_amount AS tax, (variant_id IS NOT NULL) AS stocked,
           COALESCE((SELECT SUM(ri.quantity) FROM pos_return_items ri WHERE ri.sale_item_id = pos_sale_items.id), 0)::int AS "returnedQty"
    FROM pos_sale_items WHERE sale_id = $1 ORDER BY id`, [sale.id]);
  sale.returns = await returnsFor(q, sale.id);
  // A bill made by completing an advance order: show what was paid as deposit and what was paid at collection.
  const adv = await one(q, `SELECT code, deposit, deposit_mode, to_jsonb(a) -> 'deposit_split' AS dsplit, created_at, finalized_at FROM pos_advances a WHERE a.finalized_invoice = $1`, [invoice]);
  if (adv) {
    const dep = depositSplitOf(adv);
    const bal = { cash: Math.max(0, sale.payCash - dep.cash), upi: Math.max(0, sale.payUpi - dep.upi), card: Math.max(0, sale.payCard - dep.card) };
    const given = sale.change > 0 ? sale.cashTendered - dep.cash : null; // cash handed over for the balance, when change was given
    sale.advance = { code: adv.code, deposit: adv.deposit, depositSplit: dep, depositAt: adv.created_at, balance: sale.total - adv.deposit, balanceSplit: bal, balanceAt: adv.finalized_at || sale.createdAt,
      ...(given != null ? { balanceCashGiven: given, balanceChange: sale.change } : {}) };
  }
  return sale;
}

// Turns the items on a bill into priced lines: catalogue items are priced from the database (the client only names variants and quantities),
// free-text items carry the cashier's price. `trusted` lets server-side callers (advance orders) pass the price that was agreed at booking.
async function resolveLines(t, items, { trusted = false, checkStock = false } = {}) {
  // Merge repeated variants, then lock in a stable order (no deadlocks between two cashiers).
  const want = new Map(), prices = new Map(), rates = new Map(), measures = new Map(), custom = [];
  for (const it of items) {
    if (it.variantId) { want.set(it.variantId, (want.get(it.variantId) ?? 0) + it.qty); if (trusted && it.price != null) prices.set(it.variantId, it.price); if (it.taxRate != null) rates.set(it.variantId, it.taxRate); if (it.measure) measures.set(it.variantId, it.measure) }
    else custom.push({ variantId: null, product_id: null, name: it.name, sku: it.sku ?? '', size: '', color: '', price: it.price, qty: it.qty, taxRate: it.taxRate ?? 0, stock: null, ...(it.measure ? { measure: it.measure } : {}) });
  }
  const ids = [...want.keys()].sort((a, b) => a - b);
  const info = ids.length ? await rows(t, `
    SELECT v.id, v.product_id, p.name, v.sku, v.size, v.color, v.stock_quantity AS stock, p.tax_rate AS "taxRate",
           COALESCE(v.price_override, p.base_price) AS price
    FROM product_variants v JOIN products p ON p.id = v.product_id
    WHERE v.id = ANY($1) AND v.active AND p.status = 'active'`, [ids]) : [];
  const byId = new Map(info.map(r => [r.id, r]));
  return ids.map(id => {
    const r = byId.get(id);
    if (!r) throw new HttpError(409, 'An item on this bill is no longer available', 'unavailable');
    if (checkStock && want.get(id) > r.stock) throw new HttpError(409, `Only ${r.stock} left of ${r.name} (${r.size}${r.color !== 'Default' ? ', ' + r.color : ''})`, 'insufficient_stock');
    return { ...r, variantId: id, qty: want.get(id), ...(prices.has(id) ? { price: prices.get(id) } : {}), ...(rates.has(id) ? { taxRate: rates.get(id) } : {}), ...(measures.has(id) ? { measure: measures.get(id) } : {}) };
  }).concat(custom);
}

// Creates a bill atomically. Catalogue items are priced from the database (the client only names variants and quantities),
// stock is decremented with a guarded UPDATE so concurrent bills or online checkouts can never oversell, and any failure rolls
// the whole sale back. Free-text lines (and every wholesale line) carry a cashier-entered price and touch no stock.
// The idempotency key makes retries/double-clicks return the original bill.
export async function createSale(db, user, d) {
  const existing = await one(db, 'SELECT invoice_no FROM pos_sales WHERE idempotency_key = $1', [d.idempotencyKey]);
  if (existing) return { ...(await getSale(db, existing.invoice_no)), duplicate: true };
  if (d.channel === 'wholesale' && d.items.some(i => i.variantId)) throw new HttpError(400, 'Wholesale bills use wholesale items only', 'bad_items');
  try {
    const invoice = await db.tx(async t => {
      const lines = await resolveLines(t, d.items, { trusted: !!d.trusted });

      let { discountType, discountValue } = d, couponCode = d.bookedCoupon ?? null; // bookedCoupon: an advance order's coupon, already checked and counted
      if (d.couponCode && !couponCode) {
        const c = await one(t, 'SELECT * FROM pos_coupons WHERE upper(code) = upper($1) FOR UPDATE', [d.couponCode]);
        const problem = couponProblem(c, lines.reduce((s, l) => s + l.price * l.qty, 0));
        if (problem) throw new HttpError(400, problem, 'bad_coupon');
        const access = await couponAccessProblem(t, c, d.customerPhone);
        if (access) throw new HttpError(400, access, 'bad_coupon');
        ({ discount_type: discountType, discount_value: discountValue, code: couponCode } = c);
        await t.query('UPDATE pos_coupons SET used_count = used_count + 1 WHERE id = $1', [c.id]);
      }
      const bill = computeBill(lines, { isGst: d.isGst, gstRate: d.gstRate ?? null, discountType, discountValue, deliveryFee: d.deliveryFee, inclusive: !!d.gstInclusive });
      const pay = settle(bill.total, { mode: d.paymentMode, ...d.payments, tendered: d.cashTendered });
      const billDate = d.billDate ?? istDate();
      if (billDate > istDate()) throw new HttpError(400, 'Bill date cannot be in the future', 'bad_date');
      const number = await invoiceNo(t, d.channel);
      const sale = await one(t, `
        INSERT INTO pos_sales (invoice_no, idempotency_key, channel, customer_name, customer_phone, customer_dob, is_gst, subtotal, discount_type, discount_value, discount_amount,
          tax_amount, delivery_fee, total_amount, payment_mode, pay_cash, pay_upi, pay_card, cash_tendered, change_given, payment_ref, notes, cashier_id, coupon_code,
          bill_date, customer_address, source, gst_rate, share_token, tax_inclusive)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30) RETURNING id`,
        [number, d.idempotencyKey, d.channel, d.customerName, d.customerPhone, d.customerDob ?? null, d.isGst, bill.subtotal, discountType, discountValue, bill.discount,
          bill.tax, bill.deliveryFee, bill.total, d.paymentMode, pay.cash, pay.upi, pay.card, pay.tendered, pay.change, d.paymentRef ?? null, d.notes ?? null, user.id, couponCode, billDate, d.customerAddress ?? '', d.source ?? 'offline', d.isGst ? (d.gstRate ?? null) : null, crypto.randomBytes(16).toString('base64url'), !!(d.isGst && d.gstInclusive)]);
      for (const l of bill.lines) {
        if (l.variantId) {
          const u = await t.query('UPDATE product_variants SET stock_quantity = stock_quantity - $1 WHERE id = $2 AND stock_quantity >= $1 RETURNING stock_quantity', [l.qty, l.variantId]);
          if (!u.rows.length) throw new HttpError(409, `Only ${l.stock} left of ${l.name} (${l.size}${l.color !== 'Default' ? ', ' + l.color : ''})`, 'insufficient_stock');
        }
        await t.query(`INSERT INTO pos_sale_items (sale_id, product_id, variant_id, name_snapshot, sku_snapshot, variant_snapshot, unit_price, quantity, line_total, discount_alloc, tax_rate, tax_amount)
                       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
          [sale.id, l.product_id, l.variantId, l.name, l.sku, JSON.stringify(l.variantId ? { size: l.size, color: l.color, ...(l.measure ? { measure: l.measure } : {}) } : l.measure ? { measure: l.measure } : {}), l.price, l.qty, l.lineTotal, l.alloc, l.taxRate, l.tax]);
        if (l.variantId) await t.query('INSERT INTO inventory_movements (variant_id, quantity_change, reason, reference_id) VALUES ($1,$2,$3,$4)', [l.variantId, -l.qty, 'pos_sale', number]);
      }
      if (await hasCostColumns(t)) {
        await t.query('UPDATE pos_sale_items i SET cost_snapshot = p.cost_price FROM products p WHERE i.sale_id = $1 AND i.product_id = p.id', [sale.id]);
        if (await hasVariantCost(t)) await t.query('UPDATE pos_sale_items i SET cost_snapshot = v.cost_override FROM product_variants v WHERE i.sale_id = $1 AND i.variant_id = v.id AND v.cost_override IS NOT NULL', [sale.id]);
      }
      const ph = normPhone(d.customerPhone);
      if (ph) await t.query(`INSERT INTO pos_customers (name, phone, dob) VALUES ($1,$2,$3)
        ON CONFLICT (phone) DO UPDATE SET name = COALESCE(NULLIF(EXCLUDED.name, ''), pos_customers.name), dob = COALESCE(EXCLUDED.dob, pos_customers.dob), updated_at = now()`, [d.customerName, ph, d.customerDob ?? null]);
      await audit(t, user.id, 'pos.sale', 'pos_sale', number, { total: bill.total, mode: d.paymentMode, channel: d.channel });
      return number;
    });
    return await getSale(db, invoice);
  } catch (e) {
    if (e.code === '23505' && String(e.constraint ?? e.detail ?? e.message).includes('idempotency_key')) {
      const again = await one(db, 'SELECT invoice_no FROM pos_sales WHERE idempotency_key = $1', [d.idempotencyKey]);
      if (again) return { ...(await getSale(db, again.invoice_no)), duplicate: true };
    }
    throw e;
  }
}

// Voids a completed bill, returns its stock and frees its coupon use. Safe to call twice.
export async function voidSale(db, user, invoice, reason) {
  await db.tx(async t => {
    const s = await one(t, 'SELECT id, status, coupon_code, web_order_id FROM pos_sales WHERE invoice_no = $1 FOR UPDATE', [invoice]);
    if (!s) throw new HttpError(404, 'Invoice not found');
    if (s.web_order_id) throw new HttpError(409, 'This is a website order. Change its status to Cancelled instead of voiding the invoice.', 'web_order');
    if (s.status === 'voided') throw new HttpError(409, 'This invoice is already voided', 'already_voided');
    if (await one(t, 'SELECT 1 AS x FROM pos_returns WHERE sale_id = $1 LIMIT 1', [s.id])) throw new HttpError(409, 'This bill has returns against it, so it cannot be voided', 'has_returns');
    for (const i of await rows(t, 'SELECT variant_id, quantity FROM pos_sale_items WHERE sale_id = $1 AND variant_id IS NOT NULL ORDER BY variant_id', [s.id])) {
      await t.query('UPDATE product_variants SET stock_quantity = stock_quantity + $1 WHERE id = $2', [i.quantity, i.variant_id]);
      await t.query('INSERT INTO inventory_movements (variant_id, quantity_change, reason, reference_id) VALUES ($1,$2,$3,$4)', [i.variant_id, i.quantity, 'pos_void', invoice]);
    }
    if (s.coupon_code) await t.query('UPDATE pos_coupons SET used_count = GREATEST(used_count - 1, 0) WHERE upper(code) = upper($1)', [s.coupon_code]);
    await t.query(`UPDATE pos_sales SET status = 'voided', voided_at = now(), voided_by = $2, void_reason = $3 WHERE id = $1`, [s.id, user.id, reason]);
    await audit(t, user.id, 'pos.void', 'pos_sale', invoice, { reason });
  });
  return getSale(db, invoice);
}

const dayExpr = 's.bill_date';

export function listSales(db, { q = '', name = '', phone = '', source = 'all', from, to, channel = 'retail', gst = 'all', payment = 'all', limit = 100 }) {
  const w = [], a = [];
  const add = v => { a.push(v); return '$' + a.length };
  w.push(`s.channel = ${add(channel)}`);
  if (q.trim()) { const p = add(`%${q.trim().replace(/[\\%_]/g, m => '\\' + m)}%`); w.push(`(s.invoice_no ILIKE ${p} OR s.customer_name ILIKE ${p} OR s.customer_phone ILIKE ${p})`) }
  if (name.trim()) w.push(`s.customer_name ILIKE ${add(`%${name.trim().replace(/[\\%_]/g, m => '\\' + m)}%`)}`);
  if (phone.trim()) w.push(`regexp_replace(s.customer_phone, '\\D', '', 'g') LIKE ${add(`%${phone.replace(/\D/g, '')}%`)}`);
  if (source === 'offline' || source === 'online') w.push(`s.source = ${add(source)}`);
  if (gst === 'gst') w.push('s.is_gst'); else if (gst === 'nongst') w.push('NOT s.is_gst');
  if (['cash', 'upi', 'card'].includes(payment)) w.push(`s.pay_${payment} > 0`); // a split bill counts under each method it was paid with
  else if (payment === 'split') w.push(`s.payment_mode = ${add(payment)}`);
  if (from) w.push(`${dayExpr} >= ${add(from)}::date`);
  if (to) w.push(`${dayExpr} <= ${add(to)}::date`);
  return rows(db, `
    SELECT s.invoice_no AS "invoiceNo", s.status, s.customer_name AS "customerName", s.customer_phone AS "customerPhone", s.total_amount AS total,
           s.payment_mode AS "paymentMode", s.web_order_id IS NOT NULL AS "isWeb", (SELECT COUNT(*) FROM pos_returns r WHERE r.sale_id = s.id)::int AS "returnCount", (SELECT COALESCE(SUM(r.total), 0) FROM pos_returns r WHERE r.sale_id = s.id)::int AS "returnedTotal", (EXISTS (SELECT 1 FROM pos_returns r WHERE r.sale_id = s.id) AND NOT EXISTS (SELECT 1 FROM pos_sale_items i WHERE i.sale_id = s.id AND i.quantity > COALESCE((SELECT SUM(ri.quantity) FROM pos_return_items ri WHERE ri.sale_item_id = i.id), 0))) AS "fullyReturned", (SELECT o.status FROM orders o WHERE o.id = s.web_order_id) AS "fulfilment", (SELECT o.order_number FROM orders o WHERE o.id = s.web_order_id) AS "orderNumber", s.created_at AS "createdAt", s.bill_date::text AS "billDate", s.is_gst AS "isGst", s.source, s.share_token AS "shareToken", (SELECT COALESCE(SUM(quantity), 0)::int FROM pos_sale_items i WHERE i.sale_id = s.id) AS "itemCount"
    FROM pos_sales s WHERE ${w.join(' AND ')} ORDER BY s.id DESC LIMIT ${Math.min(limit, 500)}`, a);
}

// Sales report for an inclusive date range, one channel, optionally GST-only / non-GST-only. Voided bills are excluded from revenue and counted
// separately. Expenses (retail) are subtracted for net earnings. The monthly and weekly charts always show the current year / week.
export async function report(db, from, to, channel = 'retail', gst = 'all', source = 'all', payment = 'all') {
  const g = gst === 'gst' ? ' AND s.is_gst' : gst === 'nongst' ? ' AND NOT s.is_gst' : '';
  const src = source === 'offline' || source === 'online' ? ` AND s.source = '${source}'` : '';
  const pay = ['cash', 'upi', 'card'].includes(payment) ? ` AND s.pay_${payment} > 0` : payment === 'split' ? " AND s.payment_mode = 'split'" : '';
  const range = `s.channel = $3 AND ${dayExpr} BETWEEN $1::date AND $2::date${g}${src}${pay}`, p = [from, to, channel];
  const done = "s.status = 'completed'";
  const totals = await one(db, `
    SELECT COUNT(*) FILTER (WHERE ${done})::int AS bills, COALESCE(SUM(s.total_amount) FILTER (WHERE ${done}), 0)::int AS revenue,
           COALESCE(SUM(s.tax_amount) FILTER (WHERE ${done}), 0)::int AS tax, COALESCE(SUM(s.discount_amount) FILTER (WHERE ${done}), 0)::int AS discounts,
           COALESCE(SUM(s.pay_cash) FILTER (WHERE ${done}), 0)::int AS cash, COALESCE(SUM(s.pay_upi) FILTER (WHERE ${done}), 0)::int AS upi,
           COALESCE(SUM(s.pay_card) FILTER (WHERE ${done}), 0)::int AS card, COUNT(*) FILTER (WHERE s.status = 'voided')::int AS voided, COUNT(*) FILTER (WHERE ${done} AND s.discount_amount > 0)::int AS "discountedBills",
           COUNT(*) FILTER (WHERE ${done} AND s.is_gst)::int AS "gstBills", COALESCE(SUM(s.total_amount) FILTER (WHERE ${done} AND s.is_gst), 0)::int AS "gstSales",
           COUNT(*) FILTER (WHERE ${done} AND NOT s.is_gst)::int AS "nonGstBills", COALESCE(SUM(s.total_amount) FILTER (WHERE ${done} AND NOT s.is_gst), 0)::int AS "nonGstSales",
           COUNT(*) FILTER (WHERE ${done} AND s.source = 'offline')::int AS "offlineBills", COALESCE(SUM(s.total_amount) FILTER (WHERE ${done} AND s.source = 'offline'), 0)::int AS "offlineSales",
           COUNT(*) FILTER (WHERE ${done} AND s.source = 'online')::int AS "onlineBills", COALESCE(SUM(s.total_amount) FILTER (WHERE ${done} AND s.source = 'online'), 0)::int AS "onlineSales",
           COUNT(DISTINCT COALESCE(NULLIF(s.customer_phone, ''), NULLIF(lower(s.customer_name), ''))) FILTER (WHERE ${done})::int AS customers
    FROM pos_sales s WHERE ${range}`, p);
  const units = (await one(db, `SELECT COALESCE(SUM(i.quantity), 0)::int AS n FROM pos_sale_items i JOIN pos_sales s ON s.id = i.sale_id WHERE ${done} AND ${range}`, p)).n;
  const ded = channel === 'retail' ? deductSql(await expenseDeduct(db)) : '';
  const expenses = channel === 'retail' ? (await one(db, `SELECT COALESCE(SUM(amount), 0)::int AS n FROM pos_expenses WHERE expense_date BETWEEN $1::date AND $2::date${ded}`, [from, to])).n : 0;
  // the same subtracted expenses, by how they were paid (cash / GPay / card): taken off that mode's money in analytics
  const expenseBy = { cash: 0, upi: 0, card: 0 };
  if (channel === 'retail') for (const x of await rows(db, `SELECT payment_mode AS m, COALESCE(SUM(amount), 0)::int AS n FROM pos_expenses WHERE expense_date BETWEEN $1::date AND $2::date${ded} GROUP BY payment_mode`, [from, to])) if (x.m in expenseBy) expenseBy[x.m] = x.n;
  let costs = { enabled: false, stockCost: 0, stockProducts: 0, soldCost: 0, soldUnits: units, margin: 0 };
  if (await hasCostColumns(db)) {
    const st = await one(db, `SELECT COALESCE(SUM(v.stock_quantity::bigint * p.cost_price), 0)::text AS cost, COUNT(DISTINCT p.id) FILTER (WHERE v.stock_quantity > 0)::int AS n
      FROM product_variants v JOIN products p ON p.id = v.product_id WHERE v.active AND p.status <> 'archived'`);
    const sold = await one(db, `SELECT COALESCE(SUM(i.quantity::bigint * i.cost_snapshot), 0)::text AS cost, COALESCE(SUM((i.line_total - i.discount_alloc)::bigint), 0)::text AS rev
      FROM pos_sale_items i JOIN pos_sales s ON s.id = i.sale_id WHERE ${done} AND ${range}`, p);
    costs = { enabled: true, stockCost: Number(st.cost), stockProducts: st.n, soldCost: Number(sold.cost), soldUnits: units, margin: Number(sold.rev) - Number(sold.cost) };
  }
  // Returns made in the period reduce revenue, GST, payments, units, cost of goods and the charts (by the date of the return).
  const rDay = "(r.created_at AT TIME ZONE 'Asia/Kolkata')::date";
  const rPay = ['cash', 'upi', 'card'].includes(payment) ? ` AND r.refund_${payment === 'upi' ? 'upi' : payment} > 0` : payment === 'split' ? " AND r.refund_mode = 'split'" : '';
  const rWhere = `FROM pos_returns r JOIN pos_sales s ON s.id = r.sale_id WHERE s.channel = $3 AND ${rDay} BETWEEN $1::date AND $2::date${g}${src}${rPay}`;
  let ret = { count: 0, total: 0, tax: 0 }, retBy = { cash: 0, upi: 0, card: 0, gst: 0, nonGst: 0, offline: 0, online: 0 }, retDaily = [], retProducts = [], retUnits = 0, retCost = 0, retRev = 0;
  try {
    ret = await one(db, `SELECT COUNT(*)::int AS count, COALESCE(SUM(r.total), 0)::int AS total, COALESCE(SUM(r.tax), 0)::int AS tax ${rWhere}`, p);
    retBy = await one(db, `SELECT COALESCE(SUM(r.refund_cash), 0)::int AS cash, COALESCE(SUM(r.refund_upi), 0)::int AS upi, COALESCE(SUM(r.refund_card), 0)::int AS card,
      COALESCE(SUM(r.total) FILTER (WHERE s.is_gst), 0)::int AS gst, COALESCE(SUM(r.total) FILTER (WHERE NOT s.is_gst), 0)::int AS "nonGst",
      COALESCE(SUM(r.total) FILTER (WHERE s.source = 'offline'), 0)::int AS offline, COALESCE(SUM(r.total) FILTER (WHERE s.source = 'online'), 0)::int AS online ${rWhere}`, p);
    const it = await one(db, `SELECT COALESCE(SUM(ri.quantity), 0)::int AS units, COALESCE(SUM(ri.line_total - ri.discount), 0)::text AS rev, COALESCE(SUM(ri.quantity::bigint * COALESCE(i.cost_snapshot, 0)), 0)::text AS cost
      FROM pos_return_items ri JOIN pos_sale_items i ON i.id = ri.sale_item_id JOIN pos_returns r ON r.id = ri.return_id JOIN pos_sales s ON s.id = r.sale_id
      WHERE s.channel = $3 AND ${rDay} BETWEEN $1::date AND $2::date${g}${src}${rPay}`, p).catch(() => one(db, `SELECT COALESCE(SUM(ri.quantity), 0)::int AS units, COALESCE(SUM(ri.line_total - ri.discount), 0)::text AS rev, '0' AS cost
      FROM pos_return_items ri JOIN pos_returns r ON r.id = ri.return_id JOIN pos_sales s ON s.id = r.sale_id WHERE s.channel = $3 AND ${rDay} BETWEEN $1::date AND $2::date${g}${src}${rPay}`, p));
    retUnits = it.units; retRev = Number(it.rev); retCost = Number(it.cost);
    retDaily = await rows(db, `SELECT ${rDay}::text AS day, SUM(r.total)::int AS revenue ${rWhere} GROUP BY 1`, p);
    retProducts = await rows(db, `SELECT i.name_snapshot AS name, SUM(ri.quantity)::int AS qty, SUM(ri.line_total - ri.discount)::int AS revenue
      FROM pos_return_items ri JOIN pos_sale_items i ON i.id = ri.sale_item_id JOIN pos_returns r ON r.id = ri.return_id JOIN pos_sales s ON s.id = r.sale_id
      WHERE s.channel = $3 AND ${rDay} BETWEEN $1::date AND $2::date${g}${src}${rPay} GROUP BY i.name_snapshot`, p);
  } catch { /* migration 024 (returns) has not been run yet: nothing to subtract */ }
  // Revenue per payment method: a split bill's cash part counts as cash and its GPay part as GPay (never as a separate "split" pot).
  const byMethod = {};
  for (const m of ['cash', 'upi', 'card']) byMethod[m] = await one(db, `SELECT COUNT(*) FILTER (WHERE s.pay_${m} > 0)::int AS bills, COALESCE(SUM(s.pay_${m}), 0)::int AS amount FROM pos_sales s WHERE ${done} AND s.channel = $3 AND ${dayExpr} BETWEEN $1::date AND $2::date${g}${src}`, p);
  for (const m of ['cash', 'upi', 'card']) { byMethod[m].refunded = retBy[m] || 0; byMethod[m].expenses = expenseBy[m] }
  // bills paid with more than one method (their parts are already counted under each method above)
  const splitBills = await one(db, `SELECT COUNT(*)::int AS bills, COALESCE(SUM(s.total_amount), 0)::int AS amount FROM pos_sales s WHERE ${done} AND s.channel = $3 AND s.payment_mode = 'split' AND ${dayExpr} BETWEEN $1::date AND $2::date${g}${src}`, p);
  const grossRevenue = totals.revenue;
  totals.revenue -= ret.total; totals.tax -= ret.tax; totals.cash -= retBy.cash; totals.upi -= retBy.upi; totals.card -= retBy.card;
  totals.gstSales -= retBy.gst; totals.nonGstSales -= retBy.nonGst; totals.offlineSales -= retBy.offline; totals.onlineSales -= retBy.online;
  const unitsNet = units - retUnits;
  costs.soldUnits = unitsNet; costs.soldCost -= retCost; costs.margin -= (retRev - retCost);
  const expenseByCategory = channel === 'retail' ? await rows(db, `SELECT category, SUM(amount)::int AS amount, COUNT(*)::int AS entries FROM pos_expenses WHERE expense_date BETWEEN $1::date AND $2::date${ded} GROUP BY category ORDER BY amount DESC`, [from, to]) : [];
  const daily = await rows(db, `SELECT ${dayExpr}::text AS day, COUNT(*)::int AS bills, SUM(s.total_amount)::int AS revenue FROM pos_sales s WHERE ${done} AND ${range} GROUP BY 1 ORDER BY 1`, p);
  for (const d of retDaily) { const row = daily.find(x => x.day === d.day); if (row) row.revenue -= d.revenue; else daily.push({ day: d.day, bills: 0, revenue: -d.revenue }) }
  daily.sort((a, b) => a.day.localeCompare(b.day));
  const products = await rows(db, `
    SELECT i.name_snapshot AS name, SUM(i.quantity)::int AS qty, SUM(i.line_total - i.discount_alloc)::int AS revenue
    FROM pos_sale_items i JOIN pos_sales s ON s.id = i.sale_id WHERE ${done} AND ${range}
    GROUP BY i.name_snapshot ORDER BY revenue DESC, qty DESC LIMIT 5000`, p);
  for (const rp of retProducts) { const row = products.find(x => x.name === rp.name); if (row) { row.qty -= rp.qty; row.revenue -= rp.revenue } }
  products.sort((a, b) => b.revenue - a.revenue || b.qty - a.qty);
  const allProducts = products.filter(x => x.qty > 0 || x.revenue > 0); // the full leaderboard / Excel export; the dashboard cards use the top 15
  products.splice(15);
  const coupons = await rows(db, `
    SELECT s.coupon_code AS code, COUNT(*)::int AS uses, SUM(s.discount_amount)::int AS discount, SUM(s.total_amount)::int AS revenue
    FROM pos_sales s WHERE ${done} AND s.coupon_code IS NOT NULL AND ${range} GROUP BY s.coupon_code ORDER BY uses DESC`, p);
  const discountedList = await rows(db, `
    SELECT s.invoice_no AS "invoiceNo", s.bill_date::text AS "billDate", s.customer_name AS "customerName", s.customer_phone AS "customerPhone", s.coupon_code AS "couponCode",
           s.discount_amount AS discount, s.total_amount AS total, s.share_token AS "shareToken"
    FROM pos_sales s WHERE ${done} AND s.discount_amount > 0 AND ${range} ORDER BY s.id DESC LIMIT 300`, p);
  // current year by month and current week (Mon-Sun), independent of the selected period
  const today = istDate(), year = Number(today.slice(0, 4));
  const months = await rows(db, `SELECT EXTRACT(month FROM ${dayExpr})::int AS m, SUM(s.total_amount)::int AS revenue FROM pos_sales s WHERE ${done} AND s.channel = $1 AND ${dayExpr} BETWEEN $2::date AND $3::date${g} GROUP BY 1`, [channel, `${year}-01-01`, `${year}-12-31`]);
  const monthly = Array.from({ length: 12 }, (_, i) => months.find(r => r.m === i + 1)?.revenue ?? 0);
  const retYear = await rows(db, `SELECT EXTRACT(month FROM ${rDay})::int AS m, SUM(r.total)::int AS revenue FROM pos_returns r JOIN pos_sales s ON s.id = r.sale_id WHERE s.channel = $1 AND ${rDay} BETWEEN $2::date AND $3::date${g} GROUP BY 1`, [channel, `${year}-01-01`, `${year}-12-31`]).catch(() => []);
  for (const m of retYear) monthly[m.m - 1] -= m.revenue;
  const t = new Date(today + 'T00:00:00Z'), mon = new Date(t); mon.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7));
  const sun = new Date(mon); sun.setUTCDate(mon.getUTCDate() + 6);
  const iso = x => x.toISOString().slice(0, 10);
  const wk = await rows(db, `SELECT ${dayExpr}::text AS day, SUM(s.total_amount)::int AS revenue FROM pos_sales s WHERE ${done} AND s.channel = $1 AND ${dayExpr} BETWEEN $2::date AND $3::date${g} GROUP BY 1`, [channel, iso(mon), iso(sun)]);
  const retWeek = await rows(db, `SELECT ${rDay}::text AS day, SUM(r.total)::int AS revenue FROM pos_returns r JOIN pos_sales s ON s.id = r.sale_id WHERE s.channel = $1 AND ${rDay} BETWEEN $2::date AND $3::date${g} GROUP BY 1`, [channel, iso(mon), iso(sun)]).catch(() => []);
  const week = Array.from({ length: 7 }, (_, i) => { const d = new Date(mon); d.setUTCDate(mon.getUTCDate() + i); return (wk.find(r => r.day === iso(d))?.revenue ?? 0) - (retWeek.find(r => r.day === iso(d))?.revenue ?? 0) });
  const jan1 = new Date(Date.UTC(year, 0, 1)), weekNo = Math.ceil(((t - jan1) / 86400000 + ((jan1.getUTCDay() + 6) % 7) + 1) / 7);
  return { from, to, channel, gst, source, payment, ...totals, grossRevenue, returned: ret, returnedBy: retBy, units: unitsNet, expenses, expenseBy, expenseByCategory, costs, cogs: costs.soldCost, gross: totals.revenue - costs.soldCost, net: totals.revenue - costs.soldCost - expenses, average: totals.bills ? Math.round(totals.revenue / totals.bills) : 0,
    topProduct: products[0]?.name ?? null, daily, products, allProducts, byMethod, splitBills, coupons, discountedList, year, monthly, week, weekNo };
}

// ---- expenses ----
export const DEFAULT_DEDUCT = { modes: { cash: true, upi: true, card: true }, skip: [] };
export async function expenseDeduct(db) {
  const d = await getSetting(db, 'expense_deduct', null);
  return { modes: { ...DEFAULT_DEDUCT.modes, ...(d?.modes || {}) }, skip: Array.isArray(d?.skip) ? d.skip.map(Number).filter(Boolean) : [] };
}
// SQL filter for the expenses that analytics subtracts
const deductSql = d => {
  const modes = Object.entries(d.modes).filter(([, on]) => on).map(([m]) => `'${m.replace(/[^a-z]/g, '')}'`);
  return ` AND payment_mode IN (${modes.length ? modes.join(',') : "''"})${d.skip.length ? ` AND id NOT IN (${d.skip.map(Number).join(',')})` : ''}`;
};
// Money left in each payment mode, over all time: taken on bills (retail and wholesale) plus deposits on open advance orders,
// less refunds and every expense, whether or not analytics subtracts it.
export async function modeBalances(db) {
  const M = ['cash', 'upi', 'card'], out = { cash: 0, upi: 0, card: 0 };
  const add = (r, sign) => { for (const m of M) out[m] += sign * Number(r?.[m] || 0) };
  add(await one(db, "SELECT SUM(pay_cash)::text AS cash, SUM(pay_upi)::text AS upi, SUM(pay_card)::text AS card FROM pos_sales WHERE status = 'completed'"), 1);
  add(await one(db, "SELECT SUM(r.refund_cash)::text AS cash, SUM(r.refund_upi)::text AS upi, SUM(r.refund_card)::text AS card FROM pos_returns r JOIN pos_sales s ON s.id = r.sale_id WHERE s.status = 'completed'"), -1);
  for (const a of await rows(db, "SELECT deposit, deposit_mode, to_jsonb(a) -> 'deposit_split' AS dsplit FROM pos_advances a WHERE status IN ('pending', 'ready')")) add(depositSplitOf(a), 1);
  for (const x of await rows(db, 'SELECT payment_mode AS m, SUM(amount)::text AS n FROM pos_expenses GROUP BY payment_mode')) if (x.m in out) out[x.m] -= Number(x.n);
  return out;
}
export const listExpenses = async (db, from, to) => { const d = await expenseDeduct(db); return (await rows(db, `SELECT id, title, category, amount, payment_mode AS "paymentMode", notes, expense_date::text AS date FROM pos_expenses WHERE expense_date BETWEEN $1::date AND $2::date ORDER BY expense_date DESC, id DESC LIMIT 500`, [from, to])).map(x => ({ ...x, subtract: d.modes[x.paymentMode] !== false && !d.skip.includes(x.id) })) };

export const getSetting = async (db, key, fallback) => (await one(db, 'SELECT value FROM pos_settings WHERE key = $1', [key]))?.value ?? fallback;
export const putSetting = (db, key, value) => db.query('INSERT INTO pos_settings (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()', [key, JSON.stringify(value)]);

// Customers whose birthday falls within the next `days` days, for birthday offers (from the Customers list).
export function birthdays(db, days = 30) {
  const today = `(now() AT TIME ZONE '${TZ}')::date`;
  // Day is clamped to the month's real length, so only a 29 Feb birthday moves (to 28 Feb in non-leap years).
  const nb = y => {
    const yr = `EXTRACT(year FROM ${today})::int + ${y}`, mo = 'EXTRACT(month FROM dob)::int';
    return `make_date(${yr}, ${mo}, LEAST(EXTRACT(day FROM dob)::int, EXTRACT(day FROM (make_date(${yr}, ${mo}, 1) + interval '1 month' - interval '1 day'))::int))`;
  };
  return rows(db, `
    WITH nxt AS (
      SELECT phone, name, dob, CASE WHEN ${nb(0)} >= ${today} THEN ${nb(0)} ELSE ${nb(1)} END AS next_birthday FROM pos_customers WHERE dob IS NOT NULL
    )
    SELECT phone, name, dob::text AS dob, next_birthday::text AS "nextBirthday", (next_birthday - ${today})::int AS "daysAway"
    FROM nxt WHERE next_birthday - ${today} <= $1 ORDER BY next_birthday, name`, [days]);
}

// ---- customers ----
export const listCustomers = (db, q = '') => {
  const like = `%${q.replace(/[\\%_]/g, m => '\\' + m)}%`;
  return rows(db, `
    SELECT c.id, c.name, c.phone, c.dob::text AS dob, c.notes, c.created_at AS "createdAt",
           (SELECT s2.customer_address FROM pos_sales s2 WHERE ${PHONE_SQL('s2.customer_phone')} = c.phone AND COALESCE(s2.customer_address, '') <> '' ORDER BY s2.id DESC LIMIT 1) AS address,
           COALESCE(st.bills, 0)::int AS bills, COALESCE(st.spent, 0)::int AS spent
    FROM pos_customers c
    LEFT JOIN LATERAL (SELECT COUNT(*) AS bills, SUM(s.total_amount) AS spent FROM pos_sales s WHERE s.status = 'completed' AND ${PHONE_SQL('s.customer_phone')} = c.phone) st ON true
    WHERE $1 = '' OR c.name ILIKE $2 OR c.phone LIKE $2 ORDER BY c.id DESC LIMIT 500`, [q.trim(), like]);
};

// ---- stock adjustments (Restock / Return add, Loss deducts, Reconcile sets the exact count) ----
export async function adjustStock(db, user, { variantId, type, qty, note }) {
  return db.tx(async t => {
    const v = await one(t, 'SELECT stock_quantity AS stock FROM product_variants WHERE id = $1 FOR UPDATE', [variantId]);
    if (!v) throw new HttpError(404, 'Variant not found');
    const next = type === 'reconcile' ? qty : type === 'loss' ? v.stock - qty : v.stock + qty;
    if (next < 0) throw new HttpError(400, `Only ${v.stock} in stock, cannot remove ${qty}`, 'insufficient_stock');
    const delta = next - v.stock;
    await t.query('UPDATE product_variants SET stock_quantity = $2 WHERE id = $1', [variantId, next]);
    if (delta) await t.query('INSERT INTO inventory_movements (variant_id, quantity_change, reason, reference_id) VALUES ($1,$2,$3,$4)', [variantId, delta, 'pos_' + type, note ? note.slice(0, 100) : null]);
    await audit(t, user.id, 'pos.stock', 'variant', variantId, { type, from: v.stock, to: next, note: note || undefined });
    return { stock: next, before: v.stock };
  });
}

// ---- stock movements: every change to stock, with the level before and after ----
const KNOWN_REASONS = ['initial_stock', 'pos_sale', 'pos_void', 'pos_restock', 'pos_return', 'pos_loss', 'pos_reconcile', 'order_reserved', 'order_released'];
const MOVE_TYPES = { opening: ['initial_stock'], sale: ['pos_sale'], online: ['order_reserved', 'order_released'], restock: ['pos_restock', 'pos_return', 'pos_void'], loss: ['pos_loss'], count: ['pos_reconcile'] };
export async function stockMovements(db, { from, to, q = '', type = 'all', limit = 500 }) {
  const like = `%${q.replace(/[\\%_]/g, m => '\\' + m)}%`;
  const reasons = MOVE_TYPES[type] ?? null;
  const base = `
    WITH m AS (
      SELECT im.id, im.created_at, im.variant_id, im.quantity_change, im.reason, im.reference_id, v.stock_quantity AS stock_now,
             SUM(im.quantity_change) OVER (PARTITION BY im.variant_id ORDER BY im.id) AS cum, SUM(im.quantity_change) OVER (PARTITION BY im.variant_id) AS total
      FROM inventory_movements im JOIN product_variants v ON v.id = im.variant_id),
    r AS (
      SELECT m.id, m.created_at AS "at", p.name, v.size, v.color, v.sku, m.reason, m.quantity_change AS change, m.reference_id AS ref,
             (m.stock_now - (m.total - m.cum))::int AS after, (m.stock_now - (m.total - m.cum) - m.quantity_change)::int AS before
      FROM m JOIN product_variants v ON v.id = m.variant_id JOIN products p ON p.id = v.product_id
      WHERE (m.created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $1::date AND $2::date
        AND ($3 = '' OR p.name ILIKE $4 OR v.sku ILIKE $4 OR COALESCE(m.reference_id, '') ILIKE $4)
        AND ($5::text[] IS NULL OR m.reason = ANY($5))
        AND ($6::boolean IS NOT TRUE OR m.reason <> ALL($7)))`;
  const args = [from, to, q.trim(), like, reasons, type === 'manual', KNOWN_REASONS];
  const list = await rows(db, base + ` SELECT * FROM r ORDER BY id DESC LIMIT ${Math.min(limit, 2000)}`, args);
  const s = await one(db, base + `
    SELECT COALESCE(SUM(change) FILTER (WHERE change > 0 AND reason NOT IN ('pos_void', 'order_released')), 0)::int AS incoming,
           COALESCE(-SUM(change) FILTER (WHERE reason IN ('pos_sale', 'pos_void')), 0)::int AS sold,
           COALESCE(-SUM(change) FILTER (WHERE reason = 'pos_loss'), 0)::int AS lost,
           COALESCE(SUM(change), 0)::int AS net, COUNT(*)::int AS count FROM r`, args);
  return { summary: s, rows: list };
}

// ---- products with their variants (inventory screen) ----
export const listProducts = async (db, q = '', onlyId = null) => {
  const costSql = (await hasCostColumns(db)) ? 'p.cost_price' : '0';
  const vcSql = (await hasVariantCost(db)) ? "'costOverride', v.cost_override, 'cost', COALESCE(v.cost_override, " + costSql + ")" : "'costOverride', NULL, 'cost', " + costSql;
  const like = `%${q.replace(/[\\%_]/g, m => '\\' + m)}%`;
  return rows(db, `
    SELECT p.id, p.slug, p.name, p.status, p.base_price AS price, ${costSql}::int AS "costPrice", p.tax_rate AS "taxRate", p.description, p.material, p.featured, p.best_seller AS "bestSeller", p.is_sample AS "isSample", p.low_stock_alert AS "lowAlert", p.weight_grams AS "weightGrams",
           COALESCE((SELECT json_agg(col.slug ORDER BY col.display_order) FROM collection_products cp JOIN collections col ON col.id = cp.collection_id WHERE cp.product_id = p.id), '[]'::json) AS collections,
           c.name AS category, c.slug AS "categorySlug",
           (SELECT image_url FROM product_images i WHERE i.product_id = p.id ORDER BY i.display_order, i.id LIMIT 1) AS image,
           COALESCE((SELECT SUM(v.stock_quantity) FROM product_variants v WHERE v.product_id = p.id), 0)::int AS stock,
           COALESCE((SELECT json_agg(json_build_object('id', v.id, 'sku', v.sku, 'size', v.size, 'color', v.color, 'stock', v.stock_quantity, 'price', COALESCE(v.price_override, p.base_price), 'priceOverride', v.price_override, 'weightGrams', v.weight_grams, ${vcSql}, 'active', v.active) ORDER BY v.id)
                     FROM product_variants v WHERE v.product_id = p.id), '[]'::json) AS variants
    FROM products p LEFT JOIN categories c ON c.id = p.category_id
    WHERE ($3::int IS NULL OR p.id = $3) AND ($1 = '' OR p.name ILIKE $2 OR c.name ILIKE $2 OR upper(c.code) = upper($1) OR EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id AND v.sku ILIKE $2))
    ORDER BY p.id LIMIT 400`, [q.trim(), like, onlyId]); // first added first
};

// ---- shop details printed on invoices (also used by the public invoice page) ----
const INVOICE_DEFAULTS = { gstin: '', showGstRetail: false, showGstWholesale: false, deliveryPresets: [], state: 'Tamil Nadu (33)',
  terms: 'Custom-stitched and altered garments are made to order and are non-returnable.', hsn: '',
  shopName: '', shopAddress: '', shopPhone: '', shopEmail: '', ownerName: '', ownerPhone: '', whatsapp: '', city: '', hours: '', shopNameTamil: '', instagram: '', accent: '' };
export const invoiceDefaults = INVOICE_DEFAULTS;
export async function shopInfo(db) {
  const st = (await one(db, "SELECT value FROM store_settings WHERE key = 'store'"))?.value ?? {};
  const logo = (await one(db, "SELECT value FROM store_settings WHERE key = 'branding'"))?.value?.logo ?? null;
  const cfg = { ...INVOICE_DEFAULTS, ...(await getSetting(db, 'invoice', {})) };
  const ig = (await one(db, "SELECT value FROM store_settings WHERE key = 'social'"))?.value?.instagram?.handle ?? null;
  // Bills follow Website & store location (Settings); the old bill-only shop profile values are only a fallback.
  const lines = String(cfg.shopAddress || '').split('\n').map(s => s.trim()).filter(Boolean);
  const addr = Array.isArray(st.address) && st.address.length ? st.address : lines;
  return { name: st.name || cfg.shopName || 'DHANYAS BOUTIQUE', address: addr, phone: st.phone || cfg.shopPhone || null, email: st.email || cfg.shopEmail || null, logo,
    accent: cfg.accent || '', ownerName: st.owner || cfg.ownerName || '', city: cfg.city || '', hours: st.hours?.label || cfg.hours || '', whatsapp: cfg.whatsapp || '', instagram: ig || cfg.instagram || '', shopNameTamil: cfg.shopNameTamil || '',
    gstin: cfg.gstin || '', showGst: { retail: !!cfg.showGstRetail, wholesale: !!cfg.showGstWholesale }, deliveryPresets: cfg.deliveryPresets ?? [], state: cfg.state, terms: cfg.terms, hsn: cfg.hsn || '' };
}

// ---- advance orders: booked with a deposit now, billed (and stock taken) when the customer collects ----
const advCols = `a.code, a.status, a.customer_name AS "customerName", a.customer_phone AS "customerPhone", a.customer_address AS "customerAddress",
  a.is_gst AS "isGst", a.gst_rate AS "gstRate", a.discount_type AS "discountType", a.discount_value AS "discountValue", a.delivery_fee AS "deliveryFee",
  a.subtotal, a.discount_amount AS discount, a.tax_amount AS tax, a.total_amount AS total, a.deposit, (a.total_amount - a.deposit) AS balance, a.deposit_mode AS "depositMode", to_jsonb(a) -> 'deposit_split' AS "depositSplit",
  a.delivery_date::text AS "deliveryDate", to_jsonb(a) ->> 'coupon_code' AS "couponCode", a.notes, a.finalized_invoice AS "invoiceNo", a.created_at AS "createdAt", a.finalized_at AS "finalizedAt", a.cancelled_at AS "cancelledAt"`;

// Migration 044 adds pos_advances.coupon_code; until it is applied the coupon still sets the discount, only its code is not kept.
let advCouponKnown = false, advCouponAt = 0;
async function hasAdvanceCoupon(q) {
  if (advCouponKnown) return true;
  if (Date.now() - advCouponAt < 60_000) return false;
  advCouponAt = Date.now();
  advCouponKnown = !!(await one(q, `SELECT 1 AS x FROM information_schema.columns WHERE table_name = 'pos_advances' AND column_name = 'coupon_code'`));
  return advCouponKnown;
}

export async function createAdvance(db, user, d) {
  const code = await db.tx(async t => {
    const lines = await resolveLines(t, d.items, { checkStock: true });
    // a coupon is checked and its use counted now, like on a normal bill; the order keeps its code
    let { discountType, discountValue } = d, couponCode = null;
    if (d.couponCode) {
      const c = await one(t, 'SELECT * FROM pos_coupons WHERE upper(code) = upper($1) FOR UPDATE', [d.couponCode]);
      const problem = couponProblem(c, lines.reduce((s, l) => s + l.price * l.qty, 0));
      if (problem) throw new HttpError(400, problem, 'bad_coupon');
      const access = await couponAccessProblem(t, c, d.customerPhone);
      if (access) throw new HttpError(400, access, 'bad_coupon');
      ({ discount_type: discountType, discount_value: discountValue, code: couponCode } = c);
      await t.query('UPDATE pos_coupons SET used_count = used_count + 1 WHERE id = $1', [c.id]);
    }
    d = { ...d, discountType, discountValue };
    const bill = computeBill(lines, { isGst: d.isGst, gstRate: d.gstRate ?? null, discountType, discountValue, deliveryFee: d.deliveryFee, inclusive: !!d.gstInclusive });
    if (d.deposit > bill.total) throw new HttpError(400, 'The advance cannot be more than the bill total', 'bad_deposit');
    const dep = splitOf(d.depositMode, d.deposit, d.depositSplit, 'deposit');
    const depModes = Object.keys(dep).filter(k => dep[k] > 0);
    if (depModes.length > 1 && !(await hasDepositSplit(t))) throw new HttpError(409, 'Split deposits need a one-time database update first (migration 021).', 'split_not_ready');
    const depositMode = depModes.length === 1 ? depModes[0] : depModes.sort((x, y) => dep[y] - dep[x])[0] ?? 'cash';
    let number = '';
    for (let i = 0; i < 12 && !number; i++) {
      const c = `DEP-${istDate().slice(0, 4)}-${String(crypto.randomInt(0, 100000)).padStart(5, '0')}`;
      if (!await one(t, 'SELECT 1 AS x FROM pos_advances WHERE code = $1', [c])) number = c;
    }
    if (!number) throw new HttpError(500, 'Could not create an advance order number. Please try again.');
    const items = lines.map(l => ({ variantId: l.variantId, name: l.name, sku: l.sku, size: l.size, color: l.color, price: l.price, qty: l.qty, taxRate: l.taxRate, ...(l.measure ? { measure: l.measure } : {}) }));
    await t.query(`INSERT INTO pos_advances (code, customer_name, customer_phone, customer_address, is_gst, gst_rate, discount_type, discount_value, delivery_fee, items,
        subtotal, discount_amount, tax_amount, total_amount, deposit, deposit_mode, delivery_date, notes, created_by, gst_inclusive)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)`,
      [number, d.customerName, d.customerPhone, d.customerAddress ?? '', d.isGst, d.isGst ? (d.gstRate ?? null) : null, d.discountType, d.discountValue, d.deliveryFee, JSON.stringify(items),
        bill.subtotal, bill.discount, bill.tax, bill.total, d.deposit, depositMode, d.deliveryDate ?? null, d.notes ?? null, user.id, !!d.gstInclusive]);
    if (depModes.length > 1) await t.query('UPDATE pos_advances SET deposit_split = $2 WHERE code = $1', [number, JSON.stringify(dep)]);
    if (couponCode && await hasAdvanceCoupon(t)) await t.query('UPDATE pos_advances SET coupon_code = $2 WHERE code = $1', [number, couponCode]);
    const ph = normPhone(d.customerPhone);
    if (ph) await t.query(`INSERT INTO pos_customers (name, phone, dob) VALUES ($1,$2,$3) ON CONFLICT (phone) DO UPDATE SET name = COALESCE(NULLIF(EXCLUDED.name, ''), pos_customers.name), dob = COALESCE(EXCLUDED.dob, pos_customers.dob), updated_at = now()`, [d.customerName, ph, d.customerDob ?? null]);
    await audit(t, user.id, 'pos.advance.create', 'pos_advance', number, { total: bill.total, deposit: d.deposit });
    return number;
  });
  return getAdvance(db, code);
}

export async function getAdvance(q, code) {
  const a = await one(q, `SELECT ${advCols}, a.items FROM pos_advances a WHERE a.code = $1`, [code]);
  return a;
}

export const listAdvances = (db, { status = 'all', q = '' }) => {
  const like = `%${q.replace(/[\\%_]/g, m => '\\' + m)}%`;
  return rows(db, `SELECT ${advCols}, jsonb_array_length(a.items)::int AS "itemCount", (SELECT string_agg(((e->>'qty') || '× ' || (e->>'name')), ', ') FROM jsonb_array_elements(a.items) e) AS "itemsText" FROM pos_advances a
    WHERE ($1 = 'all' OR a.status = $1) AND ($2 = '' OR a.code ILIKE $3 OR a.customer_name ILIKE $3 OR a.customer_phone ILIKE $3 OR a.status ILIKE $3 OR a.items::text ILIKE $3)
    ORDER BY a.created_at DESC, a.id DESC LIMIT 300`, [status, q.trim(), like]);
};

export async function setAdvanceStatus(db, user, code, status) {
  const a = await one(db, 'SELECT id, status FROM pos_advances WHERE code = $1', [code]);
  if (!a) throw new HttpError(404, 'Advance order not found');
  if (a.status === 'completed') throw new HttpError(409, 'This advance order is already billed', 'already_completed');
  if (a.status === 'cancelled') throw new HttpError(409, 'This advance order was cancelled', 'cancelled');
  await db.query("UPDATE pos_advances SET status = $2, cancelled_at = CASE WHEN $2 = 'cancelled' THEN now() ELSE NULL END WHERE id = $1", [a.id, status]);
  const cc = status === 'cancelled' ? (await one(db, "SELECT to_jsonb(a) ->> 'coupon_code' AS c FROM pos_advances a WHERE a.id = $1", [a.id]))?.c : null;
  if (cc) await db.query('UPDATE pos_coupons SET used_count = GREATEST(used_count - 1, 0) WHERE upper(code) = upper($1)', [cc]);
  await audit(db, user.id, 'pos.advance.' + status, 'pos_advance', code);
  return getAdvance(db, code);
}

// Collecting the balance bills the order: a real sale is created (stock is taken now, at the price agreed at booking), the deposit is counted
// under the mode it was paid in and the balance under `balanceMode`. A retry returns the same invoice.
export async function finalizeAdvance(db, user, code, { balanceMode, balanceSplit, paymentRef, cashReceived }) {
  const a = await one(db, `SELECT a.*, to_jsonb(a) -> 'deposit_split' AS dsplit FROM pos_advances a WHERE a.code = $1`, [code]);
  if (!a) throw new HttpError(404, 'Advance order not found');
  if (a.status === 'cancelled') throw new HttpError(409, 'This advance order was cancelled', 'cancelled');
  const balance = a.total_amount - a.deposit;
  const dep = depositSplitOf(a), bal = splitOf(balanceMode, balance, balanceSplit, 'balance');
  if (cashReceived != null && bal.cash > 0 && cashReceived < bal.cash) throw new HttpError(400, 'Cash received is less than the cash part of the balance', 'short_cash');
  const b = { cash: dep.cash + bal.cash, upi: dep.upi + bal.upi, card: dep.card + bal.card };
  const modes = Object.keys(b).filter(k => b[k] > 0);
  const paymentMode = modes.length > 1 ? 'split' : (modes[0] ?? balanceMode);
  const sale = await createSale(db, user, {
    idempotencyKey: `advance-${a.id}-final`, channel: 'retail', source: 'offline', trusted: true,
    items: a.items.map(i => i.variantId ? { variantId: i.variantId, qty: i.qty, price: i.price, taxRate: i.taxRate, ...(i.measure ? { measure: i.measure } : {}) } : { name: i.name, sku: i.sku, price: i.price, qty: i.qty, taxRate: i.taxRate, ...(i.measure ? { measure: i.measure } : {}) }),
    customerName: a.customer_name, customerPhone: a.customer_phone, customerAddress: a.customer_address, isGst: a.is_gst, gstRate: a.gst_rate ?? undefined, gstInclusive: a.gst_inclusive,
    discountType: a.discount_type, discountValue: a.discount_value, deliveryFee: a.delivery_fee, paymentMode, bookedCoupon: a.coupon_code ?? null, cashTendered: paymentMode === 'cash' ? a.total_amount : undefined,
    payments: { cash: b.cash, upi: b.upi, card: b.card }, paymentRef, notes: `Advance order ${code}${a.notes ? ' · ' + a.notes : ''}`,
  });
  // cash handed over for the balance and the change given back
  if (cashReceived != null && bal.cash > 0 && cashReceived > bal.cash) await db.query('UPDATE pos_sales SET cash_tendered = $2, change_given = $3 WHERE invoice_no = $1', [sale.invoiceNo, dep.cash + cashReceived, cashReceived - bal.cash]);
  await db.query("UPDATE pos_advances SET status = 'completed', finalized_invoice = $2, finalized_at = COALESCE(finalized_at, now()) WHERE id = $1", [a.id, sale.invoiceNo]);
  await audit(db, user.id, 'pos.advance.finalize', 'pos_advance', code, { invoice: sale.invoiceNo });
  // read the bill again now that it is linked to this advance order, so it carries the deposit / balance breakdown
  return { advance: await getAdvance(db, code), sale: (await getSale(db, sale.invoiceNo)) ?? sale };
}

// Correct an invoice after billing: customer details, bill date and the note. Money, items and stock are never changed here (use Return / Void for that).
export async function editSale(db, user, invoice, d) {
  await db.tx(async t => {
    const s = await one(t, 'SELECT id, status, web_order_id, is_gst, gst_rate, tax_inclusive, discount_type, discount_value, delivery_fee, payment_mode, total_amount FROM pos_sales WHERE invoice_no = $1 FOR UPDATE', [invoice]);
    const bl = d.billing ?? {}; // invoice type, GST, discount and delivery edited together with the items
    const flags = { isGst: bl.isGst ?? s.is_gst, gstRate: bl.isGst === false ? null : (bl.gstRate !== undefined ? bl.gstRate : s.gst_rate ?? null), inclusive: bl.gstInclusive ?? s.tax_inclusive, discountType: bl.discountType ?? s.discount_type, discountValue: bl.discountValue ?? s.discount_value, deliveryFee: bl.deliveryFee ?? s.delivery_fee };
    if (!s) throw new HttpError(404, 'Invoice not found');
    if (s.status === 'voided') throw new HttpError(409, 'A voided invoice cannot be edited');
    if (d.items?.length || d.addItems?.length || d.billing) {
      d.items ??= [];
      // Item edit: change quantities / prices (0 removes a line), and add new lines from inventory. Stock follows: fewer pieces go back on the shelf, more pieces are taken off it.
      if (s.web_order_id) throw new HttpError(409, 'Items of a website order cannot be edited. Use Return for those.', 'web_order');
      if (await one(t, 'SELECT 1 AS x FROM pos_returns WHERE sale_id = $1 LIMIT 1', [s.id])) throw new HttpError(409, 'This bill already has returns, so its items cannot be edited', 'has_returns');
      const old = await rows(t, 'SELECT * FROM pos_sale_items WHERE sale_id = $1 ORDER BY id', [s.id]);
      const lines = [];
      for (const o of old) {
        const ch = d.items.find(x => x.id === o.id);
        const qty = ch ? ch.quantity : o.quantity, grossUnit = s.tax_inclusive ? Math.round((o.line_total + o.tax_amount) / o.quantity) : o.unit_price, price = ch?.unitPrice ?? grossUnit;
        if (qty > 0) lines.push({ o, qty, price, rate: ch?.taxRate });
        const delta = o.quantity - qty; // + puts stock back, - takes more
        if (o.variant_id && delta !== 0) {
          const u = await t.query('UPDATE product_variants SET stock_quantity = stock_quantity + $1 WHERE id = $2 AND stock_quantity + $1 >= 0 RETURNING stock_quantity', [delta, o.variant_id]);
          if (!u.rows.length) throw new HttpError(409, `Not enough stock of ${o.name_snapshot} for that quantity`, 'insufficient_stock');
          await t.query('INSERT INTO inventory_movements (variant_id, quantity_change, reason, reference_id) VALUES ($1,$2,$3,$4)', [o.variant_id, delta, 'pos_edit', invoice]);
        }
      }
      // New lines from inventory: priced from the database (the client only names the size and quantity); stock is taken now.
      for (const a of d.addItems ?? []) {
        const v = await one(t, `SELECT v.id AS variant_id, v.product_id, v.sku, v.size, v.color, v.stock_quantity, COALESCE(v.price_override, p.base_price) AS price, p.name, p.tax_rate,
            COALESCE((to_jsonb(v) ->> 'cost_override')::int, (to_jsonb(p) ->> 'cost_price')::int) AS cost
          FROM product_variants v JOIN products p ON p.id = v.product_id WHERE v.id = $1`, [a.variantId]);
        if (!v) throw new HttpError(404, 'That product is no longer in the inventory', 'no_variant');
        const u = await t.query('UPDATE product_variants SET stock_quantity = stock_quantity - $1 WHERE id = $2 AND stock_quantity >= $1 RETURNING stock_quantity', [a.qty, v.variant_id]);
        if (!u.rows.length) throw new HttpError(409, `Only ${v.stock_quantity} of ${v.name} (${v.size}) in stock`, 'insufficient_stock');
        await t.query('INSERT INTO inventory_movements (variant_id, quantity_change, reason, reference_id) VALUES ($1,$2,$3,$4)', [v.variant_id, -a.qty, 'pos_edit', invoice]);
        lines.push({ qty: a.qty, price: v.price, o: { product_id: v.product_id, variant_id: v.variant_id, name_snapshot: v.name, sku_snapshot: v.sku, variant_snapshot: { size: v.size, color: v.color }, tax_rate: v.tax_rate, cost_snapshot: v.cost ?? null } });
      }
      if (!lines.length) throw new HttpError(400, 'A bill needs at least one item. Void the bill instead.', 'no_items');
      const bill = computeBill(lines.map(l => ({ price: l.price, qty: l.qty, taxRate: Number(l.rate ?? l.o.tax_rate) })), { isGst: flags.isGst, gstRate: flags.gstRate, discountType: flags.discountType, discountValue: flags.discountValue, deliveryFee: flags.deliveryFee, inclusive: flags.inclusive });
      for (const o of old) await t.query('DELETE FROM pos_sale_items WHERE id = $1', [o.id]);
      for (const [n, l] of lines.entries()) {
        const b = bill.lines[n], o = l.o;
        await t.query(`INSERT INTO pos_sale_items (sale_id, product_id, variant_id, name_snapshot, sku_snapshot, variant_snapshot, unit_price, quantity, line_total, discount_alloc, tax_rate, tax_amount, cost_snapshot)
                       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`, [s.id, o.product_id, o.variant_id, o.name_snapshot, o.sku_snapshot, JSON.stringify(o.variant_snapshot ?? {}), l.price, l.qty, b.lineTotal, b.alloc, b.taxRate, b.tax, o.cost_snapshot ?? null]);
      }
      const mode = d.payment?.mode ?? s.payment_mode;
      if (bill.total !== s.total_amount && mode === 'split' && !d.payment) throw new HttpError(400, 'The total changed. Say how the bill is paid now (cash, GPay / UPI, card or a split).', 'need_payment');
      let sp = d.payment?.split ?? {};
      if (mode === 'split') { // one method may be left null: it takes whatever the others do not cover
        const keys = ['cash', 'upi', 'card'], rest = keys.filter(k => sp[k] === null);
        if (rest.length === 1) { const others = keys.filter(k => k !== rest[0]).reduce((t, k) => t + (sp[k] || 0), 0); if (others > bill.total) throw new HttpError(400, 'The split is more than the new bill total', 'bad_split'); sp = { ...sp, [rest[0]]: bill.total - others } }
        sp = { cash: sp.cash || 0, upi: sp.upi || 0, card: sp.card || 0 };
      }
      const pay = settle(bill.total, { mode, ...sp, tendered: bill.total });
      await t.query('UPDATE pos_sales SET subtotal = $2, discount_amount = $3, tax_amount = $4, total_amount = $5, payment_mode = $6, pay_cash = $7, pay_upi = $8, pay_card = $9, cash_tendered = $10, change_given = 0, is_gst = $11, gst_rate = $12, tax_inclusive = $13, discount_type = $14, discount_value = $15, delivery_fee = $16 WHERE id = $1',
        [s.id, bill.subtotal, bill.discount, bill.tax, bill.total, mode, pay.cash, pay.upi, pay.card, pay.tendered, flags.isGst, flags.isGst ? flags.gstRate : null, !!(flags.isGst && flags.inclusive), flags.discountType, flags.discountValue, flags.deliveryFee]);
    }
    await t.query(`UPDATE pos_sales SET customer_name = COALESCE($2, customer_name), customer_phone = COALESCE($3, customer_phone), customer_address = COALESCE($4, customer_address),
      bill_date = COALESCE($5::date, bill_date), notes = COALESCE($6, notes), edited_at = now() WHERE id = $1`,
      [s.id, d.customerName ?? null, d.customerPhone ?? null, d.customerAddress ?? null, d.billDate ?? null, d.notes ?? null]);
    await audit(t, user.id, 'pos.sale_edit', 'pos_sales', invoice, d.items?.length || d.addItems?.length || d.billing ? { items: true, added: d.addItems?.length || 0, billing: !!d.billing } : {});
  });
  return getSale(db, invoice);
}
