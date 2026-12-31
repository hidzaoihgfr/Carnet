import { Component, type ReactNode } from 'react';
import { Encre } from '../encre/encre';
import { Feuille } from '../encre/feuille';
import type { Fond, Ouverture } from '../fond';
import { adresse, GRAVURES, tirage } from '../gravures';
import { nouvelId, unite } from '../outils';
import { placer, posee } from '../place';
import { cielDe, jour, titre } from '../textes';
import type { Brouillon, Carnet, Reglages, Souvenir, Vue } from '../types';
import type { Prise } from './tenir';
import { auBout } from './Histoire';
import { Mur } from './Mur';
import { Neuf } from './Neuf';
import { NoteCollee } from './Note';
import { Ouvert } from './Ouvert';
import { Table } from './Table';
import { Titre } from './Titre';

interface Props { fond: Fond; depart: Ouverture }
interface Etat {
  /** Les deux côtés du décor : la page qu'on voit, et celle qui se prépare. */
  sp: [Vue | null, Vue | null];
  ici: 0 | 1;
  sens: 0 | 1 | -1;
  note: boolean;
  souci: string;
  rev: number;
}
export interface Lien { vue: Vue; texte: string }

const cle = (v: Vue) => (v.k === 'mur' ? `mur ${v.n}` : v.k === 'ouvert' ? `ouvert ${v.id}` : v.k === 'neuf' ? `neuf ${v.id ?? ''}` : v.k);
const feuillet = (v: Vue) => ('f' in v ? v.f : 0);
const DANS_UN_CHAMP = 'input,textarea,[contenteditable="true"]';
const DISQUE = 'Rien ne s’écrit plus sur le disque : est-il plein ?';

export class Livre extends Component<Props, Etat> {
  readonly fond: Fond;
  readonly encre = new Encre();
  readonly feuille = new Feuille(this.encre);
  carnet: Carnet;
  attente: Record<string, Brouillon>;
  reglages: Reglages;

  racine: HTMLElement | null = null;
  mains: HTMLElement | null = null;
  readonly cote: [HTMLElement | null, HTMLElement | null] = [null, null];

  /** Une page est en train de se tourner. */
  pris = false;
  private voulu: Vue | null = null;
  /** Ce qu'on tient à la main sur le tableau. */
  prise: Prise | null = null;
  porte = '';
  /** Une image dont on tire le coin. */
  etire = false;
  /** La dernière double page du tableau qu'on a vue, et celle qu'on vient d'arracher. */
  mur = 0;
  arrachee = '';
  /** Nombre de feuillets de chaque page ouverte, une fois posée. */
  readonly feuillets = new Map<string, number>();
  readonly reclames = new Map<string, string>();
  /** Une image déposée ou collée, que la page à écrire viendra prendre. */
  imageEnAttente: File | null = null;
  recoit: ((f: File) => void) | null = null;
  /** Ce que la page à écrire a encore à garder, si le livre se ferme. */
  finit: (() => void) | null = null;

  private tours = 0;
  private avance = 0;
  private reveil = 0;
  private tremble = 0;
  private bientot = 0;
  private molette = 0;
  private mq = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(p: Props) {
    super(p);
    this.fond = p.fond;
    this.carnet = p.depart.carnet;
    this.attente = p.depart.brouillons;
    this.reglages = p.depart.reglages;
    this.encre.calme = this.mq.matches;
    this.encre.occupe = () => this.pris;
    this.range();
    this.mur = this.dernier();
    this.state = { sp: [this.vivants().length ? { k: 'mur', n: this.mur } : { k: 'titre' }, null], ici: 0, sens: 0, note: false, souci: this.abime(p.depart.secours), rev: 0 };
  }

  private abime(copie?: string | null) {
    if (copie === undefined || copie === null) return '';
    if (!copie) return 'Le carnet était abîmé, et aucune copie ne s’ouvre. Il est resté dans son dossier.';
    const j = jour(`${copie}T12:00:00`);
    return `Le carnet était abîmé : voici ${j ? `sa copie du ${j}` : 'sa dernière bonne copie'}.`;
  }

