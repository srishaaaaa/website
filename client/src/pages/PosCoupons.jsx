import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { inr } from '../lib/format';
import { waLink } from '../lib/contact';
import { shortMessage } from '../lib/waMessage';
import { Icon } from '../components/AdminShell';
import Modal from '../components/Modal';

const toPaise = s => { const n = Math.round(parseFloat(String(s || '').replace(/,/g, '')) * 100); return Number.isFinite(n) && n > 0 ? n : 0 };
const dmy = d => d ? String(d).slice(0, 10).split('-').reverse().join('-') : '';
const BLANK = { code: '', type: 'percent', value: '', min: '', expires: '', limit: '', sentOnly: false };
const generate = () => { const w = ['DHANYA', 'SAREE', 'FESTIVE', 'WELCOME', 'SILK']; const r = Math.random().toString(36).slice(2, 5).toUpperCase(); return `${w[Math.floor(Math.random() * w.length)]}${r}` };
const offerText = c => c.discountType === 'percent' ? `${c.discountValue}% OFF` : `${inr(c.discountValue)} OFF`;
const expired = c => c.expiresOn && String(c.expiresOn).slice(0, 10) < new Date().toISOString().slice(0, 10);

// The message opened in WhatsApp: the offer, its rules and the link to the printable coupon card.
const message = (c, name, shop) => shortMessage(shop, name, [
  `Here is a special gift for you from *${shop?.name || 'DHANYA BOUTIQUE'}* 🎁`, '',
  `🏷️ *Offer:* ${offerText(c)}`, `🔑 *Coupon Code:* ${c.code}`, '',
  '📋 *How to use*', ...(c.minOrder ? [`▫️ Valid on purchases of ${inr(c.minOrder)} or more`] : []), ...(c.expiresOn ? [`📅 Valid till ${dmy(c.expiresOn)}`] : []),
  ...(c.sentOnly ? ['🔒 Only for the mobile number it was sent to'] : []), '🧾 Show this code at billing. The discount applies to the item value only.', '',
  '🎟️ *Your Coupon*', `👉 ${location.origin}/coupon/${c.code}`, '(open to view, download as PDF or print)',
]);

