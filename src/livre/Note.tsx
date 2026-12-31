import { useEffect, useRef, useState } from 'react';
import { adresse, timbreDuCiel } from '../gravures';
import { cielDe, jourEtHeure } from '../textes';
import { Mot } from './Cadre';
import { Jour } from './Texte';
import type { Livre } from './Livre';

/** La petite feuille arrachée : la même dans le livre et partout dans Windows. */
export function Feuillet({ garde, ferme, brouillon = '', change }: { garde: (t: string) => void; ferme: () => void; brouillon?: string; change?: (t: string) => void }) {
  const [quand] = useState(() => new Date()), champ = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { const z = champ.current!; z.focus({ preventScroll: true }); z.setSelectionRange(z.value.length, z.value.length); }, []);
  const finit = () => { const t = champ.current!.value.trim(); if (t) garde(t); else ferme(); };
  return (
    <form className="feuillet" onSubmit={(e) => { e.preventDefault(); finit(); }}>
      <img src={adresse('feuillet')} alt="" draggable={false} style={{ inset: 0, width: '100%', height: '100%' }} />
      <img src={timbreDuCiel(cielDe(quand))} alt="" draggable={false} style={{ left: '6.6rem', top: '5.2rem', width: '7.6rem', height: '7.6rem' }} />
      <p style={{ right: '6.6rem', top: '7rem', fontStyle: 'italic', fontSize: '1.8rem' }}><Jour t={jourEtHeure(quand)} /></p>
      <textarea
        ref={champ} className="main" aria-label="Note" defaultValue={brouillon} spellCheck={false} onInput={(e) => change?.(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); ferme(); }
          if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); finit(); }
        }}
      />
      <Mot classe="cap" style={{ left: '7rem', bottom: '5.4rem' }} onClick={ferme}>FERMER</Mot>
      <Mot classe="cap" style={{ right: '6.6rem', bottom: '5.4rem' }} onClick={finit}>GARDER</Mot>
    </form>
  );
}

export function NoteCollee({ l }: { l: Livre }) {
  const texte = useRef(l.noteCommencee);
  const ferme = () => { l.noteCommencee = texte.current; void l.pose({ note: false }); };
  return (
    <div className="plein" style={{ zIndex: 60 }} onPointerDown={(e) => { if (e.target === e.currentTarget) ferme(); }}>
      <Feuillet brouillon={l.noteCommencee} change={(t) => { texte.current = t; }} ferme={ferme} garde={(t) => { l.noteCommencee = ''; l.gardeNote(t); }} />
    </div>
  );
}
