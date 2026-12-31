import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { Feuillet } from '../livre/Note';
import { apostrophes, polices } from '../polices';
import '../style.css';
import './note.css';

const TAURI = '__TAURI_INTERNALS__' in window;
const appelle = (c: string, a?: Record<string, unknown>) => (TAURI ? invoke(c, a) : Promise.resolve(console.log(c, a)));
const CLE = 'note';

/** La feuille volante. Alt + N la fait venir, où qu'on soit ; elle repart aussitôt, et ce qu'on y a commencé l'attend. */
function Volante() {
  const [n, montre] = useState(TAURI ? 0 : 1), [part, sort] = useState('');
  useEffect(() => {
    if (!TAURI) return;
    const l = [listen('montre', () => { sort(''); montre((k) => k + 1); }), listen('cache', () => ferme())];
    void appelle('note_prete');
    return () => { l.forEach((p) => void p.then((f) => f())); };
  }, []);
  const quitte = (c: string, a?: Record<string, unknown>) => {
    sort(c === 'noter' ? 'gardee' : 'rangee');
    setTimeout(() => { montre(0); sort(''); requestAnimationFrame(() => requestAnimationFrame(() => void appelle(c, a))); }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 230);
  };
  const ferme = () => quitte('note_fermer');
  if (!n) return null;
  return (
    <div key={n} className={`volante ${part}`}>
      <Feuillet
        brouillon={localStorage.getItem(CLE) ?? ''}
        change={(t) => (t.trim() ? localStorage.setItem(CLE, t) : localStorage.removeItem(CLE))}
        ferme={ferme}
        garde={(t) => { localStorage.removeItem(CLE); quitte('noter', { texte: t }); }}
      />
    </div>
  );
}

apostrophes();
await polices();
createRoot(document.getElementById('racine')!).render(<div className="livre"><Volante /></div>);
