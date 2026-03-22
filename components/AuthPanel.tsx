'use client';

import { useState } from 'react';
import { db } from '@/lib/db';

export function AuthPanel() {
  const { isLoading, user, error } = db.useAuth();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  async function signOut() {
    setLocalError(null);
    await db.auth.signOut();
    setCodeSent(false);
    setCode('');
  }

  async function sendCode() {
    setLocalError(null);
    if (!email.trim()) {
      setLocalError('Enter your email.');
      return;
    }
    setBusy(true);
    try {
      await db.auth.sendMagicCode({ email: email.trim() });
      setCodeSent(true);
    } catch (e) {
      setLocalError(e instanceof Error ? e.message : 'Could not send code.');
    } finally {
      setBusy(false);
    }
  }

  async function verifyCode() {
    setLocalError(null);
    if (!code.trim()) {
      setLocalError('Enter the code from your email.');
      return;
    }
    setBusy(true);
    try {
      await db.auth.signInWithMagicCode({ email: email.trim(), code: code.trim() });
      setCode('');
      setCodeSent(false);
    } catch (e) {
      setLocalError(e instanceof Error ? e.message : 'Invalid code.');
    } finally {
      setBusy(false);
    }
  }

  if (isLoading) {
    return (
      <div className="site-header__auth">
        <span className="site-header__email">Loading…</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="site-header__auth">
        <span className="auth-error">{error.message}</span>
      </div>
    );
  }

  if (user) {
    return (
      <div className="site-header__auth">
        <span className="site-header__email" title={user.email ?? user.id}>
          {user.email ?? user.id}
        </span>
        <button type="button" className="btn-ghost" onClick={signOut}>
          Sign out
        </button>
      </div>
    );
  }

  return (
    <div className="site-header__auth">
      <div className="auth-inline">
        <input
          type="email"
          name="email"
          autoComplete="email"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={busy}
        />
        {!codeSent ? (
          <button type="button" className="btn-primary" onClick={sendCode} disabled={busy}>
            {busy ? '…' : 'Send code'}
          </button>
        ) : (
          <>
            <input
              type="text"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="Code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              disabled={busy}
            />
            <button type="button" className="btn-primary" onClick={verifyCode} disabled={busy}>
              {busy ? '…' : 'Sign in'}
            </button>
          </>
        )}
        {localError ? <span className="auth-error">{localError}</span> : null}
      </div>
    </div>
  );
}
