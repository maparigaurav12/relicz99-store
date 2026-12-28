'use client';

import { IconClose } from '@/components/icons';
import { useEffect, useId, useRef, type FormEvent, type MouseEvent, type ReactNode } from 'react';

function useModalDialog(onClose: () => void) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (!el.open) el.showModal();
    const handleClose = () => onCloseRef.current();
    el.addEventListener('close', handleClose);
    return () => el.removeEventListener('close', handleClose);
  }, []);

  const close = () => {
    const el = dialogRef.current;
    if (el?.open) el.close();
    else onCloseRef.current();
  };

  return { dialogRef, close };
}

export function AdminFormModal({
  kicker = 'Relicz99 admin',
  title,
  onClose,
  onSubmit,
  error,
  children,
  footer,
  wide,
}: {
  kicker?: string;
  title: string;
  onClose: () => void;
  onSubmit: (e: FormEvent) => void;
  error?: string;
  children: ReactNode;
  footer: ReactNode;
  wide?: boolean;
}) {
  const titleId = useId();
  const { dialogRef, close } = useModalDialog(onClose);

  return (
    <dialog
      ref={dialogRef}
      className={'adm-modal' + (wide ? ' is-wide' : '')}
      aria-labelledby={titleId}
      onClick={(e: MouseEvent<HTMLDialogElement>) => {
        if (e.target === dialogRef.current) close();
      }}
    >
      <header className="adm-modal-head">
        <div>
          <p className="hub-kicker">{kicker}</p>
          <h2 id={titleId}>{title}</h2>
        </div>
        <button type="button" className="icon" aria-label="Close" onClick={close}>
          <IconClose />
        </button>
      </header>
      <form
        className="adm-modal-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(e);
        }}
      >
        {error ? (
          <p className="adm-banner" role="alert">
            {error}
          </p>
        ) : null}
        <div className="adm-form-body">{children}</div>
        <div className="adm-form-foot">{footer}</div>
      </form>
    </dialog>
  );
}

export function AdminWaitModal({ label, onClose }: { label: string; onClose: () => void }) {
  const { dialogRef, close } = useModalDialog(onClose);

  return (
    <dialog
      ref={dialogRef}
      className="adm-modal adm-modal-wait"
      aria-label={label}
      onClick={(e: MouseEvent<HTMLDialogElement>) => {
        if (e.target === dialogRef.current) close();
      }}
    >
      <div className="adm-wait">
        <span className="adm-spinner" aria-hidden="true" />
        <p role="status">{label}</p>
      </div>
    </dialog>
  );
}
