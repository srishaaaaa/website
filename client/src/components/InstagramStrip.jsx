import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { useApp } from '../context/App';
import { useReduced } from '../lib/hooks';
import { Reveal } from './Motion';
import { useSiteText } from '../lib/siteText';
import { parseVideo } from '../lib/media';
import { BRAND, useSeo } from '../lib/seo';

const IgIcon = ({ size = 18 }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4.2" /><circle cx="17.4" cy="6.6" r="1" fill="currentColor" stroke="none" /></svg>;
const Speaker = ({ off }) => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />{off ? <path d="m16 9.5 5 5m0-5-5 5" /> : <path d="M16 9a4.5 4.5 0 0 1 0 6m2.5-9a8 8 0 0 1 0 12" />}</svg>;

// A vertical reel: muted autoplay while on screen, paused otherwise; the viewer can unmute (never autoplays with sound).
// With reduced motion it does not autoplay and shows the native controls. If the file cannot load, it links to Instagram.
function Reel({ post, label, fallbackUrl }) {
  const v = useRef(); const reduced = useReduced();
  if (parseVideo(post.video).kind !== 'file') return <div className="reel-embed">{post.image ? <img src={post.image} alt={label} loading="lazy" /> : <span className="reel-embed-bg" />}<span className="reel-play" aria-hidden="true">▶</span></div>;
  const [muted, setMuted] = useState(true); const [failed, setFailed] = useState(false);
  useEffect(() => {
    const el = v.current; if (!el || reduced || typeof IntersectionObserver === 'undefined') return;
    // Only plays while mostly on screen, and stays paused while the full-screen viewer is open (two videos decoding at once is what made it stutter).
    let inView = false, locked = !!window.__dhanyaViewer;
    const sync = () => { if (inView && !locked) el.play().catch(() => {}); else el.pause() };
    const io = new IntersectionObserver(([e]) => { inView = e.isIntersecting; sync() }, { threshold: 0.7 });
    const lock = e => { locked = !!e.detail; sync() };
    io.observe(el); addEventListener('dhanya:viewer', lock);
    return () => { io.disconnect(); removeEventListener('dhanya:viewer', lock) };
  }, [reduced]);
  if (failed) {
    if (post.image) return <img src={post.image} alt={label} loading="lazy" />;
    const url = post.href || fallbackUrl;
    return <div className="reel-fail"><p>This video could not be loaded.</p>{url && <a className="btn solid pill" href={url} target="_blank" rel="noopener noreferrer">WATCH ON INSTAGRAM ↗</a>}</div>;
  }
  return (
    <>
      <video ref={v} src={post.video} poster={post.image || undefined} muted={muted} loop playsInline preload="auto" controls={reduced} aria-label={label} onError={() => setFailed(true)} />
      {!reduced && <button className="reel-mute" onClick={e => { e.stopPropagation(); const next = !muted; setMuted(next); if (v.current) { v.current.muted = next; v.current.play().catch(() => {}) } }} aria-pressed={!muted} aria-label={muted ? 'Turn sound on' : 'Mute'}><Speaker off={muted} /></button>}
    </>
  );
}


const Back = () => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6" /></svg>;

// Full-screen viewer for a photo or reel. The back arrow (or Esc) returns to the gallery.
// Reels start playing straight away: first with sound, and muted if the browser blocks that.
function Viewer({ items, start, onClose }) {
  const [i, setI] = useState(start); const box = useRef(); const vid = useRef();
  const cur = items[i];
  const close = useCallback(() => { if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); onClose() }, [onClose]);
  useEffect(() => {
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    window.__dhanyaViewer = true; dispatchEvent(new CustomEvent('dhanya:viewer', { detail: true }));
    box.current?.requestFullscreen?.().catch(() => {});
    const key = e => { if (e.key === 'Escape') close(); else if (e.key === 'ArrowRight') setI(n => Math.min(items.length - 1, n + 1)); else if (e.key === 'ArrowLeft') setI(n => Math.max(0, n - 1)) };
    addEventListener('keydown', key);
    return () => { document.body.style.overflow = prev; window.__dhanyaViewer = false; dispatchEvent(new CustomEvent('dhanya:viewer', { detail: false })); removeEventListener('keydown', key) };
  }, [close, items.length]);
  useEffect(() => {
    const el = vid.current; if (!el) return;
    el.muted = false; el.play().catch(() => { el.muted = true; el.play().catch(() => {}) });
  }, [i]);
  if (!cur) return null;
  const pv = cur.video ? parseVideo(cur.video) : null;
  return createPortal(
    <div className="viewer" ref={box} role="dialog" aria-modal="true" aria-label={cur.video ? 'Reel' : 'Photo'}>
      <button className="viewer-back" onClick={close} aria-label="Back to gallery"><Back /><span>BACK</span></button>
      {items.length > 1 && <span className="viewer-count">{i + 1} / {items.length}</span>}
      <div className="viewer-stage" key={i}>
        {!pv ? <img src={cur.image} alt={cur.alt || 'Boutique photo'} />
          : pv.kind === 'file' ? <video ref={vid} src={pv.src} poster={cur.image || undefined} autoPlay loop playsInline controls />
          : <iframe src={pv.embed} title={cur.alt || 'Reel'} allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowFullScreen />}
      </div>
      {i > 0 && <button className="viewer-nav prev" onClick={() => setI(i - 1)} aria-label="Previous">‹</button>}
      {i < items.length - 1 && <button className="viewer-nav next" onClick={() => setI(i + 1)} aria-label="Next">›</button>}
    </div>, document.body);
}

