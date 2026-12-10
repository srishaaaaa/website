import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { installInstantSelect } from '../lib/instantSelect';
import { Link, NavLink, Navigate, useLocation } from 'react-router-dom';
import { useStaffAccess } from '../lib/staffAccess';
import { useApp } from '../context/App';
import '../adminbase.css';
import '../pos.css';
import '../pos2.css';
import '../pos3.css';
import '../dhanya.css';
import '../invoice.css';

// The admin layout (sidebar + "Dashboard" top bar + cards) shared by every admin page. Admin only: it is imported solely by
// code-split admin pages, so public visitors never download this or pos.css.

const ICONS = {
  billing: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 10h18" /></>,
  chart: <path d="M4 20V10M10 20V4M16 20v-8M22 20H2" />,
  orders: <><circle cx="9" cy="20" r="1.5" /><circle cx="18" cy="20" r="1.5" /><path d="M2 3h3l2.5 12h11L21 7H6" /></>,
  box: <><path d="M21 8 12 3 3 8v8l9 5 9-5Z" /><path d="M3 8l9 5 9-5M12 13v8" /></>,
  tag: <><path d="M3 12V4h8l10 10-8 8Z" /><circle cx="7.5" cy="8.5" r="1.2" /></>,
  cake: <><path d="M4 21h16v-7H4zM4 17c2 2 4-2 8 0s6 0 8 0M12 14V9M12 6V5" /></>,
  truck: <><path d="M2 6h12v10H2zM14 10h4l3 3v3h-7" /><circle cx="7" cy="18" r="1.8" /><circle cx="17" cy="18" r="1.8" /></>,
  doc: <><path d="M6 3h9l4 4v14H6z" /><path d="M9 12h7M9 16h7" /></>,
  trend: <path d="M3 17l6-6 4 4 8-9M15 6h6v6" />,
  shop: <><path d="M4 9l1-5h14l1 5M4 9v11h16V9M4 9h16" /><path d="M9 20v-6h6v6" /></>,
  star: <path d="m12 3 2.8 5.9 6.4.8-4.7 4.4 1.2 6.4-5.7-3.1-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z" />,
  image: <><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="m4 18 5-5 4 4 3-3 4 4" /></>,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></>,
  users: <><circle cx="9" cy="8" r="3.2" /><path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6M16 5.3a3 3 0 0 1 0 5.4M18 14.5c2 .7 3 2.6 3 5.5" /></>,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8" /></>,
  film: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4" /></>,
  wallet: <><path d="M3 7h15a3 3 0 0 1 3 3v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 7V6a2 2 0 0 1 2-2h11" /><circle cx="16.5" cy="14" r="1.2" /></>,
  user: <><circle cx="12" cy="8" r="3.4" /><path d="M5 20c0-3.8 3.1-6.5 7-6.5s7 2.7 7 6.5" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  trash: <><path d="M4 7h16M10 3h4M6 7l1 13h10l1-13M10 11v6M14 11v6" /></>,
  edit: <><path d="M4 20h4L19 9l-4-4L4 16z" /></>,
  chevron: <path d="m6 9 6 6 6-6" />,
  layers: <><path d="m12 3 9 5-9 5-9-5z" /><path d="m3 13 9 5 9-5" /></>,
  eye: <><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
  swap: <path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" />,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  flask: <><path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4A2 2 0 0 0 19 18l-5-9V3" /></>,
  scissors: <><circle cx="6" cy="6" r="2.6" /><circle cx="6" cy="18" r="2.6" /><path d="M8 7.6 20 18M8 16.4 20 6" /></>,
  ruler: <><path d="m3 17 14-14 4 4L7 21z" /><path d="M7 13l2 2M10 10l2 2M13 7l2 2" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  refresh: <><path d="M20 11a8 8 0 0 0-14-4M4 5v3h3M4 13a8 8 0 0 0 14 4M20 19v-3h-3" /></>,
  check: <><circle cx="12" cy="12" r="8.5" /><path d="m8.5 12.3 2.4 2.4 4.6-5" /></>,
  info: <><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5M12 8v.5" /></>,
  spark: <><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM18 16l.8 2.2L21 19l-2.2.8L18 22l-.8-2.2L15 19l2.2-.8z" /></>,
  download: <><path d="M12 4v11M7 11l5 5 5-5M5 20h14" /></>,
  send: <><path d="M21 3 10 14M21 3l-7 18-4-7-7-4z" /></>,
  save: <><path d="M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6" /></>,
};
export const Icon = ({ n, size = 18 }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[n]}</svg>;

