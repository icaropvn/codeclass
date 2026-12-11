import type { components } from '../../shared/api/schema';
import './browser-validation.css';

type Validation = components['schemas']['BrowserValidationDto'];

const messages = {
  COMPILATION_ERROR: 'O código não compilou no navegador.',
  RUNTIME_ERROR: 'O programa terminou com erro.',
  TIME_LIMIT: 'A execução ultrapassou o limite de 3 segundos.',
  OUTPUT_LIMIT: 'O programa ultrapassou o limite de saída.',
};

function display(value: string) {
  return (
    value
      .replaceAll(' ', '·')
      .replaceAll('\n', '↵\n')
      .replaceAll('\r', '␍')
      .replaceAll('\t', '⇥') || '(vazia)'
  );
}

export default function BrowserValidationFeedback({
  result,
}: {
  result: Validation;
}) {
  const correct = result.comparison === 'MATCH';
  return (
    <section
      aria-label="Validação no navegador"
      className="submission-comparison browser-validation"
      data-result={correct ? 'correct' : 'incorrect'}
    >
      <h4 role="status">
        {correct
          ? 'Resposta correta. Atividade concluída!'
          : 'Resposta incorreta'}
      </h4>
      <p>
        {result.outcome === 'EXITED'
          ? result.comparison === 'MATCH'
            ? 'A saída corresponde ao exemplo público.'
            : 'A saída difere do exemplo público.'
          : messages[result.outcome]}
      </p>
      <dl>
        <dt>Entrada do exemplo</dt>
        <dd>
          <pre aria-label="Entrada do exemplo">{display(result.stdin)}</pre>
        </dd>
        <dt>Saída esperada</dt>
        <dd>
          <pre aria-label="Saída esperada">
            {display(result.expectedOutput)}
          </pre>
        </dd>
        <dt>Sua saída</dt>
        <dd>
          <pre aria-label="Sua saída">{display(result.stdout)}</pre>
        </dd>
      </dl>
      {result.stderr && <pre aria-label="Diagnóstico">{result.stderr}</pre>}
    </section>
  );
}
