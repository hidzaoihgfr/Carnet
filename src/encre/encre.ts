import { bruit, clamp, lisse, nuage, pinceau, toile } from '../outils';
import { adresse, GRAVURES } from '../gravures';

/** Une image pas encore revenue n'est qu'une trace. */
export const PALE = 0.27;
const NOIR = '22,19,17';
const CLAIR = '247,234,204';

/** Quelque chose qui bouge. `pas` rend `false` quand c'est fini. */
export interface Tache {
  pas(n: number): boolean | void;
  /** La toile où elle dessine, et le cadre de cette image. */
  c?: HTMLCanvasElement;
  cadre?: Element | null;
  /** L'encre a fini de revenir. */
  fin?: Promise<void>;
  gel?: boolean;
  arret?: boolean;
  /** `net` : tout de suite, sans adieu. */
  stop?(net?: boolean): void;
}

const encreDe = (c: Element) => c.parentElement!.querySelector<HTMLImageElement>('.encre')!;
const vieDe = (c: Element) => c.parentElement!.querySelector<HTMLCanvasElement>('canvas[data-vie]');

/** L'encre qui revient dans une image, et la vie qui reprend dedans. Un seul battement pour tout, qui s'arrête quand rien ne bouge. */
export class Encre {
  calme = false;
  /** Vrai pendant qu'une page se tourne : rien ne se réveille. */
  occupe: () => boolean = () => false;
  readonly taches = new Set<Tache>();
  private raf = 0;
  private angle = 0;
  private images = new Map<string, Promise<HTMLImageElement | null>>();
  private pretes = new Map<string, HTMLImageElement>();

  get D() {
    return Math.min(window.devicePixelRatio || 1, 2);
  }

  /** Une image, gardée pour la prochaine fois. Les plus anciennes laissent la place. */
  image(u: string): Promise<HTMLImageElement | null> {
    const deja = this.images.get(u);
    if (deja) {
      this.images.delete(u);
      this.images.set(u, deja);
      return deja;
    }
    const p = new Promise<HTMLImageElement | null>((r) => {
      const i = new Image();
      i.decoding = 'sync';
      i.onload = () => { this.pretes.set(u, i); r(i); };
      i.onerror = () => { this.images.delete(u); r(null); };
      i.src = u;
    });
    this.images.set(u, p);
    if (this.images.size > 90) {
      const v = this.images.keys().next().value!;
      this.images.delete(v);
      this.pretes.delete(v);
    }
    return p;
  }

  /** Une image déjà là, ou rien. */
  prete(u: string) {
    return this.pretes.get(u);
  }

  /** Accorde une toile à sa place sur l'écran. */
  mesure(c: HTMLCanvasElement): CanvasRenderingContext2D | null {
    const w = Math.round(c.offsetWidth * this.D), h = Math.round(c.offsetHeight * this.D);
    if (!w || !h) return null;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    return c.getContext('2d');
  }

  joue<T extends Tache>(t: T): T {
    this.taches.add(t);
    if (!this.raf) this.raf = requestAnimationFrame(this.bat);
    return t;
  }

  private bat = (n: number) => {
    this.raf = 0;
    for (const t of [...this.taches]) if (t.pas(n) === false) this.taches.delete(t);
    if (this.taches.size) this.raf = requestAnimationFrame(this.bat);
  };

  de(c: Element | null | undefined) {
    return c ? [...this.taches].find((t) => t.c === c) : undefined;
  }

  /** Tout se calme : la page va se tourner, ou se ferme. */
  apaise(dans?: Element | null, net = false) {
    for (const t of [...this.taches]) if (t.stop && (!dans || (t.c && dans.contains(t.c)))) t.stop(net);
  }

  ferme() {
    cancelAnimationFrame(this.raf);
    this.taches.clear();
  }

  /* ---- L'encre ---- */

  net(i: HTMLElement | null | undefined) {
    if (!i) return;
    i.style.transition = 'none';
    i.style.opacity = '';
    void i.offsetWidth;
    i.style.transition = '';
  }

