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
  currency: string;
  paymentMethod?: string;
  rawMessage?: string;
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
      currency: '',
      rawMessage: json?.message || `Korapay verification returned HTTP ${res.status}`,
    };
  }

  const d = json.data;
  const amountVal = Number(d.amount_paid ?? d.amount ?? 0);
  return {
    ok: true,
    status: String(d.status || '').toLowerCase(),
    reference: String(d.reference || reference),
    amountMajor: Number.isFinite(amountVal) ? amountVal : 0,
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
    // Korapay returns 401/403 for invalid credentials, and 404/400 "not found" for valid credentials.
    const res = await fetch(
      `${KORAPAY_API_BASE}/merchant/api/v1/charges/sw-conn-check-000000`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${secretKey}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(10000),
      }
    );

    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        message: 'Authentication failed. Check your Korapay secret key and mode.',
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
      message: `Korapay returned unexpected status (${res.status}).`,
    };
  } catch {
    return {
      ok: false,
      message: 'Could not reach Korapay API. Check network connectivity.',
    };
  }
}