function SendModal({ c, shop, onClose, onDone }) {
  const [phone, setPhone] = useState(''); const [name, setName] = useState(''); const [only, setOnly] = useState(false); const [err, setErr] = useState(); const [busy, setBusy] = useState(false);
  const go = async kind => {
    if (phone.replace(/\D/g, '').length < 8) return setErr('Enter the customer\'s mobile number.');
    const tab = kind === 'wa' ? window.open('', '_blank') : window.open('', '_blank'); setBusy(true); setErr();
    try {
      const out = await api(`/admin/pos/coupons/${c.id}/sends`, { method: 'POST', body: { phone, name, onlyThis: only } });
      const cc = { ...c, sentOnly: out.sentOnly };
      const url = kind === 'wa' ? waLink(phone, message(cc, name, shop)) : `/coupon/${c.code}?print=1`;
      if (tab) tab.location.href = url; else location.assign(url);
      onDone(); onClose();
    } catch (e) { tab?.close(); setErr(e.message) } finally { setBusy(false) }
  };
  return (
    <Modal title={<>Send coupon · <span className="mono">{c.code}</span></>} onClose={onClose}
      className="cpm" footer={<><button className="cp-b cancel" onClick={onClose}>Cancel</button><button className="cp-b wa" disabled={busy} onClick={() => go('wa')}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 0 1-11.9 7L4 20l1.1-4A8 8 0 1 1 20 12Z" /><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.2-1.7-1-.8.6a3.5 3.5 0 0 1-1.6-1.6l.6-.8-1-1.7Z" /></svg> Send link on WhatsApp</button><button className="cp-b pdf" disabled={busy} onClick={() => go('pdf')}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 3h9l4 4v14H6z" /><path d="M9 13h7M9 17h7" /></svg> Generate &amp; share PDF</button></>}>
      <p className="cpm-p">The coupon goes as a download link in the customer's WhatsApp chat, or as a PDF with “Generate &amp; share PDF”. It is recorded once the chat or share sheet has been used.</p>
      {err && <p className="dpos-err" role="alert">{err}</p>}
      <label className="f">CUSTOMER PHONE <em className="req">*</em><input autoFocus inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="Enter WhatsApp number" /></label>
      <label className="f" style={{ marginTop: 12 }}>CUSTOMER NAME<input value={name} onChange={e => setName(e.target.value)} placeholder="Optional" /></label>
      <label className="cp-swrow"><b>ONLY FOR THIS CUSTOMER</b><input type="checkbox" role="switch" className="cp-toggle" checked={only || c.sentOnly} disabled={c.sentOnly} onChange={e => setOnly(e.target.checked)} /></label>
      {(only && !c.sentOnly) && <p className="cp-warn">This coupon will only work for the phones it was sent to. Walk-in customers can't use it any more.</p>}
    </Modal>
  );
}

function Recipients({ c, shop, onClose, onDone }) {
  const [list, setList] = useState(null); const [err, setErr] = useState(); const [sent, setSent] = useState({});
  useEffect(() => { api(`/admin/pos/coupons/${c.id}/recipients`).then(setList).catch(e => setErr(e.message)) }, [c.id]);
  const send = async p => {
    const tab = window.open('', '_blank');
    try { const out = await api(`/admin/pos/coupons/${c.id}/sends`, { method: 'POST', body: { phone: p.phone, name: p.name } }); const url = waLink(p.phone, message({ ...c, sentOnly: out.sentOnly }, p.name, shop)); if (tab) tab.location.href = url; setSent(s => ({ ...s, [p.phone]: true })); onDone() }
    catch (e) { tab?.close(); setErr(e.message) }
  };
  const n = (list || []).filter(p => p.sent || sent[p.phone]).length;
  return (
    <Modal className="cpm" title={<>Send <span className="mono">{c.code}</span> to customers</>} onClose={onClose} footer={<><span className="cpm-count">{n} of {(list || []).length} sent</span><button className="dpos-btn" onClick={onClose}>Done</button></>}>
      {err && <p className="dpos-err" role="alert">{err}</p>}
      {!list ? <p className="muted">Loading…</p> : !list.length ? <p className="muted">No customers with a mobile number yet.</p> : (
        <ul className="cp-rec">{list.map(p => { const done = p.sent || sent[p.phone]; return (
          <li key={p.phone}><span><b>{p.name || 'Customer'}</b><em>{p.phone}</em></span>
            <span className="cp-rec-act">{done && <span className="cp-rec-ok">✓ Sent</span>}<button type="button" className={`cp-send ${done ? 'done' : ''}`} onClick={() => send(p)}>{done ? 'Send again' : 'Send'}</button></span></li>) })}</ul>)}
    </Modal>
  );
}

function EditModal({ c, onClose, onDone }) {
  const [f, setF] = useState({ type: c.discountType, value: c.discountType === 'percent' ? String(c.discountValue) : String(c.discountValue / 100), min: c.minOrder ? String(c.minOrder / 100) : '', expires: c.expiresOn ? String(c.expiresOn).slice(0, 10) : '', limit: c.usageLimit ?? '', only: c.sentOnly });
  const [err, setErr] = useState();
  const save = async () => {
    try { await api(`/admin/pos/coupons/${c.id}`, { method: 'PATCH', body: { discountType: f.type, discountValue: f.type === 'percent' ? Math.round(+f.value) : toPaise(f.value), minOrder: toPaise(f.min), expiresOn: f.expires || null, usageLimit: f.limit ? +f.limit : null, sentOnly: f.only } }); onDone(); onClose() }
    catch (e) { setErr(e.issues?.[0]?.message || e.message) }
  };
  return (
    <Modal className="cpm" title={`Edit ${c.code}`} sub="The code itself cannot be changed" onClose={onClose} footer={<><button className="dpos-btn ghost" onClick={onClose}>Cancel</button><button className="dpos-btn" onClick={save}>Save changes</button></>}>
      {err && <p className="dpos-err" role="alert">{err}</p>}
      <div className="cp-g2">
        <label className="f">DISCOUNT {f.type === 'percent' ? '%' : '(₹)'}<input inputMode="decimal" value={f.value} onChange={e => setF({ ...f, value: e.target.value })} /></label>
        <label className="f">MIN ORDER (₹)<input inputMode="decimal" value={f.min} onChange={e => setF({ ...f, min: e.target.value })} /></label>
        <label className="f">EXPIRY DATE<input type="date" value={f.expires} onChange={e => setF({ ...f, expires: e.target.value })} /></label>
        <label className="f">USAGE LIMIT<input inputMode="numeric" value={f.limit} onChange={e => setF({ ...f, limit: e.target.value.replace(/\D/g, '') })} placeholder="Unlimited" /></label>
      </div>
      <label className="cp-swrow"><span><b>Only for customers it's sent to</b></span><input type="checkbox" role="switch" className="cp-toggle" checked={f.only} onChange={e => setF({ ...f, only: e.target.checked })} /></label>
    </Modal>
  );
}

// Coupon Management: create discount codes, send them to customers on WhatsApp and see how they are used. Discounts apply to the product subtotal only.
export default function PosCoupons({ shop }) {
  const [list, setList] = useState(null); const [err, setErr] = useState(); const [f, setF] = useState(BLANK); const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('all'); const [q, setQ] = useState(''); const [send, setSend] = useState(null); const [rec, setRec] = useState(null); const [edit, setEdit] = useState(null);
  const load = useCallback(() => api('/admin/pos/coupons').then(l => { setList(l); setErr() }).catch(e => setErr(e.message)), []);
  useEffect(() => { load() }, [load]);
  const create = async e => {
    e.preventDefault(); setErr(); setBusy(true);
    try {
      await api('/admin/pos/coupons', { method: 'POST', body: { code: f.code.trim(), discountType: f.type, discountValue: f.type === 'percent' ? Math.round(+f.value) : toPaise(f.value), minOrder: toPaise(f.min), expiresOn: f.expires || null, usageLimit: f.limit ? +f.limit : null, sentOnly: f.sentOnly } });
      setF(BLANK); load();
    } catch (x) { setErr(x.issues?.[0]?.message || (x.message === 'Validation failed' ? 'Check the code (3–40 letters or digits) and the discount.' : x.message)) } finally { setBusy(false) }
  };
  const toggle = async c => { try { await api(`/admin/pos/coupons/${c.id}`, { method: 'PATCH', body: { active: !c.active } }); load() } catch (x) { setErr(x.message) } };
  const del = async c => { if (!confirm(`Delete coupon ${c.code}?`)) return; try { await api(`/admin/pos/coupons/${c.id}`, { method: 'DELETE' }); load() } catch (x) { setErr(x.message) } };
  const all = list || [];
  const active = all.filter(c => c.active && !expired(c)).length, uses = all.reduce((s, c) => s + c.usedCount, 0);
  const counts = { all: all.length, everyone: all.filter(c => !c.sentOnly).length, sent: all.filter(c => c.sentOnly).length };
  const shown = useMemo(() => all.filter(c => (filter === 'all' || (filter === 'everyone' && !c.sentOnly) || (filter === 'sent' && c.sentOnly)) && (!q.trim() || c.code.toLowerCase().includes(q.trim().toLowerCase()))), [all, filter, q]);
  return (
    <div className="cp2">
      <div className="cp2-top"><button type="button" className="cp2-ref" onClick={load}><Icon n="refresh" size={15} /> REFRESH</button></div>
      <div className="cp2-kpis">
        <div className="cp2-k"><div><span>TOTAL COUPONS</span><b>{list ? list.length : '…'}</b><small>Configured promotional codes</small></div><i className="gold"><Icon n="tag" size={18} /></i></div>
        <div className="cp2-k"><div><span>ACTIVE COUPONS</span><b className="g">{list ? active : '…'}</b><small>Live &amp; ready at POS checkout</small></div><i className="green"><Icon n="check" size={18} /></i></div>
        <div className="cp2-k"><div><span>TOTAL REDEMPTIONS</span><b>{list ? uses : '…'}</b><small>Times used on bills</small></div><i className="blue"><Icon n="swap" size={18} /></i></div>
      </div>
      <p className="cp2-note"><Icon n="info" size={15} /> Coupon discount applies to product subtotal only — delivery charges are excluded.</p>
      {err && <p className="dpos-err" role="alert">{err}</p>}
      <div className="cp2-two">
        <form className="cp2-card" onSubmit={create}>
          <h3 className="cp2-h"><Icon n="plus" size={17} /> New Coupon</h3>
          <label className="cp2-l">COUPON CODE *
            <span className="cp2-code"><input required value={f.code} maxLength={40} onChange={e => setF({ ...f, code: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '') })} placeholder="E.G. SUMMER20" /><button type="button" onClick={() => setF({ ...f, code: generate() })}>GENERATE</button></span></label>
          <div className="cp2-g2">
            <label className="cp2-l"><span className="cp2-lt">DISCOUNT {f.type === 'percent' ? '%' : '(₹)'} *<span className="cp2-type" role="radiogroup" aria-label="Discount type">{[['percent', '%'], ['fixed', '₹']].map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={f.type === v} className={f.type === v ? 'on' : ''} onClick={() => setF({ ...f, type: v })}>{l}</button>)}</span></span>
              <input required inputMode="decimal" value={f.value} onChange={e => setF({ ...f, value: e.target.value })} placeholder={f.type === 'percent' ? 'e.g. 15' : 'e.g. 500'} /></label>
            <label className="cp2-l">MIN ORDER (₹)<input inputMode="decimal" value={f.min} onChange={e => setF({ ...f, min: e.target.value })} placeholder="e.g. 1000" /></label>
            <label className="cp2-l">EXPIRY DATE<input type="date" value={f.expires} onChange={e => setF({ ...f, expires: e.target.value })} /></label>
            <label className="cp2-l">USAGE LIMIT<input inputMode="numeric" value={f.limit} onChange={e => setF({ ...f, limit: e.target.value.replace(/\D/g, '') })} placeholder="e.g. 50" /></label>
          </div>
          <label className="cp2-sw"><span><b>Only for customers it's sent to</b><small>Works only for the mobile numbers you send it to from this page.</small></span><input type="checkbox" role="switch" className="cp-toggle" checked={f.sentOnly} onChange={e => setF({ ...f, sentOnly: e.target.checked })} /></label>
          <button className="cp2-go" disabled={busy}>CREATE COUPON</button>
        </form>
        <section className="cp2-card">
          <h3 className="cp2-h">All Coupons <span className="cp2-badge">{all.length}</span></h3>
          <div className="cp2-filt">{[['all', 'ALL'], ['everyone', 'EVERYONE'], ['sent', 'SENT ONLY']].map(([k, l]) => <button key={k} type="button" className={filter === k ? 'on' : ''} aria-pressed={filter === k} onClick={() => setFilter(k)}>{l} <small>{counts[k]}</small></button>)}</div>
          <label className="cp2-search"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search coupons by code..." aria-label="Search coupons" /></label>
          {!list ? <p className="dpos-empty">Loading…</p> : !shown.length ? <div className="cp-empty">{all.length ? 'No coupons match.' : 'No coupons yet. Create your first coupon!'}</div> : (
            <ul className="cp2-list">{shown.map(c => (
              <li key={c.id} className={c.active ? '' : 'off'}>
                <div className="cp2-row"><b className="cp2-c">{c.code}</b><span className={`cp2-st ${c.active && !expired(c) ? 'on' : ''}`}>{expired(c) ? 'EXPIRED' : c.active ? 'ACTIVE' : 'INACTIVE'}</span>{c.sentOnly && <span className="cp2-st sent">SENT ONLY</span>}</div>
                <p className="cp2-d">{c.discountType === 'percent' ? `${c.discountValue}% OFF` : `${inr(c.discountValue)} OFF`}{c.minOrder ? ` · MIN ${inr(c.minOrder)}` : ''}</p>
                <p className="cp2-meta">Used {c.usedCount}{c.usageLimit ? ` of ${c.usageLimit}` : ' times'} • {c.expiresOn ? `expires ${dmy(c.expiresOn)}` : 'no expiry'} • sent {c.sentCount}×</p>
                <div className="cp2-act">
                  <button type="button" className="cp2-bt ev" title="Send to many customers" onClick={() => setRec(c)}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 0 1-11.9 7L4 20l1.1-4A8 8 0 1 1 20 12Z" /></svg> EVERYONE</button>
                  <button type="button" className="cp2-bt send" title="Send to one customer" onClick={() => setSend(c)}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 0 1-11.9 7L4 20l1.1-4A8 8 0 1 1 20 12Z" /></svg> SEND</button>
                  <button type="button" className={`cp2-bt tog ${c.active ? 'on' : 'off'}`} aria-pressed={c.active} onClick={() => toggle(c)}>{c.active ? 'ACTIVE' : 'INACTIVE'}</button>
                  <button type="button" className="cp2-ic" aria-label={`Edit ${c.code}`} onClick={() => setEdit(c)}><Icon n="edit" size={15} /></button>
                  <button type="button" className="cp2-ic" aria-label={`Delete ${c.code}`} onClick={() => del(c)}><Icon n="trash" size={16} /></button>
                </div>
              </li>))}</ul>)}
        </section>
      </div>
      {send && <SendModal c={send} shop={shop} onClose={() => setSend(null)} onDone={load} />}
      {rec && <Recipients c={rec} shop={shop} onClose={() => setRec(null)} onDone={load} />}
      {edit && <EditModal c={edit} onClose={() => setEdit(null)} onDone={load} />}
    </div>
  );
}
