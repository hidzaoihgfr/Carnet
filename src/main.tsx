import { createRoot } from 'react-dom/client';
import { choisirFond } from './fond';
import { Livre } from './livre/Livre';
import { NOM } from './nom';
import { attend } from './outils';
import { apostrophes, polices } from './polices';
import './style.css';

document.title = NOM;
apostrophes();
const fond = await choisirFond(), racine = createRoot(document.getElementById('racine')!);
const [depart] = await Promise.all([
  fond.ouvrir().catch(async (e: unknown) => {
    // Mieux vaut le dire que de montrer un carnet vide.
    await polices();
    racine.render(<p className="ferme">Le carnet ne s’ouvre pas.<br />{String(e)}</p>);
    void fond.pret();
    throw e;
  }),
  polices(),
]);
const image = (s: string) => new Promise((r) => { const i = new Image(); i.onload = i.onerror = r; i.src = s; });
await Promise.all(['/img/fond.jpg', '/img/page-g.webp', '/img/page-d.webp'].map(image));
racine.render(<Livre fond={fond} depart={depart} ref={(l) => { if (import.meta.env.DEV || !('__TAURI_INTERNALS__' in window)) Object.assign(window, { livre: l }); }} />);
// Une fenêtre encore cachée peut ne rien peindre du tout : on n'attend pas plus longtemps.
void Promise.race([new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))), attend(300)]).then(() => fond.pret());
