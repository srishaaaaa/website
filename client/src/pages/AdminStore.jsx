import { useEffect, useMemo, useState } from 'react';
import ExportCsv from '../components/ExportCsv';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useApp } from '../context/App';
import { api } from '../lib/api';
import { inr } from '../lib/format';
import AdminShell, { Icon, TitleActions } from '../components/AdminShell';
import Modal from '../components/Modal';
import LogoCard from '../components/LogoCard';
import { Chips, PeriodFilter, inPeriod, usePeriod } from '../components/PeriodFilter';
import { Stars } from '../components/CustomerReviews';
import StaffOnly from '../components/StaffOnly';
import RowActions from '../components/RowActions';
import { OnlineRowTools } from './PosOrders';

// Online-store admin panels (orders, reviews, users, store settings) in the shared admin layout. Authorization is enforced by the API.
const STATUSES = ['pending', 'confirmed', 'packed', 'shipped', 'cancelled']; // an order is tracked until it is shipped
const when = d => new Date(d).toLocaleDateString('en-IN');

function useGate() {
  const { user, authReady } = useApp();
  if (!authReady) return <div className="page-pad"><p className="muted">Loading…</p></div>;
  if (!user) return <Navigate to="/login" replace />;
  if (!['owner', 'admin', 'cashier', 'inventory'].includes(user.role)) return <StaffOnly />;
  return null;
}
const Card = ({ children }) => <section className="dpos-card">{children}</section>;

export function AdminOrders() {
  const gate = useGate(); const nav = useNavigate(); const [s, setS] = useState(); const [o, setO] = useState(null); const [e, setE] = useState(); const [per, setPer] = usePeriod('all'); const [pay, setPay] = useState('all'); const [qo, setQo] = useState(''); const [qe, setQe] = useState(''); const [sf, setSf] = useState('all');
  useEffect(() => { if (!gate) Promise.all([api('/admin/stats'), api('/admin/orders')]).then(([a, b]) => { setS(a); setO(b.map(x => x.status === 'delivered' ? { ...x, status: 'shipped' } : x)) }).catch(x => setE(x.message)) }, [gate]);
  if (gate) return gate;
  const shownO = (o || []).filter(x => inPeriod(x.created_at, per) && (pay === 'all' || (pay === 'paid' ? x.payment_status === 'paid' : x.payment_status !== 'paid')) && (sf === 'all' || x.status === sf) && (!qo.trim() || String(x.invoiceNo || '').toLowerCase().includes(qo.trim().toLowerCase()) || String(x.order_number || '').toLowerCase().includes(qo.trim().toLowerCase())) && (!qe.trim() || String(x.email || '').toLowerCase().includes(qe.trim().toLowerCase())));
  return (
    <AdminShell title="Online orders" sub="Orders placed on the website. In-store bills are under Retail billing.">
      {e && <p role="alert" className="dpos-err">{e}</p>}
      <div className="dpos-bar-tools"><PeriodFilter value={per} onChange={setPer} /><TitleActions><ExportCsv name="online-orders" header={['Order', 'Email', 'Total (₹)', 'Payment', 'Status', 'Date']} rows={shownO.map(x => [x.order_number, x.email, (x.total / 100).toFixed(2), x.payment_status, x.status, x.created_at ? String(x.created_at).slice(0, 10) : ''])} /></TitleActions></div>
      <div className="dpos-kpis">
        {(() => {
          // the boxes follow the Period filter: what was ordered, what it earned, what still has to go out, what has been shipped
          const inP = (o || []).filter(x => inPeriod(x.created_at, per));
          const paid = inP.filter(x => x.payment_status === 'paid' && x.status !== 'cancelled');
          const sales = paid.reduce((t, x) => t + (x.total || 0), 0);
          const toShip = paid.filter(x => !['shipped', 'cancelled'].includes(x.status));
          const shipped = inP.filter(x => x.status === 'shipped').length;
          const k = (label, value, sub, tone = '') => <div className={`dpos-kpi ol-k ${tone}`}><span>{label}</span><b>{o ? value : '…'}</b>{o && <small>{sub}</small>}</div>;
          return <>
            {k('Orders', inP.length, `${paid.length} paid · ${inP.filter(x => x.payment_status !== 'paid' && x.status !== 'cancelled').length} awaiting payment`)}
            {k('Sales (paid)', inr(sales), paid.length ? `Average order ${inr(Math.round(sales / paid.length))}` : 'No paid orders yet', 'ok')}
            {k('To pack & ship', toShip.length, toShip.length ? `${toShip.filter(x => x.status === 'packed').length} packed · ${toShip.filter(x => x.status !== 'packed').length} to pack` : 'Nothing waiting', toShip.length ? 'due' : '')}
            {k('Shipped', shipped, shipped ? 'Sent to customers' : 'Nothing shipped yet')}
          </>;
        })()}
      </div>
      <section className="dpos-card ol-filters"><div className="ol-fgrid">
        <label className="f">Search order ID<input value={qo} onChange={ev => setQo(ev.target.value)} placeholder="e.g. DP-2026-…" /></label>
        <label className="f">Customer email<input value={qe} onChange={ev => setQe(ev.target.value)} placeholder="Search email…" /></label>
        <label className="f">Payment<select value={pay} onChange={ev => setPay(ev.target.value)}><option value="all">All payments</option><option value="paid">Paid</option><option value="unpaid">Unpaid</option></select></label>
        <label className="f">Order status<select value={sf} onChange={ev => setSf(ev.target.value)}><option value="all">All statuses</option>{STATUSES.map(v => <option key={v} value={v}>{v}</option>)}</select></label>
      </div></section>
      <Card>
        {!o ? <p className="dpos-empty">Loading…</p> : !shownO.length ? <p className="dpos-empty">No online orders here.</p> : (
          <div className="dpos-tw"><table><thead><tr><th>Order</th><th>Email</th><th className="r">Total</th><th>Payment</th><th>Status</th><th className="r">Actions</th></tr></thead>
            <tbody>{shownO.map(x => (
              <tr key={x.id}><td><b className="oid">{x.invoiceNo || x.order_number}</b>{x.invoiceNo && <div className="muted small">{x.order_number}</div>}</td><td>{x.email}</td><td className="r">{inr(x.total)}</td><td><span className={`dpos-pill ${x.payment_status === 'paid' ? 'ok' : ''}`}>{x.payment_status}</span></td>
                <td><select value={x.status} aria-label={`Status for ${x.order_number}`} onChange={async ev => { try { await api('/admin/orders/' + x.order_number, { method: 'PATCH', body: { status: ev.target.value } }); setO(list => list.map(y => y.id === x.id ? { ...y, status: ev.target.value } : y)) } catch (err) { setE(err.message) } }}>{STATUSES.map(v => <option key={v}>{v}</option>)}</select></td>
                <td className="r"><OnlineRowTools x={{ orderNumber: x.order_number, status: x.status, invoiceNo: x.invoiceNo, shareToken: x.shareToken, phone: x.phone, customerName: x.customerName }} manager onStatus={(o, st) => setO(list => list.map(y => y.id === x.id ? { ...y, status: st } : y))} /></td></tr>))}</tbody></table></div>)}
      </Card>
    </AdminShell>
  );
}

