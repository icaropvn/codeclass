import { algorithmsTrack } from './algorithms';
import { arraysTrack } from './arrays';
import { filesTrack } from './files';
import { functionsTrack } from './functions';
import { memoryTrack } from './memory';
import { pointersTrack } from './pointers';
import { stacksTrack } from './stacks';
import { stringsTrack } from './strings';
import { structsTrack } from './structs';

export const curriculumDrafts = [
  functionsTrack,
  arraysTrack,
  stringsTrack,
  pointersTrack,
  structsTrack,
  filesTrack,
  algorithmsTrack,
  memoryTrack,
  stacksTrack,
];

function options(answer: string, distractors: string[], correctOption: number) {
  const items = [...distractors];
  items.splice(correctOption, 0, answer);
  if (items.length !== 4 || new Set(items).size !== 4)
    throw new Error('As alternativas do material devem ser distintas.');
  return items;
}

export function draftActivities(track: (typeof curriculumDrafts)[number]) {
  return track.lessons.flatMap((item, index) => {
    const number = String(index + 1).padStart(2, '0');
    const code = `#include <stdio.h>\n#include <stdlib.h>\n#include <string.h>\n\n${item.definitions ? `${item.definitions}\n\n` : ''}int main(void) {\n    ${item.body}\n    return 0;\n}`;
    const assumption = /\b(malloc|calloc|realloc)\b/.test(code)
      ? ' Considere que as alocações foram bem-sucedidas.'
      : /\btmpfile\b/.test(code)
        ? ' Considere que a abertura e as operações no arquivo foram bem-sucedidas.'
        : '';
    const outputIndex = index % 4;
    const conceptIndex = (index + 2) % 4;
    return [
      {
        slug: `expansao-${number}-teoria`,
        title: item.title,
        kind: 'THEORY' as const,
        content: `${item.theory}\n\nExemplo:\n\n${code}\n\n${item.explanation}`,
        choiceOptions: [] as string[],
        correctOption: null,
      },
      {
        slug: `expansao-${number}-saida`,
        title: `${item.title}: saída do programa`,
        kind: 'MULTIPLE_CHOICE' as const,
        content: `Qual é a saída do programa a seguir?${assumption} Desconsidere uma quebra de linha final.\n\n${code}`,
        choiceOptions: options(item.output, item.otherOutputs, outputIndex),
        correctOption: outputIndex,
      },
      {
        slug: `expansao-${number}-conceito`,
        title: `${item.title}: análise do código`,
        kind: 'MULTIPLE_CHOICE' as const,
        content: `Qual afirmação sobre o programa a seguir está correta?${assumption}\n\n${code}`,
        choiceOptions: options(
          item.explanation,
          item.misconceptions,
          conceptIndex,
        ),
        correctOption: conceptIndex,
      },
    ];
  });
}
