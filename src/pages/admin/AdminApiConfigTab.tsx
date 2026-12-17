import {
  AlertTriangle,
  Bell,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Database,
  Eye,
  EyeOff,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Mail,
  PlugZap,
  RefreshCw,
  Shield,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  adminGenerateSecuritySecret,
  adminGenerateVapidKeys,
  adminSaveIntegrations,
  adminTestIntegration,
  fetchAdminIntegrations,
  type IntegrationSecretKeyName,
  type SaveIntegrationsPayload,
} from '../../lib/api';
import { setRuntimeCloudinaryConfig } from '../../lib/cloudinary';
import type {
  AdminIntegrationsSummary,
  IntegrationProviderId,
  IntegrationSecretFieldState,
  IntegrationTestResult,
} from '../../shared/types';
import type { AdminToastTone } from './AdminProductsTab';

interface AdminApiConfigTabProps {
  onToast: (text: string, tone?: AdminToastTone) => void;
  onRefreshBootstrap: () => Promise<void>;
}

const GEMINI_MODEL_OPTIONS = [
  { value: 'gemini-4-hydrogen', label: 'gemini-4-hydrogen (Recommended)' },
  { value: 'gemini-3.5-flash-lite', label: 'gemini-3.5-flash-lite (Fastest)' },
];

function StatusBadge({
  state,
  readyLabel = 'Configured',
}: {
  state?: IntegrationSecretFieldState;
  readyLabel?: string;
}) {
  if (!state || !state.configured) {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-[var(--line)] bg-[var(--surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--muted)]">
        Not set
      </span>
    );
  }
  if (state.source === 'vault') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-[#2E9E6B]/15 px-2 py-0.5 text-[11px] font-semibold text-[#2E9E6B]">
        <CheckCircle2 size={11} />
        <span>Vault ({readyLabel})</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-[var(--accent)]/15 px-2 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
      <span>Server Env</span>
    </span>
  );
}

function SecretKeyInput({
  label,
  fieldKey,
  state,
  placeholder,
  helpText,
  draftValue,
  onChangeDraft,
  editing,
  onToggleEdit,
  onClear,
}: {
  label: string;
  fieldKey: IntegrationSecretKeyName;
  state: IntegrationSecretFieldState;
  placeholder: string;
  helpText?: string;
  draftValue: string;
  onChangeDraft: (val: string) => void;
  editing: boolean;
  onToggleEdit: (open: boolean) => void;
  onClear: (field: IntegrationSecretKeyName) => void;
}) {
  const [reveal, setReveal] = useState(false);
  const showInput = !state.configured || editing;

  return (
    <div className="space-y-2 rounded-lg border border-[var(--line)] bg-[var(--bg)] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5 text-xs font-bold">
          <KeyRound size={13} className="shrink-0 text-[var(--accent)]" />
          <span className="truncate">{label}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <StatusBadge state={state} />
          {state.configured && !editing && (
            <button
              type="button"
              onClick={() => onToggleEdit(true)}
              className="sw-admx min-h-8! px-2.5! py-1! text-xs!"
            >
              Replace
            </button>
          )}
          {state.configured && state.source === 'vault' && (
            <button
              type="button"
              onClick={() => onClear(fieldKey)}
              title="Remove stored vault key"
              aria-label={`Clear ${label}`}
              className="sw-admx min-h-8! px-2! py-1! text-xs! text-[#D6453D]!"
            >
              <Trash2 size={12} />
            </button>
          )}
        </div>
      </div>

      {!showInput ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <code className="rounded-md bg-[var(--surface)] px-2.5 py-1 text-xs font-bold">
            {state.masked || '••••••••'}
          </code>
          {state.updatedAt && (
            <span className="text-[11px] text-[var(--muted)]">
              Updated {new Date(state.updatedAt).toLocaleDateString()}
            </span>
          )}
        </div>
      ) : (
        <div className="space-y-1.5">
          <div className="relative flex items-center gap-1.5">
            <input
              type={reveal ? 'text' : 'password'}
              autoComplete="new-password"
              value={draftValue}
              onChange={(e) => onChangeDraft(e.target.value)}
              placeholder={placeholder}
              className="sw-si bg-[var(--surface)]! pr-10! font-mono text-xs!"
            />
            <button
              type="button"
              onClick={() => setReveal((v) => !v)}
              aria-label={reveal ? 'Hide secret' : 'Show secret'}
              className="absolute right-2 flex h-7 w-7 items-center justify-center rounded text-[var(--muted)] hover:text-[var(--ink)]"
            >
              {reveal ? <EyeOff size={14} /> : <Eye size={14} />}
            </button>
          </div>
          {editing && state.configured && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  onChangeDraft('');
                  onToggleEdit(false);
                }}
                className="text-xs font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
              >
                Keep existing ({state.masked})
              </button>
            </div>
          )}
        </div>
      )}

      {helpText && (
        <p className="text-[11px] leading-relaxed text-[var(--muted)]">{helpText}</p>
      )}
    </div>
  );
}

