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
import type { EditorPreferences } from '../settings/useEditorPreferences';
import { useActiveTime } from './useActiveTime';
import { submissionMessages } from './submission-status';
import {
  isGrading,
  type PendingSubmission,
  type SubmissionUpdates,
} from './useSubmissionTracking';
import SubmissionFeedback from './SubmissionFeedback';
import { runBrowserCode, type BrowserReport } from './browser-code';
import BrowserValidationFeedback from './BrowserValidationFeedback';

self.MonacoEnvironment = { getWorker: () => new EditorWorker() };
loader.config({ monaco });

type Activity = components['schemas']['ActivityDetailDto'];
type Submission = components['schemas']['SubmissionDto'];

export default function DraftEditor({
  activity,
  preferences,
  disabled,
  onDirtyChange,
  onBusyChange,
  onProgressChanged,
  watchSubmission,
  submissionUpdates,
  saveRef,
}: {
  activity: Activity;
  preferences: EditorPreferences;
  disabled: boolean;
  onDirtyChange: (dirty: boolean) => void;
  onBusyChange: (busy: boolean) => void;
  onProgressChanged: () => void;
  watchSubmission: (submission: PendingSubmission) => void;
  submissionUpdates?: SubmissionUpdates;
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
  const [initialSubmission, setSubmission] = useState<Submission | null>(null);
  const update = initialSubmission && submissionUpdates?.[initialSubmission.id];
  const submission =
    initialSubmission && isGrading(initialSubmission.status)
      ? (update?.submission ?? initialSubmission)
      : initialSubmission;
  const [submissionError, setSubmissionError] = useState('');
  const [historyChecked, setHistoryChecked] = useState(false);
  const [historyError, setHistoryError] = useState(false);
  const [historyRetry, setHistoryRetry] = useState(0);
  const [delayedSubmissionId, setDelayedSubmissionId] = useState<string | null>(
    null,
  );
  const [submitting, setSubmitting] = useState(false);
  const pendingRequest = useRef<{
    key: string;
    code: string;
    report?: BrowserReport;
  } | null>(null);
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
    if (initialSubmission && isGrading(initialSubmission.status)) {
      watchSubmission({
        id: initialSubmission.id,
        trackId: activity.trackId,
        activityId: activity.id,
      });
    }
  }, [initialSubmission, activity.id, activity.trackId, watchSubmission]);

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

  const inputDisabled =
    saving || submitting || disabled || !historyChecked || historyError;

  async function submit() {
    if (inputDisabled || submittingRef.current || !activity.publicExample)
      return;
    submittingRef.current = true;
    setSubmitting(true);
    onBusyChange(true);
    setSubmissionError('');
    try {
      const activeTimeReliable = await activeTime.stopForSubmission();
      if (!pendingRequest.current || pendingRequest.current.code !== code)
        pendingRequest.current = { key: crypto.randomUUID(), code };
      const request = pendingRequest.current;
      if (!request.report) {
        try {
          request.report = await runBrowserCode({
            code,
            stdin: activity.publicExample.stdin,
          });
        } catch {
          activeTime.resume();
          setSubmissionError(
            'Não foi possível executar o compilador no navegador. Tente novamente.',
          );
          return;
        }
      }
      const result = await api.POST(
        '/api/tracks/{trackId}/activities/{activityId}/submissions',
        {
          params: {
            path: { trackId: activity.trackId, activityId: activity.id },
          },
          body: {
            requestKey: request.key,
            sourceCode: request.code,
            contentVersion: activity.contentVersion,
            activeTimeReliable,
            browserReport: request.report,
          },
          fetch: (request) =>
            fetch(request, {
              signal: AbortSignal.any([
                request.signal,
                AbortSignal.timeout(20_000),
              ]),
            }),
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
      pendingRequest.current = null;
      setSubmission(result.data);
      if (result.data.status !== 'ACCEPTED') activeTime.resume();
      onProgressChanged();
    } catch {
      activeTime.resume();
      setSubmissionError(
        'A execução terminou, mas não foi possível confirmar o registro. Tente validar novamente com o mesmo código.',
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
        theme={preferences.theme === 'dark' ? 'vs-dark' : 'vs'}
        value={code}
        loading={<p role="status">Carregando editor...</p>}
        options={{
          ariaLabel: 'Editor de código em C',
          fontSize: preferences.fontSize,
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
      {activity.publicExample ? (
        <button
          disabled={inputDisabled || !code.trim()}
          onClick={() => void submit()}
        >
          {submitting ? 'Validando no navegador...' : 'Validar no navegador'}
        </button>
      ) : (
        <p>
          Este exercício ainda não tem um exemplo público para validar no
          navegador.
        </p>
      )}
      <div className="grading-feedback" aria-label="Estado da correção">
        <p role="status">
          {!historyChecked
            ? 'Consultando suas tentativas...'
            : historyError
              ? 'Estado da correção indisponível.'
              : submitting
                ? 'Compilando, executando e salvando a validação.'
                : submission?.browserValidation
                  ? 'Resultado salvo.'
                  : submission
                    ? submissionMessages[submission.status]
                    : activity.publicExample
                      ? 'Pronto para validar no navegador.'
                      : ''}
        </p>
        {(submitting ||
          submission?.status === 'QUEUED' ||
          submission?.status === 'RUNNING') && (
          <progress
            aria-label={
              submitting ? 'Validando no navegador' : 'Aguardando correção'
            }
          />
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
        {!submitting && submission?.browserValidation && (
          <BrowserValidationFeedback result={submission.browserValidation} />
        )}
        {!submitting &&
          submission?.status === 'WRONG_ANSWER' &&
          !submission.browserValidation &&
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
        {(submissionError ||
          (isGrading(submissionStatus ?? 'RECORDED') && update?.error)) && (
          <p role="alert">{submissionError || update?.error}</p>
        )}
      </div>
    </section>
  );
}
