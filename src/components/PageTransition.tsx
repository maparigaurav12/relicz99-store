'use client';

import { pageKey, registerPageTransition, transitionTarget } from '@/lib/page-transition';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef } from 'react';

const EASE = 'cubic-bezier(.2,.7,.2,1)';
const LEAVE_EASE = 'cubic-bezier(.4,0,.2,1)';
const REVEAL_EASE = 'cubic-bezier(.3,.1,.2,1)';
const ARCH_EASE = 'cubic-bezier(.65,0,.35,1)';
const LEAVE_MS = 200;
const PUSH_MS = 140;
const ENTER_MS = 460;
const SETTLE_MS = 540;
const GIVE_UP_MS = 8000;
const CLOSING_DIALOGS = '#cart,#wishlist,#quick,#guest-details,#write-review';

const calm = () => document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function mainEl() {
  return document.getElementById('main');
}

/** Ink cap under the sticky header so shifting never exposes the body ground. */
const HEADER_CAP = '0 -14px 0 0 var(--ink)';

export function PageTransition() {
  const router = useRouter();
  const pathname = usePathname() || '/';
  const search = useSearchParams();
  const page = pageKey(pathname, search?.toString() ?? '');
  const scrimRef = useRef<HTMLDivElement>(null);
  const curtainRef = useRef<HTMLDivElement>(null);
  const plateRef = useRef<HTMLDivElement>(null);
  const edgeRef = useRef<HTMLDivElement>(null);
  const shown = useRef(page);
  const control = useRef<{ enter: () => void } | null>(null);

  useEffect(() => {
    const scrim = scrimRef.current;
    const curtain = curtainRef.current;
    const plate = plateRef.current;
    const edge = edgeRef.current;
    if (!scrim || !curtain || !plate || !edge) return;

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
    const resetMain = () => {
      const main = mainEl();
      if (!main) return;
      main.classList.remove('is-shifting');
    };
    const rest = () => {
      stop();
      leaving = false;
      scrim.className = 'page-shift';
      curtain.className = 'page-curtain';
      plate.className = 'page-plate';
      edge.className = 'page-edge';
      resetMain();
    };

    const enter = () => {
      const fromLeave = leaving;
      const hadTransit = leaving || scrim.classList.contains('is-active');
      stop();
      leaving = false;
      if (calm()) return rest();
      const mine = turn;
      scrim.className = 'page-shift is-active';
      plate.className = 'page-plate is-active';
      edge.className = 'page-edge is-active';

      const scrimFrom = fromLeave ? Number(getComputedStyle(scrim).opacity) : 0;
      play(scrim, [{ opacity: scrimFrom }, { opacity: 0 }], { duration: ENTER_MS, easing: REVEAL_EASE });
      play(plate, [{ opacity: fromLeave ? 0.92 : 0, transform: 'translateY(0)' }, { opacity: 0, transform: 'translateY(-4px)' }], {
        duration: SETTLE_MS * 0.55,
        easing: REVEAL_EASE,
      });
      play(edge, [{ transform: 'scaleY(1)', transformOrigin: 'top' }, { transform: 'scaleY(0)', transformOrigin: 'bottom' }], {
        duration: SETTLE_MS,
        easing: ARCH_EASE,
      });

      if (hadTransit) {
        curtain.className = 'page-curtain is-active';
        play(
          curtain,
          [
            { clipPath: 'inset(0 0 0 0)', opacity: 1 },
            { clipPath: 'inset(100% 0 0 0)', opacity: 1 },
          ],
          { duration: SETTLE_MS * 0.82, easing: ARCH_EASE },
        );
      }

      const main = mainEl();
      if (main) {
        main.classList.add('is-shifting');
        const seam = { boxShadow: HEADER_CAP };
        const scale = fromLeave ? 0.993 : 0.996;
        const o = fromLeave ? 0.94 : 0.97;
        play(
          main,
          [
            { transform: `translate3d(0,0,0) scale(${scale})`, opacity: o, ...seam },
            { transform: 'translate3d(0,0,0) scale(1)', opacity: 1, ...seam },
          ],
          { duration: SETTLE_MS, easing: EASE },
        );
      }

      const done = () => {
        if (mine === turn) rest();
      };
      running[running.length - 1].finished.then(done, () => {});
      timer = setTimeout(done, SETTLE_MS + 320);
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

      const scrimStart = scrim.classList.contains('is-active') ? Number(getComputedStyle(scrim).opacity) : 0;
      stop();
      leaving = true;
      pushed = false;

      scrim.className = 'page-shift is-active is-guard';
      plate.className = 'page-plate is-active';
      edge.className = 'page-edge is-active';
      curtain.className = 'page-curtain';

      const main = mainEl();
      if (main) {
        main.classList.add('is-shifting');
        play(
          main,
          [
            { transform: 'translate3d(0,0,0) scale(1)', opacity: 1, boxShadow: HEADER_CAP },
            { transform: 'translate3d(0,0,0) scale(0.992)', opacity: 0.88, boxShadow: HEADER_CAP },
          ],
          { duration: LEAVE_MS, easing: LEAVE_EASE, fill: 'forwards' },
        );
      }

      play(scrim, [{ opacity: scrimStart }, { opacity: 0.2 }], { duration: LEAVE_MS, easing: LEAVE_EASE, fill: 'forwards' });
      play(plate, [{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 0.94, transform: 'translateY(0)' }], {
        duration: LEAVE_MS + 60,
        easing: LEAVE_EASE,
        fill: 'forwards',
      });
      play(edge, [{ transform: 'scaleY(0)', transformOrigin: 'top' }, { transform: 'scaleY(1)', transformOrigin: 'top' }], {
        duration: LEAVE_MS + 220,
        easing: ARCH_EASE,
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
      timer = setTimeout(go, PUSH_MS);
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
    <div className="page-transition" aria-hidden="true">
      <div className="page-shift" ref={scrimRef} />
      <div className="page-curtain" ref={curtainRef} />
      <div className="page-edge" ref={edgeRef} />
      <p className="page-plate" ref={plateRef}>
        <span className="page-plate-mark">
          RELICZ<span>99</span>
        </span>
      </p>
    </div>
  );
}