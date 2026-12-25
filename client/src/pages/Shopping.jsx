import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../context/App';
import { api } from '../lib/api';
import { inr } from '../lib/format';
import ProductCard from '../components/ProductCard3D';
import { BagLines, BagTotals, ShippingNote } from '../components/CartDrawer';
import InvoiceDownload from '../components/InvoiceDownload';
import GoogleSignIn from '../components/GoogleSignIn';
import { ReviewModal } from '../components/CustomerReviews';

export function Wishlist() {
  const { wish } = useApp();
  const key = wish.join(',');
  const [items, setItems] = useState(null);
  useEffect(() => {
    if (!wish.length) { setItems([]); return }
    let dead = false;
    api(`/products?slugs=${encodeURIComponent(key)}&limit=48`).then(d => !dead && setItems(d.items)).catch(() => !dead && setItems([]));
    return () => { dead = true };
  }, [key]); // eslint-disable-line
  const shown = items?.filter(p => wish.includes(p.slug));
  // Every best seller under the saved pieces, so a short (or empty) wishlist never looks bare. Featured pieces only stand in when there are no best sellers.
  // Eight show at first (two rows on desktop); LOAD MORE adds eight more.
  const [picks, setPicks] = useState([]); const [count, setCount] = useState(8);
  useEffect(() => {
    let dead = false;
    api('/products?flag=best&limit=48').catch(() => ({}))
      .then(best => best.items?.length ? best : api('/products?featured=1&stock=1&limit=48').catch(() => ({})))
      .then(d => { if (!dead) setPicks(d.items || []) });
    return () => { dead = true };
  }, []);
  const all = picks.filter(p => !wish.includes(p.slug)); const more = all.slice(0, count);
  return (
    <div className="catalog">
      <header className="cat-hero"><div className="cat-hero-in"><p className="eyebrow">WISHLIST</p><h1 className="serif">Saved for <em>later.</em></h1><p className="ph-title">My Wishlist {shown ? `(${shown.length})` : ''}</p></div></header>
      {!shown && <p className="muted page-pad">Loading…</p>}
      {shown && !shown.length && <div className="empty"><p className="serif big">Nothing saved yet.</p><p className="muted">Tap the heart on any piece to keep it here.</p><Link className="btn" to="/shop">EXPLORE THE COLLECTION</Link></div>}
      <div className="pgrid cols-3">{shown?.map(p => <ProductCard key={p.id} p={p} />)}</div>
      {shown && more.length > 0 && (
        <section className="related wish-more" aria-labelledby="wish-more-h">
          <h2 id="wish-more-h" className="serif">{shown.length ? 'You may also love' : 'Our best sellers'}</h2>
          <div className="pgrid cols-4">{more.map(p => <ProductCard key={p.id} p={p} />)}</div>
          {all.length > count && <div className="center wish-load"><button type="button" className="btn dark" onClick={() => setCount(c => c + 8)}>LOAD MORE</button></div>}
        </section>)}
    </div>
  );
}

export function CartPage() {
  const { cart, bagSubtotal, cartInfo, user } = useApp();
  return (
    <div className="cart-page">
      <h1 className="serif">Your Bag</h1><p className="ph-title">Your Cart ({cart.reduce((a, i) => a + i.qty, 0)})</p>
      {!cart.length ? (
        <div className="empty"><p className="serif big">Your bag is empty.</p><Link className="btn dark" to="/shop">EXPLORE THE COLLECTION</Link></div>
      ) : (
        <div className="cart-cols">
          <BagLines />
          <aside className="summary">
            <h2 className="eyebrow">Summary</h2>
            <BagTotals />
            {cartInfo.hasIssues && <p role="alert" className="err small">Some items in your bag need attention before checkout.</p>}
            <Link className="btn solid wide" to={user ? '/checkout' : '/login?next=/checkout'} aria-disabled={cartInfo.hasIssues}>{user ? 'PROCEED TO CHECKOUT' : 'SIGN IN TO CHECKOUT'}</Link>
          </aside>
        </div>
      )}
    </div>
  );
}

const FIELDS = [['email', 'Email', 'email'], ['name', 'Full name', 'name'], ['phone', 'Phone', 'tel'], ['line1', 'Address', 'address-line1'], ['city', 'City', 'address-level2'], ['state', 'State', 'address-level1'], ['pin', 'PIN code', 'postal-code']];

