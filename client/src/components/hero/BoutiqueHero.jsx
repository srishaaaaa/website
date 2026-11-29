import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useApp } from '../../context/App';
import { useReduced } from '../../lib/hooks';
import { usePointerVars } from '../../lib/usePointerVars';
import { inr } from '../../lib/format';
import { campaign } from '../../config/content';
import { Magnetic } from '../Motion';
import { ProductMedia } from '../ProductCard3D';
import BlankFrame from '../BlankFrame';
import EditorialTypography from './EditorialTypography';

const rise = d => ({ initial: { opacity: 0, y: 24 }, transition: { duration: 0.9, delay: d, ease: [0.22, 1, 0.36, 1] } });
const CHIPS = [['ALL', '/shop?category=sarees'], ['SILK', '/search?q=silk'], ['COTTON', '/search?q=cotton'], ['FESTIVE', '/search?q=festive'], ['BRIDAL', '/search?q=bridal']];

// A lotus drawn with a few petals; used as an ornament (divider, corners, caption).
const Lotus = ({ className = '' }) => (
  <svg className={className} viewBox="0 0 200 120" fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinejoin="round" aria-hidden="true">
    {[-62, -32, 0, 32, 62].map(r => <path key={r} d="M100 112C74 92 68 52 100 8c32 44 26 84 0 104Z" transform={`rotate(${r} 100 112)`} fill="currentColor" fillOpacity=".09" />)}
  </svg>
);

// Editorial hero: a large ivory panel with an oversized serif headline, a model photograph that overlaps the panel,
// a textile inset, and a "For you" discovery panel layered behind. Photographs are managed in
// Admin → Storefront images; until they are added the frames stay blank. Discovery items are real products.
// Fades in when loaded; framed on the focus point set in Admin → Storefront images (default: keeps faces in view).
// Shown until a hero photo is uploaded in Admin → Storefront images.
const HERO_FALLBACK = '/images/hero-model.webp';

function HeroPhoto({ src, alt, pos }) {
  const [ok, setOk] = useState(false);
  return <img src={src} alt={alt} fetchpriority="high" decoding="async" className={ok ? 'is-in' : ''} style={{ objectPosition: pos || '50% 18%' }} onLoad={() => setOk(true)} ref={el => { if (el && el.complete && el.naturalWidth && !ok) setOk(true) }} />;
}

// Phone hero designs to compare: ?hero=1 … ?hero=4 shows one (remembered on this device); ?hero=0 goes back to the current one.
function heroLook() {
  try {
    const q = new URLSearchParams(window.location.search).get('hero');
    if (q !== null) localStorage.setItem('dhanya.hero', q);
    const v = q ?? localStorage.getItem('dhanya.hero');
    return /^[1-4]$/.test(v || '') ? `hv hv${v}` : '';
  } catch { return '' }
}

