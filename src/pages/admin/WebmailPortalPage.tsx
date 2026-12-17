import {
  AlertTriangle,
  ExternalLink,
  Loader2,
  LogOut,
  Monitor,
  Smartphone,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { BrandMark } from '../../components/BrandMark';
import { PWAInstallButton } from '../../components/PWAInstallButton';
import {
  auth,
  onAuthStateChanged,
  signOut,
  type User,
} from '../../lib/firebaseClient';
import { fetchMailSession, type MailSessionInfo } from '../../lib/mailApi';
import { PUBLIC_ORIGIN, SUPPORT_EMAIL } from '../../shared/domains';
import { AdminLoginView } from './AdminLoginView';
import type { AdminToastTone } from './AdminProductsTab';
import { WebmailView } from './WebmailView';

interface WebmailToast {
  id: number;
  text: string;
  tone: AdminToastTone;
}

export function WebmailPortalPage() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [mailSession, setMailSession] = useState<MailSessionInfo | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<WebmailToast[]>([]);
  const [layoutMode, setLayoutMode] = useState<'mobile' | 'desktop'>(() => {
    try {
      const saved = localStorage.getItem('sw_mail_layout');
      if (saved === 'mobile' || saved === 'desktop') return saved;
    } catch {
      // ignore
    }
    return typeof window !== 'undefined' && window.innerWidth >= 900
      ? 'desktop'
      : 'mobile';
  });

  const showToast = useCallback(
    (text: string, tone: AdminToastTone = 'info') => {
      const id = Date.now() + Math.floor(Math.random() * 10000);
      setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  const toggleLayoutMode = () => {
    const next = layoutMode === 'desktop' ? 'mobile' : 'desktop';
    setLayoutMode(next);
    try {
      localStorage.setItem('sw_mail_layout', next);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    document.title = 'Silv Wears Mail';
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setMailSession(null);
        setAuthReady(true);
        return;
      }
      setAuthError(null);
      try {
        const me = await fetchMailSession();
        setMailSession(me);
        setAuthReady(true);
      } catch (err) {
        setMailSession(null);
        setAuthError(
          err instanceof Error
            ? err.message
            : 'This email is not authorized for Silv Wears Mail.'
        );
        await signOut(auth).catch(() => {});
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, []);

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center gap-2 bg-[#0B0D13] text-[#9AA0B2]">
        <Loader2 size={20} className="animate-spin text-[#D8B467]" />
        <span className="text-sm">Verifying webmail session…</span>
      </div>
    );
  }

  if (!firebaseUser || !mailSession) {
    return (
      <div className="min-h-screen bg-[#0B0D13] text-[#F4F2ED]">
        <AdminLoginView
          externalError={authError}
          title="Silv Wears Mail"
          subtitle="Authorized owners & invited team members"
          defaultEmail={SUPPORT_EMAIL}
          hideClaimNotice
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen max-w-full overflow-x-clip bg-[#0B0D13] text-[#F4F2ED]">
      {/* Sticky Dark Luxury Header */}
      <header className="sticky top-0 z-30 border-b border-[#222634] bg-[#10131C]/95 px-3 py-2.5 pt-[calc(env(safe-area-inset-top,0px)+10px)] backdrop-blur-md sm:px-5">
        <div
          className={`mx-auto flex items-center justify-between gap-2 ${
            layoutMode === 'desktop' ? 'max-w-7xl' : 'max-w-lg'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <BrandMark className="h-9 w-9" />
            <div className="min-w-0">
              <h1 className="m-0 truncate font-display text-base font-extrabold text-[#F4F2ED]">
                Silv Wears Mail
              </h1>
              <p className="truncate text-[11px] text-[#8E95A8]">
                {mailSession.email} · {mailSession.isOwner ? 'Owner' : 'Team'}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={toggleLayoutMode}
              title={`Switch to ${layoutMode === 'desktop' ? 'mobile' : 'desktop'} layout`}
              aria-label="Toggle layout view"
              className="inline-flex min-h-[38px] cursor-pointer items-center gap-1 rounded-xl border border-[#282D3B] bg-[#141822] px-2.5 py-1.5 text-xs font-semibold text-[#E5E2DC] hover:border-[#D8B467]"
            >
              {layoutMode === 'desktop' ? (
                <Monitor size={14} />
              ) : (
                <Smartphone size={14} />
              )}
              <span className="hidden sm:inline">
                {layoutMode === 'desktop' ? 'Desktop' : 'Mobile'}
              </span>
            </button>

            <PWAInstallButton appName="Silv Wears Mail" variant="pill" />

            <a
              href={PUBLIC_ORIGIN}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden min-h-[38px] items-center gap-1 rounded-xl border border-[#282D3B] bg-[#141822] px-2.5 py-1.5 text-xs font-semibold text-[#E5E2DC] no-underline hover:border-[#D8B467] sm:inline-flex"
            >
              <span>Store</span>
              <ExternalLink size={12} />
            </a>

            <button
              type="button"
              onClick={() => signOut(auth)}
              aria-label="Sign out"
              className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl border border-[#282D3B] bg-[#181C27] px-3 py-1.5 text-xs font-bold text-[#F4F2ED] hover:border-[#D8B467]"
            >
              <LogOut size={13} />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <main
        className={`mx-auto px-3 py-4 pb-[calc(env(safe-area-inset-bottom,0px)+28px)] sm:px-5 ${
          layoutMode === 'desktop' ? 'max-w-7xl' : 'max-w-lg'
        }`}
      >
        {!mailSession && (
          <div className="flex items-center gap-2 rounded-xl border border-[#D6453D]/40 p-4 text-xs text-[#F2766B]">
            <AlertTriangle size={16} />
            <span>Session unavailable.</span>
          </div>
        )}
        <WebmailView layoutMode={layoutMode} onToast={showToast} />
      </main>

      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="pointer-events-none fixed right-0 bottom-[calc(env(safe-area-inset-bottom,0px)+16px)] left-0 z-[120] grid justify-items-center gap-2 px-4"
        >
          {toasts.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() =>
                setToasts((prev) => prev.filter((item) => item.id !== t.id))
              }
              className={`pointer-events-auto sw-toast ${
                t.tone === 'ok' ? 'ok' : t.tone === 'err' ? 'err' : ''
              }`}
            >
              {t.text}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
