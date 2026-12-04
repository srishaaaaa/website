import { useState } from 'react';
import Modal from './Modal';
import { NECKS, SLEEVE_L, SLEEVE_T, Sheet, neckDrawing, useDesigns } from '../pages/stitching/NeckPicker';

// Measurements for one billing line, in the HM Boutique flow:
// a new measurement opens on the front-neck picker (Skip / Next), then one form with
// Patterns (front and back neck, sleeve type, sleeve length, due date), Measurements (cm) and Remarks.
export const CM_FIELDS = [['front_neck', 'Front Neck'], ['back_neck', 'Back Neck'], ['shoulder', 'Shoulder'], ['sleeve_length', 'Sleeve Length'], ['arm_hole_curve', 'Arm Hole Curve'], ['shoulder_to_waist', 'Shoulder to Waist'],
  ['chest', 'Chest'], ['waist', 'Waist'], ['blouse_length', 'Blouse Length'], ['side_cut', 'Side Cut'], ['front_cut', 'Front Cut'], ['back_cut', 'Back Cut']];

// One line of text for the bill / invoice, e.g. "Front neck: V Neck · Back neck: U Neck · Sleeve: Puff, Elbow · Chest 86 cm".
export const measureSummary = m => {
  if (!m) return '';
  const parts = [m.frontNeck && `Front neck: ${m.frontNeck}`, m.backNeck && `Back neck: ${m.backNeck}`, (m.sleeveType || m.sleeveLength) && `Sleeve: ${[m.sleeveType, m.sleeveLength].filter(Boolean).join(', ')}`,
    ...CM_FIELDS.filter(([k]) => m.cm?.[k]).map(([k, l]) => `${l} ${m.cm[k]} cm`), m.dueDate && `Due ${m.dueDate.split('-').reverse().join('-')}`, ...(m.remarks || [])];
  return parts.filter(Boolean).join(' · ');
};

function Chips({ options, value, onChange, label }) {
  return (
    <div className="msr-chips" role="group" aria-label={label}>
      {options.map(o => <button key={o} type="button" className={value === o ? 'on' : ''} aria-pressed={value === o} onClick={() => onChange(value === o ? '' : o)}>{o}</button>)}
    </div>
  );
}

const Pencil = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z" /></svg>;
const Trash = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h16M10 3h4M6 7l1 13h10l1-13M10 11v6M14 11v6" /></svg>;

// value: the saved measurement for this line (or null). charge: an extra stitching charge already linked to this line (kept as it is).
// onSave(measure, charge); onSave(null, '') removes the measurement.
export default function MeasureModal({ value, onSave, onClose, charge = '' }) {
  useDesigns();
  const hasDraft = !!value;
  const [m, setM] = useState(() => ({ frontNeck: '', backNeck: '', sleeveType: '', sleeveLength: '', dueDate: '', ...value, cm: { ...(value?.cm || {}) }, remarks: [...(value?.remarks || [])] }));
  const [step, setStep] = useState(hasDraft ? 'form' : 'front'); // 'front' | 'back' | 'form'
  const [firstPick, setFirstPick] = useState(!hasDraft);
  const set = p => setM(x => ({ ...x, ...p }));
  const sleeveTypes = SLEEVE_T, sleeveLengths = SLEEVE_L;

  const save = () => {
    const cm = Object.fromEntries(Object.entries(m.cm).map(([k, v]) => [k, parseFloat(v)]).filter(([, v]) => v > 0));
    const out = {
      ...(m.frontNeck ? { frontNeck: m.frontNeck } : {}), ...(m.backNeck ? { backNeck: m.backNeck } : {}),
      ...(m.sleeveType ? { sleeveType: m.sleeveType } : {}), ...(m.sleeveLength ? { sleeveLength: m.sleeveLength } : {}),
      ...(m.dueDate ? { dueDate: m.dueDate } : {}), cm, remarks: m.remarks.map(r => r.trim()).filter(Boolean),
    };
    const empty = !Object.keys(cm).length && !out.remarks.length && Object.keys(out).length === 2;
    onSave(empty ? null : out, charge); onClose();
  };
  const remove = () => { onSave(null, ''); onClose() };

  // Step 1 for a new measurement (and whenever a neck is being changed): the picker on its own.
  if (step === 'front' || step === 'back') {
    const front = step === 'front';
    return <Sheet title={`Select ${front ? 'Front' : 'Back'} Neck Type`} options={NECKS} value={front ? m.frontNeck : m.backNeck} cancelLabel={firstPick ? 'Cancel' : 'Back'}
      onCancel={() => (firstPick ? onClose() : setStep('form'))}
      onNext={v => { set(front ? { frontNeck: v } : { backNeck: v }); setFirstPick(false); setStep('form') }} />;
  }

  const neck = (label, key, target) => (
    <div className="msr-f"><span className="msr-l">{label}</span>
      <button type="button" className="msr-neck" onClick={() => setStep(target)}>
        {m[key] ? <>{neckDrawing(m[key])}<b>{m[key]}</b></> : <span className="muted">Select {target} neck type</span>}
        <Pencil />
      </button>
    </div>
  );

  return (
    <Modal title="Measurements" className="msr-modal hm" onClose={onClose}
      footer={<>{hasDraft && <button type="button" className="msr-remove" onClick={remove}>Remove</button>}<button type="button" className="msr-save" onClick={save}>SAVE MEASUREMENTS</button></>}>
      <div className="msr hm">
        <section className="msr-sec">
          <h4 className="msr-h">Patterns</h4>
          {neck('Front Neck Type', 'frontNeck', 'front')}
          {neck('Back Neck Type', 'backNeck', 'back')}
          <div className="msr-f"><span className="msr-l">Sleeve Type</span><Chips label="Sleeve type" options={sleeveTypes} value={m.sleeveType} onChange={v => set({ sleeveType: v })} /></div>
          <div className="msr-f"><span className="msr-l">Sleeve Length</span><Chips label="Sleeve length" options={sleeveLengths} value={m.sleeveLength} onChange={v => set({ sleeveLength: v })} /></div>
          <label className="msr-f"><span className="msr-l">Due Date (optional)</span><input type="date" value={m.dueDate} onChange={e => set({ dueDate: e.target.value })} /></label>
        </section>

        <section className="msr-sec">
          <h4 className="msr-h">Measurements (cm)</h4>
          <div className="msr-grid">
            {CM_FIELDS.map(([k, l]) => (
              <label key={k} className="msr-f"><span className="msr-l">{l}</span>
                <span className="msr-cm"><input inputMode="decimal" placeholder="0" value={m.cm[k] ?? ''} onChange={e => set({ cm: { ...m.cm, [k]: e.target.value.replace(/[^\d.]/g, '').slice(0, 6) } })} /><em>cm</em></span>
              </label>))}
          </div>
        </section>

        <section className="msr-sec">
          <div className="msr-rh"><h4 className="msr-h">Remarks</h4><button type="button" className="msr-addrem" onClick={() => set({ remarks: [...m.remarks, ''] })}>+ ADD REMARK</button></div>
          {!m.remarks.length && <p className="msr-none">No remarks added.</p>}
          {m.remarks.map((r, i) => (
            <div key={i} className="msr-remrow">
              <textarea rows={2} value={r} maxLength={200} placeholder={`Remark ${i + 1}`} onChange={e => set({ remarks: m.remarks.map((x, j) => (j === i ? e.target.value : x)) })} />
              <button type="button" aria-label="Remove remark" onClick={() => set({ remarks: m.remarks.filter((_, j) => j !== i) })}><Trash /></button>
            </div>))}
        </section>
      </div>
    </Modal>
  );
}
