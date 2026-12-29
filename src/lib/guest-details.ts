import { phoneNumber } from '@/lib/auth-client';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type GuestDetails = {
  name: string;
  phone: string;
  email: string;
};

export type GuestDetailErrors = {
  name?: string;
  phone?: string;
  email?: string;
};

export function normalisedGuestPhone(phone: string) {
  const raw = phone.trim();
  if (!raw) return '';
  return phoneNumber(raw) || (!raw.startsWith('+') ? phoneNumber('+91' + raw.replace(/^0+/, '')) : '');
}

export function validateGuestDetails(input: GuestDetails): {
  values?: { name: string; phone: string; email: string };
  errors: GuestDetailErrors;
} {
  const errors: GuestDetailErrors = {};
  const name = input.name.trim();
  const phoneRaw = input.phone.trim();
  const email = input.email.trim();
  const phone = normalisedGuestPhone(phoneRaw);

  if (!name) errors.name = 'Enter your full name.';
  else if (name.length > 120) errors.name = 'Keep your name under 120 characters.';

  if (!phoneRaw) errors.phone = 'Enter your WhatsApp number.';
  else if (!phone) errors.phone = 'Enter a 10-digit mobile number, or start with + and the country code.';

  if (email && (email.length > 200 || !EMAIL.test(email))) {
    errors.email = 'Enter a valid email address, or leave this blank.';
  }

  if (Object.keys(errors).length) return { errors };
  return { values: { name, phone, email }, errors };
}
