import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  adminAddCategory,
  adminDeleteCategory,
  adminDownloadExport,
  adminRenameCategory,
  adminSaveKorapaySecret,
  adminSaveSettings,
  adminTestKorapayConnection,
} from '../../lib/api';
import { uploadToCloudinary } from '../../lib/cloudinary';
import {
  DEFAULT_AI_TONE,
  DEFAULT_CATEGORIES,
  DEFAULT_DELIVERY_NOTE,
  DEFAULT_ITEM_REQUEST,
  DEFAULT_MAP_URL,
  DEFAULT_SOCIAL_LINKS,
  DEFAULT_STORE_ADDRESS,
  DEFAULT_WELCOME_MODAL,
  SUPPORTED_CURRENCIES,
} from '../../shared/defaults';
import {
  safeHttpUrl,
  sanitizeCategoryName,
  sanitizeDigits,
  type AdminPaymentSecretSummary,
  type BannerSlide,
  type Category,
  type CurrencyCode,
  type StorePublicSettings,
} from '../../shared/types';
import type { AdminToastTone } from './AdminProductsTab';

interface AdminSettingsTabProps {
  settings: StorePublicSettings;
  secretSummary: AdminPaymentSecretSummary;
  onRefresh: () => Promise<void>;
  onMessage: (msg: string) => void;
  onToast?: (text: string, tone?: AdminToastTone) => void;
  onOpenApiKeys?: () => void;
}

