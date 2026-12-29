'use client';

export function openBlankWhatsAppWindow() {
  try {
    return window.open('about:blank', '_blank');
  } catch {
    return null;
  }
}

export function launchWhatsApp(href: string, win?: Window | null) {
  if (win && !win.closed) {
    try {
      win.location.href = href;
      return { opened: true, fallback: false };
    } catch {
      /* navigate below */
    }
  }
  try {
    const next = window.open(href, '_blank');
    if (next) {
      next.opener = null;
      return { opened: true, fallback: false };
    }
  } catch {
    /* same-tab fallback */
  }
  window.location.href = href;
  return { opened: true, fallback: true };
}

export function closeWhatsAppWindow(win?: Window | null) {
  try {
    if (win && !win.closed) win.close();
  } catch {
    /* ignore */
  }
}