export function AdminReviews() {
  const gate = useGate(); const [rv, setRv] = useState(null); const [f, setF] = useState('pending'); const [e, setE] = useState(); const [per, setPer] = usePeriod('all');
  // new reviews show up without reloading: every minute, and whenever this tab is opened again
  useEffect(() => {
    if (gate) return;
    const load = first => document.visibilityState === 'visible' || first === true ? api('/admin/reviews').then(setRv).catch(x => { if (first === true) setE(x.message) }) : null;
    load(true); const t = setInterval(load, 60000); document.addEventListener('visibilitychange', load);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', load) };
  }, [gate]);
  const shown = useMemo(() => (rv || []).filter(r => inPeriod(r.created_at, per) && (f === 'all' || (f === 'pending' ? r.status === 'pending' : r.status === 'published'))), [rv, f, per]);
  if (gate) return gate;
  const moderate = async (id, status) => { try { await api(`/admin/reviews/${id}`, { method: 'PATCH', body: { status } }); setRv(l => l.map(r => r.id === id ? { ...r, status } : r)) } catch (x) { setE(x.message) } };
  const remove = async id => { if (!confirm('Delete this review permanently?')) return; try { await api(`/admin/reviews/${id}`, { method: 'DELETE' }); setRv(l => l.filter(r => r.id !== id)) } catch (x) { setE(x.message) } };
  return (
    <AdminShell title="Customer Reviews" sub="Approve, hide or delete a review before it appears on the storefront.">
      <div className="dpos-bar-tools"><Chips value={f} onChange={setF} options={[['pending', 'Pending'], ['approved', 'Approved'], ['all', 'All']]} /><PeriodFilter value={per} onChange={setPer} /><TitleActions><ExportCsv name="reviews" header={['Product', 'Rating', 'Review', 'Email', 'Status']} rows={shown.map(r => [r.product_name || '', r.rating, r.body || '', r.email || '', r.status])} /></TitleActions></div>
      {e && <p role="alert" className="dpos-err">{e}</p>}
      <Card>
        {!rv ? <p className="dpos-empty">Loading…</p> : !shown.length ? <p className="dpos-empty">No reviews here yet.</p> : (
          <div className="dpos-tw"><table className="rv-tbl"><thead><tr><th>Product</th><th>Rating</th><th>Status</th><th>Review</th><th>Customer</th><th>Actions</th></tr></thead>
            <tbody>{shown.map(r => (
              <tr key={r.id}>
                <td><b>{r.product_name}</b>{r.is_demo && <span className="dpos-pill">Sample</span>}</td>
                <td><span style={{ color: '#c58a14' }}><Stars n={r.rating} size={14} /></span></td>
                <td><span className={`dpos-pill ${r.status === 'published' ? 'ok' : r.status === 'rejected' ? 'bad' : 'warn'}`}>{r.status === 'published' ? 'Approved' : r.status === 'rejected' ? 'Hidden' : 'Pending'}</span></td>
                <td className="rv-body" title={r.body || ''}>{r.body}</td>
                <td>{r.email}</td>
                <td><span className="rv-acts">
                  {r.status !== 'published' && <button className="dpos-btn sm" onClick={() => moderate(r.id, 'published')}>Approve</button>}
                  {r.status !== 'rejected' && <button className="dpos-btn ghost sm" onClick={() => moderate(r.id, 'rejected')}>Hide</button>}
                  <button className="dpos-btn danger sm" onClick={() => remove(r.id)}>Delete</button></span></td>
              </tr>))}</tbody></table></div>)}
      </Card>
    </AdminShell>
  );
}

