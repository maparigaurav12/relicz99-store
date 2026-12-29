'use client';

import { pageKey, registerPageTransition, transitionTarget } from '@/lib/page-transition';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef } from 'react';

const EASE = 'cubic-bezier(.2,.7,.2,1)';
const LEAVE = 'cubic-bezier(.4,0,.2,1)';
const REVEAL = 'cubic-bezier(.3,.1,.2,1)';
const SWEEP = 'cubic-bezier(.65,0,.35,1)';
const LEAVE_MS = 240;
const ENTER_MS = 560;
const SETTLE_MS = 680;
const GIVE_UP_MS = 8000;
const CLOSING_DIALOGS = '#cart,#wishlist,#quick,#guest-details,#write-review';

const calm = () => document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The ground colour at the top of the page, used to hide the seam while the page settles. */
function topGround(main: HTMLElement) {
  let el: Element | null = Array.from(main.children).find((c) => c instanceof HTMLElement && c.offsetHeight > 0) ?? null;
  while (el) {
    const bg = getComputedStyle(el).backgroundColor;
    if (bg !== 'transparent' && !/,\s*0\)$/.test(bg)) return bg;
    el = el.firstElementChild;
  }
  return '';
}

export function PageTransition() {
  const router = useRouter();
  const pathname = usePathname() || '/';
  const search = useSearchParams();
  const page = pageKey(pathname, search?.toString() ?? '');
  const veilRef = useRef<HTMLDivElement>(null);
  const ruleRef = useRef<HTMLDivElement>(null);
  const shown = useRef(page);
  const control = useRef<{ enter: () => void } | null>(null);

  useEffect(() => {
    const veil = veilRef.current;
    const rule = ruleRef.current;
    if (!veil || !rule) return;

    let running: Animation[] = [];
    let leaving = false;
    let pending = '';
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pushed = false;
    let turn = 0;

    const stop = () => {
      turn++;
      clearTimeout(timer);
      for (const a of running) a.cancel();
      running = [];
    };
    const play = (el: Element, frames: Keyframe[], options: KeyframeAnimationOptions) => {
      const a = el.animate(frames, options);
      running.push(a);
      return a;
    };
    const rest = () => {
      stop();
      leaving = false;
      veil.className = 'page-veil';
    };

    const enter = () => {
      const from = leaving ? 1 : 0.8;
      const hadRule = leaving;
      stop();
      leaving = false;
      if (calm()) return rest();
      const mine = turn;
      veil.className = 'page-veil is-on';
      play(veil, [{ opacity: from }, { opacity: 0 }], { duration: ENTER_MS, easing: REVEAL });
      play(
        rule,
        [
          { transform: 'scaleX(1)', transformOrigin: 'right', opacity: hadRule ? 1 : 0.9 },
          { transform: 'scaleX(0)', transformOrigin: 'right', opacity: 0.6 },
        ],
        { duration: SETTLE_MS, easing: SWEEP },
      );
      const main = document.getElementById('main');
      if (main) {
        const ground = topGround(main);
        const seam = ground ? { boxShadow: `0 -16px 0 0 ${ground}` } : {};
        play(
          main,
          [
            { transform: 'translateY(14px)', ...seam },
            { transform: 'translateY(0)', ...seam },
          ],
          { duration: SETTLE_MS, easing: EASE },
        );
      }
      const done = () => {
        if (mine === turn) rest();
      };
      running[running.length - 1].finished.then(done, () => {});
      timer = setTimeout(done, SETTLE_MS + 400);
    };

    const leave = (href: string) => {
      if (calm()) return false;
      const target = transitionTarget(href, window.location.href);
      if (!target) return false;
      router.prefetch(target);
      pending = target;
      if (leaving) {
        if (pushed) router.push(target);
        return true;
      }
      const start = veil.classList.contains('is-on') ? Number(getComputedStyle(veil).opacity) : 0;
      stop();
      leaving = true;
      pushed = false;
      veil.className = 'page-veil is-on is-leaving';
      play(rule, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], {
        duration: LEAVE_MS,
        easing: SWEEP,
        fill: 'forwards',
      });
      const cover = play(veil, [{ opacity: start }, { opacity: 1 }], {
        duration: LEAVE_MS,
        easing: LEAVE,
        fill: 'forwards',
      });
      const mine = turn;
      const go = () => {
        if (mine !== turn || pushed) return;
        pushed = true;
        for (const a of running) a.finish();
        router.push(pending);
        clearTimeout(timer);
        timer = setTimeout(enter, GIVE_UP_MS);
      };
      cover.finished.then(go, () => {});
      timer = setTimeout(go, LEAVE_MS + 80);
      return true;
    };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = e.target instanceof Element ? e.target.closest('a[href]') : null;
      if (!(link instanceof HTMLAnchorElement)) return;
      if ((link.target && link.target !== '_self') || link.hasAttribute('download') || link.dataset.transition === 'skip') return;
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
    window.addEventListener('click', onClick, true);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      control.current = null;
      unregister();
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
    <>
      <div className="page-veil" ref={veilRef} aria-hidden="true" />
      <div className="page-rule" ref={ruleRef} aria-hidden="true" />
    </>
  );
}