  componentDidMount() {
    this.mq.addEventListener('change', this.calme);
    addEventListener('resize', this.taille);
    addEventListener('keydown', this.touche);
    addEventListener('paste', this.colle);
    addEventListener('dragover', this.survole);
    addEventListener('drop', this.depose);
    this.fond.surNote((s) => this.accueille(s));
    this.fond.surFermeture(async () => {
      (document.activeElement as HTMLElement | null)?.blur();
      this.finit?.();
      this.gardeCommencee();
    });
    void this.feuille.prepare();
    this.encre.repos(this.cote[0]);
    this.encre.encrer(this.cote[0], 500, 2600);
    this.respire(5600);
    this.avance = window.setTimeout(async () => { for (const k of ['aile', 'colle', 'feuillet', 'encrier', 'plume', 'chemin', 'ciel-aube', 'ciel-couchant']) await this.encre.image(adresse(k)); }, 1500);
  }

  componentWillUnmount() {
    this.encre.ferme();
    for (const t of [this.avance, this.reveil, this.tremble]) clearTimeout(t);
    this.mq.removeEventListener('change', this.calme);
    removeEventListener('resize', this.taille);
    removeEventListener('keydown', this.touche);
    removeEventListener('paste', this.colle);
    removeEventListener('dragover', this.survole);
    removeEventListener('drop', this.depose);
  }

  private calme = () => { this.encre.calme = this.mq.matches; if (this.mq.matches) this.encre.apaise(null, true); };
  private taille = () => {
    clearTimeout(this.tremble);
    this.tremble = window.setTimeout(() => { this.encre.repos(this.cote[this.state.ici]); this.redessine(); }, 160);
  };

  pose(s: Partial<Etat>): Promise<void> {
    return new Promise((r) => this.setState(s as Etat, r));
  }
  redessine = () => this.pose({ rev: this.state.rev + 1 });

  /* ---- Le carnet ---- */

  get vue(): Vue { return this.state.sp[this.state.ici]!; }
  vivants() { return this.carnet.souvenirs.filter((m) => !m.arrache); }
  trouve(id: string) { return this.carnet.souvenirs.find((m) => m.id === id); }
  /** La dernière double page du tableau où il y a quelque chose. */
  derniere() { return this.vivants().reduce((s, m) => Math.max(s, (m.p ?? 0) >> 1), 0); }
  /** Celle du souvenir le plus récent : c'est là que le carnet se rouvre. */
  private dernier() {
    const v = this.vivants();
    return v.length ? (v.reduce((a, b) => (b.quand >= a.quand ? b : a)).p ?? 0) >> 1 : 0;
  }
  surMur(n: number) { return this.vivants().filter((m) => (m.p ?? 0) >> 1 === n); }

  /** Les notes venues d'ailleurs n'ont pas encore de place. */
  private range() {
    const neuves = this.vivants().filter((m) => !posee(m));
    for (const m of neuves) placer(m, this.carnet.souvenirs);
    if (neuves.length) this.ecrit(neuves);
  }

  private ecrit(s: Souvenir[]) {
    this.fond.poser(s).then(
      () => { if (this.state?.souci === DISQUE) this.setState({ souci: '' }); },
      () => this.setState({ souci: DISQUE }),
    );
  }

  /** Écrit une page sans rien redessiner : on est en train d'y écrire. */
  sauve(m: Souvenir) { if (!m.arrache && this.trouve(m.id)) this.ecrit([m]); }

  /** Garde des pages, nouvelles ou changées, et redessine. */
  garde(...s: Souvenir[]) {
    for (const m of s) if (!this.carnet.souvenirs.includes(m)) this.carnet.souvenirs.push(m);
    this.ecrit(s);
    return this.redessine();
  }

  brouillon(id: string, b: Brouillon | null) {
    if (b) this.attente[id] = b; else delete this.attente[id];
    void this.fond.brouillons(this.attente).catch(() => undefined);
  }

