import { useEffect, useLayoutEffect, useState } from 'react';
import { api } from '../../shared/api/client';
import { Icon } from '../../shared/ui/Icon';
import type { components } from '../../shared/api/schema';

type Assessment = components['schemas']['AssessmentSummaryDto'];
type Run = components['schemas']['RunResultDto'];
type RunSummary = components['schemas']['RunSummaryDto'];

function AssessmentCountdown({ expiresAt }: { expiresAt: string }) {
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
  const [run, setRun] = useState<Run | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState<Record<string, string>>({});
  const [answeringClosed, setAnsweringClosed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [retry, setRetry] = useState(0);
  const runId = run?.id;
  const runStatus = run?.status;
  const available = items?.filter(
    (item) => !runs.some((attempt) => attempt.assessmentId === item.id),
  );
  const canEdit = run?.status === 'ACTIVE' && !answeringClosed;
  const localChanges =
    run?.items.filter((item) => answers[item.id] !== saved[item.id]) ?? [];
  const dirty = localChanges.length > 0;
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
          setError('');
        }
      })
      .catch(() => {
        if (active) setError('Não foi possível carregar as provas.');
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
          // Atualizações em segundo plano preservam o formulário e sua base local.
          setRun((current) =>
            current?.id === id && current.status === runStatus ? data : current,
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
    timer = setTimeout(() => void poll(runId), 5000);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [visible, runId, runStatus, busy]);
  function showRun(data: Run) {
    setRun(data);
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
    // A consulta atualiza o resultado oficial sem substituir a cópia local.
    if (run?.id === data.id && (answeringClosed || data.status !== 'ACTIVE'))
      return;
    setAnsweringClosed(false);
    const values = Object.fromEntries(
      data.items.map((item) => [item.id, item.answer ?? '']),
    );
    setAnswers(values);
    setSaved(values);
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
    setBusy(true);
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
      showRun(data);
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
      setError(
        'Não foi possível iniciar ou retomar a prova. Verifique seu acesso e tente novamente.',
      );
    } finally {
      setBusy(false);
    }
  }
  async function save(itemIds: string[]) {
    if (!run || !canEdit || busy || itemIds.length === 0) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      for (const itemId of itemIds) {
        const answer = answers[itemId];
        const { response } = await api.PUT(
          '/api/assessment-runs/{id}/items/{itemId}',
          { params: { path: { id: run.id, itemId } }, body: { answer } },
        );
        if (response.status === 409) {
          setAnsweringClosed(true);
          return;
        }
        if (!response.ok) throw new Error();
        setSaved((current) => ({ ...current, [itemId]: answer }));
      }
      setMessage(
        itemIds.length === 1 ? 'Resposta salva.' : 'Respostas salvas.',
      );
    } catch {
      setError(
        'Não foi possível salvar todas as respostas selecionadas. Confira o prazo e seu acesso. As alterações pendentes permanecem na tela.',
      );
    } finally {
      setBusy(false);
    }
  }
  async function refresh(finish: boolean) {
    if (!run || (finish && !canEdit)) return;
    if (canEdit && dirty) {
      setError('Salve as respostas alteradas antes de atualizar ou encerrar.');
      return;
    }
    if (
      finish &&
      !window.confirm(
        'Encerrar a prova? Questões não respondidas contam como incorretas.',
      )
    )
      return;
    setBusy(true);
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
      setBusy(false);
    }
  }
  return (
    <section aria-labelledby="assessments-heading">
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
      {error && (
        <p role="alert">
          {error}{' '}
          {!items && (
            <button onClick={() => setRetry((n) => n + 1)}>
              Tentar novamente
            </button>
          )}
        </p>
      )}
      {!items && !error && <p>Carregando provas...</p>}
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
                />
              )}
              <p>
                {run.items.filter((item) => saved[item.id]?.trim()).length} de{' '}
                {run.items.length} questões com resposta salva
              </p>
            </>
          )}
          <p role="status">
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
          {canEdit &&
            run.items.map((item, index) => (
              <div className="info-card assessment-item" key={item.id}>
                <h4>
                  {index + 1}. {item.title}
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
                          checked={answers[item.id] === String(choice)}
                          onChange={() =>
                            setAnswers((current) => ({
                              ...current,
                              [item.id]: String(choice),
                            }))
                          }
                        />{' '}
                        {text}
                      </label>
                    ))}
                  </fieldset>
                ) : (
                  <>
                    {item.starterCode && (
                      <details open>
                        <summary>Código inicial</summary>
                        <pre>
                          <code>{item.starterCode}</code>
                        </pre>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            if (
                              answers[item.id] &&
                              !window.confirm(
                                'Substituir sua resposta pelo código inicial?',
                              )
                            )
                              return;
                            setAnswers((current) => ({
                              ...current,
                              [item.id]: item.starterCode!,
                            }));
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
                        value={answers[item.id] ?? ''}
                        onChange={(event) => {
                          const answer = event.target.value;
                          setAnswers((current) => ({
                            ...current,
                            [item.id]: answer,
                          }));
                        }}
                        disabled={busy}
                      />
                    </label>
                  </>
                )}
                <button
                  disabled={
                    busy ||
                    answers[item.id] === saved[item.id] ||
                    (item.kind === 'MULTIPLE_CHOICE' && answers[item.id] === '')
                  }
                  onClick={() => void save([item.id])}
                >
                  Salvar resposta
                </button>
                {answers[item.id] !== saved[item.id] && (
                  <span className="unsaved-note"> Alterações não salvas</span>
                )}
              </div>
            ))}
          {message && <p role="status">{message}</p>}
          <div className="button-row">
            {canEdit && (
              <button
                disabled={busy || !dirty}
                onClick={() => void save(localChanges.map(({ id }) => id))}
              >
                Salvar todas as alterações
              </button>
            )}
            <button
              disabled={busy || (canEdit && dirty)}
              onClick={() => void refresh(false)}
            >
              Atualizar prova
            </button>
            {canEdit && (
              <button
                disabled={busy || dirty}
                onClick={() => void refresh(true)}
              >
                Encerrar prova
              </button>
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
                    {item.choiceOptions[Number(answers[item.id])]}
                  </p>
                ) : (
                  <label className="stacked-field" key={item.id}>
                    Código não salvo de {item.title}
                    <textarea
                      rows={8}
                      readOnly
                      value={answers[item.id] ?? ''}
                    />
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
