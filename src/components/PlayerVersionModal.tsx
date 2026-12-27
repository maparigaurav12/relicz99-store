'use client';

import { IconClose } from '@/components/icons';
import { useUI } from '@/components/providers/UIProvider';
import { waLink } from '@/lib/whatsapp';
import { storeConfig } from '@/lib/store-config';
import { useEffect, useRef } from 'react';

export function PlayerVersionModal() {
  const ui = useUI();
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (ui.open === 'versions') {
      if (!el.open) el.showModal();
    } else if (el.open) el.close();
  }, [ui.open]);

  return (
    <dialog id="versions" className="guide versions" aria-labelledby="versions-title" ref={dialogRef} onClose={() => ui.closeModal()}>
      <div className="guide-head">
        <h2 id="versions-title">Player vs Fan Version</h2>
        <button type="button" className="icon" aria-label="Close comparison" onClick={() => ui.closeModal()}>
          <IconClose />
        </button>
      </div>
      <div className="versus">
        <div className="versus-col player">
          <h3>Player Version</h3>
          <svg className="fit-shape" viewBox="0 0 200 180" aria-hidden="true">
            <path d="M76 14 42 28 22 74l24 12 13-20c4 26 6 48 2 104h78c-4-56-2-78 2-104l13 20 24-12-20-46-34-14c-10 13-38 13-48 0Z" />
          </svg>
          <dl>
            <div>
              <dt>Fit</dt>
              <dd>Slimmer and athletic, designed around an athletic silhouette.</dd>
            </div>
            <div>
              <dt>Build</dt>
              <dd>Lightweight, performance-oriented construction.</dd>
            </div>
            <div>
              <dt>Design</dt>
              <dd>Match-inspired design and detailing.</dd>
            </div>
          </dl>
        </div>
        <div className="versus-col fan">
          <h3>Fan Version</h3>
          <svg className="fit-shape" viewBox="0 0 200 180" aria-hidden="true">
            <path d="M74 14 34 28 6 82l28 16 14-20v92h104V78l14 20 28-16-28-54-40-14c-10 13-42 13-52 0Z" />
          </svg>
          <dl>
            <div>
              <dt>Fit</dt>
              <dd>Generally more relaxed.</dd>
            </div>
            <div>
              <dt>Build</dt>
              <dd>Typically different fabric and construction.</dd>
            </div>
            <div>
              <dt>Design</dt>
              <dd>Made mainly for supporters and everyday wear.</dd>
            </div>
          </dl>
        </div>
      </div>
      <div className="versus-note">
        <p>These are general differences. Specifications vary by manufacturer, season and model.</p>
        <p>
          <strong>Player Version describes a style of jersey, not who made it.</strong> Some are authenticated by the manufacturer. Others are made independently and inspired by the Player Version design. Ask us which applies before you order.
        </p>
      </div>
      <div className="ctas">
        <button type="button" className="btn" onClick={() => ui.openModal('sizeGuide')}>
          Find your size
        </button>
        <a className="btn btn-line" target="_blank" rel="noopener noreferrer" href={waLink(storeConfig.whatsappNumber, 'Hi! I have a question about Player Version jerseys.')}>
          Ask on WhatsApp
        </a>
      </div>
    </dialog>
  );
}