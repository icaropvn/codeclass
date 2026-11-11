import { useState } from 'react';
import { api } from '../../shared/api/client';
import type { components } from '../../shared/api/schema';

type Accuracy = components['schemas']['ClassroomStudentTrackAccuracyDto'];

export function StudentTrackAccuracy({
  classroomId,
  studentId,
}: {
  classroomId: string;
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

  return (
    <div>
      <button disabled={busy} onClick={() => void load()}>
        Consultar acertos por trilha
      </button>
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
