import { clamp, lisse, pinceau, toile } from '../outils';
import { adresse } from '../gravures';
import type { Encre } from './encre';

/** Les petites formes imprimées (filet, flèche), en fractions de leur boîte. */
const FORMES: Record<string, number[][]> = {
  filet: [[0, 0.36], [0.3, 0.26], [0.5, 0], [0.7, 0.26], [1, 0.36], [1, 0.64], [0.7, 0.74], [0.5, 1], [0.3, 0.74], [0, 0.64]],
  fleche: [[0, 0.42], [0.62, 0.42], [0.52, 0], [1, 0.5], [0.52, 1], [0.62, 0.58], [0, 0.58]],
};
const POLICE = (s: CSSStyleDeclaration) => [s.fontStyle, s.fontWeight, s.fontSize, s.fontFamily].join(' ');
const DUREE = 1180;

/** La page qui se tourne : on photographie les pages telles qu'elles sont, puis une vraie feuille se courbe, avec sa lumière et son ombre. */
export class Feuille {
  racine: HTMLElement | null = null;
  ombre: HTMLCanvasElement | null = null;
  feuille: HTMLCanvasElement | null = null;
  private pages: (HTMLImageElement | null)[] | null = null;
  private dos: HTMLCanvasElement | null = null;

  constructor(private encre: Encre) {}

  async prepare() {
    this.pages ??= await Promise.all([this.encre.image(adresse('page-g')), this.encre.image(adresse('page-d'))]);
  }