// Controls a page shows on the right of its title row (e.g. Refresh, period + Export).
export function TitleActions({ children }) {
  const [el, setEl] = useState(null);
  useEffect(() => { setEl(document.querySelector('.dpos-titlebar')) }, []);
  return el ? createPortal(<div className="dpos-head-r tslot">{children}</div>, el) : null;
}

// [path, label, icon, managerOnly]
export const NAV = [
  { group: 'Online store', items: [['/admin/orders', 'Online orders', 'orders', true]] },
  { group: 'Retail billing', items: [
    ['/admin/billing', 'Billing', 'billing'], ['/admin/billing/analytics', 'POS Analytics', 'chart', true], ['/admin/billing/advance', 'Advance Orders', 'clock'], ['/admin/billing/orders', 'Order History', 'orders'], ['/admin/billing/measurements', 'Measurements', 'ruler'],
    ['/admin/billing/inventory', 'Inventory', 'box', true], ['/admin/billing/customers', 'Customers', 'user'], ['/admin/billing/coupons', 'Coupons', 'tag', true],
    ['/admin/billing/birthdays', 'Date of Birth', 'cake', true], ['/admin/billing/expenses', 'Expenses', 'wallet', true]] },
  { group: 'Website', items: [
    ['/admin/reviews', 'Reviews', 'star', true], ['/admin/categories', 'Categories', 'tag', true], ['/admin/trending', 'Trending', 'star', true], ['/admin/reels', 'Reels & Gallery', 'film', true], ['/admin/enquiries', 'Enquiries', 'mail', true], ['/admin/subscribers', 'Subscribers', 'mail', true],
    ['/admin/users', 'Users', 'users', true], ['/admin/delivery', 'Delivery', 'truck', true], ['/admin/sample', 'Sample data', 'flask', true]] },
  { group: 'Settings', items: [['/admin/billing/settings', 'Settings', 'gear', true]] },
];

// Every admin page draws its own sidebar, so its scroll position is kept here: opening a panel near the bottom
// no longer jumps the sidebar back to the top.
const sideScroll = { top: 0, left: 0 };
// Hide the menu to give the page the full screen; remembered on this device.
const readHidden = () => { try { return localStorage.getItem('dhanya.sideHidden') === '1' } catch { return false } };

// On a phone, a table too wide for the screen is shown as cards: mark it and give every cell its column heading.
function useCardTables() {
  useEffect(() => {
    const main = document.querySelector('.dpos-main'); if (!main) return;
    let raf = 0;
    const run = () => {
      raf = 0;
      for (const t of main.querySelectorAll('table')) {
        if (innerWidth > 760) { t.classList.remove('mc'); continue }
        if (!t.classList.contains('mc') && !(t.parentElement.clientWidth && t.scrollWidth > t.parentElement.clientWidth + 4)) continue;
        t.classList.add('mc');
        const heads = [...t.querySelectorAll('thead th')].map(h => h.textContent.trim());
        for (const tr of t.querySelectorAll('tbody tr')) [...tr.children].forEach((td, n) => { td.dataset.l = tr.children.length === heads.length ? heads[n] : '' });
      }
    };
    const later = () => { raf ||= requestAnimationFrame(run) };
    const mo = new MutationObserver(later); mo.observe(main, { childList: true, subtree: true }); addEventListener('resize', later); later();
    return () => { mo.disconnect(); removeEventListener('resize', later); cancelAnimationFrame(raf) };
  }, []);
}

