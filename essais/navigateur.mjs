// Ouvre le livre dans un vrai navigateur, sans Windows : le fond d'essai prend la place des fichiers.
import { createRequire } from 'node:module';
import { existsSync, readdirSync } from 'node:fs';
const exige = createRequire(import.meta.url);
function trouve() {
  for (const p of ['playwright-core', '/opt/node-tools/node_modules/playwright-core']) try { return exige(p); } catch { /* le suivant */ }
  throw new Error('playwright-core manque');
}
const { chromium } = trouve();
const dossier = '/opt/pw-browsers', la = existsSync(dossier) && readdirSync(dossier).find((d) => /^chromium-\d+$/.test(d));

let nav;
export const navigateur = async () => (nav ??= await chromium.launch({
  executablePath: process.env.CHROME ?? (la ? `${dossier}/${la}/chrome-linux64/chrome` : undefined),
  args: ['--no-sandbox', '--force-color-profile=srgb'],
}));
export const ferme = async () => { await nav?.close(); nav = undefined; };

export async function ouvre({ w = 1440, h = 900, dpr = 1, carnet, brouillons, secours, calme = false, page: adresse = '/', url = 'http://localhost:4173' } = {}) {
  const ctx = await (await navigateur()).newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, locale: 'fr-FR', timezoneId: 'Europe/Paris', reducedMotion: calme ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage(), erreurs = [];
  page.setDefaultTimeout(8000);
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) erreurs.push(m.text()); });
  page.on('pageerror', (e) => erreurs.push(e.stack ?? String(e)));
  if (carnet || brouillons) await page.addInitScript(([c, b, s]) => {
    if (sessionStorage.getItem('pose')) return;
    sessionStorage.setItem('pose', '1');
    if (c) sessionStorage.setItem('carnet', JSON.stringify(c));
    if (b) sessionStorage.setItem('brouillons', JSON.stringify(b));
    if (s) sessionStorage.setItem('secours', s);
  }, [carnet, brouillons, secours]);
  await page.goto(url + adresse);
  if (adresse === '/') await page.waitForFunction(() => document.documentElement.dataset.pret);
  const ici = page.locator('.cote:not(.attend)');
  return {
    page, erreurs, ici, nav: { close: ferme },
    ferme: () => ctx.close(),
    /** Le livre ne tourne plus. */
    calme: async () => { await page.waitForFunction(() => !window.livre.pris); await page.waitForTimeout(30); },
    vue: () => page.evaluate(() => window.livre.vue),
    va: async (v) => { await page.evaluate((q) => window.livre.va(q), v); },
    lit: () => page.evaluate(() => JSON.parse(sessionStorage.getItem('carnet') ?? 'null')),
    trouve: (id) => page.evaluate((i) => JSON.parse(sessionStorage.getItem('carnet')).souvenirs.find((m) => m.id === i), id),
    dernier: () => page.evaluate(() => JSON.parse(sessionStorage.getItem('carnet')).souvenirs.at(-1)),
    async clic(t) { await ici.getByText(t, { exact: true }).first().click(); await page.waitForTimeout(20); await this.calme(); },
    dort: (ms) => page.waitForTimeout(ms),
  };
}