export function AdminSettingsTab({
  settings,
  secretSummary,
  onRefresh,
  onMessage,
  onToast,
  onOpenApiKeys,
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
  const [storeAddress, setStoreAddress] = useState(
    settings.storeAddress ?? DEFAULT_STORE_ADDRESS
  );
  const [deliveryNote, setDeliveryNote] = useState(
    settings.deliveryNote ?? DEFAULT_DELIVERY_NOTE
  );
  const [mapUrl, setMapUrl] = useState(settings.mapUrl ?? DEFAULT_MAP_URL);
  const [showMapLink, setShowMapLink] = useState(settings.showMapLink ?? true);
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

  // Social links
  const [facebook, setFacebook] = useState(
    settings.social?.facebook ?? DEFAULT_SOCIAL_LINKS.facebook ?? ''
  );
  const [instagram, setInstagram] = useState(
    settings.social?.instagram ?? DEFAULT_SOCIAL_LINKS.instagram ?? ''
  );
  const [tiktok, setTiktok] = useState(
    settings.social?.tiktok ?? DEFAULT_SOCIAL_LINKS.tiktok ?? ''
  );
  const [xUrl, setXUrl] = useState(
    settings.social?.x ?? DEFAULT_SOCIAL_LINKS.x ?? ''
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
  const [reqEnabled, setReqEnabled] = useState(
    settings.itemRequest?.enabled ?? DEFAULT_ITEM_REQUEST.enabled
  );
  const [reqTitle, setReqTitle] = useState(
    settings.itemRequest?.title ?? DEFAULT_ITEM_REQUEST.title
  );
  const [reqMessage, setReqMessage] = useState(
    settings.itemRequest?.message ?? DEFAULT_ITEM_REQUEST.message
  );
  const [reqButtonText, setReqButtonText] = useState(
    settings.itemRequest?.buttonText ?? DEFAULT_ITEM_REQUEST.buttonText
  );
  const [reqPrefillMessage, setReqPrefillMessage] = useState(
    settings.itemRequest?.prefillMessage ?? DEFAULT_ITEM_REQUEST.prefillMessage
  );
  const [categories, setCategories] = useState<string[]>(
    settings.categories?.length ? settings.categories : DEFAULT_CATEGORIES
  );
  const [newCategoryName, setNewCategoryName] = useState('');
  const [renameDrafts, setRenameDrafts] = useState<Record<string, string>>({});
  const [catBusy, setCatBusy] = useState<string | null>(null);
  const [slides, setSlides] = useState<BannerSlide[]>(settings.slides);
  const [catImages, setCatImages] = useState<Record<string, string>>(
    settings.catImages || {}
  );

  useEffect(() => {
    setCategories(
      settings.categories?.length ? settings.categories : DEFAULT_CATEGORIES
    );
    setSlides(settings.slides);
    setCatImages(settings.catImages || {});
  }, [settings.categories, settings.slides, settings.catImages]);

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

  const handleAddCategory = async () => {
    const clean = sanitizeCategoryName(newCategoryName);
    if (!clean) {
      notify('Enter a valid category name (no quotes or angle brackets).', 'err');
      return;
    }
    setCatBusy('__add__');
    try {
      const res = await adminAddCategory(clean);
      setCategories(res.categories);
      setNewCategoryName('');
      notify(`Added category "${res.category}".`, 'ok');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not add category.', 'err');
    } finally {
      setCatBusy(null);
    }
  };

  const handleRenameCategory = async (oldName: string) => {
    const rawNew = renameDrafts[oldName] ?? oldName;
    const cleanNew = sanitizeCategoryName(rawNew);
    if (!cleanNew || cleanNew === oldName) return;
    setCatBusy(oldName);
    try {
      const res = await adminRenameCategory(oldName, cleanNew);
      setCategories(res.categories);
      setSlides(res.slides);
      setCatImages(res.catImages);
      setRenameDrafts((prev) => {
        const copy = { ...prev };
        delete copy[oldName];
        return copy;
      });
      notify(
        `Renamed "${oldName}" to "${cleanNew}"${
          res.updatedProducts > 0 ? ` (${res.updatedProducts} product(s) updated)` : ''
        }.`,
        'ok'
      );
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not rename category.', 'err');
    } finally {
      setCatBusy(null);
    }
  };

  const handleDeleteCategory = async (name: string) => {
    setCatBusy(name);
    try {
      const res = await adminDeleteCategory(name);
      setCategories(res.categories);
      setCatImages(res.catImages);
      setSlides(res.slides);
      notify(`Deleted category "${name}".`, 'ok');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not delete category.', 'err');
    } finally {
      setCatBusy(null);
    }
  };

  const handleSaveSettings = async () => {
    const socialInputs = [
      ['Facebook', facebook],
      ['Instagram', instagram],
      ['TikTok', tiktok],
      ['X', xUrl],
    ] as const;

    for (const [label, raw] of socialInputs) {
      const trimmed = raw.trim();
      if (trimmed && !safeHttpUrl(trimmed)) {
        notify(`${label} link must start with https:// or http://`, 'err');
        return;
      }
    }

    const cleanMapUrl = mapUrl.trim();
    if (cleanMapUrl && !safeHttpUrl(cleanMapUrl)) {
      notify('Google Maps link must start with https:// or http://', 'err');
      return;
    }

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
        social: {
          facebook: facebook.trim(),
          instagram: instagram.trim(),
          tiktok: tiktok.trim(),
          x: xUrl.trim(),
        },
        aboutBgImage,
        welcomeModal: {
          enabled: welcomeEnabled,
          title: welcomeTitle.trim(),
          message: welcomeMessage.trim(),
          buttonText: welcomeButtonText.trim() || 'Start shopping',
          image: welcomeImage,
        },
        itemRequest: {
          enabled: reqEnabled,
          title: reqTitle.trim() || DEFAULT_ITEM_REQUEST.title,
          message: reqMessage.trim() || DEFAULT_ITEM_REQUEST.message,
          buttonText: reqButtonText.trim() || DEFAULT_ITEM_REQUEST.buttonText,
          prefillMessage:
            reqPrefillMessage.trim() || DEFAULT_ITEM_REQUEST.prefillMessage,
        },
        whatsappEnabled,
        whatsappNumber: sanitizeDigits(whatsappNumber),
        storeAddress: storeAddress.trim(),
        deliveryNote: deliveryNote.trim(),
        mapUrl: cleanMapUrl,
        showMapLink,
        korapayEnabled,
        korapayMode,
        korapayPublicKey: korapayPublicKey.trim(),
        slides,
        catImages,
      });
      notify('Settings saved.', 'ok');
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
      notify(`Downloaded ${type} export.`, 'ok');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Export failed.', 'err');
    }
  };

  return (
    <div>
      <h3>WhatsApp, visit &amp; map</h3>
      <div className="sw-arow">
        <label className="sw-f">
          WhatsApp number, digits with country code
          <input
            inputMode="numeric"
            value={whatsappNumber}
            onChange={(e) => setWhatsappNumber(e.target.value)}
            placeholder="2348012345678"
          />
        </label>

        <label className="sw-f">
          Store address (footer)
          <textarea
            rows={2}
            value={storeAddress}
            onChange={(e) => setStoreAddress(e.target.value)}
            placeholder={'Oluwole, along Saki Road,\nIseyin, Oyo State'}
          />
        </label>

        <label className="sw-f">
          Delivery note (footer)
          <input
            value={deliveryNote}
            onChange={(e) => setDeliveryNote(e.target.value)}
            placeholder="Delivery nationwide"
          />
        </label>

        <label className="sw-f">
          Google Maps link
          <input
            type="url"
            value={mapUrl}
            onChange={(e) => setMapUrl(e.target.value)}
            placeholder="https://maps.google.com/..."
          />
        </label>

        <label className="flex cursor-pointer items-center justify-between gap-2 text-sm">
          <span>Show &ldquo;Open in Maps&rdquo; link in footer</span>
          <input
            type="checkbox"
            checked={showMapLink}
            onChange={(e) => setShowMapLink(e.target.checked)}
            className="h-4 w-4 accent-[var(--accent)]"
          />
        </label>
      </div>

      <h3>Can&rsquo;t find an item? (Storefront message prompt)</h3>
      <div className="sw-arow">
        <div className="text-xs text-[var(--muted)]">
          Shown in the collection and empty search results so shoppers who don&rsquo;t
          see what they want can message you on WhatsApp right away.
        </div>

        <label className="flex cursor-pointer items-center justify-between gap-2 text-sm">
          <span>Show item request prompt on storefront</span>
          <input
            type="checkbox"
            checked={reqEnabled}
            onChange={(e) => setReqEnabled(e.target.checked)}
            className="h-4 w-4 accent-[var(--accent)]"
          />
        </label>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <label className="sw-f">
            Headline
            <input
              value={reqTitle}
              onChange={(e) => setReqTitle(e.target.value)}
              placeholder={DEFAULT_ITEM_REQUEST.title}
            />
          </label>
          <label className="sw-f">
            Button text
            <input
              value={reqButtonText}
              onChange={(e) => setReqButtonText(e.target.value)}
              placeholder={DEFAULT_ITEM_REQUEST.buttonText}
            />
          </label>
        </div>

        <label className="sw-f">
          Message shown to shoppers
          <textarea
            rows={2}
            value={reqMessage}
            onChange={(e) => setReqMessage(e.target.value)}
            placeholder={DEFAULT_ITEM_REQUEST.message}
          />
        </label>

        <label className="sw-f">
          Default WhatsApp message (when shopper taps button without typing)
          <textarea
            rows={2}
            value={reqPrefillMessage}
            onChange={(e) => setReqPrefillMessage(e.target.value)}
            placeholder={DEFAULT_ITEM_REQUEST.prefillMessage}
          />
        </label>
      </div>

      <h3>Store settings</h3>
      <div className="sw-arow">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <label className="sw-f">
            Store name
            <input
              value={storeName}
              onChange={(e) => setStoreName(e.target.value)}
            />
          </label>
          <label className="sw-f">
            Store currency
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
            >
              {SUPPORTED_CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <label className="sw-f">
            Default markup %
            <input
              type="number"
              min="0"
              step="1"
              value={defaultMarkupPercent}
              onChange={(e) => setDefaultMarkupPercent(e.target.value)}
            />
          </label>
          <label className="sw-f">
            Low stock threshold
            <input
              type="number"
              min="0"
              value={lowStockThreshold}
              onChange={(e) => setLowStockThreshold(e.target.value)}
            />
          </label>
        </div>

        <label className="sw-f">
          Known brands, separated by commas
          <input
            value={knownBrandsText}
            onChange={(e) => setKnownBrandsText(e.target.value)}
            placeholder="Zara, Nike, Adidas, Silv"
          />
        </label>

        <label className="sw-f">
          Store tone for AI descriptions
          <input
            value={aiTone}
            onChange={(e) => setAiTone(e.target.value)}
            placeholder={DEFAULT_AI_TONE}
          />
        </label>
      </div>

      <h3>Social links</h3>
      <div className="sw-arow">
        <label className="sw-f">
          Facebook link
          <input
            type="url"
            value={facebook}
            onChange={(e) => setFacebook(e.target.value)}
            placeholder="https://"
          />
        </label>
        <label className="sw-f">
          Instagram link
          <input
            type="url"
            value={instagram}
            onChange={(e) => setInstagram(e.target.value)}
            placeholder="https://"
          />
        </label>
        <label className="sw-f">
          TikTok link
          <input
            type="url"
            value={tiktok}
            onChange={(e) => setTiktok(e.target.value)}
            placeholder="https://"
          />
        </label>
        <label className="sw-f">
          X link
          <input
            type="url"
            value={xUrl}
            onChange={(e) => setXUrl(e.target.value)}
            placeholder="https://"
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="m-0!">Payments &amp; API Integrations</h3>
        {onOpenApiKeys && (
          <button
            type="button"
            onClick={onOpenApiKeys}
            className="sw-admx min-h-8! text-xs!"
          >
            <KeyRound size={12} />
            <span>Open full API Keys &amp; Tests →</span>
          </button>
        )}
      </div>
      {secretSummary.usingEphemeralEncryptionKey && (
        <div className="sw-arow border-[#E0B84A]/60! bg-[#E0B84A]/15! text-xs">
          <div className="flex items-start gap-2">
            <AlertTriangle size={15} className="mt-0.5 shrink-0 text-[#B88B14]" />
            <span>
              <b>ENCRYPTION_KEY</b> environment variable is not set yet. Set a
              32-byte hex <code>ENCRYPTION_KEY</code> in server environment
              variables so encrypted Korapay keys persist across restarts.
            </span>
          </div>
        </div>
      )}

      <div className="sw-arow">
        <label className="flex cursor-pointer items-center justify-between text-sm">
          <span>Enable Korapay checkout (card, bank transfer)</span>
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

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <label className="sw-f">
            Korapay mode
            <select
              value={korapayMode}
              onChange={(e) => setKorapayMode(e.target.value as 'test' | 'live')}
            >
              <option value="test">Test mode (Sandbox)</option>
              <option value="live">Live mode (Production)</option>
            </select>
          </label>
          <label className="sw-f">
            Korapay Public Key
            <input
              value={korapayPublicKey}
              onChange={(e) => setKorapayPublicKey(e.target.value)}
              placeholder="pk_test_... or pk_live_..."
              className="font-mono"
            />
          </label>
        </div>

        <div className="space-y-2 rounded-lg border border-[var(--line)] bg-[var(--bg)] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold">
              <KeyRound size={14} />
              <span>Korapay Secret Key (AES-256-GCM encrypted)</span>
            </div>
            {secretSummary.hasSecretKey && !replacingSecret && (
              <button
                type="button"
                onClick={() => setReplacingSecret(true)}
                className="sw-admx py-1! text-xs!"
              >
                Replace
              </button>
            )}
          </div>

          {secretSummary.hasSecretKey && !replacingSecret ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <code className="rounded-md bg-[var(--surface)] px-2.5 py-1 text-xs font-bold">
                {secretSummary.secretKeyMasked || 'sk_••••'}
              </code>
              <button
                type="button"
                disabled={testingConn}
                onClick={handleTestConnection}
                className="sw-admp"
              >
                {testingConn && <Loader2 size={13} className="animate-spin" />}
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
                className="sw-si bg-[var(--surface)]! font-mono"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={savingSecret}
                  onClick={handleSaveSecretKey}
                  className="sw-admp"
                >
                  {savingSecret && <Loader2 size={13} className="animate-spin" />}
                  <span>Encrypt &amp; Save Secret Key</span>
                </button>
                {secretSummary.hasSecretKey && (
                  <button
                    type="button"
                    onClick={() => {
                      setReplacingSecret(false);
                      setNewSecretKey('');
                    }}
                    className="sw-admx"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </div>
          )}

          {testResult && (
            <div
              className={`flex items-center gap-2 rounded-md px-2.5 py-1.5 text-xs font-medium ${
                testResult.ok
                  ? 'bg-[#2E9E6B]/15 text-[#2E9E6B]'
                  : 'bg-[#D6453D]/15 text-[#D6453D]'
              }`}
            >
              {testResult.ok ? (
                <CheckCircle2 size={14} />
              ) : (
                <AlertTriangle size={14} />
              )}
              <span>{testResult.message}</span>
            </div>
          )}
        </div>

        <div className="space-y-1.5 rounded-lg border border-[var(--line)] bg-[var(--bg)] p-3">
          <span className="text-xs text-[var(--muted)]">
            Webhook URL (Korapay Dashboard → Settings → Webhooks)
          </span>
          <div className="flex items-center gap-2">
            <code className="flex-1 overflow-x-auto rounded-md bg-[var(--surface)] px-2.5 py-1.5 text-xs">
              {secretSummary.webhookUrl}
            </code>
            <button type="button" onClick={copyWebhook} className="sw-admx shrink-0">
              {copiedWebhook ? <Check size={13} /> : <Copy size={13} />}
              <span>{copiedWebhook ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        </div>
      </div>

      <h3>Welcome message modal</h3>
      <div className="sw-arow">
        <label className="flex cursor-pointer items-center justify-between gap-2 text-sm">
          <span>Show welcome modal overlay on every visit</span>
          <input
            type="checkbox"
            checked={welcomeEnabled}
            onChange={(e) => setWelcomeEnabled(e.target.checked)}
            className="h-4 w-4 accent-[var(--accent)]"
          />
        </label>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <label className="sw-f">
            Headline
            <input
              value={welcomeTitle}
              onChange={(e) => setWelcomeTitle(e.target.value)}
              placeholder="Welcome to Silv Wears"
            />
          </label>
          <label className="sw-f">
            Button text
            <input
              value={welcomeButtonText}
              onChange={(e) => setWelcomeButtonText(e.target.value)}
              placeholder="Start shopping"
            />
          </label>
        </div>

        <label className="sw-f">
          Message
          <textarea
            rows={3}
            value={welcomeMessage}
            onChange={(e) => setWelcomeMessage(e.target.value)}
            placeholder="Write a short greeting, promo note, or store update…"
          />
        </label>

        <div className="sw-phrow pt-1">
          {welcomeImage ? (
            <img src={welcomeImage} alt="" referrerPolicy="no-referrer" />
          ) : (
            <span className="sw-nophoto">No photo</span>
          )}
          <label className="sw-admx">
            {uploadingKey === 'welcome-img' && (
              <Loader2 size={13} className="animate-spin" />
            )}
            <span>{welcomeImage ? 'Replace photo' : 'Add photo'}</span>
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
              className="sw-admx"
            >
              Remove
            </button>
          )}
        </div>
      </div>

      <h3>About section background</h3>
      <div className="sw-arow">
        <div className="text-xs text-[var(--muted)]">
          Optional photo for the About section background. Leave empty to use the
          clean solid card background.
        </div>
        <div className="sw-phrow">
          {aboutBgImage ? (
            <img src={aboutBgImage} alt="" referrerPolicy="no-referrer" />
          ) : (
            <span className="sw-nophoto">Solid</span>
          )}
          <label className="sw-admx">
            {uploadingKey === 'about-bg' && (
              <Loader2 size={13} className="animate-spin" />
            )}
            <span>{aboutBgImage ? 'Replace photo' : 'Add photo'}</span>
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
              className="sw-admx"
            >
              <X size={13} />
              <span>Remove</span>
            </button>
          )}
        </div>
      </div>

      <h3>Categories</h3>
      <div className="sw-arow">
        <div className="text-xs text-[var(--muted)]">
          Manage storefront categories. Renaming updates all products, banner
          slides and photos automatically. Categories in use cannot be deleted.
        </div>

        <div className="flex gap-2">
          <input
            value={newCategoryName}
            onChange={(e) => setNewCategoryName(e.target.value)}
            placeholder="New category name (e.g. Hoodie)"
            maxLength={40}
            className="sw-si flex-1"
          />
          <button
            type="button"
            disabled={catBusy !== null}
            onClick={handleAddCategory}
            className="sw-admp shrink-0"
          >
            {catBusy === '__add__' ? 'Adding…' : 'Add category'}
          </button>
        </div>

        <div className="space-y-2 pt-1">
          {categories.map((cat) => {
            const draftVal = renameDrafts[cat] ?? cat;
            const changed =
              sanitizeCategoryName(draftVal) !== '' &&
              sanitizeCategoryName(draftVal) !== cat;
            return (
              <div
                key={cat}
                className="flex flex-wrap items-center gap-2 border-b border-[var(--line)] pb-2 last:border-b-0 last:pb-0"
              >
                <input
                  value={draftVal}
                  maxLength={40}
                  onChange={(e) =>
                    setRenameDrafts((prev) => ({
                      ...prev,
                      [cat]: e.target.value,
                    }))
                  }
                  aria-label={`Category name ${cat}`}
                  className="sw-si min-w-[140px] flex-1"
                />
                {changed && (
                  <button
                    type="button"
                    disabled={catBusy !== null}
                    onClick={() => handleRenameCategory(cat)}
                    className="sw-admp py-1.5! text-xs!"
                  >
                    {catBusy === cat ? 'Saving…' : 'Rename'}
                  </button>
                )}
                {categories.length > 1 && (
                  <button
                    type="button"
                    disabled={catBusy !== null}
                    onClick={() => handleDeleteCategory(cat)}
                    className="sw-admx py-1.5! text-xs! text-[#D6453D]!"
                  >
                    Delete
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <h3>Banner slides</h3>
      {slides.map((s, idx) => (
        <div key={`${s.c}-${idx}`} className="sw-arow">
          <div className="flex items-center justify-between gap-2">
            <b>Slide {idx + 1}</b>
            {slides.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  setSlides((prev) => prev.filter((_, i) => i !== idx))
                }
                className="sw-admx py-1! text-xs! text-[#D6453D]!"
              >
                Delete slide
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <label className="sw-f">
              Slide category
              <select
                value={s.c}
                onChange={(e) => {
                  const nextCat = e.target.value;
                  setSlides((prev) =>
                    prev.map((x, i) => (i === idx ? { ...x, c: nextCat } : x))
                  );
                }}
              >
                {Array.from(new Set([...categories, s.c].filter(Boolean))).map(
                  (c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  )
                )}
              </select>
            </label>

            <label className="sw-f">
              Button label
              <input
                value={s.btn ?? ''}
                onChange={(e) =>
                  setSlides((prev) =>
                    prev.map((x, i) =>
                      i === idx ? { ...x, btn: e.target.value } : x
                    )
                  )
                }
                placeholder={`Shop ${s.c.toLowerCase()}`}
              />
            </label>

            <label className="sw-f">
              Button opens
              <select
                value={s.to || s.c}
                onChange={(e) =>
                  setSlides((prev) =>
                    prev.map((x, i) =>
                      i === idx ? { ...x, to: e.target.value } : x
                    )
                  )
                }
              >
                <option value="All">All products</option>
                {Array.from(new Set([...categories, s.c].filter(Boolean))).map(
                  (c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  )
                )}
              </select>
            </label>
          </div>

          <label className="sw-f">
            Headline
            <input
              value={s.t}
              onChange={(e) =>
                setSlides((prev) =>
                  prev.map((x, i) => (i === idx ? { ...x, t: e.target.value } : x))
                )
              }
            />
          </label>
          <label className="sw-f">
            Text
            <input
              value={s.d}
              onChange={(e) =>
                setSlides((prev) =>
                  prev.map((x, i) => (i === idx ? { ...x, d: e.target.value } : x))
                )
              }
            />
          </label>
          <div className="sw-phrow">
            {s.img ? (
              <img src={s.img} alt="" referrerPolicy="no-referrer" />
            ) : (
              <span className="sw-nophoto">No photo</span>
            )}
            <label className="sw-admx">
              {uploadingKey === `slide-${idx}` && (
                <Loader2 size={13} className="animate-spin" />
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
                className="sw-admx"
              >
                Remove
              </button>
            )}
          </div>
        </div>
      ))}
      <div className="mt-1 mb-2">
        <button
          type="button"
          onClick={() => {
            const cat = categories[0] || 'Women';
            setSlides((prev) => [
              ...prev,
              {
                c: cat,
                t: `New in ${cat}.`,
                d: 'Fresh picks ready to order.',
                btn: `Shop ${cat.toLowerCase()}`,
                to: cat,
                img: '',
              },
            ]);
          }}
          className="sw-admx"
        >
          Add banner slide
        </button>
      </div>

      <h3>Category photos</h3>
      {categories.map((cat) => (
        <div key={cat} className="sw-arow">
          <b>{cat}</b>
          <div className="sw-phrow">
            {catImages[cat] ? (
              <img src={catImages[cat]} alt="" referrerPolicy="no-referrer" />
            ) : (
              <span className="sw-nophoto">No photo</span>
            )}
            <label className="sw-admx">
              {uploadingKey === `cat-${cat}` && (
                <Loader2 size={13} className="animate-spin" />
              )}
              <span>{catImages[cat] ? 'Replace photo' : 'Add photo'}</span>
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
                className="sw-admx"
              >
                Remove
              </button>
            )}
          </div>
        </div>
      ))}

      <div className="sticky bottom-3 z-10 mt-4">
        <button
          type="button"
          disabled={savingAll}
          onClick={handleSaveSettings}
          className="sw-admp w-full py-2.5! shadow-md"
        >
          {savingAll && <Loader2 size={14} className="animate-spin" />}
          <span>{savingAll ? 'Saving settings…' : 'Save all settings'}</span>
        </button>
      </div>

      <h3>Export and backup</h3>
      <div className="sw-arow">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => handleExport('orders')}
            className="sw-admx"
          >
            Orders (CSV)
          </button>
          <button
            type="button"
            onClick={() => handleExport('customers')}
            className="sw-admx"
          >
            Customers (CSV)
          </button>
          <button
            type="button"
            onClick={() => handleExport('expenses')}
            className="sw-admx"
          >
            Expenses (CSV)
          </button>
          <button
            type="button"
            onClick={() => handleExport('products')}
            className="sw-admx"
          >
            Products and stock (CSV)
          </button>
          <button
            type="button"
            onClick={() => handleExport('backup')}
            className="sw-admp sm:col-span-2"
          >
            Full backup (JSON)
          </button>
        </div>
      </div>
    </div>
  );
}
