import trackCover from '../../assets/capa-trilha-fundamentos-c.webp';
import memoryCover from '../../assets/capa-trilha-ponteiros-e-memoria.webp';
import structuresCover from '../../assets/capa-trilha-estruturas-de-dados.webp';
import trackArt from '../../assets/trilha-fundamentos-c.webp';
import memoryArt from '../../assets/trilha-ponteiros-e-memoria.webp';
import structuresArt from '../../assets/trilha-estruturas-de-dados.webp';

const covers: Record<string, string> = {
  'memória dinâmica em c': memoryCover,
  'pilhas e filas em c': structuresCover,
};
const illustrations: Record<string, string> = {
  'memória dinâmica em c': memoryArt,
  'pilhas e filas em c': structuresArt,
};
export function coverForTrack(topic: string) {
  return covers[topic.toLocaleLowerCase('pt-BR')] ?? trackCover;
}
export function artForTrack(topic: string) {
  return illustrations[topic.toLocaleLowerCase('pt-BR')] ?? trackArt;
}
