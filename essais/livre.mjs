// Chaque geste du livre, essayé un par un : écrire, garder, déplacer, retrouver, raconter.
import assert from 'node:assert/strict';
import { deflateSync, crc32 } from 'node:zlib';
import { CARNET } from './exemple.mjs';
import { ferme, ouvre } from './navigateur.mjs';

const VIDE = { version: 1, cree: new Date().toISOString(), souvenirs: [] };
const essais = [];
const essai = (nom, options, f) => essais.push({ nom, options, f });
const boite = (l, id) => l.ici.locator(`[data-id="${id}"]`).boundingBox();

/** Une petite image rouge et bleue, faite ici. */
function image(w = 640, h = 420) {
  const morceau = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), n = Buffer.alloc(4), c = Buffer.alloc(4); n.writeUInt32BE(d.length); c.writeUInt32BE(crc32(b)); return Buffer.concat([n, b, c]); };
  const tete = Buffer.alloc(13); tete.writeUInt32BE(w, 0); tete.writeUInt32BE(h, 4); tete[8] = 8; tete[9] = 2;
  const brut = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * (1 + w * 3) + 1 + x * 3; brut[i] = x < w / 2 ? 200 : 30; brut[i + 1] = 60 + ((x * y) % 60); brut[i + 2] = x < w / 2 ? 40 : 190; }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), morceau('IHDR', tete), morceau('IDAT', deflateSync(brut)), morceau('IEND', Buffer.alloc(0))]);
}
const PHOTO = { name: 'plage.png', mimeType: 'image/png', buffer: image() };

essai('le premier souvenir', { carnet: VIDE }, async (l) => {
  assert.equal((await l.vue()).k, 'titre');
  await l.clic('Commencer');
  const k = l.page.keyboard;
  await k.type("La cour d'école"); await k.press('Enter');
  await k.type('un soir de juin'); await k.press('Enter');
  await k.type('la craie'); await k.press('Enter');
  await k.type("On n'avait pas envie de rentrer."); await k.press('Enter'); await k.type('Personne.');
  await k.press('Control+Enter'); await l.calme();
  const m = await l.dernier();
  assert.equal(m.t, 'La cour d’école'); assert.equal(m.d, 'un soir de juin'); assert.equal(m.s, 'la craie');
  assert.equal(m.b, 'On n’avait pas envie de rentrer.\nPersonne.'); assert.equal(m.k, 'moment'); assert.match(m.img, /^ciel-/);
  assert.equal(m.p, 0); assert.ok(m.w > 14);
  assert.deepEqual(await l.vue(), { k: 'mur', n: 0, neuf: m.id });
  assert.ok(await boite(l, m.id));
  assert.deepEqual(await l.page.evaluate(() => JSON.parse(sessionStorage.getItem('brouillons'))), {});
});

essai('ce qu’on a commencé attend', { carnet: CARNET }, async (l) => {
  await l.clic('GARDER UN MOMENT');
  await l.page.keyboard.type('Le grenier');
  await l.clic('Retour');
  assert.equal((await l.vue()).k, 'mur');
  await l.clic('GARDER UN MOMENT');
  assert.equal(await l.ici.getByPlaceholder('Un titre').inputValue(), 'Le grenier');
  await l.page.reload(); await l.page.waitForFunction(() => document.documentElement.dataset.pret);
  await l.clic('GARDER UN MOMENT');
  assert.equal(await l.ici.getByPlaceholder('Un titre').inputValue(), 'Le grenier');
  await l.ici.getByPlaceholder('Un titre').fill('');
  await l.clic('GARDER');
  assert.equal((await l.vue()).k, 'neuf', 'une page vide ne se garde pas');
  assert.equal((await l.lit()).souvenirs.length, CARNET.souvenirs.length);
});

