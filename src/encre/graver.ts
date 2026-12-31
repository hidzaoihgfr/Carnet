// Imprimer une image sur du papier ancien : ses couleurs d'abord, puis un léger passage de traits noirs, et le filet du cadre.
// Tout se fait hors de l'écran (voir imprimeur.ts), pour que le livre ne s'arrête jamais de bouger.
import { bruit, lisse } from '../outils';

type Image = ImageBitmap;
const toile = (w: number, h: number) => new OffscreenCanvas(w, h);
const pinceau = (c: OffscreenCanvas) => c.getContext('2d', { willReadFrequently: true })!;

/** Deux passages d'un flou en carré, tout près d'un vrai flou d'objectif. */
function flou(a: Float32Array, w: number, h: number, rayon: number): Float32Array {
  const r = Math.max(1, Math.round(rayon)), n = 2 * r + 1;
  let s = a;
  for (let k = 0; k < 2; k++) {
    const d = new Float32Array(a.length), t = new Float32Array(a.length);
    for (let y = 0; y < h; y++) {
      const o = y * w;
      let q = s[o] * r;
      for (let i = 0; i < r; i++) q += s[o + Math.min(i, w - 1)];
      for (let x = 0; x < w; x++) { q += s[o + Math.min(x + r, w - 1)]; d[o + x] = q / n; q -= s[o + Math.max(x - r, 0)]; }
    }
    for (let x = 0; x < w; x++) {
      let q = d[x] * r;
      for (let i = 0; i < r; i++) q += d[Math.min(i, h - 1) * w + x];
      for (let y = 0; y < h; y++) { q += d[Math.min(y + r, h - 1) * w + x]; t[y * w + x] = q / n; q -= d[Math.max(y - r, 0) * w + x]; }
    }
    s = t;
  }
  return s;
}

/** Des tailles qui suivent les lumières, croisées dans l'ombre. `gros` : une petite image demande des traits plus larges. */
function graver(img: Image, W: number, H: number, gros: number, cadre: boolean): OffscreenCanvas {
  const N = W * H, u = W / 940, x = pinceau(toile(W, H));
  x.imageSmoothingQuality = 'high';
  x.fillStyle = '#fff';
  x.fillRect(0, 0, W, H);
  x.drawImage(img, 0, 0, W, H);
  const p = x.getImageData(0, 0, W, H).data, g = new Float32Array(N), histo = new Uint32Array(256);
  for (let i = 0; i < N; i++) {
    const v = 0.299 * p[i * 4] + 0.587 * p[i * 4 + 1] + 0.114 * p[i * 4 + 2];
    g[i] = v / 255;
    histo[v | 0]++;
  }
  let lo = 0, hi = 255;
  for (let s = 0; (s += histo[lo]) < N * 0.015 && lo < 200;) lo++;
  for (let s = 0; (s += histo[hi]) < N * 0.02 && hi > 60;) hi--;
  lo /= 255;
  hi = Math.max(hi / 255, lo + 0.15);
  for (let i = 0; i < N; i++) g[i] = Math.max(0, Math.min(1, (g[i] - lo) / (hi - lo)));

  const large = flou(g, W, H, 26 * u), relief = flou(g, W, H, 9 * u), fin = flou(g, W, H, 1.1 * u), mou = flou(g, W, H, 3.4 * u);
  const grain = new Float32Array(N);
  for (let i = 0; i < N; i++) grain[i] = Math.abs(g[i] - mou[i]);
  const vie = flou(grain, W, H, 7 * u);
  const sortie = toile(W, H), o = pinceau(sortie), im = o.createImageData(W, H), d = im.data;
  const tau = 1 / (4.3 * u * gros), dur = gros > 1 ? 1.32 : 1.12;
  const trait = (f: number, w: number) => {
    const t = Math.abs(f - Math.floor(f) - 0.5) * 2;
    return lisse(1 - w - 0.3, 1 - w + 0.3, t) * lisse(0, 0.12, w);
  };
  for (let y = 0; y < H; y++) for (let X = 0; X < W; X++) {
    const i = y * W + X, v = Math.max(0, Math.min(1, g[i] + 0.6 * (g[i] - large[i]) + 1.1 * (fin[i] - mou[i])));
    const t = Math.pow(1 - v, dur), n = bruit((X * 0.045) / u, (y * 0.045) / u) - 0.5, m = bruit((X * 0.16) / u + 40, (y * 0.16) / u) - 0.5;
    const plie = (relief[i] * 34 + n * 6 + m * Math.min(1, vie[i] * 16) * 11) * u * Math.sqrt(gros);
    const a = trait((y + plie) * tau, Math.min(0.93, t * 0.98 + 0.02));
    const b = trait((X * 0.8 + y * 0.6 + plie * 0.7) * tau * 0.96, Math.min(0.8, Math.max(0, (t - 0.46) * 1.15)));
    const k = trait((X * -0.66 + y * 0.75 - plie * 0.5) * tau * 0.94, Math.min(0.72, Math.max(0, (t - 0.74) * 1.6)));
    let q = Math.max(a, b, k, lisse(0.03, 0.105, mou[i] - fin[i]) * 0.95);
    q *= 0.9 + 0.2 * (bruit((X * 0.012) / u, (y * 0.012) / u) - 0.2);
    const j = i * 4;
    d[j] = 22;
    d[j + 1] = 19;
    d[j + 2] = 17;
    d[j + 3] = 255 * Math.max(0, Math.min(0.95, q));
  }
  o.putImageData(im, 0, 0);
  if (!cadre) return sortie;

  // Le filet du cadre, tiré d'une main pas tout à fait sûre.
  const z = 5 * u;
  o.strokeStyle = 'rgba(22,19,17,.94)';
  o.lineWidth = 2.2 * u;
  o.clearRect(0, 0, W, z);
  o.clearRect(0, H - z, W, z);
  o.clearRect(0, 0, z, H);
  o.clearRect(W - z, 0, z, H);
  const ligne = (a: number, b: number, c: number, e: number) => {
    o.beginPath();
    for (let s = 0; s <= 60; s++) {
      const w = (bruit(s * 0.35 + a, b + c) - 0.5) * 1.7 * u, q = s / 60;
      o.lineTo(a + (c - a) * q + (a === c ? w : 0), b + (e - b) * q + (b === e ? w : 0));
    }
    o.stroke();
  };
  ligne(z, z, W - z, z);
  ligne(W - z, z, W - z, H - z);
  ligne(W - z, H - z, z, H - z);
  ligne(z, H - z, z, z);
  return sortie;
}

