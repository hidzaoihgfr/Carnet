// Le vrai carnet sur un vrai Windows, de l'installation au retrait : on l'ouvre, on écrit, on le ferme, on le coupe net, on le met à jour.
// Usage : node pilote.mjs <dossier des éditions> [ecrire | garder | editions]
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { chromium } from 'playwright-core';
import { CARNET } from '../exemple.mjs';
import { image } from '../image.mjs';

const PARTIE = process.argv[3] ?? '', partie = (nom) => !PARTIE || PARTIE === nom;
const EDITIONS = resolve(process.argv[2] ?? 'editions'), PHOTOS = resolve('photos'), TEMP = resolve('temp');
const MAISON = join(process.env.LOCALAPPDATA, 'Carnet'), EXE = join(MAISON, 'Carnet.exe'), DOSSIER = join(process.env.APPDATA, 'app.carnet.livre');
const RACCOURCI = join(process.env.APPDATA, 'Microsoft/Windows/Start Menu/Programs/Carnet.lnk');
for (const d of [PHOTOS, TEMP]) mkdirSync(d, { recursive: true });
const dort = (ms) => new Promise((r) => setTimeout(r, ms));
const maintenant = () => Date.now();

async function attend(quoi, f, ms = 15000) {
  for (const fin = maintenant() + ms; ;) {
    const r = await f();
    if (r) return r;
    if (maintenant() > fin) throw new Error(`rien au bout de ${ms / 1000} s : ${quoi}`);
    await dort(40);
  }
}

/* ---- La main ---- */

