import { useState } from 'react';
import { corps, court, nu, titre } from '../textes';
import type { Souvenir, Vue } from '../types';
import { Cadre } from './Cadre';
import { Flot, type Colonnes } from './Flot';
import type { Livre } from './Livre';

const COLONNES: Colonnes = { gauche: 8.6, droite: 6.4, largeur: 63.2, haut: 8, hauteur: 65 };
const POINTS = ' .'.repeat(90);

const ajouts = (m: Souvenir) => (m.plus ?? []).map((a) => a.t).join('\n');
const tout = (m: Souvenir) => [m.t, corps(m), (m.chap ?? []).map((c) => c.t).join('\n'), m.s && `ça sentait ${m.s}`, m.d, m.auteur, m.source, ajouts(m)].filter(Boolean).join('\n');

/** Les mots autour de celui qu'on cherche. */
function passage(m: Souvenir, q: string): string {
  if (nu(titre(m, 52)).includes(q)) return '';
  const l = tout(m).split('\n').find((t) => nu(t).includes(q));
  if (!l) return '';
  const i = Math.max(0, nu(l).indexOf(q) - 26), a = i ? l.indexOf(' ', i) + 1 : 0;
  return `${a ? '…' : ''}${court(l.slice(a), 74)}`;
}

function Nom({ m }: { m: Souvenir }) {
  const t = titre(m, 40);
  if (m.k === 'citation') return <span className="nom">« {t} »{m.auteur ? <span className="sc"> {m.auteur}</span> : null}</span>;
  if (m.k === 'histoire') return <span className="nom sc">{t}</span>;
  if (m.k === 'note') return <span className="nom main" style={{ fontSize: '1.45rem' }}>{t}</span>;
  return <span className="nom">{m.k === 'moment' ? <i>{t}</i> : t}</span>;
}

/** La table : tout le carnet d'un coup d'œil, et de quoi y retrouver un mot. */
export function Table({ l, vue }: { l: Livre; vue: Extract<Vue, { k: 'table' }> }) {
  const [cherche, change] = useState(''), q = nu(cherche.trim()), noms = l.carnet.noms ?? {};
  const pages = Array.from({ length: l.derniere() + 1 }, (_, n) => ({
    n, nom: noms[n]?.toLocaleUpperCase('fr') ?? `PAGES ${2 * n + 2} ET ${2 * n + 3}`,
    L: l.surMur(n).filter((m) => !q || nu(tout(m)).includes(q)),
  })).filter((p) => p.L.length);
  const parties = l.carnet.souvenirs.filter((m) => m.arrache && (!q || nu(tout(m)).includes(q)));
  return (
    <Cadre l={l} vue={vue} gauche="TABLE" droite="TABLE" numero={false}>
      <Flot l={l} id="table" f={vue.f} col={COLONNES} depart="gauche" classe="table">
        <input
          data-cherche data-premier={vue.cherche ? '' : undefined} aria-label="Chercher" placeholder="Chercher un mot…" value={cherche} spellCheck={false} autoComplete="off"
          onChange={(e) => change(e.target.value)} style={{ display: 'block', width: '100%', textAlign: 'center', fontStyle: 'italic', fontSize: '2.3rem', lineHeight: 1.5, margin: '0 0 .6rem' }}
        />
        {!pages.length && !parties.length && q && <p style={{ textAlign: 'center', fontStyle: 'italic', marginTop: '3rem' }}>Rien, à ce mot.</p>}
        {pages.map((p) => (
          <div key={p.n} style={{ display: 'contents' }}>
            <h2><button type="button" onClick={() => void l.va({ k: 'mur', n: p.n })}>{p.nom}</button></h2>
            {p.L.map((m) => {
              const s = q ? passage(m, q) : '';
              return (
                <div key={m.id} style={{ breakInside: 'avoid' }}>
                  <button type="button" className="ligne" onClick={() => void l.va({ k: 'ouvert', id: m.id, f: 0 })}>
                    <Nom m={m} /><span className="points" aria-hidden="true">{POINTS}</span><span>{l.folio({ k: 'ouvert', id: m.id, f: 0 })}</span>
                  </button>
                  {s && <span className="passage">{s}</span>}
                </div>
              );
            })}
          </div>
        ))}
        {parties.length > 0 && <h2>PAGES ARRACHÉES</h2>}
        {parties.map((m) => (
          <button key={m.id} type="button" className="ligne" onClick={() => l.remet(m)}>
            <Nom m={m} /><span className="points" aria-hidden="true">{POINTS}</span><i>remettre</i>
          </button>
        ))}
      </Flot>
    </Cadre>
  );
}
