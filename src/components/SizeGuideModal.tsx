'use client';

import { IconClose } from '@/components/icons';
import { useUI } from '@/components/providers/UIProvider';
import { waLink } from '@/lib/whatsapp';
import { storeConfig } from '@/lib/store-config';
import { useEffect, useRef, useState } from 'react';

export function SizeGuideModal() {
  const ui = useUI();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [chest, setChest] = useState('');
  const [hem, setHem] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (ui.open === 'sizeGuide') {
      if (!el.open) el.showModal();
    } else if (el.open) el.close();
  }, [ui.open]);

  const text = [
    'Hi! I need help picking a Player Version jersey size.',
    '',
    chest ? 'Chest (armpit to armpit): ' + chest + ' cm' : '',
    hem ? 'Length (collar to hem): ' + hem + ' cm' : '',
    '',
    'Which size would you recommend?',
  ]
    .filter(Boolean)
    .join('\n');

  return (
    <dialog id="size-guide" className="guide" aria-labelledby="guide-title" ref={dialogRef} onClose={() => ui.closeModal()}>
      <div className="guide-head">
        <h2 id="guide-title">Find your size</h2>
        <button type="button" className="icon" aria-label="Close size guide" onClick={() => ui.closeModal()}>
          <IconClose />
        </button>
      </div>
      <div className="fit-notice">
        <p>
          <strong>Player Version jerseys generally have a slimmer, athletic fit.</strong> If you like a more relaxed fit, consider sizing up. Fit varies by manufacturer, season and model.
        </p>
        <button type="button" className="link" onClick={() => ui.openModal('versions')}>
          Player vs Fan Version
        </button>
      </div>
      <p>To check, take a shirt that already fits you well and lay it flat.</p>
      <form
        data-fit
        onSubmit={(e) => {
          e.preventDefault();
          const c = Number(chest);
          const h = Number(hem);
          if (!c || c < 30 || c > 90) {
            setError('Enter chest measurement between 30 and 90 cm.');
            return;
          }
          if (!h || h < 40 || h > 110) {
            setError('Enter length between 40 and 110 cm.');
            return;
          }
          window.open(waLink(storeConfig.whatsappNumber, text), '_blank', 'noopener,noreferrer');
        }}
      >
        <div>
          <label htmlFor="chest">Chest, armpit to armpit (cm)</label>
          <input id="chest" name="chest" type="number" inputMode="decimal" min={30} max={90} value={chest} onChange={(e) => setChest(e.target.value)} />
        </div>
        <div>
          <label htmlFor="hem">Length, collar to hem (cm)</label>
          <input id="hem" name="hem" type="number" inputMode="decimal" min={40} max={110} value={hem} onChange={(e) => setHem(e.target.value)} />
        </div>
        {error ? <p className="error" role="alert">{error}</p> : null}
        <button className="btn btn-full" type="submit">
          Ask which size fits
        </button>
        <p className="fine">Opens WhatsApp with your measurements filled in.</p>
      </form>
    </dialog>
  );
}