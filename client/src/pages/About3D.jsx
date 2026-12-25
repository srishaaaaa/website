import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { media } from '../config/content';
import { useApp } from '../context/App';
import StoreLocationMap from '../components/StoreLocationMap';
import { useSiteText } from '../lib/siteText';
import { useReduced } from '../lib/hooks';
import '../about3d.css';

/* Shop Story: a quiet editorial page. The words come from Admin → Site text. */
const CHAPTERS = ['The boutique', 'The collection', 'The woman we dress'];
const NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI'];

export default function About3D() {
  const { catalog } = useApp();
  const t = useSiteText();
  const reduced = useReduced();
  const cats = catalog.categories;
  const photos = [media.heroSides[0], media.heroSides[1], { src: media.heroCenter, alt: 'A model in a Dhanyas Boutique saree' }];
  const rise = (d = 0) => reduced ? {} : { initial: { opacity: 0, y: 28 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: '0px 0px -10% 0px' }, transition: { duration: 0.9, delay: d, ease: [0.22, 1, 0.36, 1] } };

  return (
    <div className="ss">
      <header className="ss-open">
        <motion.div className="ss-intro" {...rise()}>
          <p className="ss-eyebrow">{t.storyTitle}</p>
          <h1>{t.aboutTitle}</h1>
          <i className="ss-rule" aria-hidden="true" />
          <p className="ss-lead">{t.aboutLead}</p>
          <p className="ss-sub">{t.aboutSub}</p>
        </motion.div>
        <motion.figure className="ss-arch" {...rise(0.15)}><img src={media.storyImage} alt={media.storyAlt} /></motion.figure>
      </header>

      {t.story.map((text, i) => {
        const photo = photos[i % photos.length];
        return (
          <section className="ss-chapter" key={i} aria-labelledby={`ss-c${i}`}>
            <motion.figure {...rise()}><img src={photo.src} alt={photo.alt} loading="lazy" /></motion.figure>
            <motion.div {...rise(0.12)}>
              <span className="ss-num" aria-hidden="true">{NUMERALS[i] || i + 1}</span>
              <h2 id={`ss-c${i}`}>{CHAPTERS[i] || 'Our story'}</h2>
              <p>{text}</p>
            </motion.div>
          </section>
        );
      })}

      {cats.length > 0 && (
        <motion.section className="ss-find" aria-labelledby="ss-find-h" {...rise()}>
          <p className="ss-eyebrow">In the boutique</p>
          <h2 id="ss-find-h">What you will find</h2>
          <ul>{cats.map(c => <li key={c.slug}><Link to={`/shop?category=${c.slug}`}>{c.name}</Link></li>)}</ul>
        </motion.section>
      )}

      <div className="ss-visit"><StoreLocationMap /></div>

      <motion.section className="ss-end" {...rise()}>
        <h2>Find your next favourite.</h2>
        <Link className="ss-btn" to="/shop">Shop the collection</Link>
      </motion.section>
    </div>
  );
}