// The order is built from the SERVER cart; the browser sends only contact + address.
// Phase 4 rebuilds this into the full multi-step checkout.
// Right after a paid order: the pieces just bought can be reviewed straight away (the review window also opens by itself, once).
function ReviewPrompt({ order }) {
  const { user, setReviewOpen } = useApp();
  const [list, setList] = useState(null); const [sent, setSent] = useState(false);
  useEffect(() => { const f = e => { setSent(true); setList(l => (l || []).filter(p => p.slug !== e.detail)) }; addEventListener('dhanya:reviewed', f); return () => removeEventListener('dhanya:reviewed', f) }, []);
  useEffect(() => {
    if (!user) return undefined;
    let t;
    api('/reviews/eligible').then(all => { const l = all.filter(p => p.orderNumber === order); setList(l); if (l.length) t = setTimeout(() => setReviewOpen(true), 1100) }).catch(() => setList([]));
    return () => clearTimeout(t);
  }, [user]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!list?.length && !sent) return null;
  return (
    <section className="od-rev" aria-labelledby="od-rev-h">
      <h2 id="od-rev-h">Review your purchase</h2>
      {sent && <p className="od-sent" role="status">Thank you! Your review has been sent and will appear in our reviews once approved.</p>}
      {list.length > 0 && <ul>{list.slice(0, 4).map(p => <li key={p.slug}>{p.name}</li>)}</ul>}
      {list.length > 0 && <button type="button" className="od-link" onClick={() => setReviewOpen(true)}><span aria-hidden="true">★</span> Write a review</button>}
      {sent && <a className="od-link" href="/#reviews">See customer reviews</a>}
    </section>
  );
}