  pale(cadre: Element) {
    cadre.querySelectorAll<HTMLElement>('.encre,canvas[data-vie]').forEach((e) => {
      e.style.transition = 'none';
      e.style.opacity = String(PALE);
    });
  }

  /** L'image est pâle, puis l'encre la reprend de proche en proche, comme dans un papier mouillé. */
  etale(c: HTMLCanvasElement, img: HTMLImageElement, t0: number, duree: number, finesse = 130): Tache | null {
    const x = this.mesure(c);
    if (!x) return null;
    const W = c.width, H = c.height, gw = finesse, gh = Math.max(8, Math.round((finesse * H) / W));
    const T = new Float32Array(gw * gh), k = Math.random() * 90;
    const gouttes = [0, 1, 2].map((i) => [(0.16 + 0.34 * i + 0.1 * Math.random()) * gw, (0.12 + 0.5 * Math.random()) * gh, i * 0.07 + 0.05 * Math.random()]);
    let max = 0;
    for (let y = 0; y < gh; y++) for (let i = 0; i < gw; i++) {
      let v = 9;
      for (const o of gouttes) v = Math.min(v, Math.hypot(i - o[0], y - o[1]) / gh + o[2]);
      v += 0.3 * (nuage(i * 0.07 + k, y * 0.07) - 0.5) + 0.07 * (bruit(i * 0.33, y * 0.33 + k) - 0.5);
      T[y * gw + i] = v;
      if (v > max) max = v;
    }
    const masque = toile(gw, gh), mc = pinceau(masque), a = mc.createImageData(gw, gh);
    const front = toile(gw, gh), fc = pinceau(front), b = fc.createImageData(gw, gh);
    const bord = toile(W, H), bc = pinceau(bord);
    const debut = performance.now() + t0, encre = encreDe(c), vie = vieDe(c);
    let parti = false, fini!: () => void;
    const fin = new Promise<void>((ok) => { fini = ok; });
    const t: Tache = {
      c, fin, cadre: c.parentElement, gel: false,
      stop: (net) => {
        t.gel = true;
        if (net) { this.net(encre); this.net(vie); x.clearRect(0, 0, W, H); }
      },
      pas: (n) => {
        if (!c.isConnected || t.gel) { fini(); return false; }
        const q = (n - debut) / duree;
        if (q < 0) return true;
        if (!parti) {
          parti = true;
          encre.style.transition = 'none';
          encre.style.opacity = '0';
          if (vie) { vie.style.transition = `opacity ${duree * 0.7}ms`; vie.style.opacity = ''; }
        }
        const p = (1 - Math.pow(1 - Math.min(1, q), 1.9)) * (max + 0.16);
        for (let i = 0; i < T.length; i++) {
          const d = p - T[i];
          a.data[i * 4 + 3] = 255 * (PALE + (1 - PALE) * lisse(0, 0.11, d));
          const e = (d - 0.045) / 0.034;
          b.data[i * 4 + 3] = 190 * Math.exp(-e * e) * (1 - lisse(0.8, 1, q));
        }
        mc.putImageData(a, 0, 0);
        fc.putImageData(b, 0, 0);
        x.globalCompositeOperation = 'copy';
        x.drawImage(img, 0, 0, W, H);
        x.globalCompositeOperation = 'destination-in';
        x.imageSmoothingQuality = 'high';
        x.drawImage(masque, 0, 0, W, H);
        bc.globalCompositeOperation = 'copy';
        bc.drawImage(img, 0, 0, W, H);
        bc.globalCompositeOperation = 'destination-in';
        bc.drawImage(front, 0, 0, W, H);
        x.globalCompositeOperation = 'source-over';
        x.drawImage(bord, 0, 0);
        if (q >= 1) { this.net(encre); x.clearRect(0, 0, W, H); fini(); return false; }
      },
    };
    return this.joue(t);
  }

