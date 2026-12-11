import { api } from '../../shared/api/client';
import type { components } from '../../shared/api/schema';

export type EditorialChallengeCatalog =
  components['schemas']['EditorialCatalogDto'];
type Metric = components['schemas']['GeneralDefinitionDto']['metric'];
export type CatalogEditor = { kind: 'daily' | 'list' | 'goal' };
type Kind = CatalogEditor['kind'];

const dailyTargets = [
  ['activities', 'Atividades de qualquer tipo'],
  ['theory', 'Teorias concluídas'],
  ['choices', 'Questões de múltipla escolha acertadas'],
  ['coding', 'Exercícios de código resolvidos'],
] as const;
const generalTargets = [
  ...dailyTargets,
  ['codingTracks', 'Trilhas com exercício de código resolvido'],
  ['maxTrackCoding', 'Exercícios de código resolvidos na mesma trilha'],
  [
    'tracksWithThreeCoding',
    'Trilhas com pelo menos três exercícios de código resolvidos',
  ],
  ['visitedTracks', 'Trilhas com atividade concluída'],
  ['visitedInitialTracks', 'Trilhas iniciais com atividade concluída'],
  ['finishedTracks', 'Trilhas concluídas'],
  ['finishedInitialTracks', 'Trilhas iniciais concluídas'],
] as const satisfies readonly (readonly [Metric, string])[];

export function ChallengeCatalogFields({
  kind,
  lists,
}: {
  kind: Kind;
  lists: EditorialChallengeCatalog['lists'];
}) {
  if (kind === 'daily')
    return (
      <fieldset>
        <legend>Metas da missão</legend>
        <p>
          Defina uma meta de atividades de qualquer tipo ou combine metas por
          tipo. Deixe em zero as metas que não se aplicam.
        </p>
        {dailyTargets.map(([name, label]) => (
          <label className="stacked-field" key={name}>
            {label}
            <input
              name={name}
              type="number"
              min={0}
              max={100}
              defaultValue={0}
              required
            />
          </label>
        ))}
      </fieldset>
    );
  if (kind === 'list')
    return (
      <>
        <label className="stacked-field">
          Descrição
          <textarea name="description" maxLength={500} />
        </label>
        <label className="stacked-field">
          Nome da medalha
          <input name="medalTitle" maxLength={200} required />
        </label>
      </>
    );
  return (
    <>
      <label className="stacked-field">
        Lista
        <select name="listKey" required>
          {lists.map(({ key, title }) => (
            <option value={key} key={key}>
              {title}
            </option>
          ))}
        </select>
      </label>
      <label className="stacked-field">
        Tipo de meta
        <select name="metric" required>
          {generalTargets.map(([metric, title]) => (
            <option value={metric} key={metric}>
              {title}
            </option>
          ))}
        </select>
      </label>
      <label className="stacked-field">
        Quantidade
        <input name="target" type="number" min={1} max={10000} required />
      </label>
    </>
  );
}

export async function saveChallengeCatalog(kind: Kind, form: FormData) {
  const text = (name: string) => String(form.get(name) ?? '').trim();
  const title = text('title');
  const result =
    kind === 'daily'
      ? await api.POST('/api/content/challenge-catalog/daily', {
          body: {
            title,
            activities: Number(text('activities')),
            theory: Number(text('theory')),
            choices: Number(text('choices')),
            coding: Number(text('coding')),
          },
        })
      : kind === 'list'
        ? await api.POST('/api/content/challenge-catalog/lists', {
            body: {
              title,
              description: text('description'),
              medalTitle: text('medalTitle'),
            },
          })
        : await api.POST('/api/content/challenge-catalog/goals', {
            body: {
              title,
              listKey: text('listKey'),
              metric: text('metric') as Metric,
              target: Number(text('target')),
            },
          });
  if (!result.response.ok) throw new Error();
}
