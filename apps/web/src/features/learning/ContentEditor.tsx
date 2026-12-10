import { useEffect, useLayoutEffect, useState, type FormEvent } from 'react';
import { api } from '../../shared/api/client';
import { useVisibleLoad } from '../../shared/ui/useVisibleLoad';
import type { components } from '../../shared/api/schema';

type Track = components['schemas']['ContentTrackDto'];
type Activity = components['schemas']['ContentActivityDto'];
type Version = components['schemas']['ContentVersionDto'];
type Change = 'EDITORIAL' | 'RELEVANT';

function ChoiceFields({
  options,
  onOptionsChange,
  correctOption,
  onCorrectChange,
}: {
  options: string[];
  onOptionsChange: (options: string[]) => void;
  correctOption: number | null;
  onCorrectChange: (index: number | null) => void;
}) {
  function changeOptions(next: string[]) {
    onOptionsChange(next);
    onCorrectChange(null);
  }
  return (
    <fieldset className="choice-editor">
      <legend>Alternativas e resposta correta</legend>
      <p>
        A resposta correta é informada somente ao salvar e não é recuperada do
        servidor. Alterações de alternativas ou resposta são relevantes.
      </p>
      {options.map((option, index) => (
        <div className="choice-edit-row" key={index}>
          <label>
            <input
              type="radio"
              name="correct-option"
              checked={correctOption === index}
              onChange={() => onCorrectChange(index)}
            />{' '}
            Correta
          </label>
          <label>
            Alternativa {index + 1}{' '}
            <input
              value={option}
              maxLength={1000}
              required
              onChange={(event) =>
                changeOptions(
                  options.map((item, i) =>
                    i === index ? event.target.value : item,
                  ),
                )
              }
            />
          </label>
          <button
            type="button"
            disabled={options.length <= 2}
            onClick={() => changeOptions(options.filter((_, i) => i !== index))}
          >
            Remover alternativa {index + 1}
          </button>
        </div>
      ))}
      <button
        type="button"
        disabled={options.length >= 10}
        onClick={() => changeOptions([...options, ''])}
      >
        Adicionar alternativa
      </button>
    </fieldset>
  );
}

