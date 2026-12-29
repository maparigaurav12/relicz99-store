'use client';

import { listingContext, queryListing } from '@/lib/exeqra-public';
import { jerseysListingWarmPath, pageKey, registerPageTransition, transitionTarget } from '@/lib/page-transition';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef } from 'react';

const EASE = 'cubic-bezier(0.76, 0, 0.24, 1)';
const DURATION_MS = 610;
const GIVE_UP_MS = 8000;
const SKELETON_WAIT_MS = 180;
const CLOSING_DIALOGS = '#cart,#wishlist,#quick,#guest-details,#write-review';
const INCOMING_Y = 28;
const OUTGOING_Y = -28;
const INCOMING_SCALE = 0.988;

const calm = () => document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function mainEl() {
  return document.getElementById('main');
}

function stripIds(root: Element) {
  root.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
  if (root instanceof HTMLElement) root.removeAttribute('id');
}

function snapshotBackground(): string {
  const main = mainEl();
  if (main) {
    const bg = getComputedStyle(main).backgroundColor;
    if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') return bg;
  }
  const bodyBg = getComputedStyle(document.body).backgroundColor;
  return bodyBg && bodyBg !== 'rgba(0, 0, 0, 0)' ? bodyBg : '#f7f1e4';
}

function visibleFooter(): HTMLElement | null {
  const foot = document.querySelector('footer.foot');
  if (!(foot instanceof HTMLElement)) return null;
  if (foot.getBoundingClientRect().top >= window.innerHeight) return null;
  return foot;
}

function hasInitialSkeleton(main: HTMLElement): boolean {
  return Boolean(main.querySelector(':is(.skel-photo,.skel-facets,.skel-heading,.skel-count,.md-skel)'));
}

function freezeScroll(): number {
  const y = window.scrollY;
  document.body.style.position = 'fixed';
  document.body.style.top = `${-y}px`;
  document.body.style.left = '0';
  document.body.style.right = '0';
  document.body.style.width = '100%';
  return y;
}

function thawScroll(y: number) {
  document.body.style.removeProperty('position');
  document.body.style.removeProperty('top');
  document.body.style.removeProperty('left');
  document.body.style.removeProperty('right');
  document.body.style.removeProperty('width');
  window.scrollTo(0, y);
}

function clearMainMotion(main: HTMLElement) {
  main.getAnimations().forEach((a) => a.cancel());
  main.classList.remove('is-transitioning', 'is-entering');
  main.style.removeProperty('transform');
  main.style.removeProperty('opacity');
  main.style.removeProperty('will-change');
  main.style.removeProperty('visibility');
}

function eagerImages(root: ParentNode) {
  root.querySelectorAll('img').forEach((node) => {
    if (node instanceof HTMLImageElement) {
      node.loading = 'eager';
      node.decoding = 'sync';
    }
  });
}

function buildSnapshot(): HTMLElement {
  const main = mainEl();
  if (!main) throw new Error('missing main');

  const mainTop = main.getBoundingClientRect().top;
  const header = document.querySelector('header.top');
  const headerHeight = header instanceof HTMLElement ? header.getBoundingClientRect().height : 0;
  const offsetY = mainTop - headerHeight;

  const layer = document.createElement('div');
  layer.className = 'page-snapshot';

  const inner = document.createElement('div');
  inner.className = 'page-snapshot-inner';
  inner.style.transform = `translate3d(0,${offsetY}px,0)`;

  const cloneMain = main.cloneNode(true) as HTMLElement;
  stripIds(cloneMain);
  cloneMain.style.removeProperty('visibility');
  cloneMain.style.removeProperty('transform');
  cloneMain.style.removeProperty('opacity');
  eagerImages(cloneMain);
  inner.appendChild(cloneMain);

  const foot = visibleFooter();
  if (foot) {
    const cloneFoot = foot.cloneNode(true) as HTMLElement;
    stripIds(cloneFoot);
    eagerImages(cloneFoot);
    inner.appendChild(cloneFoot);
  }

  const veil = document.createElement('div');
  veil.className = 'page-snapshot-veil';

  layer.style.background = snapshotBackground();
  layer.append(inner, veil);
  layer.setAttribute('aria-hidden', 'true');
  layer.setAttribute('inert', '');
  return layer;
}

function buildHairlineWrap(): { wrap: HTMLElement; line: HTMLElement } {
  const wrap = document.createElement('div');
  wrap.className = 'page-snapshot-hairline-wrap';
  wrap.setAttribute('aria-hidden', 'true');
  const line = document.createElement('div');
  line.className = 'page-snapshot-hairline';
  wrap.appendChild(line);
  return { wrap, line };
}

