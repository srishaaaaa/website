import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { animate, motion, useInView, useMotionValue, useScroll, useSpring, useTransform } from 'framer-motion';
import { useFrame } from '@react-three/fiber';
import { Sparkles } from '@react-three/drei';
import { brand, media } from '../config/content';
import { useApp } from '../context/App';
import { Magnetic } from '../components/Motion';
import { ProductMedia } from '../components/ProductCard3D';
import ServiceHighlights from '../components/ServiceHighlights';
import StoreLocationMap from '../components/StoreLocationMap';
import { useSiteText } from '../lib/siteText';
import { hasWebGL, useFinePointer, useQuality, useReduced } from '../lib/hooks';
import { Stage } from '../three/canvases';
import { Atmosphere, P, Silk } from '../three/parts';
import '../about3d.css';

/* ---------- live 3D backdrop: drifting silk, gold orbit rings and sparkles that follow the pointer ---------- */
function Rings({ reduced }) {
  const g = useRef();
  useFrame(({ clock }) => {
    if (reduced || !g.current) return;
    const t = clock.elapsedTime;
    g.current.rotation.y = t * 0.14 + P.x * 0.45;
    g.current.rotation.x = Math.sin(t * 0.3) * 0.16 + P.y * 0.25;
    g.current.position.y = Math.sin(t * 0.5) * 0.12;
  });
  return (
    <group ref={g} position={[3.3, 0.1, -1.2]}>
      {[1.55, 2.05, 2.6].map((r, i) => (
        <mesh key={r} rotation={[Math.PI / 2.3 + i * 0.42, i * 0.7, 0]}>
          <torusGeometry args={[r, 0.012 + i * 0.004, 16, 180]} />
          <meshStandardMaterial color="#E4C98F" metalness={1} roughness={0.22} emissive="#7a5a1c" emissiveIntensity={0.4} />
        </mesh>
      ))}
      <mesh>
        <icosahedronGeometry args={[0.34, 1]} />
        <meshStandardMaterial color="#F3E3C0" metalness={1} roughness={0.12} emissive="#8a6a24" emissiveIntensity={0.5} flatShading />
      </mesh>
    </group>
  );
}

function Backdrop({ quality, reduced }) {
  return (
    <Stage className="lux-scene" quality={quality} reduced={reduced} camera={{ position: [0, 0, 7], fov: 48, near: 0.1, far: 60 }}>
      <Atmosphere sparkles={quality.sparkles} lightMix={{ current: 0.35 }} />
      <Silk segments={quality.seg} size={[26, 15]} position={[0, 0, -9]} rotation={[0, 0, 0.1]} amp={1.4} mix={0.55} colors={['#1b0a24', '#9a6fb0']} scroll={false} />
      <Silk segments={quality.seg} size={[14, 5]} position={[-1, -2.8, -3]} rotation={[-0.95, 0.25, 0.25]} amp={0.7} mix={0.8} colors={['#3a1740', '#C6A052']} opacity={0.55} scroll={false} />
      <Rings reduced={reduced} />
      <Sparkles count={quality.low ? 30 : 90} scale={[16, 9, 8]} size={3} speed={0.25} color="#E4C98F" opacity={0.8} />
    </Stage>
  );
}

/* ---------- tilt + glare card (pointer controlled, springs back) ---------- */
function Tilt({ children, max = 9, className = '', as = 'div', lift = 0, ...rest }) {
  const fine = useFinePointer(), reduced = useReduced();
  const ref = useRef();
  const rx = useSpring(useMotionValue(0), { stiffness: 160, damping: 16 });
  const ry = useSpring(useMotionValue(0), { stiffness: 160, damping: 16 });
  const M = motion[as] || motion.div;
  if (!fine || reduced) return <M className={className} {...rest}>{children}</M>;
  const move = e => {
    const r = ref.current.getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
    ry.set((px - 0.5) * 2 * max); rx.set(-(py - 0.5) * 2 * max);
    ref.current.style.setProperty('--gx', `${px * 100}%`); ref.current.style.setProperty('--gy', `${py * 100}%`);
  };
  const leave = () => { rx.set(0); ry.set(0) };
  return (
    <M ref={ref} className={`lux-tilt ${className}`} style={{ rotateX: rx, rotateY: ry, z: lift, transformPerspective: 1000 }} onPointerMove={move} onPointerLeave={leave} {...rest}>
      {children}<i className="lux-glare" aria-hidden="true" />
    </M>
  );
}