// "Inside DHANYAS BOUTIQUE": a photo gallery (up to 6) and a row of videos (up to 6), shown separately. Both are managed in
// Admin → Storefront images. Only what has been added is shown; a gallery with nothing in it is hidden.
export default function InstagramStrip() {
  const { site } = useApp();
  const t = useSiteText();
  const [view, setView] = useState(null); // { list, i }
  const ig = site.social?.instagram;
  const all = (ig?.posts || []).filter(p => p.video || p.image);
  const videos = all.filter(p => p.video);
  const photos = all.filter(p => !p.video);
  // Six of each at first (two rows of three); "Load more" adds the next three.
  // Six reels and six photos here; "View all" opens the /reels and /gallery pages with the rest.
  // Phone caption on each tile: a small badge and the description typed in admin (skipped when it is only the default text).
  const cap = (t, kind) => { const title = (t.alt || '').trim(); const plain = !title || /^boutique (video|photo)$/i.test(title);
    return <span className="insta-cap" aria-hidden="true"><b>{kind}</b>{!plain && <span>{title}</span>}</span> };
  return (
    <section className="insta ivory-sec" id="reels" aria-labelledby="ig-h">
      <Reveal className="insta-head">
        <p className="insta-handle"><IgIcon /> <span>{ig?.handle ? `@${ig.handle}` : 'INSTAGRAM'}</span></p>
        <h2 id="ig-h">{t.instaTitle}</h2>
        <p className="insta-sub">{t.instaSub}</p>
        {ig?.url && <a className="btn solid pill" href={ig.url} target="_blank" rel="noopener noreferrer" data-cursor="FOLLOW"><IgIcon size={16} /> FOLLOW ON INSTAGRAM <span aria-hidden="true">↗</span></a>}
      </Reveal>
      {/* Two separate galleries: reels (tall videos) and photos (4:5 photo grid). */}
      {videos.length > 0 && <div className="insta-block insta-reels">
        <div className="insta-bh"><h3>Reel Gallery</h3><span>{videos.length} {videos.length === 1 ? 'REEL' : 'REELS'}</span></div>
        <ul className="insta-grid">
          {videos.slice(0, 6).map((t, i) => {
            return (
              <Reveal as="li" key={t.video + i} delay={(i % 3) * 0.1}>
                <div className="insta-tile insta-click" onClick={() => setView({ list: videos, i })} role="button" tabIndex={0} aria-label="Play reel full screen" onKeyDown={e => { if (e.key === 'Enter') setView({ list: videos, i }) }}>
                  <Reel post={t} label={t.alt || 'Boutique video'} fallbackUrl={ig?.url} />
                  {cap(t, 'REEL')}
                  {t.href && <a className="insta-open" onClick={e => e.stopPropagation()} href={t.href} target="_blank" rel="noopener noreferrer" aria-label="Open this post on Instagram">↗</a>}
                </div>
              </Reveal>
            );
          })}
        </ul>
        {videos.length > 6 && <div className="insta-more"><Link className="btn pill insta-more-btn" to="/reels">VIEW ALL REELS <span>({videos.length})</span></Link></div>}
      </div>}
      {photos.length > 0 && <div className="insta-block insta-photos">
        <div className="insta-bh"><h3>Photo Gallery</h3><span>{photos.length} {photos.length === 1 ? 'PHOTO' : 'PHOTOS'}</span></div>
        <ul className="insta-grid">
          {photos.slice(0, 6).map((t, i) => {
            return (
              <Reveal as="li" key={t.image + i} delay={(i % 3) * 0.1}>
                <div className="insta-tile insta-click" onClick={() => setView({ list: photos, i })} role="button" tabIndex={0} aria-label="View photo full screen" onKeyDown={e => { if (e.key === 'Enter') setView({ list: photos, i }) }}>
                  <img src={t.image} alt={t.alt || 'Boutique photo'} loading="lazy" />
                  {cap(t, 'PHOTO')}
                  {t.href && <a className="insta-open" onClick={e => e.stopPropagation()} href={t.href} target="_blank" rel="noopener noreferrer" aria-label="Open this post on Instagram">↗</a>}
                </div>
              </Reveal>
            );
          })}
        </ul>
        {photos.length > 6 && <div className="insta-more"><Link className="btn pill insta-more-btn" to="/gallery">VIEW ALL PHOTOS <span>({photos.length})</span></Link></div>}
      </div>}
      {view && <Viewer items={view.list} start={view.i} onClose={() => setView(null)} />}
    </section>
  );
}

