import type { components } from '../../shared/api/schema';

type Feedback = components['schemas']['SubmissionFeedbackDto'];
type FeedbackText = components['schemas']['FeedbackTextDto'];

function readable(part: FeedbackText) {
  try {
    const bytes = Uint8Array.from(atob(part.base64), (character) =>
      character.charCodeAt(0),
    );
    let text: string;
    let invalidUtf8 = false;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      text = new TextDecoder().decode(bytes);
      invalidUtf8 = true;
    }
    const visible = Array.from(text, (character) => {
      if (character === ' ') return '·';
      if (character === '\n') return '↵\n';
      if (character === '\r') return '␍';
      if (character === '\t') return '⇥';
      const code = character.codePointAt(0)!;
      if (
        code < 32 ||
        code === 127 ||
        (code >= 0x202a && code <= 0x202e) ||
        (code >= 0x2066 && code <= 0x2069)
      )
        return `\\u{${code.toString(16)}}`;
      return character;
    }).join('');
    return { visible, invalidUtf8 };
  } catch {
    return null;
  }
}

function FeedbackValue({
  label,
  value,
}: {
  label: string;
  value: FeedbackText;
}) {
  const decoded = readable(value);
  return (
    <div className="feedback-value">
      <h5>{label}</h5>
      {decoded ? (
        <>
          <pre aria-label={label}>{decoded.visible || '(vazia)'}</pre>
          {value.truncated && (
            <p>Trecho exibido; conteúdo maior que o limite.</p>
          )}
          {decoded.invalidUtf8 && (
            <p>
              Alguns bytes não formam texto UTF-8 completo e aparecem como �.
            </p>
          )}
        </>
      ) : (
        <p>Não foi possível apresentar este conteúdo.</p>
      )}
    </div>
  );
}

export default function SubmissionFeedback({
  feedback,
}: {
  feedback: Feedback;
}) {
  return (
    <section className="submission-comparison" aria-label="Comparação da saída">
      <h4>Comparação do caso que falhou</h4>
      <p>
        A comparação diferencia maiúsculas e minúsculas. · representa um espaço;
        ↵, uma quebra de linha; ␍, retorno de carro; e ⇥, tabulação.
      </p>
      <FeedbackValue label="Entrada" value={feedback.input} />
      <FeedbackValue label="Sua saída" value={feedback.actual} />
      <FeedbackValue label="Saída esperada" value={feedback.expected} />
    </section>
  );
}
