import { storeConfig } from '@/lib/store-config';

export type OrderFieldErrors = {
  size?: string;
  quantity?: string;
  pincode?: string;
};

export function readOrderFields(
  size: string,
  quantityRaw: string,
  pincode: string,
  maxQuantity = storeConfig.maxQuantity,
): { errors: OrderFieldErrors; quantity: number } {
  const errors: OrderFieldErrors = {};
  if (!size) errors.size = 'Select a size to continue.';
  const raw = quantityRaw.trim();
  const quantity = Number(raw);
  if (!raw || !Number.isInteger(quantity) || quantity < 1 || quantity > maxQuantity) {
    errors.quantity = 'Enter a quantity from 1 to ' + maxQuantity + '.';
  }
  if (pincode && !/^[1-9]\d{5}$/.test(pincode)) {
    errors.pincode = 'Enter a 6-digit PIN code, or leave it empty.';
  }
  return { errors, quantity };
}

export function addedToBagMessage(size: string, quantity: number, problem?: string) {
  if (problem) return problem;
  return (
    'Added to your bag: size ' + size + (quantity > 1 ? ', ' + quantity + ' jerseys' : '') + '.'
  );
}