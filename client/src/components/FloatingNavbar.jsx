import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { useApp } from '../context/App';
import { useModal, useReduced } from '../lib/hooks';
import Wordmark from './Wordmark';
import ProductArt from './ProductArt';
import { ProductMedia } from './ProductCard3D';
import { inr } from '../lib/format';

const Icon = ({ d, children }) => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true">{children || <path d={d} />}</svg>;
const SearchI = () => <Icon><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></Icon>;
const UserI = () => <Icon><circle cx="12" cy="8.5" r="3.8" /><path d="M4.5 20c.9-3.6 3.9-5.2 7.5-5.2s6.6 1.6 7.5 5.2" /></Icon>;
const HeartI = () => <Icon d="M12 20.5s-7.5-4.6-7.5-10.3A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.6c0 5.7-7.5 10.3-7.5 10.3Z" />;
const BagI = () => <Icon><path d="M5.5 8.5h13l-1 11.5h-11z" /><path d="M9 8.5V7a3 3 0 0 1 6 0v1.5" /></Icon>;

// Small dropdowns for "Collection" and "Categories": plain lists, no photographs. The admin chooses which items appear and in
// what order (Admin → Storefront images → Homepage picks); until then everything is listed.
function MegaMenu({ kind, x, onNavigate }) {
  const { catalog, site } = useApp();
  const hp = site.homepage || {};
  const ordered = (list, slugs) => slugs?.length ? slugs.map(s => list.find(x => x.slug === s)).filter(Boolean) : list;
  const rows = kind === 'collections'
    ? [{ name: 'All collections', to: '/collections' }, ...ordered(catalog.collections, hp.collections).map(c => ({ name: c.name, to: `/collections/${c.slug}` }))]
    : [...ordered(catalog.categories, hp.categories).map(c => ({ name: c.name, to: `/shop?category=${c.slug}` }))];
  const label = kind === 'collections' ? 'Collections' : 'Categories';
  return (
    <motion.div className={`mega mega-sm mega-${kind}`} style={x != null ? { left: `clamp(12px, ${Math.round(x - 220)}px, calc(100vw - 452px))` } : undefined} initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}>
      <div className="mega-in">
        <div className="mega-col">
          <p className="mega-label">{label}</p>
          <ul className="mega-cats" aria-label={label}>
            {rows.map((c, i) => (
              <motion.li key={c.to} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.03 + i * 0.025, duration: 0.3, ease: [0.22, 1, 0.36, 1] }}>
                <Link to={c.to} onClick={onNavigate}><span className="t">{c.name}</span><span className="ar" aria-hidden="true">→</span></Link>
              </motion.li>
            ))}
          </ul>
        </div>
      </div>
    </motion.div>
  );
}

