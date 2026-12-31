import { crc32, deflateSync } from 'node:zlib';

/** Une petite image rouge et bleue, faite ici. */
export function image(w = 640, h = 420) {
  const morceau = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), n = Buffer.alloc(4), c = Buffer.alloc(4); n.writeUInt32BE(d.length); c.writeUInt32BE(crc32(b)); return Buffer.concat([n, b, c]); };
  const tete = Buffer.alloc(13); tete.writeUInt32BE(w, 0); tete.writeUInt32BE(h, 4); tete[8] = 8; tete[9] = 2;
  const brut = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * (1 + w * 3) + 1 + x * 3; brut[i] = x < w / 2 ? 200 : 30; brut[i + 1] = 60 + ((x * y) % 60); brut[i + 2] = x < w / 2 ? 40 : 190; }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), morceau('IHDR', tete), morceau('IDAT', deflateSync(brut)), morceau('IEND', Buffer.alloc(0))]);
}
