import { createRoot } from 'react-dom/client';
import { choisirFond } from './fond';
import { Livre } from './livre/Livre';
import { NOM } from './nom';
import { apostrophes, polices } from './polices';
import './style.css';

document.title = NOM;
apostrophes();
const fond = await choisirFond();
const [depart] = await Promise.all([fond.ouvrir(), polices()]);
const image = (s: string) => new Promise((r) => { const i = new Image(); i.onload = i.onerror = r; i.src = s; });
await Promise.all(['/img/fond.jpg', '/img/page-g.webp', '/img/page-d.webp'].map(image));
createRoot(document.getElementById('racine')!).render(<Livre fond={fond} depart={depart} ref={(l) => { if (import.meta.env.DEV || !('__TAURI_INTERNALS__' in window)) Object.assign(window, { livre: l }); }} />);
requestAnimationFrame(() => requestAnimationFrame(() => void fond.pret()));
