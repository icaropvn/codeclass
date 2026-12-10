import { useEffect, useState } from 'react';
import { api } from '../../shared/api/client';
import type { components } from '../../shared/api/schema';
import { ClassroomsPanel } from '../classrooms/ClassroomsPanel';
import { planNames, type LearningPlan as PlanName } from './plan-names';
import { Icon } from '../../shared/ui/Icon';
import { SubscriptionPanel } from './SubscriptionPanel';
type Plan = components['schemas']['PlanStatusDto'];
type LearningPlan = components['schemas']['LearningPlanDto'];

export function AcademicTestPlan({
  beforePlanChange,
  onPlanChanged,
  onPlanLoaded,
  onOpenPlans,
  revision,
  view,
  plansVisible,
  onPlanConfirmed,
  canLeaveSession,
}: {
  beforePlanChange: () => Promise<boolean>;
  onPlanChanged: () => void;
  onPlanLoaded: (plan: PlanName | null) => void;
  view: 'plans' | 'classrooms';
  onOpenPlans: () => void;
  revision: number;
  plansVisible: boolean;
  onPlanConfirmed: (plan: Exclude<PlanName, 'ENTUSIASTA'>) => void;
  canLeaveSession: () => Promise<boolean>;
}) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const [learning, setLearning] = useState<LearningPlan | null>(null);
  const [selected, setSelected] = useState<LearningPlan['plan']>('ENTUSIASTA');

  useEffect(() => {
    let active = true;
    let latestRequest = 0;
    const refreshPlan = () => {
      const request = ++latestRequest;
      return Promise.all([
        api.GET('/api/plans/academic-test'),
        api.GET('/api/plans/learning-test'),
      ])
        .then(([academic, personal]) => {
          if (
            !academic.response.ok ||
            !academic.data ||
            !personal.response.ok ||
            !personal.data
          )
            throw new Error('Plano indisponível');
          if (active && request === latestRequest) {
            setPlan(academic.data);
            setLearning(personal.data);
            setSelected(personal.data.plan);
            onPlanLoaded(personal.data.plan);
            setError(false);
          }
        })
        .catch(() => {
          if (active && request === latestRequest) {
            setPlan(null);
            setLearning(null);
            setError(true);
            onPlanLoaded(null);
          }
        });
    };
    const revalidate = () => {
      void refreshPlan();
    };
    revalidate();
    if (view === 'classrooms') window.addEventListener('focus', revalidate);
    return () => {
      active = false;
      window.removeEventListener('focus', revalidate);
    };
  }, [retry, revision, onPlanLoaded, view]);

  async function change(active: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      if (!(await beforePlanChange())) return;
      setError(false);
      const { data, response } = await api.PUT('/api/plans/academic-test', {
        body: { active },
      });
      if (!response.ok || !data) throw new Error('Plano indisponível');
      setPlan(data);
      setRetry((value) => value + 1);
      onPlanChanged();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  async function selectPlan(next: PlanName) {
    if (busy) return;
    setBusy(true);
    try {
      if (!(await beforePlanChange())) return;
      setError(false);
      const { data, response } = await api.PUT('/api/plans/learning-test', {
        body: { plan: next },
      });
      if (!response.ok || !data) throw new Error('Plano indisponível');
      setLearning(data);
      setSelected(data.plan);
      setRetry((value) => value + 1);
      onPlanLoaded(data.plan);
      setPlan({ available: data.available, active: data.plan === 'ACADEMICO' });
      onPlanChanged();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {busy && (view === 'classrooms' || plansVisible) && (
        <p role="status">Alterando plano de teste...</p>
      )}
      <SubscriptionPanel
        visible={plansVisible}
        effectivePlan={learning?.plan ?? null}
        onPlanConfirmed={onPlanConfirmed}
        canLeave={canLeaveSession}
        localSelection={
          learning?.available ? { busy, choose: selectPlan } : undefined
        }
      />
      {(!plan || plan.available || error) && (
        <section
          className={
            view === 'plans' ? 'plan-test-tools' : 'classroom-management'
          }
          aria-label={view === 'plans' ? 'Plano Acadêmico de teste' : undefined}
        >
          <div hidden={view !== 'plans'}>
            <div className="plan-test-heading">
              <h2>Plano Acadêmico de teste</h2>
              {learning?.available && (
                <p>
                  Sem cobrança · Plano de aprendizagem atual:{' '}
                  {planNames[learning.plan]}.
                </p>
              )}
              {plan?.available && learning?.available && (
                <span
                  className={plan.active ? 'room-status active' : 'room-status'}
                >
                  {plan.active ? 'Ativo' : 'Inativo'} para gestão de turmas
                </span>
              )}
            </div>
            {plan?.available && learning?.available && (
              <div className="plan-test-controls">
                <label>
                  Plano de aprendizagem de teste{' '}
                  <select
                    value={selected}
                    disabled={busy}
                    onChange={(event) =>
                      setSelected(event.target.value as LearningPlan['plan'])
                    }
                  >
                    <option value="ENTUSIASTA">Entusiasta</option>
                    <option value="ESTUDANTE">Estudante</option>
                    <option value="ACADEMICO">Acadêmico</option>
                  </select>
                </label>{' '}
                <button
                  disabled={busy || !learning || selected === learning.plan}
                  onClick={() => void selectPlan(selected)}
                >
                  Selecionar plano de teste
                </button>
                <button
                  disabled={busy}
                  onClick={() => void change(!plan.active)}
                >
                  {plan.active
                    ? 'Desativar plano de teste'
                    : 'Ativar plano de teste'}
                </button>
              </div>
            )}
            {plan?.available && learning && !learning.available && (
              <p>O plano é gerenciado pela assinatura.</p>
            )}
            {!plan && !error && <p>Carregando plano...</p>}
            {error && (
              <p>
                Não foi possível carregar ou atualizar o plano.{' '}
                <button
                  disabled={busy}
                  onClick={() => setRetry((value) => value + 1)}
                >
                  Tentar novamente
                </button>
              </p>
            )}
          </div>
          <div hidden={view !== 'classrooms'}>
            {plan?.active ? (
              <ClassroomsPanel />
            ) : plan ? (
              <div className="classroom-upgrade">
                <span className="panel-icon">
                  <Icon name="group" />
                </span>
                <div>
                  <h2>Turmas que gerencio</h2>
                  <p>
                    Crie turmas, atribua atividades e acompanhe seus alunos com
                    o plano Acadêmico.
                  </p>
                </div>
                <button className="action action-primary" onClick={onOpenPlans}>
                  Conhecer o plano Acadêmico
                </button>
              </div>
            ) : error ? (
              <p role="alert">
                Não foi possível verificar seu plano.{' '}
                <button onClick={() => setRetry((value) => value + 1)}>
                  Tentar novamente
                </button>
              </p>
            ) : null}
          </div>
        </section>
      )}
    </>
  );
}