  /** Toutes les images d'un endroit, l'une après l'autre. */
  encrer(el: Element | null | undefined, t0: number, duree: number, finesse = 90) {
    if (!el || this.calme) return;
    let k = 0;
    el.querySelectorAll<HTMLCanvasElement>('canvas[data-encre]').forEach((c) => {
      const cadre = c.parentElement!, i = encreDe(c), u = i.getAttribute('src');
      if (!u) return;
      const a = t0 + k++ * 330;
      for (const t of [...this.taches]) if (t.c === c) { this.taches.delete(t); pinceau(c).clearRect(0, 0, c.width, c.height); }
      this.pale(cadre);
      void this.image(u).then((im) => {
        if (i.getAttribute('src') !== u) return;
        if (!im || !this.etale(c, im, a, duree, finesse)) cadre.querySelectorAll<HTMLElement>('.encre,canvas[data-vie]').forEach((e) => this.net(e));
      });
    });
  }

  /** L'image revient, pâle, puis l'encre la reprend, puis elle se remet à vivre. */
  revient(el: Element | null, t0: number, gravure?: string) {
    const c = el?.querySelector<HTMLCanvasElement>('canvas[data-encre]');
    if (!c || this.calme) return;
    const i = encreDe(c), v = vieDe(c);
    this.pale(c.parentElement!);
    void this.image(i.getAttribute('src')!).then((im) => {
      const t = im && this.etale(c, im, t0, 3700, 190);
      if (!t) { this.net(i); this.net(v); return; }
      void t.fin!.then(() => { if (!t.gel && c.isConnected && gravure) void this.anime(v, gravure, 200); });
    });
  }

  /* ---- La vie ---- */

  /** Le moulin garde ses ailes même quand il ne tourne pas. */
  repos(el: Element | null | undefined) {
    el?.querySelectorAll<HTMLCanvasElement>('canvas[data-vie="moulin"]').forEach((c) => {
      if (this.de(c)) return;
      void this.image(adresse('aile')).then((a) => {
        const x = a && this.mesure(c);
        if (x) this.ailes(x, a, c.width, c.height, this.angle);
      });
    });
  }

  private ailes(x: CanvasRenderingContext2D, a: HTMLImageElement, W: number, H: number, angle: number) {
    x.clearRect(0, 0, W, H);
    x.save();
    x.beginPath();
    x.rect(0, 0, W, H);
    // Le moulin est devant : les ailes passent derrière lui.
    [61.7, 40.5, 64.8, 37.1, 74.9, 37.8, 79, 45, 79, 60, 59.7, 60, 60, 44.3].forEach((v, i, t) => {
      if (i % 2 === 0) x[i ? 'lineTo' : 'moveTo']((v * W) / 100, (t[i + 1] * H) / 100);
    });
    x.closePath();
    x.clip('evenodd');
    x.translate(0.6325 * W, 0.3975 * H);
    x.scale(0.72, 1);
    x.rotate(-0.796 + angle);
    const w = 0.25 * W, h = 0.6154 * W;
    x.imageSmoothingQuality = 'high';
    for (let k = 0; k < 4; k++) { x.drawImage(a, -w / 2, -0.96875 * h, w, h); x.rotate(Math.PI / 2); }
    x.restore();
  }

