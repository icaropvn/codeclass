import { useEffect, useState } from 'react';
import { api } from '../../shared/api/client';
import type { components } from '../../shared/api/schema';
import { ClassroomsPanel } from '../classrooms/ClassroomsPanel';

type Plan = components['schemas']['PlanStatusDto'];

export function AcademicTestPlan() {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    void api
      .GET('/api/plans/academic-test')
      .then(({ data, response }) => {
        if (!response.ok || !data) throw new Error('Plano indisponível');
        if (active) {
          setPlan(data);
          setError(false);
        }
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [retry]);

  async function change(active: boolean) {
    setBusy(true);
    setError(false);
    try {
      const { data, response } = await api.PUT('/api/plans/academic-test', {
        body: { active },
      });
      if (!response.ok || !data) throw new Error('Plano indisponível');
      setPlan(data);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  if (plan && !plan.available && !error) return null;
  return (
    <section aria-labelledby="academic-plan-title">
      <h2 id="academic-plan-title">Plano Acadêmico de teste</h2>
      {plan?.available && (
        <>
          <p>{plan.active ? 'Ativo' : 'Inativo'} · Sem cobrança</p>
          <button disabled={busy} onClick={() => void change(!plan.active)}>
            {plan.active ? 'Desativar plano de teste' : 'Ativar plano de teste'}
          </button>
        </>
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
      {plan?.active && <ClassroomsPanel />}
    </section>
  );
}
