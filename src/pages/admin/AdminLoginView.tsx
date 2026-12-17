import { AlertCircle, CheckCircle2, Loader2, Lock } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { claimAdminAccount, fetchAdminSetupStatus } from '../../lib/api';
import {
  auth,
  googleProvider,
  signInWithEmailAndPassword,
  signInWithPopup,
} from '../../lib/firebaseClient';

interface AdminLoginViewProps {
  externalError?: string | null;
  title?: string;
  subtitle?: string;
  defaultEmail?: string;
  hideClaimNotice?: boolean;
}

export function AdminLoginView({
  externalError,
  title = 'Silv Wears Admin',
  subtitle = 'Authorized store administrators only',
  defaultEmail = 'admin@silvwears.com',
  hideClaimNotice = false,
}: AdminLoginViewProps) {
  const [email, setEmail] = useState(defaultEmail);
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState<'password' | 'google' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [canClaim, setCanClaim] = useState(false);

  useEffect(() => {
    if (hideClaimNotice) return;
    let active = true;
    fetchAdminSetupStatus()
      .then((status) => {
        if (!active) return;
        if (status.canClaim) {
          setCanClaim(true);
          if (status.defaultEmail) {
            setEmail(status.defaultEmail);
          }
        }
      })
      .catch(() => {
        // Non-blocking: standard sign-in remains available
      });
    return () => {
      active = false;
    };
  }, [hideClaimNotice]);

  const mapAuthError = (err: unknown): string => {
    const code = (err as { code?: string })?.code || '';
    if (
      code === 'auth/invalid-credential' ||
      code === 'auth/wrong-password' ||
      code === 'auth/user-not-found'
    ) {
      return 'Invalid email or password. Make sure this account exists in Firebase Authentication.';
    }
    if (code === 'auth/operation-not-allowed') {
      return 'Email/Password sign-in is not enabled yet in Firebase Console → Authentication → Sign-in method.';
    }
    if (code === 'auth/unauthorized-domain') {
      return `Add "${window.location.hostname}" in Firebase Console → Authentication → Settings → Authorized domains.`;
    }
    if (code === 'auth/too-many-requests') {
      return 'Too many failed attempts. Wait a few minutes and try again.';
    }
    if (code === 'auth/popup-closed-by-user') {
      return 'Sign-in popup was closed before completing.';
    }
    return err instanceof Error ? err.message : 'Sign-in failed.';
  };

  const handlePasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    setLoading('password');
    try {
      if (canClaim && !hideClaimNotice) {
        try {
          await claimAdminAccount(email.trim(), password);
          setCanClaim(false);
        } catch (claimErr) {
          // If already claimed/exists (409), proceed directly to sign-in
          const status = (claimErr as { status?: number })?.status;
          if (status !== 409) {
            throw claimErr;
          }
          setCanClaim(false);
        }
      }
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setLoading(null);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setLoading('google');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setLoading(null);
    }
  };

  const displayError = error || externalError;

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-md rounded-[32px] border border-[var(--line)] bg-[var(--surface)] p-7 shadow-lg">
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--ink)] text-[var(--bg)]">
            <Lock size={20} />
          </div>
          <div>
            <h1 className="font-display text-2xl font-extrabold">{title}</h1>
            <p className="text-xs text-[var(--muted)]">{subtitle}</p>
          </div>
        </div>

        {canClaim && !hideClaimNotice && !displayError && (
          <div className="mb-4 flex items-start gap-2.5 rounded-2xl border border-[#2D8A56]/40 bg-[#2D8A56]/10 p-3.5 text-sm text-[#2D8A56]">
            <CheckCircle2 size={18} className="mt-0.5 shrink-0" />
            <span>
              First-time admin setup ready: enter your password for{' '}
              <b>{email}</b> below to create the admin account and sign in
              automatically.
            </span>
          </div>
        )}

        {displayError && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2.5 rounded-2xl border border-[#D6453D]/40 bg-[#D6453D]/10 p-3.5 text-sm text-[#D6453D]"
          >
            <AlertCircle size={18} className="mt-0.5 shrink-0" />
            <span>{displayError}</span>
          </div>
        )}

        <form onSubmit={handlePasswordSubmit} className="space-y-3.5">
          <label className="block text-[13px] text-[var(--muted)]">
            Admin email
            <input
              type="email"
              required
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@silvwears.com"
              className="sw-admin-input mt-1"
            />
          </label>

          <label className="block text-[13px] text-[var(--muted)]">
            Password
            <input
              type="password"
              required
              autoComplete={canClaim ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={canClaim ? 'Choose admin password' : 'Enter password'}
              className="sw-admin-input mt-1"
            />
          </label>

          <button
            type="submit"
            disabled={loading !== null}
            className="sw-btn-primary flex w-full items-center justify-center gap-2 py-3 text-[15px]"
          >
            {loading === 'password' && <Loader2 size={16} className="animate-spin" />}
            <span>{canClaim ? 'Create Admin & Sign in' : 'Sign in'}</span>
          </button>
        </form>

        <div className="my-4 flex items-center gap-3 text-xs text-[var(--muted)]">
          <div className="h-px flex-1 bg-[var(--line)]" />
          <span>or</span>
          <div className="h-px flex-1 bg-[var(--line)]" />
        </div>

        <button
          type="button"
          disabled={loading !== null}
          onClick={handleGoogleSignIn}
          className="sw-btn-outline flex w-full items-center justify-center gap-2 py-2.5 text-[14px]"
        >
          {loading === 'google' && <Loader2 size={16} className="animate-spin" />}
          <span>Sign in with Google</span>
        </button>
      </div>
    </div>
  );
}