  async anime(c: HTMLCanvasElement | null, gravure: string | undefined, t0 = 0): Promise<Tache | null> {
    const g = gravure ? GRAVURES[gravure] : undefined;
    if (!g?.vie || !c || this.calme) return null;
    const encrage = [...this.taches].find((t) => t.fin && t.cadre === c.parentElement);
    if (encrage) await encrage.fin;
    if (this.occupe()) return null;
    const encre = encreDe(c);
    const im = await this.image(g.vie === 'moulin' ? adresse('aile') : encre.getAttribute('src')!);
    const x = im && c.isConnected && this.mesure(c);
    if (!x) return null;
    const deja = this.de(c);
    if (deja) { deja.arret = false; return deja; }

    const W = c.width, H = c.height, u = W / 470, debut = performance.now() + t0, al = Math.random;
    const chemin = (z: CanvasRenderingContext2D, P: number[][]) => {
      z.beginPath();
      for (const p of P) {
        p.forEach((v, i) => { if (i % 2 === 0) z[i ? 'lineTo' : 'moveTo']((v * W) / 100, (p[i + 1] * H) / 100); });
        z.closePath();
      }
    };
    const dessine = this.scene(g.vie, { g, im, x, W, H, u, al, chemin, encre, debut });

    let force = 0, avant = 0;
    const t: Tache = {
      c, arret: false,
      stop: (net) => { if (net) force = 0; t.arret = true; },
      pas: (n) => {
        if (!c.isConnected) return false;
        if (n < debut) return true;
        const dt = avant ? Math.min(0.06, (n - avant) / 1000) : 0.016;
        avant = n;
        force = clamp(force + (t.arret ? -dt / 0.55 : dt / 1.5), 0, 1);
        if (t.arret && force <= 0) {
          if (g.vie !== 'moulin') { this.net(encre); x.clearRect(0, 0, W, H); }
          return false;
        }
        dessine(n, force * force * (3 - 2 * force), dt);
      },
    };
    return this.joue(t);
  }