essai('une citation', { carnet: CARNET }, async (l) => {
  await l.clic('GARDER UN MOMENT'); await l.clic('une citation');
  await l.ici.getByPlaceholder('La phrase').fill('Partir, c’est mourir un peu.\n   Rester aussi.');
  await l.ici.getByPlaceholder('Qui l’a dit ?').fill('Edmond Haraucourt');
  await l.clic('GARDER');
  const m = await l.dernier();
  assert.equal(m.k, 'citation'); assert.equal(m.auteur, 'Edmond Haraucourt'); assert.equal(m.img, undefined); assert.equal(m.b, 'Partir, c’est mourir un peu.\n   Rester aussi.');
  await l.ici.locator(`[data-id="${m.id}"]`).click(); await l.calme();
  assert.equal((await l.vue()).id, m.id);
  assert.match(await l.ici.innerText(), /EDMOND HARAUCOURT/);
});

essai('modifier, et ajouter dans la marge', { carnet: CARNET }, async (l) => {
  await l.va({ k: 'ouvert', id: 'moulin', f: 0 });
  await l.clic('MODIFIER');
  assert.equal(await l.ici.getByPlaceholder('Un titre').inputValue(), 'Le moulin');
  await l.ici.getByPlaceholder('Un titre').fill('Le vieux moulin');
  await l.clic('GARDER');
  assert.deepEqual(await l.vue(), { k: 'ouvert', id: 'moulin', f: 0 });
  let m = await l.trouve('moulin');
  assert.equal(m.t, 'Le vieux moulin'); assert.equal(m.plus.length, 1); assert.equal(m.img, 'moulin'); assert.equal(m.p, 1); assert.equal(m.w, 16.6);
  await l.ici.getByPlaceholder('et aussi…').fill('la gourde était vide'); await l.page.keyboard.press('Enter');
  await l.dort(50); m = await l.trouve('moulin');
  assert.equal(m.plus[1].t, 'la gourde était vide');
  await l.ici.getByText('la gourde était vide').click(); await l.page.keyboard.press('Control+A'); await l.page.keyboard.press('Delete'); await l.page.keyboard.press('Enter');
  await l.dort(50); assert.equal((await l.trouve('moulin')).plus.length, 1);
});

essai('arracher une page, la remettre', { carnet: CARNET }, async (l) => {
  await l.va({ k: 'ouvert', id: 'bac', f: 0 }); await l.clic('MODIFIER'); await l.clic('ARRACHER LA PAGE');
  assert.deepEqual(await l.vue(), { k: 'mur', n: 1 });
  assert.ok((await l.trouve('bac')).arrache); assert.equal(await l.ici.locator('[data-id="bac"]').count(), 0);
  await l.clic('Remettre la page');
  assert.equal((await l.trouve('bac')).arrache, undefined); assert.ok(await boite(l, 'bac'));
  await l.va({ k: 'ouvert', id: 'bac', f: 0 }); await l.clic('MODIFIER'); await l.clic('ARRACHER LA PAGE');
  await l.clic('TABLE');
  assert.match(await l.ici.innerText(), /PAGES ARRACHÉES/);
  await l.ici.locator('.ligne', { hasText: 'remettre' }).click(); await l.calme();
  assert.ok(await boite(l, 'bac'));
});

essai('une note', { carnet: CARNET }, async (l) => {
  await l.clic('ÉCRIRE UNE NOTE');
  await l.page.keyboard.type('le pain de seigle'); await l.page.keyboard.press('Escape');
  assert.equal(await l.page.locator('.feuillet').count(), 0);
  await l.clic('ÉCRIRE UNE NOTE');
  assert.equal(await l.page.getByLabel('Note').inputValue(), 'le pain de seigle');
  await l.page.keyboard.press('Shift+Enter'); await l.page.keyboard.type('chez Odile'); await l.page.keyboard.press('Enter');
  await l.dort(60); await l.calme();
  const m = await l.dernier();
  assert.equal(m.k, 'note'); assert.equal(m.b, 'le pain de seigle\nchez Odile'); assert.equal(m.p >> 1, 1, 'elle reste sur la page qu’on regarde');
  await l.page.evaluate(() => window.fond.arrive({ id: 'dehors', k: 'note', t: '', b: 'venue de dehors', quand: new Date().toISOString(), ciel: 'nuit' }));
  await l.dort(80);
  assert.ok((await l.trouve('dehors')).w); assert.equal(await l.ici.getByText('venue de dehors').count(), 1);
  await l.ici.getByText('venue de dehors').click(); await l.calme();
  await l.clic('MODIFIER'); assert.match(await l.ici.innerText(), /une note/);
  await l.clic('une idée'); await l.clic('GARDER');
  const d = await l.trouve('dehors'); assert.equal(d.k, 'idee'); assert.equal(d.b, 'venue de dehors');
});

