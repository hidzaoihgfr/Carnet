import type { Fond } from '../fond';
import type { Photo } from '../types';
import { nouvelId } from '../outils';

export interface Tirage { r: number; grand: Blob; petit: Blob }

/** L'image telle que Windows la donne, déjà dans le bon sens. */
async function ouvre(f: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(f);
  } catch {
    // Un dessin vectoriel n'a pas toujours de taille : on passe par une image ordinaire.
    const u = URL.createObjectURL(f);
    try {
      const i = new Image();
      i.src = u;
      await i.decode();
      const w = i.naturalWidth || 1000, h = i.naturalHeight || 1000, k = Math.max(1, 1200 / Math.max(w, h));
      return await createImageBitmap(i, { resizeWidth: Math.round(w * k), resizeHeight: Math.round(h * k), resizeQuality: 'high' });
    } finally {
      URL.revokeObjectURL(u);
    }
  }
}

function tire(img: ImageBitmap): Promise<Tirage> {
  return new Promise((ok, rate) => {
    const w = new Worker(new URL('./imprimeur.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<Tirage & { rate?: string }>) => { w.terminate(); if (e.data.rate) rate(new Error(e.data.rate)); else ok(e.data); };
    w.onerror = (e) => { w.terminate(); rate(new Error(e.message)); };
    w.postMessage(img, [img]);
  });
}

/** Une image à soi entre dans le carnet : l'original est gardé tel quel, à côté de ses deux tirages. Rend `null` si elle ne s'ouvre pas. */
export async function garderImage(fond: Fond, f: File | Blob): Promise<Photo | null> {
  let img: ImageBitmap;
  try {
    img = await ouvre(f);
  } catch {
    const lue = await fond.convertir(f).catch(() => null);
    if (!lue) return null;
    try { img = await ouvre(lue); } catch { return null; }
  }
  // Une image immense n'apporte rien de plus une fois imprimée.
  if (Math.max(img.width, img.height) > 4096) {
    const k = 4096 / Math.max(img.width, img.height), i = await createImageBitmap(img, { resizeWidth: Math.round(img.width * k), resizeHeight: Math.round(img.height * k), resizeQuality: 'medium' });
    img.close();
    img = i;
  }
  const t = await tire(img), id = nouvelId();
  await fond.image(id, f, t.grand, t.petit);
  return { id, r: t.r };
}
