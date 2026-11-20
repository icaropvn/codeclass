export type Lesson = {
  title: string;
  theory: string;
  body: string;
  output: string;
  otherOutputs: [string, string, string];
  explanation: string;
  misconceptions: [string, string, string];
  definitions?: string;
};

export type DraftTrack = {
  slug: string;
  title: string;
  description: string;
  difficulty: 'BEGINNER' | 'INTERMEDIATE';
  lessons: Lesson[];
};

export function lesson(
  title: string,
  theory: string,
  body: string,
  output: string,
  otherOutputs: [string, string, string],
  explanation: string,
  misconceptions: [string, string, string],
  definitions = '',
): Lesson {
  return {
    title,
    theory,
    body,
    output,
    otherOutputs,
    explanation,
    misconceptions,
    definitions,
  };
}