export default function AdminShell({ title, sub, actions, children }) {
  useCardTables();
  const side = useRef();
  useLayoutEffect(() => {
    const el = side.current; if (!el) return;
    el.scrollTop = sideScroll.top; el.scrollLeft = sideScroll.left;
    const on = el.querySelector('.dpos-nav.on');
    if (on) { // keep the open panel's button visible inside the sidebar (only the sidebar scrolls, never the page)
      const a = on.getBoundingClientRect(), b = el.getBoundingClientRect();
      if (a.top < b.top) el.scrollTop -= b.top - a.top + 12; else if (a.bottom > b.bottom) el.scrollTop += a.bottom - b.bottom + 12;
      if (a.left < b.left) el.scrollLeft -= b.left - a.left + 12; else if (a.right > b.right) el.scrollLeft += a.right - b.right + 12;
    }
  }, []);
  useEffect(() => installInstantSelect(), []); // dropdowns open at once
  // tapping an amount box selects its contents, so the first digit typed replaces a 0 or an auto-filled amount
  useEffect(() => {
    const f = e => { const t = e.target; if (t?.tagName === 'INPUT' && /^(decimal|numeric)$/.test(t.inputMode || '') && t.value) setTimeout(() => { try { t.select() } catch { /* not selectable */ } }, 0) };
    document.addEventListener('focusin', f); return () => document.removeEventListener('focusin', f);
  }, []);
  const { user, site, signOut } = useApp();
  const nm = site?.store?.name || 'Dhanyas Boutique';
  const manager = !!user && ['owner', 'admin'].includes(user.role);
  const pages = useStaffAccess(user); const { pathname } = useLocation();
  const allNav = NAV.flatMap(g => g.items.map(i => i[0]));
  const here = pages && allNav.filter(p => pathname === p || pathname.startsWith(p + '/')).sort((a, b) => b.length - a.length)[0];
  const initial = (user?.name || user?.email || 'A').trim()[0].toUpperCase();
  const [hidden, setHidden] = useState(readHidden);
  const [drawer, setDrawer] = useState(false); // phones: the menu slides in from the left
  useEffect(() => { setDrawer(false) }, [pathname]);
  useEffect(() => { if (!drawer) return; const k = e => e.key === 'Escape' && setDrawer(false); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [drawer]);
  const toggleSide = () => setHidden(h => { const n = !h; try { localStorage.setItem('dhanya.sideHidden', n ? '1' : '0') } catch { /* storage unavailable */ } return n });
  if (pages && here && !pages.includes(here)) return <Navigate to={pages.find(p => allNav.includes(p)) || '/'} replace />;
  return (
    <div className={`dpos ${hidden ? 'side-off' : ''} ${drawer ? 'drawer-on' : ''}`}>
      {drawer && <div className="dpos-shade" onClick={() => setDrawer(false)} aria-hidden="true" />}
      <nav className="dpos-side" aria-label="Admin sections" ref={side} onScroll={e => { sideScroll.top = e.currentTarget.scrollTop; sideScroll.left = e.currentTarget.scrollLeft }}>
        <button type="button" className="dpos-side-x" title="Close menu" aria-label="Close menu" onClick={() => (drawer ? setDrawer(false) : toggleSide())}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
        <Link to="/admin/billing" className="dpos-brand" aria-label={nm}><span className="wm-text"><b>{nm.split(' ')[0]}</b><i>{nm.split(' ').slice(1).join(' ') || 'Boutique'}</i></span><i className="dpos-role">{user?.role === 'inventory' ? 'STOCK' : manager ? 'ADMIN' : 'CASHIER'}</i></Link>
        {NAV.map(g => {
          const items = g.roles && !g.roles.includes(user?.role) ? [] : g.items.filter(i => pages ? pages.includes(i[0]) : (!i[3] || manager));
          return items.length ? (
            <div key={g.group} style={{ display: 'contents' }}>
              <p className="dpos-grp">{g.group.toUpperCase()}</p>
              {items.map(([to, label, icon]) => <NavLink key={to} to={to} end className={({ isActive }) => `dpos-nav ${isActive ? 'on' : ''}`}><Icon n={icon} />{label}</NavLink>)}
            </div>) : null;
        })}
        <div className="dpos-sfoot">
          <button type="button" className="dpos-logout" onClick={signOut}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" /></svg>Log out</button>
          <div className="dpos-access"><span>{initial}</span><b>{manager ? 'Admin Access' : 'Staff Access'}</b></div>
        </div>
      </nav>
      <main className="dpos-main" id="main">
        <div className="dpos-top"><button type="button" className="dpos-burger" aria-label="Open menu" aria-expanded={drawer} onClick={() => setDrawer(true)}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg></button>{hidden && <button type="button" className="dpos-side-open" title="Open menu" aria-label="Open menu" onClick={toggleSide}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg></button>}<b className="dpos-top-name">{nm.toUpperCase()}</b></div>
        <div className="dpos-head dpos-titlebar"><div><h1>{title}</h1>{sub && <p className="sub">{sub}</p>}</div>
          {actions && <div className="dpos-head-r">{actions}</div>}<div className="dpos-top-r"><Link to="/" className="dpos-view">← View Store</Link><span className="dpos-av" title={user?.email} aria-label={`Signed in as ${user?.email || ''}`}>{initial}</span></div></div>
        {children}
        <footer className="dpos-foot">
          <span>© {new Date().getFullYear()} ALL RIGHTS RESERVED. {nm.toUpperCase()}.</span>
          <span>POWERED BY <b>CENEXA SYSTEMS</b> ©{new Date().getFullYear()}</span>
          <em>• Boutique &amp; Tailoring</em>
        </footer>
      </main>
    </div>
  );
}