  /** Une note refermée sans être gardée sera encore là, même demain. */
  get noteCommencee() { return this.attente.note?.b ?? ''; }
  commence(texte: string) {
    if (texte.trim()) this.attente.note = { k: 'note', t: '', d: '', s: '', b: texte, auteur: '', source: '', img: '' }; else delete this.attente.note;
    clearTimeout(this.bientot);
    this.bientot = window.setTimeout(() => this.gardeCommencee(), 600);
  }
  gardeCommencee() {
    if (!this.bientot) return;
    clearTimeout(this.bientot);
    this.bientot = 0;
    void this.fond.brouillons(this.attente).catch(() => undefined);
  }

  image(m: { img?: string; photo?: { id: string; r: number } }, largeur: number) {
    const px = largeur * unite() * (window.devicePixelRatio || 1);
    if (m.photo) return { src: this.fond.photo(m.photo.id, px > 700 ? 'grand' : 'petit'), r: m.photo.r, alt: '', gravure: undefined, vie: undefined };
    const k = m.img && GRAVURES[m.img] ? m.img : 'ciel-nuit', g = GRAVURES[k];
    return { src: tirage(k, px), r: g.r, alt: g.alt, gravure: k, vie: g.vie };
  }

  arrache(m: Souvenir) {
    m.arrache = new Date().toISOString();
    this.arrachee = m.id;
    this.brouillon(m.id, null);
    void this.garde(m);
    void this.va({ k: 'mur', n: (m.p ?? 0) >> 1 });
  }

  remet(m: Souvenir) {
    delete m.arrache;
    if (this.arrachee === m.id) this.arrachee = '';
    if (!posee(m)) placer(m, this.carnet.souvenirs);
    m.z = this.dessusDeTout();
    void this.garde(m).then(() => {
      if (this.vue.k !== 'mur') { void this.va({ k: 'mur', n: m.p! >> 1, neuf: m.id }); return; }
      this.apparait(m.id);
    });
  }

  dessusDeTout() { return this.carnet.souvenirs.reduce((s, m) => Math.max(s, m.z ?? 0), 0) + 1; }

  /** Une page finie se pose sur le tableau. */
  async posePage(m: Souvenir) {
    if (!posee(m)) placer(m, this.carnet.souvenirs, this.vue.k === 'mur' ? this.vue.n : this.mur);
    void this.garde(m);
    await this.va({ k: 'mur', n: m.p! >> 1, neuf: m.id });
  }

  /** Une histoire commencée s'ouvre aussitôt : on la continue là. */
  async poseHistoire(m: Souvenir) {
    placer(m, this.carnet.souvenirs, this.mur);
    void this.garde(m);
    await this.va({ k: 'ouvert', id: m.id, f: 0, ecrire: true });
  }

  gardeNote(texte: string) {
    const quand = new Date().toISOString();
    const m: Souvenir = { id: nouvelId(), k: 'note', t: '', b: texte.trim(), quand, ciel: cielDe(quand) };
    this.accueille(m, true);
  }

  /** Une note arrive : si elle tombe sur la page qu'on regarde, on la voit s'écrire. */
  private accueille(m: Souvenir, suivre = false) {
    if (this.trouve(m.id)) return;
    m.rot = Math.round((-2.4 + Math.random() * 3) * 10) / 10;
    const v = this.vue;
    placer(m, this.carnet.souvenirs, suivre && v.k === 'mur' ? v.n : undefined);
    const n = m.p! >> 1, ici = v.k === 'mur' && v.n === n;
    this.carnet.souvenirs.push(m);
    this.ecrit([m]);
    if (!ici && suivre) { void this.pose({ note: false }).then(() => this.va({ k: 'mur', n, neuf: m.id })); return; }
    void this.pose({ note: suivre ? false : this.state.note, rev: this.state.rev + 1 }).then(() => {
      const e = ici && !this.encre.calme && this.cote[this.state.ici]?.querySelector(`[data-id="${m.id}"] .billet`);
      if (e) e.animate([{ clipPath: 'inset(-20% 100% -20% -5%)' }, { clipPath: 'inset(-20% -5% -20% -5%)' }], { duration: 1100, easing: 'ease-out' });
    });
  }

  async change(r: { raccourci?: string; demarrage?: boolean }) {
    this.reglages = await this.fond.regler(r).catch(() => this.reglages);
    void this.redessine();
  }