function raf2(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

async function waitForSkeletons(main: HTMLElement) {
  const end = performance.now() + SKELETON_WAIT_MS;
  while (performance.now() < end && hasInitialSkeleton(main)) {
    await new Promise((r) => setTimeout(r, 20));
  }
}

function warmListing(href: string) {
  try {
    const path = new URL(href, window.location.href).pathname;
    if (!jerseysListingWarmPath(path)) return;
    void listingContext();
    void queryListing({ page: 1, limit: 20 }).catch(() => undefined);
  } catch {
    /* ignore */
  }
}

export function PageTransition() {
  const router = useRouter();
  const pathname = usePathname() || '/';
  const search = useSearchParams();
  const page = pageKey(pathname, search?.toString() ?? '');
  const mountRef = useRef<HTMLDivElement>(null);
  const shown = useRef(page);
  const control = useRef<{ enter: () => void } | null>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const prefetched = new Set<string>();
    let running: Animation[] = [];
    let leaving = false;
    let pending = '';
    let pushed = false;
    let snapshot: HTMLElement | null = null;
    let hairlineWrap: HTMLElement | null = null;
    let frozenY = 0;
    let giveUpTimer: ReturnType<typeof setTimeout> | undefined;
    let finishTimer: ReturnType<typeof setTimeout> | undefined;
    let turn = 0;

    const stopAnims = () => {
      for (const a of running) a.cancel();
      running = [];
    };

    const dropSnapshot = () => {
      hairlineWrap?.remove();
      hairlineWrap = null;
      snapshot?.remove();
      snapshot = null;
    };

    const rest = () => {
      turn++;
      clearTimeout(giveUpTimer);
      clearTimeout(finishTimer);
      stopAnims();
      const main = mainEl();
      if (main) clearMainMotion(main);
      dropSnapshot();
      thawScroll(0);
      leaving = false;
      pushed = false;
      pending = '';
      document.body.classList.remove('page-leaving');
      mount.classList.remove('is-active');
    };

    const prefetch = (href: string) => {
      const target = transitionTarget(href, window.location.href);
      if (!target || prefetched.has(target)) return;
      prefetched.add(target);
      router.prefetch(target);
      warmListing(target);
    };

    const play = (el: Element, frames: Keyframe[], options: KeyframeAnimationOptions) => {
      const anim = el.animate(frames, options);
      running.push(anim);
      return anim;
    };

    const finishTransition = (mine: number) => {
      if (mine !== turn) return;
      const main = mainEl();
      if (main) clearMainMotion(main);
      dropSnapshot();
      leaving = false;
      pushed = false;
      document.body.classList.remove('page-leaving');
      mount.classList.remove('is-active');
    };

    const enter = () => {
      const mine = ++turn;
      clearTimeout(giveUpTimer);
      let settled = false;

      if (calm()) {
        rest();
        return;
      }

      const settle = () => {
        if (settled || mine !== turn) return;
        settled = true;
        finishTransition(mine);
      };

      void (async () => {
        await raf2();
        const main = mainEl();
        if (!main || mine !== turn) return;

        await waitForSkeletons(main);

        if (mine !== turn) return;

        const hadSnapshot = Boolean(snapshot);
        const snap = snapshot;
        const inner = snap?.querySelector<HTMLElement>('.page-snapshot-inner');
        const veil = snap?.querySelector<HTMLElement>('.page-snapshot-veil');
        const hairWrap = hairlineWrap;
        const hairline = hairWrap?.querySelector<HTMLElement>('.page-snapshot-hairline');

        thawScroll(0);

        stopAnims();
        main.classList.add('is-transitioning', 'is-entering');
        main.style.willChange = 'transform, opacity';
        main.style.transform = `translate3d(0,${INCOMING_Y}px,0) scale(${INCOMING_SCALE})`;
        main.style.opacity = '0.88';

        const incoming = play(
          main,
          [
            {
              transform: `translate3d(0,${INCOMING_Y}px,0) scale(${INCOMING_SCALE})`,
              opacity: 0.88,
            },
            { transform: 'translate3d(0,0,0) scale(1)', opacity: 1 },
          ],
          { duration: DURATION_MS, easing: EASE, fill: 'forwards' },
        );

        const waits: Promise<unknown>[] = [incoming.finished];

        if (main && leaving) main.style.visibility = 'visible';

        if (hadSnapshot && snap && inner && veil && hairWrap && hairline) {
          const scrollShift = frozenY ? `translate3d(0,${-frozenY}px,0)` : 'translate3d(0,0,0)';
          snap.style.clipPath = 'inset(0 0 0% 0)';

          const outgoing = play(
            snap,
            [{ clipPath: 'inset(0 0 0% 0)' }, { clipPath: 'inset(0 0 100% 0)' }],
            { duration: DURATION_MS, easing: EASE, fill: 'forwards' },
          );
          const drift = play(
            inner,
            [{ transform: scrollShift }, { transform: `translate3d(0,${-frozenY + OUTGOING_Y}px,0)` }],
            { duration: DURATION_MS, easing: EASE, fill: 'forwards' },
          );
          const veilAnim = play(veil, [{ opacity: 0 }, { opacity: 0.28 }], {
            duration: DURATION_MS,
            easing: EASE,
            fill: 'forwards',
          });
          const hairRide = play(
            hairWrap,
            [{ transform: 'translate3d(0,0%,0)' }, { transform: 'translate3d(0,-100%,0)' }],
            { duration: DURATION_MS, easing: EASE, fill: 'forwards' },
          );
          const hair = play(
            hairline,
            [
              { opacity: 0, offset: 0 },
              { opacity: 1, offset: 0.04 },
              { opacity: 1, offset: 0.94 },
              { opacity: 0, offset: 1 },
            ],
            { duration: DURATION_MS, easing: EASE, fill: 'forwards' },
          );
          waits.push(outgoing.finished, drift.finished, veilAnim.finished, hairRide.finished, hair.finished);
        }

        finishTimer = setTimeout(settle, DURATION_MS + 80);

        Promise.allSettled(waits).then(settle);
      })();
    };

    const leave = (href: string) => {
      if (calm()) return false;
      const target = transitionTarget(href, window.location.href);
      if (!target) return false;

      prefetch(target);
      pending = target;

      if (leaving) {
        if (pushed) router.push(target);
        return true;
      }

      stopAnims();
      dropSnapshot();
      leaving = true;
      pushed = false;
      document.body.classList.add('page-leaving');
      mount.classList.add('is-active');

      const main = mainEl();
      if (main) main.classList.add('is-transitioning');

      let capturedY = 0;
      try {
        snapshot = buildSnapshot();
        capturedY = freezeScroll();
        frozenY = capturedY;
        if (main) main.style.visibility = 'hidden';
        const { wrap } = buildHairlineWrap();
        hairlineWrap = wrap;
        mount.appendChild(snapshot);
        mount.appendChild(hairlineWrap);
      } catch {
        leaving = false;
        if (capturedY) thawScroll(capturedY);
        else document.body.style.removeProperty('position');
        dropSnapshot();
        return false;
      }

      router.push(target);
      pushed = true;

      const mine = turn;
      giveUpTimer = setTimeout(() => {
        if (mine === turn && leaving) enter();
      }, GIVE_UP_MS);

      return true;
    };

    const warm = (e: Event) => {
      const link = e.target instanceof Element ? e.target.closest('a[href]') : null;
      if (!(link instanceof HTMLAnchorElement)) return;
      prefetch(link.href);
    };

    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = e.target instanceof Element ? e.target.closest('a[href]') : null;
      if (!(link instanceof HTMLAnchorElement)) return;
      if ((link.target && link.target !== '_self') || link.hasAttribute('download') || link.dataset.transition === 'skip')
        return;
      if (!transitionTarget(link.href, window.location.href)) return;
      const dialog = link.closest(CLOSING_DIALOGS);
      if (dialog instanceof HTMLDialogElement && dialog.open) dialog.close();
      if (leave(link.href)) e.preventDefault();
    };

    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) rest();
    };

    control.current = { enter };
    const unregister = registerPageTransition(leave);
    window.addEventListener('pointerover', warm, true);
    window.addEventListener('pointerdown', warm, true);
    window.addEventListener('focusin', warm, true);
    window.addEventListener('click', onClick, true);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      control.current = null;
      unregister();
      window.removeEventListener('pointerover', warm, true);
      window.removeEventListener('pointerdown', warm, true);
      window.removeEventListener('focusin', warm, true);
      window.removeEventListener('click', onClick, true);
      window.removeEventListener('pageshow', onPageShow);
      rest();
    };
  }, [router]);

  useLayoutEffect(() => {
    if (shown.current === page) return;
    shown.current = page;
    control.current?.enter();
  }, [page]);

  return (
    <div className="page-transition" ref={mountRef} aria-hidden="true" />
  );
}