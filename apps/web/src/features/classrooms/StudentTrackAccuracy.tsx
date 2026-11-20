import { useState } from 'react';
import { api } from '../../shared/api/client';
import { useVisibleLoad } from '../../shared/ui/useVisibleLoad';
import type { components } from '../../shared/api/schema';

type Accuracy = components['schemas']['ClassroomStudentTrackAccuracyDto'];

export function StudentTrackAccuracy({
  classroomId,
  revision = 0,
  studentId,
}: {
  classroomId: string;
  revision?: number;
  studentId: string;
}) {
  const [items, setItems] = useState<Accuracy[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function load() {
    setBusy(true);
    setError(false);
    try {
      const { data, response } = await api.GET(
        '/api/classrooms/{classroomId}/members/{studentId}/track-accuracy',
        { params: { path: { classroomId, studentId } } },
      );
      if (!response.ok || !data) throw new Error();
      setItems(data);
    } catch {
      setItems(null);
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
    <div ref={ref} aria-busy={busy}>
      <button disabled={busy} onClick={() => void refresh()}>
        Consultar acertos por trilha
      </button>
      {!items && !error && <p>Carregando acertos por trilha...</p>}
      {items?.length === 0 && (
        <p>
          Nenhuma tentativa avaliada após a entrada e a atribuição na turma.
        </p>
      )}
      {items && items.length > 0 && (
        <>
          <p>
            Acertos nas atividades atribuídas da turma, considerando tentativas
            avaliadas após a entrada e a atribuição:
          </p>
          <ul>
            {items.map((item, index) => (
              <li key={`${item.trackTitle}:${index}`}>
                {item.trackTitle}:{' '}
                {item.accuracyPercent.toLocaleString('pt-BR')}% ({item.correct}{' '}
                de {item.attempts} tentativas avaliadas).
              </li>
            ))}
          </ul>
        </>
      )}
      {error && (
        <p role="alert">
          Não foi possível consultar os acertos por trilha. Tente novamente.
        </p>
      )}
    </div>
  );
}