// The side menu: a plum drawer from the left with the customer, the main pages (with icons) and a sign-up card.
const MI = ({ d }) => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const MENU = [
  ['Home', '/', <><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V21h14V9.5" /></>],
  ['Categories', '/collections', <><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.5" /></>],
  ['Shop all', '/shop', <><path d="M5 8h14l-1 12H6z" /><path d="M9 8V6a3 3 0 0 1 6 0v2" /></>],
  ['Best Sellers', '/shop?flag=best', <path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z" />],
  ['Wishlist', '/wishlist', <path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.3 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10Z" />],
  ['Account', '/account', <><circle cx="12" cy="8" r="3.6" /><path d="M4.5 20.5c0-4 3.3-6.8 7.5-6.8s7.5 2.8 7.5 6.8" /></>],
  ['About Us', '/about', <><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5M12 8v.5" /></>],
  ['Contact Us', '/#contact', <><path d="M4 5h16v12H8l-4 3z" /></>],
];
function MobileMenu() {
  const { menuOpen, setMenuOpen, user, wish, signOut } = useApp();
  const nav = useNavigate();
  const ref = useRef(); const close = () => setMenuOpen(false);
  const { pathname, search } = useLocation();
  const best = pathname === '/shop' && search.includes('flag=best');
  useModal(menuOpen, close, ref);
  const name = user?.name || 'Guest User';
  return (
    <AnimatePresence>
      {menuOpen && (<>
        <motion.div className="sm-shade" onClick={close} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} aria-hidden="true" />
        <motion.div ref={ref} className="mobile-menu sm" role="dialog" aria-modal="true" aria-label="Menu" initial={{ x: '-100%' }} animate={{ x: 0 }} exit={{ x: '-100%' }} transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}>
          <div className="sm-top"><Wordmark onClick={close} /><button className="sm-x" onClick={close} aria-label="Close menu"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button></div>
          <Link to={user ? '/account' : '/login'} className="sm-user" onClick={close}>
            <span className="sm-av" aria-hidden="true">{user ? name.trim()[0].toUpperCase() : <MI d={<><circle cx="12" cy="8" r="3.6" /><path d="M4.5 20.5c0-4 3.3-6.8 7.5-6.8s7.5 2.8 7.5 6.8" /></>} />}</span>
            <span><b>{name}</b><small>{user ? user.email : 'Sign in or explore our collections'}</small></span>
          </Link>
          <nav className="sm-list" aria-label="Mobile">
            {MENU.map(([n, to, d]) => {
              const base = to.split(/[?#]/)[0]; const on = to.includes('flag=best') ? best : base === '/' ? to === '/' && pathname === '/' : base === '/shop' ? pathname === '/shop' && !best : pathname.startsWith(base);
              return <Link key={n} to={to} onClick={close} className={on ? 'on' : ''}><MI d={d} /><span>{n}</span>{n === 'Wishlist' && wish.length > 0 && <b className="sm-count">{wish.length}</b>}</Link>;
            })}
          </nav>
          <div className="sm-end">
            {user ? <button type="button" className="sm-logout" onClick={async () => { close(); await signOut(); nav('/') }}><MI d={<><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" /><path d="M10 17l5-5-5-5M15 12H3" /></>} />Log out</button>
              : <Link to="/login" className="sm-logout" onClick={close}><MI d={<><path d="M9 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3" /><path d="M14 17l5-5-5-5M19 12H8" /></>} />Sign in</Link>}
          </div>
        </motion.div>
      </>)}
    </AnimatePresence>
  );
}

const LINKS = [
  { label: 'HOME', to: '/', on: (p, h) => p === '/' && !h },
  { label: 'CATEGORIES', to: '/shop', mega: 'categories', on: p => p === '/shop' || p.startsWith('/product') },
  { label: 'SHOP STORY', to: '/#story', on: (p, h) => p === '/' && h === '#story' },
  { label: 'CONTACT', to: '/#contact', on: (p, h) => p === '/' && (h === '#contact' || h === '#enquiry') },
];

export default function FloatingNavbar() {
  const { entered, bagCount, wish, setBagOpen, setSearchOpen, setMenuOpen, user } = useApp();
  const { pathname, hash } = useLocation();
  const [scrolled, setScrolled] = useState(false);
  const [anchor, setAnchor] = useState(null); // x of the link the open dropdown hangs from
  const [mega, setMega] = useState(null); // which dropdown is open: 'collections' | 'categories' | null
  const closeT = useRef();

  useEffect(() => { const f = () => setScrolled(scrollY > 60); f(); addEventListener('scroll', f, { passive: true }); return () => removeEventListener('scroll', f) }, []);
  useEffect(() => setMega(null), [pathname, hash]);
  useEffect(() => { const k = e => e.key === 'Escape' && setMega(null); addEventListener('keydown', k); return () => removeEventListener('keydown', k) }, []);
  const open = (which, el) => { clearTimeout(closeT.current); setMega(which); if (el) { const r = el.getBoundingClientRect(); setAnchor(r.left + r.width / 2) } };
  const later = () => { clearTimeout(closeT.current); closeT.current = setTimeout(() => setMega(null), 140) };

  return (
    <>
      <motion.header className={`site-header ${scrolled ? 'compact' : ''}`} initial={{ opacity: 0, y: -24 }} animate={entered ? { opacity: 1, y: 0 } : { opacity: 0, y: -24 }} transition={{ duration: 0.9, delay: entered ? 0.2 : 0, ease: [0.22, 1, 0.36, 1] }}
        onMouseLeave={later} onMouseEnter={() => mega && open(mega)}>
        <div className="hdr">
          <button className="icon-btn burger" onClick={() => setMenuOpen(true)} aria-label="Open menu"><svg width="22" height="22" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.4" fill="none" aria-hidden="true"><path d="M3 8h18M3 16h18" /></svg></button>
          <Wordmark className="hdr-logo" />
          <nav className="primary" aria-label="Primary">
            {LINKS.map(({ label, to, mega: hasMega, on: isOn }) => {
              const on = isOn(pathname, hash);
              const link = (
                <Link key={to} to={to} className={on ? 'active' : ''} aria-current={on ? 'page' : undefined} onMouseEnter={hasMega ? e => open(hasMega, e.currentTarget) : later} {...(hasMega ? { 'aria-haspopup': 'true', 'aria-expanded': mega === hasMega } : {})}>
                  {on && <motion.i className="nav-pill" layoutId="nav-pill" transition={{ type: 'spring', stiffness: 380, damping: 32 }} />}
                  <span>{label}</span>
                </Link>
              );
              return hasMega ? <div key={to} className="has-mega" onFocus={e => open(hasMega, e.currentTarget.querySelector('a'))} onBlur={e => !e.currentTarget.contains(e.relatedTarget) && later()}>{link}</div> : link;
            })}
          </nav>
          <div className="hdr-tools">
            <div className="tools-pill">
              <button className="tool" onClick={() => setSearchOpen(true)} aria-label="Search" data-cursor="SEARCH"><SearchI /><span>SEARCH</span></button>
              <i className="sep hide-sm" aria-hidden="true" />
              <Link className="tool hide-sm" to={user ? '/account' : '/login'} aria-label={user ? 'Account' : 'Sign in'}><UserI /><span>PROFILE</span></Link>
              <Link className="tool hide-sm" to="/wishlist" aria-label={`Wishlist, ${wish.length} saved`}><HeartI /><span>WISHLIST</span>{wish.length > 0 && <b className="count">{wish.length}</b>}</Link>
              <button className="cart-pill" onClick={() => setBagOpen(true)} aria-label={`Shopping bag, ${bagCount} items`} data-cursor="BAG"><BagI /><span>BAG</span>
                {bagCount > 0 && <motion.b key={bagCount} className="cart-n" initial={{ scale: 1.7 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 400, damping: 14 }}>{bagCount}</motion.b>}
              </button>
            </div>
          </div>
        </div>
        <AnimatePresence>{mega && <div key={mega} onMouseEnter={() => open(mega)} onMouseLeave={later}><MegaMenu kind={mega} x={anchor} onNavigate={() => setMega(null)} /></div>}</AnimatePresence>
      </motion.header>
      <MobileMenu />
    </>
  );
}