export function Checkout() {
  const { cart, cartInfo, clearCart, loadCart, bagSubtotal, user, authReady } = useApp();
  const nav = useNavigate();
  const [f, setF] = useState({ email: user?.email || '', name: user?.name || '', phone: '', line1: '', city: '', state: '', pin: '', birthday: '' });
  // Delivery region (like Shalistone): the customer picks it; its weight brackets set the delivery fee. The first one is preselected.
  const [regions, setRegions] = useState([]); const [region, setRegion] = useState('');
  useEffect(() => { api('/delivery-info').then(d => { const list = d?.regions || []; setRegions(list); setRegion(r => r || list[0] || '') }).catch(() => {}) }, []);
  const [err, setErr] = useState(); const [busy, setBusy] = useState(false); const [done, setDone] = useState(); const [test, setTest] = useState(false); const [ask, setAsk] = useState(false);
  const set = k => e => setF({ ...f, [k]: e.target.value });
  // Delivery is priced by PIN code: re-price the bag once a full PIN is typed.
  useEffect(() => { if (/^\d{6}$/.test(f.pin.trim()) || region) loadCart(f.pin.trim(), region) }, [f.pin, region, cartInfo.subtotal]); // eslint-disable-line react-hooks/exhaustive-deps
  // Signed-in customers get their saved details filled in (only into fields they have not typed in yet).
  useEffect(() => {
    if (!user) return;
    api('/auth/profile').then(({ profile, addresses }) => {
      const a = addresses[0];
      setF(cur => ({ ...cur, name: cur.name || a?.name || profile.name || '', phone: cur.phone || a?.phone || profile.phone || '',
        line1: cur.line1 || a?.line1 || '', city: cur.city || a?.city || '', state: cur.state || a?.state || '', pin: cur.pin || a?.pin || '', birthday: cur.birthday || profile.birthday || '' }));
    }).catch(() => {});
  }, [user?.id]); // eslint-disable-line

  async function pay(e) {
    e.preventDefault(); setErr(); setBusy(true);
    try {
      const { email, birthday, ...address } = f;
      const o = await api('/checkout', { method: 'POST', body: { email, ...(birthday ? { birthday } : {}), address: { ...address, ...(region ? { region } : {}) } } });
      setTest(o.testMode);
      await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://checkout.razorpay.com/v1/checkout.js'; s.onload = res; s.onerror = () => rej(new Error('Could not load the payment window.')); document.body.append(s) });
      new window.Razorpay({
        key: o.keyId, amount: o.total, currency: o.currency, order_id: o.providerOrderId, name: 'DHANYAS BOUTIQUE',
        handler: async r => {
          try { const v = await api('/payments/verify', { method: 'POST', body: r }); if (v.ok) { await loadCart(); setDone({ no: o.orderNumber, token: v.invoiceToken, inv: v.invoiceNo, email: v.emailing ? email : null }) } else setErr('Your payment needs manual review. Please contact us with order ' + o.orderNumber + '.') }
          catch (x) { setErr(x.message) } finally { setBusy(false) }
        },
        modal: { ondismiss: () => { setBusy(false); loadCart() } },
      }).open();
    } catch (x) {
      if (x.status === 401) { nav('/login?next=/checkout', { replace: true }); return } // signed out meanwhile: sign in again, the bag stays
      setErr(x.message); setBusy(false); loadCart()
    }
  }
  const total = cartInfo.total ?? bagSubtotal;
  const confirm = e => { e.preventDefault(); if (!cartInfo.hasIssues) setAsk(true) };
  if (done) return (
    <div className="od-page">
      <div className="od-card">
        <span className="od-tick" aria-hidden="true"><svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg></span>
        <h1 className="serif">Thank you!</h1>
        <p className="od-sub">Your order is confirmed.</p>
        <p className="od-no"><span>Order number</span><b>{done.no}</b></p>
        {done.email && <p className="od-mail">We are emailing your confirmation and invoice to <b>{done.email}</b>.</p>}
        <div className="od-btns"><InvoiceDownload token={done.token} number={done.inv} className="od-btn solid">Download invoice</InvoiceDownload><Link className={`od-btn ${done.token ? '' : 'solid'}`} to="/account?tab=orders">View my orders</Link><Link className="od-btn" to="/shop">Continue shopping</Link></div>
        <ReviewPrompt order={done.no} />
      </div>
      <ReviewModal />
    </div>);
  if (!cart.length) return <Navigate to="/shop" replace />;
  // Buying needs an account (the server refuses guest checkouts too). The bag is kept and merged on sign-in.
  if (!authReady) return null;
  if (!user) return <Navigate to="/login?next=/checkout" replace />;
  return (
    <div className="checkout co2">
      <aside className="co-bag"><h2 className="eyebrow">Your bag</h2><BagLines compact /><BagTotals />
        <ul className="co-trust"><li>✓ Prices include GST</li><li>✓ Secure payment by Razorpay</li><li>✓ Totals calculated on our server</li></ul></aside>
      <form className="co-form" onSubmit={confirm}>
        <div className="co-head"><h1 className="serif">Checkout</h1><p className="co-pb-h co-ship">Shipping Address</p>
          <ol className="co-steps" aria-label="Steps"><li className="done">Bag</li><li className="on">Details</li><li>Payment</li></ol></div>
        {test && <p className="small gold">Test mode — no real money is moved.</p>}
        {FIELDS.map(([k, l, ac]) => <label key={k} className="field"><span>{l}</span><input required autoComplete={ac} type={k === 'email' ? 'email' : 'text'} value={f[k]} onChange={set(k)} /></label>)}
        <label className="field co-dob"><span>Date of birth (optional)</span><input type="date" autoComplete="bday" min="1900-01-02" max={new Date().toISOString().slice(0, 10)} value={f.birthday} onChange={set('birthday')} />
          <small className="muted">Add your date of birth and we will send you birthday offers on WhatsApp.</small></label>
        {regions.length > 0 && <label className="field co-region"><span>Delivery region</span>
          <select required value={region} onChange={e => setRegion(e.target.value)}><option value="" disabled>Select your region</option>{regions.map(r => <option key={r} value={r}>{r}</option>)}</select>
          <small className="muted">Delivery is charged by your region and the weight of your bag: {cartInfo.shipping?.amount ? inr(cartInfo.shipping.amount) : 'Complimentary'}</small></label>}
        {cartInfo.hasIssues && <p role="alert" className="err">Some items in your bag are no longer available in the requested quantity. Please review your bag.</p>}
        {err && <p role="alert" className="err">{err}</p>}
        <div className="co-paybox" aria-label="Payment methods"><p className="co-pb-h">Payment Method</p>
          {[['UPI', 'GPay · PhonePe · Paytm'], ['Credit / Debit Card', 'Visa · Mastercard · RuPay'], ['Net Banking', 'All major banks'], ['Wallets', 'Paytm · Amazon Pay and more']].map(([t, s2]) => <div key={t}><i aria-hidden="true" /><b>{t}</b><small>{s2}</small></div>)}
          <p className="co-pb-note">You choose the method on the secure Razorpay page.</p></div>
        <button className="btn solid wide" disabled={busy || cartInfo.hasIssues}>{busy ? 'PROCESSING…' : `PAY ${inr(total)}`}</button>
        <p className="muted small">Totals, GST and shipping are calculated on our server. Payments are verified by signature before any order is marked paid.</p>
      </form>
      {ask && (
        <div className="co-modal" role="dialog" aria-modal="true" aria-label="Secure checkout" onMouseDown={e => e.target === e.currentTarget && setAsk(false)}>
          <div className="co-sheet"><button className="co-x" aria-label="Close" onClick={() => setAsk(false)}>✕</button>
            <h2>SECURE CHECKOUT</h2><p>You will be securely redirected to Razorpay to complete your payment.</p>
            <div className="co-method"><b>UPI, Cards, Netbanking &amp; Wallets</b><span>100% secure payments powered by Razorpay</span></div>
            <button className="co-confirm" disabled={busy} onClick={e => { setAsk(false); pay(e) }}>CONFIRM ORDER {inr(total)}</button></div>
        </div>)}
    </div>
  );
}