  /** Une page, gauche (0) ou droite (1), telle qu'on la voit. */
  cliche(el: Element, cote: 0 | 1): HTMLCanvasElement {
    const R = this.racine!.getBoundingClientRect(), W = R.width / 2, H = R.height, D = this.encre.D;
    const c = toile(W * D, H * D), x = pinceau(c);
    x.scale(D, D);
    x.imageSmoothingQuality = 'high';
    const papier = this.pages?.[cote];
    if (papier) x.drawImage(papier, 0, 0, W, H);
    x.translate(-R.left - cote * W, -R.top);
    const lo = R.left + cote * W, hi = lo + W;

    const parcours = (n: Node, op: number, rot: number, flou: number) => {
      if (n.nodeType === 3) { if ((n as Text).data.trim()) this.mots(x, n as Text, op, rot, lo, hi); return; }
      if (n.nodeType !== 1) return;
      const e = n as HTMLElement, s = getComputedStyle(e);
      op *= +s.opacity;
      if (s.display === 'none' || s.visibility === 'hidden' || op < 0.012) return;
      const r = e.getBoundingClientRect(), t = e.tagName, f = /^blur\(([\d.]+)px/.exec(s.filter);
      if (f) flou = +f[1];

      const forme = Object.keys(FORMES).find((k) => e.classList.contains(k));
      if (forme) {
        if (r.width <= 2) return;
        const inverse = e.classList.contains('inverse');
        x.globalAlpha = op;
        x.fillStyle = s.backgroundColor;
        x.beginPath();
        FORMES[forme].forEach(([a, b], i) => x[i ? 'lineTo' : 'moveTo'](r.left + (inverse ? 1 - a : a) * r.width, r.top + b * r.height));
        x.fill();
        x.globalAlpha = 1;
        return;
      }
      if (e.dataset.rot) rot = (+e.dataset.rot * Math.PI) / 180;
      // Un texte qui coule déborde de sa boîte, de colonne en colonne : on regarde toujours dedans.
      if (r.width && r.height && !e.classList.contains('flot') && (r.right < lo - 2 || r.left > hi + 2 || (r.width < 2 && r.height < 2))) return;
      if (e.classList.contains('colle')) { this.colle(x, s, r, op); return; }

      if (t === 'IMG' || t === 'CANVAS') {
        const im = e as HTMLImageElement & HTMLCanvasElement;
        if (r.width <= 1 || !(t === 'CANVAS' ? im.width : im.complete && im.naturalWidth)) return;
        x.globalAlpha = op;
        if (flou > 0.1) x.filter = `blur(${flou * D}px)`;
        if (rot) {
          x.save();
          x.translate(r.left + r.width / 2, r.top + r.height / 2);
          x.rotate(rot);
          x.drawImage(im, -im.offsetWidth / 2, -im.offsetHeight / 2, im.offsetWidth, im.offsetHeight);
          x.restore();
        } else x.drawImage(im, r.left, r.top, r.width, r.height);
        x.filter = 'none';
        x.globalAlpha = 1;
        return;
      }
      if (t === 'INPUT' || t === 'TEXTAREA') { this.champ(x, e as HTMLInputElement, s, r, op); return; }
      if (e.dataset.vide && !e.textContent) this.vide(x, e, r, op);

      const cache = /auto|hidden|clip/.test(s.overflowY) && r.height > 2;
      if (cache) {
        x.save();
        x.beginPath();
        // Une boîte qui défile coupe en hauteur ; des points de conduite, en largeur.
        const large = e.classList.contains('points') ? 0 : 20;
        x.rect(r.left - large, r.top - 2, r.width + 2 * large, r.height + 4);
        x.clip();
      }
      const enfants = [...e.childNodes], z = (k: Node) => +((k as HTMLElement).style?.zIndex || 0);
      if (enfants.some(z)) enfants.sort((a, b) => z(a) - z(b));
      for (const k of enfants) parcours(k, op, rot, flou);
      if (cache) x.restore();
    };
    parcours(el, 1, 0, 0);
    return c;
  }

  /** Le papier d'une chose collée sur une autre : une image étirée par ses bords. */
  private colle(x: CanvasRenderingContext2D, s: CSSStyleDeclaration, r: DOMRect, op: number) {
    const im = this.encre.prete(adresse('colle'));
    if (!im) return;
    const D = this.encre.D, b = parseFloat(s.borderTopWidth), q = (v: number) => Math.round(v * D) / D;
    const X = [0, 72, im.naturalWidth - 72, im.naturalWidth], Y = [0, 72, im.naturalHeight - 72, im.naturalHeight];
    const U = [r.left, r.left + b, r.right - b, r.right].map(q), V = [r.top, r.top + b, r.bottom - b, r.bottom].map(q);
    x.globalAlpha = op;
    for (let i = 0; i < 9; i++) {
      const p = i % 3, k = (i / 3) | 0;
      x.drawImage(im, X[p], Y[k], X[p + 1] - X[p], Y[k + 1] - Y[k], U[p], V[k], U[p + 1] - U[p], V[k + 1] - V[k]);
    }
    x.globalAlpha = 1;
  }

  /** Ce qui est écrit dans un champ. */
  private champ(x: CanvasRenderingContext2D, e: HTMLInputElement | HTMLTextAreaElement, s: CSSStyleDeclaration, r: DOMRect, op: number) {
    if (e.type === 'file') return;
    let v = e.value || e.placeholder;
    if (!v) return;
    if (s.textTransform === 'uppercase') v = v.toLocaleUpperCase('fr');
    x.font = POLICE(s);
    x.letterSpacing = s.letterSpacing === 'normal' ? '0px' : s.letterSpacing;
    x.fillStyle = s.color;
    x.globalAlpha = op * (e.value ? 1 : 0.66);
    const unique = e.tagName === 'INPUT', h = unique ? r.height : parseFloat(s.lineHeight) || r.height;
    const m = x.measureText('x'), A = m.fontBoundingBoxAscent, B = m.fontBoundingBoxDescent, L: string[] = [];
    if (unique) L.push(v);
    else for (const par of v.split('\n')) {
      let l = '';
      for (const q of par.split(' ')) {
        if (l && x.measureText(`${l} ${q}`).width > r.width) { L.push(l); l = q; } else l = l ? `${l} ${q}` : q;
      }
      L.push(l);
    }
    x.save();
    x.beginPath();
    x.rect(r.left - 4, r.top - 4, r.width + 8, r.height + 8);
    x.clip();
    L.forEach((q, i) => {
      const w = x.measureText(q).width;
      const X = s.textAlign === 'right' ? r.right - w : s.textAlign === 'center' ? r.left + (r.width - w) / 2 : r.left + (i ? 0 : parseFloat(s.textIndent) || 0);
      x.fillText(q, X, r.top - (e.scrollTop || 0) + i * h + (h - A - B) / 2 + A);
    });
    x.restore();
    x.letterSpacing = '0px';
    x.globalAlpha = 1;
  }

  /** Une ligne encore vide montre son invitation. */
  private vide(x: CanvasRenderingContext2D, e: HTMLElement, r: DOMRect, op: number) {
    const s = getComputedStyle(e, '::before');
    x.font = POLICE(s);
    x.letterSpacing = s.letterSpacing === 'normal' ? '0px' : s.letterSpacing;
    x.fillStyle = s.color;
    x.globalAlpha = op * +s.opacity;
    const m = x.measureText('x'), h = parseFloat(s.lineHeight) || r.height, w = x.measureText(e.dataset.vide!).width;
    const X = s.textAlign === 'center' ? r.left + (r.width - w) / 2 : r.left + (parseFloat(s.textIndent) || 0);
    x.fillText(e.dataset.vide!, X, r.top + (h - m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 + m.fontBoundingBoxAscent);
    x.letterSpacing = '0px';
    x.globalAlpha = 1;
  }

  /** Mot par mot, là où l'écran les a posés. */
  private mots(x: CanvasRenderingContext2D, n: Text, op: number, rot: number, lo: number, hi: number) {
    const g = document.createRange();
    g.selectNodeContents(n);
    const tout = g.getBoundingClientRect();
    if (tout.right < lo - 2 || tout.left > hi + 2) return;
    const p = n.parentElement!, s = getComputedStyle(p);
    const prend = (q: CSSStyleDeclaration) => {
      x.font = POLICE(q);
      x.fontVariantCaps = q.fontVariantCaps as CanvasFontVariantCaps;
      x.letterSpacing = q.letterSpacing === 'normal' ? '0px' : q.letterSpacing;
      x.fillStyle = q.color;
      const m = x.measureText('x');
      return (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2;
    };
    const ecrit = (t: string, r: DOMRect, y: number) => {
      if (r.right < lo - 2 || r.left > hi + 2) return;
      x.save();
      x.translate(r.left + r.width / 2, r.top + r.height / 2);
      if (rot) x.rotate(rot);
      const w = rot ? x.measureText(t).width : r.width;
      x.fillText(t, -w / 2, y);
      x.restore();
    };
    x.globalAlpha = op;

    // La grande lettre du début est dessinée par le style, pas par le texte.
    let debut = 0;
    if (p.matches('.lettrine > p:first-child') && !n.previousSibling) {
      const q = getComputedStyle(p, '::first-letter'), corps = parseFloat(q.fontSize);
      if (corps > parseFloat(s.fontSize) * 1.5) {
        while (debut < Math.min(6, n.data.length)) {
          g.setStart(n, debut);
          g.setEnd(n, debut + 1);
          if (g.getBoundingClientRect().height < corps * 0.9) break;
          debut++;
        }
        if (debut) {
          const y = prend(q);
          g.setStart(n, 0);
          g.setEnd(n, debut);
          ecrit(n.data.slice(0, debut), g.getClientRects()[0], y);
        }
      }
    }
    const y = prend(s);
    for (const q of n.data.slice(debut).matchAll(/\S+/g)) {
      const a = debut + q.index, b = a + q[0].length;
      g.setStart(n, a);
      g.setEnd(n, b);
      const rs = [...g.getClientRects()].filter((r) => r.width > 0.2);
      if (!rs.length) continue;
      if (rs.length === 1 || rot) { ecrit(q[0], rs.length > 1 ? g.getBoundingClientRect() : rs[0], y); continue; }
      // Un mot coupé en bout de ligne : chaque morceau à sa place, avec son trait d'union.
      let deb = a, haut: number | null = null;
      for (let i = a; i <= b; i++) {
        let top: number | null = null;
        if (i < b) {
          g.setStart(n, i);
          g.setEnd(n, i + 1);
          const r = [...g.getClientRects()].filter((k) => k.width > 0.2).pop();
          if (!r) continue;
          top = r.top;
        }
        haut ??= top;
        if (top === null || Math.abs(top - haut!) > 3) {
          g.setStart(n, deb);
          g.setEnd(n, i);
          const h = haut!, r = [...g.getClientRects()].find((k) => k.width > 0.2 && Math.abs(k.top - h) < 3);
          const t = n.data.slice(deb, i).replace(/\u00ad/g, '');
          if (r) ecrit(t + (i < b && !/[-’'—–/]$/.test(t) ? '-' : ''), r, y);
          deb = i;
          haut = top;
        }
      }
    }
    x.letterSpacing = '0px';
    x.fontVariantCaps = 'normal';
    x.globalAlpha = 1;
  }

  /** Un instant du mouvement. `d` : vers l'avant (1) ou l'arrière (-1) ; `fixe` : la page d'en face, tant que la feuille ne l'a pas couverte. */
  private plie(t: number, recto: HTMLCanvasElement, verso: HTMLCanvasElement, d: 1 | -1, fixe?: HTMLCanvasElement) {
    const F = this.feuille!, O = this.ombre!, D = this.encre.D, R = this.racine!.getBoundingClientRect(), W = R.width / 2, H = R.height;
    const f = pinceau(F), o = pinceau(O);
    for (const [c, z] of [[F, f], [O, o]] as const) {
      const w = Math.round(R.width * D), h = Math.round(H * D);
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      z.setTransform(1, 0, 0, 1, 0, 0);
      z.clearRect(0, 0, w, h);
      z.setTransform(D, 0, 0, D, 0, 0);
    }
    if (fixe) o.drawImage(fixe, d > 0 ? 0 : W, 0, W, H);
    if (t <= 0 || t >= 1) {
      const g = t <= 0 ? recto : verso, droite = d > 0 === t <= 0;
      f.drawImage(g, droite ? W : 0, 0, W, H);
      return;
    }
    const N = 180, L = 0.46, P = 3.1 * W, cy = H * 0.47, lx = -0.36, lz = 0.93, e: number[][] = [];
    let X = 0, Z = 0, g0 = 0, g1 = 0, zm = 0;
    for (let i = 0; i <= N; i++) {
      e.push([X, Z]);
      const g = d * X + 0.4 * Z;
      g0 = Math.min(g0, g, d * X);
      g1 = Math.max(g1, g, d * X);
      zm = Math.max(zm, Z);
      const u = (i + 0.5) / N, q = clamp(t * (1 + L) - L * (1 - u), 0, 1), th = Math.PI * (q * q * (3 - 2 * q));
      X += (Math.cos(th) * W) / N;
      Z += (Math.sin(th) * W) / N;
    }
    const force = lisse(0, 0.22 * W, zm), pn = 10 + 0.2 * zm, a = W + g0 - pn, b = W + g1 + pn * 1.5;
    const ombre = o.createLinearGradient(a, 0, b, 0), k = (pn * 1.5) / (b - a);
    [[0, 0], [k * 0.5, 0.3], [k, 0.8], [k * 1.5, 1], [1 - k * 2, 1], [1 - k * 1.2, 0.75], [1 - k * 0.5, 0.25], [1, 0]]
      .sort((p, q) => p[0] - q[0])
      .forEach(([p, v]) => ombre.addColorStop(clamp(p, 0, 1), `rgba(38,20,8,${0.4 * force * v})`));
    o.fillStyle = ombre;
    o.fillRect(a, 0, b - a, H);

    const dos = (this.dos ??= toile(1, 1));
    if (dos.width !== F.width || dos.height !== F.height) { dos.width = F.width; dos.height = F.height; }
    const v = pinceau(dos);
    v.setTransform(1, 0, 0, 1, 0, 0);
    v.clearRect(0, 0, dos.width, dos.height);
    f.setTransform(1, 0, 0, 1, 0, 0);
    let bord: number | null = null;
    // Tranche par tranche, au pixel près, pour qu'aucune couture ne se voie.
    for (let i = 0; i < N; i++) {
      const [X0, Z0] = e[i], [X1, Z1] = e[i + 1], s0 = P / (P - Z0), s1 = P / (P - Z1);
      const p0 = Math.round((W + d * X0 * s0) * D), p1 = Math.round((W + d * X1 * s1) * D);
      if (p0 === p1) continue;
      const face = d * (p1 - p0) > 0, src = face ? recto : verso, z = face ? f : v, q = face === d > 0 ? i / N : 1 - (i + 1) / N;
      const s = (s0 + s1) / 2, x0 = Math.min(p0, p1), w = Math.abs(p1 - p0), y = (cy - cy * s) * D, h = H * s * D;
      const l = Math.hypot(X1 - X0, Z1 - Z0), co = (X1 - X0) / l, si = (Z1 - Z0) / l;
      z.drawImage(src, q * src.width, 0, src.width / N, src.height, x0, y, w, h);
      if (!face) bord = p1;
      const br = face ? 0.5 + (0.5 * Math.max(0, co * lz - d * si * lx)) / lz : 0.5 + (0.5 * Math.max(0, d * si * lx - co * lz)) / lz - 0.06 * si;
      z.globalCompositeOperation = 'source-atop';
      z.fillStyle = br < 1 ? `rgba(52,29,12,${clamp((1 - br) * 0.84, 0, 0.8).toFixed(4)})` : `rgba(255,246,220,${clamp((br - 1) * 0.7, 0, 0.3).toFixed(4)})`;
      z.fillRect(x0, y, w, h);
      z.globalCompositeOperation = 'source-over';
    }
    if (bord === null) return;
    const r = (26 + 0.1 * zm) * D, g = f.createLinearGradient(bord - d * r, 0, bord + d * r * 0.7, 0);
    g.addColorStop(0, 'rgba(38,20,8,0)');
    g.addColorStop(0.35, 'rgba(38,20,8,.1)');
    g.addColorStop(0.7, 'rgba(38,20,8,.42)');
    g.addColorStop(1, 'rgba(38,20,8,.5)');
    f.globalCompositeOperation = 'source-atop';
    f.fillStyle = g;
    f.fillRect(d > 0 ? bord - r : 0, 0, d > 0 ? F.width : bord + r, F.height);
    f.globalCompositeOperation = 'source-over';
    f.drawImage(dos, 0, 0);
  }

  /** La première image, avant de changer ce qu'il y a dessous. */
  pose(recto: HTMLCanvasElement, verso: HTMLCanvasElement, d: 1 | -1, fixe?: HTMLCanvasElement) {
    this.plie(0, recto, verso, d, fixe);
  }

  tourne(recto: HTMLCanvasElement, verso: HTMLCanvasElement, d: 1 | -1, fixe?: HTMLCanvasElement): Promise<void> {
    return new Promise((fin) => {
      let t0 = 0;
      this.encre.joue({
        pas: (n) => {
          t0 = t0 || n;
          const q = Math.min(1, (n - t0) / DUREE);
          this.plie(q * 0.35 + 0.65 * q * q * (3 - 2 * q), recto, verso, d, fixe);
          if (q >= 1) { fin(); return false; }
        },
      });
    });
  }

  range() {
    for (const c of [this.feuille, this.ombre]) if (c) { c.width = 1; c.height = 1; }
  }
}
