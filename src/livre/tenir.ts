import type { PointerEvent as Pointe } from 'react';
import { attend, clamp, pinceau, unite } from '../outils';
import { borner, haute, posee, proportion } from '../place';
import type { Souvenir } from '../types';
import type { Livre } from './Livre';

/** Ce qu'on prend à la main sur le tableau. On le pose où l'on veut ; tenu au bord du livre, la page se tourne avec lui. */
export class Prise {
  /** Vrai dès qu'on a vraiment bougé : lâcher n'ouvre plus la page. */
  levee = false;
  private feuille: HTMLElement | null = null;
  private dedans: HTMLElement | null = null;
  private dx = 0;
  private dy = 0;
  private gx = 0;
  private gy = 0;
  private bord = 0;
  private minuteur = 0;

  constructor(private l: Livre, private m: Souvenir, private el: HTMLElement, private e0: PointerEvent) {
    addEventListener('pointermove', this.tire);
    addEventListener('pointerup', this.lache);
    addEventListener('pointercancel', this.laisse);
    addEventListener('keydown', this.touche, true);
    addEventListener('blur', this.laisse);
  }

  private tire = (e: PointerEvent) => {
    if (e.pointerId !== this.e0.pointerId) return;
    this.dx = e.clientX - this.e0.clientX;
    this.dy = e.clientY - this.e0.clientY;
    if (!this.levee) {
      if (Math.hypot(this.dx, this.dy) < 6 || this.l.pris) return;
      this.leve();
    }
    this.feuille!.style.transform = `translate(${this.dx}px,${this.dy}px)`;
    const b = 2.4 * unite(), c = e.clientX < b ? -1 : e.clientX > innerWidth - b ? 1 : 0;
    if (c !== this.bord) { this.bord = c; clearTimeout(this.minuteur); if (c) this.minuteur = window.setTimeout(this.passe, 480); }
  };

