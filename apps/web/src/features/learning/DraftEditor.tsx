import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import Editor, { loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor/editor';
import 'monaco-editor/languages/definitions/cpp/register';
import EditorWorker from 'monaco-editor/editor/editor.worker?worker';
import { api } from '../../shared/api/client';
import type { components } from '../../shared/api/schema';
import { useActiveTime } from './useActiveTime';
import { submissionMessages } from './submission-status';
import SubmissionFeedback from './SubmissionFeedback';

self.MonacoEnvironment = { getWorker: () => new EditorWorker() };
loader.config({ monaco });

type Activity = components['schemas']['ActivityDetailDto'];
type Submission = components['schemas']['SubmissionDto'];

export default function DraftEditor({
  activity,
  disabled,
  onDirtyChange,
  onBusyChange,
  onProgressChanged,
  saveRef,
}: {
  activity: Activity;
  disabled: boolean;
  onDirtyChange: (dirty: boolean) => void;
  onBusyChange: (busy: boolean) => void;
  onProgressChanged: () => void;
  saveRef: RefObject<(() => Promise<boolean>) | null>;
}) {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [code, setCode] = useState('');
  const [savedCode, setSavedCode] = useState('');
  const [version, setVersion] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  const [draftVersionWarning, setDraftVersionWarning] = useState('');
  const [submission, setSubmission] = useState<Submission | null>(null);
  const [submissionError, setSubmissionError] = useState('');
  const [unresumableId, setUnresumableId] = useState<string | null>(null);
  const [historyChecked, setHistoryChecked] = useState(false);
  const [historyError, setHistoryError] = useState(false);
  const [historyRetry, setHistoryRetry] = useState(0);
  const [delayedSubmissionId, setDelayedSubmissionId] = useState<string | null>(
    null,
  );
  const [submitting, setSubmitting] = useState(false);
  const pendingRequest = useRef<{ key: string; code: string } | null>(null);
  const submittingRef = useRef(false);
  const submissionId = submission?.id;
  const submissionStatus = submission?.status;
  const submissionCreatedAt = submission?.createdAt;
  const activeTime = useActiveTime(
    activity.trackId,
    activity.id,
    submitting ||
      submissionStatus === 'QUEUED' ||
      submissionStatus === 'RUNNING' ||
      submissionStatus === 'ACCEPTED',
  );

  useEffect(() => {
    let active = true;
    void api
      .GET('/api/tracks/{trackId}/activities/{activityId}/submissions', {
        params: {
          path: { trackId: activity.trackId, activityId: activity.id },
        },
      })
      .then(({ data, response }) => {
        if (!response.ok || !data) throw new Error('Tentativas indisponíveis');
        if (active) {
          setSubmission((current) => current ?? data[0] ?? null);
          setHistoryError(false);
        }
      })
      .catch(() => {
        if (active) setHistoryError(true);
      })
      .finally(() => {
        if (active) setHistoryChecked(true);
      });
    return () => {
      active = false;
    };
  }, [activity.id, activity.trackId, historyRetry]);

  useEffect(() => {
    if (
      !submissionId ||
      !submissionStatus ||
      !submissionCreatedAt ||
      !['QUEUED', 'RUNNING'].includes(submissionStatus)
    )
      return;
    const createdAt = Date.parse(submissionCreatedAt);
    const delay = Number.isFinite(createdAt)
      ? Math.min(30_000, Math.max(0, 30_000 - (Date.now() - createdAt)))
      : 30_000;
    const timer = window.setTimeout(
      () => setDelayedSubmissionId(submissionId),
      delay,
    );
    return () => window.clearTimeout(timer);
  }, [submissionId, submissionStatus, submissionCreatedAt]);

  useEffect(() => {
    if (
      !submissionId ||
      !submissionStatus ||
      !['QUEUED', 'RUNNING'].includes(submissionStatus)
    )
      return;
    const id = submissionId;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const { data, response } = await api.GET(
          '/api/tracks/{trackId}/activities/{activityId}/submissions/{submissionId}',
          {
            params: {
              path: {
                trackId: activity.trackId,
                activityId: activity.id,
                submissionId: id,
              },
            },
          },
        );
        if (!response.ok || !data) throw new Error('Consulta indisponível');
        if (active) {
          setSubmission((current) => (current?.id === id ? data : current));
          setSubmissionError('');
        }
      } catch {
        if (active)
          setSubmissionError(
            'Não foi possível consultar a tentativa; nova consulta será feita.',
          );
      }
      if (active) timer = setTimeout(() => void poll(), 2000);
    };
    timer = setTimeout(() => void poll(), 2000);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [activity.id, activity.trackId, submissionId, submissionStatus]);

  useEffect(() => {
    if (
      submissionStatus &&
      !['RECORDED', 'QUEUED', 'RUNNING'].includes(submissionStatus)
    )
      onProgressChanged();
  }, [submissionId, submissionStatus, onProgressChanged]);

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
        setDraftVersionWarning(
          data.sourceCode === null
            ? ''
            : data.contentVersion == null
              ? 'Não foi possível identificar a versão da atividade usada neste rascunho. Confira o enunciado antes de continuar.'
              : data.contentVersion !== activity.contentVersion
                ? 'A atividade pode ter mudado desde que este rascunho foi salvo. Confira o enunciado antes de continuar.'
                : '',
        );
        setLoaded(true);
        setError('');
        setConflict(false);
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
    activity.contentVersion,
    attempt,
    onBusyChange,
    onDirtyChange,
  ]);

  const save = useCallback(async () => {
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
          body: {
            sourceCode: code,
            expectedVersion: version,
            contentVersion: activity.contentVersion,
          },
        },
      );
      if (response.status === 409) {
        setConflict(true);
        setError(
          'O rascunho foi alterado em outra sessão. Copie seu código antes de recarregar a atividade.',
        );
        return false;
      }
      if (!response.ok || !data) throw new Error('Falha ao salvar');
      setVersion(data.version);
      setSavedCode(code);
      onDirtyChange(false);
      setMessage('Rascunho salvo.');
      setConflict(false);
      return true;
    } catch {
      setError(
        'Não foi possível salvar. Verifique sua sessão, o tamanho do código e tente novamente.',
      );
      return false;
    } finally {
      setSaving(false);
      onBusyChange(false);
    }
  }, [
    activity.id,
    activity.trackId,
    activity.contentVersion,
    code,
    version,
    onBusyChange,
    onDirtyChange,
  ]);

  useEffect(() => {
    saveRef.current = save;
    return () => {
      saveRef.current = null;
    };
  }, [save, saveRef]);

  const recordedSubmission =
    submission?.status === 'RECORDED' && submission.id !== unresumableId
      ? submission
      : null;
  const codeChanged =
    recordedSubmission !== null && recordedSubmission.sourceCode !== code;
  const submitDisabled =
    saving ||
    submitting ||
    disabled ||
    !historyChecked ||
    historyError ||
    submissionStatus === 'QUEUED' ||
    submissionStatus === 'RUNNING';

  async function submit(resume?: Submission) {
    if (submitDisabled || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    onBusyChange(true);
    setSubmissionError('');
    try {
      let recorded = resume;
      if (!recorded) {
        const activeTimeReliable = await activeTime.stopForSubmission();
        if (!pendingRequest.current || pendingRequest.current.code !== code)
          pendingRequest.current = { key: crypto.randomUUID(), code };
        const result = await api.POST(
          '/api/tracks/{trackId}/activities/{activityId}/submissions',
          {
            params: {
              path: { trackId: activity.trackId, activityId: activity.id },
            },
            body: {
              requestKey: pendingRequest.current.key,
              sourceCode: pendingRequest.current.code,
              contentVersion: activity.contentVersion,
              activeTimeReliable,
            },
          },
        );
        if (result.response.status === 409) {
          pendingRequest.current = null;
          activeTime.resume();
          setSubmissionError(
            'A atividade pode ter sido alterada. Salve seu código e abra a atividade novamente antes de enviar.',
          );
          return;
        }
        if (!result.response.ok || !result.data)
          throw new Error('Registro indisponível');
        recorded = result.data;
        pendingRequest.current = null;
        setSubmission(recorded);
      }
      if (recorded.status === 'RECORDED') {
        const queued = await api.POST(
          '/api/tracks/{trackId}/activities/{activityId}/submissions/{submissionId}/queue',
          {
            params: {
              path: {
                trackId: activity.trackId,
                activityId: activity.id,
                submissionId: recorded.id,
              },
            },
          },
        );
        if (queued.error?.code === 'GRADING_QUEUE_FULL') {
          activeTime.resume();
          setSubmissionError(
            'A fila de correção está ocupada. Aguarde um pouco e tente enviar novamente.',
          );
          return;
        }
        if (queued.response.status === 409) {
          setUnresumableId(recorded.id);
          activeTime.resume();
          setSubmissionError(
            'Esta tentativa não pode ser retomada. Envie uma nova tentativa com o código atual.',
          );
          return;
        }
        if (!queued.response.ok || !queued.data)
          throw new Error('Fila indisponível');
        setSubmission(queued.data);
      }
      onProgressChanged();
    } catch {
      activeTime.resume();
      setSubmissionError(
        'Não foi possível confirmar o envio para correção. Confira o estado da tentativa e tente novamente.',
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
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
    <section
      aria-label="Rascunho de código"
      onKeyDown={activeTime.markActivity}
      onPointerDown={activeTime.markActivity}
      onInput={activeTime.markActivity}
    >
      <h3>Seu código em C</h3>
      {draftVersionWarning && <p role="status">{draftVersionWarning}</p>}
      <Editor
        height="300px"
        language="c"
        value={code}
        loading={<p role="status">Carregando editor...</p>}
        options={{
          ariaLabel: 'Editor de código em C',
          minimap: { enabled: false },
          readOnly: saving || submitting || disabled,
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
          saving ||
          submitting ||
          disabled ||
          (version !== null && code === savedCode)
        }
        onClick={() => void save()}
      >
        {saving ? 'Salvando rascunho...' : 'Salvar rascunho'}
      </button>
      {code !== savedCode && <p>Alterações não salvas.</p>}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      {conflict && (
        <button
          disabled={saving || disabled}
          onClick={() => {
            if (
              window.confirm(
                'Descartar as alterações locais e carregar o rascunho salvo?',
              )
            )
              setAttempt((value) => value + 1);
          }}
        >
          Descartar alterações locais
        </button>
      )}
      {recordedSubmission && (
        <button
          disabled={submitDisabled}
          onClick={() => void submit(recordedSubmission)}
        >
          Retomar envio
        </button>
      )}
      {(!recordedSubmission || codeChanged) && (
        <button disabled={submitDisabled} onClick={() => void submit()}>
          {submitting
            ? 'Enviando para correção...'
            : submissionStatus === 'RECORDED'
              ? 'Enviar nova tentativa'
              : 'Enviar para correção'}
        </button>
      )}
      {codeChanged && (
        <details>
          <summary>Código da tentativa registrada</summary>
          <pre>
            <code>{recordedSubmission.sourceCode}</code>
          </pre>
        </details>
      )}
      <div className="grading-feedback" aria-label="Estado da correção">
        <p role="status">
          {!historyChecked
            ? 'Consultando suas tentativas...'
            : historyError
              ? 'Estado da correção indisponível.'
              : submitting
                ? 'Enviando sua tentativa para correção. Aguarde.'
                : submission
                  ? submissionMessages[submission.status]
                  : 'Pronto para enviar seu código para correção.'}
        </p>
        {(submitting ||
          submission?.status === 'QUEUED' ||
          submission?.status === 'RUNNING') && (
          <progress aria-label="Aguardando correção" />
        )}
        {!submitting &&
          submission &&
          delayedSubmissionId === submission.id &&
          ['QUEUED', 'RUNNING'].includes(submission.status) && (
            <p>
              A tentativa foi enviada há algum tempo. A correção pode estar
              indisponível ou demorada; continuaremos consultando o resultado
              automaticamente.
            </p>
          )}
        {!submitting &&
          submission?.status === 'WRONG_ANSWER' &&
          (submission.feedback ? (
            <SubmissionFeedback feedback={submission.feedback} />
          ) : (
            <p>
              Detalhes não disponíveis nesta tentativa. Envie novamente para ver
              a comparação.
            </p>
          ))}
        {historyError && (
          <p role="alert">
            Não foi possível consultar suas tentativas.{' '}
            <button
              type="button"
              onClick={() => {
                setHistoryChecked(false);
                setHistoryError(false);
                setHistoryRetry((value) => value + 1);
              }}
            >
              Tentar novamente
            </button>
          </p>
        )}
        {submissionError && <p role="alert">{submissionError}</p>}
      </div>
    </section>
  );
}
