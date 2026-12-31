import type { Fond, Ouverture } from './fond';
import type { Brouillon, Carnet, Reglages, Souvenir } from './types';

/** Dans un simple navigateur, pour essayer le livre sans Windows : rien n'est gardé au-delà de l'onglet. */
export class FondEssai implements Fond {
  private images = new Map<string, string>();
  private note?: (s: Souvenir) => void;
  private r: Reglages = { raccourci: 'Alt+N', repond: true, demarrage: true, version: '1.0.0' };
  journal: string[] = [];

  constructor() {
    Object.assign(window, { fond: this });
  }

  private lit<T>(cle: string, defaut: T): T {
    const v = sessionStorage.getItem(cle);
    return v ? (JSON.parse(v) as T) : defaut;
  }

  async ouvrir(): Promise<Ouverture> {
    const carnet = this.lit<Carnet>('carnet', { version: 1, cree: new Date().toISOString(), souvenirs: [] });
    return { carnet, brouillons: this.lit('brouillons', {}), reglages: this.r, secours: sessionStorage.getItem('secours') };
  }
  async poser(s: Souvenir[]) {
    const c = (await this.ouvrir()).carnet;
    for (const m of s) {
      const i = c.souvenirs.findIndex((q) => q.id === m.id);
      if (i < 0) c.souvenirs.push(m); else c.souvenirs[i] = m;
    }
    this.journal.push(`poser ${s.map((m) => m.id).join(' ')}`);
    sessionStorage.setItem('carnet', JSON.stringify(c));
  }
  async entete(e: object) {
    sessionStorage.setItem('carnet', JSON.stringify({ ...(await this.ouvrir()).carnet, ...e }));
  }
  async brouillons(b: Record<string, Brouillon>) { sessionStorage.setItem('brouillons', JSON.stringify(b)); }
  async image(id: string, _o: Blob, grand: Blob, petit: Blob) {
    this.images.set(`${id}-grand`, URL.createObjectURL(grand));
    this.images.set(`${id}-petit`, URL.createObjectURL(petit));
  }
  convertir(): Promise<Blob> { return Promise.reject(new Error('pas ici')); }
  photo(id: string, taille: string) { return this.images.get(`${id}-${taille}`) ?? ''; }
  async regler(r: { raccourci?: string; demarrage?: boolean }) { this.r = { ...this.r, ...r }; return this.r; }
  async dossier() { this.journal.push('dossier'); }
  async copier() { this.journal.push('copier'); return 'Carnet, 31 décembre 2026'; }
  /** Pour les essais : la copie qu'on choisirait. */
  copie: { carnet: Carnet; pages: number } | null | string = null;
  reprendre() { return typeof this.copie === 'string' ? Promise.reject(this.copie) : Promise.resolve(this.copie); }
  async pret() { document.documentElement.dataset.pret = '1'; }
  async fermer() { this.journal.push('fermer'); }
  async pleinEcran() { this.journal.push('plein écran'); }
  surNote(f: (s: Souvenir) => void) { this.note = f; }
  surFermeture(f: () => Promise<void>) { this.quitte = f; }
  /** Pour les essais : la fenêtre qui se ferme. */
  quitte: () => Promise<void> = async () => undefined;
  /** Pour les essais : une note qui arrive d'ailleurs. */
  arrive(s: Souvenir) { this.note?.(s); }
}
