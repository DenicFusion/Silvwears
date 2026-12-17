import { Download, PlusSquare, Share, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  hasNativeInstallPrompt,
  isIosSafariBrowser,
  isStandaloneMode,
  promptNativeInstall,
  subscribeInstallState,
} from '../lib/pwa';

interface PWAInstallButtonProps {
  appName?: string;
  variant?: 'topbar' | 'menu' | 'pill';
  onAfterAction?: () => void;
}

export function PWAInstallButton({
  appName = 'Silv Wears',
  variant = 'topbar',
  onAfterAction,
}: PWAInstallButtonProps) {
  const [standalone, setStandalone] = useState(() => isStandaloneMode());
  const [canPrompt, setCanPrompt] = useState(() => hasNativeInstallPrompt());
  const [showInstructions, setShowInstructions] = useState(false);

  const isIos = isIosSafariBrowser();

  useEffect(() => {
    setStandalone(isStandaloneMode());
    const unsub = subscribeInstallState(() => {
      setStandalone(isStandaloneMode());
      setCanPrompt(hasNativeInstallPrompt());
    });
    const mq = window.matchMedia?.('(display-mode: standalone)');
    const onMqChange = () => setStandalone(isStandaloneMode());
    mq?.addEventListener?.('change', onMqChange);
    return () => {
      unsub();
      mq?.removeEventListener?.('change', onMqChange);
    };
  }, []);

  if (standalone) {
    return null;
  }

  const handleInstallClick = async () => {
    if (canPrompt) {
      const outcome = await promptNativeInstall();
      if (outcome !== 'unavailable') {
        onAfterAction?.();
        return;
      }
    }
    setShowInstructions(true);
  };

  return (
    <>
      {variant === 'menu' ? (
        <button
          type="button"
          onClick={handleInstallClick}
          className="mt-3 flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-[14px] border border-[var(--line)] bg-[var(--bg)] px-4 py-3 text-sm font-bold text-[var(--ink)] transition hover:border-[var(--accent)]"
        >
          <Download size={16} />
          <span>Install {appName} App</span>
        </button>
      ) : variant === 'pill' ? (
        <button
          type="button"
          onClick={handleInstallClick}
          className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--accent)]"
        >
          <Download size={13} />
          <span>Install App</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleInstallClick}
          aria-label={`Install ${appName}`}
          className="sw-admx"
        >
          <Download size={13} />
          <span className="hidden sm:inline">Install</span>
        </button>
      )}

      {showInstructions && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Install ${appName}`}
          className="fixed inset-0 z-[120] flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center"
          onClick={() => setShowInstructions(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-[#2A2D37] bg-[#13151B] p-5 text-[#F4F2ED] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="font-display text-lg font-extrabold text-[#F4F2ED]">
                Install {appName}
              </h2>
              <button
                type="button"
                aria-label="Close install instructions"
                onClick={() => setShowInstructions(false)}
                className="grid h-9 w-9 cursor-pointer place-items-center rounded-full border border-[#2A2D37] bg-transparent text-[#F4F2ED]"
              >
                <X size={16} />
              </button>
            </div>

            {isIos ? (
              <ol className="space-y-3 text-sm text-[#B7BAC6]">
                <li className="flex items-start gap-2.5">
                  <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#D8B467]/15 text-xs font-bold text-[#D8B467]">
                    1
                  </span>
                  <span>
                    Tap the <b className="inline-flex items-center gap-1 text-[#F4F2ED]">Share <Share size={14} className="inline" /></b> button at the bottom of Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#D8B467]/15 text-xs font-bold text-[#D8B467]">
                    2
                  </span>
                  <span>
                    Scroll down and tap{' '}
                    <b className="inline-flex items-center gap-1 text-[#F4F2ED]">
                      Add to Home Screen <PlusSquare size={14} className="inline" />
                    </b>
                    .
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#D8B467]/15 text-xs font-bold text-[#D8B467]">
                    3
                  </span>
                  <span>
                    Tap <b className="text-[#F4F2ED]">Add</b> in the top-right corner to launch as a standalone app.
                  </span>
                </li>
              </ol>
            ) : (
              <p className="text-sm leading-relaxed text-[#B7BAC6]">
                Open your browser menu (<b className="text-[#F4F2ED]">⋮</b> or{' '}
                <b className="text-[#F4F2ED]">Share</b>) and choose{' '}
                <b className="text-[#F4F2ED]">Install app</b> or{' '}
                <b className="text-[#F4F2ED]">Add to Home screen</b> to install{' '}
                {appName}.
              </p>
            )}

            <button
              type="button"
              onClick={() => setShowInstructions(false)}
              className="mt-5 min-h-[44px] w-full cursor-pointer rounded-xl bg-[#D8B467] px-4 py-2.5 text-sm font-bold text-[#0F1117]"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
