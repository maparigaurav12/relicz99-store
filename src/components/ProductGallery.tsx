'use client';

import { IconClose } from '@/components/icons';
import { initials } from '@/lib/format';
import type { ProductMedia } from '@/lib/types/product';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

const GALLERY_SIZES = '(min-width:900px) 56vw, 100vw';

type Shot = { src: string; thumb: string; alt: string; zoomSrc: string; useCut: boolean };

function buildShots(media: ProductMedia[], fallbackImage: string, fallbackAlt: string, fromExeqra: boolean): Shot[] {
  const photos = media.filter((m) => !m.video && m.src);
  const raw = fromExeqra
    ? [...photos.filter((m) => m.primary), ...photos.filter((m) => !m.primary)]
    : [];
  if (raw.length) {
    return raw.map((m, i) => ({
      src: m.src,
      thumb: m.thumb || m.src,
      alt: m.alt || fallbackAlt + (i ? ', photo ' + (i + 1) : ''),
      zoomSrc: m.src,
      useCut: false,
    }));
  }
  if (!fallbackImage) return [];
  return [
    {
      src: fallbackImage,
      thumb: fallbackImage,
      alt: fallbackAlt,
      zoomSrc: fallbackImage,
      useCut: true,
    },
  ];
}

export function ProductGallery({
  media,
  productName,
  fallbackImage = '',
}: {
  media: ProductMedia[];
  productName: string;
  fallbackImage?: string;
}) {
  const fromExeqra = media.some((m) => !m.video && m.src);
  const shots = useMemo(
    () => buildShots(media, fallbackImage, productName + ' jersey', fromExeqra),
    [media, fallbackImage, productName, fromExeqra],
  );
  const many = shots.length > 1;
  const galleryRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef<HTMLDialogElement>(null);
  const zoomScrollRef = useRef<HTMLDivElement>(null);
  const [zoomSrc, setZoomSrc] = useState('');
  const [zoomAlt, setZoomAlt] = useState('');
  const [zoomIn, setZoomIn] = useState(false);
  const label = initials(productName);

  const openZoom = useCallback((shot: Shot) => {
    setZoomSrc(shot.zoomSrc);
    setZoomAlt(shot.alt);
    setZoomIn(false);
    const dialog = zoomRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  useEffect(() => {
    const gallery = galleryRef.current;
    if (!gallery || !many) return;
    const thumbs = gallery.parentElement?.querySelectorAll<HTMLButtonElement>('[data-thumb]');
    if (!thumbs?.length) return;
    const onScroll = () => {
      const at = Math.round(gallery.scrollLeft / gallery.clientWidth);
      thumbs.forEach((t, i) => {
        if (i === at) t.setAttribute('aria-current', 'true');
        else t.removeAttribute('aria-current');
      });
    };
    gallery.addEventListener('scroll', onScroll, { passive: true });
    return () => gallery.removeEventListener('scroll', onScroll);
  }, [many, shots.length]);

  const scrollToThumb = (index: number) => {
    const gallery = galleryRef.current;
    if (!gallery) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    gallery.scrollTo({ left: index * gallery.clientWidth, behavior: calm ? 'auto' : 'smooth' });
  };

  return (
    <>
      <div
        ref={galleryRef}
        className={'gallery' + (many ? ' many strip' : '')}
        data-gallery={many ? '' : undefined}
        tabIndex={many ? 0 : undefined}
        role={many ? 'region' : undefined}
        aria-label={many ? 'Photos' : undefined}
      >
        {shots.map((shot, i) => (
          <button
            key={shot.src + i}
            type="button"
            className="shot"
            data-zoom={shot.zoomSrc}
            data-zoom-alt={shot.alt}
            aria-label={'Zoom photo ' + (i + 1) + ' of ' + shots.length}
            onClick={() => openZoom(shot)}
          >
            <img
              src={shot.src}
              alt={shot.alt}
              sizes={GALLERY_SIZES}
              fetchPriority={i === 0 ? 'high' : undefined}
              loading={i === 0 ? 'eager' : 'lazy'}
              decoding="async"
              data-initials={label}
              className={shot.useCut ? 'cut' : undefined}
            />
          </button>
        ))}
      </div>
      {many ? (
        <div className="thumbs strip">
          {shots.map((shot, i) => (
            <button
              key={'t' + i}
              type="button"
              data-thumb={i}
              aria-current={i === 0 ? true : undefined}
              aria-label={'Show photo ' + (i + 1)}
              onClick={() => scrollToThumb(i)}
            >
              <img src={shot.thumb} alt="" loading="lazy" decoding="async" />
            </button>
          ))}
        </div>
      ) : null}
      <dialog
        id="zoom"
        className="zoom"
        aria-label={productName + ' photo'}
        ref={zoomRef}
        onClose={() => setZoomIn(false)}
      >
        <button
          type="button"
          className="icon"
          data-close
          aria-label="Close photo"
          onClick={() => zoomRef.current?.close()}
        >
          <IconClose />
        </button>
        <div
          ref={zoomScrollRef}
          className={'zoom-scroll' + (zoomIn ? ' in' : '')}
          tabIndex={0}
          onClick={(e) => {
            const box = zoomScrollRef.current;
            if (!box) return;
            const img = box.querySelector('img');
            if (!img) return;
            const r = img.getBoundingClientRect();
            const x = (e.clientX - r.left) / r.width;
            const y = (e.clientY - r.top) / r.height;
            const next = !zoomIn;
            setZoomIn(next);
            if (next) {
              box.scrollLeft = x * box.scrollWidth - box.clientWidth / 2;
              box.scrollTop = y * box.scrollHeight - box.clientHeight / 2;
            }
          }}
        >
          <img src={zoomSrc || undefined} alt={zoomAlt || productName + ' jersey, enlarged'} />
        </div>
      </dialog>
    </>
  );
}