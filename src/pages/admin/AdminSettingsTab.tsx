import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ImagePlus,
  KeyRound,
  Loader2,
  Save,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useState } from 'react';
import {
  adminDownloadExport,
  adminSaveKorapaySecret,
  adminSaveSettings,
  adminTestKorapayConnection,
} from '../../lib/api';
import { uploadToCloudinary } from '../../lib/cloudinary';
import {
  CATEGORIES,
  DEFAULT_AI_TONE,
  DEFAULT_WELCOME_MODAL,
  SUPPORTED_CURRENCIES,
} from '../../shared/defaults';
import type {
  AdminPaymentSecretSummary,
  BannerSlide,
  Category,
  CurrencyCode,
  StorePublicSettings,
} from '../../shared/types';
import type { AdminToastTone } from './AdminProductsTab';

interface AdminSettingsTabProps {
  settings: StorePublicSettings;
  secretSummary: AdminPaymentSecretSummary;
  onRefresh: () => Promise<void>;
  onMessage: (msg: string) => void;
  onToast?: (msg: string, tone?: AdminToastTone) => void;
}

export function AdminSettingsTab({
  settings,
  secretSummary,
  onRefresh,
  onMessage,
  onToast,
}: AdminSettingsTabProps) {
  const notify = (msg: string, tone: AdminToastTone = 'info') => {
    onMessage(msg);
    onToast?.(msg, tone);
  };
  const [storeName, setStoreName] = useState(settings.storeName);
  const [currency, setCurrency] = useState<CurrencyCode>(settings.currency);
  const [lowStockThreshold, setLowStockThreshold] = useState(
    String(settings.lowStockThreshold ?? 3)
  );
  const [whatsappEnabled, setWhatsappEnabled] = useState(settings.whatsappEnabled);
  const [whatsappNumber, setWhatsappNumber] = useState(settings.whatsappNumber);
  const [korapayEnabled, setKorapayEnabled] = useState(settings.korapayEnabled);
  const [korapayMode, setKorapayMode] = useState<'test' | 'live'>(
    settings.korapayMode
  );
  const [korapayPublicKey, setKorapayPublicKey] = useState(
    settings.korapayPublicKey || ''
  );
  const [defaultMarkupPercent, setDefaultMarkupPercent] = useState(
    String(settings.defaultMarkupPercent ?? 50)
  );
  const [aiTone, setAiTone] = useState(settings.aiTone || DEFAULT_AI_TONE);
  const [knownBrandsText, setKnownBrandsText] = useState(
    (settings.knownBrands || []).join(', ')
  );
  const [aboutBgImage, setAboutBgImage] = useState(settings.aboutBgImage || '');
  const [welcomeEnabled, setWelcomeEnabled] = useState(
    settings.welcomeModal?.enabled ?? DEFAULT_WELCOME_MODAL.enabled
  );
  const [welcomeTitle, setWelcomeTitle] = useState(
    settings.welcomeModal?.title ?? DEFAULT_WELCOME_MODAL.title
  );
  const [welcomeMessage, setWelcomeMessage] = useState(
    settings.welcomeModal?.message ?? DEFAULT_WELCOME_MODAL.message
  );
  const [welcomeButtonText, setWelcomeButtonText] = useState(
    settings.welcomeModal?.buttonText ?? DEFAULT_WELCOME_MODAL.buttonText
  );
  const [welcomeImage, setWelcomeImage] = useState(
    settings.welcomeModal?.image || ''
  );
  const [slides, setSlides] = useState<BannerSlide[]>(settings.slides);
  const [catImages, setCatImages] = useState<Partial<Record<Category, string>>>(
    settings.catImages || {}
  );

  // Encrypted Secret Key replace UI (never populated with actual secret!)
  const [replacingSecret, setReplacingSecret] = useState(!secretSummary.hasSecretKey);
  const [newSecretKey, setNewSecretKey] = useState('');
  const [savingSecret, setSavingSecret] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(
    null
  );
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [savingAll, setSavingAll] = useState(false);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);

  const handleSaveSettings = async () => {
    setSavingAll(true);
    try {
      const parsedBrands = Array.from(
        new Set(
          knownBrandsText
            .split(',')
            .map((b) => b.trim())
            .filter(Boolean)
        )
      ).slice(0, 100);

      await adminSaveSettings({
        storeName: storeName.trim() || 'Silv Wears',
        currency,
        lowStockThreshold: Math.max(0, Number(lowStockThreshold) || 3),
        defaultMarkupPercent: Math.max(0, Number(defaultMarkupPercent) || 0),
        aiTone: aiTone.trim() || DEFAULT_AI_TONE,
        knownBrands: parsedBrands,
        aboutBgImage,
        welcomeModal: {
          enabled: welcomeEnabled,
          title: welcomeTitle.trim(),
          message: welcomeMessage.trim(),
          buttonText: welcomeButtonText.trim() || 'Start shopping',
          image: welcomeImage,
        },
        whatsappEnabled,
        whatsappNumber,
        korapayEnabled,
        korapayMode,
        korapayPublicKey: korapayPublicKey.trim(),
        slides,
        catImages,
      });
      notify('Store and payment settings saved.', 'ok');
      await onRefresh();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Could not save settings.',
        'err'
      );
    } finally {
      setSavingAll(false);
    }
  };

  const handleSaveSecretKey = async () => {
    if (!newSecretKey.trim()) {
      notify('Paste your Korapay secret key (sk_test_... or sk_live_...).', 'err');
      return;
    }
    setSavingSecret(true);
    setTestResult(null);
    try {
      const res = await adminSaveKorapaySecret(newSecretKey.trim());
      setNewSecretKey('');
      setReplacingSecret(false);
      notify(
        `Korapay secret key encrypted and stored (${res.secretKeyMasked}).`,
        'ok'
      );
      await onRefresh();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Could not save secret key.',
        'err'
      );
    } finally {
      setSavingSecret(false);
    }
  };

  const handleTestConnection = async () => {
    setTestingConn(true);
    setTestResult(null);
    try {
      const res = await adminTestKorapayConnection();
      setTestResult(res);
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Connection test failed.',
      });
    } finally {
      setTestingConn(false);
    }
  };

  const copyWebhook = async () => {
    try {
      await navigator.clipboard.writeText(secretSummary.webhookUrl);
      setCopiedWebhook(true);
      window.setTimeout(() => setCopiedWebhook(false), 1800);
    } catch {
      onMessage('Copy the webhook URL from the box.');
    }
  };

  const uploadSlidePhoto = async (idx: number, file: File | undefined) => {
    if (!file) return;
    setUploadingKey(`slide-${idx}`);
    try {
      const { url } = await uploadToCloudinary(file, {
        folder: 'silvwears/products',
      });
      const next = slides.map((s, i) => (i === idx ? { ...s, img: url } : s));
      setSlides(next);
      await adminSaveSettings({ slides: next });
      notify(`Uploaded banner photo for ${slides[idx].c}.`, 'ok');
      await onRefresh();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Banner upload failed.',
        'err'
      );
    } finally {
      setUploadingKey(null);
    }
  };

  const uploadCategoryPhoto = async (cat: Category, file: File | undefined) => {
    if (!file) return;
    setUploadingKey(`cat-${cat}`);
    try {
      const { url } = await uploadToCloudinary(file, {
        folder: 'silvwears/products',
      });
      const next = { ...catImages, [cat]: url };
      setCatImages(next);
      await adminSaveSettings({ catImages: next });
      notify(`Uploaded category photo for ${cat}.`, 'ok');
      await onRefresh();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Category upload failed.',
        'err'
      );
    } finally {
      setUploadingKey(null);
    }
  };

  const uploadAboutBgPhoto = async (file: File | undefined) => {
    if (!file) return;
    setUploadingKey('about-bg');
    try {
      const { url } = await uploadToCloudinary(file, {
        folder: 'silvwears/products',
      });
      setAboutBgImage(url);
      await adminSaveSettings({ aboutBgImage: url });
      notify('Uploaded About section background photo.', 'ok');
      await onRefresh();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Background photo upload failed.',
        'err'
      );
    } finally {
      setUploadingKey(null);
    }
  };

  const removeAboutBgPhoto = async () => {
    setAboutBgImage('');
    try {
      await adminSaveSettings({ aboutBgImage: '' });
      notify('Removed About section background photo.', 'ok');
      await onRefresh();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Could not remove background photo.',
        'err'
      );
    }
  };

  const uploadWelcomeModalPhoto = async (file: File | undefined) => {
    if (!file) return;
    setUploadingKey('welcome-img');
    try {
      const { url } = await uploadToCloudinary(file, {
        folder: 'silvwears/products',
      });
      setWelcomeImage(url);
      await adminSaveSettings({
        welcomeModal: {
          enabled: welcomeEnabled,
          title: welcomeTitle.trim(),
          message: welcomeMessage.trim(),
          buttonText: welcomeButtonText.trim() || 'Start shopping',
          image: url,
        },
      });
      notify('Uploaded welcome modal photo.', 'ok');
      await onRefresh();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Welcome modal upload failed.',
        'err'
      );
    } finally {
      setUploadingKey(null);
    }
  };

  const removeWelcomeModalPhoto = async () => {
    setWelcomeImage('');
    try {
      await adminSaveSettings({
        welcomeModal: {
          enabled: welcomeEnabled,
          title: welcomeTitle.trim(),
          message: welcomeMessage.trim(),
          buttonText: welcomeButtonText.trim() || 'Start shopping',
          image: '',
        },
      });
      notify('Removed welcome modal photo.', 'ok');
      await onRefresh();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Could not remove modal photo.',
        'err'
      );
    }
  };

  const handleExport = async (
    type: 'orders' | 'customers' | 'expenses' | 'products' | 'backup'
  ) => {
    try {
      await adminDownloadExport(type);
      onMessage(`Downloaded ${type} export.`);
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Export failed.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Payments Section */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck size={22} className="text-[var(--accent)]" />
          <h3 className="font-display text-2xl font-extrabold">Payments</h3>
        </div>

        {secretSummary.usingEphemeralEncryptionKey && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-[#E0B84A]/60 bg-[#E0B84A]/15 p-3.5 text-xs">
            <AlertTriangle size={16} className="mt-0.5 shrink-0 text-[#B88B14]" />
            <span>
              <b>ENCRYPTION_KEY</b> environment variable is not set yet. Set a
              32-byte hex <code>ENCRYPTION_KEY</code> in your server environment
              variables so encrypted Korapay secret keys persist across restarts.
            </span>
          </div>
        )}

        <div className="sw-card-surface space-y-4 p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-[13px] text-[var(--muted)]">
              Store currency
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className="sw-admin-input mt-1"
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-[13px] text-[var(--muted)]">
              Korapay mode
              <select
                value={korapayMode}
                onChange={(e) =>
                  setKorapayMode(e.target.value as 'test' | 'live')
                }
                className="sw-admin-input mt-1"
              >
                <option value="test">Test mode (Sandbox)</option>
                <option value="live">Live mode (Production)</option>
              </select>
            </label>
          </div>

          <div className="space-y-2 border-y border-[var(--line)] py-3">
            <label className="flex cursor-pointer items-center justify-between text-sm">
              <span>Enable Korapay checkout (card, bank transfer, etc.)</span>
              <input
                type="checkbox"
                checked={korapayEnabled}
                onChange={(e) => setKorapayEnabled(e.target.checked)}
                className="h-4 w-4 accent-[var(--accent)]"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between text-sm">
              <span>Enable Order on WhatsApp</span>
              <input
                type="checkbox"
                checked={whatsappEnabled}
                onChange={(e) => setWhatsappEnabled(e.target.checked)}
                className="h-4 w-4 accent-[var(--accent)]"
              />
            </label>
          </div>

          <label className="block text-[13px] text-[var(--muted)]">
            WhatsApp number (digits with country code)
            <input
              inputMode="numeric"
              value={whatsappNumber}
              onChange={(e) => setWhatsappNumber(e.target.value)}
              placeholder="2348012345678"
              className="sw-admin-input mt-1"
            />
          </label>

          <label className="block text-[13px] text-[var(--muted)]">
            Korapay Public Key (stored in public config)
            <input
              value={korapayPublicKey}
              onChange={(e) => setKorapayPublicKey(e.target.value)}
              placeholder="pk_test_... or pk_live_..."
              className="sw-admin-input mt-1 font-mono text-sm"
            />
          </label>

          {/* Encrypted Secret Key Box */}
          <div className="space-y-2.5 rounded-2xl border border-[var(--line)] bg-[var(--bg)] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold">
                <KeyRound size={16} />
                <span>Korapay Secret Key (AES-256-GCM encrypted)</span>
              </div>
              {secretSummary.hasSecretKey && !replacingSecret && (
                <button
                  type="button"
                  onClick={() => setReplacingSecret(true)}
                  className="sw-btn-outline px-3 py-1 text-xs"
                >
                  Replace
                </button>
              )}
            </div>

            {secretSummary.hasSecretKey && !replacingSecret ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <code className="rounded-full bg-[var(--surface)] px-3 py-1.5 text-sm font-bold">
                  {secretSummary.secretKeyMasked || 'sk_••••'}
                </code>
                <button
                  type="button"
                  disabled={testingConn}
                  onClick={handleTestConnection}
                  className="sw-btn-primary inline-flex items-center gap-1.5 text-xs"
                >
                  {testingConn && <Loader2 size={14} className="animate-spin" />}
                  <span>Test connection</span>
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <input
                  type="password"
                  autoComplete="new-password"
                  value={newSecretKey}
                  onChange={(e) => setNewSecretKey(e.target.value)}
                  placeholder="sk_test_... or sk_live_..."
                  className="sw-admin-input bg-[var(--surface)] font-mono text-sm"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={savingSecret}
                    onClick={handleSaveSecretKey}
                    className="sw-btn-primary inline-flex items-center gap-1.5 text-xs"
                  >
                    {savingSecret && <Loader2 size={14} className="animate-spin" />}
                    <span>Encrypt &amp; Save Secret Key</span>
                  </button>
                  {secretSummary.hasSecretKey && (
                    <button
                      type="button"
                      onClick={() => {
                        setReplacingSecret(false);
                        setNewSecretKey('');
                      }}
                      className="sw-btn-outline text-xs"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </div>
            )}

            {testResult && (
              <div
                className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium ${
                  testResult.ok
                    ? 'bg-[#2E9E6B]/15 text-[#2E9E6B]'
                    : 'bg-[#D6453D]/15 text-[#D6453D]'
                }`}
              >
                {testResult.ok ? (
                  <CheckCircle2 size={15} />
                ) : (
                  <AlertTriangle size={15} />
                )}
                <span>{testResult.message}</span>
              </div>
            )}
          </div>

          {/* Webhook URL to copy into Korapay Dashboard */}
          <div className="space-y-1.5 rounded-2xl border border-[var(--line)] bg-[var(--bg)] p-3.5">
            <span className="text-xs font-bold text-[var(--muted)]">
              Webhook URL (paste into Korapay Dashboard → Settings → API / Webhooks)
            </span>
            <div className="flex items-center gap-2">
              <code className="flex-1 overflow-x-auto rounded-full bg-[var(--surface)] px-3 py-2 text-xs">
                {secretSummary.webhookUrl}
              </code>
              <button
                type="button"
                onClick={copyWebhook}
                className="sw-btn-outline inline-flex shrink-0 items-center gap-1 text-xs"
              >
                {copiedWebhook ? <Check size={14} /> : <Copy size={14} />}
                <span>{copiedWebhook ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Store Details */}
      <section className="space-y-3">
        <h3 className="font-display text-2xl font-extrabold">Store details</h3>
        <div className="sw-card-surface grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
          <label className="block text-[13px] text-[var(--muted)]">
            Store name
            <input
              value={storeName}
              onChange={(e) => setStoreName(e.target.value)}
              className="sw-admin-input mt-1"
            />
          </label>
          <label className="block text-[13px] text-[var(--muted)]">
            Low stock alert threshold
            <input
              type="number"
              min="0"
              value={lowStockThreshold}
              onChange={(e) => setLowStockThreshold(e.target.value)}
              className="sw-admin-input mt-1"
            />
          </label>
        </div>
      </section>

      {/* AI & Pricing Defaults */}
      <section className="space-y-3">
        <h3 className="font-display text-2xl font-extrabold">
          AI &amp; pricing defaults
        </h3>
        <div className="sw-card-surface space-y-3 p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-[13px] text-[var(--muted)]">
              Default markup (%)
              <input
                type="number"
                min="0"
                step="1"
                value={defaultMarkupPercent}
                onChange={(e) => setDefaultMarkupPercent(e.target.value)}
                className="sw-admin-input mt-1"
              />
            </label>

            <label className="block text-[13px] text-[var(--muted)]">
              Known brands (comma-separated)
              <input
                value={knownBrandsText}
                onChange={(e) => setKnownBrandsText(e.target.value)}
                placeholder="Zara, Nike, Adidas, Silv"
                className="sw-admin-input mt-1"
              />
            </label>
          </div>

          <label className="block text-[13px] text-[var(--muted)]">
            Store tone for AI product descriptions
            <textarea
              rows={3}
              value={aiTone}
              onChange={(e) => setAiTone(e.target.value)}
              placeholder={DEFAULT_AI_TONE}
              className="mt-1 w-full rounded-[20px] border-[1.5px] border-[var(--line)] bg-[var(--bg)] px-3.5 py-2.5 text-[14px] text-[var(--ink)]"
            />
          </label>
        </div>
      </section>

      {/* Welcome Popup Modal */}
      <section className="space-y-3">
        <h3 className="font-display text-2xl font-extrabold">
          Welcome message modal
        </h3>
        <div className="sw-card-surface space-y-3.5 p-4">
          <label className="flex cursor-pointer items-center justify-between gap-2 text-sm">
            <span>Show welcome modal overlay on every site visit</span>
            <input
              type="checkbox"
              checked={welcomeEnabled}
              onChange={(e) => setWelcomeEnabled(e.target.checked)}
              className="h-4 w-4 accent-[var(--accent)]"
            />
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-[13px] text-[var(--muted)]">
              Headline
              <input
                value={welcomeTitle}
                onChange={(e) => setWelcomeTitle(e.target.value)}
                placeholder="Welcome to Silv Wears"
                className="sw-admin-input mt-1"
              />
            </label>

            <label className="block text-[13px] text-[var(--muted)]">
              Button text
              <input
                value={welcomeButtonText}
                onChange={(e) => setWelcomeButtonText(e.target.value)}
                placeholder="Start shopping"
                className="sw-admin-input mt-1"
              />
            </label>
          </div>

          <label className="block text-[13px] text-[var(--muted)]">
            Message
            <textarea
              rows={3}
              value={welcomeMessage}
              onChange={(e) => setWelcomeMessage(e.target.value)}
              placeholder="Write a short greeting, promo note, or store update…"
              className="mt-1 w-full rounded-[20px] border-[1.5px] border-[var(--line)] bg-[var(--bg)] px-3.5 py-2.5 text-[14px] text-[var(--ink)]"
            />
          </label>

          <div className="space-y-2 border-t border-[var(--line)] pt-3">
            <span className="block text-[13px] text-[var(--muted)]">
              Modal image (optional — leave empty for text-only popup)
            </span>
            <div className="flex flex-wrap items-center gap-2.5">
              {welcomeImage ? (
                <img
                  src={welcomeImage}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="h-16 w-24 rounded-2xl border border-[var(--line)] object-cover"
                />
              ) : (
                <span className="flex h-16 w-24 items-center justify-center rounded-2xl bg-[var(--bg)] text-[11px] text-[var(--muted)]">
                  No image
                </span>
              )}
              <label className="sw-btn-outline inline-flex cursor-pointer items-center gap-1.5 text-xs">
                {uploadingKey === 'welcome-img' ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <ImagePlus size={14} />
                )}
                <span>{welcomeImage ? 'Replace image' : 'Add image'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  hidden
                  onChange={(e) => {
                    uploadWelcomeModalPhoto(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
              {welcomeImage && (
                <button
                  type="button"
                  onClick={removeWelcomeModalPhoto}
                  className="sw-btn-outline inline-flex items-center gap-1 text-xs"
                >
                  <X size={14} />
                  <span>Remove</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* About Section Background */}
      <section className="space-y-3">
        <h3 className="font-display text-2xl font-extrabold">
          About section background
        </h3>
        <div className="sw-card-surface space-y-2.5 p-4">
          <p className="m-0 text-xs text-[var(--muted)]">
            Optional photo for the &ldquo;Made to be worn&rdquo; section
            background. Leave empty to use the clean solid card background.
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            {aboutBgImage ? (
              <img
                src={aboutBgImage}
                alt=""
                referrerPolicy="no-referrer"
                className="h-16 w-24 rounded-2xl border border-[var(--line)] object-cover"
              />
            ) : (
              <span className="flex h-16 w-24 items-center justify-center rounded-2xl bg-[var(--bg)] text-[11px] text-[var(--muted)]">
                Solid card
              </span>
            )}
            <label className="sw-btn-outline inline-flex cursor-pointer items-center gap-1.5 text-xs">
              {uploadingKey === 'about-bg' ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <ImagePlus size={14} />
              )}
              <span>
                {aboutBgImage ? 'Replace background' : 'Upload background'}
              </span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                hidden
                onChange={(e) => {
                  uploadAboutBgPhoto(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
            {aboutBgImage && (
              <button
                type="button"
                onClick={removeAboutBgPhoto}
                className="sw-btn-outline inline-flex items-center gap-1 text-xs"
              >
                <X size={14} />
                <span>Use solid background</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Banner Slides */}
      <section className="space-y-3">
        <h3 className="font-display text-2xl font-extrabold">Banner slides</h3>
        {slides.map((s, idx) => (
          <div key={`${s.c}-${idx}`} className="sw-card-surface space-y-2.5 p-4">
            <b>{s.c}</b>
            <label className="block text-[13px] text-[var(--muted)]">
              Headline
              <input
                value={s.t}
                onChange={(e) =>
                  setSlides((prev) =>
                    prev.map((x, i) => (i === idx ? { ...x, t: e.target.value } : x))
                  )
                }
                className="sw-admin-input mt-1"
              />
            </label>
            <label className="block text-[13px] text-[var(--muted)]">
              Subtitle
              <input
                value={s.d}
                onChange={(e) =>
                  setSlides((prev) =>
                    prev.map((x, i) => (i === idx ? { ...x, d: e.target.value } : x))
                  )
                }
                className="sw-admin-input mt-1"
              />
            </label>
            <div className="flex flex-wrap items-center gap-2.5">
              {s.img ? (
                <img
                  src={s.img}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="h-16 w-16 rounded-2xl object-cover"
                />
              ) : (
                <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--bg)] text-[11px] text-[var(--muted)]">
                  No photo
                </span>
              )}
              <label className="sw-btn-outline inline-flex cursor-pointer items-center gap-1.5 text-xs">
                {uploadingKey === `slide-${idx}` ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <ImagePlus size={14} />
                )}
                <span>{s.img ? 'Replace photo' : 'Add photo'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  hidden
                  onChange={(e) => {
                    uploadSlidePhoto(idx, e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
              {s.img && (
                <button
                  type="button"
                  onClick={() =>
                    setSlides((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, img: '' } : x))
                    )
                  }
                  className="sw-btn-outline inline-flex items-center gap-1 text-xs"
                >
                  <X size={14} />
                  <span>Remove</span>
                </button>
              )}
            </div>
          </div>
        ))}
      </section>

      {/* Category Photos */}
      <section className="space-y-3">
        <h3 className="font-display text-2xl font-extrabold">Category photos</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {CATEGORIES.map((cat) => (
            <div key={cat} className="sw-card-surface space-y-2.5 p-4">
              <b>{cat}</b>
              <div className="flex flex-wrap items-center gap-2.5">
                {catImages[cat] ? (
                  <img
                    src={catImages[cat]}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="h-16 w-16 rounded-2xl object-cover"
                  />
                ) : (
                  <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--bg)] text-[11px] text-[var(--muted)]">
                    No photo
                  </span>
                )}
                <label className="sw-btn-outline inline-flex cursor-pointer items-center gap-1.5 text-xs">
                  {uploadingKey === `cat-${cat}` ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <ImagePlus size={14} />
                  )}
                  <span>{catImages[cat] ? 'Replace' : 'Add photo'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    hidden
                    onChange={(e) => {
                      uploadCategoryPhoto(cat, e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>
                {catImages[cat] && (
                  <button
                    type="button"
                    onClick={() =>
                      setCatImages((prev) => {
                        const copy = { ...prev };
                        delete copy[cat];
                        return copy;
                      })
                    }
                    className="sw-btn-outline text-xs"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="sticky bottom-4 z-10">
        <button
          type="button"
          disabled={savingAll}
          onClick={handleSaveSettings}
          className="sw-btn-primary flex w-full items-center justify-center gap-2 py-3.5 text-[15px] shadow-lg"
        >
          {savingAll ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
          <span>{savingAll ? 'Saving settings…' : 'Save all settings'}</span>
        </button>
      </div>

      {/* Exports & Backup */}
      <section className="space-y-3">
        <h3 className="font-display text-2xl font-extrabold">
          Export and backup
        </h3>
        <div className="sw-card-surface grid grid-cols-1 gap-2 p-4 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => handleExport('orders')}
            className="sw-btn-outline inline-flex items-center justify-center gap-1.5"
          >
            <Download size={15} />
            <span>Orders (CSV)</span>
          </button>
          <button
            type="button"
            onClick={() => handleExport('customers')}
            className="sw-btn-outline inline-flex items-center justify-center gap-1.5"
          >
            <Download size={15} />
            <span>Customers (CSV)</span>
          </button>
          <button
            type="button"
            onClick={() => handleExport('expenses')}
            className="sw-btn-outline inline-flex items-center justify-center gap-1.5"
          >
            <Download size={15} />
            <span>Expenses (CSV)</span>
          </button>
          <button
            type="button"
            onClick={() => handleExport('products')}
            className="sw-btn-outline inline-flex items-center justify-center gap-1.5"
          >
            <Download size={15} />
            <span>Products &amp; stock (CSV)</span>
          </button>
          <button
            type="button"
            onClick={() => handleExport('backup')}
            className="sw-btn-primary inline-flex items-center justify-center gap-1.5 sm:col-span-2"
          >
            <Download size={15} />
            <span>Full backup (JSON)</span>
          </button>
        </div>
      </section>
    </div>
  );
}