export default function BoutiqueHero() {
  const { entered, catalog, site } = useApp();
  const reduced = useReduced();
  const ref = useRef();
  usePointerVars(ref, !reduced);
  const show = entered; // entrance waits for the intro to finish
  const b = site.branding || {};
  const picks = catalog.featured.slice(0, 6);
  const anim = d => ({ ...rise(d), animate: show ? { opacity: 1, y: 0 } : undefined });



  return (
    <section ref={ref} className={`bh ${heroLook()}`} data-hero aria-label="DHANYA BOUTIQUE">
      <span className="bh-petals" aria-hidden="true">{Array.from({ length: 12 }, (_, i) => <i key={i} />)}</span>
      <Lotus className="bh-lotus l" /><Lotus className="bh-lotus r" />
      <span className="bh-side-l" aria-hidden="true">SAREES · ANARKALIS · LEHENGAS · KURTAS</span>
      <span className="bh-side-r" aria-hidden="true"><Lotus className="bh-mini" />TIMELESS<br />SAREES<br />FOR MODERN<br />WOMEN</span>
      <p className="bh-brand" aria-hidden="true"><b>{(site.store?.name || 'Dhanyas Boutique').split(' ')[0]}</b><i>{(site.store?.name || 'Dhanyas Boutique').split(' ').slice(1).join(' ') || 'BOUTIQUE'}</i></p>
      <div className="bh-wrap">
        <aside className="bh-discover" aria-labelledby="bh-for">
          <h2 id="bh-for" className="bh-for">FOR YOU</h2>
          <ul className="bh-chips">{CHIPS.map(([l, to]) => <li key={l}><Link to={to}>{l}</Link></li>)}</ul>
          <ul className="bh-tiles">
            {picks.length === 0 && [0, 1, 2, 3, 4, 5].map(i => <li key={i} className="bh-tile"><div className={`bh-tile-img ${catalog.status === 'loading' ? 'skel' : ''}`}>{catalog.status !== 'loading' && <BlankFrame label="Product" />}</div></li>)}
            {picks.map(p => (
              <li key={p.id} className="bh-tile">
                <Link to={`/product/${p.slug}`} data-cursor="VIEW" aria-label={`${p.name}, ${inr(p.price)}`}>
                  <span className="bh-tile-img"><ProductMedia p={p} priority /></span>
                  <strong>{p.name}</strong><em>{inr(p.price)}</em>
                </Link>
              </li>
            ))}
          </ul>
        </aside>

        <div className="bh-panel">
          <motion.p className="bh-pill" {...anim(0.1)}><i aria-hidden="true" />{campaign.label}</motion.p>
          <div className="bh-headline">
            <EditorialTypography lines={['Tradition,', 'redefined.']} show={show} className="bh-h" label="Tradition, redefined." />
            <i className="bh-spark s1" aria-hidden="true" /><i className="bh-spark s2" aria-hidden="true" />
          </div>
          <div className="bh-orn" aria-hidden="true"><Lotus /></div>
          <div className="bh-row">
          <div className="bh-col">
          <motion.p className="bh-desc" {...anim(0.7)}>Discover timeless Indian sarees, celebrating colour, craftsmanship and contemporary elegance.</motion.p>
          <motion.ul className="bh-facts" {...anim(0.8)}><li>ALL KINDS OF SAREES</li><li>FOR EVERY OCCASION</li></motion.ul>
          <motion.div className="bh-cta" {...anim(0.9)}>
            <Magnetic strength={0.2}><Link className="bh-btn" to="/shop?category=sarees" data-cursor="EXPLORE"><span>EXPLORE COLLECTION</span><b aria-hidden="true"><i>→</i></b></Link></Magnetic>
            <Link className="bh-link" to="/#enquiry" data-cursor="ENQUIRE">ENQUIRE NOW</Link>
          </motion.div>
          </div>

          <motion.figure className="bh-inset" {...anim(1)}>
            <div className={`bh-inset-img ${site.status === 'loading' ? 'skel' : ''}`}>{b.textileImage ? <img src={b.textileImage} alt={b.textileAlt || 'Close-up of saree fabric and zari work'} loading="lazy" decoding="async" style={b.textilePos ? { objectPosition: b.textilePos } : undefined} /> : site.status !== 'loading' && <BlankFrame label="Textile close-up" />}</div>
            <figcaption>CRAFTED ELEGANCE</figcaption>
          </motion.figure>
          </div>
          <ul className="bh-feats">
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden="true"><path d="m12 3 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.3l-5.2 2.8 1-5.8L3.5 9.2l5.9-.9z" /></svg>Premium Quality</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d="M2.5 6.5h11v9h-11zM13.5 9.5h4.2l3 3.2v2.8h-7.2" /><circle cx="7" cy="17" r="1.8" /><circle cx="17" cy="17" r="1.8" /></svg>Trusted Worldwide</li>
            <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d="M12 3 4.5 6v5.5c0 4.4 3.1 8 7.5 9.5 4.4-1.5 7.5-5.1 7.5-9.5V6z" /><path d="m9 12 2.2 2.2L15.5 10" /></svg>Timeless Designs</li>
          </ul>
          <div className="bh-tint" aria-hidden="true" />
        </div>

        <motion.figure className="bh-model has-photo" initial={{ opacity: 0, y: 40 }} animate={show ? { opacity: 1, y: 0 } : undefined} transition={{ duration: 1.1, delay: 0.3, ease: [0.22, 1, 0.36, 1] }}>
          <span className={`bh-arch ${site.status === 'loading' ? 'skel' : ''}`}>
            {site.status === 'loading' ? null : <HeroPhoto src={b.heroModel || HERO_FALLBACK} alt={b.heroAlt || 'A model in a pleated plum saree with a hand-beaded blouse'} pos={b.heroModel ? b.heroModelPos : '48% 18%'} />}
          </span>
        </motion.figure>
      </div>
    </section>
  );
}
