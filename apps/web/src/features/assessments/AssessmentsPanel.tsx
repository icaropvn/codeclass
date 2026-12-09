import { useEffect, useLayoutEffect, useState } from 'react';
import { api } from '../../shared/api/client';
import { Icon } from '../../shared/ui/Icon';
import type { components } from '../../shared/api/schema';

type Assessment = components['schemas']['AssessmentSummaryDto'];
type Run = components['schemas']['RunResultDto'];

export function AssessmentsPanel({
  onDirtyChange,
  onCopyAvailableChange,
  onBusyChange,
}: {
  onDirtyChange: (dirty: boolean) => void;
  onCopyAvailableChange: (available: boolean) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [items, setItems] = useState<Assessment[] | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState<Record<string, string>>({});
  const [answeringClosed, setAnsweringClosed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [retry, setRetry] = useState(0);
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
    let active = true;
    void api
      .GET('/api/assessments')
      .then(({ data, response }) => {
        if (!response.ok || !data) throw new Error();
        if (active) {
          setItems(data);
          setError('');
        }
      })
      .catch(() => {
        if (active) setError('Não foi possível carregar as provas.');
      });
    return () => {
      active = false;
    };
  }, [retry]);
  function showRun(data: Run) {
    setRun(data);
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
  async function start(id: string) {
    if (dirty && !window.confirm('Descartar respostas ainda não salvas?'))
      return;
    if (
      !window.confirm(
        'A prova tem uma tentativa por aluno e o prazo começa ao iniciar. Se já começou, a tentativa será retomada. Continuar?',
      )
    )
      return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const { data, response } = await api.POST('/api/assessments/{id}/runs', {
        params: { path: { id } },
      });
      if (!response.ok || !data) throw new Error();
      showRun(data);
    } catch {
      setError(
        'Não foi possível iniciar ou retomar a prova. Verifique seu acesso e tente novamente.',
      );
    } finally {
      setBusy(false);
    }
  }
  async function save(itemId: string) {
    if (!run || !canEdit) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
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
      setMessage('Resposta salva.');
    } catch {
      setError(
        'Não foi possível salvar a resposta. Confira o prazo e seu acesso; o texto permanece na tela.',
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
      {items?.length === 0 && <p>Nenhuma prova disponível no momento.</p>}
      {items && items.length > 0 && (
        <div className="cards-grid">
          {items.map((item) => (
            <div className="info-card" key={item.id}>
              <h3>{item.title}</h3>
              <p>Duração: {Math.ceil(item.durationSeconds / 60)} min</p>
              <button disabled={busy} onClick={() => void start(item.id)}>
                Iniciar ou retomar
              </button>
            </div>
          ))}
        </div>
      )}
      {run && (
        <div className="assessment-run">
          <h3>{run.title}</h3>
          <p>Prazo: {new Date(run.expiresAt).toLocaleString('pt-BR')}</p>
          <p role="status">
            {run.status === 'ACTIVE'
              ? answeringClosed
                ? 'Prazo encerrado. Atualize a prova para consultar o resultado.'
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
                  onClick={() => void save(item.id)}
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