// /gallery: every photo from Admin → Reels & Photo Gallery, on its own page (two per row on phones, three on desktop).
// Opened from "View all photos" under the home page gallery. Tapping a photo opens it full screen.
export function GalleryPage() {
  const { site } = useApp();
  const [view, setView] = useState(null);
  const ready = !!site.social;
  const photos = (site.social?.instagram?.posts || []).filter(p => p.image && !p.video);
  useSeo({ title: `Photo Gallery | ${BRAND}`, path: '/gallery', description: `Photos from ${BRAND}: sarees, lehengas, bridal and festive looks from our boutique.` });
  const cap = t => { const title = (t.alt || '').trim(); const plain = !title || /^boutique photo$/i.test(title);
    return <span className="insta-cap" aria-hidden="true"><b>PHOTO</b>{!plain && <span>{title}</span>}</span> };
  return (
    <div className="catalog gallery-page">
      <header className="cat-hero"><div className="cat-hero-in">
        <p className="eyebrow">THE BOUTIQUE</p>
        <h1 className="serif">Photo <em>Gallery</em></h1>
        <p className="cat-count">{ready ? `${photos.length} ${photos.length === 1 ? 'photo' : 'photos'} · from our boutique and shoots` : '\u00a0'}</p>
      </div></header>
      <div className="insta-block insta-photos gal-all">
        {!ready && <p className="muted">Loading photos…</p>}
        {ready && !photos.length && <div className="empty"><p className="serif big">No photos yet.</p><Link className="btn" to="/">BACK TO HOME</Link></div>}
        <ul className="insta-grid">
          {photos.map((t, i) => (
            <li key={t.image + i}>
              <div className="insta-tile insta-click" onClick={() => setView(i)} role="button" tabIndex={0} aria-label="View photo full screen" onKeyDown={e => { if (e.key === 'Enter') setView(i) }}>
                <img src={t.image} alt={t.alt || 'Boutique photo'} loading={i < 6 ? 'eager' : 'lazy'} />
                {cap(t)}
              </div>
            </li>))}
        </ul>
        {ready && photos.length > 0 && <div className="insta-more"><Link className="btn pill insta-more-btn" to="/#reels">BACK TO HOME</Link></div>}
      </div>
      {view != null && <Viewer items={photos} start={view} onClose={() => setView(null)} />}
    </div>
  );
}

// /reels: every reel from Admin → Reels & Photo Gallery on its own page (two per row on phones, three on desktop).
// Opened from "View all reels" under the home page reels. Tapping a reel plays it full screen.
export function ReelsPage() {
  const { site } = useApp();
  const [view, setView] = useState(null);
  const ig = site.social?.instagram;
  const ready = !!site.social;
  const reels = (ig?.posts || []).filter(p => p.video);
  useSeo({ title: `Reels | ${BRAND}`, path: '/reels', description: `Short videos from ${BRAND}: sarees, lehengas and festive looks in motion.` });
  const cap = t => { const title = (t.alt || '').trim(); const plain = !title || /^boutique video$/i.test(title);
    return <span className="insta-cap" aria-hidden="true"><b>REEL</b>{!plain && <span>{title}</span>}</span> };
  return (
    <div className="catalog gallery-page">
      <header className="cat-hero"><div className="cat-hero-in">
        <p className="eyebrow">THE BOUTIQUE</p>
        <h1 className="serif">Reel <em>Gallery</em></h1>
        <p className="cat-count">{ready ? `${reels.length} ${reels.length === 1 ? 'reel' : 'reels'} · tap one to watch it full screen` : '\u00a0'}</p>
      </div></header>
      <div className="insta-block insta-reels gal-all">
        {!ready && <p className="muted">Loading reels…</p>}
        {ready && !reels.length && <div className="empty"><p className="serif big">No reels yet.</p><Link className="btn" to="/">BACK TO HOME</Link></div>}
        <ul className="insta-grid">
          {reels.map((t, i) => (
            <li key={t.video + i}>
              <div className="insta-tile insta-click" onClick={() => setView(i)} role="button" tabIndex={0} aria-label="Play reel full screen" onKeyDown={e => { if (e.key === 'Enter') setView(i) }}>
                <Reel post={t} label={t.alt || 'Boutique video'} fallbackUrl={ig?.url} />
                {cap(t)}
                {t.href && <a className="insta-open" onClick={e => e.stopPropagation()} href={t.href} target="_blank" rel="noopener noreferrer" aria-label="Open this post on Instagram">↗</a>}
              </div>
            </li>))}
        </ul>
        {ready && reels.length > 0 && <div className="insta-more"><Link className="btn pill insta-more-btn" to="/#reels">BACK TO HOME</Link></div>}
      </div>
      {view != null && <Viewer items={reels} start={view} onClose={() => setView(null)} />}
    </div>
  );
}