  private scene(vie: string, s: {
    g: (typeof GRAVURES)[string]; im: HTMLImageElement; x: CanvasRenderingContext2D; W: number; H: number; u: number;
    al: () => number; chemin: (z: CanvasRenderingContext2D, P: number[][]) => void; encre: HTMLElement; debut: number;
  }): (n: number, k: number, dt: number) => void {
    const { g, im, x, W, H, u, al, chemin, encre, debut } = s;
    const lot = <T,>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));

    if (vie === 'moulin') {
      let av = debut;
      return (n, k) => {
        this.angle = (this.angle + Math.min(0.05, (n - av) / 1000) * 0.42 * k) % 6.28318;
        av = n;
        this.ailes(x, im, W, H, this.angle);
      };
    }

    if (vie === 'neige') {
      const F = lot(Math.round(60 + 70 * Math.min(1.4, u)), () => ({
        x: al() * W, y: al() * H, r: (1.2 + 2.5 * al() ** 2.4) * Math.max(0.74, u) * this.D ** 0.3, v: 16 + 26 * al(), f: al() * 6.3,
      }));
      return (n, k, dt) => {
        x.clearRect(0, 0, W, H);
        x.save();
        x.beginPath();
        x.rect(W * 0.006, H * 0.004, W * 0.988, H * 0.991);
        x.clip();
        x.fillStyle = `rgba(${CLAIR},${k})`;
        for (const o of F) {
          o.y += o.v * dt * u * (0.6 + (o.r * 0.3) / u);
          o.x += Math.sin(n / 900 + o.f) * dt * 9 * u;
          if (o.y > H + 4) { o.y = -4; o.x = al() * W; }
          x.beginPath();
          x.arc(o.x, o.y, o.r, 0, 6.3);
          x.fill();
        }
        x.restore();
      };
    }

    if (vie === 'pluie') {
      const L = lot(64, () => ({ x: al(), y: al(), l: 0.035 + 0.05 * al(), v: 0.9 + 0.7 * al(), a: 0.22 + 0.4 * al() }));
      const R = lot(6, (i) => ({ t: i / 6, x: 0, y: 0 }));
      return (_n, k, dt) => {
        x.clearRect(0, 0, W, H);
        x.save();
        chemin(x, g.ciel!);
        x.clip();
        x.lineCap = 'round';
        x.lineWidth = 0.8 * u;
        for (const o of L) {
          o.y += o.v * dt;
          if (o.y > 1.1) { o.y = -0.1; o.x = al() * 1.3; }
          x.strokeStyle = `rgba(${NOIR},${o.a * k})`;
          const X = (o.x - o.y * 0.28) * W, Y = o.y * H * 0.66;
          x.beginPath();
          x.moveTo(X, Y);
          x.lineTo(X - o.l * 0.28 * H, Y + o.l * H);
          x.stroke();
        }
        x.restore();
        x.save();
        chemin(x, g.eau!);
        x.clip();
        for (const o of R) {
          o.t += dt * 0.75;
          if (o.t > 1) { o.t = 0; o.x = ((64 + 29 * al()) * W) / 100; o.y = ((79 + 14 * al()) * H) / 100; }
          if (!o.x) continue;
          for (const e of [0, 0.3]) {
            const q = o.t - e;
            if (q <= 0) continue;
            x.strokeStyle = `rgba(${NOIR},${0.55 * k * (1 - q)})`;
            x.beginPath();
            x.ellipse(o.x, o.y, 22 * q * u, 6.5 * q * u, 0, 0, 6.3);
            x.stroke();
          }
        }
        x.restore();
      };
    }

    if (vie === 'foudre') {
      // Un éclair, un second plus faible, puis la nuit revient.
      let prochain = debut + 500, frappe = -1e9;
      const [fx, fy] = [(g.feu![0] * W) / 100, (g.feu![1] * H) / 100];
      return (n, k) => {
        if (n > prochain) { frappe = n; prochain = n + 2100 + 3200 * al(); }
        const t = n - frappe, eclat = Math.max(Math.exp(-t / 70), t > 130 ? 0.62 * Math.exp(-(t - 130) / 130) : 0) * k;
        x.clearRect(0, 0, W, H);
        if (eclat < 0.01) return;
        x.save();
        chemin(x, g.ciel!);
        x.clip();
        const d = x.createRadialGradient(fx, fy, 0, fx, fy, 0.75 * W);
        d.addColorStop(0, `rgba(${CLAIR},${0.6 * eclat})`);
        d.addColorStop(0.3, `rgba(${CLAIR},${0.3 * eclat})`);
        d.addColorStop(1, `rgba(${CLAIR},0)`);
        x.fillStyle = d;
        x.fillRect(0, 0, W, H);
        x.restore();
      };
    }

    if (vie === 'oiseaux') {
      const p = g.ciel![0], xs = p.filter((_, i) => i % 2 === 0), ys = p.filter((_, i) => i % 2 === 1);
      const x0 = (Math.min(...xs) * W) / 100, x1 = (Math.max(...xs) * W) / 100, y0 = (Math.min(...ys) * H) / 100, y1 = (Math.max(...ys) * H) / 100;
      const V = lot(7, (i) => ({ a: -0.34 * al() - 0.05 * i, h: 0.18 + 0.6 * al(), t: (3.6 + 2.6 * al()) * u, f: al() * 6.3, b: 5.4 + 2.4 * al(), v: 0.075 + 0.018 * al() }));
      return (n, k, dt) => {
        x.clearRect(0, 0, W, H);
        x.lineCap = 'round';
        for (const o of V) {
          o.a += o.v * dt;
          if (o.a > 1.06) { o.a = -0.06 - 0.3 * al(); o.h = 0.18 + 0.6 * al(); }
          if (o.a < 0) continue;
          const X = x0 + o.a * (x1 - x0), Y = y0 + (o.h + 0.07 * Math.sin(n / 1300 + o.f)) * (y1 - y0);
          // Quelques battements, puis il plane.
          const plane = Math.sin(n / 1900 + o.f * 2) > 0.25, aile = plane ? 0.35 : Math.sin((n / 1000) * o.b * 2 + o.f), s = o.t;
          x.strokeStyle = `rgba(${NOIR},${0.88 * k * lisse(0, 0.07, o.a) * (1 - lisse(0.93, 1.04, o.a))})`;
          x.lineWidth = Math.max(0.9, 0.95 * u);
          x.beginPath();
          x.moveTo(X - s, Y - s * 0.42 * aile);
          x.quadraticCurveTo(X - s * 0.45, Y - s * 0.55 * aile - s * 0.12, X, Y);
          x.quadraticCurveTo(X + s * 0.45, Y - s * 0.55 * aile - s * 0.12, X + s, Y - s * 0.42 * aile);
          x.stroke();
        }
      };
    }

    if (vie === 'fumee') {
      const X = (g.feu![0] * W) / 100, Y = (g.feu![1] * H) / 100;
      const B = lot(15, (i) => ({ t: i / 15, d: al() * 6.3, r: 0.8 + 0.5 * al() }));
      return (n, k, dt) => {
        x.clearRect(0, 0, W, H);
        x.save();
        x.beginPath();
        x.rect(W * 0.014, H * 0.012, W * 0.972, Y - H * 0.012);
        x.clip();
        for (const o of B) {
          o.t += dt * 0.115;
          if (o.t > 1) { o.t -= 1; o.d = al() * 6.3; }
          const e = o.t, R = (4 + 27 * e) * u * o.r, cx = X + (46 * e ** 1.5 + 5 * Math.sin(n / 1500 + o.d) * e) * u, cy = Y - 74 * e * u;
          const a = k * lisse(0, 0.1, e) * (1 - e) ** 1.3;
          const d = x.createRadialGradient(cx, cy, 0, cx, cy, R);
          d.addColorStop(0, `rgba(${CLAIR},${0.62 * a})`);
          d.addColorStop(0.6, `rgba(${CLAIR},${0.36 * a})`);
          d.addColorStop(1, `rgba(${CLAIR},0)`);
          x.fillStyle = d;
          x.fillRect(cx - R, cy - R, 2 * R, 2 * R);
        }
        x.restore();
      };
    }

    // L'eau : chaque ligne de la gravure glisse un peu, davantage vers le bas.
    const eau = toile(W, H), ec = pinceau(eau);
    ec.imageSmoothingQuality = 'high';
    ec.drawImage(im, 0, 0, W, H);
    const m = toile(W, H), mc = pinceau(m);
    mc.filter = `blur(${2.2 * u}px)`;
    chemin(mc, g.eau!);
    mc.fill();
    const terre = toile(W, H), tc = pinceau(terre);
    tc.drawImage(eau, 0, 0);
    tc.globalCompositeOperation = 'destination-out';
    tc.drawImage(m, 0, 0);
    ec.globalCompositeOperation = 'destination-in';
    ec.drawImage(m, 0, 0);
    const ys = g.eau!.flatMap((p) => p.filter((_, i) => i % 2)), pas = H > 900 ? 2 : 1;
    const y0 = Math.floor((Math.min(...ys) * H) / 100) - 4, y1 = Math.min(H, Math.ceil((Math.max(...ys) * H) / 100) + 4);
    encre.style.opacity = '0';
    return (n, k) => {
      const t = n / 1000;
      x.clearRect(0, 0, W, H);
      x.drawImage(terre, 0, 0);
      for (let y = y0; y < y1; y += pas) {
        const q = (y - y0) / (y1 - y0), Y = y / u, a = (0.5 + 1.7 * q) * u * k;
        const dx = a * (Math.sin(Y * (0.55 - 0.25 * q) + t * 1.9) * 0.62 + Math.sin(Y * 0.13 - t * 1.15) * 0.55);
        const dy = 0.8 * u * k * Math.sin(Y * 0.21 + t * 1.4);
        x.drawImage(eau, 0, clamp(y + dy, 0, H - pas), W, pas, dx, y, W, pas);
      }
      if (!g.feu) return;
      const X = (g.feu[0] * W) / 100, Y = (g.feu[1] * H) / 100, R = 19 * u;
      const f = k * (0.34 + 0.26 * bruit(t * 2.1, 4) + 0.12 * bruit(t * 9, 8)), d = x.createRadialGradient(X, Y, 0, X, Y, R);
      d.addColorStop(0, `rgba(255,241,205,${f})`);
      d.addColorStop(0.22, `rgba(255,238,198,${f * 0.36})`);
      d.addColorStop(1, 'rgba(255,238,198,0)');
      x.fillStyle = d;
      x.fillRect(X - R, Y - R, 2 * R, 2 * R);
    };
  }
}