  /** Un autre carnet, copié plus tôt ou venu d'un autre PC, rejoint celui-ci. Rend ce qu'il y a à dire. */
  async reprend(): Promise<string> {
    const r = await this.fond.reprendre().catch((e: unknown) => String(e));
    if (!r) return '';
    if (typeof r === 'string') return r;
    this.carnet = r.carnet;
    this.range();
    this.mur = this.dernier();
    await this.redessine();
    if (!r.pages) return 'Tout y était déjà';
    await this.va({ k: 'table', f: 0 });
    return '';
  }

  /* ---- Tourner les pages ---- */

  private rang(v: Vue | null): number {
    if (!v) return -1;
    if (v.k === 'titre') return 0;
    if (v.k === 'table') return 1;
    if (v.k === 'mur') return 10 + v.n;
    if (v.k === 'ouvert') return 1e5 + this.carnet.souvenirs.findIndex((m) => m.id === v.id);
    return 1e9;
  }

  /** Le numéro de la page de gauche. */
  folio(v: Vue): number {
    if (v.k === 'mur') return 2 * v.n + 2;
    const L = this.vivants(), nf = (m: Souvenir) => this.feuillets.get(m.id) ?? m.nf ?? 1;
    let p = 2 * this.derniere() + 4;
    for (const m of L) {
      if (v.k === 'ouvert' && m.id === v.id) return p + 2 * v.f;
      p += 2 * nf(m);
    }
    return p;
  }

  /** D'où l'on vient, et ce qui suit : les deux coins du bas, les flèches du clavier et la molette. */
  liens(v: Vue): { retour?: Lien; suite?: Lien } {
    const L = this.vivants(), mur = (n: number, texte = ''): Lien => ({ vue: { k: 'mur', n }, texte });
    const premier = (n: number) => { const s = this.surMur(n).sort((a, b) => a.p! - b.p! || a.y! - b.y! || a.x! - b.x!)[0]; return s ? titre(s, 20) : ''; };
    switch (v.k) {
      case 'titre':
        return { suite: L.length ? { vue: { k: 'table', f: 0 }, texte: 'Table' } : { vue: { k: 'neuf' }, texte: 'Commencer' } };
      case 'table': {
        const n = this.feuillets.get('table') ?? 1;
        return {
          retour: { vue: v.f ? { k: 'table', f: v.f - 1 } : { k: 'titre' }, texte: 'Retour' },
          suite: v.f < n - 1 ? { vue: { k: 'table', f: v.f + 1 }, texte: 'Suite' } : mur(0, premier(0) || 'Le tableau'),
        };
      }
      case 'mur': {
        const d = this.derniere(), plein = this.surMur(v.n).length > 0;
        return {
          retour: v.n ? mur(v.n - 1, 'Retour') : { vue: L.length ? { k: 'table', f: 0 } : { k: 'titre' }, texte: 'Retour' },
          suite: v.n < d ? mur(v.n + 1, premier(v.n + 1) || 'Suite') : plein ? mur(v.n + 1, 'Page blanche') : undefined,
        };
      }
      case 'ouvert': {
        const i = L.findIndex((m) => m.id === v.id), m = L[i], n = this.feuillets.get(v.id) ?? 1, apres = L[i + 1];
        return {
          retour: v.f ? { vue: { ...v, f: v.f - 1, ecrire: false }, texte: 'Retour' } : mur((m?.p ?? 0) >> 1, 'Retour'),
          suite: v.f < n - 1 ? { vue: { ...v, f: v.f + 1, ecrire: false }, texte: this.reclames.get(`${v.id} ${v.f}`) ?? 'Suite' }
            : apres ? { vue: { k: 'ouvert', id: apres.id, f: 0 }, texte: titre(apres, 28) } : undefined,
        };
      }
      case 'neuf':
        return { retour: v.id ? { vue: { k: 'ouvert', id: v.id, f: 0 }, texte: 'Retour' } : mur(this.mur, 'Retour') };
    }
  }

