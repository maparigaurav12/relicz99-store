'use client';

import { pageKey, registerPageTransition, transitionTarget } from '@/lib/page-transition';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef } from 'react';

const LEAVE_EASE = 'cubic-bezier(.45,0,.75,.35)';
const ENTER_EASE = 'cubic-bezier(.16,.84,.24,1)';
const LEAVE_MS = 180;
const RESTORE_MS = 150;
const PUSH_MS = 70;
const ENTER_HEAD_MS = 220;
const ENTER_TAIL_MS = 240;
const ENTER_TAIL_DELAY = 52;
const LEAVE_LIFT_PX = 20;
const LEAVE_MIN_OPACITY = 0.58;
const GIVE_UP_MS = 8000;
const CLOSING_DIALOGS = '#cart,#wishlist,#quick,#guest-details,#write-review';

type MotionMode = 'lift' | 'fade';

const calm = () => document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function mainEl() {
  return document.getElementById('main');
}

function stickyBlock(el: HTMLElement) {
  return el.classList.contains('bar') || el.classList.contains('tools') || el.classList.contains('buy') || el.classList.contains('gallery') || el.classList.contains('stage');
}

function motionMode(el: HTMLElement): MotionMode {
  if (stickyBlock(el)) return 'fade';
  if (el.matches('.hero h1')) return 'fade';
  return 'lift';
}

/** Lift motion applies to editorial headings, not full-bleed bands under the sticky header. */
function motionHead(shell: HTMLElement): HTMLElement {
  if (shell.classList.contains('list-top')) {
    return shell.querySelector<HTMLElement>('.list-title') ?? shell;
  }
  if (shell.classList.contains('hero')) {
    return shell.querySelector<HTMLElement>('h1') ?? shell;
  }
  if (shell.classList.contains('md-hero')) {
    return shell.querySelector<HTMLElement>('.md-hero-copy') ?? shell;
  }
  if (shell.classList.contains('stage')) {
    const gallery = shell.querySelector<HTMLElement>('.gallery');
    if (gallery) return gallery;
  }
  if (shell.classList.contains('buy')) {
    return shell;
  }
  if (shell.classList.contains('facts')) {
    const h2 = shell.querySelector<HTMLElement>('h2');
    if (h2?.parentElement instanceof HTMLElement) return h2.parentElement;
  }
  return shell;
}

function pageShells(main: HTMLElement): HTMLElement[] {
  const pdp = main.querySelector<HTMLElement>('.pdp');
  if (pdp) {
    const stage = pdp.querySelector<HTMLElement>('.stage');
    const buy = pdp.querySelector<HTMLElement>('.buy');
    const facts = main.querySelector<HTMLElement>('.facts');
    if (stage && buy) {
      const out = [stage, buy];
      if (facts) out.push(facts);
      return out;
    }
  }

  const hero = main.querySelector<HTMLElement>('.hero, .md-hero');
  if (hero) {
    const tail = hero.nextElementSibling;
    return tail instanceof HTMLElement ? [hero, tail] : [hero];
  }

  const listTop = main.querySelector<HTMLElement>('.list-top');
  if (listTop) {
    const listMain = main.querySelector<HTMLElement>('.list-main');
    if (listMain) return [listTop, listMain];
    const bar = main.querySelector<HTMLElement>('.bar');
    if (bar) return [listTop, bar];
    const list = main.querySelector<HTMLElement>('.list');
    if (list) return [listTop, list];
  }

  const kids = [...main.children].filter((n): n is HTMLElement => n instanceof HTMLElement);
  const first = kids[0] ?? main;
  const second = kids[1] ?? null;
  return second ? [first, second] : [first];
}

function motionBlocks(main: HTMLElement): HTMLElement[] {
  return pageShells(main).map((shell) => motionHead(shell));
}

function clearBlock(el: HTMLElement) {
  el.getAnimations().forEach((a) => a.cancel());
  el.style.removeProperty('opacity');
  el.style.removeProperty('transform');
  el.style.removeProperty('will-change');
}

function clearMainShell(main: HTMLElement) {
  main.classList.remove('is-transitioning', 'is-entering');
  for (const el of main.querySelectorAll<HTMLElement>('[data-pt-block]')) {
    el.removeAttribute('data-pt-block');
    clearBlock(el);
  }
}

function leaveKeyframes(mode: MotionMode): Keyframe[] {
  const y = -LEAVE_LIFT_PX;
  const o = LEAVE_MIN_OPACITY;
  if (mode === 'fade') {
    return [{ opacity: 1 }, { opacity: o }];
  }
  return [
    { transform: 'translate3d(0,0,0)', opacity: 1 },
    { transform: `translate3d(0,${y}px,0)`, opacity: o },
  ];
}

function enterKeyframes(mode: MotionMode, fromLeave: boolean): Keyframe[] {
  if (mode === 'fade') {
    return [{ opacity: fromLeave ? 0.55 : 0.62 }, { opacity: 1 }];
  }
  const y = fromLeave ? 26 : 22;
  return [
    { transform: `translate3d(0,${y}px,0)`, opacity: fromLeave ? 0.45 : 0.55 },
    { transform: 'translate3d(0,0,0)', opacity: 1 },
  ];
}

function restKeyframe(mode: MotionMode): Keyframe {
  return mode === 'fade' ? { opacity: 1 } : { transform: 'translate3d(0,0,0)', opacity: 1 };
}