const main = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(import.meta.dirname, 'main.ps1')], { stdio: ['pipe', 'pipe', 'inherit'] });
const reponses = createInterface({ input: main.stdout })[Symbol.asyncIterator]();
const pret = await reponses.next();
if (pret.value !== 'pret') { console.log(`la main ne répond pas : ${pret.value}`); process.exit(3); }
let tour = Promise.resolve();
const geste = (quoi, ...avec) => (tour = tour.catch(() => undefined).then(async () => {
  main.stdin.write(JSON.stringify({ quoi, avec }).replace(/[^\x20-\x7e]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`) + '\n');
  const r = (await reponses.next()).value ?? '!plus de main';
  if (!r.startsWith('=')) throw new Error(`${quoi} : ${r.slice(1)}`);
  return JSON.parse(r.slice(1));
}));
const fenetre = async (titre) => (await geste('Fenetres')).find((f) => f.titre === titre && f.visible);
const uneSeule = async (titre) => assert.equal((await geste('Fenetres')).filter((f) => f.titre === titre).length, 1, `une seule fenêtre « ${titre} »`);
let photos = 0;
const photo = (nom) => geste('Photo', join(PHOTOS, `${PARTIE || 'tout'}-${String(++photos).padStart(2, '0')}-${nom}.jpg`), 1280);

/* ---- Le carnet ---- */

const reg = (...a) => { try { return execFileSync('reg', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return ''; } };
const demarrage = () => /Carnet\s+REG_SZ\s+(.+)/.exec(reg('query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', '/v', 'Carnet'))?.[1].trim();
const installee = () => /DisplayVersion\s+REG_SZ\s+(\S+)/.exec(reg('query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Carnet', '/v', 'DisplayVersion'))?.[1];
const lit = (f) => JSON.parse(readFileSync(join(DOSSIER, f), 'utf8'));
const carnet = () => { try { return lit('carnet.json'); } catch { return { souvenirs: [] }; } };
const journal = () => { try { return readFileSync(join(DOSSIER, 'journal.txt'), 'utf8'); } catch { return ''; } };
const poids = () => geste('Poids');

let nav, livre, environ = {};
const lance = (...mots) => spawn(EXE, mots, { env: { ...process.env, ...environ }, stdio: 'ignore' });
const page = (chemin) => attend(`la page ${chemin}`, () => nav.contexts().flatMap((c) => c.pages()).find((p) => { try { return new URL(p.url()).pathname === chemin; } catch { return false; } }));
async function relie() {
  nav = await attend('le pilotage', () => chromium.connectOverCDP('http://127.0.0.1:9222').catch(() => null), 25000);
}
const ici = () => livre.locator('.cote:not(.attend)');
/** La page a fini de se tourner. */
const calme = () => livre.waitForFunction(() => [...document.querySelectorAll('.cote')].filter((c) => c.childElementCount).length === 1).then(() => dort(120));
const clic = async (t) => { await ici().getByText(t, { exact: true }).first().click(); await dort(60); await calme(); };
/** Ouvre le livre et attend de le voir. Rend le temps que ça a pris : sa fenêtre, puis le papier. */
async function ouvre(...mots) {
  const t = maintenant(), neuf = !(await poids()).n;
  lance(...mots);
  await attend('le livre', () => fenetre('Carnet'), 45000);
  const ms = maintenant() - t;
  await attend('le papier', async () => { const f = await fenetre('Carnet'); return f && (await geste('Clair', Math.round(f.x + f.l * 0.1), Math.round(f.y + f.h / 2))) > 100; }, 45000);
  const papier = maintenant() - t;
  if (neuf) await relie();
  livre = await page('/');
  livre.setDefaultTimeout(12000);
  livre.on('pageerror', (e) => console.log('  erreur dans le livre :', e.stack ?? e));
  livre.on('console', (m) => { if (m.type() === 'error') console.log('  console :', m.text()); });
  await ici().waitFor();
  return `${ms} ms, sa page en ${papier} ms`;
}
async function arrete() {
  await nav?.close().catch(() => undefined);
  nav = undefined;
  try { execFileSync('taskkill', ['/F', '/T', '/IM', 'Carnet.exe'], { stdio: 'ignore' }); } catch { /* il ne tournait pas */ }
  await attend('l’arrêt', async () => !(await poids()).n);
  await dort(700);
}
const fermeLeLivre = async () => { const t = maintenant(); await geste('Ferme', 'Carnet'); await attend('le livre fermé', async () => !(await fenetre('Carnet'))); return maintenant() - t; };

let rates = 0;
async function etape(nom, f) {
  const t = maintenant();
  let mot;
  try {
    mot = `ok | ${nom} | ${(await f()) ?? ''}`;
  } catch (e) {
    rates++;
    mot = `ÉCHEC | ${nom} | ${String(e.stack ?? e).split('\n').slice(0, 6).join('\n    ')}`;
    await photo(`echec-${nom.replace(/[^a-z0-9]+/gi, '-').slice(0, 40)}`).catch(() => undefined);
  }
  console.log(`${mot} | ${maintenant() - t} ms`);
}
/** Un moment, avec une image à soi. */
async function momentAvecImage(titre) {
  await ici().getByPlaceholder('Un titre').fill(titre);
  await ici().locator('input[type=file]').setInputFiles({ name: 'plage.png', mimeType: 'image/png', buffer: image(1800, 1200) });
  await ici().getByText('une autre image').waitFor({ timeout: 30000 });
}
const installe = (f) => { execFileSync(join(EDITIONS, f), ['/S'], { stdio: 'ignore' }); };

/* ---- L'installation ---- */

await etape('un grand écran', async () => JSON.stringify(await geste('Ecran', 1920, 1080)));
await etape('installer', async () => {
  installe('essai/Carnet.exe');
  for (const f of [EXE, join(MAISON, 'uninstall.exe'), RACCOURCI]) assert.ok(existsSync(f), f);
  return `${installee()}, ${(statSync(join(EDITIONS, 'essai/Carnet.exe')).size / 1e6).toFixed(1)} Mo à télécharger, ${(statSync(EXE).size / 1e6).toFixed(1)} Mo installé`;
});
const feuille = async () => { const t = maintenant(); await geste('Touche', 'Alt+N'); await attend('la petite feuille', () => fenetre('Note')); return maintenant() - t; };
const rangee = () => attend('la petite feuille rangée', async () => !(await fenetre('Note')));

if (partie('ecrire')) {
  await etape('premier lancement', async () => {
    // Rien ne vient tout de suite ? On clique une deuxième fois.
    setTimeout(() => lance(), 700);
    const ms = await ouvre(); await uneSeule('Carnet');
    await ici().getByText('Commencer', { exact: true }).waitFor();
    const f = await fenetre('Carnet');
    await dort(3500); await photo('premier-lancement');
    assert.ok(f.devant, 'le livre est devant');
    return `visible en ${ms}, ${f.l} × ${f.h}${f.plein ? ', toute la place' : ''}`;
  });
  await etape('démarre avec Windows', async () => {
    assert.equal(demarrage(), `"${EXE}" --discret`);
    await ici().getByText('oui', { exact: true }).waitFor();
    await clic('oui'); await ici().getByText('non', { exact: true }).waitFor(); assert.equal(demarrage(), undefined);
    await clic('non'); await ici().getByText('oui', { exact: true }).waitFor(); assert.ok(demarrage());
  });

  await etape('un moment, avec une image à soi', async () => {
    await clic('Commencer');
    await livre.keyboard.type('x'); assert.equal(await ici().getByPlaceholder('Un titre').inputValue(), 'x', 'on écrit tout de suite');
    await momentAvecImage('L’été chez Odile');
    await ici().getByPlaceholder('Ce jour-là…').fill('Il faisait encore jour à dix heures.');
    await dort(2500); await photo('un-moment');
    await clic('GARDER');
    const m = await attend('le moment sur le disque', () => carnet().souvenirs[0]);
    assert.equal(m.t, 'L’été chez Odile'); assert.ok(Math.abs(m.photo.r - 2 / 3) < 0.01);
    const L = readdirSync(join(DOSSIER, 'images')).filter((f) => f.startsWith(m.photo.id)).sort();
    assert.deepEqual(L, [`${m.photo.id}-grand.webp`, `${m.photo.id}-petit.webp`, `${m.photo.id}.png`]);
    const i = await ici().locator(`[data-id="${m.id}"] img.encre`).evaluate(async (e) => { await e.decode(); return [e.src, e.naturalWidth]; });
    assert.ok(i[0].startsWith('http://images.localhost/') && i[1] > 200, String(i));
    await dort(1800); await photo('sur-le-tableau');
    return `image affichée en ${i[1]} points`;
  });
  await etape('une photo que le navigateur ne sait pas lire', async () => {
    await geste('Tiff', join(TEMP, 'photo.tif'));
    await clic('GARDER UN MOMENT');
    await ici().locator('input[type=file]').setInputFiles(join(TEMP, 'photo.tif'));
    await ici().getByText('une autre image').waitFor({ timeout: 30000 });
    await ici().getByPlaceholder('Un titre').fill('Debout'); await clic('GARDER');
    const m = await attend('sur le disque', () => carnet().souvenirs.find((s) => s.t === 'Debout'));
    assert.ok(existsSync(join(DOSSIER, 'images', `${m.photo.id}.tif`)), 'l’original est gardé');
    assert.ok(Math.abs(m.photo.r - 1.5) < 0.02, `elle est redressée : ${m.photo.r}`);
  });
  await etape('une phrase', async () => {
    await clic('GARDER UN MOMENT'); await clic('une citation');
    await ici().getByPlaceholder('La phrase').fill('On n’oublie rien, on s’habitue.'); await ici().getByPlaceholder('Qui l’a dit ?').fill('Jacques Brel');
    await clic('GARDER');
    await attend('sur le disque', () => carnet().souvenirs.some((s) => s.auteur === 'Jacques Brel'));
  });

  let bloc;
  await etape('une note, depuis une autre app', async () => {
    bloc = spawn('notepad.exe', { stdio: 'ignore' }); await dort(3000);
    assert.ok(!(await fenetre('Carnet')).devant, 'une autre app est devant');
    const ms = await feuille();
    await attend('elle est devant', async () => (await fenetre('Note'))?.devant, 4000);
    await dort(150); await geste('Tape', "le pain de seigle, chez Odile"); await dort(700); await photo('une-note');
    await geste('Touche', 'Entree'); await rangee();
    const m = await attend('sur le disque', () => carnet().souvenirs.find((s) => s.k === 'note'));
    assert.equal(m.b, 'le pain de seigle, chez Odile'); assert.ok(m.ciel);
    assert.ok(!(await fenetre('Carnet')).devant, 'on revient à ce qu’on faisait');
    return `la feuille est là en ${ms} ms`;
  });
  await etape('une note à moitié écrite attend', async () => {
    await dort(3500); // elle dort
    const ms = await feuille(); await dort(250); await geste('Tape', 'demander à Nina'); await dort(300);
    await geste('Touche', 'Alt+N'); await rangee(); await dort(3000);
    await feuille(); await dort(400);
    assert.equal(await (await page('/note.html')).locator('textarea').inputValue(), 'demander à Nina');
    await geste('Tape', ' le nom'); await dort(300); await geste('Touche', 'Entree'); await rangee();
    await attend('sur le disque', () => carnet().souvenirs.some((s) => s.b === 'demander à Nina le nom'));
    await geste('Touche', 'Alt+N'); await attend('la petite feuille', () => fenetre('Note')); await dort(300); await geste('Touche', 'Echap'); await rangee();
    return `réveillée en ${ms} ms`;
  });
  await etape('les notes sont dans le livre', async () => {
    bloc.kill();
    await ici().getByText('le pain de seigle, chez Odile').waitFor(); await ici().getByText('demander à Nina le nom').waitFor();
    await attend('elles ont une place', () => carnet().souvenirs.every((s) => s.w > 0));
    await photo('le-tableau');
  });

  await etape('changer le raccourci', async () => {
    await ouvre(); await livre.keyboard.press('Home'); await calme();
    await ici().getByText('Alt + N', { exact: true }).click(); await ici().getByText('appuie sur les touches').waitFor(); await dort(200);
    await geste('Touche', 'Ctrl+Maj+K'); await ici().getByText('Ctrl + Maj + K', { exact: true }).waitFor();
    assert.equal(lit('reglages.json').raccourci, 'Ctrl+Shift+K'); await dort(3500);
    await geste('Touche', 'Ctrl+Maj+K'); await attend('la petite feuille', () => fenetre('Note')); await dort(300); await geste('Touche', 'Echap'); await rangee();
    await ici().getByText('Ctrl + Maj + K', { exact: true }).click(); await dort(200); await geste('Souris', 5, 5); await livre.bringToFront(); await geste('Touche', 'Alt+N'); await ici().getByText('Alt + N', { exact: true }).waitFor();
  });
  await etape('l’icône près de l’heure', async () => {
    await geste('Souris', 900, 500); await geste('Icone', 0x0205); await attend('son menu', () => geste('Menu')); await dort(500); await photo('menu');
    await geste('Touche', 'Q'); await attend('tout est fermé', async () => !(await poids()).n);
  });
}

if (partie('garder')) {
  await arrete();
  await etape('un carnet rempli', async () => {
    mkdirSync(DOSSIER, { recursive: true }); writeFileSync(join(DOSSIER, 'carnet.json'), JSON.stringify(CARNET));
    await ouvre(); await dort(3000); await photo('rempli');
    await livre.keyboard.press('Home'); await calme(); await livre.keyboard.press('ArrowRight'); await dort(700); await photo('la-page-se-tourne'); await calme(); await photo('table');
    await livre.keyboard.press('ArrowRight'); await calme(); await dort(900); await photo('tableau');
    await ici().locator('[data-id="lac"]').click(); await dort(400); await calme(); await dort(4500); await photo('un-moment-ouvert');
    const trous = await ici().locator('img').evaluateAll((L) => L.filter((i) => i.complete && !i.naturalWidth).map((i) => i.src)); assert.deepEqual(trous, []);
  });
  await etape('fermer pendant qu’on écrit', async () => {
    await clic('Retour'); await clic('GARDER UN MOMENT'); await livre.keyboard.type('Le puits');
    const ms = await fermeLeLivre();
    assert.equal(lit('brouillons.json').neuf.t, 'Le puits');
    assert.equal((await poids()).n, 1, 'le carnet reste près de l’heure');
    assert.ok(ms < 2500, `il répond : ${ms} ms`);
    return `fermé en ${ms} ms`;
  });
  await etape('au repos, livre fermé', async () => {
    await dort(4000); const a = await poids(); await dort(8000); const b = await poids();
    return `${b.mo} Mo, pages comprises ${b.tout} Mo, ${(((b.cpu - a.cpu) / 8000) * 100).toFixed(2)} % d’un cœur`;
  });
  await etape('rouvrir : tout attend', async () => {
    const ms = await ouvre();
    await attend('un seul carnet', async () => (await poids()).n === 1);
    await clic('GARDER UN MOMENT');
    assert.equal(await ici().getByPlaceholder('Un titre').inputValue(), 'Le puits');
    return `visible en ${ms}`;
  });
  await etape('la fenêtre revient où elle était', async () => {
    await geste('Place', 'Carnet', 140, 40, 1300, 860); await dort(500);
    const a = await fenetre('Carnet'); await fermeLeLivre(); await ouvre(); await dort(300); const b = await fenetre('Carnet');
    for (const k of ['x', 'y', 'l', 'h']) assert.ok(Math.abs(a[k] - b[k]) <= 2, JSON.stringify([a, b]));
    return `${b.l} × ${b.h}`;
  });
  await etape('agrandie, elle revient agrandie', async () => {
    await geste('Grand', 'Carnet'); await dort(500); await fermeLeLivre(); const ms = await ouvre(); await dort(300); await photo('agrandie');
    const f = await fenetre('Carnet'); assert.ok(f.plein && f.devant, JSON.stringify(f));
    await geste('Place', 'Carnet', 140, 40, 1300, 860); await attend('comme avant', async () => (await fenetre('Carnet')).l === 1300);
    return `visible en ${ms}`;
  });
  await etape('le plein écran', async () => {
    await geste('Touche', 'F11'); await attend('toute la place', async () => { const f = await fenetre('Carnet'); return f.l === 1920 && f.h === 1080 && f.x === 0; });
    await dort(600); await photo('plein-ecran');
    await geste('Touche', 'F11'); await attend('comme avant', async () => (await fenetre('Carnet')).l < 1400);
  });
  await etape('coupé net pendant qu’on écrit', async () => {
    await clic('GARDER UN MOMENT'); await ici().getByPlaceholder('Un titre').fill('La margelle du puits'); await dort(1000);
    const avant = carnet().souvenirs.length; await arrete();
    const ms = await ouvre(); await dort(300);
    assert.equal(carnet().souvenirs.length, avant); await clic('GARDER UN MOMENT');
    assert.equal(await ici().getByPlaceholder('Un titre').inputValue(), 'La margelle du puits');
    await clic('GARDER'); await attend('sur le disque', () => carnet().souvenirs.length === avant + 1);
    return `à froid, visible en ${ms}`;
  });
  await etape('un carnet abîmé', async () => {
    const n = carnet().souvenirs.length; await arrete();
    const f = join(DOSSIER, 'carnet.json'); writeFileSync(f, readFileSync(f).subarray(0, 300));
    await ouvre(); const mot = livre.getByRole('alert').locator('span'); await mot.waitFor(); const dit = await mot.innerText(); await photo('abime');
    assert.ok(carnet().souvenirs.length >= n - 2, `${carnet().souvenirs.length} pages sur ${n}`);
    assert.ok(readdirSync(DOSSIER).some((x) => x.startsWith('carnet illisible')), 'l’abîmé est gardé');
    return `${dit} (${carnet().souvenirs.length} pages sur ${n})`;
  });
  await etape('une copie, puis la reprendre', async () => {
    const vers = join(TEMP, 'copies'); rmSync(vers, { recursive: true, force: true }); mkdirSync(vers);
    if ((await livre.locator('.cote:not(.attend) form').count()) === 0) await clic('GARDER UN MOMENT');
    await momentAvecImage('L’été chez Odile'); await clic('GARDER'); await attend('sur le disque', () => carnet().souvenirs.some((s) => s.photo));
    await arrete(); environ = { CARNET_CHOIX: vers }; await ouvre();
    await livre.keyboard.press('Home'); await calme(); await clic('Faire une copie'); await ici().getByText('Copie faite', { exact: true }).waitFor();
    const [d] = readdirSync(vers), la = readdirSync(join(vers, d)).sort();
    assert.match(d, /^Carnet, \d/); for (const f of ['Citations.txt', 'Histoires', 'Le carnet entier', 'Moments', 'Notes.txt']) assert.ok(la.includes(f), `${f} manque : ${la}`);
    assert.ok(existsSync(join(vers, d, 'Moments', 'L’été chez Odile.png')), readdirSync(join(vers, d, 'Moments')).join(', '));
    const avant = carnet().souvenirs.length;
    await arrete(); rmSync(DOSSIER, { recursive: true }); await ouvre();
    await ici().getByText('Commencer', { exact: true }).waitFor(); await clic('Reprendre une copie');
    await ici().getByText('Le moulin').first().waitFor();
    assert.equal(carnet().souvenirs.length, avant); await photo('repris');
    const { photo: p } = carnet().souvenirs.find((s) => s.photo); assert.equal(readdirSync(join(DOSSIER, 'images')).filter((f) => f.startsWith(p.id)).length, 3, 'l’image est revenue');
    await arrete(); environ = {};
    try { execFileSync('taskkill', ['/F', '/FI', 'WINDOWTITLE eq Carnet, *'], { stdio: 'ignore' }); } catch { /* le dossier ouvert */ }
    return `${avant} pages, dans « ${d} »`;
  });
}

if (partie('editions')) {
  await arrete();
  mkdirSync(DOSSIER, { recursive: true }); writeFileSync(join(DOSSIER, 'carnet.json'), JSON.stringify(CARNET));
  await etape('lancé avec Windows', async () => {
    await dort(500); lance('--discret'); await dort(9000);
    assert.equal(await fenetre('Carnet'), undefined, 'le livre ne s’ouvre pas'); assert.equal((await poids()).n, 1);
    // La petite feuille n'est pas encore prête : elle vient quand même.
    const ms = await feuille(); await uneSeule('Note'); await dort(900); await photo('des-le-matin'); await geste('Tape', 'dès le matin'); await dort(200); await geste('Touche', 'Entree'); await rangee();
    await attend('sur le disque', () => carnet().souvenirs.some((s) => s.b === 'dès le matin'));
    return `première feuille en ${ms} ms`;
  });
  await etape('une nouvelle édition s’installe seule', async () => {
    await arrete();
    const annonce = join(TEMP, 'annonce'); mkdirSync(annonce, { recursive: true });
    const b = readFileSync(join(EDITIONS, 'suite/Carnet.exe')); writeFileSync(join(annonce, 'Carnet.exe'), b);
    writeFileSync(join(annonce, 'version.json'), JSON.stringify({ version: '9.9.9', url: 'https://github.com/hidzaoihgfr/Carnet/releases/download/v9.9.9/Carnet.exe', sha256: createHash('sha256').update(b).digest('hex') }));
    environ = { CARNET_ANNONCE: annonce };
    await ouvre(); await dort(12000); const avant = carnet();
    assert.notEqual(installee(), '9.9.9', 'elle attend que le livre soit fermé');
    await fermeLeLivre(); const t2 = maintenant();
    await attend('la nouvelle édition', () => installee() === '9.9.9', 60000);
    await attend('elle tourne', () => journal().includes('9.9.9 | lancé'), 30000);
    assert.equal(await fenetre('Carnet'), undefined, 'sans rien ouvrir');
    assert.deepEqual(carnet(), avant); assert.ok(demarrage());
    environ = {}; await dort(1500); await relie(); await ouvre(); await ici().getByText('Le moulin').first().or(ici().getByText('dès le matin')).first().waitFor();
    return `${Math.round((maintenant() - t2) / 1000)} s après la fermeture du livre`;
  });
  await etape('lire la vraie page des éditions', async () => {
    const f = join(TEMP, 'lu.json'), g = join(TEMP, 'lu.exe'), lire = (u, v) => execFileSync(EXE, ['--lire', u, v]);
    lire('https://github.com/hidzaoihgfr/echo/releases/latest/download/version.json', f);
    const a = JSON.parse(readFileSync(f, 'utf8').replace(/^\ufeff/, '')); lire(a.url, g);
    assert.equal(createHash('sha256').update(readFileSync(g)).digest('hex'), a.sha256);
    lire('https://github.com/hidzaoihgfr/Carnet/releases/latest/download/version.json', f);
    return `Écho ${a.version}, ${(statSync(g).size / 1e6).toFixed(1)} Mo ; ici : ${readFileSync(f, 'utf8').slice(0, 80).replace(/\s+/g, ' ')}`;
  });
  await etape('retirer : le carnet reste', async () => {
    await arrete(); const avant = carnet().souvenirs.length;
    execFileSync(join(MAISON, 'uninstall.exe'), ['/S']);
    await attend('le programme parti', () => !existsSync(EXE), 30000);
    await attend('plus rien au démarrage ni dans le menu', () => !demarrage() && !existsSync(RACCOURCI), 30000);
    assert.equal(carnet().souvenirs.length, avant);
  });
  await etape('l’édition à donner, installée à la main', async () => {
    spawn(join(EDITIONS, 'edition/Carnet.exe'), { stdio: 'ignore' });
    for (let i = 1; !(await fenetre('Carnet')); i++) {
      assert.ok(i < 9, 'l’installateur ne finit pas');
      await dort(1600); await photo(`installation-${i}`); await geste('Suivant'); await dort(400);
    }
    await relie(); await ouvre(); await ici().getByText('dès le matin').first().waitFor(); await dort(2500); await photo('edition');
    await feuille(); await dort(400); await geste('Touche', 'Echap'); await rangee();
    await arrete(); const ms = await ouvre();
    await arrete(); execFileSync(join(MAISON, 'uninstall.exe'), ['/S']); await attend('retirée', () => !existsSync(EXE) && !demarrage(), 30000);
    return `visible en ${ms}`;
  });
}

console.log('--- journal du carnet'); console.log(journal());
console.log(rates ? `${rates} étape(s) ratée(s)` : 'tout va bien');
main.kill();
process.exit(rates ? 1 : 0);
