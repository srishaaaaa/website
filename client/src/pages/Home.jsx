import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useApp } from '../context/App';
import { Magnetic, Reveal } from '../components/Motion';
import BoutiqueHero from '../components/hero/BoutiqueHero';
import Ticker from '../components/Ticker';
import FeaturedCollections from '../components/FeaturedCollections';
import BestSellers from '../components/BestSellers';
import EditorialSection from '../components/EditorialSection';
import CategoryCircles from '../components/CategoryCircles';
import CustomerReviews from '../components/CustomerReviews';
import EnquirySection from '../components/EnquirySection';
import InstagramStrip from '../components/InstagramStrip';
import StoreLocationMap from '../components/StoreLocationMap';
import ServiceHighlights from '../components/ServiceHighlights';
import { useSiteText } from '../lib/siteText';
import { scrollToEl } from '../components/SmoothScroll';
import { brand, media } from '../config/content';
import { ProductMedia } from '../components/ProductCard3D';

// Shop Story: the boutique's story beside a photograph, on a deep-red panel. The wording lives in config/content.js.
function Story() {
  const { site } = useApp();
  const t = useSiteText();
  const b = site.branding || {};
  return (
    <section className="story3" id="story" aria-labelledby="story-h">
      <Reveal className="story3-card">
        <img className="story3-img" style={b.storyPos ? { objectPosition: b.storyPos } : undefined} src={b.storyImage || media.storyImage} alt={b.storyAlt || media.storyAlt} loading="lazy" width="736" height="920" />
        <svg className="story3-arch" viewBox="0 0 400 520" fill="none" stroke="currentColor" strokeWidth="1.1" aria-hidden="true">
          <path d="M40 520V230c0-26 14-40 32-46 8-20 22-30 42-28 10-20 28-28 46-24 8-16 22-22 40-22s32 6 40 22c18-4 36 4 46 24 20-2 34 8 42 28 18 6 32 20 32 46v290" />
          <path d="M72 520V240c0-20 10-30 26-36 6-16 18-22 34-20 8-16 22-22 38-18 6-12 18-18 30-18s24 6 30 18c16-4 30 2 38 18 16-2 28 4 34 20 16 6 26 16 26 36v280" opacity=".55" />
        </svg>
        <div className="story3-panel">
          <span className="story3-logo"><b>DHANYA BOUTIQUE</b></span>
          <h2 id="story-h" className="story3-h">{t.storyTitle}</h2>
          {t.story.map((p, i) => <p key={i} className="story3-p">{p}</p>)}
          <Magnetic><Link to="/about" className="story3-link" data-cursor="DISCOVER">Discover more <span aria-hidden="true">→</span></Link></Magnetic>
        </div>
      </Reveal>
    </section>
  );
}

function Details() {
  if (!media.details.length) return null; // appears only when genuine close-up photography is configured
  return (
    <section className="ivory-sec details" aria-labelledby="det-h">
      <Reveal className="sec-head"><p className="eyebrow">A WORLD OF DETAILS</p><h2 id="det-h" className="serif">Texture, thread, finish.</h2></Reveal>
      <div className="details-grid">{media.details.map((d, i) => <Reveal key={d.src} delay={i * 0.06}><img src={d.src} alt={d.alt} loading="lazy" /></Reveal>)}</div>
    </section>
  );
}

// Phones only (hidden on wider screens): three collection tiles and a "shop now" banner under the hero, app style.
function PhoneCollections() {
  const { catalog } = useApp();
  const cols = catalog.collections.slice(0, 3);
  return (
    <section className="phx" aria-labelledby="phx-h">
      <h2 id="phx-h" className="phx-h"><i aria-hidden="true" />OUR COLLECTIONS<i aria-hidden="true" /></h2>
      {cols.length > 0 && <div className="phx-tiles">{cols.map((c, i) => (
        <Link key={c.slug} to={`/collections/${c.slug}`} className="phx-tile">
          <span className="phx-img"><ProductMedia p={{ slug: c.cover?.slug || c.slug, name: c.name, image: c.hero_image || c.cover?.image, image_pos: c.hero_pos }} view={i % 4} /></span>
          <b>{c.name}</b>
        </Link>))}</div>}
      <Link to="/shop" className="phx-banner"><span className="phx-bt">Elegance in<br />every drape</span><span className="phx-bb">SHOP NOW <span aria-hidden="true">→</span></span></Link>
    </section>
  );
}

// Order: hero → ticker → trending → editorial → categories → collections → reviews →
// Instagram reels → shop story → live map → enquiries/contact → footer.
export default function Home() {
  const { hash } = useLocation();

  // "Shop Story" and "Contact" in the menu are in-page links: scroll to them once the page has transitioned in.
  useEffect(() => {
    if (!hash) return;
    const t = setTimeout(() => scrollToEl(document.getElementById(hash.slice(1))), 650);
    return () => clearTimeout(t);
  }, [hash]);

  return (
    <div className="home">
      <BoutiqueHero />
      <PhoneCollections />
      <Ticker />
      <FeaturedCollections />
      <BestSellers />
      <EditorialSection />
      <CategoryCircles />
      <Details />
      <ServiceHighlights />
      <Story />
      <CustomerReviews />
      <InstagramStrip />
      <StoreLocationMap />
      <EnquirySection />
    </div>
  );
}
