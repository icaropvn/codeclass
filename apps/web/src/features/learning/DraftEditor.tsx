import { useEffect, useState } from 'react';
import Editor, { loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor/editor';
import 'monaco-editor/languages/definitions/cpp/register';
import EditorWorker from 'monaco-editor/editor/editor.worker?worker';
import { api } from '../../shared/api/client';
import type { components } from '../../shared/api/schema';

self.MonacoEnvironment = { getWorker: () => new EditorWorker() };
loader.config({ monaco });

type Activity = components['schemas']['ActivityDetailDto'];

export default function DraftEditor({
  activity,
  disabled,
  onDirtyChange,
  onBusyChange,
}: {
  activity: Activity;
  disabled: boolean;
  onDirtyChange: (dirty: boolean) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [code, setCode] = useState('');
  const [savedCode, setSavedCode] = useState('');
  const [version, setVersion] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    onBusyChange(true);
    void api
      .GET('/api/tracks/{trackId}/activities/{activityId}/draft', {
        params: {
          path: { trackId: activity.trackId, activityId: activity.id },
        },
      })
      .then(({ data, response }) => {
        if (!response.ok || !data) throw new Error('Rascunho indisponível');
        if (!active) return;
        const initial = data.sourceCode ?? activity.starterCode ?? '';
        setCode(initial);
        setSavedCode(initial);
        setVersion(data.version);
        setLoaded(true);
        setError('');
        onDirtyChange(false);
      })
      .catch(() => {
        if (active)
          setError(
            'Não foi possível carregar o rascunho. Verifique sua sessão e tente novamente.',
          );
      })
      .finally(() => {
        if (active) onBusyChange(false);
      });
    return () => {
      active = false;
      onBusyChange(false);
    };
  }, [
    activity.id,
    activity.trackId,
    activity.starterCode,
    attempt,
    onBusyChange,
    onDirtyChange,
  ]);

  async function save() {
    setSaving(true);
    onBusyChange(true);
    setError('');
    setMessage('');
    try {
      const { data, response } = await api.PUT(
        '/api/tracks/{trackId}/activities/{activityId}/draft',
        {
          params: {
            path: { trackId: activity.trackId, activityId: activity.id },
          },
          body: { sourceCode: code, expectedVersion: version },
        },
      );
      if (response.status === 409) {
        setError(
          'O rascunho foi alterado em outra sessão. Copie seu código antes de recarregar a atividade.',
        );
        return;
      }
      if (!response.ok || !data) throw new Error('Falha ao salvar');
      setVersion(data.version);
      setSavedCode(code);
      onDirtyChange(false);
      setMessage('Rascunho salvo.');
    } catch {
      setError(
        'Não foi possível salvar. Verifique sua sessão, o tamanho do código e tente novamente.',
      );
    } finally {
      setSaving(false);
      onBusyChange(false);
    }
  }

  if (!loaded)
    return (
      <section aria-label="Rascunho de código">
        {error ? (
          <>
            <p role="alert">{error}</p>
            <button onClick={() => setAttempt((value) => value + 1)}>
              Tentar novamente
            </button>
          </>
        ) : (
          <p role="status">Carregando rascunho...</p>
        )}
      </section>
    );

  return (
    <section aria-label="Rascunho de código">
      <h3>Seu código em C</h3>
      <Editor
        height="300px"
        language="c"
        value={code}
        loading={<p role="status">Carregando editor...</p>}
        options={{
          ariaLabel: 'Editor de código em C',
          minimap: { enabled: false },
          readOnly: saving || disabled,
          automaticLayout: true,
        }}
        onChange={(value) => {
          const next = value ?? '';
          setCode(next);
          onDirtyChange(next !== savedCode);
          setMessage('');
        }}
      />
      <button
        disabled={
          saving || disabled || (version !== null && code === savedCode)
        }
        onClick={() => void save()}
      >
        Salvar rascunho
      </button>
      {code !== savedCode && <p>Alterações não salvas.</p>}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