/** Les couleurs de l'image, comme si elles avaient bu dans ce papier-là. `libre` : son fond est transparent, elle n'a pas de cadre. */
function teindre(img: Image, W: number, H: number, libre: boolean): OffscreenCanvas {
  const c = toile(W, H), x = pinceau(c), z = libre ? -1 : (5.4 * W) / 940;
  x.imageSmoothingQuality = 'high';
  if (!libre) { x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); }
  x.drawImage(img, 0, 0, W, H);
  const im = x.getImageData(0, 0, W, H), d = im.data, P = [0.93, 0.855, 0.68], K = P.map((q) => q + (1 - q) * 0.4);
  for (let y = 0; y < H; y++) for (let X = 0; X < W; X++) {
    const i = (y * W + X) * 4;
    if (X < z || y < z || X > W - z || y > H - z) { d[i + 3] = 0; continue; }
    const g = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2], n = (bruit(X * 0.8, y * 0.8) - 0.5) * 0.045, op = d[i + 3] / 255;
    let mn = 1;
    for (let k = 0; k < 3; k++) {
      const t = Math.max(0, Math.min(1, 0.05 + (0.95 * (d[i + k] * 0.92 + g * 0.08)) / 255 + n));
      d[i + k] = t * 255;
      if (t < mn) mn = t;
    }
    const A = 1 - 0.6 * mn;
    for (let k = 0; k < 3; k++) d[i + k] = 255 * Math.max(0, Math.min(1, ((d[i + k] / 255) * K[k] - P[k] * (1 - A)) / A));
    d[i + 3] = 255 * A * op;
  }
  x.putImageData(im, 0, 0);
  return c;
}

/** Une image découpée, sans fond ? */
function sansFond(img: Image): boolean {
  const x = pinceau(toile(48, 48));
  x.drawImage(img, 0, 0, 48, 48);
  const d = x.getImageData(0, 0, 48, 48).data;
  let vide = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] < 40) vide++;
  return vide > 90;
}

export function imprimer(img: Image, W: number, gros: number, force: number): OffscreenCanvas {
  const H = Math.max(1, Math.round((W * img.height) / img.width)), libre = sansFond(img);
  const noir = graver(img, W, H, gros, !libre), c = teindre(img, W, H, libre), x = pinceau(c), z = (9 * W) / 940;
  x.globalAlpha = force;
  if (libre) {
    x.globalCompositeOperation = 'source-atop';
    x.drawImage(noir, 0, 0);
    return c;
  }
  x.drawImage(noir, z, z, W - 2 * z, H - 2 * z, z, z, W - 2 * z, H - 2 * z);
  x.globalAlpha = 1;
  for (const [a, b, w, h] of [[0, 0, W, z], [0, H - z, W, z], [0, z, z, H - 2 * z], [W - z, z, z, H - 2 * z]]) x.drawImage(noir, a, b, w, h, a, b, w, h);
  return c;
}
