import { GRAVURES } from './gravures';
import { hauteur } from './mesure';
import { clamp } from './outils';
import { court, lignes, paragraphes, titre } from './textes';
import type { Souvenir } from './types';

/** Une double page fait deux pages de 78 rem ; on écrit entre ces bords-là. */
export const BORD = [8.6, 6.4];
export const LARGEUR = 63.2;
export const HAUT = 8.4;
export const BAS = 74.9;
const PLUS_HAUTE = 50;

/** Chaque page a ses deux colonnes à elle, pour que deux pages ne se ressemblent pas. */
const COUPES = [[24.4, 33.8], [37.6, 21.2], [29.2, 29.6], [21.4, 37.4], [33.4, 25.4]];

/* ---- Ce qui se lit sur le tableau ---- */

/** Les lignes d'une citation, coupée si elle est longue. */
export function extraitCitation(m: Souvenir): string[] {
  const L = lignes(m.b).filter((l) => l.trim());
  if (L.join(' ').length <= 190 && L.length <= 5) return L;
  if (L.length > 2 && L.slice(0, 2).join(' ').length > 40) return [L[0], court(L[1], 200)];
  return [court(L[0].length > 90 ? L[0] : L.slice(0, 3).join(' '), 170)];
}
export const extrait = (m: Souvenir) => {
  const P = m.k === 'histoire' ? paragraphes(m.chap?.[0]?.b ?? '') : paragraphes(m.b), n = m.k === 'note' ? 150 : 190;
  return P.length ? (P[0].length < 60 && P[1] && m.k !== 'histoire' ? court(P.join(' '), n) : court(P[0], n)) : '';
};

/** L'image d'une page : hauteur divisée par largeur. */
export const proportion = (m: Souvenir) => m.photo?.r ?? GRAVURES[m.img ?? '']?.r ?? 1;

/** Une histoire montre son image quand elle a la place. */
export const large = (m: Souvenir) => m.k === 'histoire' && (m.w ?? 0) >= 52;
export const imageHistoire = (m: Souvenir) => {
  const r = proportion(m), w = Math.min(32, 25 / r);
  return { w, h: w * r };
};

/** La place qu'une chose prend sur le tableau, en hauteur. */
export function haute(m: Souvenir, w = m.w ?? 24): number {
  switch (m.k) {
    case 'moment':
      return w * proportion(m) + 0.7 + hauteur('leg planche', `Fig. 88. ${titre(m, 60)}`, w + 6);
    case 'citation':
      return extraitCitation(m).reduce((s, l) => s + hauteur('leg vers', l.trim(), w - (/^\s/.test(l) ? 3.4 : 0)), 0) + (m.auteur ? 2.8 : 0);
    case 'idee':
      return (m.orn === 'filet' ? 2.2 : 12.26) + hauteur('leg idee', extrait(m), w);
    case 'note':
      return Math.max(3.9, hauteur('main leg billet', extrait(m), w - 4.4));
    case 'histoire': {
      const seul = !large({ ...m, w }), i = imageHistoire(m), l = seul ? w : w - i.w - 2.6;
      const t = 1.7 + hauteur('leg recit', titre(m, 60), l) + 0.8 + hauteur('debut', extrait(m), l);
      return seul ? t : Math.max(i.h, t);
    }
  }
}

/* ---- Où poser une chose nouvelle ---- */

interface Place { p: number; x: number; y: number; w: number }
type Posee = Souvenir & Required<Pick<Souvenir, 'p' | 'x' | 'y' | 'w'>>;
export const posee = (m: Souvenir): m is Posee => m.p !== undefined && m.x !== undefined && m.y !== undefined && m.w !== undefined;

/** La première hauteur libre d'une colonne, ou rien. */
function descend(autres: Posee[], x: number, w: number, h: number, bas = BAS): number | null {
  const cote = autres.filter((o) => Math.min(x + w, o.x + o.w) - Math.max(x, o.x) > -1.4).map((o) => ({ a: o.y, b: o.y + haute(o) }));
  for (const y of [HAUT, ...cote.map((o) => o.b + 3)].sort((a, b) => a - b)) {
    if (y < HAUT || y + h > bas + 0.05) continue;
    if (cote.every((o) => y + h + 2.6 <= o.a || y >= o.b + 2.6)) return y;
  }
  return null;
}