export function AdminUsers() {
  const gate = useGate(); const { user, toast } = useApp(); const [list, setList] = useState(null); const [q, setQ] = useState(''); const [e, setE] = useState(); const [per, setPer] = usePeriod('all'); const [role, setRole_] = useState('all');
  const load = () => api('/admin/users').then(setList).catch(x => setE(x.message));
  useEffect(() => { if (!gate) load() }, [gate]); // eslint-disable-line react-hooks/exhaustive-deps
  // new sign-ins show up without reloading: refresh every 20 s and whenever this tab is opened again
  useEffect(() => { if (gate) return; const t = setInterval(() => document.visibilityState === "visible" && load(), 120000); const f = () => document.visibilityState === 'visible' && load(); document.addEventListener('visibilitychange', f); return () => { clearInterval(t); document.removeEventListener('visibilitychange', f) } }, [gate]); // eslint-disable-line react-hooks/exhaustive-deps
  if (gate) return gate;
  if (!['owner', 'admin'].includes(user.role)) return <StaffOnly />;
  const isOwner = ['owner', 'admin'].includes(user.role); // admins and the owner are the same
  const ROLE_L = { owner: 'Admin', admin: 'Admin', cashier: 'Staff', inventory: 'Staff', customer: 'Customer' };
  const shown = (list || []).filter(u => (!q.trim() || `${u.name} ${u.email}`.toLowerCase().includes(q.trim().toLowerCase())) && inPeriod(u.created_at, per) && (role === 'all' || (role === 'admins' ? ['owner', 'admin'].includes(u.role) : role === 'staff' ? ['cashier', 'inventory'].includes(u.role) : u.role === 'customer')));
  const setRole = async (u, r) => { try { await api(`/admin/users/${u.id}/role`, { method: 'PATCH', body: { role: r } }); setList(l => l.map(x => x.id === u.id ? { ...x, role: r } : x)); toast(`${u.email} is now ${ROLE_L[r] || r}`) } catch (x) { setE(x.message) } };
  return (
    <AdminShell title="Users & Roles" sub="Staff with access to this admin. Everyone who signs in appears here automatically: set them to Staff or Admin to give access.">
      {e && <p role="alert" className="dpos-err">{e}</p>}
      <TitleActions><ExportCsv name="users" header={['Name', 'Email', 'Role', 'Joined', 'Last sign-in']} rows={shown.map(u => [u.name || '', u.email, ROLE_L[u.role] || u.role, u.created_at ? String(u.created_at).slice(0, 10) : '', u.lastLogin ? new Date(u.lastLogin).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : ''])} /></TitleActions>
      <div className="dpos-bar-tools usr-bar"><div className="usr-left"><input type="search" style={{ width: 260 }} value={q} onChange={ev => setQ(ev.target.value)} placeholder="Search users…" aria-label="Search users" /><Chips label="Show" value={role} onChange={setRole_} options={[['all', 'Everyone'], ['admins', 'Admins'], ['staff', 'Staff'], ['customer', 'Customers']]} /></div></div>
      <Card>
        {!list ? <p className="dpos-empty">Loading…</p> : !shown.length ? <p className="dpos-empty">No users found.</p> : (
          <div className="dpos-tw"><table><thead><tr><th>Name</th><th>Email</th><th>Last sign-in</th><th>Role</th><th>Status</th></tr></thead>
            <tbody>{shown.map(u => (
              <tr key={u.id}><td><span style={{ display: 'inline-flex', gap: 10, alignItems: 'center' }}><span className="dpos-av" style={{ width: 32, height: 32, fontSize: 13 }}>{(u.name || u.email)[0].toUpperCase()}</span><b>{u.name || '—'}</b></span></td><td>{u.email}</td><td className="usr-seen">{u.lastLogin ? new Date(u.lastLogin).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : <span className="muted">Not since this update</span>}</td>
                <td>{!isOwner || u.id === user.id ? <span className={`usr-role ${['owner', 'admin'].includes(u.role) ? 'adm' : ''}`}>{ROLE_L[u.role] || u.role}</span>
                  : <select className={`usr-role ${['owner', 'admin'].includes(u.role) ? 'adm' : u.role === 'customer' ? 'cust' : 'stf'}`} aria-label={`Role for ${u.email}`} value={u.role === 'inventory' ? 'cashier' : u.role} onChange={ev => setRole(u, ev.target.value)}>{[['customer', 'Customer'], ['cashier', 'Staff'], ['admin', 'Admin']].map(([r, l]) => <option key={r} value={r}>{l}</option>)}</select>}</td><td><span className="usr-status">ACTIVE</span></td></tr>))}</tbody></table></div>)}
      </Card>
    </AdminShell>
  );
}

