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
    description: 'Experimente os fundamentos de C.',
    highlights: [
      'Até 4 atividades iniciais em cada trilha',
      'Acesso às atividades que sua turma atribuir',
      'Missões diárias e desempenho',
    ],
  },
  {
    id: 'ESTUDANTE',
    image: estudante,
    description: 'Explore todas as trilhas de programação em C.',
    highlights: [
      'Catálogo completo de trilhas e atividades',
      'Progresso e histórico de estudo',
    ],
  },
  {
    id: 'ACADEMICO',
    image: academico,
    description: 'Estude e acompanhe seus alunos.',
    highlights: [
      'Catálogo completo de trilhas e atividades',
      'Criação de turmas, convites e acompanhamento',
    ],
  },
] as const;

const comparison = [
  {
    label: 'Atividades de estudo',
    access: ['Até 4 por trilha', 'Catálogo completo', 'Catálogo completo'],
  },
  { label: 'Participar de turmas por convite', access: [true, true, true] },
  { label: 'Missões diárias e desempenho', access: [true, true, true] },
  {
    label: 'Listas de desafios, Provas de Fogo e medalhas',
    access: [false, true, true],
  },
  { label: 'Criar turmas e convidar alunos', access: [false, false, true] },
  {
    label: 'Atribuir atividades e acompanhar alunos',
    access: [false, false, true],
  },
] as const;

export function SubscriptionPanel({
  canLeave,
  visible,
  effectivePlan,
  onPlanConfirmed,
  localSelection,
}: {
  visible: boolean;
  effectivePlan: LearningPlan | null;
  onPlanConfirmed: (plan: Plan) => void;
  canLeave: () => Promise<boolean>;
  localSelection?: {
    busy: boolean;
    choose: (plan: LearningPlan) => Promise<void>;
  };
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
    <section
      ref={ref}
      hidden={!visible}
      className="plan-overview"
      aria-busy={busy}
      aria-labelledby="subscription-heading"
    >
      <h2 id="subscription-heading" className="visually-hidden">
        Assinatura
      </h2>
      {checkoutReturn === 'cancelada' && (
        <p className="plan-feedback" role="status">
          Contratação interrompida. Você pode voltar à escolha do plano.
        </p>
      )}
      {checkoutReturn === 'sucesso' && paidPlan && (
        <p className="plan-feedback" role="status">
          Assinatura confirmada. Seu plano {planNames[paidPlan]} está ativo.
        </p>
      )}
      {awaitingConfirmation && (
        <p className="plan-feedback" role="status">
          {polling
            ? 'Aguardando confirmação da assinatura.'
            : 'A confirmação ainda não chegou. Consulte a assinatura novamente daqui a pouco.'}
        </p>
      )}
      {error && (
        <p className="plan-feedback" role="alert">
          {error}
        </p>
      )}
      <div className="plan-cards">
        {plans.map(({ id, image, description, highlights }) => (
          <article
            key={id}
            aria-labelledby={`plan-${id}`}
            className={
              id === currentPlan ? 'plan-card plan-current' : 'plan-card'
            }
          >
            <div className="plan-card-top">
              <img src={image} alt="" width="64" height="64" />
              {id === currentPlan && (
                <span className="plan-label">Seu plano atual</span>
              )}
            </div>
            <div className="plan-card-title">
              <h3 id={`plan-${id}`}>{planNames[id]}</h3>
              <p>{description}</p>
            </div>
            <ul>
              {highlights.map((benefit) => (
                <li key={benefit}>
                  <Icon name="check" />
                  {benefit}
                </li>
              ))}
            </ul>
            {billingDisabled && localSelection && id !== currentPlan && (
              <button
                className="plan-checkout"
                disabled={localSelection.busy}
                onClick={() => void localSelection.choose(id)}
              >
                Testar {planNames[id]}
              </button>
            )}
            {id !== 'ENTUSIASTA' && canCheckout && !awaitingConfirmation && (
              <button
                className="plan-checkout"
                disabled={busy}
                onClick={() => {
                  setCheckoutReturn(null);
                  void checkout(id);
                }}
              >
                Escolher {planNames[id]}
              </button>
            )}
          </article>
        ))}
      </div>
      <div className="plan-subscription">
        <div>
          <h3>Situação da assinatura</h3>
          {billingDisabled ? (
            <p role="status">
              As assinaturas estão desativadas neste ambiente.
            </p>
          ) : status ? (
            <>
              <p>
                <strong>
                  {statusLabels[status.status] ?? 'Em verificação'}
                </strong>
                {status.cancelAtPeriodEnd &&
                  ' · cancelamento ao fim do período'}
                {status.validUntil && (
                  <>
                    {' '}
                    · Válido até{' '}
                    {new Date(status.validUntil).toLocaleDateString('pt-BR')}.
                  </>
                )}
              </p>
              {!canCheckout && (
                <p>
                  A troca direta entre planos está indisponível durante a
                  assinatura vigente.
                </p>
              )}
            </>
          ) : !error ? (
            <p role="status">Carregando assinatura...</p>
          ) : (
            <p>A consulta da assinatura pode ser refeita.</p>
          )}
          {message && <p role="status">{message}</p>}
        </div>
        {!billingDisabled && (
          <div className="plan-subscription-actions">
            <button disabled={busy} onClick={() => void refresh()}>
              Consultar assinatura
            </button>
            {status && !canCheckout && !status.cancelAtPeriodEnd && (
              <button disabled={busy} onClick={() => void cancel()}>
                Cancelar renovação
              </button>
            )}
          </div>
        )}
      </div>
      <section
        className="plan-comparison"
        aria-labelledby="compare-plans-title"
      >
        <h3 id="compare-plans-title">Compare os planos</h3>
        <table aria-labelledby="compare-plans-title">
          <thead>
            <tr>
              <th scope="col">Recursos</th>
              {plans.map(({ id }) => (
                <th key={id} scope="col">
                  {planNames[id]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {comparison.map(({ label, access }) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                {access.map((value, index) => (
                  <td key={plans[index].id}>
                    {value === true ? (
                      <>
                        <Icon name="check" />
                        <span className="visually-hidden">Incluído</span>
                      </>
                    ) : value === false ? (
                      <>
                        <span aria-hidden="true">—</span>
                        <span className="visually-hidden">Indisponível</span>
                      </>
                    ) : (
                      value
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </section>
  );
}
