import { useEffect, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../context/App';
import { api } from '../lib/api';
import { inr } from '../lib/format';
import '../account.css';

const when = d => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const since = d => new Date(d).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
const BLANK_ADDR = { label: 'Home', name: '', phone: '', line1: '', line2: '', city: '', state: '', pin: '', isDefault: false };

/* small line icons, drawn in the current text colour */
const I = {
  user: <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8.5c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5" />,
  pin: <><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" /><circle cx="12" cy="10" r="2.3" /></>,
  bag: <><path d="M5.5 8h13l-1 12.5h-11L5.5 8Z" /><path d="M9 8V6.5a3 3 0 0 1 6 0V8" /></>,
  lock: <><rect x="5" y="10.5" width="14" height="10" rx="2.2" /><path d="M8.5 10.5V7.8a3.5 3.5 0 0 1 7 0v2.7" /></>,
  heart: <path d="M12 20.5s-7.5-4.6-7.5-10.3A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.6c0 5.7-7.5 10.3-7.5 10.3Z" />,
  rupee: <><path d="M7 5h10M7 9h10M7 5c5 0 7 1.5 7 4s-2 4-7 4l7 6" /></>,
  out: <><path d="M14 4h4.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H14" /><path d="M10 16l-4-4 4-4M6 12h10" /></>,
  arrow: <path d="M9 6l6 6-6 6" />,
  shield: <path d="M12 3.5 5 6v5.5c0 4.3 3 7.6 7 9 4-1.4 7-4.7 7-9V6l-7-2.5Z" />,
  edit: <path d="M4 20h4L19 9l-4-4L4 16v4Z" />,
  plus: <path d="M12 5v14M5 12h14" />,
};
const Ic = ({ n, s = 20 }) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{I[n]}</svg>;

const TABS = [
  ['profile', 'Profile', 'user', 'Your personal details'],
  ['orders', 'Orders', 'bag', 'Track your purchases'],
  ['addresses', 'Addresses', 'pin', 'Where we deliver'],
  ['security', 'Security', 'lock', 'Password & sign-in'],
];
const HEAD = {
  profile: ['My profile', 'Keep your details up to date so we can reach you about your orders and fittings.'],
  orders: ['My orders', 'Every order you have placed with us, with its current status.'],
  addresses: ['Saved addresses', 'Save an address once and checkout becomes a single tap.'],
  security: ['Sign-in & security', 'Manage the password you use to sign in to your account.'],
};

function Field({ label, hint, children }) { return <label className="ax-field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label> }

function ProfileTab({ data, onSaved }) {
  const { signIn, toast } = useApp();
  const p = data.profile;
  const [f, setF] = useState({ name: p.name || '', phone: p.phone || '', birthday: p.birthday || '', gender: p.gender || '' });
  const [err, setErr] = useState(); const [busy, setBusy] = useState(false);
  const set = k => e => setF({ ...f, [k]: e.target.value });
  async function save(e) {
    e.preventDefault(); setErr(); setBusy(true);
    try {
      const d = await api('/auth/profile', { method: 'PATCH', body: { name: f.name, phone: f.phone, birthday: f.birthday || null, gender: f.gender || null } });
      signIn(d.user); onSaved(d); toast('Profile saved.');
    } catch (x) { setErr(x.message === 'Validation failed' ? 'Please check your name, phone number and birthday.' : x.message) }
    setBusy(false);
  }
  return (
    <form className="ax-form" onSubmit={save} noValidate>
      <div className="ax-fields">
        <Field label="Full name"><input required autoComplete="name" maxLength={80} value={f.name} onChange={set('name')} /></Field>
        <Field label="Phone number" hint="We send order and fitting updates here."><input type="tel" autoComplete="tel" inputMode="tel" placeholder="+91 98765 43210" value={f.phone} onChange={set('phone')} /></Field>
        <Field label="Email address" hint={p.hasGoogle ? 'Linked to your Google sign-in, so it cannot be changed here.' : 'Your sign-in email cannot be changed here.'}><input value={p.email} readOnly aria-readonly="true" className="ro" /></Field>
        <Field label="Birthday" hint="We may send you a little something."><input type="date" autoComplete="bday" max={new Date().toISOString().slice(0, 10)} value={f.birthday} onChange={set('birthday')} /></Field>
        <Field label="Gender"><select value={f.gender} onChange={set('gender')}><option value="">Prefer not to say</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option></select></Field>
        <Field label="Member since" hint="Thank you for shopping with us."><input value={p.memberSince ? since(p.memberSince) : '—'} readOnly aria-readonly="true" className="ro" /></Field>
      </div>
      {err && <p role="alert" className="ax-err">{err}</p>}
      <div className="ax-foot"><button className="ax-btn" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button></div>
    </form>
  );
}

function AddressForm({ initial, onCancel, onSaved }) {
  const [f, setF] = useState({ ...BLANK_ADDR, ...initial }); const [err, setErr] = useState(); const [busy, setBusy] = useState(false);
  const set = k => e => setF({ ...f, [k]: e.target.value });
  async function save(e) {
    e.preventDefault(); setErr(); setBusy(true);
    const { id, ...body } = f;
    try { onSaved(await api(id ? `/auth/addresses/${id}` : '/auth/addresses', { method: id ? 'PATCH' : 'POST', body })) }
    catch (x) { setErr(x.message === 'Validation failed' ? 'Please check every field. The PIN code must be 6 digits.' : x.message); setBusy(false) }
  }
  return (
    <form className="ax-form" onSubmit={save} noValidate>
      <h3 className="ax-sub">{f.id ? 'Edit address' : 'Add a new address'}</h3>
      <div className="ax-chips" role="radiogroup" aria-label="Address label">{['Home', 'Work', 'Other'].map(l => <button type="button" key={l} role="radio" aria-checked={f.label === l} className={f.label === l ? 'on' : ''} onClick={() => setF({ ...f, label: l })}>{l}</button>)}</div>
      <div className="ax-two">
        <Field label="Full name"><input required autoComplete="name" value={f.name} onChange={set('name')} /></Field>
        <Field label="Phone number"><input required type="tel" autoComplete="tel" value={f.phone} onChange={set('phone')} /></Field>
      </div>
      <Field label="House / street address"><input required autoComplete="address-line1" value={f.line1} onChange={set('line1')} /></Field>
      <Field label="Apartment, landmark (optional)"><input autoComplete="address-line2" value={f.line2} onChange={set('line2')} /></Field>
      <div className="ax-three">
        <Field label="City"><input required autoComplete="address-level2" value={f.city} onChange={set('city')} /></Field>
        <Field label="State"><input required autoComplete="address-level1" value={f.state} onChange={set('state')} /></Field>
        <Field label="PIN code"><input required inputMode="numeric" maxLength={6} autoComplete="postal-code" value={f.pin} onChange={set('pin')} /></Field>
      </div>
      <label className="ax-check"><input type="checkbox" checked={f.isDefault} onChange={e => setF({ ...f, isDefault: e.target.checked })} /> Use this as my default delivery address</label>
      {err && <p role="alert" className="ax-err">{err}</p>}
      <div className="ax-foot"><button type="button" className="ax-btn ghost" onClick={onCancel}>Cancel</button><button className="ax-btn" disabled={busy}>{busy ? 'Saving…' : 'Save address'}</button></div>
    </form>
  );
}

function AddressesTab({ data, onSaved }) {
  const { toast } = useApp();
  const [editing, setEditing] = useState(null);
  const [err, setErr] = useState();
  const act = async (fn, msg) => { setErr(); try { onSaved(await fn()); msg && toast(msg) } catch (x) { setErr(x.message) } };
  if (editing) return <AddressForm initial={editing.id ? editing : { name: data.profile.name, phone: data.profile.phone }} onCancel={() => setEditing(null)} onSaved={d => { onSaved(d); setEditing(null); toast('Address saved.') }} />;
  return (
    <div>
      {err && <p role="alert" className="ax-err">{err}</p>}
      {data.addresses.length === 0
        ? <div className="ax-empty"><span className="ax-empty-ic"><Ic n="pin" s={26} /></span><p className="ax-empty-t">No saved addresses yet</p><p>Add your home or work address for faster checkout.</p></div>
        : <ul className="ax-addrs">
          {data.addresses.map(a => (
            <li key={a.id} className={`ax-addr ${a.isDefault ? 'def' : ''}`}>
              <div className="ax-addr-h"><span className="ax-addr-ic"><Ic n="pin" s={16} /></span><b>{a.label || 'Address'}</b>{a.isDefault && <span className="ax-tag gold">Default</span>}</div>
              <p className="ax-addr-n">{a.name}</p>
              <p>{a.line1}{a.line2 ? `, ${a.line2}` : ''}<br />{a.city}, {a.state} – {a.pin}</p>
              <p className="ax-addr-ph">{a.phone}</p>
              <div className="ax-addr-a">
                <button type="button" onClick={() => setEditing(a)}>Edit</button>
                {!a.isDefault && <button type="button" onClick={() => act(() => api(`/auth/addresses/${a.id}/default`, { method: 'POST' }), 'Default address updated.')}>Set as default</button>}
                <button type="button" className="rm" onClick={() => window.confirm('Remove this address?') && act(() => api(`/auth/addresses/${a.id}`, { method: 'DELETE' }), 'Address removed.')}>Remove</button>
              </div>
            </li>
          ))}
        </ul>}
      {data.addresses.length < 10 && <button type="button" className="ax-add" onClick={() => setEditing({})}><Ic n="plus" s={18} /> Add a new address</button>}
    </div>
  );
}

/* customer-friendly order status */
const STEPS = ['Placed', 'Confirmed', 'Packed', 'Shipped', 'Delivered'];
const STEP_OF = { pending: 0, placed: 0, confirmed: 1, packed: 2, shipped: 3, delivered: 4 };
const STATUS_TXT = { pending: 'Order placed', placed: 'Order placed', confirmed: 'Confirmed', packed: 'Packed', shipped: 'On its way', delivered: 'Delivered', cancelled: 'Cancelled' };
const PAY_TXT = { paid: ['Paid', 'ok'], pending: ['Payment pending', 'warn'], failed: ['Payment failed', 'bad'], refunded: ['Refunded', 'mute'] };

function OrdersTab({ orders, err }) {
  return (
    <div>
      {err && <p role="alert" className="ax-err">{err}</p>}
      {!orders && !err && <p className="ax-muted">Loading your orders…</p>}
      {orders?.length === 0 && <div className="ax-empty"><span className="ax-empty-ic"><Ic n="bag" s={26} /></span><p className="ax-empty-t">You haven't placed an order yet</p><p>When you do, you can follow it here, from confirmation to delivery.</p><Link className="ax-btn" to="/shop">Explore the collection</Link></div>}
      {orders?.length > 0 && <ul className="ax-orders">{orders.map(o => {
        const st = String(o.status || 'pending').toLowerCase(), step = STEP_OF[st] ?? 0, cancelled = st === 'cancelled';
        const [pay, tone] = PAY_TXT[o.payment_status] || [o.payment_status, 'mute'];
        const items = Array.isArray(o.items) ? o.items : [];
        return (
          <li key={o.order_number} className="ax-order">
            <div className="ax-order-h">
              <div><p className="ax-order-no">Order #{o.order_number}</p><p className="ax-muted">Placed on {when(o.created_at)}</p></div>
              <b className="ax-order-t">{inr(o.total)}</b>
            </div>
            {items.length > 0 && <p className="ax-order-items">{items.slice(0, 3).map(i => `${i.name}${i.quantity > 1 ? ` × ${i.quantity}` : ''}`).join(' · ')}{items.length > 3 ? ` + ${items.length - 3} more` : ''}</p>}
            <div className="ax-tags"><span className={`ax-tag ${cancelled ? 'bad' : step === 4 ? 'ok' : 'plum'}`}>{STATUS_TXT[st] || o.status}</span><span className={`ax-tag ${tone}`}>{pay}</span></div>
            {!cancelled && <ol className="ax-steps" aria-label={`Order progress: ${STATUS_TXT[st] || o.status}`}>{STEPS.map((s, i) => <li key={s} className={i <= step ? 'on' : ''}><i /><span>{s}</span></li>)}</ol>}
          </li>
        );
      })}</ul>}
    </div>
  );
}

function SecurityTab({ data, onSaved }) {
  const { toast } = useApp();
  const has = data.profile.hasPassword;
  const [f, setF] = useState({ current: '', password: '', again: '' }); const [err, setErr] = useState(); const [busy, setBusy] = useState(false);
  async function save(e) {
    e.preventDefault(); setErr();
    if (f.password.length < 8) return setErr('Use at least 8 characters.');
    if (f.password !== f.again) return setErr('The two new passwords do not match.');
    setBusy(true);
    try { await api('/auth/password', { method: 'POST', body: { current: f.current || undefined, password: f.password } }); setF({ current: '', password: '', again: '' }); onSaved({ ...data, profile: { ...data.profile, hasPassword: true } }); toast(has ? 'Password changed.' : 'Password set.') }
    catch (x) { setErr(x.message === 'Validation failed' ? 'Use at least 8 characters.' : x.message) }
    setBusy(false);
  }
  return (
    <form className="ax-form" onSubmit={save} noValidate>
      <div className="ax-note"><Ic n="shield" s={18} /><p>{has ? 'Choose a strong password of at least 8 characters that you don’t use anywhere else.' : 'You signed in with Google. Setting a password also lets you sign in with your email.'}</p></div>
      {has && <Field label="Current password"><input type="password" autoComplete="current-password" value={f.current} onChange={e => setF({ ...f, current: e.target.value })} /></Field>}
      <div className="ax-two">
        <Field label="New password" hint="At least 8 characters."><input type="password" autoComplete="new-password" minLength={8} value={f.password} onChange={e => setF({ ...f, password: e.target.value })} /></Field>
        <Field label="Repeat new password"><input type="password" autoComplete="new-password" value={f.again} onChange={e => setF({ ...f, again: e.target.value })} /></Field>
      </div>
      {err && <p role="alert" className="ax-err">{err}</p>}
      <div className="ax-foot"><button className="ax-btn" disabled={busy}>{busy ? 'Saving…' : has ? 'Change password' : 'Set password'}</button></div>
    </form>
  );
}

export function Account() {
  const { user, authReady, signOut, wish } = useApp();
  const [sp, setSp] = useSearchParams();
  const tab = TABS.some(([k]) => k === sp.get('tab')) ? sp.get('tab') : 'profile';
  const [data, setData] = useState(null); const [err, setErr] = useState();
  const [ords, setOrds] = useState(null); const [oErr, setOErr] = useState();
  useEffect(() => { if (user) api('/orders').then(setOrds).catch(e => setOErr(e.message)) }, [user?.id]); // eslint-disable-line
  useEffect(() => { if (user) api('/auth/profile').then(setData).catch(e => setErr(e.message)) }, [user?.id]); // eslint-disable-line
  if (!authReady) return <div className="page-pad"><p className="muted">Loading…</p></div>;
  if (!user) return <Navigate to="/login" replace />;
  const go = k => { setSp(k === 'profile' ? {} : { tab: k }); requestAnimationFrame(() => document.querySelector('.ax-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' })) };
  const first = (user.name || '').trim().split(' ')[0];
  const spent = ords ? ords.filter(o => o.payment_status === 'paid').reduce((a, o) => a + (o.total || 0), 0) : null;
  const [title, blurb] = HEAD[tab];
  return (
    <div className="account ax">
      <section className="ax-hero">
        <span className="ax-av" aria-hidden="true">{(user.name || user.email || 'D').trim()[0].toUpperCase()}</span>
        <div className="ax-hero-txt">
          <p className="ax-eyebrow">My account</p>
          <h1>{first ? <>Welcome back, <em>{first}</em></> : 'Welcome back'}</h1>
        </div>
        <div className="ax-stats">
          <button type="button" onClick={() => go('orders')}><span className="ax-st-ic"><Ic n="bag" /></span><b>{ords ? ords.length : '–'}</b><span>Orders</span></button>
          <button type="button" onClick={() => go('orders')}><span className="ax-st-ic"><Ic n="rupee" /></span><b>{spent == null ? '–' : inr(spent)}</b><span>Total spent</span></button>
          <button type="button" onClick={() => go('addresses')}><span className="ax-st-ic"><Ic n="pin" /></span><b>{data ? data.addresses.length : '–'}</b><span>Addresses</span></button>
          <Link to="/wishlist"><span className="ax-st-ic"><Ic n="heart" /></span><b>{wish.length}</b><span>Wishlist</span></Link>
        </div>
        {user.role !== 'customer' && <Link className="ax-staff" to="/admin">Staff dashboard <Ic n="arrow" s={14} /></Link>}
      </section>

      <div className="ax-body">
        <nav className="ax-nav" aria-label="Account sections">
          {TABS.map(([k, l, ic, d]) => (
            <button type="button" key={k} className={tab === k ? 'on' : ''} aria-current={tab === k ? 'page' : undefined} onClick={() => go(k)}>
              <span className="ax-nav-ic"><Ic n={ic} s={19} /></span><span className="ax-nav-t"><b>{l}</b><small>{d}</small></span><span className="ax-nav-go"><Ic n="arrow" s={15} /></span>
            </button>
          ))}
          <button type="button" className="ax-nav-out" onClick={signOut}><span className="ax-nav-ic"><Ic n="out" s={19} /></span><span className="ax-nav-t"><b>Sign out</b><small>See you again soon</small></span></button>
        </nav>

        <aside className="ax-help"><span className="ax-st-ic"><Ic n="shield" /></span><h4>Need a hand?</h4>
          <p>Questions about an order, a fitting or a custom stitch? We are happy to help.</p>
          <Link to="/#contact">Contact the boutique <Ic n="arrow" s={14} /></Link></aside>

        <section className="ax-panel" aria-labelledby="ax-h">
          <header className="ax-panel-h"><h2 id="ax-h">{title}</h2><p>{blurb}</p></header>
          {err && <p role="alert" className="ax-err">{err}</p>}
          {!data && !err && tab !== 'orders' && <p className="ax-muted">Loading…</p>}
          {data && tab === 'profile' && <ProfileTab data={data} onSaved={setData} />}
          {data && tab === 'addresses' && <AddressesTab data={data} onSaved={setData} />}
          {tab === 'orders' && <OrdersTab orders={ords} err={oErr} />}
          {data && tab === 'security' && <SecurityTab data={data} onSaved={setData} />}
        </section>
      </div>
      <button type="button" className="ax-mobile-out" onClick={signOut}><Ic n="out" s={18} /> Sign out</button>
    </div>
  );
}