essai('fermer pendant qu’on écrit', { carnet: CARNET }, async (l) => {
  const reste = () => l.page.evaluate(async () => { await window.fond.quitte(); return JSON.parse(sessionStorage.getItem('brouillons')); });
  await l.clic('GARDER UN MOMENT'); await l.page.keyboard.type('Le puits');
  assert.equal((await reste()).neuf.t, 'Le puits');
  await l.clic('Retour'); await l.clic('ÉCRIRE UNE NOTE'); await l.page.keyboard.type('la margelle');
  const r = await reste(); assert.equal(r.note.b, 'la margelle'); assert.equal(r.neuf.t, 'Le puits');
  await l.page.reload(); await l.page.waitForFunction(() => document.documentElement.dataset.pret);
  await l.clic('ÉCRIRE UNE NOTE'); assert.equal(await l.page.getByLabel('Note').inputValue(), 'la margelle');
  await l.page.keyboard.press('Enter'); await l.dort(60); await l.calme();
  assert.equal((await l.dernier()).b, 'la margelle'); assert.equal((await reste()).note, undefined);
});

essai('reprendre une copie', { carnet: VIDE }, async (l) => {
  const rend = (c) => l.page.evaluate((q) => { window.fond.copie = q === 'rate' ? "ce n'est pas un carnet" : q && { carnet: q, pages: q.souvenirs.length }; }, c);
  await rend(null); await l.clic('Reprendre une copie'); assert.equal((await l.vue()).k, 'titre');
  await rend('rate'); await l.clic('Reprendre une copie'); await l.ici.getByText('Ce n’est pas un carnet').waitFor();
  await rend(CARNET); await l.clic('Ce n’est pas un carnet'); await l.page.waitForFunction(() => window.livre.vue.k === 'table'); await l.calme();
  assert.match(await l.ici.innerText(), /Le moulin/);
});

essai('un carnet abîmé', { carnet: CARNET, secours: '2026-12-30' }, async (l) => {
  await l.page.getByRole('alert').getByText('Le carnet était abîmé : voici sa copie du 30 décembre.').waitFor();
  await l.va({ k: 'titre' }); assert.equal(await l.page.getByRole('alert').count(), 0);
});

