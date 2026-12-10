import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { api } from '../../shared/api/client';
import { Icon } from '../../shared/ui/Icon';
import type { components } from '../../shared/api/schema';
import { AssessmentReview, RecordedAnswer } from './AssessmentReview';

type Assessment = components['schemas']['AssessmentSummaryDto'];
type Run = components['schemas']['RunResultDto'];
type RunItem = components['schemas']['RunItemDto'];
type RunSummary = components['schemas']['RunSummaryDto'];

function pendingAnswers(run: Run, drafts: Record<string, string>) {
  return Object.fromEntries(
    run.items.flatMap((item) => {
      const draft = drafts[item.id];
      return draft !== undefined && draft !== (item.answer ?? '')
        ? [[item.id, draft] as const]
        : [];
    }),
  );
}

function AssessmentCountdown({
  expiresAt,
  onElapsed,
}: {
  expiresAt: string;
  onElapsed: (expiresAt: string) => void;
}) {
  const deadline = Date.parse(expiresAt);
  const [seconds, setSeconds] = useState(() =>
    Math.max(0, Math.ceil((deadline - Date.now()) / 1000)),
  );
  useEffect(() => {
    const timer = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setSeconds(remaining);
      if (!remaining) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [deadline]);
  useEffect(() => {
    const timer = window.setTimeout(
      () => onElapsed(expiresAt),
      Math.max(0, deadline - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [deadline, expiresAt, onElapsed]);
  return (
    <p>
      Tempo restante: {Math.floor(seconds / 60)} min {seconds % 60} s
    </p>
  );
}

export function AssessmentsPanel({
  visible,
  onDirtyChange,
  onCopyAvailableChange,
  onBusyChange,
}: {
  visible: boolean;
  onDirtyChange: (dirty: boolean) => void;
  onCopyAvailableChange: (available: boolean) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [checkedAt, setCheckedAt] = useState(0);
  const [items, setItems] = useState<Assessment[] | null>(null);
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [{ run, drafts }, setAttempt] = useState<{
    run: Run | null;
    drafts: Record<string, string>;
  }>({ run: null, drafts: {} });
  const [position, setPosition] = useState(0);
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const [answeringClosed, setAnsweringClosed] = useState(false);
  const [pending, setPending] = useState('');
  const busy = pending !== '';
  const [elapsedDeadline, setElapsedDeadline] = useState<string | null>(null);
  const onElapsed = useCallback(
    (expiresAt: string) => setElapsedDeadline(expiresAt),
    [],
  );
  const runDeadlineElapsed =
    elapsedDeadline !== null && elapsedDeadline === run?.expiresAt;
  const [catalogError, setCatalogError] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [retry, setRetry] = useState(0);
  const runId = run?.id;
  const runStatus = run?.status;
  const available = items?.filter(
    (item) => !runs.some((attempt) => attempt.assessmentId === item.id),
  );
  const canEdit = run?.status === 'ACTIVE' && !answeringClosed;
  const item = run?.items[position];
  const answer = item ? (drafts[item.id] ?? item.answer ?? '') : '';
  const localChanges =
    run?.items.filter(({ id }) => drafts[id] !== undefined) ?? [];
  const registered =
    run?.items.filter(({ answer }) => answer !== null).length ?? 0;
  const dirty = localChanges.length > 0;
  useLayoutEffect(() => {
    if (visible && runId) stepHeading.current?.focus();
  }, [visible, runId, position, canEdit]);
  useLayoutEffect(() => {
    onDirtyChange(canEdit && dirty);
    onCopyAvailableChange(!canEdit && dirty);
    return () => {
      onDirtyChange(false);
      onCopyAvailableChange(false);
    };
  }, [canEdit, dirty, onDirtyChange, onCopyAvailableChange]);
  useEffect(() => {
    onBusyChange(busy);
    return () => onBusyChange(false);
  }, [busy, onBusyChange]);
  useEffect(() => {
    if (!visible) return;
    let active = true;
    void Promise.all([
      api.GET('/api/assessments'),
      api.GET('/api/assessment-runs'),
    ])
      .then(([catalog, attempts]) => {
        if (
          !catalog.response.ok ||
          !catalog.data ||
          !attempts.response.ok ||
          !attempts.data
        )
          throw new Error();
        if (active) {
          setCheckedAt(Date.now());
          setItems(catalog.data);
          setRuns(attempts.data);
          setCatalogError('');
        }
      })
      .catch(() => {
        if (active) setCatalogError('Não foi possível carregar as provas.');
      });
    return () => {
      active = false;
    };
  }, [retry, visible]);
  useEffect(() => {
    if (
      !visible ||
      !runId ||
      busy ||
      (runStatus !== 'ACTIVE' && runStatus !== 'GRADING')
    )
      return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll(id: string) {
      try {
        const { data, response } = await api.GET('/api/assessment-runs/{id}', {
          params: { path: { id } },
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (response.ok && data) {
          // Atualiza as respostas oficiais sem descartar edições pendentes.
          setAttempt((current) =>
            current.run?.id === id && current.run.status === runStatus
              ? { run: data, drafts: pendingAnswers(data, current.drafts) }
              : current,
          );
          if (data.status !== runStatus) {
            setRuns((current) =>
              current.map((attempt) =>
                attempt.id === id
                  ? { ...attempt, finishedAt: data.finishedAt }
                  : attempt,
              ),
            );
            return;
          }
        }
      } catch {
        // Uma falha transitória mantém o estado visível e permite nova consulta.
      }
      if (!controller.signal.aborted)
        timer = setTimeout(() => void poll(id), 5000);
    }
    timer = setTimeout(
      () => void poll(runId),
      runDeadlineElapsed && runStatus === 'ACTIVE' ? 0 : 5000,
    );
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [visible, runId, runStatus, busy, runDeadlineElapsed]);
  function showRun(data: Run, opening = false) {
    setAttempt((current) => ({
      run: data,
      drafts: opening ? {} : pendingAnswers(data, current.drafts),
    }));
    setRuns((current) =>
      current.map((attempt) =>
        attempt.id === data.id
          ? {
              ...attempt,
              finishedAt: data.finishedAt,
              expiresAt: data.expiresAt,
            }
          : attempt,
      ),
    );
    if (opening) {
      setAnsweringClosed(false);
      const unanswered = data.items.findIndex(({ answer }) => answer === null);
      setPosition(unanswered === -1 ? data.items.length : unanswered);
    }
  }
  function changeAnswer(item: RunItem, value: string) {
    setAttempt((current) => {
      const nextDrafts = { ...current.drafts, [item.id]: value };
      if (value === (item.answer ?? '')) delete nextDrafts[item.id];
      return { ...current, drafts: nextDrafts };
    });
  }
  function goTo(index: number) {
    setPosition(index);
    setError('');
    setMessage('');
  }
  async function open(id: string, existing: boolean) {
    if (dirty && !window.confirm('Descartar respostas ainda não salvas?'))
      return;
    if (
      !existing &&
      !window.confirm(
        'A prova tem uma tentativa por aluno. Ao iniciar, as questões são definidas conforme seu desempenho, quando houver histórico suficiente, e o prazo começa. Continuar?',
      )
    )
      return;
    setPending(existing ? 'Consultando tentativa...' : 'Iniciando prova...');
    setCatalogError('');
    setError('');
    setMessage('');
    try {
      const { data, response } = existing
        ? await api.GET('/api/assessment-runs/{id}', {
            params: { path: { id } },
          })
        : await api.POST('/api/assessments/{id}/runs', {
            params: { path: { id } },
          });
      if (!response.ok || !data) throw new Error();
      showRun(data, true);
      if (!existing)
        setRuns((current) => [
          {
            id: data.id,
            assessmentId: id,
            title: data.title,
            finishedAt: data.finishedAt,
            expiresAt: data.expiresAt,
          },
          ...current.filter((item) => item.id !== data.id),
        ]);
    } catch {
      setCatalogError(
        'Não foi possível iniciar ou retomar a prova. Verifique seu acesso e tente novamente.',
      );
    } finally {
      setPending('');
    }
  }
  async function save(itemIds: string[], advance = false) {
    if (!run || !canEdit || busy || itemIds.length === 0) return;
    setPending(
      itemIds.length === 1 ? 'Salvando resposta...' : 'Salvando respostas...',
    );
    setError('');
    setMessage('');
    try {
      for (const itemId of itemIds) {
        const answer = drafts[itemId];
        const { response } = await api.PUT(
          '/api/assessment-runs/{id}/items/{itemId}',
          { params: { path: { id: run.id, itemId } }, body: { answer } },
        );
        if (response.status === 409) {
          setAnsweringClosed(true);
          return;
        }
        if (!response.ok) throw new Error();
        setAttempt((current) => {
          if (current.run?.id !== run.id) return current;
          const nextDrafts = { ...current.drafts };
          delete nextDrafts[itemId];
          const items = current.run.items.map((item) =>
            item.id === itemId
              ? { ...item, answer: answer.trim() ? answer : null }
              : item,
          );
          return {
            run: { ...current.run, items },
            drafts: nextDrafts,
          };
        });
      }
      if (advance) setPosition(position + 1);
      setMessage(
        itemIds.length > 1
          ? 'Respostas salvas.'
          : drafts[itemIds[0]].trim()
            ? 'Resposta salva.'
            : 'Resposta removida.',
      );
    } catch {
      setError(
        itemIds.length === 1
          ? 'Não foi possível salvar a resposta. Sua edição continua na tela para tentar novamente.'
          : 'Não foi possível salvar todas as respostas. As alterações pendentes continuam na tela.',
      );
    } finally {
      setPending('');
    }
  }
  async function refresh(finish: boolean) {
    if (!run || (finish && !canEdit)) return;
    if (finish && dirty) return;
    if (
      finish &&
      !window.confirm(
        registered === run.items.length
          ? 'Enviar as respostas registradas e encerrar a prova?'
          : `Encerrar a prova com ${run.items.length - registered} questão(ões) sem resposta? Elas contam como incorretas.`,
      )
    )
      return;
    setPending(finish ? 'Encerrando prova...' : 'Consultando resultado...');
    setError('');
    setMessage('');
    try {
      const result = finish
        ? await api.POST('/api/assessment-runs/{id}/finish', {
            params: { path: { id: run.id } },
          })
        : await api.GET('/api/assessment-runs/{id}', {
            params: { path: { id: run.id } },
          });
      if (!result.response.ok || !result.data) throw new Error();
      showRun(result.data);
    } catch {
      setError('Não foi possível atualizar a prova. Tente novamente.');
    } finally {
      setPending('');
    }
  }
  return (
    <section aria-labelledby="assessments-heading">
      {pending && <p role="status">{pending}</p>}
      <div className="panel-heading">
        <div>
          <p className="panel-kicker">Avaliações</p>
          <h2 id="assessments-heading">Prova de fogo</h2>
          <p>Consulte as provas disponíveis e acompanhe seu resultado.</p>
        </div>
        <span className="panel-icon" aria-hidden="true">
          <Icon name="check" />
        </span>
      </div>
      {catalogError && (
        <p role="alert">
          {catalogError}{' '}
          {!items && (
            <button onClick={() => setRetry((n) => n + 1)}>
              Tentar novamente
            </button>
          )}
        </p>
      )}
      {!items && !catalogError && <p>Carregando provas...</p>}
      {available?.length === 0 && runs.length === 0 && (
        <p>Nenhuma prova disponível no momento.</p>
      )}
      {(!!available?.length || runs.length > 0) && (
        <div className="cards-grid">
          {runs.map((attempt) => (
            <div className="info-card" key={attempt.id}>
              <h3>{attempt.title}</h3>
              <button
                disabled={busy || runId === attempt.id}
                onClick={() => void open(attempt.id, true)}
              >
                {attempt.finishedAt ||
                (attempt.expiresAt &&
                  Date.parse(attempt.expiresAt) <= checkedAt)
                  ? 'Ver resultado'
                  : attempt.expiresAt
                    ? 'Retomar prova'
                    : 'Abrir tentativa'}
              </button>
            </div>
          ))}
          {available?.map((item) => (
            <div className="info-card" key={item.id}>
              <h3>{item.title}</h3>
              <p>Duração: {Math.ceil(item.durationSeconds / 60)} min</p>
              <button disabled={busy} onClick={() => void open(item.id, false)}>
                Iniciar prova
              </button>
            </div>
          ))}
        </div>
      )}
      {run && (
        <div className="assessment-run">
          <h3>{run.title}</h3>
          <p>Prazo: {new Date(run.expiresAt).toLocaleString('pt-BR')}</p>
          {canEdit && (
            <>
              {visible && (
                <AssessmentCountdown
                  key={run.expiresAt}
                  expiresAt={run.expiresAt}
                  onElapsed={onElapsed}
                />
              )}
              <p>
                {registered} de {run.items.length} questões com resposta salva
              </p>
            </>
          )}
          <p role="status" aria-label="Situação da prova">
            {run.status === 'ACTIVE'
              ? answeringClosed
                ? 'Prova encerrada. Aguardando resultado.'
                : 'Em andamento'
              : run.status === 'GRADING'
                ? 'Correção em andamento'
                : run.status === 'ERROR'
                  ? 'Resultado indisponível por falha na correção'
                  : `Resultado: ${run.scorePercent?.toLocaleString('pt-BR')}%`}
          </p>
          {canEdit && item && (
            <article className="info-card assessment-item">
              <h4 ref={stepHeading} tabIndex={-1}>
                Questão {position + 1} de {run.items.length} — {item.title}
              </h4>
              <p className="preserve-lines">{item.content}</p>
              {item.kind === 'MULTIPLE_CHOICE' ? (
                <fieldset disabled={busy}>
                  <legend>Alternativas</legend>
                  {item.choiceOptions.map((text, choice) => (
                    <label className="choice-option" key={choice}>
                      <input
                        type="radio"
                        name={`assessment-${item.id}`}
                        checked={answer === String(choice)}
                        onChange={() => changeAnswer(item, String(choice))}
                      />{' '}
                      <span className="preserve-lines">{text}</span>
                    </label>
                  ))}
                </fieldset>
              ) : (
                <>
                  {item.starterCode && (
                    <details key={item.id} open>
                      <summary>Código inicial</summary>
                      <pre>
                        <code>{item.starterCode}</code>
                      </pre>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          if (
                            answer &&
                            !window.confirm(
                              'Substituir sua resposta pelo código inicial?',
                            )
                          )
                            return;
                          changeAnswer(item, item.starterCode ?? '');
                        }}
                      >
                        Usar código inicial
                      </button>
                    </details>
                  )}
                  <label className="stacked-field">
                    Sua resposta em C
                    <textarea
                      rows={12}
                      maxLength={65536}
                      value={answer}
                      onChange={(event) =>
                        changeAnswer(item, event.target.value)
                      }
                      disabled={busy}
                    />
                  </label>
                </>
              )}
              {item.kind === 'CODING' &&
              item.answer !== null &&
              drafts[item.id] === undefined ? (
                <p>Código registrado exibido no editor.</p>
              ) : (
                <div>
                  <strong>Resposta registrada</strong>
                  <div>
                    <RecordedAnswer item={item} />
                  </div>
                </div>
              )}
              {drafts[item.id] !== undefined && (
                <p className="unsaved-note">Alterações não salvas</p>
              )}
              <div className="button-row">
                <button
                  disabled={busy || position === 0}
                  onClick={() => goTo(position - 1)}
                >
                  Questão anterior
                </button>
                <button
                  disabled={busy || drafts[item.id] === undefined}
                  onClick={() => void save([item.id], true)}
                >
                  Salvar resposta e avançar
                </button>
                <button disabled={busy} onClick={() => goTo(position + 1)}>
                  {position + 1 === run.items.length
                    ? drafts[item.id] !== undefined
                      ? 'Revisar sem salvar'
                      : 'Revisar prova'
                    : drafts[item.id] !== undefined
                      ? 'Avançar sem salvar'
                      : 'Próxima questão'}
                </button>
              </div>
            </article>
          )}
          {canEdit && !item && (
            <section aria-labelledby="assessment-review-heading">
              <h4
                id="assessment-review-heading"
                ref={stepHeading}
                tabIndex={-1}
              >
                Revise suas respostas
              </h4>
              {dirty && (
                <p>Salve as alterações pendentes antes de encerrar a prova.</p>
              )}
              <AssessmentReview
                items={run.items}
                drafts={drafts}
                onEdit={goTo}
                disabled={busy}
              />
            </section>
          )}
          {run.finishedAt && (
            <section aria-labelledby="assessment-results-heading">
              <h4
                id="assessment-results-heading"
                ref={stepHeading}
                tabIndex={-1}
              >
                Gabarito da prova
              </h4>
              <AssessmentReview
                items={run.items}
                drafts={drafts}
                disabled={busy}
              />
            </section>
          )}
          {error && <p role="alert">{error}</p>}
          <p role="status" aria-label="Confirmação de salvamento">
            {message}
          </p>
          <div className="button-row">
            {canEdit && (
              <>
                {item && position + 1 !== run.items.length && (
                  <button
                    disabled={busy}
                    onClick={() => goTo(run.items.length)}
                  >
                    Revisar prova
                  </button>
                )}
                <button
                  disabled={busy || !dirty}
                  onClick={() => void save(localChanges.map(({ id }) => id))}
                >
                  Salvar todas as alterações
                </button>
              </>
            )}
            <button disabled={busy} onClick={() => void refresh(false)}>
              Atualizar prova
            </button>
            {canEdit && !item && (
              <>
                <button
                  disabled={busy}
                  onClick={() => goTo(run.items.length - 1)}
                >
                  Questão anterior
                </button>
                <button
                  disabled={busy || dirty}
                  onClick={() => void refresh(true)}
                >
                  Encerrar prova
                </button>
              </>
            )}
          </div>
          {!canEdit && dirty && (
            <section aria-labelledby="assessment-local-answers">
              <h4 id="assessment-local-answers">Respostas não salvas</h4>
              <p>
                As alterações ficam disponíveis para cópia nesta tela. A nota
                considera apenas as respostas salvas no prazo.
              </p>
              {localChanges.map((item) =>
                item.kind === 'MULTIPLE_CHOICE' ? (
                  <p key={item.id}>
                    <strong>{item.title}</strong>{' '}
                    {item.choiceOptions[Number(drafts[item.id])]}
                  </p>
                ) : (
                  <label className="stacked-field" key={item.id}>
                    Código não salvo de {item.title}
                    <textarea rows={8} readOnly value={drafts[item.id] ?? ''} />
                  </label>
                ),
              )}
            </section>
          )}
        </div>
      )}
    </section>
  );
}
