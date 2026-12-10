import { useState } from 'react';
import { api } from '../../shared/api/client';
import { useVisibleLoad } from '../../shared/ui/useVisibleLoad';
import type { components } from '../../shared/api/schema';
import { ClassroomInsights } from './ClassroomInsights';

type Summary = components['schemas']['ClassroomCollectiveDto'];
type Accuracy = components['schemas']['ClassroomAccuracyDto'];
export function ClassroomSummary({
  classroomId,
  revision = 0,
}: {
  classroomId: string;
  revision?: number;
}) {
  const [items, setItems] = useState<Summary[] | null>(null);
  const [accuracy, setAccuracy] = useState<Accuracy | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function load() {
    setBusy(true);
    setError(false);
    try {
      const [summaryResult, accuracyResult] = await Promise.all([
        api.GET('/api/classrooms/{classroomId}/summary', {
          params: { path: { classroomId } },
        }),
        api.GET('/api/classrooms/{classroomId}/accuracy', {
          params: { path: { classroomId } },
        }),
      ]);
      if (
        !summaryResult.response.ok ||
        !summaryResult.data ||
        !accuracyResult.response.ok ||
        !accuracyResult.data
      )
        throw new Error();
      setItems(summaryResult.data);
      setAccuracy(accuracyResult.data);
    } catch {
      setItems(null);
      setAccuracy(null);
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  const { ref, refresh } = useVisibleLoad<HTMLDivElement>(
    () => load(),
    true,
    revision,
  );
  return (
    <div className="room-report-body" ref={ref} aria-busy={busy}>
      <div>
        <button
          className="room-refresh"
          disabled={busy}
          onClick={() => void refresh()}
        >
          Consultar resumo da turma
        </button>
        {!accuracy && !error && <p>Carregando resumo da turma...</p>}
        {accuracy && (
          <p>
            {accuracy.accuracyPercent === null
              ? 'Ainda não há tentativas avaliadas para calcular a média de acertos.'
              : `Média de acertos: ${accuracy.accuracyPercent.toLocaleString('pt-BR')}% (média das taxas de ${accuracy.studentCount} ${accuracy.studentCount === 1 ? 'aluno' : 'alunos'} com tentativas avaliadas).`}
          </p>
        )}
        {items?.length === 0 && <p>Nenhuma atividade atribuída.</p>}
        {items && items.length > 0 && (
          <ul className="room-progress-list">
            {items.map((item) => (
              <li key={item.id}>
                <strong>{item.activityTitle}</strong>
                <span>{item.trackTitle}</span>
                <p>
                  {item.completedCount} de {item.studentCount}{' '}
                  {item.studentCount === 1
                    ? 'aluno concluiu.'
                    : 'alunos concluíram.'}{' '}
                  {item.completionPercent === null
                    ? 'Percentual indisponível: turma sem alunos.'
                    : `${item.completionPercent.toLocaleString('pt-BR')}% de conclusão.`}
                </p>
                {item.studentCount > 0 && (
                  <meter
                    aria-label={`Conclusão de ${item.activityTitle} na trilha ${item.trackTitle}`}
                    min={0}
                    max={item.studentCount}
                    value={item.completedCount}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
        {error && (
          <p role="alert">
            Não foi possível consultar o resumo. Tente novamente.
          </p>
        )}
      </div>
      <ClassroomInsights classroomId={classroomId} revision={revision} />
    </div>
  );
}
