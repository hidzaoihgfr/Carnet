import type { Heure, Souvenir } from './types';

const MOIS = 'janvier février mars avril mai juin juillet août septembre octobre novembre décembre'.split(' ');

/** « 31 décembre », avec l'année quand ce n'est plus celle-ci. */
export function jour(quand: string | Date, avecAnnee?: boolean): string {
  const d = new Date(quand);
  if (isNaN(+d)) return '';
  const an = avecAnnee ?? d.getFullYear() !== new Date().getFullYear();
  return `${d.getDate()}${d.getDate() === 1 ? 'er' : ''} ${MOIS[d.getMonth()]}${an ? ` ${d.getFullYear()}` : ''}`;
}

/** « 31 décembre, 14 h 18 » : pour une note, l'heure compte. */
export function jourEtHeure(quand: string | Date): string {
  const d = new Date(quand);
  return `${jour(d)}, ${d.getHours()} h ${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Le ciel qu'il fait à cette heure-là. */
export function cielDe(quand: string | Date): Heure {
  const h = new Date(quand).getHours();
  return h < 5 ? 'nuit' : h < 8 ? 'aube' : h < 17 ? 'jour' : h < 21 ? 'couchant' : 'nuit';
}

export function romain(n: number): string {
  const v: [number, string][] = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let s = '';
  for (const [k, l] of v) while (n >= k) { s += l; n -= k; }
  return s;
}

export const chapitre = (i: number) => (i === 0 ? 'CHAPITRE PREMIER' : `CHAPITRE ${romain(i + 1)}`);

/** Les premiers mots d'un texte, coupés à un endroit qui se lit bien. */
export function court(texte: string, n = 34): string {
  let t = texte.trim().split('\n')[0].trim();
  if (t.length <= n) return t;
  const e = t.lastIndexOf(' ', n);
  t = t.slice(0, e > 8 ? e : n);
  for (let i = 0; i < 3; i++) t = t.replace(/[\s,;:.]+$/, '').replace(/\s(et|de|d’|d'|du|des|la|le|les|un|une|à|au|aux|que|qui|en|ou|où|mais|sur|pour|dans|son|sa|ses|il|elle|on)$/i, '');
  return `${t}…`;
}

/** Ce qui se lit dans un souvenir, d'un seul tenant. */
export const corps = (m: Souvenir) => (m.k === 'histoire' ? (m.chap ?? []).map((c) => c.b).join('\n') : m.b);

/** Son titre, ou à défaut ses premiers mots. */
export function titre(m: Souvenir, n = 34): string {
  const t = m.t.trim();
  if (t) return t.length > n * 1.7 ? court(t, Math.round(n * 1.6)) : t;
  return court(corps(m), n) || (m.s ? court(`ça sentait ${m.s}`, n) : '') || 'Sans titre';
}

/** Des espaces insécables là où l'imprimeur en met. */
export const propre = (t: string) => t.replace(/ ([:»?!;])/g, '\u00a0$1').replace(/« /g, '«\u00a0');

/** Les mots, chacun avec sa ponctuation. */
export function mots(t: string): string[] {
  return propre(t).split(/[ \t\n]+/).filter(Boolean);
}

export const lignes = (t: string) => t.replace(/\r/g, '').split('\n');

export const paragraphes = (t: string) => lignes(t).map((l) => l.trim()).filter(Boolean);

/** Pour chercher sans se soucier des accents ni des majuscules. */
export const nu = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'").replace(/œ/gi, 'oe').replace(/æ/gi, 'ae').toLowerCase();