function TestFeedbackBanner({ result }: { result?: IntegrationTestResult }) {
  if (!result) return null;
  return (
    <div
      className={`flex items-start gap-2 rounded-lg px-3 py-2 text-xs font-medium ${
        result.ok
          ? 'border border-[#2E9E6B]/35 bg-[#2E9E6B]/12 text-[#2E9E6B]'
          : 'border border-[#D6453D]/35 bg-[#D6453D]/12 text-[#D6453D]'
      }`}
    >
      {result.ok ? (
        <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
      ) : (
        <AlertTriangle size={15} className="mt-0.5 shrink-0" />
      )}
      <div className="min-w-0 space-y-0.5">
        <div className="font-semibold break-words">{result.message}</div>
        {result.details && (
          <div className="text-[11px] opacity-90 break-words">{result.details}</div>
        )}
      </div>
    </div>
  );
}

function CopyableEndpoint({
  label,
  value,
  copiedKey,
  onCopy,
}: {
  label: string;
  value: string;
  copiedKey: string | null;
  onCopy: (key: string, val: string) => void;
}) {
  return (
    <div className="space-y-1 rounded-lg border border-[var(--line)] bg-[var(--bg)] p-2.5">
      <div className="text-[11px] font-medium text-[var(--muted)]">{label}</div>
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 overflow-x-auto rounded bg-[var(--surface)] px-2 py-1 text-[11px] whitespace-nowrap">
          {value}
        </code>
        <button
          type="button"
          onClick={() => onCopy(label, value)}
          className="sw-admx min-h-8! shrink-0 px-2.5! py-1! text-xs!"
        >
          {copiedKey === label ? <Check size={12} /> : <Copy size={12} />}
          <span>{copiedKey === label ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
    </div>
  );
}

function ProviderHeader({
  icon,
  title,
  subtitle,
  ready,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
  ready: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-2">
      <div className="flex min-w-0 items-start gap-2.5">
        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--bg)] text-[var(--accent)]">
          {icon}
        </div>
        <div className="min-w-0">
          <div className="text-sm font-extrabold">{title}</div>
          <div className="text-xs text-[var(--muted)]">{subtitle}</div>
        </div>
      </div>
      <span
        className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-bold ${
          ready
            ? 'bg-[#2E9E6B]/15 text-[#2E9E6B]'
            : 'border border-[var(--line)] bg-[var(--bg)] text-[var(--muted)]'
        }`}
      >
        {ready ? 'Ready' : 'Setup needed'}
      </span>
    </div>
  );
}

export function AdminApiConfigTab({
  onToast,
  onRefreshBootstrap,
}: AdminApiConfigTabProps) {
  const [summary, setSummary] = useState<AdminIntegrationsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Public / non-secret editable config
  const [korapayEnabled, setKorapayEnabled] = useState(true);
  const [korapayMode, setKorapayMode] = useState<'test' | 'live'>('live');
  const [korapayPublicKey, setKorapayPublicKey] = useState('');
  const [geminiModel, setGeminiModel] = useState('gemini-4-hydrogen');
  const [cloudinaryCloudName, setCloudinaryCloudName] = useState('');
  const [cloudinaryUploadPreset, setCloudinaryUploadPreset] = useState('');
  const [vapidPublicKey, setVapidPublicKey] = useState('');
  const [vapidSubject, setVapidSubject] = useState('');

  // Pending secret drafts
  const [secretDrafts, setSecretDrafts] = useState<
    Record<IntegrationSecretKeyName, string>
  >({
    korapaySecret: '',
    resendApiKey: '',
    resendWebhookSecret: '',
    geminiApiKey: '',
    vapidPrivateKey: '',
    unsubscribeSecret: '',
    cronSecret: '',
  });
  const [editingSecrets, setEditingSecrets] = useState<
    Partial<Record<IntegrationSecretKeyName, boolean>>
  >({});

  const [savingSection, setSavingSection] = useState<string | null>(null);
  const [testingProvider, setTestingProvider] =
    useState<IntegrationProviderId | null>(null);
  const [testResults, setTestResults] = useState<
    Partial<Record<IntegrationProviderId, IntegrationTestResult>>
  >({});
  const [generating, setGenerating] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const hydrateFromSummary = useCallback((s: AdminIntegrationsSummary) => {
    setSummary(s);
    setKorapayEnabled(s.config.korapayEnabled);
    setKorapayMode(s.config.korapayMode);
    setKorapayPublicKey(s.config.korapayPublicKey);
    setGeminiModel(s.config.geminiModel || 'gemini-4-hydrogen');
    setCloudinaryCloudName(s.config.cloudinaryCloudName);
    setCloudinaryUploadPreset(s.config.cloudinaryUploadPreset);
    setVapidPublicKey(s.config.vapidPublicKey);
    setVapidSubject(s.config.vapidSubject);
    setRuntimeCloudinaryConfig(
      s.config.cloudinaryCloudName,
      s.config.cloudinaryUploadPreset
    );
  }, []);

  const loadIntegrations = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetchAdminIntegrations();
      hydrateFromSummary(res.integrations);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Could not load API integrations.'
      );
    } finally {
      setLoading(false);
    }
  }, [hydrateFromSummary]);

  useEffect(() => {
    loadIntegrations();
  }, [loadIntegrations]);

  const setDraft = (key: IntegrationSecretKeyName, val: string) => {
    setSecretDrafts((prev) => ({ ...prev, [key]: val }));
  };

  const toggleEdit = (key: IntegrationSecretKeyName, open: boolean) => {
    setEditingSecrets((prev) => ({ ...prev, [key]: open }));
  };

  const copyValue = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      onToast('Could not copy to clipboard.', 'err');
    }
  };

  const savePayload = async (
    sectionKey: string,
    payload: SaveIntegrationsPayload,
    clearFields: IntegrationSecretKeyName[],
    successMsg: string
  ) => {
    setSavingSection(sectionKey);
    try {
      const res = await adminSaveIntegrations(payload);
      hydrateFromSummary(res.integrations);
      setSecretDrafts((prev) => {
        const next = { ...prev };
        for (const f of clearFields) next[f] = '';
        return next;
      });
      setEditingSecrets((prev) => {
        const next = { ...prev };
        for (const f of clearFields) next[f] = false;
        return next;
      });
      await onRefreshBootstrap();
      onToast(successMsg, 'ok');
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Could not save API configuration.',
        'err'
      );
    } finally {
      setSavingSection(null);
    }
  };

  const handleClearSecret = async (field: IntegrationSecretKeyName) => {
    setSavingSection(field);
    try {
      const res = await adminSaveIntegrations({ clearSecrets: [field] });
      hydrateFromSummary(res.integrations);
      setDraft(field, '');
      toggleEdit(field, false);
      onToast('Removed stored vault key.', 'ok');
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Could not clear vault key.',
        'err'
      );
    } finally {
      setSavingSection(null);
    }
  };

  const runTest = async (
    provider: IntegrationProviderId,
    overrides?: Record<string, string | undefined>
  ) => {
    setTestingProvider(provider);
    try {
      const result = await adminTestIntegration(provider, overrides);
      setTestResults((prev) => ({ ...prev, [provider]: result }));
      onToast(result.message, result.ok ? 'ok' : 'err');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Connection test failed.';
      setTestResults((prev) => ({
        ...prev,
        [provider]: { ok: false, provider, message: msg },
      }));
      onToast(msg, 'err');
    } finally {
      setTestingProvider(null);
    }
  };

  const handleGenerateVapid = async () => {
    setGenerating('vapid');
    try {
      const res = await adminGenerateVapidKeys();
      hydrateFromSummary(res.integrations);
      setDraft('vapidPrivateKey', '');
      toggleEdit('vapidPrivateKey', false);
      onToast('Generated and saved new Web Push VAPID keys.', 'ok');
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Could not generate VAPID keys.',
        'err'
      );
    } finally {
      setGenerating(null);
    }
  };

  const handleGenerateSecuritySecret = async (
    target: 'unsubscribeSecret' | 'cronSecret'
  ) => {
    setGenerating(target);
    try {
      const res = await adminGenerateSecuritySecret(target);
      hydrateFromSummary(res.integrations);
      setDraft(target, '');
      toggleEdit(target, false);
      onToast(
        target === 'unsubscribeSecret'
          ? 'Generated and saved Unsubscribe HMAC secret.'
          : 'Generated and saved Cron cleanup secret.',
        'ok'
      );
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Could not generate secret.',
        'err'
      );
    } finally {
      setGenerating(null);
    }
  };

  const handleTestAll = async () => {
    const queue: IntegrationProviderId[] = [
      'firebase',
      'korapay',
      'resend',
      'resend_webhook',
      'gemini',
      'cloudinary',
      'vapid',
    ];
    for (const p of queue) {
      await runTest(p);
    }
  };

  if (loading && !summary) {
    return (
      <div className="sw-arow flex! items-center justify-center gap-2 py-8 text-sm text-[var(--muted)]">
        <Loader2 size={16} className="animate-spin" />
        <span>Loading API vault &amp; connection status…</span>
      </div>
    );
  }

  if (loadError && !summary) {
    return (
      <div className="sw-arow border-[#D6453D]/40! space-y-3 text-sm">
        <div className="flex items-start gap-2 text-[#D6453D]">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <span>{loadError}</span>
        </div>
        <button type="button" onClick={loadIntegrations} className="sw-admp">
          Retry
        </button>
      </div>
    );
  }

  if (!summary) return null;

  const isGeminiCustomModel =
    geminiModel.trim() !== '' &&
    !GEMINI_MODEL_OPTIONS.some((o) => o.value === geminiModel);

  const readyCount = [
    summary.secrets.korapaySecret.configured,
    summary.secrets.resendApiKey.configured && summary.secrets.resendWebhookSecret.configured,
    summary.secrets.geminiApiKey.configured,
    Boolean(summary.config.cloudinaryCloudName && summary.config.cloudinaryUploadPreset),
    Boolean(summary.config.vapidPublicKey && summary.secrets.vapidPrivateKey.configured),
    summary.config.firebaseAuthMode !== 'unconfigured',
  ].filter(Boolean).length;

  return (
    <div className="space-y-4">
      {/* Top Overview & Test All Header */}
      <div className="sw-arow space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <h2 className="m-0! text-base font-extrabold">
              API Keys &amp; Connections
            </h2>
            <p className="text-xs leading-relaxed text-[var(--muted)]">
              Paste your keys once and run connection tests live. All secret keys
              are encrypted with AES-256-GCM before saving to Firestore{' '}
              <code>settings/secrets</code> — never returned in plaintext.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-[var(--bg)] px-2.5 py-1 text-xs font-bold">
              {readyCount} / 6 Ready
            </span>
            <button
              type="button"
              disabled={testingProvider !== null}
              onClick={handleTestAll}
              className="sw-admp min-h-9!"
            >
              {testingProvider ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <PlugZap size={13} />
              )}
              <span>Test All Connections</span>
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={loadIntegrations}
              className="sw-admx min-h-9!"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {summary.usingEphemeralEncryptionKey && (
          <div className="rounded-lg border border-[#E0B84A]/60 bg-[#E0B84A]/15 p-3 text-xs">
            <div className="flex items-start gap-2">
              <AlertTriangle size={15} className="mt-0.5 shrink-0 text-[#B88B14]" />
              <span>
                No <code>ENCRYPTION_KEY</code> or <code>FIREBASE_SERVICE_ACCOUNT</code>{' '}
                detected on this server process, so an ephemeral key is active. Set{' '}
                <code>FIREBASE_SERVICE_ACCOUNT</code> or a 32-byte{' '}
                <code>ENCRYPTION_KEY</code> in Vercel env vars so saved keys persist
                across restarts.
              </span>
            </div>
          </div>
        )}
      </div>

      {/* 1. KORAPAY PAYMENTS */}
      <div className="sw-arow space-y-3">
        <ProviderHeader
          icon={<CreditCard size={16} />}
          title="Korapay Payments"
          subtitle="Card & bank transfer checkout + payment webhooks"
          ready={summary.secrets.korapaySecret.configured}
        />

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <label className="flex cursor-pointer items-center justify-between rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5 text-xs font-semibold">
            <span>Enable Korapay checkout</span>
            <input
              type="checkbox"
              checked={korapayEnabled}
              onChange={(e) => setKorapayEnabled(e.target.checked)}
              className="h-4 w-4 accent-[var(--accent)]"
            />
          </label>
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
        </div>

        <label className="sw-f">
          Korapay Public Key
          <input
            value={korapayPublicKey}
            onChange={(e) => setKorapayPublicKey(e.target.value)}
            placeholder="pk_test_... or pk_live_..."
            className="font-mono text-xs!"
          />
        </label>

        <SecretKeyInput
          label="Korapay Secret Key"
          fieldKey="korapaySecret"
          state={summary.secrets.korapaySecret}
          placeholder="sk_test_... or sk_live_..."
          draftValue={secretDrafts.korapaySecret}
          onChangeDraft={(v) => setDraft('korapaySecret', v)}
          editing={Boolean(editingSecrets.korapaySecret)}
          onToggleEdit={(o) => toggleEdit('korapaySecret', o)}
          onClear={handleClearSecret}
        />

        <CopyableEndpoint
          label="Korapay Webhook URL (Korapay Dashboard → Settings → Webhooks)"
          value={summary.webhookUrls.korapay}
          copiedKey={copiedKey}
          onCopy={copyValue}
        />

        <TestFeedbackBanner result={testResults.korapay} />

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={savingSection === 'korapay'}
            onClick={() =>
              savePayload(
                'korapay',
                {
                  ...(secretDrafts.korapaySecret.trim()
                    ? { secrets: { korapaySecret: secretDrafts.korapaySecret.trim() } }
                    : {}),
                  config: {
                    korapayEnabled,
                    korapayMode,
                    korapayPublicKey: korapayPublicKey.trim(),
                  },
                },
                ['korapaySecret'],
                'Saved Korapay settings.'
              )
            }
            className="sw-admp min-h-10!"
          >
            {savingSection === 'korapay' && (
              <Loader2 size={13} className="animate-spin" />
            )}
            <span>Save Korapay</span>
          </button>
          <button
            type="button"
            disabled={testingProvider === 'korapay'}
            onClick={() =>
              runTest('korapay', {
                secretKey: secretDrafts.korapaySecret.trim() || undefined,
              })
            }
            className="sw-admx min-h-10!"
          >
            {testingProvider === 'korapay' ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <PlugZap size={13} />
            )}
            <span>Test Korapay</span>
          </button>
        </div>
      </div>

      {/* 2. RESEND EMAIL & UNIFIED WEBHOOK */}
      <div className="sw-arow space-y-3">
        <ProviderHeader
          icon={<Mail size={16} />}
          title="Resend Email & Webmail"
          subtitle={`Sending & inbound receiving on ${summary.config.mailDomain}`}
          ready={
            summary.secrets.resendApiKey.configured &&
            summary.secrets.resendWebhookSecret.configured
          }
        />

        <SecretKeyInput
          label="Resend API Key"
          fieldKey="resendApiKey"
          state={summary.secrets.resendApiKey}
          placeholder="re_..."
          helpText="Used for order receipts, review follow-ups, webmail replies, broadcasts, and fetching inbound emails."
          draftValue={secretDrafts.resendApiKey}
          onChangeDraft={(v) => setDraft('resendApiKey', v)}
          editing={Boolean(editingSecrets.resendApiKey)}
          onToggleEdit={(o) => toggleEdit('resendApiKey', o)}
          onClear={handleClearSecret}
        />

        <SecretKeyInput
          label="Resend Webhook Signing Secret (All Events)"
          fieldKey="resendWebhookSecret"
          state={summary.secrets.resendWebhookSecret}
          placeholder="whsec_..."
          helpText="Verifies inbound mail (email.received) as well as delivered, opened, and bounced events."
          draftValue={secretDrafts.resendWebhookSecret}
          onChangeDraft={(v) => setDraft('resendWebhookSecret', v)}
          editing={Boolean(editingSecrets.resendWebhookSecret)}
          onToggleEdit={(o) => toggleEdit('resendWebhookSecret', o)}
          onClear={handleClearSecret}
        />

        <CopyableEndpoint
          label="Single Unified Resend Webhook URL (Enable All Events)"
          value={summary.webhookUrls.resendAllEvents}
          copiedKey={copiedKey}
          onCopy={copyValue}
        />

        <TestFeedbackBanner result={testResults.resend} />
        <TestFeedbackBanner result={testResults.resend_webhook} />

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={savingSection === 'resend'}
            onClick={() =>
              savePayload(
                'resend',
                {
                  secrets: {
                    ...(secretDrafts.resendApiKey.trim()
                      ? { resendApiKey: secretDrafts.resendApiKey.trim() }
                      : {}),
                    ...(secretDrafts.resendWebhookSecret.trim()
                      ? {
                          resendWebhookSecret:
                            secretDrafts.resendWebhookSecret.trim(),
                        }
                      : {}),
                  },
                },
                ['resendApiKey', 'resendWebhookSecret'],
                'Saved Resend credentials.'
              )
            }
            className="sw-admp min-h-10!"
          >
            {savingSection === 'resend' && (
              <Loader2 size={13} className="animate-spin" />
            )}
            <span>Save Resend</span>
          </button>
          <button
            type="button"
            disabled={testingProvider === 'resend'}
            onClick={() =>
              runTest('resend', {
                apiKey: secretDrafts.resendApiKey.trim() || undefined,
              })
            }
            className="sw-admx min-h-10!"
          >
            {testingProvider === 'resend' ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <PlugZap size={13} />
            )}
            <span>Test Resend API</span>
          </button>
          <button
            type="button"
            disabled={testingProvider === 'resend_webhook'}
            onClick={() =>
              runTest('resend_webhook', {
                webhookSecret: secretDrafts.resendWebhookSecret.trim() || undefined,
              })
            }
            className="sw-admx min-h-10!"
          >
            {testingProvider === 'resend_webhook' ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <Shield size={13} />
            )}
            <span>Verify Webhook Secret</span>
          </button>
        </div>
      </div>

      {/* 3. GEMINI AI */}
      <div className="sw-arow space-y-3">
        <ProviderHeader
          icon={<Sparkles size={16} />}
          title="Gemini AI"
          subtitle="Smart product auto-fill, colorway scan & watermark cleanup"
          ready={summary.secrets.geminiApiKey.configured}
        />

        <SecretKeyInput
          label="Gemini API Key"
          fieldKey="geminiApiKey"
          state={summary.secrets.geminiApiKey}
          placeholder="AIza..."
          draftValue={secretDrafts.geminiApiKey}
          onChangeDraft={(v) => setDraft('geminiApiKey', v)}
          editing={Boolean(editingSecrets.geminiApiKey)}
          onToggleEdit={(o) => toggleEdit('geminiApiKey', o)}
          onClear={handleClearSecret}
        />

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <label className="sw-f">
            Primary Gemini model
            <select
              value={isGeminiCustomModel ? '__custom__' : geminiModel}
              onChange={(e) => {
                if (e.target.value !== '__custom__') {
                  setGeminiModel(e.target.value);
                }
              }}
            >
              {GEMINI_MODEL_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
              {isGeminiCustomModel && (
                <option value="__custom__">Custom ({geminiModel})</option>
              )}
            </select>
          </label>
          <label className="sw-f">
            Model ID override
            <input
              value={geminiModel}
              onChange={(e) => setGeminiModel(e.target.value)}
              placeholder="gemini-4-hydrogen"
              className="font-mono text-xs!"
            />
          </label>
        </div>

        <TestFeedbackBanner result={testResults.gemini} />

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={savingSection === 'gemini'}
            onClick={() =>
              savePayload(
                'gemini',
                {
                  ...(secretDrafts.geminiApiKey.trim()
                    ? { secrets: { geminiApiKey: secretDrafts.geminiApiKey.trim() } }
                    : {}),
                  config: { geminiModel: geminiModel.trim() || 'gemini-4-hydrogen' },
                },
                ['geminiApiKey'],
                'Saved Gemini AI configuration.'
              )
            }
            className="sw-admp min-h-10!"
          >
            {savingSection === 'gemini' && (
              <Loader2 size={13} className="animate-spin" />
            )}
            <span>Save Gemini</span>
          </button>
          <button
            type="button"
            disabled={testingProvider === 'gemini'}
            onClick={() =>
              runTest('gemini', {
                apiKey: secretDrafts.geminiApiKey.trim() || undefined,
                model: geminiModel.trim() || undefined,
              })
            }
            className="sw-admx min-h-10!"
          >
            {testingProvider === 'gemini' ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <PlugZap size={13} />
            )}
            <span>Test Gemini</span>
          </button>
        </div>
      </div>

      {/* 4. CLOUDINARY MEDIA */}
      <div className="sw-arow space-y-3">
        <ProviderHeader
          icon={<ImageIcon size={16} />}
          title="Cloudinary Image Uploads"
          subtitle="Direct browser photo uploads for products, banners & requests"
          ready={Boolean(
            summary.config.cloudinaryCloudName &&
              summary.config.cloudinaryUploadPreset
          )}
        />

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <label className="sw-f">
            Cloud Name
            <input
              value={cloudinaryCloudName}
              onChange={(e) => setCloudinaryCloudName(e.target.value)}
              placeholder="e.g. dxyz123abc"
              className="font-mono text-xs!"
            />
          </label>
          <label className="sw-f">
            Unsigned Upload Preset
            <input
              value={cloudinaryUploadPreset}
              onChange={(e) => setCloudinaryUploadPreset(e.target.value)}
              placeholder="e.g. silvwears_unsigned"
              className="font-mono text-xs!"
            />
          </label>
        </div>

        <p className="text-[11px] leading-relaxed text-[var(--muted)]">
          Public upload parameters saved to <code>settings/public</code> so browser
          uploads work immediately without rebuilding Vercel env vars. Create an{' '}
          <b>Unsigned</b> preset in Cloudinary → Settings → Upload → Upload presets.
        </p>

        <TestFeedbackBanner result={testResults.cloudinary} />

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={savingSection === 'cloudinary'}
            onClick={() =>
              savePayload(
                'cloudinary',
                {
                  config: {
                    cloudinaryCloudName: cloudinaryCloudName.trim(),
                    cloudinaryUploadPreset: cloudinaryUploadPreset.trim(),
                  },
                },
                [],
                'Saved Cloudinary settings.'
              )
            }
            className="sw-admp min-h-10!"
          >
            {savingSection === 'cloudinary' && (
              <Loader2 size={13} className="animate-spin" />
            )}
            <span>Save Cloudinary</span>
          </button>
          <button
            type="button"
            disabled={testingProvider === 'cloudinary'}
            onClick={() =>
              runTest('cloudinary', {
                cloudName: cloudinaryCloudName.trim() || undefined,
                uploadPreset: cloudinaryUploadPreset.trim() || undefined,
              })
            }
            className="sw-admx min-h-10!"
          >
            {testingProvider === 'cloudinary' ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <PlugZap size={13} />
            )}
            <span>Test Cloudinary</span>
          </button>
        </div>
      </div>

      {/* 5. WEB PUSH NOTIFICATIONS (VAPID) */}
      <div className="sw-arow space-y-3">
        <ProviderHeader
          icon={<Bell size={16} />}
          title="Web Push Notifications (VAPID)"
          subtitle="Instant browser push alerts for new inbound webmail & assignments"
          ready={Boolean(
            summary.config.vapidPublicKey &&
              summary.secrets.vapidPrivateKey.configured
          )}
        />

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--line)] bg-[var(--bg)] p-3 text-xs">
          <span className="text-[var(--muted)]">
            Don&rsquo;t have VAPID keys yet? Generate an EC P-256 pair in one tap.
          </span>
          <button
            type="button"
            disabled={generating === 'vapid'}
            onClick={handleGenerateVapid}
            className="sw-admx min-h-9!"
          >
            {generating === 'vapid' ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <Wand2 size={13} />
            )}
            <span>Generate VAPID Keys</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <label className="sw-f">
            VAPID Public Key
            <input
              value={vapidPublicKey}
              onChange={(e) => setVapidPublicKey(e.target.value)}
              placeholder="BEl62..."
              className="font-mono text-xs!"
            />
          </label>
          <label className="sw-f">
            VAPID Contact Subject
            <input
              value={vapidSubject}
              onChange={(e) => setVapidSubject(e.target.value)}
              placeholder={`mailto:${summary.config.supportEmail}`}
              className="font-mono text-xs!"
            />
          </label>
        </div>

        <SecretKeyInput
          label="VAPID Private Key"
          fieldKey="vapidPrivateKey"
          state={summary.secrets.vapidPrivateKey}
          placeholder="Paste private key or click Generate VAPID Keys above"
          draftValue={secretDrafts.vapidPrivateKey}
          onChangeDraft={(v) => setDraft('vapidPrivateKey', v)}
          editing={Boolean(editingSecrets.vapidPrivateKey)}
          onToggleEdit={(o) => toggleEdit('vapidPrivateKey', o)}
          onClear={handleClearSecret}
        />

        <TestFeedbackBanner result={testResults.vapid} />

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={savingSection === 'vapid'}
            onClick={() =>
              savePayload(
                'vapid',
                {
                  ...(secretDrafts.vapidPrivateKey.trim()
                    ? {
                        secrets: {
                          vapidPrivateKey: secretDrafts.vapidPrivateKey.trim(),
                        },
                      }
                    : {}),
                  config: {
                    vapidPublicKey: vapidPublicKey.trim(),
                    vapidSubject:
                      vapidSubject.trim() || `mailto:${summary.config.supportEmail}`,
                  },
                },
                ['vapidPrivateKey'],
                'Saved Web Push VAPID settings.'
              )
            }
            className="sw-admp min-h-10!"
          >
            {savingSection === 'vapid' && (
              <Loader2 size={13} className="animate-spin" />
            )}
            <span>Save VAPID</span>
          </button>
          <button
            type="button"
            disabled={testingProvider === 'vapid'}
            onClick={() =>
              runTest('vapid', {
                publicKey: vapidPublicKey.trim() || undefined,
                privateKey: secretDrafts.vapidPrivateKey.trim() || undefined,
                subject: vapidSubject.trim() || undefined,
              })
            }
            className="sw-admx min-h-10!"
          >
            {testingProvider === 'vapid' ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <PlugZap size={13} />
            )}
            <span>Test VAPID</span>
          </button>
        </div>
      </div>

      {/* 6. SIGNING & SECURITY SECRETS */}
      <div className="sw-arow space-y-3">
        <ProviderHeader
          icon={<Shield size={16} />}
          title="Signing &amp; Security Secrets"
          subtitle="HMAC tokens for one-click unsubscribe, star reviews &amp; scheduled cleanup"
          ready={
            summary.secrets.unsubscribeSecret.configured ||
            summary.secrets.cronSecret.configured
          }
        />

        <div className="space-y-2.5">
          <SecretKeyInput
            label="Unsubscribe &amp; Star Review Signing Secret"
            fieldKey="unsubscribeSecret"
            state={summary.secrets.unsubscribeSecret}
            placeholder="Random 32+ character hex secret"
            draftValue={secretDrafts.unsubscribeSecret}
            onChangeDraft={(v) => setDraft('unsubscribeSecret', v)}
            editing={Boolean(editingSecrets.unsubscribeSecret)}
            onToggleEdit={(o) => toggleEdit('unsubscribeSecret', o)}
            onClear={handleClearSecret}
          />
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              disabled={generating === 'unsubscribeSecret'}
              onClick={() => handleGenerateSecuritySecret('unsubscribeSecret')}
              className="sw-admx min-h-9!"
            >
              {generating === 'unsubscribeSecret' ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <Wand2 size={13} />
              )}
              <span>Generate Unsubscribe Secret</span>
            </button>
          </div>
        </div>

        <div className="space-y-2.5">
          <SecretKeyInput
            label="Cron Cleanup Bearer Secret"
            fieldKey="cronSecret"
            state={summary.secrets.cronSecret}
            placeholder="Random Bearer secret for /api/cron/cleanup"
            draftValue={secretDrafts.cronSecret}
            onChangeDraft={(v) => setDraft('cronSecret', v)}
            editing={Boolean(editingSecrets.cronSecret)}
            onToggleEdit={(o) => toggleEdit('cronSecret', o)}
            onClear={handleClearSecret}
          />
          <CopyableEndpoint
            label="Cron Cleanup Endpoint (Authorization: Bearer <secret>)"
            value={summary.webhookUrls.cronCleanup}
            copiedKey={copiedKey}
            onCopy={copyValue}
          />
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              disabled={generating === 'cronSecret'}
              onClick={() => handleGenerateSecuritySecret('cronSecret')}
              className="sw-admx min-h-9!"
            >
              {generating === 'cronSecret' ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <Wand2 size={13} />
              )}
              <span>Generate Cron Secret</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={savingSection === 'security'}
            onClick={() =>
              savePayload(
                'security',
                {
                  secrets: {
                    ...(secretDrafts.unsubscribeSecret.trim()
                      ? {
                          unsubscribeSecret:
                            secretDrafts.unsubscribeSecret.trim(),
                        }
                      : {}),
                    ...(secretDrafts.cronSecret.trim()
                      ? { cronSecret: secretDrafts.cronSecret.trim() }
                      : {}),
                  },
                },
                ['unsubscribeSecret', 'cronSecret'],
                'Saved signing & cron secrets.'
              )
            }
            className="sw-admp min-h-10!"
          >
            {savingSection === 'security' && (
              <Loader2 size={13} className="animate-spin" />
            )}
            <span>Save Security Secrets</span>
          </button>
        </div>
      </div>

      {/* 7. FIREBASE & CANONICAL HOSTS (READ-ONLY VERIFICATION) */}
      <div className="sw-arow space-y-3">
        <ProviderHeader
          icon={<Database size={16} />}
          title="Firebase &amp; Hosting"
          subtitle="Database, Auth Admin SDK, and canonical host routing"
          ready={summary.config.firebaseAuthMode !== 'unconfigured'}
        />

        <div className="grid grid-cols-1 gap-2 rounded-lg border border-[var(--line)] bg-[var(--bg)] p-3 text-xs sm:grid-cols-2">
          <div>
            <span className="text-[var(--muted)]">Project ID: </span>
            <code className="font-bold">{summary.config.firebaseProjectId || '—'}</code>
          </div>
          <div>
            <span className="text-[var(--muted)]">Database: </span>
            <code className="font-bold">{summary.config.firebaseDatabaseId}</code>
          </div>
          <div>
            <span className="text-[var(--muted)]">Auth Mode: </span>
            <code className="font-bold">{summary.config.firebaseAuthMode}</code>
          </div>
          <div>
            <span className="text-[var(--muted)]">Support Email: </span>
            <code className="font-bold">{summary.config.supportEmail}</code>
          </div>
          <div>
            <span className="text-[var(--muted)]">Storefront: </span>
            <code className="font-bold">{summary.config.siteOrigin}</code>
          </div>
          <div>
            <span className="text-[var(--muted)]">Admin / Webmail: </span>
            <code className="font-bold">
              {summary.config.adminOrigin.replace('https://', '')} ·{' '}
              {summary.config.webmailOrigin.replace('https://', '')}
            </code>
          </div>
        </div>

        <TestFeedbackBanner result={testResults.firebase} />

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={testingProvider === 'firebase'}
            onClick={() => runTest('firebase')}
            className="sw-admx min-h-10!"
          >
            {testingProvider === 'firebase' ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <PlugZap size={13} />
            )}
            <span>Test Firebase Connection</span>
          </button>
        </div>
      </div>
    </div>
  );
}
