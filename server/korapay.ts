const KORAPAY_API_BASE = 'https://api.korapay.com';

export interface KorapayInitRequest {
  secretKey: string;
  amountMajor: number;
  currency: string;
  reference: string;
  narration: string;
  redirectUrl: string;
  notificationUrl: string;
  customerName: string;
  customerEmail: string;
}

export interface KorapayInitResponse {
  reference: string;
  checkoutUrl: string;
}

export interface KorapayVerifyResult {
  ok: boolean;
  status: string;
  reference: string;
  amountMajor: number;
  amountPaidMajor: number;
  feeMajor: number;
  currency: string;
  paymentMethod?: string;
  rawMessage?: string;
}

export function doesKorapayPaymentMatchOrder(
  order: { totalCents: number; currency: string; reference: string; korapayReference?: string },
  verified: KorapayVerifyResult
): { ok: true } | { ok: false; mismatchReason: string } {
  const expectedRefs = [order.reference, order.korapayReference].filter(Boolean);
  if (!expectedRefs.includes(verified.reference)) {
    return { ok: false, mismatchReason: 'Payment reference mismatch.' };
  }
  if (verified.currency.toUpperCase() !== order.currency.toUpperCase()) {
    return { ok: false, mismatchReason: 'Payment currency mismatch.' };
  }

  const principalCents = Math.round(verified.amountMajor * 100);
  const customerPaidCents = Math.round(
    (verified.amountPaidMajor || verified.amountMajor) * 100
  );
  const feeCents = Math.round((verified.feeMajor || 0) * 100);

  // Never confirm if customer paid less than the order total (1 kobo/cent rounding tolerance)
  if (customerPaidCents < order.totalCents - 1) {
    return { ok: false, mismatchReason: 'Payment amount mismatch.' };
  }

  // With merchant_bears_cost: false, Korapay returns:
  // - data.amount: requested order principal (e.g. 255)
  // - data.fee: Korapay processing fee (e.g. 4.12)
  // - data.amount_paid: total customer paid including fee (e.g. 259.12)
  const principalMatches = Math.abs(principalCents - order.totalCents) <= 1;
  const paidMatchesExactly = Math.abs(customerPaidCents - order.totalCents) <= 1;
  const netOfFeeMatches =
    feeCents > 0 && Math.abs(customerPaidCents - feeCents - order.totalCents) <= 1;

  if (!principalMatches && !paidMatchesExactly && !netOfFeeMatches) {
    return { ok: false, mismatchReason: 'Payment amount mismatch.' };
  }

  return { ok: true };
}

export async function initializeKorapayCharge(
  params: KorapayInitRequest
): Promise<KorapayInitResponse> {
  const res = await fetch(
    `${KORAPAY_API_BASE}/merchant/api/v1/charges/initialize`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.secretKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        amount: params.amountMajor,
        currency: params.currency,
        reference: params.reference,
        narration: params.narration,
        redirect_url: params.redirectUrl,
        notification_url: params.notificationUrl,
        customer: {
          name: params.customerName,
          email: params.customerEmail,
        },
        merchant_bears_cost: false,
      }),
      signal: AbortSignal.timeout(15000),
    }
  );

  const json = (await res.json().catch(() => null)) as {
    status?: boolean;
    message?: string;
    data?: { reference?: string; checkout_url?: string };
  } | null;

  if (!res.ok || !json?.status || !json?.data?.checkout_url) {
    throw new Error(
      json?.message || `Korapay initialization failed (HTTP ${res.status}).`
    );
  }

  return {
    reference: json.data.reference || params.reference,
    checkoutUrl: json.data.checkout_url,
  };
}

export async function verifyKorapayCharge(
  secretKey: string,
  reference: string
): Promise<KorapayVerifyResult> {
  const res = await fetch(
    `${KORAPAY_API_BASE}/merchant/api/v1/charges/${encodeURIComponent(reference)}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(15000),
    }
  );

  const json = (await res.json().catch(() => null)) as {
    status?: boolean;
    message?: string;
    data?: {
      reference?: string;
      status?: string;
      amount?: number | string;
      amount_paid?: number | string;
      fee?: number | string;
      currency?: string;
      payment_method?: string;
    };
  } | null;

  if (!res.ok || !json?.status || !json?.data) {
    return {
      ok: false,
      status: 'unknown',
      reference,
      amountMajor: 0,
      amountPaidMajor: 0,
      feeMajor: 0,
      currency: '',
      rawMessage: json?.message || `Korapay verification returned HTTP ${res.status}`,
    };
  }

  const d = json.data;
  const principalVal = Number(d.amount ?? d.amount_paid ?? 0);
  const paidVal = Number(d.amount_paid ?? d.amount ?? 0);
  const feeVal = Number(d.fee ?? 0);
  return {
    ok: true,
    status: String(d.status || '').toLowerCase(),
    reference: String(d.reference || reference),
    amountMajor: Number.isFinite(principalVal) ? principalVal : 0,
    amountPaidMajor: Number.isFinite(paidVal) ? paidVal : 0,
    feeMajor: Number.isFinite(feeVal) ? feeVal : 0,
    currency: String(d.currency || '').toUpperCase(),
    paymentMethod: d.payment_method ? String(d.payment_method) : undefined,
    rawMessage: json.message,
  };
}

export async function testKorapayConnection(
  secretKey: string
): Promise<{ ok: boolean; message: string }> {
  try {
    // Harmless authenticated lookup against a guaranteed non-existent reference:
    // Korapay returns 401/403 for rejected credentials, and 404/400 "not found" for valid credentials.
    const res = await fetch(
      `${KORAPAY_API_BASE}/merchant/api/v1/charges/sw-conn-check-000000`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${secretKey.trim()}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(10000),
      }
    );

    const json = (await res.json().catch(() => null)) as {
      message?: unknown;
      error?: unknown;
    } | null;
    const rawDetail =
      typeof json?.message === 'string'
        ? json.message.trim()
        : typeof json?.error === 'string'
          ? json.error.trim()
          : '';
    const detail = rawDetail ? `: ${rawDetail.slice(0, 140)}` : '';

    if (res.status === 401) {
      return {
        ok: false,
        message: `Korapay rejected this secret key (401${detail}). Re-copy your active Live Secret Key from Korapay Dashboard → Settings → API Configuration (keys can change after business approval).`,
      };
    }

    if (res.status === 403) {
      return {
        ok: false,
        message: `Korapay blocked this key (403${detail}). Check IP Whitelisting or Live API permissions in your Korapay Dashboard security settings.`,
      };
    }

    if (res.status === 404 || res.status === 400 || res.ok) {
      return {
        ok: true,
        message: 'Connection verified with Korapay API.',
      };
    }

    return {
      ok: false,
      message: `Korapay returned unexpected status (${res.status}${detail}).`,
    };
  } catch {
    return {
      ok: false,
      message: 'Could not reach Korapay API. Check network connectivity.',
    };
  }
}
