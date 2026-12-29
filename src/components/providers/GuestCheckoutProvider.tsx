'use client';

import { useAuth } from '@/components/providers/AuthProvider';
import {
  recordWhatsAppEnquiry,
  type RecordWhatsAppEnquiryInput,
} from '@/lib/enquiry-client';
import { closeWhatsAppWindow, launchWhatsApp, openBlankWhatsAppWindow } from '@/lib/whatsapp-launch';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';

export type GuestCheckoutRequest = {
  href: string;
  enquiry: RecordWhatsAppEnquiryInput;
  prefillName?: string;
  onOpened?: () => void;
};

type GuestCheckoutContextValue = {
  pending: GuestCheckoutRequest | null;
  form: { name: string; phone: string; email: string };
  setForm: (next: { name: string; phone: string; email: string }) => void;
  busy: boolean;
  startOrder: (event: MouseEvent<HTMLAnchorElement>, request: GuestCheckoutRequest) => void;
  close: () => void;
  submitDetails: (details: { name: string; phone: string; email: string }) => void;
  continueAsGuest: () => void;
};

const GuestCheckoutContext = createContext<GuestCheckoutContextValue | null>(null);

export function GuestCheckoutProvider({ children }: { children: ReactNode }) {
  const { signedIn, loading } = useAuth();
  const [pending, setPending] = useState<GuestCheckoutRequest | null>(null);
  const [form, setForm] = useState({ name: '', phone: '', email: '' });
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const queued = useRef<{ request: GuestCheckoutRequest; win: Window | null } | null>(null);

  const close = useCallback(() => {
    if (lock.current) return;
    setPending(null);
  }, []);

  const openModal = useCallback((request: GuestCheckoutRequest) => {
    setForm((prev) => ({ ...prev, name: prev.name || request.prefillName || '' }));
    setPending(request);
  }, []);

  const finish = useCallback(
    (
      request: GuestCheckoutRequest,
      captured: boolean,
      details?: { name: string; phone: string; email: string },
    ) => {
      if (lock.current) return;
      lock.current = true;
      setBusy(true);
      void recordWhatsAppEnquiry({
        ...request.enquiry,
        customerDetailsCaptured: captured,
        customerName: captured ? details?.name || '' : '',
        customerPhone: captured ? details?.phone || '' : '',
        customerEmail: captured ? details?.email || '' : '',
      });
      launchWhatsApp(request.href);
      request.onOpened?.();
      setPending(null);
      setBusy(false);
      lock.current = false;
    },
    [],
  );

  const startOrder = useCallback(
    (event: MouseEvent<HTMLAnchorElement>, request: GuestCheckoutRequest) => {
      if (!loading && signedIn) {
        void recordWhatsAppEnquiry(request.enquiry);
        request.onOpened?.();
        return;
      }
      event.preventDefault();
      if (loading) {
        queued.current = { request, win: openBlankWhatsAppWindow() };
        return;
      }
      openModal(request);
    },
    [loading, openModal, signedIn],
  );

  useEffect(() => {
    if (loading || !queued.current) return;
    const { request, win } = queued.current;
    queued.current = null;
    if (signedIn) {
      void recordWhatsAppEnquiry(request.enquiry);
      launchWhatsApp(request.href, win);
      request.onOpened?.();
      return;
    }
    closeWhatsAppWindow(win);
    openModal(request);
  }, [loading, openModal, signedIn]);

  const submitDetails = useCallback(
    (details: { name: string; phone: string; email: string }) => {
      if (!pending) return;
      finish(pending, true, details);
    },
    [finish, pending],
  );

  const continueAsGuest = useCallback(() => {
    if (!pending) return;
    finish(pending, false);
  }, [finish, pending]);

  const value = useMemo(
    () => ({
      pending,
      form,
      setForm,
      busy,
      startOrder,
      close,
      submitDetails,
      continueAsGuest,
    }),
    [pending, form, busy, startOrder, close, submitDetails, continueAsGuest],
  );

  return <GuestCheckoutContext.Provider value={value}>{children}</GuestCheckoutContext.Provider>;
}

export function useGuestCheckout() {
  const ctx = useContext(GuestCheckoutContext);
  if (!ctx) throw new Error('useGuestCheckout requires GuestCheckoutProvider');
  return ctx;
}
