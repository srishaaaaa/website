import { lazy, Suspense, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AnimatePresence } from 'framer-motion';
import { useApp } from './context/App';
import { useStaffAccess, ADMIN_ORDER } from './lib/staffAccess';
import { NAV } from './components/AdminShell';
import MobileTabBar from './components/MobileTabBar';
import FloatingNavbar from './components/FloatingNavbar';
import LuxuryFooter from './components/LuxuryFooter';
import Intro from './components/Intro';
import Toasts from './components/Toasts';
import CartDrawer from './components/CartDrawer';
import SearchOverlay from './components/SearchOverlay';
import { GalleryPage, ReelsPage } from './components/InstagramStrip';
import QuickView from './components/QuickView';
import PageTransition from './components/PageTransition';
import Home from './pages/Home';
import SmoothScroll from './components/SmoothScroll';
import { Shop, Collections, CollectionPage, Search } from './pages/Browse';
import Product from './pages/Product';
import { Wishlist, CartPage, Checkout, Auth } from './pages/Shopping';
import { Account } from './pages/Account';
import { About, Journal, NotFound, Policy } from './pages/Static';
import { BRAND, setSeo } from './lib/seo';

// Dhanya POS is admin-only and code-split: public visitors never download it.
// Each lazy element is created once at module level (never inside render).
// The one loading screen of the website (same as the one shown while the site starts). Admin pages get no full-screen loader.
function PageLoader() {
  if (location.pathname.startsWith('/admin') || window.self !== window.top) return <div className="page-pad" />;
  return (
    <div className="boot" role="status" aria-label="Loading Dhanyas Boutique">
      <svg viewBox="0 0 64 64" aria-hidden="true"><g fill="none" stroke="#C6A46A" strokeWidth="1.5"><ellipse cx="32" cy="32" rx="9" ry="26" /><ellipse cx="32" cy="32" rx="9" ry="26" transform="rotate(45 32 32)" /><ellipse cx="32" cy="32" rx="9" ry="26" transform="rotate(90 32 32)" /><ellipse cx="32" cy="32" rx="9" ry="26" transform="rotate(135 32 32)" /></g></svg>
      <b>DHANYAS</b><small>BOUTIQUE</small><i />
    </div>
  );
}
const lazyEl = (load, name) => { const C = lazy(() => load().then(m => ({ default: name ? m[name] : m.default }))); return <Suspense fallback={<PageLoader />}><C /></Suspense> };
const store = () => import('./pages/AdminStore'), media = () => import('./pages/AdminMedia'), more = () => import('./pages/AdminMore');
const A = {
  pos: lazyEl(() => import('./pages/AdminPos')), invoice: lazyEl(() => import('./pages/InvoicePage')), coupon: lazyEl(() => import('./pages/CouponCard')),
  orders: lazyEl(store, 'AdminOrders'), reviews: lazyEl(store, 'AdminReviews'), users: lazyEl(store, 'AdminUsers'), settings: lazyEl(store, 'AdminSettings'),
  delivery: lazyEl(() => import('./pages/AdminDelivery')), categories: lazyEl(more, 'AdminCategories'), reels: lazyEl(more, 'AdminReels'),
trending: lazyEl(media, 'AdminTrending'), sitetext: lazyEl(media, 'AdminSiteText'), enquiries: lazyEl(media, 'AdminEnquiries'), subscribers: lazyEl(media, 'AdminSubscribers'), sample: lazyEl(media, 'AdminSample'),
};

// /admin opens the first page of the sidebar that this staff member is allowed to see (set by the owner in POS Settings → Staff access).
function AdminHome() {
  const { user, authReady } = useApp();
  const pages = useStaffAccess(user);
  if (!authReady) return null;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role === 'customer') return <Navigate to="/account" replace />;
  if (!pages) return null;
  const order = ADMIN_ORDER;
  return <Navigate to={order.find(p => pages.includes(p)) || '/account'} replace />;
}

// Admin: once the first admin page is up, fetch the code of every other admin page in the background, so moving between panels is instant.
let adminWarm = false;
function warmAdmin() {
  if (adminWarm) return; adminWarm = true;
  const go = () => [store, media, more, () => import('./pages/AdminPos'), () => import('./pages/InvoicePage'), () => import('./pages/AdminDelivery'),
].reduce((p, f) => p.then(() => f()).catch(() => {}), Promise.resolve());
  (window.requestIdleCallback || (f => setTimeout(f, 1200)))(go, { timeout: 2500 });
}

