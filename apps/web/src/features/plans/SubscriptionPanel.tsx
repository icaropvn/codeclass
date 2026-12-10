import { useEffect, useRef, useState } from 'react';
import { api, isAccessFailure } from '../../shared/api/client';
import { Icon } from '../../shared/ui/Icon';
import { useVisibleLoad } from '../../shared/ui/useVisibleLoad';
import entusiasta from '../../assets/plano-entusiasta.webp';
import estudante from '../../assets/plano-estudante.webp';
import academico from '../../assets/plano-academico.webp';
import { planNames, type LearningPlan } from './plan-names';
import type { components } from '../../shared/api/schema';
type Status = components['schemas']['BillingStatusDto'];
type Plan = 'ESTUDANTE' | 'ACADEMICO';
const checkoutStatuses = ['inactive', 'canceled', 'incomplete_expired'];
const statusLabels: Record<string, string> = {
  inactive: 'Sem assinatura paga',
  active: 'Ativa',
  canceled: 'Cancelada',
  incomplete: 'Pagamento pendente',
  incomplete_expired: 'Contratação expirada',
  past_due: 'Pagamento em atraso',
  unpaid: 'Pagamento não concluído',
  paused: 'Pausada',
  trialing: 'Em período de teste',
};

const plans = [
  {
    id: 'ENTUSIASTA',
    image: entusiasta,
    description: 'Primeiros passos na programação.',
    benefits: ['Prévia das três primeiras atividades de introdução a C'],
  },
  {
    id: 'ESTUDANTE',
    image: estudante,
    description: 'Continue estudando no seu ritmo.',
    benefits: ['Acesso ao catálogo completo'],
  },
  {
    id: 'ACADEMICO',
    image: academico,
    description: 'Estude e acompanhe suas turmas.',
    benefits: ['Acesso ao catálogo completo', 'Gestão de turmas'],
  },
] as const;

