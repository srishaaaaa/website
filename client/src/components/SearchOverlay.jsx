import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { useApp } from '../context/App';
import { useModal } from '../lib/hooks';
import { api } from '../lib/api';
import { inr } from '../lib/format';
import { ProductMedia } from './ProductCard3D';

const HKEY = 'dhanya.searches';
const readHist = () => { try { return JSON.parse(localStorage.getItem(HKEY) || '[]') } catch { return [] } };
const EMPTY = { products: [], categories: [], collections: [] };

export default function SearchOverlay() {
  const { searchOpen, setSearchOpen, catalog } = useApp();
  const nav = useNavigate();
  const ref = useRef();
  const close = () => setSearchOpen(false);
  useModal(searchOpen, close, ref);
  const [q, setQ] = useState('');
  const [hist, setHist] = useState(readHist);
  const [cursor, setCursor] = useState(-1);
  const [res, setRes] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (searchOpen) { setQ(''); setCursor(-1); setRes(EMPTY); setHist(readHist()) } }, [searchOpen]);
  // The bar drops down right under the header, as wide as it (phones: the screen less a small margin).
  const [pos, setPos] = useState(null);
  useLayoutEffect(() => {
    if (!searchOpen) return;
    const place = () => { const h = document.querySelector('.site-header .hdr')?.getBoundingClientRect(); if (!h) return setPos(null);
      // the storefront is drawn at a CSS zoom on desktop: screen pixels -> the page's own pixels
      const z = parseFloat(getComputedStyle(document.body).zoom) || 1;
      const edge = h.width >= innerWidth - 2 ? 12 * z : 0; setPos({ top: Math.round((h.bottom + 10 * z) / z), left: Math.round((h.left + edge) / z), width: Math.round((h.width - edge * 2) / z) }) };
    place(); addEventListener('resize', place); return () => removeEventListener('resize', place);
  }, [searchOpen]);

  // Live suggestions from the server, debounced; stale responses are ignored.
  const term = q.trim();
  useEffect(() => {
    if (!term) { setRes(EMPTY); setBusy(false); return }
    let dead = false; setBusy(true);
    const t = setTimeout(() => {
      api('/search/suggest?q=' + encodeURIComponent(term)).then(d => !dead && setRes(d)).catch(() => !dead && setRes(EMPTY)).finally(() => !dead && setBusy(false));
    }, 180);
    return () => { dead = true; clearTimeout(t) };
  }, [term]);

  const { products: prods, categories: cats } = res;
  const options = [
    ...prods.map(p => ({ key: 'p' + p.id, to: `/product/${p.slug}` })),
    ...cats.map(c => ({ key: 'c' + c.slug, to: `/shop?category=${c.slug}` })),
    ...(term ? [{ key: 'all', to: `/search?q=${encodeURIComponent(term)}` }] : []),
  ];
  const remember = text => { if (!text) return; const h = [text, ...readHist().filter(x => x !== text)].slice(0, 6); try { localStorage.setItem(HKEY, JSON.stringify(h)) } catch { /* ignore */ } };
  const go = (to, text) => { remember(text ?? term); close(); nav(to) };
  const onKey = e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setCursor(c => Math.min(options.length - 1, c + 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setCursor(c => Math.max(-1, c - 1)) }
    else if (e.key === 'Enter' && term) { e.preventDefault(); go(options[cursor]?.to || `/search?q=${encodeURIComponent(term)}`) }
  };
  const clearHist = () => { try { localStorage.removeItem(HKEY) } catch { /* ignore */ } setHist([]) };
  const active = k => options[cursor]?.key === k;
  const none = term && !busy && !prods.length && !cats.length;
  const catRow = (key, label, kind, to) => (
    <button key={key} id={'so-' + key} role="option" aria-selected={active(key)} className={`s-item cat ${active(key) ? 'on' : ''}`} onClick={() => go(to)}>
      <span className="s-text"><span className="eyebrow">{kind}</span><span className="serif">{label}</span></span><span aria-hidden="true">→</span>
    </button>
  );

  return (
    <AnimatePresence>
      {searchOpen && (
        <div className="overlay-root top sbar-root">
          <motion.div className="scrim" onClick={close} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
          <motion.div ref={ref} className="search glass sbar" style={pos ? { position: 'fixed', top: pos.top, left: pos.left, width: pos.width } : undefined} role="dialog" aria-modal="true" aria-label="Search"
            initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}>
            <div className="search-bar">
              <svg className="sb-ic" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>
              <input data-autofocus type="search" role="combobox" aria-expanded={!!term} aria-controls="search-list" aria-activedescendant={cursor >= 0 ? 'so-' + options[cursor].key : undefined}
                aria-label="Search Dhanyas Boutique" placeholder="Search sarees, lehengas, kurtas…" value={q} onChange={e => { setQ(e.target.value); setCursor(-1) }} onKeyDown={onKey} autoComplete="off" />
              <button className="sb-x" onClick={close} aria-label="Close search"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
            </div>
            {(term || hist.length > 0) && <div className="search-body" id="search-list" role="listbox" aria-label="Suggestions" aria-busy={busy}>
              {!term && (
                <section><div className="row between"><h3 className="eyebrow">Recent searches</h3><button className="link-u small" onClick={clearHist}>Clear</button></div>
                  <div className="chips">{hist.map(h => <button key={h} className="chip" onClick={() => setQ(h)}>{h}</button>)}</div></section>
              )}
              {term && busy && !prods.length && <p className="muted small">Searching…</p>}
              {none && <div className="empty small"><p className="serif big">Nothing found for “{term}”.</p><p className="muted">Check the spelling, or browse everything.</p></div>}
              {prods.map(p => (
                <button key={p.id} id={'so-p' + p.id} role="option" aria-selected={active('p' + p.id)} className={`s-item ${active('p' + p.id) ? 'on' : ''}`} onClick={() => go(`/product/${p.slug}`)}>
                  <span className="s-thumb"><ProductMedia p={p} /></span>
                  <span className="s-text"><span className="serif">{p.name}</span><span className="muted small">{p.category}</span></span>
                  <span>{inr(p.price)}</span>
                </button>
              ))}
              {cats.map(c => catRow('c' + c.slug, c.name, 'Category', `/shop?category=${c.slug}`))}
              {term && (
                <button id="so-all" role="option" aria-selected={active('all')} className={`s-item cat ${active('all') ? 'on' : ''}`} onClick={() => go(`/search?q=${encodeURIComponent(term)}`)}>
                  <span className="s-text"><span className="serif">See all results for “{term}”</span></span><span aria-hidden="true">↵</span>
                </button>
              )}
            </div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