export function ContentEditor({
  onDirtyChange,
  onBusyChange,
}: {
  onDirtyChange: (dirty: boolean) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [tracks, setTracks] = useState<Track[] | null>(null);
  const [activitySearch, setActivitySearch] = useState('');
  const [trackFilter, setTrackFilter] = useState('');
  const [publicationFilter, setPublicationFilter] = useState('');
  const searchTerm = activitySearch.trim().toLocaleLowerCase('pt-BR');
  const visibleTracks = tracks
    ?.filter((track) => !trackFilter || track.id === trackFilter)
    .map((track) => ({
      ...track,
      activities: track.activities.filter(
        (item) =>
          item.title.toLocaleLowerCase('pt-BR').includes(searchTerm) &&
          (!publicationFilter ||
            item.published === (publicationFilter === 'published')),
      ),
    }))
    .filter(
      (track) =>
        (!publicationFilter && !searchTerm) || track.activities.length > 0,
    );

  const [activity, setActivity] = useState<Activity | null>(null);
  const [versions, setVersions] = useState<Version[]>([]);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [starterCode, setStarterCode] = useState('');
  const [hasStarterCode, setHasStarterCode] = useState(false);
  const [change, setChange] = useState<Change>('EDITORIAL');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [creationDirty, setCreationDirty] = useState(false);
  const [trackId, setTrackId] = useState('');
  const [slug, setSlug] = useState('');
  const [position, setPosition] = useState('1');
  const [kind, setKind] = useState<'THEORY' | 'CODING' | 'MULTIPLE_CHOICE'>(
    'THEORY',
  );
  const [choiceOptions, setChoiceOptions] = useState<string[]>(['', '']);
  const [correctOption, setCorrectOption] = useState<number | null>(null);

  const dirty =
    (creating && creationDirty) ||
    (activity !== null &&
      (title !== activity.title ||
        content !== activity.content ||
        (hasStarterCode ? starterCode : null) !== activity.starterCode ||
        (activity.kind === 'MULTIPLE_CHOICE' &&
          (JSON.stringify(choiceOptions) !==
            JSON.stringify(activity.choiceOptions) ||
            correctOption !== null))));
  useLayoutEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);
  useEffect(() => {
    onBusyChange(busy);
    return () => onBusyChange(false);
  }, [busy, onBusyChange]);

  function allowDiscard() {
    return (
      !dirty || window.confirm('Descartar alterações editoriais não salvas?')
    );
  }
  function failure(status?: number) {
    return status === 403
      ? 'Acesso restrito a administradores de conteúdo.'
      : status === 409
        ? 'O conteúdo ou estado de publicação mudou, ou a operação não é permitida. Seus campos foram preservados; confira os dados e recarregue antes de tentar novamente.'
        : 'Não foi possível concluir a operação. Confira os dados e tente novamente.';
  }
  async function list() {
    const result = await api.GET('/api/content/activities');
    if (!result.data) throw new Error(failure(result.response.status));
    setTracks(result.data);
    setTrackId((current) => current || result.data[0]?.id || '');
  }
  async function open(id: string) {
    const [item, history] = await Promise.all([
      api.GET('/api/content/activities/{activityId}', {
        params: { path: { activityId: id } },
      }),
      api.GET('/api/content/activities/{activityId}/versions', {
        params: { path: { activityId: id } },
      }),
    ]);
    if (!item.data || !history.data)
      throw new Error(
        failure(!item.data ? item.response.status : history.response.status),
      );
    setActivity(item.data);
    setTitle(item.data.title);
    setContent(item.data.content);
    setStarterCode(item.data.starterCode ?? '');
    setHasStarterCode(item.data.starterCode !== null);
    setChoiceOptions(
      item.data.kind === 'MULTIPLE_CHOICE' ? item.data.choiceOptions : ['', ''],
    );
    setCorrectOption(null);
    setVersions(history.data);
    setCreating(false);
    setCreationDirty(false);
  }
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setMessage('');
    setError('');
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : failure());
    } finally {
      setBusy(false);
    }
  }
  async function refreshAfterMutation(id: string, success: string) {
    // The mutation has succeeded. Clear stale editing state even if refreshing fails.
    setActivity(null);
    setVersions([]);
    setCreating(false);
    setCreationDirty(false);
    try {
      await Promise.all([list(), open(id)]);
      setMessage(success);
    } catch {
      setError(
        `${success} Não foi possível atualizar a tela; carregue a atividade novamente.`,
      );
    }
  }
  function loadList() {
    return run(list);
  }
  function selectActivity(id: string) {
    if (!allowDiscard()) return;
    void run(() => open(id));
  }
  function save(event: FormEvent) {
    event.preventDefault();
    if (!activity) return;
    void run(async () => {
      const result = await api.PUT('/api/content/activities/{activityId}', {
        params: { path: { activityId: activity.id } },
        body: {
          title,
          content,
          starterCode: hasStarterCode ? starterCode : null,
          change,
          expectedVersion: activity.contentVersion,
          ...(activity.kind === 'MULTIPLE_CHOICE' &&
          JSON.stringify(choiceOptions) !==
            JSON.stringify(activity.choiceOptions)
            ? { choiceOptions }
            : {}),
          ...(activity.kind === 'MULTIPLE_CHOICE' && correctOption !== null
            ? { correctOption }
            : {}),
        },
      });
      if (!result.data) throw new Error(failure(result.response.status));
      await refreshAfterMutation(
        activity.id,
        `Versão ${result.data.number} salva.`,
      );
    });
  }
  function publish() {
    if (!activity || !allowDiscard()) return;
    const published = !activity.published;
    if (
      !window.confirm(
        published ? 'Publicar esta atividade?' : 'Despublicar esta atividade?',
      )
    )
      return;
    void run(async () => {
      const result = await api.PUT(
        '/api/content/activities/{activityId}/publication',
        {
          params: { path: { activityId: activity.id } },
          body: {
            published,
            expectedPublished: activity.published,
            expectedVersion: activity.contentVersion,
          },
        },
      );
      if (!result.data) throw new Error(failure(result.response.status));
      await refreshAfterMutation(
        activity.id,
        published ? 'Atividade publicada.' : 'Atividade despublicada.',
      );
    });
  }
  function restore(version: Version) {
    if (
      !activity ||
      !allowDiscard() ||
      !window.confirm(
        `Restaurar a versão ${version.number} como uma nova alteração? A restauração também recupera a correção da versão.`,
      )
    )
      return;
    void run(async () => {
      const result = await api.POST(
        '/api/content/activities/{activityId}/versions/{versionId}/restore',
        {
          params: { path: { activityId: activity.id, versionId: version.id } },
          body: { change, expectedVersion: activity.contentVersion },
        },
      );
      if (!result.data) throw new Error(failure(result.response.status));
      await refreshAfterMutation(
        activity.id,
        `Versão ${version.number} restaurada como versão ${result.data.number}.`,
      );
    });
  }
  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void run(async () => {
      const result = await api.POST('/api/content/activities', {
        body: {
          trackId,
          slug,
          position: Number(position),
          kind,
          title: String(fields.get('newTitle')),
          content: String(fields.get('newContent')),
          starterCode: null,
          ...(kind === 'MULTIPLE_CHOICE'
            ? { choiceOptions, correctOption: correctOption! }
            : {}),
        },
      });
      if (!result.data) throw new Error(failure(result.response.status));
      await refreshAfterMutation(result.data.id, 'Rascunho criado.');
    });
  }
  const { ref, refresh } = useVisibleLoad<HTMLElement>(loadList);
  return (
    <section ref={ref} aria-busy={busy} aria-labelledby="content-editor-title">
      <h2 id="content-editor-title">Administração de conteúdo</h2>
      <button type="button" disabled={busy} onClick={() => void refresh()}>
        Carregar atividades administrativas
      </button>
      {busy && <p role="status">Processando...</p>}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      {tracks && (
        <>
          <p>A edição é restrita a administradores de conteúdo.</p>
          {tracks.length === 0 && <p>Nenhuma trilha cadastrada.</p>}
          {tracks.length > 0 && (
            <fieldset>
              <legend>Filtrar atividades</legend>
              <label>
                Buscar atividade{' '}
                <input
                  type="search"
                  value={activitySearch}
                  onChange={(event) => setActivitySearch(event.target.value)}
                />
              </label>{' '}
              <label>
                Filtrar por trilha{' '}
                <select
                  value={trackFilter}
                  onChange={(event) => setTrackFilter(event.target.value)}
                >
                  <option value="">Todas as trilhas</option>
                  {tracks.map((track) => (
                    <option key={track.id} value={track.id}>
                      {track.title}
                    </option>
                  ))}
                </select>
              </label>{' '}
              <label>
                Publicação{' '}
                <select
                  value={publicationFilter}
                  onChange={(event) => setPublicationFilter(event.target.value)}
                >
                  <option value="">Todos os estados</option>
                  <option value="published">Publicadas</option>
                  <option value="unpublished">
                    Rascunhos ou despublicadas
                  </option>
                </select>
              </label>
            </fieldset>
          )}
          {tracks.length > 0 && visibleTracks?.length === 0 && (
            <p role="status">Nenhuma atividade corresponde aos filtros.</p>
          )}
          {visibleTracks?.map((track) => (
            <div key={track.id}>
              <h3>
                {track.title}
                {!track.published && ' (trilha despublicada)'}
              </h3>
              {track.activities.length === 0 ? (
                <p>Nenhuma atividade.</p>
              ) : (
                <ul>
                  {track.activities.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => selectActivity(item.id)}
                      >
                        {item.position}. {item.title}
                      </button>{' '}
                      {item.published
                        ? '(publicada)'
                        : '(rascunho ou despublicada)'}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
          <button
            type="button"
            disabled={busy || tracks.length === 0}
            onClick={() => {
              if (allowDiscard()) {
                setActivity(null);
                setChoiceOptions(['', '']);
                setCorrectOption(null);
                setCreationDirty(false);
                setCreating(true);
              }
            }}
          >
            Criar atividade
          </button>
        </>
      )}
      {creating && (
        <form onSubmit={create} onChange={() => setCreationDirty(true)}>
          <fieldset disabled={busy}>
            <h3>Novo rascunho</h3>
            <label>
              Trilha{' '}
              <select
                value={trackId}
                onChange={(event) => setTrackId(event.target.value)}
                required
              >
                {tracks?.map((track) => (
                  <option key={track.id} value={track.id}>
                    {track.title}
                  </option>
                ))}
              </select>
            </label>{' '}
            <label>
              Identificador{' '}
              <input
                value={slug}
                onChange={(event) => setSlug(event.target.value)}
                pattern="[a-z0-9]+(-[a-z0-9]+)*"
                maxLength={100}
                required
              />
            </label>{' '}
            <label>
              Posição{' '}
              <input
                type="number"
                min="1"
                step="1"
                value={position}
                onChange={(event) => setPosition(event.target.value)}
                required
              />
            </label>{' '}
            <label>
              Tipo{' '}
              <select
                value={kind}
                onChange={(event) =>
                  setKind(
                    event.target.value as
                      'THEORY' | 'CODING' | 'MULTIPLE_CHOICE',
                  )
                }
              >
                <option value="THEORY">Teoria</option>
                <option value="CODING">Código</option>
                <option value="MULTIPLE_CHOICE">Múltipla escolha</option>
              </select>
            </label>
            <p>
              <label>
                Título <input name="newTitle" maxLength={200} required />
              </label>
            </p>
            <p>
              <label>
                Enunciado{' '}
                <textarea name="newContent" maxLength={65536} required />
              </label>
            </p>
            <p>
              Exercícios de código precisam de casos configurados no servidor
              antes da publicação.
            </p>
            {kind === 'MULTIPLE_CHOICE' && (
              <ChoiceFields
                options={choiceOptions}
                onOptionsChange={(options) => {
                  setChoiceOptions(options);
                  setCreationDirty(true);
                }}
                correctOption={correctOption}
                onCorrectChange={setCorrectOption}
              />
            )}
            <button
              disabled={
                busy || (kind === 'MULTIPLE_CHOICE' && correctOption === null)
              }
            >
              Criar rascunho
            </button>
          </fieldset>
        </form>
      )}
      {activity && (
        <>
          <h3>Editar atividade: {activity.title}</h3>
          <p>Identificador: {activity.id}</p>
          <p>
            {activity.published ? 'Publicada' : 'Não publicada'} ·{' '}
            {activity.kind === 'THEORY'
              ? 'Teoria'
              : activity.kind === 'CODING'
                ? 'Código'
                : 'Múltipla escolha'}
          </p>
          <form onSubmit={save}>
            <fieldset disabled={busy}>
              <p>
                <label>
                  Título da atividade{' '}
                  <input
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    maxLength={200}
                    required
                  />
                </label>
              </p>
              <p>
                <label>
                  Enunciado da atividade{' '}
                  <textarea
                    value={content}
                    onChange={(event) => setContent(event.target.value)}
                    maxLength={65536}
                    required
                  />
                </label>
              </p>
              {activity.kind === 'CODING' && (
                <>
                  <label>
                    <input
                      type="checkbox"
                      checked={hasStarterCode}
                      onChange={(event) =>
                        setHasStarterCode(event.target.checked)
                      }
                    />{' '}
                    Usar código inicial
                  </label>
                  {hasStarterCode && (
                    <p>
                      <label>
                        Código inicial{' '}
                        <textarea
                          value={starterCode}
                          onChange={(event) =>
                            setStarterCode(event.target.value)
                          }
                          maxLength={65536}
                        />
                      </label>
                    </p>
                  )}
                </>
              )}
              {activity.kind === 'MULTIPLE_CHOICE' && (
                <ChoiceFields
                  options={choiceOptions}
                  onOptionsChange={setChoiceOptions}
                  correctOption={correctOption}
                  onCorrectChange={setCorrectOption}
                />
              )}
              <p>
                <label>
                  Classificação da alteração{' '}
                  <select
                    value={change}
                    onChange={(event) =>
                      setChange(event.target.value as Change)
                    }
                  >
                    <option value="EDITORIAL">
                      Editorial: ortografia ou formatação
                    </option>
                    <option value="RELEVANT">
                      Relevante: requisitos, exemplos ou código
                    </option>
                  </select>
                </label>
              </p>
              <button
                disabled={
                  busy ||
                  !dirty ||
                  (activity.kind === 'MULTIPLE_CHOICE' &&
                    JSON.stringify(choiceOptions) !==
                      JSON.stringify(activity.choiceOptions) &&
                    correctOption === null)
                }
              >
                Salvar nova versão
              </button>{' '}
              <button
                type="button"
                disabled={busy}
                onClick={() => selectActivity(activity.id)}
              >
                Recarregar atividade
              </button>{' '}
              <button type="button" disabled={busy} onClick={publish}>
                {activity.published ? 'Despublicar' : 'Publicar'}
              </button>
            </fieldset>
          </form>
          <h4>Versões preservadas</h4>
          {versions.length === 0 ? (
            <p>
              Nenhuma versão preservada ainda; a primeira edição cria a linha de
              base.
            </p>
          ) : (
            <ol>
              {versions.map((version) => (
                <li key={version.id}>
                  <details open>
                    <summary>
                      Versão {version.number} — {version.change} —{' '}
                      {new Date(version.createdAt).toLocaleString()}
                    </summary>
                    <p>{version.title}</p>
                    <p style={{ whiteSpace: 'pre-wrap' }}>{version.content}</p>
                    {version.starterCode !== null && (
                      <pre>{version.starterCode}</pre>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => restore(version)}
                    >
                      Restaurar versão {version.number}
                    </button>
                  </details>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </section>
  );
}