function Count({ value }) {
  const ref = useRef(); const seen = useInView(ref, { once: true });
  const [n, setN] = useState(0);
  useEffect(() => { if (!seen || typeof value !== 'number') return; const c = animate(0, value, { duration: 1.8, ease: [0.22, 1, 0.36, 1], onUpdate: v => setN(Math.round(v)) }); return () => c.stop() }, [seen, value]);
  return <span ref={ref}>{typeof value === 'number' ? n : value}</span>;
}

const rise = (d = 0) => ({ initial: { opacity: 0, y: 44, rotateX: 14 }, whileInView: { opacity: 1, y: 0, rotateX: 0 }, viewport: { once: true, margin: '0px 0px -8% 0px' }, transition: { duration: 0.95, delay: d, ease: [0.22, 1, 0.36, 1] } });

export default function About3D() {
  const { catalog } = useApp();
  const t = useSiteText();
  const quality = useQuality(), reduced = useReduced();
  const gl = useMemo(() => hasWebGL(), []);
  const cats = catalog.categories, cols = catalog.collections;
  const total = cats.reduce((s, c) => s + c.product_count, 0);
  const steps = [
    ['01', 'Browse', 'Filter by category, size, colour, price and fabric. Categories group pieces for weddings, festivals and evenings.'],
    ['02', 'Choose your size', 'Every size shows live availability, so what you see is what can be yours.'],
    ['03', 'Pay securely', 'Checkout is calculated on our server and paid through Razorpay. An order is only confirmed once payment is verified.'],
    ['04', 'Track it', 'Sign in to see your orders, keep a wishlist and find your bag waiting on any device.'],
  ];
  const words = brand.personality;
  const heroRef = useRef();
  const { scrollYProgress } = useScroll({ target: heroRef, offset: ['start start', 'end start'] });
  const yPhoto = useTransform(scrollYProgress, [0, 1], [0, 120]), yCopy = useTransform(scrollYProgress, [0, 1], [0, -50]);

  return (
    <div className="lux">
      <header className="lux-hero" ref={heroRef}>
        {gl && !reduced ? <Backdrop quality={quality} reduced={reduced} /> : <div className="lux-scene lux-still" aria-hidden="true" />}
        <div className="lux-veil" aria-hidden="true" />
        <motion.div className="lux-copy" style={{ y: yCopy }}>
          <motion.p className="lux-eyebrow" initial={{ opacity: 0, letterSpacing: '.8em' }} animate={{ opacity: 1, letterSpacing: '.34em' }} transition={{ duration: 1.2 }}>OUR STORY</motion.p>
          <h1>{String(t.aboutTitle).split('\n').map((l, i, a) => <motion.span key={i} className="lux-line" initial={{ opacity: 0, y: 60, rotateX: -50 }} animate={{ opacity: 1, y: 0, rotateX: 0 }} transition={{ duration: 1, delay: 0.25 + i * 0.18, ease: [0.22, 1, 0.36, 1] }}>{l}{i < a.length - 1 && <br />}</motion.span>)}</h1>
          <motion.p className="lux-lead" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.8, duration: 0.9 }}>{t.aboutLead}</motion.p>
          <motion.p className="lux-sub" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1, duration: 0.9 }}>{t.aboutSub}</motion.p>
          <motion.div className="lux-cta" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.15, duration: 0.8 }}>
            <Magnetic><Link className="lux-btn gold" to="/shop" data-cursor="SHOP">EXPLORE COLLECTION</Link></Magnetic>
            <Link className="lux-btn ghost" to="/collections" data-cursor="EXPLORE">VIEW CATEGORIES</Link>
          </motion.div>
        </motion.div>
        <motion.div className="lux-stage3d" style={{ y: yPhoto }} initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 1.2, delay: 0.3 }}>
          <Tilt max={7} className="lux-photo">
            <i className="lux-halo" aria-hidden="true" />
            <picture><source srcSet={media.heroCutoutWebp} type="image/webp" /><img src={media.heroCutout} alt={media.heroAlt} /></picture>
            {total > 0 && <span className="lux-chip c1"><b>{total}</b> pieces</span>}
            {cols.length > 0 && <span className="lux-chip c2"><b>{cols.length}</b> categories</span>}
          </Tilt>
        </motion.div>
        <span className="lux-scrollcue" aria-hidden="true"><i /></span>
      </header>

      <div className="lux-marquee" aria-hidden="true"><div>{[...words, ...words, ...words, ...words].map((w, i) => <span key={i}>{w}<em>✦</em></span>)}</div></div>

      <section className="lux-stats" aria-label="DHANYA at a glance">
        {[[total, 'Pieces in the collection'], [cats.length, 'Categories, from sarees to couple combos'], [cols.length, 'Curated categories'], ['India', 'Delivered across the country']].filter(([n]) => n).map(([n, l], i) => (
          <motion.div key={l} {...rise(i * 0.08)}><Tilt className="lux-stat" max={8}><strong><Count value={n} /></strong><span>{l}</span></Tilt></motion.div>
        ))}
      </section>

      {cats.length > 0 && (
        <section className="lux-offer" aria-labelledby="lux-offer-h">
          <motion.div className="lux-head" {...rise()}><p className="lux-eyebrow">WHAT WE OFFER</p><h2 id="lux-offer-h">EVERYTHING SHE WEARS, <em>UNDER ONE ROOF.</em></h2></motion.div>
          <ul className="lux-cats">
            {cats.map((c, i) => (
              <motion.li key={c.slug} {...rise((i % 5) * 0.06)}>
                <Tilt className="lux-cat" max={11} lift={0}>
                  <Link to={`/shop?category=${c.slug}`} data-cursor="VIEW">
                    <span className="lux-cat-img"><ProductMedia p={{ slug: c.slug, name: c.name, image: c.image_url }} view={i % 4} /></span>
                    <span className="lux-cat-t"><strong>{c.name}</strong><span>{c.product_count} {c.product_count === 1 ? 'piece' : 'pieces'}</span></span>
                  </Link>
                </Tilt>
              </motion.li>
            ))}
          </ul>
        </section>
      )}

      <section className="lux-steps" aria-labelledby="lux-steps-h">
        <motion.div className="lux-head" {...rise()}><p className="lux-eyebrow">HOW IT WORKS</p><h2 id="lux-steps-h">FROM FIRST LOOK <em>TO YOUR DOORSTEP.</em></h2></motion.div>
        <ol>
          {steps.map(([n, ti, d], i) => (
            <motion.li key={n} {...rise(i * 0.09)}><Tilt className="lux-step" max={7}><span className="lux-num">{n}</span><h3>{ti}</h3><p>{d}</p></Tilt></motion.li>
          ))}
        </ol>
      </section>

      <section className="lux-ring" aria-labelledby="lux-ring-h">
        <motion.div className="lux-head" {...rise()}><p className="lux-eyebrow">THE DHANYA FEELING</p><h2 id="lux-ring-h">SIX WORDS <em>WE DESIGN BY.</em></h2></motion.div>
        <div className="lux-carousel" aria-label={words.join(', ')}>
          <div className="lux-cylinder" style={{ '--n': words.length }}>
            {words.map((w, i) => <span key={w} style={{ '--i': i }}>{w}</span>)}
          </div>
        </div>
      </section>

      <div className="lux-light"><ServiceHighlights /><StoreLocationMap /></div>

      <section className="lux-end">
        <i className="lux-end-glow" aria-hidden="true" />
        <motion.div {...rise()}>
          <h2>FIND YOUR NEXT <em>FAVOURITE.</em></h2>
          <Magnetic><Link className="lux-btn gold" to="/shop" data-cursor="SHOP">SHOP ALL PIECES</Link></Magnetic>
        </motion.div>
      </section>
    </div>
  );
}
