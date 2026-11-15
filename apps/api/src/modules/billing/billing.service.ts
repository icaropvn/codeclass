import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../platform/database/prisma.service';
import {
  billingConfig,
  StripeClient,
  type StripeSubscription,
} from './stripe-client';
@Injectable()
export class BillingService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(StripeClient) private readonly stripe: StripeClient,
  ) {}
  async status(userId: string) {
    billingConfig();
    const row = await this.prisma.subscription.findUnique({
      where: { userId },
    });
    return row
      ? {
          plan: row.plan,
          status: row.status,
          validUntil: row.validUntil,
          cancelAtPeriodEnd: row.cancelAtPeriodEnd,
        }
      : {
          plan: 'ENTUSIASTA',
          status: 'inactive',
          validUntil: null,
          cancelAtPeriodEnd: false,
        };
  }
  checkout(
    userId: string,
    plan: 'ESTUDANTE' | 'ACADEMICO',
    requestKey: string,
  ) {
    const config = billingConfig();
    const origin = process.env.FRONTEND_ORIGIN ?? 'http://127.0.0.1:5173';
    return this.prisma.$transaction(
      async (tx) => {
        const users = await tx.$queryRaw<
          Array<{ id: string; email: string }>
        >`SELECT id,email FROM "User" WHERE id=${userId}::uuid FOR UPDATE`;
        if (!users[0]) throw new NotFoundException();
        let local = await tx.subscription.findUnique({ where: { userId } });
        if (
          local?.subscriptionId &&
          !['canceled', 'incomplete_expired', 'inactive'].includes(local.status)
        )
          throw new ConflictException(
            'Já existe assinatura. Cancele-a antes de contratar outra.',
          );
        if (!local?.customerId) {
          const customer = await this.stripe.request<{ id: string }>(
            'customers',
            { email: users[0].email, 'metadata[userId]': userId },
            `customer-${userId}`,
          );
          local = await tx.subscription.upsert({
            where: { userId },
            create: { userId, customerId: customer.id },
            update: { customerId: customer.id },
          });
        }
        const sessions = await this.stripe.request<{
          data: Array<{ id: string; url: string; metadata: { plan: string } }>;
        }>(
          `checkout/sessions?customer=${encodeURIComponent(local!.customerId!)}&status=open&limit=100`,
        );
        if (sessions.data.length) {
          const existing = sessions.data[0];
          if (existing.metadata.plan !== plan)
            throw new ConflictException(
              'Existe contratação pendente de outro plano.',
            );
          return { url: existing.url };
        }
        const session = await this.stripe.request<{ url: string }>(
          'checkout/sessions',
          {
            customer: local!.customerId!,
            mode: 'subscription',
            'line_items[0][price]':
              plan === 'ESTUDANTE' ? config.student : config.academic,
            'line_items[0][quantity]': '1',
            success_url: `${origin}/?assinatura=sucesso`,
            cancel_url: `${origin}/?assinatura=cancelada`,
            'metadata[plan]': plan,
            'subscription_data[metadata][userId]': userId,
          },
          `checkout-${userId}-${requestKey}`,
        );
        await tx.subscription.update({
          where: { userId },
          data: { checkoutKey: requestKey },
        });
        return { url: session.url };
      },
      { timeout: 20000 },
    );
  }
  cancel(userId: string) {
    billingConfig();
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM "User" WHERE id=${userId}::uuid FOR UPDATE`;
        const local = await tx.subscription.findUnique({ where: { userId } });
        if (!local?.subscriptionId)
          throw new NotFoundException('Assinatura não encontrada.');
        const sub = await this.stripe.request<StripeSubscription>(
          `subscriptions/${encodeURIComponent(local.subscriptionId)}`,
          { cancel_at_period_end: 'true' },
          `cancel-${local.subscriptionId}`,
        );
        await this.save(tx, userId, local.customerId!, sub);
        return { cancelAtPeriodEnd: sub.cancel_at_period_end };
      },
      { timeout: 15000 },
    );
  }
  private async save(
    tx: Prisma.TransactionClient,
    userId: string,
    customerId: string,
    sub: StripeSubscription,
  ) {
    const config = billingConfig();
    if (
      sub.livemode !== false ||
      sub.customer !== customerId ||
      sub.items.data.length !== 1 ||
      sub.items.has_more
    )
      throw new ServiceUnavailableException('Assinatura sandbox incompatível.');
    const item = sub.items.data[0];
    const plan =
      item.price.id === config.student
        ? 'ESTUDANTE'
        : item.price.id === config.academic
          ? 'ACADEMICO'
          : 'ENTUSIASTA';
    const validUntil = new Date(item.current_period_end * 1000);
    if (!Number.isFinite(validUntil.getTime()))
      throw new ServiceUnavailableException('Período de assinatura inválido.');
    await tx.subscription.update({
      where: { userId },
      data: {
        subscriptionId: sub.id,
        stripeCreatedAt: sub.created,
        plan,
        status: sub.status,
        validUntil,
        cancelAtPeriodEnd: sub.cancel_at_period_end,
      },
    });
  }
  async webhook(raw: Buffer, signature: string | undefined) {
    const event = this.stripe.verify(raw, signature);
    const object = event.data.object;
    if (
      !event.type.startsWith('customer.subscription.') &&
      !event.type.startsWith('invoice.')
    )
      return { received: true };
    const customer =
      typeof object.customer === 'string' ? object.customer : null;
    if (!customer)
      throw new ServiceUnavailableException('Cliente do evento ausente.');
    const local = await this.prisma.subscription.findUnique({
      where: { customerId: customer },
    });
    if (!local) return { received: true };
    return this.prisma.$transaction(
      async (tx) => {
        // Fetch only after locking: delayed events cannot overwrite newer state.
        await tx.$queryRaw`SELECT id FROM "User" WHERE id=${local.userId}::uuid FOR UPDATE`;
        if (await tx.billingEvent.findUnique({ where: { id: event.id } }))
          return { received: true };
        const parent = object.parent as
          { subscription_details?: { subscription?: string } } | undefined;
        const subId = event.type.startsWith('customer.subscription.')
          ? object.id
          : (parent?.subscription_details?.subscription ?? object.subscription);
        if (typeof subId !== 'string' || !/^sub_\w+$/.test(subId))
          return { received: true };
        const current = await tx.subscription.findUniqueOrThrow({
          where: { userId: local.userId },
        });
        const sub = await this.stripe.request<StripeSubscription>(
          `subscriptions/${encodeURIComponent(subId)}`,
        );
        if (current.subscriptionId && current.subscriptionId !== subId) {
          if (sub.created <= current.stripeCreatedAt) {
            await tx.billingEvent.create({ data: { id: event.id } });
            return { received: true };
          }
          if (
            !['canceled', 'incomplete_expired', 'inactive'].includes(
              current.status,
            )
          )
            throw new ConflictException('Outra assinatura está vinculada.');
        }
        await this.save(tx, local.userId, customer, sub);
        await tx.billingEvent.create({ data: { id: event.id } });
        return { received: true };
      },
      { timeout: 15000 },
    );
  }
}
