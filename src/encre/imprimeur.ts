import { imprimer } from './graver';

/** Tire une image en deux tailles : une pour sa page, une pour le tableau. */
self.onmessage = async (e: MessageEvent<ImageBitmap>) => {
  const img = e.data;
  try {
    const l = img.width / img.height;
    const taille = (max: number, haut: number) => Math.round(Math.max(120, Math.min(max, haut * l)));
    const grand = imprimer(img, taille(l > 1.2 ? 1200 : 960, 1440), 1, 0.28);
    const petit = imprimer(img, taille(620, 930), 1.6, 0.22);
    const webp = { type: 'image/webp', quality: 0.9 };
    postMessage({ r: grand.height / grand.width, grand: await grand.convertToBlob(webp), petit: await petit.convertToBlob(webp) });
  } catch (x) {
    postMessage({ rate: String(x) });
  } finally {
    img.close();
  }
};
