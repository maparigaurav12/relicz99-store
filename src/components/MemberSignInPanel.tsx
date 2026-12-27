'use client';

import { GoogleMark } from '@/components/GoogleMark';
import {
  authProblem,
  completeEmailSignIn,
  fullPhone,
  isEmailSignInLink,
  phoneNumber,
  sendPhoneCode,
  sendSignInEmail,
  showPhone,
  signInWithGoogle,
  storedSignInEmail,
} from '@/lib/auth-client';
import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

type MemberSignInPanelProps = {
  idPrefix: 'in' | 'adm';
  titleTag: 'h1' | 'h2' | 'h3';
  kicker: string;
  title: string;
  lead: string;
  cardTitle?: string;
  className?: string;
  onSignedIn?: () => void;
  extraWhy?: ReactNode;
};

export function MemberSignInPanel({
  idPrefix,
  titleTag,
  kicker,
  title,
  lead,
  cardTitle = 'Welcome',
  className = 'signin hub-signin',
  onSignedIn,
  extraWhy,
}: MemberSignInPanelProps) {
  const Title = titleTag;
  const CardTitle = cardTitle.startsWith('Welcome') ? (titleTag === 'h1' ? 'h2' : 'h3') : 'h3';
  const emailId = `${idPrefix}-email`;
  const phoneId = `${idPrefix}-phone`;
  const codeId = idPrefix === 'adm' ? 'adm-sms-code' : 'in-code';

  const [way, setWay] = useState<'email' | 'phone'>('email');
  const [googleError, setGoogleError] = useState('');
  const [emailError, setEmailError] = useState('');
  const [phoneError, setPhoneError] = useState('');
  const [codeError, setCodeError] = useState('');
  const [codeSay, setCodeSay] = useState('');
  const [linkSent, setLinkSent] = useState(false);
  const [sentTo, setSentTo] = useState('');
  const [emailFormHidden, setEmailFormHidden] = useState(false);
  const [phoneFormHidden, setPhoneFormHidden] = useState(false);
  const [codeFormHidden, setCodeFormHidden] = useState(true);
  const [codeTo, setCodeTo] = useState('');
  const [finishing, setFinishing] = useState(false);
  const [emailHelp, setEmailHelp] = useState('We’ll email you a link that signs you in. No password needed.');
  const [emailBtn, setEmailBtn] = useState('Email me a link');
  const robotRef = useRef<HTMLDivElement>(null);
  const confirmRef = useRef<((code: string) => Promise<unknown>) | null>(null);
  const [resendLeft, setResendLeft] = useState(0);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        if (await isEmailSignInLink()) {
          const stored = storedSignInEmail();
          if (stored) {
            await completeEmailSignIn(stored);
            onSignedIn?.();
          } else {
            if (alive) {
              setFinishing(true);
              setEmailHelp('Enter the email you asked for the link with, and you’re in.');
              setEmailBtn('Finish signing in');
            }
          }
        }
      } catch (e) {
        if (alive) setEmailError(authProblem(e as { code?: string }));
      }
    })();
    return () => {
      alive = false;
    };
  }, [onSignedIn]);

  useEffect(() => {
    if (resendLeft <= 0) return;
    const t = setInterval(() => setResendLeft((n) => Math.max(0, n - 1)), 1000);
    return () => clearInterval(t);
  }, [resendLeft]);

  const onGoogle = async () => {
    setGoogleError('');
    try {
      await signInWithGoogle();
      onSignedIn?.();
    } catch (e) {
      setGoogleError(authProblem(e as { code?: string }));
    }
  };

  const onEmail = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const email = (e.currentTarget.elements.namedItem('email') as HTMLInputElement).value.trim();
    if (!EMAIL_RE.test(email)) {
      setEmailError('Enter your email address, such as name@example.com.');
      return;
    }
    setEmailError('');
    try {
      if (finishing) {
        await completeEmailSignIn(email);
        setFinishing(false);
        setEmailHelp('We’ll email you a link that signs you in. No password needed.');
        setEmailBtn('Email me a link');
        onSignedIn?.();
        return;
      }
      await sendSignInEmail(email);
      setSentTo(email);
      setLinkSent(true);
      setEmailFormHidden(true);
    } catch (err) {
      setEmailError(authProblem(err as { code?: string }));
    }
  };

  const onPhone = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const raw = (e.currentTarget.elements.namedItem('phone') as HTMLInputElement).value;
    const number = phoneNumber(raw);
    if (!number) {
      setPhoneError('Enter a 10-digit mobile number.');
      return;
    }
    setPhoneError('');
    if (!robotRef.current) return;
    try {
      confirmRef.current = await sendPhoneCode(number, robotRef.current);
      setCodeTo(fullPhone(number));
      setPhoneFormHidden(true);
      setCodeFormHidden(false);
      setResendLeft(30);
    } catch (err) {
      setPhoneError(authProblem(err as { code?: string }));
    }
  };

  const onCode = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const code = (e.currentTarget.elements.namedItem('code') as HTMLInputElement).value.replace(/\s/g, '');
    if (!/^\d{6}$/.test(code)) {
      setCodeError('Enter the 6-digit code.');
      return;
    }
    setCodeError('');
    setCodeSay('');
    try {
      await confirmRef.current?.(code);
      onSignedIn?.();
    } catch (err) {
      setCodeError(authProblem(err as { code?: string }));
    }
  };

  return (
    <div className={className}>
      <div className="signin-why">
        <p className="hub-kicker">{kicker}</p>
        <Title className="big" tabIndex={-1}>
          {title}
        </Title>
        <p>{lead}</p>
        {extraWhy}
        <p role="status" data-say="out" />
      </div>
      <div className="signin-ways hub-card">
        <CardTitle className="hub-card-title">{cardTitle}</CardTitle>
        <button type="button" className="btn btn-line btn-full" data-google onClick={onGoogle}>
          <GoogleMark />
          <span data-label>Continue with Google</span>
        </button>
        <p className="error" role="alert" data-say="google">
          {googleError}
        </p>
        <div className="pick-tabs" role="group" aria-label="Or sign in with">
          <button type="button" data-way="email" aria-pressed={way === 'email'} onClick={() => setWay('email')}>
            Email link
          </button>
          <button type="button" data-way="phone" aria-pressed={way === 'phone'} onClick={() => setWay('phone')}>
            Phone
          </button>
        </div>
        <div data-way-panel="email" hidden={way !== 'email'}>
          <form data-email-form noValidate hidden={emailFormHidden} onSubmit={onEmail}>
            <p data-email-help>{emailHelp}</p>
            <div className="field">
              <label htmlFor={emailId}>Email</label>
              <input
                id={emailId}
                name="email"
                aria-describedby={`${emailId}-error`}
                type="email"
                autoComplete="email"
                inputMode="email"
                maxLength={254}
              />
              <p className="error" id={`${emailId}-error`} data-error="email" role="alert">
                {emailError}
              </p>
            </div>
            <button className="btn btn-gold btn-full">{emailBtn}</button>
          </form>
          <div className="signin-sent" data-link-sent tabIndex={-1} hidden={!linkSent}>
            <p>
              <strong>Check your email.</strong> We sent a sign-in link to <span data-sent-to>{sentTo}</span>. Open it on
              this device. If you don’t see it, look in spam.
            </p>
            <button
              type="button"
              className="link"
              data-link-again
              onClick={() => {
                setLinkSent(false);
                setEmailFormHidden(false);
              }}
            >
              Use another email or send again
            </button>
          </div>
        </div>
        <div data-way-panel="phone" hidden={way !== 'phone'}>
          <form data-phone-form noValidate hidden={phoneFormHidden} onSubmit={onPhone}>
            <p>We’ll text you a 6-digit code. Your operator’s SMS charges may apply.</p>
            <div className="field">
              <label htmlFor={phoneId}>Mobile number</label>
              <div className="with-prefix">
                <span data-prefix>+91</span>
                <input
                  id={phoneId}
                  name="phone"
                  aria-describedby={`${phoneId}-error`}
                  type="tel"
                  autoComplete="tel"
                  maxLength={20}
                  onBlur={(e) => {
                    const v = phoneNumber(e.target.value);
                    if (v) e.target.value = showPhone(v);
                  }}
                />
              </div>
              <p className="error" id={`${phoneId}-error`} data-error="phone" role="alert">
                {phoneError}
              </p>
            </div>
            <button className="btn btn-gold btn-full">Text me a code</button>
          </form>
          <form data-code-form noValidate hidden={codeFormHidden} onSubmit={onCode}>
            <p>
              Enter the code we sent to <strong data-code-to>{codeTo}</strong>.
            </p>
            <div className="field">
              <label htmlFor={codeId}>6-digit code</label>
              <input
                id={codeId}
                name="code"
                aria-describedby={`${codeId}-error`}
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={7}
              />
              <p className="error" id={`${codeId}-error`} data-error="code" role="alert">
                {codeError}
              </p>
            </div>
            <p className="error" role="alert" data-say="code">
              {codeSay}
            </p>
            <button className="btn btn-gold btn-full">Sign in</button>
            <div className="signin-more">
              <button type="button" className="link" data-code-again disabled={resendLeft > 0}>
                {resendLeft > 0 ? `Send again in ${resendLeft}s` : 'Send again'}
              </button>
              <button
                type="button"
                className="link"
                data-code-back
                onClick={() => {
                  setCodeFormHidden(true);
                  setPhoneFormHidden(false);
                }}
              >
                Use another number
              </button>
            </div>
          </form>
          <div data-robot-check ref={robotRef} />
        </div>
        <p className="fine">
          Sign-in is run by Google’s Firebase. <Link href="/help/#privacy">How we use your details</Link>
        </p>
      </div>
    </div>
  );
}