essai('prendre et poser', { carnet: CARNET }, async (l) => {
  await l.va({ k: 'mur', n: 0 });
  const s = l.page.mouse, a = await boite(l, 'jeu');
  await s.move(a.x + 60, a.y + 60); await s.down(); await s.move(a.x + 90, a.y + 70, { steps: 3 }); await s.move(a.x + 60 + 180, a.y + 60 - 30, { steps: 4 }); await s.up();
  await l.dort(80); await l.calme();
  assert.equal((await l.vue()).k, 'mur', 'le lâcher n’ouvre rien');
  const b = await boite(l, 'jeu'), m = await l.trouve('jeu');
  assert.ok(Math.abs(b.x - a.x - 180) < 3 && Math.abs(b.y - a.y + 30) < 3, `${b.x - a.x} ${b.y - a.y}`);
  assert.ok(m.z > 0); assert.equal(m.p, 0);
  // Échap : il retourne à sa place.
  await s.move(b.x + 40, b.y + 40); await s.down(); await s.move(b.x + 300, b.y + 40, { steps: 4 }); await l.page.keyboard.press('Escape'); await l.dort(60); await s.up(); await l.dort(60);
  assert.deepEqual((({ x, y, p }) => ({ x, y, p }))(await l.trouve('jeu')), { x: m.x, y: m.y, p: 0 }); assert.equal((await l.vue()).k, 'mur');
  // Tenu au bord, la page se tourne avec lui.
  await s.move(b.x + 40, b.y + 40); await s.down(); await s.move(1000, 500, { steps: 4 }); await s.move(1434, 500, { steps: 2 });
  await l.page.waitForFunction(() => window.livre.vue.n === 1); await s.move(1100, 620, { steps: 3 }); await s.up(); await l.dort(80); await l.calme();
  assert.equal((await l.trouve('jeu')).p, 3); assert.ok(await boite(l, 'jeu'));
  await l.ici.locator('[data-id="jeu"]').click(); await l.calme(); assert.equal((await l.vue()).id, 'jeu');
});

essai('agrandir une image', { carnet: CARNET }, async (l) => {
  await l.va({ k: 'mur', n: 0 });
  const a = await l.ici.locator('[data-id="lac"] .pl').boundingBox(), s = l.page.mouse;
  await s.move(a.x + a.width - 2, a.y + a.height - 2); await s.down(); await s.move(a.x + a.width + 40, a.y + a.height + 60, { steps: 5 }); await s.up(); await l.dort(60);
  const m = await l.trouve('lac'); assert.ok(m.w > 27 && m.w < 32, String(m.w)); assert.equal((await l.vue()).k, 'mur');
});

essai('une image à soi', { carnet: CARNET }, async (l) => {
  await l.clic('GARDER UN MOMENT');
  await l.ici.locator('input[type=file]').setInputFiles(PHOTO);
  await l.ici.getByText('une autre image').waitFor();
  await l.page.keyboard.type('La plage'); await l.clic('GARDER');
  const m = await l.dernier();
  assert.ok(m.photo.id); assert.ok(Math.abs(m.photo.r - 420 / 640) < 0.01); assert.equal(m.img, undefined);
  const src = await l.ici.locator(`[data-id="${m.id}"] img.encre`).evaluate((i) => [i.src.slice(0, 5), i.naturalWidth]);
  assert.equal(src[0], 'blob:'); assert.ok(src[1] > 200);
  // Elle garde ses couleurs.
  const c = await l.ici.locator(`[data-id="${m.id}"] img.encre`).evaluate((i) => { const t = document.createElement('canvas'); t.width = 20; t.height = 10; const g = t.getContext('2d', { willReadFrequently: true }); g.drawImage(i, 0, 0, 20, 10); return [...g.getImageData(4, 5, 1, 1).data, ...g.getImageData(15, 5, 1, 1).data]; });
  assert.ok(c[0] > c[2] + 60 && c[6] > c[4] + 40, String(c));
  // Collée, déposée : elle ouvre une page neuve.
  const jette = (quoi) => l.page.evaluate(([q, b]) => {
    const d = new DataTransfer(); d.items.add(new File([Uint8Array.from(atob(b), (x) => x.charCodeAt(0))], 'a.png', { type: 'image/png' }));
    window.dispatchEvent(q === 'paste' ? new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true }) : new DragEvent('drop', { dataTransfer: d, bubbles: true, cancelable: true }));
  }, [quoi, PHOTO.buffer.toString('base64')]);
  await jette('paste'); await l.ici.getByText('une autre image').waitFor(); assert.equal((await l.vue()).k, 'neuf');
  await l.ici.getByText('le couchant', { exact: true }).or(l.ici.getByText('la nuit', { exact: true })).first().click(); await l.ici.getByText('ou une image à toi').waitFor();
  await jette('drop'); await l.ici.getByText('une autre image').waitFor();
  await l.ici.locator('input[type=file]').setInputFiles({ name: 'rien.png', mimeType: 'image/png', buffer: Buffer.from('rien') });
  await l.ici.getByText('cette image ne s’ouvre pas, une autre ?').waitFor();
});