export function Auth({ mode }) {
  const { signIn, toast, user } = useApp();
  const nav = useNavigate();
  const reg = mode === 'register';
  const [qs] = useSearchParams(); const next = qs.get('next'); // where to go after signing in (only our own pages)
  const back = /^\/(?!\/)/.test(next || '') ? next : null; const buying = back === '/checkout';
  const dest = u => u.role === 'customer' ? (back || '/account') : (back === '/checkout' ? back : '/admin');
  const [f, setF] = useState({ name: '', email: '', password: '' }); const [err, setErr] = useState(); const [busy, setBusy] = useState(false); const [show, setShow] = useState(false);
  if (user) return <Navigate to={dest(user)} replace />;
  async function submit(e) {
    e.preventDefault(); setErr(); setBusy(true);
    try {
      const d = await api(reg ? '/auth/register' : '/auth/login', { method: 'POST', body: reg ? f : { email: f.email, password: f.password } });
      signIn(d.user); toast(reg ? 'Welcome to Dhanyas Boutique.' : 'Welcome back.');
      nav(dest(d.user), { replace: !!back });
    } catch (x) { setErr(x.message === 'Validation failed' ? 'Please enter a valid email and a password of at least 8 characters.' : x.message); setBusy(false) }
  }
  return (
    <div className="auth auth2">
      <aside className="auth-side" aria-hidden={false}>
        <div className="auth-mark"><p className="auth-brand">Dhanyas</p><p className="auth-sub"><i />BOUTIQUE &amp; TAILORS<i /></p></div>
        <p className="auth-tag">{reg ? 'Join the Dhanyas Boutique family' : 'Welcome back'}</p>
        <ul><li>Track your orders and bills</li><li>Save addresses for one-tap checkout</li><li>Keep a wishlist of pieces you love</li></ul>
      </aside>
      <form onSubmit={submit} noValidate>
        <p className="eyebrow">{reg ? 'JOIN' : 'WELCOME BACK'}</p>
        <h1 className="serif">{reg ? 'Create your account' : 'Sign in'}</h1>
        {buying && <p className="auth-need" role="status">Please {reg ? 'create an account' : 'sign in'} to complete your purchase. Your bag is saved.</p>}
        <GoogleSignIn or={reg ? 'or sign up with email' : 'or sign in with email'} onError={setErr} onDone={u => { signIn(u); toast('Welcome to Dhanyas Boutique.'); nav(dest(u), { replace: !!back }) }} />
        {reg && <label className="field"><span>Full name</span><input autoComplete="name" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></label>}
        <label className="field"><span>Email</span><input type="email" required autoComplete="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></label>
        <label className="field"><span>Password</span><span className="pw"><input type={show ? 'text' : 'password'} required minLength={8} autoComplete={reg ? 'new-password' : 'current-password'} value={f.password} onChange={e => setF({ ...f, password: e.target.value })} /><button type="button" className="pw-eye" aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show} onClick={() => setShow(v => !v)}><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z" /><circle cx="12" cy="12" r="3" />{show && <path d="M3 3l18 18" />}</svg></button></span></label>
        {err && <p role="alert" className="err">{err}</p>}
        <button className="btn solid wide" disabled={busy}>{busy ? 'ONE MOMENT…' : reg ? 'CREATE ACCOUNT' : 'SIGN IN'}</button>
        <p className="muted small center">{reg ? <>Already have an account? <Link className="link-u" to={back ? `/login?next=${encodeURIComponent(back)}` : '/login'}>Sign in</Link></> : <>New to Dhanyas Boutique? <Link className="link-u" to={back ? `/register?next=${encodeURIComponent(back)}` : '/register'}>Create an account</Link></>}</p>
      </form>
    </div>
  );
}
