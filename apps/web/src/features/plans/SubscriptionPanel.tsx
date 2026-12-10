import { useRef, useState } from 'react';
import { api, isAccessFailure } from '../../shared/api/client';
import { Icon } from '../../shared/ui/Icon';
import { useVisibleLoad } from '../../shared/ui/useVisibleLoad';
import entusiasta from '../../assets/plano-entusiasta.webp';
import estudante from '../../assets/plano-estudante.webp';
import academico from '../../assets/plano-academico.webp';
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
      if (!response.ok || !data) {
        if (isAccessFailure(response)) setStatus(null);
        throw new Error();
      }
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
  const { ref, refresh } = useVisibleLoad<HTMLElement>(load, true);
  return (
    <section ref={ref} aria-busy={busy} aria-labelledby="subscription-heading">
      <div className="panel-heading">
        <div>
          <p className="panel-kicker">Sua conta</p>
          <h2 id="subscription-heading">Assinatura</h2>
          <p>Consulte sua assinatura e acesse o ambiente de testes.</p>
        </div>
        <span className="panel-icon" aria-hidden="true">
          <Icon name="bolt" />
        </span>
      </div>
      <div className="plan-cards">
        <article
          className={
            status?.plan === 'ENTUSIASTA'
              ? 'plan-card plan-current'
              : 'plan-card'
          }
        >
          <div className="plan-cover">
            <img src={entusiasta} alt="" />
          </div>
          <div>
            <h3>Entusiasta</h3>
            <p>Primeiros passos na programação.</p>
            <ul>
              <li>Prévia das três primeiras atividades de introdução a C</li>
            </ul>
          </div>
        </article>
        <article
          className={
            status?.plan === 'ESTUDANTE' && status.status === 'active'
              ? 'plan-card plan-current'
              : 'plan-card'
          }
        >
          <div className="plan-cover">
            <img src={estudante} alt="" />
          </div>
          <div>
            <h3>Estudante</h3>
            <p>Continue estudando no seu ritmo.</p>
            <ul>
              <li>Acesso ao catálogo completo</li>
            </ul>
          </div>
        </article>
        <article
          className={
            status?.plan === 'ACADEMICO' && status.status === 'active'
              ? 'plan-card plan-current'
              : 'plan-card'
          }
        >
          <div className="plan-cover">
            <img src={academico} alt="" />
          </div>
          <div>
            <h3>Acadêmico</h3>
            <p>Estude e acompanhe suas turmas.</p>
            <ul>
              <li>Acesso ao catálogo completo</li>
              <li>Gestão de turmas</li>
            </ul>
          </div>
        </article>
      </div>
      <button disabled={busy} onClick={() => void refresh()}>
        Consultar assinatura
      </button>
      {!status && !error && <p>Carregando assinatura...</p>}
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
                <img className="plan-button-art" src={estudante} alt="" />
                Checkout Estudante
              </button>
              <button
                disabled={busy}
                onClick={() => void checkout('ACADEMICO')}
              >
                <img className="plan-button-art" src={academico} alt="" />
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