/** Dans l'une des deux colonnes de la page. La première chose qu'on y pose se met à gauche, dans la colonne qui lui va ; les autres suivent. */
function surPage(m: Souvenir, autres: Posee[], p: number): Place | null {
  const x0 = BORD[p % 2], debout = m.k === 'moment' ? proportion(m) > 1.15 : m.k === 'idee' || m.k === 'note';
  let [a, b] = COUPES[p % COUPES.length];
  const premiere = autres.filter((o) => Math.abs(o.x - x0) < 4).sort((o, q) => o.y - q.y)[0];
  if (autres.length ? premiere && Math.abs(premiere.w - b) < Math.abs(premiere.w - a) : a < b !== debout) [a, b] = [b, a];
  const colonnes = [{ x: x0, w: a }, { x: x0 + LARGEUR - b, w: b }];
  if (m.k === 'histoire') {
    const y = descend(autres, x0, LARGEUR, haute(m, LARGEUR));
    if (y !== null) return { p, x: x0, y, w: LARGEUR };
  }
  const essais: (Place & { rang: number })[] = [];
  for (const c of colonnes) {
    let w = c.w;
    if (m.k === 'moment') w = Math.min(w, PLUS_HAUTE / proportion(m));
    if (m.k === 'note') w = Math.min(w, 30);
    // Trop haute pour ce qu'il reste ? Un peu plus petite, si elle reste belle.
    for (const k of m.k === 'moment' ? [1, 0.86, 0.72] : [1]) {
      const l = w * k, y = l >= 14 ? descend(autres, c.x + (c.w - l) / 2, l, haute(m, l)) : null;
      if (y === null) continue;
      const etroite = c.w === Math.min(a, b);
      essais.push({ p, x: c.x + (c.w - l) / 2, y, w: l, rang: y + (1 - k) * 30 + (etroite === debout ? 0 : 4) });
      break;
    }
  }
  return premier(essais);
}

/** Quand on a tout déplacé à sa façon : là où il reste de la place, au milieu du reste. */
function entre(m: Souvenir, autres: Posee[], p: number): (Place & { rang: number })[] {
  const x0 = BORD[p % 2], x1 = x0 + LARGEUR, essais: (Place & { rang: number })[] = [];
  const large = m.k === 'moment' ? Math.min(27, PLUS_HAUTE / proportion(m)) : m.k === 'histoire' ? 40 : m.k === 'citation' ? 34 : 27;
  for (const k of [1, 0.88, 0.76, 0.66]) {
    const w = large * k;
    if (w < 14) break;
    for (const x of new Set([x0, x1 - w, ...autres.flatMap((o) => [o.x + o.w + 3, o.x - 3 - w])])) {
      const y = x > x0 - 0.05 && x + w < x1 + 0.05 ? descend(autres, x, w, haute(m, w)) : null;
      if (y !== null) essais.push({ p, x, y, w, rang: y + (1 - k) * 40 });
    }
  }
  return essais;
}

function premier(essais: (Place & { rang: number })[]): Place | null {
  if (!essais.length) return null;
  const { rang: _, ...place } = essais.reduce((q, r) => (r.rang < q.rang ? r : q));
  return place;
}

/** Un endroit libre : sur la double page qu'on regarde s'il y a de la place, sinon à la suite du carnet. */
export function placer(m: Souvenir, souvenirs: Souvenir[], ici?: number): void {
  if (m.k === 'idee') m.orn = 'encrier';
  Object.assign(m, cherche(m, souvenirs, ici));
  if (m.k !== 'idee' || !souvenirs.some((o) => o !== m && !o.arrache && o.k === 'idee' && o.orn === 'encrier' && o.p !== undefined && o.p >> 1 === m.p! >> 1)) return;
  m.orn = 'filet';
  Object.assign(m, cherche(m, souvenirs, ici));
}

function cherche(m: Souvenir, souvenirs: Souvenir[], ici?: number): Place {
  const posees = souvenirs.filter((o): o is Posee => o.id !== m.id && !o.arrache && posee(o));
  const derniere = posees.reduce((s, o) => Math.max(s, o.p >> 1), 0);
  for (const n of [...(ici === undefined ? [] : [ici]), derniere, derniere + 1]) {
    const pages = [2 * n, 2 * n + 1].map((p) => ({ p, autres: posees.filter((o) => o.p === p) }));
    for (const { p, autres } of pages) {
      const l = surPage(m, autres, p);
      if (l) return l;
    }
    const l = premier(pages.flatMap(({ p, autres }) => entre(m, autres, p)));
    if (l) return l;
  }
  // Une chose si grande qu'elle ne tient nulle part se pose en haut d'une page neuve.
  const p = 2 * derniere + 2;
  return { p, x: BORD[0], y: HAUT, w: m.k === 'moment' ? Math.min(33, PLUS_HAUTE / proportion(m)) : 34 };
}

/** Garde une chose dans sa page. */
export function borner(m: Souvenir, p: number, x: number, y: number, w: number) {
  const d = p % 2;
  return {
    x: clamp(x, d ? 3.5 : 5.4, Math.max(d ? 3.5 : 5.4, 78 - w - (d ? 5.4 : 3.5))),
    y: clamp(y, 6.2, Math.max(8, 75.2 - haute(m, w))),
  };
}

/** Posée sur une autre ? Alors elle garde son papier. */
export function dessus(m: Souvenir, souvenirs: Souvenir[]): boolean {
  if (!posee(m)) return false;
  const i = souvenirs.indexOf(m), h = haute(m), z = m.z ?? 0;
  return souvenirs.some((o, j) => o !== m && !o.arrache && posee(o) && o.p === m.p && ((o.z ?? 0) < z || ((o.z ?? 0) === z && j < i))
    && Math.min(m.x + m.w, o.x + o.w) - Math.max(m.x, o.x) > 0.8 && Math.min(m.y + h, o.y + haute(o)) - Math.max(m.y, o.y) > 1.2);
}
