import { RefreshCw, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { applySwUpdate, subscribeSwUpdate } from '../lib/pwa';

export function PWAUpdateBanner() {
  const [updateReady, setUpdateReady] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    return subscribeSwUpdate((ready) => {
      setUpdateReady(ready);
      if (ready) setDismissed(false);
    });
  }, []);

  if (!updateReady || dismissed) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed right-3 bottom-[calc(env(safe-area-inset-bottom,0px)+14px)] left-3 z-[110] mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl border border-[#2F3443] bg-[#141720]/95 px-4 py-3 text-sm text-[#F4F2ED] shadow-2xl backdrop-blur-md"
    >
      <div className="min-w-0">
        <p className="font-semibold text-[#F4F2ED]">Update ready</p>
        <p className="text-xs text-[#9AA0B2]">
          Refresh to load the latest version.
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={applySwUpdate}
          className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl bg-[#D8B467] px-3 py-1.5 text-xs font-bold text-[#0F1117]"
        >
          <RefreshCw size={13} />
          <span>Refresh</span>
        </button>
        <button
          type="button"
          aria-label="Dismiss update notice"
          onClick={() => setDismissed(true)}
          className="grid h-8 w-8 cursor-pointer place-items-center rounded-lg border border-[#2A2D37] bg-transparent text-[#9AA0B2]"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  );
}