// The website / map details form, shown inside the one Settings page (POS Settings → Website & store location).
export function StoreSettingsCard() {
  return <section className="dpos-card"><h2>Website &amp; store location</h2><p className="sub">Boutique location, hours and Instagram shown on the homepage, footer and map.</p><StoreSettingsForm /></section>;
}

export function AdminSettings() {
  const gate = useGate();
  if (gate) return gate;
  return <AdminShell title="Store settings" sub="Logo, boutique location, hours and Instagram shown on the homepage, footer and map."><LogoCard /><Card><StoreSettingsForm /></Card></AdminShell>;
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
// Social channels shown as icons in the footer "Follow Us" (Instagram has its own fields above). Empty = hidden.
const SOCIALS = [['Facebook', 'https://facebook.com/…'], ['YouTube', 'https://youtube.com/@…'], ['WhatsApp', 'https://wa.me/91XXXXXXXXXX'], ['X', 'https://x.com/…'], ['Pinterest', 'https://pinterest.com/…'], ['LinkedIn', 'https://linkedin.com/company/…']];
const fullUrl = u => { const t = (u || '').trim(); return !t ? '' : /^https?:\/\//i.test(t) ? t : 'https://' + t.replace(/^\/+/, '') };

// Store settings (boutique location, hours, Instagram): feeds the homepage map, footer and Instagram strip.
export function StoreSettingsForm() {
  const { loadSite, toast } = useApp();
  const [f, setF] = useState(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState();
  useEffect(() => {
    api('/store').then(({ store, social, flags }) => setF({
      name: store.name, owner: store.owner || '', address: (store.address || []).join('\n'), lat: store.location?.lat ?? '', lng: store.location?.lng ?? '', mapsUrl: store.mapsUrl || '', phone: store.phone || '', email: store.email || '',
      label: store.hours?.label || '', open: store.hours?.open || '10:00', close: store.hours?.close || '20:00', days: store.hours?.days || [0, 1, 2, 3, 4, 5, 6],
      demo: !!flags?.demoReviews, igHandle: social.instagram.handle || '', igUrl: social.instagram.url || '', posts: social.instagram.posts, links: social.links, timeZone: store.timeZone,
      soc: Object.fromEntries(SOCIALS.map(([k]) => [k, social.links.find(l => l.label.toLowerCase() === k.toLowerCase())?.url || ''])),
    })).catch(() => {});
  }, []);
  if (!f) return null;
  const set = k => e => setF({ ...f, [k]: e.target.value });
  const save = async e => {
    e.preventDefault(); setBusy(true); setErr();
    try {
      const lines = f.address.split('\n').map(s => s.trim()).filter(Boolean);
      await api('/admin/settings/store', { method: 'PUT', body: {
        name: f.name || 'DHANYAS BOUTIQUE', owner: f.owner || null, address: lines.length ? lines : null, phone: f.phone || null, email: f.email || null, timeZone: f.timeZone,
        location: f.lat !== '' && f.lng !== '' ? { lat: Number(f.lat), lng: Number(f.lng) } : null, mapsUrl: f.mapsUrl || null,
        hours: f.label ? { label: f.label, open: f.open, close: f.close, days: f.days } : null } });
      const known = SOCIALS.map(([k]) => k.toLowerCase());
      const links = [...SOCIALS.map(([k]) => ({ label: k, url: fullUrl(f.soc[k]) })).filter(l => l.url), ...f.links.filter(l => !known.includes(l.label.toLowerCase()))].slice(0, 6);
      await api('/admin/settings/social', { method: 'PUT', body: { instagram: { handle: f.igHandle || null, url: fullUrl(f.igUrl) || null, posts: f.posts }, links } });
      await api('/admin/settings/flags', { method: 'PUT', body: { demoReviews: f.demo } });
      toast('Store settings saved.'); loadSite();
    } catch (x) { setErr(x.issues?.[0]?.message || x.message) } finally { setBusy(false) }
  };
  return (
    <form onSubmit={save} className="settings-form">
      <p className="muted small">Shown on the homepage map, footer and Instagram strip. Leave the address empty to show the “location to be announced” placeholder.</p>
      <div className="two"><label className="field"><span>Boutique name</span><input value={f.name} onChange={set('name')} /></label><label className="field"><span>Owner / contact person</span><input value={f.owner} onChange={set('owner')} /></label></div>
      <label className="field"><span>Address (one line per row)</span><textarea rows="3" value={f.address} onChange={set('address')} /></label>
      <label className="field"><span>Google Maps link (optional)</span><input type="url" value={f.mapsUrl} onChange={set('mapsUrl')} placeholder="https://maps.app.goo.gl/…" /></label>
      <div className="two"><label className="field"><span>Latitude</span><input inputMode="decimal" value={f.lat} onChange={set('lat')} /></label><label className="field"><span>Longitude</span><input inputMode="decimal" value={f.lng} onChange={set('lng')} /></label></div>
      <div className="two"><label className="field"><span>Phone</span><input value={f.phone} onChange={set('phone')} /></label><label className="field"><span>Email</span><input type="email" value={f.email} onChange={set('email')} /></label></div>
      <label className="field"><span>Opening hours label (e.g. Mon – Sun · 10AM – 8PM)</span><input value={f.label} onChange={set('label')} /></label>
      <div className="two"><label className="field"><span>Opens</span><input type="time" value={f.open} onChange={set('open')} /></label><label className="field"><span>Closes</span><input type="time" value={f.close} onChange={set('close')} /></label></div>
      <fieldset className="days"><legend className="eyebrow">Open on</legend>{DAYS.map((d, i) => <label key={d} className="check"><input type="checkbox" checked={f.days.includes(i)} onChange={() => setF({ ...f, days: f.days.includes(i) ? f.days.filter(x => x !== i) : [...f.days, i].sort() })} /> {d}</label>)}</fieldset>
      <div className="two"><label className="field"><span>Instagram handle</span><input value={f.igHandle} onChange={set('igHandle')} placeholder="without @" /></label><label className="field"><span>Instagram URL</span><input type="text" inputMode="url" autoCapitalize="off" spellCheck={false} value={f.igUrl} onChange={set('igUrl')} placeholder="https://instagram.com/…" /></label></div>
      <fieldset className="soc-set"><legend className="eyebrow">Social channels</legend>
        <p className="muted small">Paste the link to each page you have. Each one shows as an icon under “Follow Us” in the website footer; leave a box empty to hide that icon.</p>
        <div className="two">{SOCIALS.map(([k, ph]) => <label key={k} className="field"><span>{k}</span><input type="text" inputMode="url" autoCapitalize="off" spellCheck={false} value={f.soc[k]} placeholder={ph} onChange={e => setF({ ...f, soc: { ...f.soc, [k]: e.target.value } })} /></label>)}</div>
      </fieldset>
      <label className="check"><input type="checkbox" checked={f.demo} onChange={e => setF({ ...f, demo: e.target.checked })} /> Show clearly-labelled sample reviews on the homepage (turn off once real reviews arrive)</label>
      {err && <p role="alert" className="err">{err}</p>}
      <button className="btn dark" disabled={busy}>{busy ? 'SAVING…' : 'SAVE SETTINGS'}</button>
    </form>
  );
}
