import type { Heure } from './types';

/** Ce qui vit dans une gravure. */
export type Vie = 'eau' | 'neige' | 'pluie' | 'moulin' | 'foudre' | 'oiseaux' | 'fumee';

export interface Gravure {
  /** Hauteur divisée par largeur. */
  r: number;
  nom: string;
  alt: string;
  grand: string;
  petit: string;
  /** Largeur du petit tirage, en pixels. */
  lp: number;
  timbre: string;
  vie?: Vie;
  /** Contours en % de l'image : l'eau, le ciel. */
  eau?: number[][];
  ciel?: number[][];
  /** La fenêtre allumée, la cheminée. */
  feu?: [number, number];
}

const g = (cle: string, lp: number, r: number, nom: string, alt: string, reste: Partial<Gravure> = {}): Gravure => ({
  r, nom, alt, lp, grand: cle, petit: `${cle}-s`, timbre: `timbre-${cle}`, ...reste,
});
const c = (cle: string, lp: number, r: number, nom: string, alt: string, reste: Partial<Gravure> = {}): Gravure => ({
  r, nom, alt, lp, grand: cle, petit: `${cle}-m`, timbre: `${cle}-s`, ...reste,
});

export const GRAVURES: Record<string, Gravure> = {
  'ciel-aube': c('ciel-aube', 600, 0.884, 'l’aube', 'Le soleil se lève derrière les sapins, un voilier glisse sur la rivière', {
    vie: 'eau',
    eau: [
      [33, 61.5, 52, 58.5, 52, 65.5, 45, 65.5, 40, 64, 36, 63],
      [41, 71, 52, 70.5, 60.8, 70.5, 61.5, 60, 78.5, 60, 79, 69.8, 96, 71, 94.5, 77, 88, 76, 84, 74.5, 82, 76, 77, 74.5, 75.8, 70, 72, 69, 68.5, 69, 66.5, 71.5, 62.5, 73, 59, 77, 46.5, 77, 45.5, 74.5, 43, 74.5, 41, 74.5],
    ],
  }),
  'ciel-jour': c('ciel-jour', 560, 1.2529, 'midi', 'De gros nuages blancs au-dessus d’une montagne, de grands arbres et un vieil aqueduc', {
    vie: 'oiseaux', ciel: [[1.5, 1.5, 98, 1.5, 98, 14, 60, 12, 42, 14, 42, 34, 1.5, 34]],
  }),
  'ciel-orage': c('ciel-orage', 560, 1.029, 'l’orage', 'La foudre tombe sur un pic, au-dessus des nuages', {
    vie: 'foudre', ciel: [[0, 0, 62, 0, 56, 12, 57.5, 30, 52, 42, 50, 55, 41, 75, 28, 78, 18, 88, 14, 100, 0, 100]], feu: [30, 45],
  }),
  'ciel-couchant': c('ciel-couchant', 560, 1.5763, 'le couchant', 'Un grand soleil touche l’horizon, sur la mer', {
    vie: 'eau', eau: [[1.5, 47.8, 98.3, 47.8, 98.3, 73.5, 60, 85, 41, 91, 40, 82, 36, 74, 28, 69, 12, 69.5, 4, 73, 1.5, 75]],
  }),
  'ciel-nuit': c('ciel-nuit', 560, 1.4678, 'la nuit', 'La lune sur un village enneigé, quelqu’un s’éloigne dans la rue', { vie: 'neige' }),
  neige: g('neige', 400, 1.6394, 'la neige', 'Une rue de vieilles maisons sous la neige', { vie: 'neige' }),
  averse: g('averse', 440, 1.2433, 'l’averse', 'Des passants sous une averse, un grand parapluie', {
    vie: 'pluie',
    ciel: [[4, 36, 8, 24, 17, 15, 30, 9, 46, 5, 62, 5, 80, 8, 91, 19, 95, 33, 95, 60, 88, 58, 80, 40, 66, 40, 60, 30, 56, 18, 44, 12, 32, 13, 20, 20, 12, 32]],
    eau: [[62, 82, 75, 77, 90, 76, 95, 82, 91, 91, 77, 95, 65, 93]],
  }),
  mer: g('mer', 490, 1.301, 'la plage', 'Des barques tirées sur la plage, la nuit, une fenêtre allumée', {
    vie: 'eau', eau: [[1.6, 57.3, 49, 57.3, 47.5, 62, 45.5, 66, 44, 70, 40, 73.5, 20, 73, 18, 70.5, 1.6, 70]], feu: [67.7, 48.7],
  }),
  lac: g('lac', 520, 1.425, 'le lac', 'Un lac entre les arbres, deux personnes assises au bord', {
    vie: 'eau', eau: [[22, 68, 60, 69, 66, 70, 64, 73, 58, 75.5, 52, 79, 46, 83, 38, 85, 30, 84, 27, 78, 24, 72]],
  }),
  etang: g('etang', 720, 1.2913, 'l’étang', 'Un étang devant un hameau, au coucher du soleil', {
    vie: 'eau', eau: [[1.6, 73.5, 20, 74.5, 60, 75, 72, 76, 68, 80, 62, 83, 54, 86, 47, 90, 44, 98.4, 1.6, 98.4]],
  }),
  moulin: g('moulin', 380, 1.2952, 'le moulin', 'Un moulin à vent sur une butte', { vie: 'moulin', grand: 'moulin-v', petit: 'moulin-vs' }),
  bac: g('bac', 860, 1.3, 'la rivière', 'Un bac traverse une rivière', {
    vie: 'eau',
    eau: [
      [1.6, 57, 58, 56.5, 56, 60, 48, 64, 42, 68, 30, 69, 12, 73, 1.6, 72],
      [1.6, 78, 14, 79, 30, 82, 50, 83.5, 70, 82, 85, 79, 94, 81, 88, 87, 82, 92, 78, 98.4, 40, 98.4, 30, 92, 10, 92, 1.6, 90],
    ],
  }),
  porte: g('porte', 620, 1.2962, 'la maison', 'Une vieille maison couverte de vigne, quelqu’un assis à la porte', { vie: 'fumee', feu: [75.5, 15.2] }),
  chemin: g('chemin', 690, 0.7266, 'le chemin', 'Un chemin qui monte entre les montagnes', {
    vie: 'oiseaux', ciel: [[18, 6, 84, 6, 84, 14, 60, 13, 40, 11, 30, 16, 18, 22]],
  }),
};

export const HEURES: Heure[] = ['aube', 'jour', 'orage', 'couchant', 'nuit'];

/** Les gravures proposées pour une nouvelle page, cinq par cinq. */
export const PLANCHES = [
  ['ciel-aube', 'ciel-jour', 'ciel-orage', 'ciel-couchant', 'ciel-nuit'],
  ['neige', 'averse', 'mer', 'lac', 'etang'],
  ['moulin', 'bac', 'porte', 'chemin'],
];

/** Petites gravures d'ornement, sans vie propre : hauteur divisée par largeur. */
export const ORNEMENTS = { plume: 0.6333, encrier: 0.9074 };

export const adresse = (nom: string) => `/img/${nom}.webp`;
export const timbreDuCiel = (h: Heure = 'nuit') => adresse(`ciel-${h}-s`);

/** Le tirage qui convient à cette largeur d'écran. */
export function tirage(cle: string, largeurPx: number): string {
  const v = GRAVURES[cle] ?? GRAVURES['ciel-nuit'];
  return adresse(largeurPx > v.lp * 1.25 ? v.grand : v.petit);
}
