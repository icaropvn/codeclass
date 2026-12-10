import { useRef, useState } from 'react';
import { api } from '../../shared/api/client';
import type { components } from '../../shared/api/schema';

type Activity = components['schemas']['ActivityDetailDto'];

export function ChoiceActivity({
  activity,
  onProgressChanged,
}: {
  activity: Activity;
  onProgressChanged: () => void;
}) {
  const [option, setOption] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const request = useRef<{ option: number; key: string } | null>(null);

  async function submit() {
    if (option === null || busy) return;
    if (!request.current || request.current.option !== option)
      request.current = { option, key: crypto.randomUUID() };
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const { data, response } = await api.POST(
        '/api/tracks/{trackId}/activities/{activityId}/answers',
        {
          params: {
            path: { trackId: activity.trackId, activityId: activity.id },
          },
          body: {
            option,
            requestKey: request.current.key,
            contentVersion: activity.contentVersion,
          },
        },
      );
      if (!response.ok || !data) {
        if (response.status === 409)
          throw new Error(
            'Houve um conflito ao enviar a resposta. Reabra a atividade antes de tentar novamente.',
          );
        throw new Error('Não foi possível enviar a resposta. Tente novamente.');
      }
      setMessage(
        data.status === 'ACCEPTED'
          ? 'Resposta correta. Atividade concluída!'
          : 'Resposta incorreta. Você pode tentar novamente.',
      );
      request.current = null;
      onProgressChanged();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível enviar a resposta. Tente novamente.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="choice-panel" aria-labelledby="choice-title">
      <h3 id="choice-title">Escolha uma alternativa</h3>
      <fieldset disabled={busy}>
        <legend>Alternativas</legend>
        {activity.choiceOptions.map((text, index) => (
          <label className="choice-option" key={index}>
            <input
              type="radio"
              name="choice-answer"
              checked={option === index}
              onChange={() => setOption(index)}
            />{' '}
            {text}
          </label>
        ))}
      </fieldset>
      <button
        type="button"
        disabled={option === null || busy}
        onClick={() => void submit()}
      >
        Enviar resposta
      </button>
      {busy && <p role="status">Enviando resposta...</p>}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
