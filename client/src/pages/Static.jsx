import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { brand, media } from '../config/content';
import { useApp } from '../context/App';
import { Reveal } from '../components/Motion';
import { Emblem } from '../components/Wordmark';
import { ProductMedia } from '../components/ProductCard3D';
import ServiceHighlights from '../components/ServiceHighlights';
import { useSiteText } from '../lib/siteText';
import StoreLocationMap from '../components/StoreLocationMap';
import About3D from './About3D';
import { POLICY_DEFAULTS } from '../lib/policyDefaults';

export function About() { return <About3D /> }

export function Journal() {
  return (
    <div className="about">
      <header className="cat-hero"><div className="cat-hero-in"><p className="eyebrow">JOURNAL</p><h1 className="serif">Stories and styling.</h1></div></header>
      <div className="empty"><p className="serif big">No stories have been published yet.</p><p className="muted">Editorial articles will appear here once the boutique publishes them.</p><Link className="btn dark" to="/shop">EXPLORE THE COLLECTION</Link></div>
    </div>
  );
}

export function NotFound() {
  return <div className="empty page-pad"><p className="eyebrow">404</p><p className="serif big">This corner of the world does not exist.</p><Link className="btn dark" to="/">RETURN HOME</Link></div>;
}

// "## " lines become headings, "- " lines become bullet points, blank lines split paragraphs
function PolicyBody({ text }) {
  return <div className="policy-body">{String(text || '').split(/\n{2,}/).map((blk, i) => {
    const lines = blk.split('\n').map(l => l.trim()).filter(Boolean);
    if (!lines.length) return null;
    const out = [];
    if (lines[0].startsWith('## ')) out.push(<h2 key="h">{lines.shift().slice(3)}</h2>);
    const bullets = lines.filter(l => l.startsWith('- ')), rest = lines.filter(l => !l.startsWith('- '));
    if (rest.length) out.push(<p key="p">{rest.join(' ')}</p>);
    if (bullets.length) out.push(<ul key="u">{bullets.map((b, k) => <li key={k}>{b.slice(2)}</li>)}</ul>);
    return <section key={i}>{out}</section>;
  })}</div>;
}

// Policy text is written by the store in the admin; nothing legal is invented here.
export function Policy({ slug, title }) {
  const [state, setState] = useState({ s: 'loading' });
  useEffect(() => {
    let dead = false; setState({ s: 'loading' });
    api('/pages/' + slug).then(d => !dead && setState({ s: 'ready', ...d })).catch(e => !dead && setState({ s: e.status === 404 ? 'missing' : 'error' }));
    return () => { dead = true };
  }, [slug]);
  return (
    <div className="policy">
      <p className="eyebrow">POLICIES</p>
      <h1 className="serif">{state.title || title}</h1>
      {state.s === 'loading' && <p className="muted">Loading…</p>}
      {state.s === 'missing' && (POLICY_DEFAULTS[slug] ? <PolicyBody text={POLICY_DEFAULTS[slug]} /> : <p className="muted">This policy has not been published yet. Please check back soon, or contact the boutique.</p>)}
      {state.s === 'error' && (POLICY_DEFAULTS[slug] ? <PolicyBody text={POLICY_DEFAULTS[slug]} /> : <p role="alert" className="err">This page could not be loaded.</p>)}
      {state.s === 'ready' && <PolicyBody text={POLICY_DEFAULTS[slug] || state.body} />}
    </div>
  );
}
