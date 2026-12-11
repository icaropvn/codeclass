import trackCover from '../../assets/capa-trilha-fundamentos-c.webp';
import memoryCover from '../../assets/capa-trilha-ponteiros-e-memoria.webp';
import structuresCover from '../../assets/capa-trilha-estruturas-de-dados.webp';
import filesCover from '../../assets/capa-trilha-arquivos-c.webp';
import functionsCover from '../../assets/capa-trilha-funcoes-c.webp';
import algorithmsCover from '../../assets/capa-trilha-busca-ordenacao-c.webp';
import pointersCover from '../../assets/capa-trilha-ponteiros-c.webp';
import stringsCover from '../../assets/capa-trilha-strings-c.webp';
import structsCover from '../../assets/capa-trilha-struct-registros-c.webp';
import arraysCover from '../../assets/capa-trilha-vetores-matrizes-c.webp';
import trackArt from '../../assets/trilha-fundamentos-c.webp';
import memoryArt from '../../assets/trilha-ponteiros-e-memoria.webp';
import structuresArt from '../../assets/trilha-estruturas-de-dados.webp';
import filesArt from '../../assets/trilha-arquivos-c.webp';
import algorithmsArt from '../../assets/trilha-busca-ordenacao-c.webp';
import functionsArt from '../../assets/trilha-funcoes-modularizacao-c.webp';
import pointersArt from '../../assets/trilha-ponteiros-c.webp';
import stringsArt from '../../assets/trilha-strings-em-c.webp';
import structsArt from '../../assets/trilha-struct-registros-c.webp';
import arraysArt from '../../assets/trilha-vetores-matrizes-c.webp';

const subjectArt: Record<string, string> = {
  'arquivos em c': filesArt,
  'busca e ordenação em c': algorithmsArt,
  'funções e modularização em c': functionsArt,
  'ponteiros em c': pointersArt,
  'strings em c': stringsArt,
  'structs e registros em c': structsArt,
  'vetores e matrizes em c': arraysArt,
};
const covers: Record<string, string> = {
  'arquivos em c': filesCover,
  'busca e ordenação em c': algorithmsCover,
  'funções e modularização em c': functionsCover,
  'memória dinâmica em c': memoryCover,
  'pilhas e filas em c': structuresCover,
  'ponteiros em c': pointersCover,
  'strings em c': stringsCover,
  'structs e registros em c': structsCover,
  'vetores e matrizes em c': arraysCover,
};
const illustrations: Record<string, string> = {
  ...subjectArt,
  'memória dinâmica em c': memoryArt,
  'pilhas e filas em c': structuresArt,
};
export function coverForTrack(topic: string) {
  return covers[topic.toLocaleLowerCase('pt-BR')] ?? trackCover;
}
export function artForTrack(topic: string) {
  return illustrations[topic.toLocaleLowerCase('pt-BR')] ?? trackArt;
}
