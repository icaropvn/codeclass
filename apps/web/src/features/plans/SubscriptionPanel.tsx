import { useRef, useState } from 'react';
import { api } from '../../shared/api/client';
import type { components } from '../../shared/api/schema';
type Status = components['schemas']['BillingStatusDto'];
type Plan = 'ESTUDANTE' | 'ACADEMICO';
export function SubscriptionPanel({
  canLeave,
}: {
  canLeave: () => Promise<boolean>;
}) {
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const request = useRef<{ plan: Plan; key: string } | null>(null);
  async function load() {
    setBusy(true);
    setError('');
    try {
      const { data, response } = await api.GET('/api/billing/subscription');
      if (!response.ok || !data) throw new Error();
      setStatus(data);
    } catch {
      setError(
        'Não foi possível consultar a assinatura. Verifique se o ambiente de testes está habilitado.',
      );
    } finally {
      setBusy(false);
    }
  }
  async function checkout(plan: Plan) {
    if (!(await canLeave())) return;
    if (!request.current || request.current.plan !== plan)
      request.current = { plan, key: crypto.randomUUID() };
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const { data, response } = await api.POST('/api/billing/checkout', {
        body: { plan, requestKey: request.current.key },
      });
      if (!response.ok || !data?.url) throw new Error();
      const url = new URL(data.url);
      if (url.protocol !== 'https:' || url.hostname !== 'checkout.stripe.com')
        throw new Error();
      window.location.assign(url.href);
    } catch {
      setError(
        'Não foi possível abrir o Checkout. Confira sua assinatura e tente novamente.',
      );
    } finally {
      setBusy(false);
    }
  }
  async function cancel() {
    if (
      !window.confirm(
        'Cancelar a renovação da assinatura ao fim do período atual?',
      )
    )
      return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const { response } = await api.POST('/api/billing/subscription/cancel');
      if (!response.ok) throw new Error();
      setMessage(
        'Cancelamento solicitado. Atualize a consulta para acompanhar a assinatura.',
      );
      await load();
    } catch {
      setError('Não foi possível solicitar o cancelamento. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-labelledby="subscription-heading">
      <div className="panel-heading">
        <div>
          <p className="panel-kicker">Sua conta</p>
          <h2 id="subscription-heading">Assinatura</h2>
          <p>Consulte sua assinatura e acesse o ambiente de testes.</p>
        </div>
        <span className="panel-icon" aria-hidden="true">
          ◇
        </span>
      </div>
      <button disabled={busy} onClick={() => void load()}>
        Consultar assinatura
      </button>
      {status && (
        <>
          <div className="info-card subscription-status">
            <h3>Plano {status.plan.toLocaleLowerCase('pt-BR')}</h3>
            <p>
              Situação: {status.status}
              {status.cancelAtPeriodEnd && ' · cancelamento ao fim do período'}
            </p>
            {status.validUntil && (
              <p>
                Válido até{' '}
                {new Date(status.validUntil).toLocaleDateString('pt-BR')}.
              </p>
            )}
          </div>
          {['inactive', 'canceled', 'incomplete_expired'].includes(
            status.status,
          ) ? (
            <div className="button-row">
              <button
                disabled={busy}
                onClick={() => void checkout('ESTUDANTE')}
              >
                Checkout Estudante
              </button>
              <button
                disabled={busy}
                onClick={() => void checkout('ACADEMICO')}
              >
                Checkout Acadêmico
              </button>
            </div>
          ) : (
            !status.cancelAtPeriodEnd && (
              <button disabled={busy} onClick={() => void cancel()}>
                Cancelar renovação
              </button>
            )
          )}
        </>
      )}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