export default function App() {
  const { entered, enter, setBagOpen, setSearchOpen, setMenuOpen, setQuick } = useApp();
  const location = useLocation();
  useEffect(() => { if (location.pathname === '/admin' || location.pathname.startsWith('/admin/')) warmAdmin() }, [location.pathname]);
  const bare = location.pathname.startsWith('/invoice/') || location.pathname.startsWith('/coupon/') || location.pathname.startsWith('/admin/stitching/print/'); // invoice / job card pages are clean documents: no site header, footer, intro or overlays

  const admin = location.pathname === '/admin' || location.pathname.startsWith('/admin/'); // the admin panel has its own sidebar: no website menu, footer or intro
  const site = !bare && !admin;

  // Private pages (bag, checkout, account, sign-in, admin, invoices, coupons) are never indexed; public pages set their own tags.
  useEffect(() => {
    const p = location.pathname;
    const name = p.startsWith('/admin') ? 'Admin' : p.startsWith('/invoice/') ? 'Invoice' : p.startsWith('/coupon/') ? 'Coupon'
      : { '/cart': 'Your Bag', '/checkout': 'Checkout', '/account': 'My Account', '/wishlist': 'Wishlist', '/login': 'Sign In', '/register': 'Create Account' }[p];
    if (name && !p.startsWith('/invoice/')) setSeo({ title: `${name} | ${BRAND}`, noindex: true });
    else if (p.startsWith('/invoice/')) setSeo({ title: document.title, noindex: true }); // the invoice page names itself
  }, [location.pathname]);

  // Overlays never outlive a navigation.
  useEffect(() => { setBagOpen(false); setSearchOpen(false); setMenuOpen(false); setQuick(null) }, [location.pathname]); // eslint-disable-line

  return (
    <>
      <a className="skip-link" href="#main">Skip to content</a>
      <AnimatePresence>{!entered && site && <Intro key="intro" onDone={enter} />}</AnimatePresence>
      {site && <FloatingNavbar />}
      {site && <SmoothScroll />}
      <PageTransition>
        <Routes location={location}>
          <Route path="/" element={<Home />} />
          <Route path="/shop" element={<Shop />} />
          <Route path="/collections" element={<Collections />} />
          <Route path="/collections/:slug" element={<CollectionPage />} />
          <Route path="/product/:slug" element={<Product />} />
          <Route path="/search" element={<Search />} />
          <Route path="/wishlist" element={<Wishlist />} />
          <Route path="/cart" element={<CartPage />} />
          <Route path="/checkout" element={<Checkout />} />
          <Route path="/login" element={<Auth mode="login" />} />
          <Route path="/register" element={<Auth mode="register" />} />
          <Route path="/account" element={<Account />} />
          <Route path="/admin" element={<AdminHome />} />
          <Route path="/admin/orders" element={A.orders} />
          <Route path="/admin/reviews" element={A.reviews} />
          <Route path="/admin/users" element={A.users} />
          <Route path="/admin/categories" element={A.categories} />
          <Route path="/admin/reels" element={A.reels} />
          <Route path="/admin/settings" element={<Navigate to="/admin/billing/settings" replace />} />
          <Route path="/admin/delivery" element={A.delivery} />
          <Route path="/admin/products" element={<Navigate to="/admin/billing/inventory" replace />} />
          <Route path="/admin/storefront" element={<Navigate to="/admin/categories" replace />} />
          <Route path="/admin/trending" element={A.trending} />
          <Route path="/admin/site-text" element={<Navigate to="/admin/orders" replace />} />
          <Route path="/admin/enquiries" element={A.enquiries} />
          <Route path="/admin/subscribers" element={A.subscribers} />
          <Route path="/admin/sample" element={A.sample} />
          <Route path="/invoice/:token" element={A.invoice} />
          <Route path="/coupon/:code" element={A.coupon} />
          <Route path="/admin/stitching/*" element={<Navigate to="/admin/billing/measurements" replace />} />
          <Route path="/admin/billing" element={A.pos} />
          <Route path="/admin/billing/:tab" element={A.pos} />
          <Route path="/about" element={<About />} />
          <Route path="/gallery" element={<GalleryPage />} />
          <Route path="/reels" element={<ReelsPage />} />
          <Route path="/journal" element={<Journal />} />
          <Route path="/privacy" element={<Policy slug="privacy" title="Privacy policy" />} />
          <Route path="/terms" element={<Policy slug="terms" title="Terms and conditions" />} />
          <Route path="/shipping-returns" element={<Policy slug="shipping-returns" title="Shipping and returns" />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </PageTransition>
      {site && <><LuxuryFooter />
      <CartDrawer /><SearchOverlay /><QuickView /><MobileTabBar /></>}
      {!bare && <Toasts />}
    </>
  );
}
