import { Link, useParams, useSearchParams } from 'react-router-dom';
import Catalog from './Catalog';
import ProductArt from '../components/ProductArt';
import { useApp } from '../context/App';
import { ProductMedia } from '../components/ProductCard3D';

const empty = (msg, to = '/collections', label = 'ALL CATEGORIES') => <div className="empty page-pad"><p className="serif big">{msg}</p><Link className="btn" to={to}>{label}</Link></div>;

export function Shop() {
  return <Catalog title="The Collection" eyebrow="SHOP" intro="Every piece, in one place." banner="shop" emptyNote="The collection is being prepared." />;
}

// The Categories page: the same plain list as the desktop "Categories" menu (names only, admin's order), no photo cards.
export function Collections() {
  const { catalog, site } = useApp();
  const { categories, status } = catalog;
  const picked = site.homepage?.categories;
  const rows = picked?.length ? picked.map(s => categories.find(c => c.slug === s)).filter(Boolean) : categories;
  return (
    <div className="catalog">
      <section className="catlist" aria-labelledby="catlist-h">
        <h1 id="catlist-h">CATEGORIES</h1>
        {status === 'loading' && <p className="muted">Loading categories…</p>}
        <ul>{rows.map((c, i) => <li key={c.slug}><Link to={`/shop?category=${c.slug}`}><ProductMedia p={{ slug: c.slug, name: c.name, image: c.image_url || c.cover_image, image_pos: c.image_pos }} view={i % 4} /><span>{c.name}</span></Link></li>)}</ul>
        {status === 'ready' && !rows.length && <p className="serif big">No categories yet.</p>}
        {status === 'error' && <p className="serif big">Categories could not be loaded.</p>}
      </section>
    </div>
  );
}

export function CollectionPage() {
  const { slug } = useParams();
  const { catalog } = useApp();
  if (catalog.status === 'loading') return <div className="page-pad"><p className="muted">Loading…</p></div>;
  const col = catalog.collections.find(c => c.slug === slug);
  if (!col) return empty('We could not find that category.');
  return <Catalog base={{ collection: slug }} title={col.name} eyebrow="CATEGORY" intro={col.description} banner={col.cover?.slug || slug} />;
}

export function Search() {
  const [sp] = useSearchParams();
  const q = (sp.get('q') || '').trim();
  if (!q) return empty('What are you looking for?', '/shop', 'BROWSE THE COLLECTION');
  return <Catalog base={{ q }} title={`Results for “${q}”`} eyebrow="SEARCH" emptyNote={`Nothing matched “${q}”. Try a category such as a saree or kurta.`} />;
}
