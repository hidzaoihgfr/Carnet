import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { Feuillet } from '../livre/Note';
import { attend, nouvelId } from '../outils';
import { apostrophes, polices } from '../polices';
import { cielDe } from '../textes';
import type { Souvenir } from '../types';
import '../style.css';
import './note.css';

const TAURI = '__TAURI_INTERNALS__' in window;
const appelle = (c: string, a?: Record<string, unknown>) => (TAURI ? invoke(c, a) : Promise.resolve(console.log(c, JSON.stringify(a))));
const COMMENCEE = 'note';
const calme = matchMedia('(prefers-reduced-motion: reduce)');
const deuxImages = () => Promise.race([new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))), attend(150)]);

/** La feuille volante. Le raccourci la fait venir, où qu'on soit ; elle repart aussitôt, et ce qu'on y a commencé l'attend. */
function Volante() {
  const [n, montre] = useState(TAURI ? 0 : 1), [part, sort] = useState(''), partie = useRef(false);
  const quitte = async (comment: 'gardee' | 'rangee') => {
    partie.current = true;
    sort(comment);
    await attend(calme.matches ? 0 : 230);
    montre(0);
    sort('');
    await deuxImages();
  };
  const ferme = () => { if (!partie.current) void quitte('rangee').then(() => appelle('note_fermer')); };
  const garde = async (texte: string) => {
    if (partie.current) return;
    partie.current = true;
    const quand = new Date().toISOString();
    const souvenir: Souvenir = { id: nouvelId(), k: 'note', t: '', b: texte, quand, ciel: cielDe(quand) };
    try {
      await appelle('noter', { souvenir });
      localStorage.removeItem(COMMENCEE);
      await quitte('gardee');
      await appelle('note_fermer');
    } catch {
      // Le disque n'en veut pas ? Elle reste là, avec ses mots.
      partie.current = false;
      sort('refusee');
      setTimeout(() => sort(''), 500);
    }
  };
  useEffect(() => {
    if (!TAURI) return;
    const l = [listen('montre', () => { partie.current = false; sort(''); montre((k) => k + 1); }), listen('cache', ferme)];
    void Promise.all(l).then(() => appelle('note_prete'));
    return () => { l.forEach((p) => void p.then((f) => f())); };
  }, []);
  if (!n) return null;
  return (
    <div key={n} className={`volante ${part}`}>
      <Feuillet
        brouillon={localStorage.getItem(COMMENCEE) ?? ''}
        change={(t) => (t.trim() ? localStorage.setItem(COMMENCEE, t) : localStorage.removeItem(COMMENCEE))}
        ferme={ferme}
        garde={(t) => void garde(t)}
      />
    </div>
  );
}

apostrophes();
await polices();
createRoot(document.getElementById('racine')!).render(<div className="livre"><Volante /></div>);
