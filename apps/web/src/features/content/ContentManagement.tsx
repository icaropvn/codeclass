import { useEffect, useLayoutEffect, useState, type FormEvent } from 'react';
import { api } from '../../shared/api/client';
import { Icon } from '../../shared/ui/Icon';
import { useVisibleLoad } from '../../shared/ui/useVisibleLoad';
import type { components } from '../../shared/api/schema';

type Track = components['schemas']['ManagedTrackDto'];
type ActivityTrack = components['schemas']['ContentTrackDto'];
type Assessment = components['schemas']['ManagedAssessmentDto'];
type Challenge = components['schemas']['ManagedChallengeDto'];
type Editor =
  | { kind: 'track'; item: Track | null }
  | { kind: 'assessment'; item: Assessment | null }
  | { kind: 'challenge'; item: Challenge | null };
function localDate(value: string) {
  const date = new Date(value);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function ContentManagement({
  onDirtyChange,
  onBusyChange,
}: {
  onDirtyChange: (dirty: boolean) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [tracks, setTracks] = useState<Track[] | null>(null);
  const [activityTracks, setActivityTracks] = useState<ActivityTrack[]>([]);
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  useLayoutEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);
  useEffect(() => {
    onBusyChange(busy);
    return () => onBusyChange(false);
  }, [busy, onBusyChange]);
  async function fetchAll() {
    const [a, b, c, d] = await Promise.all([
      api.GET('/api/content/tracks'),
      api.GET('/api/content/activities'),
      api.GET('/api/content/assessments'),
      api.GET('/api/content/challenges'),
    ]);
    if (
      !a.response.ok ||
      !a.data ||
      !b.response.ok ||
      !b.data ||
      !c.response.ok ||
      !c.data ||
      !d.response.ok ||
      !d.data
    )
      throw new Error();
    setTracks(a.data);
    setActivityTracks(b.data);
    setAssessments(c.data);
    setChallenges(d.data);
  }
  async function load() {
    if (
      dirty &&
      !window.confirm('Descartar alterações administrativas não salvas?')
    )
      return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await fetchAll();
      setEditor(null);
      setDirty(false);
    } catch {
      setError(
        'Não foi possível carregar a gestão de conteúdo. O acesso é restrito a administradores.',
      );
    } finally {
      setBusy(false);
    }
  }
  function open(next: Editor) {
    if (
      dirty &&
      !window.confirm('Descartar alterações administrativas não salvas?')
    )
      return;
    setEditor(next);
    setSelected(next.kind === 'track' ? [] : (next.item?.activityIds ?? []));
    setDirty(false);
    setError('');
    setMessage('');
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor) return;
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? '').trim();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (editor.kind === 'track') {
        const body = {
          slug: text('slug'),
          title: text('title'),
          description: text('description'),
          topic: text('topic'),
          difficulty: text('difficulty') as
            'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED',
          position: Number(text('position')),
          published: form.has('published'),
        };
        const result = editor.item
          ? await api.PUT('/api/content/tracks/{id}', {
              params: { path: { id: editor.item.id } },
              body: { ...body, expectedRevision: editor.item.revision },
            })
          : await api.POST('/api/content/tracks', { body });
        if (!result.response.ok) throw new Error();
      } else if (editor.kind === 'assessment') {
        const body = {
          title: text('title'),
          activityIds: selected,
          published: form.has('published'),
          durationSeconds: Number(text('durationSeconds')),
        };
        const result = editor.item
          ? await api.PUT('/api/content/assessments/{id}', {
              params: { path: { id: editor.item.id } },
              body: { ...body, expectedRevision: editor.item.revision },
            })
          : await api.POST('/api/content/assessments', { body });
        if (!result.response.ok) throw new Error();
      } else {
        const body = {
          title: text('title'),
          activityIds: selected,
          published: form.has('published'),
          startsAt: new Date(text('startsAt')).toISOString(),
          endsAt: new Date(text('endsAt')).toISOString(),
        };
        const result = editor.item
          ? await api.PUT('/api/content/challenges/{id}', {
              params: { path: { id: editor.item.id } },
              body: { ...body, expectedRevision: editor.item.revision },
            })
          : await api.POST('/api/content/challenges', { body });
        if (!result.response.ok) throw new Error();
      }
      setEditor(null);
      setDirty(false);
      try {
        await fetchAll();
        setMessage('Alterações salvas.');
      } catch {
        setTracks(null);
        setMessage(
          'Alterações salvas. Não foi possível atualizar a lista; carregue-a novamente.',
        );
      }
    } catch {
      setError(
        'Não foi possível salvar. Confira os campos, as atividades e a versão; suas alterações foram preservadas.',
      );
    } finally {
      setBusy(false);
    }
  }
  const { ref, refresh } = useVisibleLoad<HTMLElement>(load);
  return (
    <section
      ref={ref}
      aria-busy={busy}
      aria-labelledby="content-management-title"
    >
      <div className="panel-heading">
        <div>
          <p className="panel-kicker">Conteúdo oficial</p>
          <h2 id="content-management-title">Gestão editorial</h2>
          <p>Organize trilhas, desafios e provas.</p>
        </div>
        <span className="panel-icon" aria-hidden="true">
          <Icon name="edit" />
        </span>
      </div>
      <button disabled={busy} onClick={() => void refresh()}>
        Carregar gestão editorial
      </button>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {tracks && (
        <>
          <div className="editorial-grid">
            <div className="info-card">
              <h3>Trilhas</h3>
              <button
                disabled={busy}
                onClick={() => open({ kind: 'track', item: null })}
              >
                Nova trilha
              </button>
              {tracks.length === 0 ? (
                <p>Nenhuma trilha.</p>
              ) : (
                <ul>
                  {tracks.map((item) => (
                    <li key={item.id}>
                      <button
                        disabled={busy}
                        onClick={() => open({ kind: 'track', item })}
                      >
                        {item.title}
                      </button>{' '}
                      {!item.published && '(rascunho)'}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="info-card">
              <h3>Desafios</h3>
              <button
                disabled={busy}
                onClick={() => open({ kind: 'challenge', item: null })}
              >
                Novo desafio
              </button>
              {challenges.length === 0 ? (
                <p>Nenhum desafio.</p>
              ) : (
                <ul>
                  {challenges.map((item) => (
                    <li key={item.id}>
                      <button
                        disabled={busy}
                        onClick={() => open({ kind: 'challenge', item })}
                      >
                        {item.title}
                      </button>{' '}
                      {!item.published && '(rascunho)'}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="info-card">
              <h3>Provas</h3>
              <button
                disabled={busy}
                onClick={() => open({ kind: 'assessment', item: null })}
              >
                Nova prova
              </button>
              {assessments.length === 0 ? (
                <p>Nenhuma prova.</p>
              ) : (
                <ul>
                  {assessments.map((item) => (
                    <li key={item.id}>
                      <button
                        disabled={busy}
                        onClick={() => open({ kind: 'assessment', item })}
                      >
                        {item.title}
                      </button>{' '}
                      {!item.published && '(rascunho)'}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
          {editor && (
            <form
              key={`${editor.kind}:${editor.item?.id ?? 'new'}`}
              className="editorial-form"
              onSubmit={(event) => void save(event)}
              onChange={() => setDirty(true)}
            >
              <h3>
                {editor.item ? 'Editar' : 'Criar'}{' '}
                {editor.kind === 'track'
                  ? 'trilha'
                  : editor.kind === 'assessment'
                    ? 'prova'
                    : 'desafio'}
              </h3>
              <label className="stacked-field">
                Título
                <input
                  name="title"
                  required
                  maxLength={editor.kind === 'track' ? 100 : 200}
                  defaultValue={editor.item?.title ?? ''}
                />
              </label>
              {editor.kind === 'track' && (
                <>
                  <label className="stacked-field">
                    Identificador
                    <input
                      name="slug"
                      required
                      maxLength={100}
                      pattern="[a-z0-9]+(-[a-z0-9]+)*"
                      defaultValue={editor.item?.slug ?? ''}
                    />
                  </label>
                  <label className="stacked-field">
                    Descrição
                    <textarea
                      name="description"
                      maxLength={10000}
                      defaultValue={editor.item?.description ?? ''}
                    />
                  </label>
                  <label className="stacked-field">
                    Tema
                    <input
                      name="topic"
                      required
                      maxLength={100}
                      defaultValue={editor.item?.topic ?? ''}
                    />
                  </label>
                  <label className="stacked-field">
                    Dificuldade
                    <select
                      name="difficulty"
                      defaultValue={editor.item?.difficulty ?? 'BEGINNER'}
                    >
                      <option value="BEGINNER">Iniciante</option>
                      <option value="INTERMEDIATE">Intermediário</option>
                      <option value="ADVANCED">Avançado</option>
                    </select>
                  </label>
                  <label className="stacked-field">
                    Posição
                    <input
                      type="number"
                      name="position"
                      min={1}
                      max={2147483646}
                      required
                      defaultValue={editor.item?.position ?? 1}
                    />
                  </label>
                </>
              )}
              {editor.kind === 'assessment' && (
                <label className="stacked-field">
                  Duração em segundos
                  <input
                    type="number"
                    name="durationSeconds"
                    min={60}
                    max={10800}
                    required
                    defaultValue={editor.item?.durationSeconds ?? 1800}
                  />
                </label>
              )}
              {editor.kind === 'challenge' && (
                <>
                  <label className="stacked-field">
                    Início no horário local
                    <input
                      type="datetime-local"
                      name="startsAt"
                      required
                      defaultValue={
                        editor.item ? localDate(editor.item.startsAt) : ''
                      }
                    />
                  </label>
                  <label className="stacked-field">
                    Fim no horário local
                    <input
                      type="datetime-local"
                      name="endsAt"
                      required
                      defaultValue={
                        editor.item ? localDate(editor.item.endsAt) : ''
                      }
                    />
                  </label>
                </>
              )}
              {editor.kind !== 'track' && (
                <fieldset>
                  <legend>Atividades selecionadas ({selected.length})</legend>
                  <p>
                    Selecione atividades publicadas. Em provas, apenas
                    atividades avaliáveis.
                  </p>
                  {activityTracks.flatMap((track) =>
                    track.activities.map((item) => (
                      <label className="choice-option" key={item.id}>
                        <input
                          type="checkbox"
                          checked={selected.includes(item.id)}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setSelected((current) =>
                              checked
                                ? [...current, item.id]
                                : current.filter((id) => id !== item.id),
                            );
                          }}
                        />{' '}
                        {track.title} — {item.title}
                        {(!track.published || !item.published) &&
                          ' (não publicada)'}
                      </label>
                    )),
                  )}
                </fieldset>
              )}
              <label className="choice-option">
                <input
                  name="published"
                  type="checkbox"
                  defaultChecked={editor.item?.published ?? false}
                />{' '}
                Publicado
              </label>
              <div className="button-row">
                <button
                  type="submit"
                  disabled={
                    busy ||
                    (editor.kind !== 'track' &&
                      (selected.length < 1 || selected.length > 50))
                  }
                >
                  Salvar
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (
                      !dirty ||
                      window.confirm(
                        'Descartar alterações administrativas não salvas?',
                      )
                    ) {
                      setEditor(null);
                      setDirty(false);
                    }
                  }}
                >
                  Fechar
                </button>
              </div>
            </form>
          )}
        </>
      )}
    </section>
  );
}