  async va(vue: Vue): Promise<void> {
    // Un clic pendant que la page se tourne n'est pas perdu.
    if (this.pris) { this.voulu = vue; return; }
    const la = this.vue, meme = cle(la) === cle(vue);
    if (meme && feuillet(la) === feuillet(vue)) return;
    this.pris = true;
    this.voulu = null;
    try {
      await this.feuille.prepare();
      if (meme) await this.feuillette(vue); else await this.passe(vue);
    } finally {
      this.pris = false;
    }
    const q = this.voulu as Vue | null;
    this.voulu = null;
    if (q) await this.va(q);
  }

  /** Vers une autre page : elle se prépare de l'autre côté du décor. */
  private async passe(vue: Vue) {
    const la = this.state.sp[this.state.ici], a = this.state.ici, b = (1 - a) as 0 | 1, d = this.rang(vue) >= this.rang(this.state.sp[a]) ? 1 : -1;
    (document.activeElement as HTMLElement | null)?.blur();
    this.encre.apaise();
    if (vue.k === 'mur') this.mur = vue.n;
    if (this.arrachee && !(vue.k === 'mur' && (this.trouve(this.arrachee)?.p ?? -9) >> 1 === vue.n)) this.arrachee = '';
    const sp: Etat['sp'] = [...this.state.sp];
    sp[b] = vue;
    await this.pose({ sp, note: false, souci: this.state.souci === DISQUE ? DISQUE : '' });
    const el = this.cote[b]!;
    this.avant(el, vue);
    await this.pretes(el);
    this.encre.repos(el);
    await new Promise((r) => requestAnimationFrame(r));
    if (!this.encre.calme) {
      const recto = this.feuille.cliche(this.cote[a]!, d > 0 ? 1 : 0), verso = this.feuille.cliche(el, d > 0 ? 0 : 1);
      this.feuille.pose(recto, verso, d);
      await this.pose({ sens: d });
      await this.feuille.tourne(recto, verso, d);
    }
    const s2: Etat['sp'] = [...this.state.sp];
    s2[a] = null;
    await this.pose({ sp: s2, ici: b, sens: 0 });
    this.feuille.range();
    if (la?.k === 'ouvert') this.elague(la.id);
    this.apres(el, vue);
  }

  /** Un chapitre commencé puis laissé vide ne reste pas dans l'histoire. */
  private elague(id: string) {
    const m = this.trouve(id), c = m?.chap;
    if (!m || !c || c.length < 2 || c.at(-1)!.b || c.at(-1)!.t) return;
    while (c.length > 1 && !c.at(-1)!.b && !c.at(-1)!.t) c.pop();
    this.sauve(m);
  }

  /** Dans la même page, un feuillet plus loin : le texte continue, le curseur aussi. */
  private async feuillette(vue: Vue) {
    const i = this.state.ici, el = this.cote[i]!, d = feuillet(vue) > feuillet(this.vue) ? 1 : -1;
    const change = () => { const sp: Etat['sp'] = [...this.state.sp]; sp[i] = vue; return this.pose({ sp, note: false }); };
    this.encre.apaise(el, true);
    if (this.encre.calme) { await change(); return; }
    const face = this.feuille.cliche(el, d > 0 ? 0 : 1), recto = this.feuille.cliche(el, d > 0 ? 1 : 0);
    this.feuille.pose(recto, recto, d, face);
    await change();
    const verso = this.feuille.cliche(el, d > 0 ? 0 : 1);
    await this.feuille.tourne(recto, verso, d, face);
    this.feuille.range();
    this.encre.repos(el);
  }

  private async pretes(el: Element) {
    const im = [...el.querySelectorAll('img')].map((i) => i.decode().catch(() => undefined));
    await Promise.race([Promise.all(im), new Promise((r) => setTimeout(r, 1100))]);
  }

  /** La page attend, encore pâle, d'être ouverte. */
  private avant(el: Element, vue: Vue) {
    if (this.encre.calme) return;
    if (vue.k === 'neuf' || vue.k === 'ouvert') el.querySelectorAll('canvas[data-encre]').forEach((c) => this.encre.pale(c.parentElement!));
    if (vue.k === 'mur' && vue.neuf) this.piece(el, vue.neuf)?.style.setProperty('opacity', '0');
  }

