'use client';

import { useAuth } from '@/components/providers/AuthProvider';
import { useCatalog } from '@/components/providers/CatalogProvider';
import * as analytics from '@/lib/analytics';
import {
  dealFor,
  evaluateCoupon,
  fetchPublicCoupons,
  isCode,
  normaliseCode,
  stackError,
  type CouponItem,
  type ShopCoupon,
} from '@/lib/coupons-client';
import { useReferralCode } from '@/hooks/useReferralCode';
import { priceOf } from '@/lib/format';
import { loadList, save } from '@/lib/storage';
import type { CatalogProduct } from '@/lib/types/product';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

const MAX_LINES = 20;
const MAX_QUANTITY = 10;

export type BagLine = { id: number; size: string; quantity: number };

type CartContextValue = {
  lines: BagLine[];
  codes: string[];
  count: number;
  add: (id: number, size: string, quantity?: number) => string;
  updateQty: (id: number, size: string, quantity: number) => void;
  remove: (id: number, size: string) => void;
  clear: () => void;
  addCode: (raw: string) => Promise<string>;
  removeCode: (code: string) => void;
  dealItems: () => CouponItem[];
  deal: ReturnType<typeof dealFor>;
  coupons: ShopCoupon[];
  loadCoupons: () => Promise<void>;
  productById: (id: number) => CatalogProduct | undefined;
  bagLinesWithProduct: () => { line: BagLine; product: CatalogProduct; gone: boolean }[];
};

const CartContext = createContext<CartContextValue | null>(null);

function readBag(): BagLine[] {
  return loadList('bag')
    .filter((l): l is BagLine => Boolean(l && typeof l === 'object'))
    .map((l) => l as BagLine)
    .filter((l) => Number.isInteger(l.id) && typeof l.size === 'string' && l.quantity >= 1)
    .map((l) => ({ ...l, quantity: Math.min(MAX_QUANTITY, Math.floor(l.quantity)) }));
}

function readCodes() {
  return loadList('codes').map((c) => normaliseCode(c)).filter(isCode);
}