export function SubscriptionPanel({
  canLeave,
  visible,
  effectivePlan,
  onPlanConfirmed,
}: {
  visible: boolean;
  effectivePlan: LearningPlan | null;
  onPlanConfirmed: (plan: Plan) => void;
  canLeave: () => Promise<boolean>;
}) {
  const [result, setResult] = useState<Status | 'disabled' | null>(null);
  const billingDisabled = result === 'disabled';
  const status = result === 'disabled' ? null : result;
  const [checkoutReturn, setCheckoutReturn] = useState(() =>
    new URLSearchParams(window.location.search).get('assinatura'),
  );
  const [checkedAt, setCheckedAt] = useState(0);
  const [polling, setPolling] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const request = useRef<{ plan: Plan; key: string } | null>(null);
  const paidPlan =
    status?.status === 'active' &&
    status.validUntil &&
    Date.parse(status.validUntil) > checkedAt &&
    (status.plan === 'ESTUDANTE' || status.plan === 'ACADEMICO')
      ? status.plan
      : null;
  const currentPlan = status ? (paidPlan ?? 'ENTUSIASTA') : effectivePlan;
  const canCheckout = !!status && checkoutStatuses.includes(status.status);
  const awaitingConfirmation =
    checkoutReturn === 'sucesso' && !paidPlan && !billingDisabled;

  async function load() {
    setBusy(true);
    setError('');
    try {
      const { data, response } = await api.GET('/api/billing/subscription');
      if (response.status === 204) {
        setResult('disabled');
        return;
      }
      if (!response.ok || !data) {
        if (isAccessFailure(response)) setResult(null);
        throw new Error();
      }
      setCheckedAt(Date.now());
      setResult(data);
    } catch {
      setResult((current) => (current === 'disabled' ? null : current));
      setError('Não foi possível consultar a assinatura. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }
  async function checkout(plan: Plan) {
    if (busy || !canCheckout) return;
    setBusy(true);
    try {
      if (!(await canLeave())) return;
      if (!request.current || request.current.plan !== plan)
        request.current = { plan, key: crypto.randomUUID() };
      setError('');
      setMessage('');
      const { data, response } = await api.POST('/api/billing/checkout', {
        body: { plan, requestKey: request.current.key },
      });
      if (response.status === 409) {
        setError(
          'Já existe uma contratação ou assinatura em andamento. Consulte a assinatura e tente novamente.',
        );
        return;
      }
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
      setMessage('Cancelamento solicitado para o fim do período vigente.');
      await load();
    } catch {
      setError('Não foi possível solicitar o cancelamento. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }
  const { ref, refresh } = useVisibleLoad<HTMLElement>(load, true);

  useEffect(() => {
    if (!visible || !awaitingConfirmation || !polling) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) void refresh();
    }, 4000);
    const timeout = window.setTimeout(() => setPolling(false), 60000);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(timeout);
    };
  }, [visible, awaitingConfirmation, polling, refresh]);

  useEffect(() => {
    if (
      !visible ||
      (checkoutReturn !== 'cancelada' &&
        !(checkoutReturn === 'sucesso' && paidPlan))
    )
      return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('assinatura') !== checkoutReturn) return;
    url.searchParams.delete('assinatura');
    window.history.replaceState(window.history.state, '', url);
    if (checkoutReturn === 'sucesso' && paidPlan) onPlanConfirmed(paidPlan);
  }, [visible, checkoutReturn, paidPlan, onPlanConfirmed]);

  return (
    <section ref={ref} aria-busy={busy} aria-labelledby="subscription-heading">
      <div className="panel-heading">
        <div>
          <p className="panel-kicker">Sua conta</p>
          <h2 id="subscription-heading">Assinatura</h2>
          <p>Confira os recursos de cada plano.</p>
        </div>
        <span className="panel-icon" aria-hidden="true">
          <Icon name="bolt" />
        </span>
      </div>
      {checkoutReturn === 'cancelada' && (
        <p role="status">
          Contratação interrompida. Você pode voltar à escolha do plano.
        </p>
      )}
      {checkoutReturn === 'sucesso' && paidPlan && (
        <p role="status">
          Assinatura confirmada. Seu plano {planNames[paidPlan]} está ativo.
        </p>
      )}
      {awaitingConfirmation && (
        <p role="status">
          {polling
            ? 'Aguardando confirmação da assinatura.'
            : 'A confirmação ainda não chegou. Consulte a assinatura novamente daqui a pouco.'}
        </p>
      )}
      <div className="plan-cards">
        {plans.map(({ id, image, description, benefits }) => (
          <article
            key={id}
            aria-labelledby={`plan-${id}`}
            className={
              id === currentPlan ? 'plan-card plan-current' : 'plan-card'
            }
          >
            <div className="plan-cover">
              <img src={image} alt="" />
            </div>
            <div>
              <h3 id={`plan-${id}`}>{planNames[id]}</h3>
              {id === currentPlan && (
                <p className="plan-label">Seu plano atual</p>
              )}
              <p>{description}</p>
              <ul>
                {benefits.map((benefit) => (
                  <li key={benefit}>{benefit}</li>
                ))}
              </ul>
              {id !== 'ENTUSIASTA' && canCheckout && !awaitingConfirmation && (
                <button
                  disabled={busy}
                  onClick={() => {
                    setCheckoutReturn(null);
                    void checkout(id);
                  }}
                >
                  Escolher {planNames[id]}
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
      {status && !canCheckout && (
        <p>
          A troca direta entre planos está indisponível durante a assinatura
          vigente.
        </p>
      )}
      {billingDisabled ? (
        <p role="status">As assinaturas estão desativadas neste ambiente.</p>
      ) : (
        <>
          <button disabled={busy} onClick={() => void refresh()}>
            Consultar assinatura
          </button>
          {!status && !error && <p>Carregando assinatura...</p>}
        </>
      )}
      {status && (
        <>
          <div className="info-card subscription-status">
            <h3>Situação da assinatura</h3>
            <p>
              Situação: {statusLabels[status.status] ?? 'Em verificação'}
              {status.cancelAtPeriodEnd && ' · cancelamento ao fim do período'}
            </p>
            {status.validUntil && (
              <p>
                Válido até{' '}
                {new Date(status.validUntil).toLocaleDateString('pt-BR')}.
              </p>
            )}
          </div>
          {!canCheckout && !status.cancelAtPeriodEnd && (
            <button disabled={busy} onClick={() => void cancel()}>
              Cancelar renovação
            </button>
          )}
        </>
      )}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
