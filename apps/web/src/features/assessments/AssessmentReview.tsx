import type { components } from '../../shared/api/schema';

type RunItem = components['schemas']['RunItemDto'];

const resultLabels: Record<NonNullable<RunItem['result']>, string> = {
  CORRECT: 'Correta',
  INCORRECT: 'Incorreta',
  UNANSWERED: 'Sem resposta',
  PENDING: 'Aguardando correção',
  UNAVAILABLE: 'Correção indisponível',
};

export function RecordedAnswer({ item }: { item: RunItem }) {
  if (item.answer === null) return 'Sem resposta registrada';
  if (item.kind === 'MULTIPLE_CHOICE')
    return (
      <span className="preserve-lines">
        {item.choiceOptions[Number(item.answer)]}
      </span>
    );
  return (
    <pre>
      <code>{item.answer}</code>
    </pre>
  );
}

export function AssessmentReview({
  items,
  drafts,
  onEdit,
  disabled,
}: {
  items: RunItem[];
  drafts: Record<string, string>;
  onEdit?: (index: number) => void;
  disabled: boolean;
}) {
  return items.map((item, index) => (
    <article className="info-card assessment-item" key={item.id}>
      <h5>
        Questão {index + 1} — {item.title}
      </h5>
      <p className="preserve-lines">{item.content}</p>
      <dl>
        <dt>
          {item.kind === 'MULTIPLE_CHOICE'
            ? 'Resposta escolhida e registrada'
            : 'Código registrado'}
        </dt>
        <dd>
          <RecordedAnswer item={item} />
        </dd>
        {item.result && (
          <>
            <dt>Correção</dt>
            <dd>{resultLabels[item.result]}</dd>
            <dt>Resposta correta</dt>
            <dd className="preserve-lines">
              {item.kind === 'CODING'
                ? 'A correção de código verifica a saída do programa. Há várias soluções possíveis.'
                : (item.choiceOptions[item.correctOption ?? -1] ??
                  'Gabarito indisponível')}
            </dd>
          </>
        )}
      </dl>
      {onEdit && (
        <>
          {drafts[item.id] !== undefined && (
            <p className="unsaved-note">Alterações não salvas</p>
          )}
          <button disabled={disabled} onClick={() => onEdit(index)}>
            Voltar à questão {index + 1}
          </button>
        </>
      )}
    </article>
  ));
}
