export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export const lisse = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export const toile = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};

export const pinceau = (c: HTMLCanvasElement) => c.getContext('2d')!;

export const rem = (v: number) => `${Math.round(v * 100) / 100}rem`;

/** La taille d'un rem en pixels : tout le livre est mesuré avec. */
export const unite = () => parseFloat(getComputedStyle(document.documentElement).fontSize);

export const attend = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const GRAIN = (() => {
  const t = new Float32Array(65536);
  for (let i = 0; i < 65536; i++) {
    const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
    t[i] = s - Math.floor(s);
  }
  return t;
})();

/** Un hasard doux et toujours le même : le grain du papier, le bord de l'encre, le tremblé d'un trait. */
export const bruit = (x: number, y: number) => {
  const i = Math.floor(x), j = Math.floor(y);
  let u = x - i, v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const g = (p: number, q: number) => GRAIN[((q & 255) << 8) | (p & 255)];
  const a = g(i, j), b = g(i + 1, j), c = g(i, j + 1), d = g(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};

export const nuage = (x: number, y: number) => bruit(x, y) * 0.55 + bruit(x * 2.3 + 7, y * 2.3) * 0.28 + bruit(x * 5.1, y * 5.1 + 3) * 0.17;

/** Un nom qui ne sert qu'une fois. */
export const nouvelId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