export function CartProvider({ children }: { children: ReactNode }) {
  const { catalog } = useCatalog();
  const { signedIn, uid } = useAuth();
  const referral = useReferralCode();
  const [lines, setLines] = useState<BagLine[]>([]);
  const [codes, setCodes] = useState<string[]>([]);
  const [coupons, setCoupons] = useState<ShopCoupon[]>([]);

  useEffect(() => {
    setLines(readBag());
    setCodes(readCodes());
  }, []);

  const persistLines = useCallback((next: BagLine[]) => {
    save('bag', next);
    setLines(next);
  }, []);

  const persistCodes = useCallback((next: string[]) => {
    save('codes', next);
    setCodes(next);
  }, []);

  const productById = useCallback(
    (id: number) => catalog?.products.find((p) => p.id === id),
    [catalog],
  );

  const who = useMemo(() => ({ signedIn, userId: uid }), [signedIn, uid]);

  const dealItems = useCallback((): CouponItem[] => {
    const out: CouponItem[] = [];
    for (const l of lines) {
      const product = productById(l.id);
      if (!product) continue;
      out.push({
        id: product.id,
        productId: product.productId || 'R99-P' + String(product.id).padStart(3, '0'),
        slug: product.slug,
        category: product.category,
        size: l.size,
        price: priceOf(product, l.size),
        quantity: l.quantity,
      });
    }
    return out;
  }, [lines, productById]);

  const liveDealItems = useCallback(() => {
    return dealItems().filter((i) => {
      const p = productById(i.id);
      return p && !p.soldOut && !(p.soldOutSizes || []).includes(String(i.size ?? ''));
    });
  }, [dealItems, productById]);

  const deal = useMemo(() => {
    const next = dealFor(coupons, codes, liveDealItems(), who);
    return referral ? { ...next, referral } : next;
  }, [coupons, codes, liveDealItems, who, referral]);

  const add = useCallback(
    (id: number, size: string, quantity = 1) => {
      const same = lines.find((l) => l.id === id && l.size === size);
      let msg = '';
      let next: BagLine[];
      if (same) {
        const before = same.quantity;
        const q = Math.min(MAX_QUANTITY, same.quantity + quantity);
        next = lines.map((l) => (l.id === id && l.size === size ? { ...l, quantity: q } : l));
        if (q !== before + quantity) msg = 'You can order up to ' + MAX_QUANTITY + ' of one size. Your bag has ' + q + '.';
      } else {
        if (lines.length >= MAX_LINES) return 'Your bag is full. Order it first, or remove a jersey.';
        next = [...lines, { id, size, quantity }];
      }
      persistLines(next);
      const p = productById(id);
      if (p) analytics.addToCart(p, size, quantity, priceOf(p, size));
      return msg;
    },
    [lines, persistLines, productById],
  );

  const updateQty = useCallback(
    (id: number, size: string, quantity: number) => {
      const q = Math.min(MAX_QUANTITY, Math.max(1, quantity));
      persistLines(lines.map((l) => (l.id === id && l.size === size ? { ...l, quantity: q } : l)));
    },
    [lines, persistLines],
  );

  const remove = useCallback(
    (id: number, size: string) => {
      const was = lines.find((l) => l.id === id && l.size === size);
      const p = was ? productById(was.id) : undefined;
      if (p && was) analytics.removeFromCart(p, was.size, was.quantity, priceOf(p, was.size));
      persistLines(lines.filter((l) => !(l.id === id && l.size === size)));
    },
    [lines, persistLines, productById],
  );

  const clear = useCallback(() => {
    analytics.cartChange(
      'remove_from_cart',
      bagLinesWithProduct()
        .filter((x) => !x.gone)
        .map(({ line, product }) => ({
          product,
          size: line.size,
          quantity: line.quantity,
          price: priceOf(product, line.size),
        })),
    );
    persistLines([]);
    persistCodes([]);
  }, [persistLines, persistCodes]);

  const loadCoupons = useCallback(async () => {
    try {
      setCoupons(await fetchPublicCoupons());
    } catch {
      setCoupons([]);
    }
  }, []);

  useEffect(() => {
    if (codes.length) loadCoupons();
  }, [codes.length, loadCoupons]);

  const addCode = useCallback(
    async (raw: string) => {
      if (!signedIn) return 'Sign in to apply coupon codes.';
      const code = normaliseCode(raw);
      if (!code) return 'Enter a code.';
      if (codes.includes(code)) return code + ' is already on your bag.';
      let list = coupons;
      if (!list.length) {
        try {
          list = await fetchPublicCoupons();
          setCoupons(list);
        } catch {
          return 'We couldn’t check that code. Try again.';
        }
      }
      const coupon = list.find((c) => c.code === code);
      const clash = coupon && stackError(coupon, list.filter((c) => codes.includes(c.code)));
      const result = evaluateCoupon(coupon, liveDealItems(), Date.now(), who);
      if (!result.ok) return result.message;
      if (clash) return clash;
      persistCodes([...codes, code]);
      return '';
    },
    [signedIn, codes, coupons, liveDealItems, who, persistCodes],
  );

  const bagLinesWithProduct = useCallback(() => {
    const sizes = catalog?.store.sizes || ['S', 'M', 'L', 'XL', 'XXL'];
    return lines
      .map((line) => {
        const product = productById(line.id);
        if (!product) return null;
        const gone = Boolean(
          product.soldOut ||
            product.soldOutSizes?.includes(line.size) ||
            (product.sizes && !product.sizes.includes(line.size)),
        );
        if (![...sizes, ...(product.sizes || [])].includes(line.size)) return null;
        return { line, product, gone };
      })
      .filter((x): x is { line: BagLine; product: CatalogProduct; gone: boolean } => Boolean(x));
  }, [lines, catalog, productById]);

  const value = useMemo(
    () => ({
      lines,
      codes,
      count: lines.reduce((n, l) => n + l.quantity, 0),
      add,
      updateQty,
      remove,
      clear,
      addCode,
      removeCode: (code: string) => persistCodes(codes.filter((c) => c !== code)),
      dealItems,
      deal,
      coupons,
      loadCoupons,
      productById,
      bagLinesWithProduct,
    }),
    [
      lines,
      codes,
      add,
      updateQty,
      remove,
      clear,
      addCode,
      persistCodes,
      dealItems,
      deal,
      coupons,
      loadCoupons,
      productById,
      bagLinesWithProduct,
    ],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart requires CartProvider');
  return ctx;
}

export function exeqraId(p: CatalogProduct) {
  return p.productId || 'R99-P' + String(p.id).padStart(3, '0');
}