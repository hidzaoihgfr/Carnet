import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { Brouillon, Carnet, Reglages, Souvenir } from './types';

export interface Ouverture {
  carnet: Carnet;
  brouillons: Record<string, Brouillon>;
  reglages: Reglages;
  /** Le carnet n'a pas pu être relu : le nom de la copie qui a pris sa place, vide si aucune ne s'ouvrait. */
  secours?: string | null;
}

/** Ce qui se passe hors du livre : les fichiers, Windows, la feuille volante. */
export interface Fond {
  ouvrir(): Promise<Ouverture>;
  /** Écrit des pages, nouvelles ou changées. */
  poser(s: Souvenir[]): Promise<void>;
  entete(c: Partial<Pick<Carnet, 'a' | 'noms'>>): Promise<void>;
  brouillons(b: Record<string, Brouillon>): Promise<void>;
  image(id: string, original: Blob, grand: Blob, petit: Blob): Promise<void>;
  /** Une image que le livre ne sait pas lire, mais Windows peut-être (celles d'un iPhone). */
  convertir(f: Blob): Promise<Blob>;
  photo(id: string, taille: 'grand' | 'petit'): string;
  regler(r: { raccourci?: string; demarrage?: boolean }): Promise<Reglages>;
  dossier(): Promise<void>;
  /** Tout le carnet en simples fichiers. Rend le nom du dossier, ou rien si on a renoncé. */
  copier(): Promise<string | null>;
  /** Le carnet, enrichi d'une copie, et le nombre de pages revenues. Rien si on a renoncé. */
  reprendre(): Promise<{ carnet: Carnet; pages: number } | null>;
  pret(): Promise<void>;
  fermer(): Promise<void>;
  pleinEcran(): Promise<void>;
  /** Une note est arrivée de la feuille volante. */
  surNote(f: (s: Souvenir) => void): void;
  /** La fenêtre va se fermer : le temps de finir d'écrire. */
  surFermeture(f: () => Promise<void>): void;
}

class FondWindows implements Fond {
  /** Les écritures se font une par une, dans l'ordre. */
  private file: Promise<unknown> = Promise.resolve();
  private enFile<T>(f: () => Promise<T>): Promise<T> {
    const p = this.file.then(f, f);
    this.file = p.catch(() => undefined);
    return p;
  }

  ouvrir = () => invoke<Ouverture>('ouvrir');
  poser = (souvenirs: Souvenir[]) => {
    // Une copie de l'instant : la page peut encore changer avant que son tour vienne.
    const s = structuredClone(souvenirs);
    return this.enFile(() => invoke<void>('poser', { souvenirs: s }));
  };
  entete = (champs: object) => { const c = structuredClone(champs); return this.enFile(() => invoke<void>('entete', { champs: c })); };
  brouillons = (b: Record<string, Brouillon>) => { const c = structuredClone(b); return this.enFile(() => invoke<void>('brouillons', { brouillons: c })); };
  async image(id: string, original: Blob, grand: Blob, petit: Blob) {
    const ecrit = async (sorte: string, b: Blob) => invoke<void>('image', new Uint8Array(await b.arrayBuffer()), { headers: { nom: id, sorte } });
    await ecrit('grand', grand);
    await ecrit('petit', petit);
    await ecrit('original', original);
  }
  async convertir(f: Blob) {
    return new Blob([await invoke<ArrayBuffer>('convertir', new Uint8Array(await f.arrayBuffer()))], { type: 'image/png' });
  }
  photo = (id: string, taille: 'grand' | 'petit') => convertFileSrc(`${id}-${taille}.webp`, 'images');
  regler = (r: { raccourci?: string; demarrage?: boolean }) => invoke<Reglages>('regler', { reglages: r });
  dossier = () => invoke<void>('dossier');
  copier = () => this.enFile(() => invoke<string | null>('copier'));
  reprendre = () => this.enFile(() => invoke<{ carnet: Carnet; pages: number } | null>('reprendre'));
  pret = () => invoke<void>('pret');
  fermer = () => this.enFile(() => invoke<void>('fermer'));
  pleinEcran = () => invoke<void>('plein_ecran');
  surNote(f: (s: Souvenir) => void) { void listen<Souvenir>('note', (e) => f(e.payload)); }
  surFermeture(f: () => Promise<void>) { void listen('fermeture', () => { void f().catch(() => undefined).then(() => this.fermer()); }); }
}

export async function choisirFond(): Promise<Fond> {
  if ('__TAURI_INTERNALS__' in window) return new FondWindows();
  return new (await import('./fond-essai')).FondEssai();
}