const PHRASE = 'Elle marcha longtemps sans se retourner, parce qu’elle savait que la maison, derrière, avait déjà changé de couleur. ';
essai('une histoire', { carnet: CARNET }, async (l) => {
  await l.clic('GARDER UN MOMENT'); await l.clic('une histoire');
  const k = l.page.keyboard;
  await l.ici.getByPlaceholder('Un titre').fill('La maison bleue');
  await l.clic('GARDER');
  const id = (await l.dernier()).id;
  assert.equal((await l.vue()).id, id);
  await k.type('Il y avait une maison.'); await k.press('Enter');
  for (let i = 0; i < 26; i++) { await k.insertText(PHRASE); if (i % 4 === 3) await k.press('Enter'); }
  await l.dort(100); await l.calme();
  assert.equal((await l.vue()).f, 1, 'la page s’est tournée toute seule');
  await l.dort(800);
  let m = await l.trouve(id); assert.equal(m.chap[0].b.split('\n').length, 8); assert.ok(m.chap[0].b.startsWith('Il y avait une maison.\nElle marcha')); assert.equal(m.nf, 2);
  await l.clic('NOUVEAU CHAPITRE'); await k.type('Le retour'); await k.press('Enter'); await k.type("C'était fini.");
  await l.dort(800); m = await l.trouve(id);
  assert.deepEqual(m.chap[1], { t: 'Le retour', b: 'C’était fini.' });
  assert.match(await l.ici.innerText(), /CHAPITRE II/);
  // Annuler défait ce qu'on vient d'écrire, sans rien casser.
  await k.press('Control+Z'); await l.dort(50);
  await l.va({ k: 'ouvert', id, f: 0 }); assert.equal((await l.vue()).f, 0);
  await l.page.keyboard.press('Escape'); await l.calme();
  // La molette feuillette.
  await l.page.mouse.move(700, 450); await l.page.mouse.wheel(0, 120); await l.dort(60); await l.calme(); assert.equal((await l.vue()).f, 1);
});

essai('un long souvenir', { carnet: { ...CARNET, souvenirs: CARNET.souvenirs.map((m) => (m.id === 'lac' ? { ...m, b: Array(9).fill(PHRASE.repeat(4)).join('\n') } : m)) } }, async (l) => {
  await l.va({ k: 'ouvert', id: 'lac', f: 0 }); await l.dort(50);
  const n = await l.page.evaluate(() => window.livre.feuillets.get('lac')); assert.ok(n >= 2, String(n));
  await l.page.keyboard.press('ArrowRight'); await l.calme(); assert.deepEqual(await l.vue(), { k: 'ouvert', id: 'lac', f: 1, ecrire: false });
  const t = await l.page.evaluate(() => window.livre.reclames.get('lac 0')); assert.ok(t.length > 4, JSON.stringify(t));
  for (let i = 1; i < n - 1; i++) { await l.page.keyboard.press('ArrowRight'); await l.calme(); }
  const b = await l.ici.getByPlaceholder('et aussi…').boundingBox(); assert.ok(b.x > 0 && b.x < 1440 && b.y < 900, JSON.stringify(b));
});

essai('retrouver', { carnet: CARNET }, async (l) => {
  await l.page.keyboard.press('Control+F'); await l.calme();
  assert.equal((await l.vue()).k, 'table');
  await l.page.keyboard.type('velo'); await l.dort(50);
  assert.equal(await l.ici.locator('.ligne').count(), 2);
  assert.match(await l.ici.locator('.passage').first().innerText(), /vélo/);
  await l.ici.locator('.ligne', { hasText: 'Le moulin' }).click(); await l.calme();
  assert.equal((await l.vue()).id, 'moulin');
});

