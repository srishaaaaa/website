import { NavLink, useLocation } from 'react-router-dom';
import { useApp } from '../context/App';

// The app-style tab bar at the bottom of the shop on phones: Home · Categories · Wishlist · Account.
// Hidden on wider screens (CSS) and on the product page, where the Add to cart bar takes its place.
const I = ({ d }) => <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const TABS = [
  ['/', 'Home', <><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V21h14V9.5" /><path d="M10 21v-6h4v6" /></>],
  ['/collections', 'Categories', <><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.5" /></>],
  ['/wishlist', 'Wishlist', <path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.3 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10Z" />],
  ['/account', 'Account', <><circle cx="12" cy="8" r="3.6" /><path d="M4.5 20.5c0-4 3.3-6.8 7.5-6.8s7.5 2.8 7.5 6.8" /></>],
];

export default function MobileTabBar() {
  const { wish } = useApp();
  const { pathname } = useLocation();
  if (pathname.startsWith('/product/') || pathname === '/checkout') return null;
  const on = to => to === '/' ? pathname === '/' : to === '/collections' ? pathname.startsWith('/collections') || pathname === '/shop' : pathname.startsWith(to);
  return (
    <nav className="mtab" aria-label="Shop sections">
      {TABS.map(([to, label, d]) => (
        <NavLink key={to} to={to} className={on(to) ? 'on' : ''} aria-current={on(to) ? 'page' : undefined}>
          <span className="mtab-ic"><I d={d} />{to === '/wishlist' && wish.length > 0 && <b>{wish.length}</b>}</span>{label}
        </NavLink>
      ))}
    </nav>
  );
}
