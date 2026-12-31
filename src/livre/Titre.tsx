import { useEffect, useState } from 'react';
import { NOM } from '../nom';
import { adresse, ORNEMENTS } from '../gravures';
import { rem } from '../outils';
import { cielDe, jour, romain } from '../textes';
import { Cadre, Mot, Planche } from './Cadre';
import type { Livre } from './Livre';
import { Jour } from './Texte';

const TOUCHES: Record<string, string> = { ' ': 'Space', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right' };
const lisible = (r: string) => r.replace(/Space/, 'Espace').replace(/Shift/, 'Maj').replace(/Super/, 'Windows').split('+').join(' + ');

/** La première double page : la gravure de l'heure qu'il est, le titre, et tout en bas les petites lignes de l'imprimeur. */
export function Titre({ l }: { l: Livre }) {
  const [ciel] = useState(() => `ciel-${cielDe(new Date())}`), g0 = l.image({ img: ciel }, 40);
  const h = Math.min(50, 56 * g0.r), w = h / g0.r, g = l.image({ img: ciel }, w), cree = new Date(l.carnet.cree);
  return (
    <Cadre l={l} vue={{ k: 'titre' }} numero={false}>
      <div className="page g">
        <div style={{ left: rem(40.2 - w / 2), top: rem(8.4 + (50 - h) / 2), width: rem(w), height: rem(h) }}><Planche id="titre" {...g} h="100%" /></div>
        <PetitesLignes l={l} />
      </div>
      <div className="page d">
        <h1 className="enseigne imp" style={{ top: '12.4rem', fontSize: '9.4rem', letterSpacing: '.14em', textIndent: '.14em' }}>{NOM.toLocaleUpperCase('fr')}</h1>
        <span className="filet" style={{ left: '29rem', right: 'auto', width: '18rem', top: '24.6rem', bottom: 'auto', height: '.3rem' }} />
        <label className="exlibris" style={{ top: '29rem' }}>
          <i className="imp">Ce carnet appartient à</i>
          <input className="main" aria-label="À qui est ce carnet" defaultValue={l.carnet.a ?? ''} placeholder="…" maxLength={40} spellCheck={false} autoComplete="off"
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.stopPropagation(); e.currentTarget.blur(); } }}
            onBlur={(e) => { const a = e.currentTarget.value.trim(); if (a !== (l.carnet.a ?? '')) { l.carnet.a = a; void l.fond.entete({ a }); } }} />
        </label>
        <img src={adresse('plume')} alt="" draggable={false} style={{ left: '23.5rem', top: '41.6rem', width: '29rem', height: rem(29 * ORNEMENTS.plume) }} />
        <p className="exlibris imp" style={{ top: '64.6rem' }}><i>commencé le <Jour t={jour(cree, false)} /></i></p>
        <p className="exlibris imp" style={{ top: '67.8rem', letterSpacing: '.24em', textIndent: '.24em', fontSize: '1.6rem' }}>{romain(cree.getFullYear())}</p>
      </div>
    </Cadre>
  );
}

function PetitesLignes({ l }: { l: Livre }) {
  const r = l.reglages, [prend, ecoute] = useState(false), [copie, dit] = useState(''), [reprise, repond] = useState('');
  useEffect(() => {
    if (!prend) return;
    const touche = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape' && !e.ctrlKey && !e.altKey) { ecoute(false); return; }
      const k = TOUCHES[e.key] ?? (/^[a-z0-9]$/i.test(e.key) ? e.key.toUpperCase() : /^F([1-9]|1[0-2])$/.test(e.key) ? e.key : '');
      const m = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Super'].filter(Boolean);
      if (!k || (!k.startsWith('F') && !m.some((q) => q !== 'Shift')) || (k.length === 1 && !m.length)) return;
      ecoute(false);
      void l.change({ raccourci: [...m, k].join('+') });
    };
    const lache = () => ecoute(false);
    addEventListener('keydown', touche, true);
    addEventListener('blur', lache);
    addEventListener('pointerdown', lache, true);
    return () => { removeEventListener('keydown', touche, true); removeEventListener('blur', lache); removeEventListener('pointerdown', lache, true); };
  }, [prend]);
  const point = <span style={{ margin: '0 1.4rem' }}>·</span>;
  return (
    <div className="petits imp" style={{ top: '61.8rem' }}>
      <p>Une note, partout : <Mot onClick={() => ecoute(true)}>{prend ? 'appuie sur les touches' : lisible(r.raccourci) || 'choisir un raccourci'}</Mot>{!prend && r.raccourci && !r.repond && ' (déjà pris par une autre app)'}</p>
      <p>Démarre avec Windows : <Mot onClick={() => void l.change({ demarrage: !r.demarrage })}>{r.demarrage ? 'oui' : 'non'}</Mot></p>
      <p>
        <Mot onClick={() => void l.fond.copier().then((n) => { if (n) dit(n); }).catch(() => dit('!'))}>{copie === '!' ? 'La copie n’a pas pu se faire' : copie ? 'Copie faite' : 'Faire une copie'}</Mot>{point}
        <Mot onClick={() => void l.reprend().then(repond)}>{reprise ? `${reprise[0].toLocaleUpperCase('fr')}${reprise.slice(1).replace(/'/g, '’')}` : 'Reprendre une copie'}</Mot>{point}
        <Mot onClick={() => void l.fond.dossier()}>Ouvrir le dossier</Mot>
      </p>
      <p style={{ fontSize: '1.4rem' }}>édition {r.version.replace(/\.0$/, '')}</p>
    </div>
  );
}