essai('le clavier et la molette', { carnet: CARNET }, async (l) => {
  const k = l.page.keyboard, va = async (t) => { await k.press(t); await l.dort(20); await l.calme(); return l.vue(); };
  assert.equal((await va('Home')).k, 'titre'); assert.equal((await va('ArrowRight')).k, 'table'); assert.deepEqual(await va('ArrowRight'), { k: 'mur', n: 0 });
  assert.deepEqual(await va('End'), { k: 'mur', n: 1 }); assert.deepEqual(await va('ArrowLeft'), { k: 'mur', n: 0 });
  await l.page.mouse.move(700, 450); await l.page.mouse.wheel(0, 120); await l.dort(40); await l.calme(); assert.deepEqual(await l.vue(), { k: 'mur', n: 1 });
  assert.equal((await va('Control+N')).k, 'neuf'); await k.press('Escape'); assert.deepEqual(await va('Escape'), { k: 'mur', n: 1 });
});

essai('le nom des pages, et à qui il est', { carnet: CARNET }, async (l) => {
  const c = l.ici.getByLabel('Nom de ces pages'); await c.fill('L’automne'); await l.page.keyboard.press('Enter');
  await l.dort(40); assert.deepEqual((await l.lit()).noms, { 0: 'L’été', 1: 'L’automne' });
  await l.va({ k: 'titre' });
  await l.ici.getByLabel('À qui est ce carnet').fill('Camille'); await l.page.keyboard.press('Enter'); await l.dort(40);
  assert.equal((await l.lit()).a, 'Camille');
  await l.clic('oui'); await l.ici.getByText('non', { exact: true }).waitFor();
  await l.ici.getByText('Alt + N').click(); await l.page.keyboard.press('Control+Shift+K'); await l.ici.getByText('Ctrl + Maj + K').waitFor();
  await l.va({ k: 'table', f: 0 }); assert.match(await l.ici.innerText(), /L’AUTOMNE/);
});

for (const taille of [{ w: 1024, h: 700 }, { w: 1920, h: 1000 }, { w: 1200, h: 1500 }]) essai(`une fenêtre de ${taille.w} × ${taille.h}`, { carnet: CARNET, ...taille }, async (l) => {
  for (const v of [{ k: 'mur', n: 0 }, { k: 'ouvert', id: 'lac', f: 0 }, { k: 'neuf' }, { k: 'titre' }]) {
    await l.va(v); await l.dort(30);
    const dehors = await l.page.evaluate(() => [...document.querySelectorAll('.cote:not(.attend) .page *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && getComputedStyle(e).visibility === 'visible' && (r.left < -4 || r.top < -4 || r.right > innerWidth + 4 || r.bottom > innerHeight + 4) && !e.closest('.lum') && e.type !== 'file'; }).map((e) => e.className || e.tagName));
    assert.deepEqual(dehors, [], v.k);
  }
});

const voulus = process.argv.slice(2), L = voulus.length ? essais.filter((e) => voulus.some((v) => e.nom.includes(v))) : essais;
let rate = 0, i = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  while (i < L.length) {
    const { nom, options, f } = L[i++], l = await ouvre({ calme: true, ...options }), t = Date.now();
    try {
      await f(l);
      assert.deepEqual(l.erreurs.filter((e) => !/Failed to load resource/.test(e)), []);
      console.log(`✓ ${nom} (${Date.now() - t} ms)`);
    } catch (e) {
      rate++;
      console.log(`✗ ${nom}\n  ${String(e.stack ?? e).split('\n').slice(0, 7).join('\n  ')}\n  ${l.erreurs.join('\n  ')}`);
      if (process.env.VU) await l.page.screenshot({ path: `${process.env.VU}/rate-${i}.png` }).catch(() => undefined);
    }
    await l.ferme();
  }
}));
await ferme();
console.log(rate ? `${rate} essai(s) raté(s) sur ${L.length}` : `${L.length} essais réussis`);
process.exit(rate ? 1 : 0);