  /** Il quitte la page : une copie, avec son bout de papier, suit la main. */
  private leve() {
    const { l, el } = this, r = el.getBoundingClientRect(), t = el.style.transform;
    this.levee = true;
    l.encre.apaise(el, true);
    this.gx = r.left;
    this.gy = r.top;
    const f = document.createElement('div'), c = el.cloneNode(true) as HTMLElement;
    f.className = 'porte';
    f.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`;
    c.style.cssText = `position:relative;left:0;top:0;width:100%;transform:${t || 'none'};transition:transform .16s`;
    c.removeAttribute('data-id');
    // Les ailes du moulin ne sont que sur leur toile : on les emporte.
    const de = el.querySelectorAll('canvas'), vers = c.querySelectorAll('canvas');
    de.forEach((q, i) => { if (q.width > 1 && q.height > 1) { vers[i].width = q.width; vers[i].height = q.height; pinceau(vers[i]).drawImage(q, 0, 0); } });
    c.querySelectorAll<HTMLElement>('.encre').forEach((i) => { i.style.opacity = ''; });
    f.append(c);
    l.mains!.append(f);
    void c.offsetWidth;
    c.style.transform = 'rotate(-1.3deg) scale(1.025)';
    this.feuille = f;
    this.dedans = c;
    document.documentElement.classList.add('main-tenue');
    l.porte = this.m.id;
    void l.redessine();
  }

  /** Au bord du livre : la page se tourne, et ce qu'on tient passe avec. */
  private passe = async () => {
    const { l } = this, v = l.vue, sens = this.bord;
    if (v.k !== 'mur' || !sens || !this.levee) return;
    const n = v.n + sens, reste = l.surMur(v.n).some((m) => m.id !== this.m.id);
    if (n < 0 || n > l.derniere() + 1 || (n > l.derniere() && !reste)) return;
    await l.va({ k: 'mur', n });
    if (l.prise === this && this.bord === sens) this.minuteur = window.setTimeout(this.passe, 700);
  };

  private touche = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.laisse(); } };

  private fini() {
    clearTimeout(this.minuteur);
    this.bord = 0;
    removeEventListener('pointermove', this.tire);
    removeEventListener('pointerup', this.lache);
    removeEventListener('pointercancel', this.laisse);
    removeEventListener('keydown', this.touche, true);
    removeEventListener('blur', this.laisse);
    document.documentElement.classList.remove('main-tenue');
  }

  /** On renonce : il retourne à sa place. */
  private laisse = () => { this.fini(); void this.repose(); };

  private lache = async (e: PointerEvent) => {
    if (e.pointerId !== this.e0.pointerId) return;
    this.fini();
    if (!this.levee) { this.l.prise = null; return; }
    const { l, m } = this;
    while (l.pris) await attend(40);
    const v = l.vue;
    if (v.k === 'mur' && l.racine) {
      const u = unite(), W = l.racine.clientWidth, H = l.racine.clientHeight, X = this.gx + this.dx, Y = this.gy + this.dy;
      const c = X + this.feuille!.offsetWidth / 2 > W / 2 ? 1 : 0, p = 2 * v.n + c;
      Object.assign(m, borner(m, p, (X - W * (c ? 0.75 : 0.25)) / u + 39, (Y - H / 2) / u + 41, m.w!), { p, z: l.dessusDeTout() });
      void l.garde(m);
    }
    await this.repose();
  };

  /** Il rejoint sa place sans à-coup, puis redevient de l'encre. */
  private async repose() {
    const { l, m, feuille: f, dedans: c } = this;
    if (f && c) {
      while (l.pris) await attend(40);
      await l.redessine();
      const cible = l.piece(l.cote[l.state.ici], m.id);
      if (cible) {
        const r = cible.getBoundingClientRect();
        f.style.transition = c.style.transition = 'transform .3s cubic-bezier(.3,.7,.3,1)';
        f.style.transform = `translate(${r.left - this.gx}px,${r.top - this.gy}px)`;
        c.style.transform = 'none';
        await attend(l.encre.calme ? 0 : 310);
      }
      l.porte = '';
      await l.redessine();
      l.encre.repos(l.cote[l.state.ici]);
      f.remove();
    }
    // Le clic qui suit le lâcher ne doit rien ouvrir.
    setTimeout(() => { if (l.prise === this) l.prise = null; }, 0);
  }
}

export function prendre(l: Livre, m: Souvenir, e: Pointe<HTMLElement>) {
  if (e.button || l.pris || l.prise) return;
  l.prise = new Prise(l, m, e.currentTarget, e.nativeEvent);
}

/** Tirer le coin d'une image : elle grandit ou rapetisse, sans quitter sa page. */
export function etirer(l: Livre, m: Souvenir, e: Pointe<HTMLElement>) {
  if (e.button || l.pris || l.prise || !posee(m)) return;
  e.preventDefault();
  e.stopPropagation();
  const coin = e.currentTarget, x0 = e.clientX, y0 = e.clientY, w0 = m.w, r = proportion(m), u = unite();
  coin.setPointerCapture(e.pointerId);
  coin.classList.add('tenu');
  l.etire = true;
  const tire = (q: PointerEvent) => {
    const d = (q.clientX - x0 + (q.clientY - y0) * r) / (1 + r * r) / u;
    let w = clamp(w0 + d, 11, Math.max(11, 78 - (m.p! % 2 ? 5.4 : 3.5) - m.x!));
    while (w > 11 && m.y! + haute(m, w) > 75.4) w -= 0.25;
    m.w = Math.round(w * 100) / 100;
    void l.redessine().then(() => l.encre.repos(l.piece(l.cote[l.state.ici], m.id)));
  };
  const fini = () => {
    coin.removeEventListener('pointermove', tire);
    coin.removeEventListener('pointerup', fini);
    coin.removeEventListener('pointercancel', fini);
    coin.classList.remove('tenu');
    void l.garde(m);
    setTimeout(() => { l.etire = false; }, 0);
  };
  coin.addEventListener('pointermove', tire);
  coin.addEventListener('pointerup', fini);
  coin.addEventListener('pointercancel', fini);
}