  private apres(el: Element, vue: Vue) {
    if (vue.k === 'ouvert') this.revient(el, vue.id);
    if (vue.k === 'neuf') this.encre.encrer(el, 150, 2100, 150);
    if (vue.k === 'titre') this.encre.revient(el, 0, el.querySelector<HTMLElement>('canvas[data-encre]')?.dataset.gravure);
    if (vue.k === 'mur' && vue.neuf) this.apparait(vue.neuf);
    if (vue.k === 'ouvert' && vue.ecrire) auBout(el);
    else el.querySelector<HTMLElement>('[data-premier]')?.focus({ preventScroll: true });
  }

  revient(el: Element, id: string) {
    const m = this.trouve(id);
    this.encre.revient(el, 1900, m && !m.photo ? m.img ?? (m.k === 'histoire' ? 'chemin' : undefined) : undefined);
  }

  piece(el: Element | null | undefined, id: string) {
    return el?.querySelector<HTMLElement>(`[data-id="${id}"]`);
  }

  private apparait(id: string) {
    const e = this.piece(this.cote[this.state.ici], id);
    if (!e) return;
    e.style.opacity = '';
    if (this.encre.calme) return;
    this.encre.encrer(e, 700, 2600);
    e.animate([{ opacity: 0, filter: 'blur(.5rem)' }, { opacity: 1, filter: 'blur(0)' }], { duration: 1500, easing: 'ease-out' });
  }

  /** Sur le tableau, les images se réveillent à tour de rôle. */
  private respire(t: number) {
    clearTimeout(this.reveil);
    this.reveil = window.setTimeout(async () => {
      const el = this.cote[this.state.ici], v = this.vue;
      this.respire(3400);
      if (this.encre.calme || this.pris || this.prise || this.state.note || document.hidden || !document.hasFocus() || !el || (v.k !== 'mur' && v.k !== 'titre')) return;
      const L = [...el.querySelectorAll<HTMLCanvasElement>('canvas[data-vie]')].filter((c) => c.dataset.vie && c.getBoundingClientRect().width);
      if (!L.length) return;
      const c = L[this.tours++ % L.length];
      if (this.encre.de(c)) return;
      const j = await this.encre.anime(c, c.dataset.gravure);
      if (j && v.k === 'mur') setTimeout(() => { if (!c.closest('.lum')?.matches(':hover')) j.stop!(); }, c.dataset.vie === 'moulin' ? 11000 : 6200);
    }, t);
  }

  /* ---- Le clavier, la molette, ce qu'on dépose ---- */

  private touche = (e: KeyboardEvent) => {
    const champ = (e.target as Element | null)?.closest?.<HTMLElement>(DANS_UN_CHAMP);
    const k = e.key.toLowerCase();
    if (e.key === 'F11') { e.preventDefault(); void this.fond.pleinEcran(); return; }
    // Les raccourcis d'un navigateur n'ont rien à faire dans un livre.
    if (['F1', 'F3', 'F5', 'F7'].includes(e.key) || (e.ctrlKey && !e.altKey && ['r', 'p', 'g', 'j', 'u', 's', 'o', 'h', 'd', 'e', 'l'].includes(k))) e.preventDefault();
    if (e.ctrlKey && !e.altKey && !e.shiftKey) {
      if (k === 'f') { e.preventDefault(); if (this.vue.k === 'table' && !this.vue.f) this.cote[this.state.ici]?.querySelector<HTMLElement>('[data-cherche]')?.focus(); else if (this.vivants().length) void this.va({ k: 'table', f: 0, cherche: true }); }
      if (k === 'n') { e.preventDefault(); if (this.vue.k !== 'neuf') void this.va({ k: 'neuf' }); }
    }
    if (this.state.note || this.prise || e.altKey || e.ctrlKey || e.metaKey) return;
    if (champ) { if (e.key === 'Escape') champ.blur(); return; }
    const l = this.liens(this.vue);
    if (['ArrowRight', 'PageDown'].includes(e.key) && l.suite) void this.va(l.suite.vue);
    else if (['ArrowLeft', 'PageUp'].includes(e.key) && l.retour) void this.va(l.retour.vue);
    else if (e.key === 'Escape' && this.vue.k !== 'mur' && this.vivants().length) void this.va({ k: 'mur', n: this.mur });
    else if (e.key === 'Home') void this.va({ k: 'titre' });
    else if (e.key === 'End') void this.va({ k: 'mur', n: this.derniere() });
    else return;
    e.preventDefault();
  };

