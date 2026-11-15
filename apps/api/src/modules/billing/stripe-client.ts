import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
export function billingEnabled() {
  return process.env.BILLING_MODE === 'stripe-sandbox';
}
export function billingConfig() {
  const key = process.env.STRIPE_SECRET_KEY ?? '',
    secret = process.env.STRIPE_WEBHOOK_SECRET ?? '';
  const student = process.env.STRIPE_STUDENT_PRICE_ID ?? '',
    academic = process.env.STRIPE_ACADEMIC_PRICE_ID ?? '';
  if (
    !billingEnabled() ||
    !/^sk_test_\S+$/.test(key) ||
    !/^whsec_\S+$/.test(secret) ||
    !/^price_\w+$/.test(student) ||
    !/^price_\w+$/.test(academic) ||
    student === academic
  )
    throw new ServiceUnavailableException('Stripe sandbox não configurado.');
  return { key, secret, student, academic };
}
export type StripeSubscription = {
  id: string;
  created: number;
  customer: string;
  livemode: boolean;
  status: string;
  cancel_at_period_end: boolean;
  items: {
    data: Array<{ current_period_end: number; price: { id: string } }>;
    has_more?: boolean;
  };
};
export class StripeClient {
  constructor(private readonly fetchImpl: typeof fetch = fetch) {}
  async request<T>(
    path: string,
    body?: Record<string, string>,
    idempotencyKey?: string,
  ): Promise<T> {
    const config = billingConfig();
    try {
      const response = await this.fetchImpl(
        `https://api.stripe.com/v1/${path}`,
        {
          method: body ? 'POST' : 'GET',
          headers: {
            Authorization: `Bearer ${config.key}`,
            'Stripe-Version': '2026-10-28.endive',
            ...(body
              ? { 'Content-Type': 'application/x-www-form-urlencoded' }
              : {}),
            ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
          },
          ...(body ? { body: new URLSearchParams(body) } : {}),
          signal: AbortSignal.timeout(5000),
          redirect: 'error',
        },
      );
      if (!response.ok) throw new Error();
      const data = (await response.json()) as T & { livemode?: boolean };
      if (data.livemode === true) throw new Error();
      return data;
    } catch {
      throw new ServiceUnavailableException(
        'Não foi possível consultar Stripe sandbox.',
      );
    }
  }
  verify(
    raw: Buffer,
    signature: string | undefined,
  ): {
    id: string;
    type: string;
    livemode: boolean;
    data: { object: Record<string, unknown> };
  } {
    const { secret } = billingConfig();
    const parts = (signature ?? '').split(',');
    const timestamp = parts.find((p) => p.startsWith('t='))?.slice(2) ?? '';
    const expected = createHmac('sha256', secret)
      .update(`${timestamp}.`)
      .update(raw)
      .digest();
    const valid = parts
      .filter((p) => p.startsWith('v1='))
      .some((p) => {
        const hex = p.slice(3);
        if (!/^[a-f0-9]{64}$/.test(hex)) return false;
        return timingSafeEqual(expected, Buffer.from(hex, 'hex'));
      });
    if (
      !/^\d+$/.test(timestamp) ||
      Math.abs(Date.now() / 1000 - Number(timestamp)) > 300 ||
      !valid
    )
      throw new BadRequestException('Assinatura de webhook inválida.');
    try {
      const event = JSON.parse(raw.toString('utf8'));
      if (
        typeof event.id !== 'string' ||
        !/^evt_\w+$/.test(event.id) ||
        typeof event.type !== 'string' ||
        event.livemode !== false ||
        !event.data?.object
      )
        throw new Error();
      return event;
    } catch {
      throw new BadRequestException('Evento sandbox inválido.');
    }
  }
}
