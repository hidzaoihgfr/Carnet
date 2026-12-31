import { unite } from './outils';

let boite: HTMLDivElement | null = null;
const memoire = new Map<string, number>();

/** La hauteur qu'un texte prendra, en rem : même papier, mêmes lettres, mais hors de vue. */
export function hauteur(classe: string, texte: string, largeur: number, taille = ''): number {
  const cle = `${classe}|${largeur}|${taille}|${texte}`;
  const deja = memoire.get(cle);
  if (deja !== undefined) return deja;
  if (!boite) {
    boite = document.createElement('div');
    boite.className = 'livre mesure';
    boite.setAttribute('aria-hidden', 'true');
    document.body.append(boite);
  }
  const e = document.createElement('div');
  e.className = classe;
  e.style.cssText = `display:block;position:static;transform:none;width:${largeur}rem;margin:0;padding:0;${taille ? `font-size:${taille};` : ''}`;
  e.textContent = texte;
  boite.replaceChildren(e);
  const h = e.getBoundingClientRect().height / unite();
  boite.replaceChildren();
  if (memoire.size > 4000) memoire.clear();
  memoire.set(cle, h);
  return h;
}