  private roule = (e: React.WheelEvent) => {
    if (this.pris || this.prise || this.state.note || e.ctrlKey || Math.abs(e.deltaY) < 8 || e.timeStamp < this.molette) return;
    const t = (e.target as Element).closest('textarea,[data-defile]');
    if (t && t.scrollHeight > t.clientHeight + 2) return;
    const v = this.vue, l = this.liens(v), q = e.deltaY > 0 ? l.suite : l.retour;
    // La molette feuillette ; elle n'ouvre ni ne ferme rien.
    if (!q || q.vue.k !== v.k || (v.k === 'ouvert' && cle(q.vue) !== cle(v)) || (q.vue.k === 'mur' && q.vue.n > this.derniere())) return;
    this.molette = e.timeStamp + 1500;
    void this.va(q.vue);
  };

  private imageDe(d: DataTransfer | null): File | null {
    return [...(d?.files ?? [])].find((f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif|svg|tiff?)$/i.test(f.name)) ?? null;
  }
  private recevoir(f: File) {
    if (this.recoit) { this.recoit(f); return; }
    this.imageEnAttente = f;
    void this.va({ k: 'neuf' });
  }
  private colle = (e: ClipboardEvent) => {
    const f = this.imageDe(e.clipboardData);
    if (!f || this.state.note) return;
    e.preventDefault();
    this.recevoir(f);
  };
  private survole = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } };
  private depose = (e: DragEvent) => {
    if (!e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    const f = this.imageDe(e.dataTransfer);
    if (f) this.recevoir(f);
  };

  /* ---- Le dessin ---- */

  private page(v: Vue): ReactNode {
    switch (v.k) {
      case 'titre': return <Titre l={this} />;
      case 'table': return <Table l={this} vue={v} />;
      case 'mur': return <Mur l={this} vue={v} />;
      case 'ouvert': return <Ouvert l={this} vue={v} />;
      case 'neuf': return <Neuf l={this} vue={v} />;
    }
  }

  render() {
    const { sp, ici, sens, note, souci } = this.state;
    return (
      <div className="livre" ref={(e) => { this.racine = this.feuille.racine = e; }} onWheel={this.roule} onContextMenu={(e) => { if (!(e.target as Element).closest(DANS_UN_CHAMP)) e.preventDefault(); }}>
        <svg aria-hidden="true" width="0" height="0" style={{ position: 'absolute' }}>
          <filter id="encre" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency=".55" numOctaves="2" seed="4" result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale="1.1" xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </svg>
        <img src="/img/fond.jpg" alt="" draggable={false} />
        <img src={adresse('page-g')} alt="" className="demi" draggable={false} />
        <img src={adresse('page-d')} alt="" className="demi d" draggable={false} />
        {sp.map((v, i) => {
          const moi = i === ici, gauche = moi === sens > 0;
          // La page qui se prépare est bien là, mais on n'en voit rien.
          const clip = !sens ? (moi ? undefined : 'inset(0 0 0 100%)') : gauche ? 'inset(0 50% 0 0)' : 'inset(0 0 0 50%)';
          return (
            <section key={i} ref={(e) => { this.cote[i] = e; }} className={moi ? 'cote' : 'cote attend'} style={{ visibility: v ? 'visible' : 'hidden', clipPath: clip }}>
              {v && <div key={cle(v)}>{this.page(v)}</div>}
            </section>
          );
        })}
        <canvas ref={(e) => { this.feuille.ombre = e; }} aria-hidden="true" width={1} height={1} />
        <canvas ref={(e) => { this.feuille.feuille = e; }} aria-hidden="true" width={1} height={1} />
        {souci && <p role="alert" className="page g" style={{ height: 'auto' }}><span className="date" style={{ top: '6rem' }}>{souci}</span></p>}
        {note && <NoteCollee l={this} />}
        <div ref={(e) => { this.mains = e; }} />
      </div>
    );
  }
}