function restoreKeyframes(el: HTMLElement, mode: MotionMode): Keyframe[] {
  const cs = getComputedStyle(el);
  const end = restKeyframe(mode);
  if (mode === 'fade') {
    return [{ opacity: cs.opacity }, end];
  }
  const transform = cs.transform === 'none' ? 'translate3d(0,0,0)' : cs.transform;
  return [{ opacity: cs.opacity, transform }, end];
}

export function PageTransition() {
  const router = useRouter();
  const pathname = usePathname() || '/';
  const search = useSearchParams();
  const page = pageKey(pathname, search?.toString() ?? '');
  const guardRef = useRef<HTMLDivElement>(null);
  const shown = useRef(page);
  const control = useRef<{ enter: () => void } | null>(null);

  useEffect(() => {
    const guard = guardRef.current;
    if (!guard) return;

    let running: Animation[] = [];
    let leaving = false;
    let pending = '';
    let pushTimer: ReturnType<typeof setTimeout> | undefined;
    let restoreTimer: ReturnType<typeof setTimeout> | undefined;
    let giveUpTimer: ReturnType<typeof setTimeout> | undefined;
    let enterFinishTimer: ReturnType<typeof setTimeout> | undefined;
    let pushed = false;
    let turn = 0;
    let activeBlocks: HTMLElement[] = [];

    const stop = () => {
      turn++;
      clearTimeout(pushTimer);
      clearTimeout(restoreTimer);
      clearTimeout(giveUpTimer);
      clearTimeout(enterFinishTimer);
      for (const a of running) a.cancel();
      running = [];
    };
    const play = (el: Element, frames: Keyframe[], options: KeyframeAnimationOptions) => {
      const a = el.animate(frames, options);
      running.push(a);
      return a;
    };
    const markBlocks = (main: HTMLElement) => {
      activeBlocks = motionBlocks(main);
      for (const el of activeBlocks) el.setAttribute('data-pt-block', '');
      return activeBlocks;
    };
    const resetMain = () => {
      const main = mainEl();
      if (main) clearMainShell(main);
      activeBlocks = [];
      document.body.classList.remove('page-leaving');
      guard.classList.remove('is-guard');
    };
    const rest = () => {
      stop();
      leaving = false;
      resetMain();
    };
    const softenLeave = (blocks: HTMLElement[]) => {
      const mine = turn;
      for (const el of blocks) {
        const mode = motionMode(el);
        play(el, leaveKeyframes(mode), { duration: LEAVE_MS, easing: LEAVE_EASE, fill: 'forwards' });
      }
      restoreTimer = setTimeout(() => {
        if (mine !== turn || !leaving) return;
        for (const el of blocks) {
          const mode = motionMode(el);
          const frames = restoreKeyframes(el, mode);
          el.getAnimations().forEach((a) => a.cancel());
          play(el, frames, { duration: RESTORE_MS, easing: ENTER_EASE, fill: 'forwards' });
        }
      }, LEAVE_MS);
    };

    const enter = () => {
      const fromLeave = leaving;
      stop();
      leaving = false;
      document.body.classList.remove('page-leaving');
      if (calm()) return rest();

      const mine = turn;
      guard.classList.remove('is-guard');
      const main = mainEl();
      if (!main) {
        rest();
        return;
      }

      clearMainShell(main);
      main.classList.add('is-transitioning', 'is-entering');
      const blocks = markBlocks(main);
      let finished = 0;
      const need = blocks.length;

      const finishOne = () => {
        finished++;
        if (finished >= need && mine === turn) rest();
      };

      blocks.forEach((el, i) => {
        const mode = motionMode(el);
        const delayMs = i === 0 ? 0 : ENTER_TAIL_DELAY * i;
        const duration = i === 0 ? ENTER_HEAD_MS : ENTER_TAIL_MS;
        el.style.willChange = mode === 'fade' ? 'opacity' : 'opacity, transform';
        const anim = play(el, enterKeyframes(mode, fromLeave), {
          duration,
          delay: delayMs,
          easing: ENTER_EASE,
          fill: delayMs > 0 ? 'both' : 'forwards',
        });
        anim.finished.then(finishOne, finishOne);
      });
      const enterBudget =
        ENTER_HEAD_MS + (blocks.length > 1 ? ENTER_TAIL_DELAY * (blocks.length - 1) : 0) + ENTER_TAIL_MS + 60;
      enterFinishTimer = setTimeout(finishOne, enterBudget);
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

      stop();
      leaving = true;
      pushed = false;
      document.body.classList.add('page-leaving');
      guard.classList.add('is-guard');

      const main = mainEl();
      if (main) {
        main.classList.add('is-transitioning');
        softenLeave(markBlocks(main));
      }

      const mine = turn;
      const go = () => {
        if (mine !== turn || pushed) return;
        pushed = true;
        router.push(pending);
        giveUpTimer = setTimeout(() => {
          if (mine === turn && leaving) enter();
        }, GIVE_UP_MS);
      };
      pushTimer = setTimeout(go, PUSH_MS);
      return true;
    };

    const warm = (e: Event) => {
      const link = e.target instanceof Element ? e.target.closest('a[href]') : null;
      if (!(link instanceof HTMLAnchorElement)) return;
      const target = transitionTarget(link.href, window.location.href);
      if (target) router.prefetch(target);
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
    window.addEventListener('pointerover', warm, true);
    window.addEventListener('click', onClick, true);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      control.current = null;
      unregister();
      window.removeEventListener('pointerover', warm, true);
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
      <div className="page-guard" ref={guardRef} />
    </div>
  );
}