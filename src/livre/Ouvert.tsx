import { useRef, useState } from 'react';
import { adresse, GRAVURES, ORNEMENTS } from '../gravures';
import { hauteur } from '../mesure';
import { rem } from '../outils';
import { jour, jourEtHeure, lignes, mots, paragraphes, propre, titre } from '../textes';
import type { Souvenir, Vue } from '../types';
import { Cadre, Mot, Planche } from './Cadre';
import { Flot, type Colonnes } from './Flot';
import { Histoire } from './Histoire';
import type { Livre } from './Livre';
import { Jour, largeurLigne, Mots, Paragraphes } from './Texte';

type VueOuverte = Extract<Vue, { k: 'ouvert' }>;
export interface Page { l: Livre; vue: VueOuverte; m: Souvenir }

export const COLONNES: Colonnes = { gauche: 13, droite: 10, largeur: 54.4, haut: 9, hauteur: 63 };

/** Une page du carnet, ouverte. */
export function Ouvert({ l, vue }: { l: Livre; vue: VueOuverte }) {
  const m = l.trouve(vue.id);
  if (!m) return null;
  const p = { l, vue, m };
  return m.k === 'histoire' ? <Histoire {...p} /> : m.k === 'moment' ? <Moment {...p} /> : <Texte {...p} />;
}

export const Modifier = ({ l, m }: { l: Livre; m: Souvenir }) => <Mot classe="cap imp centre" onClick={() => void l.va({ k: 'neuf', id: m.id })}>MODIFIER</Mot>;

/** Ce qu'on ajoute après coup, à la main, dans la marge. */
function Ajouts({ l, m, invite, delai, rot }: { l: Livre; m: Souvenir; invite: string; delai: number; rot: number }) {
  const [ouvert, ouvre] = useState(-1), [neuf, marque] = useState(-1), plus = m.plus ?? [];
  const grandit = (z: HTMLTextAreaElement) => { z.style.height = 'auto'; z.style.height = `${z.scrollHeight}px`; };
  const touche = (e: React.KeyboardEvent<HTMLTextAreaElement>) => { if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); e.currentTarget.blur(); } };
  const change = (i: number, t: string) => {
    ouvre(-1);
    if (t === plus[i].t) return;
    m.plus = t ? plus.map((a, j) => (j === i ? { ...a, t } : a)) : plus.filter((_, j) => j !== i);
    void l.garde(m);
  };
  const ajoute = (z: HTMLTextAreaElement) => {
    const t = z.value.trim();
    if (!t) return;
    z.value = '';
    z.style.height = '';
    marque(plus.length);
    m.plus = [...plus, { t, quand: new Date().toISOString() }];
    void l.garde(m);
  };
  return (
    <div className="marge monte" style={{ animationDelay: `${delai}s`, animationDuration: '2s' }}>
      {plus.map((a, i) => (ouvert === i
        ? <textarea key={i} className="main" rows={1} aria-label="Corriger ce détail" defaultValue={a.t} autoFocus onFocus={(e) => { grandit(e.currentTarget); e.currentTarget.setSelectionRange(a.t.length, a.t.length); }} onInput={(e) => grandit(e.currentTarget)} onKeyDown={touche} onBlur={(e) => change(i, e.currentTarget.value.trim())} />
        : <p key={i} className={`main ${neuf === i ? 'ecrire' : ''}`} data-rot={rot} style={{ transform: `rotate(${rot}deg)` }} onClick={() => ouvre(i)}>{a.t}</p>))}
      <textarea className="main" rows={1} aria-label="Ajouter un détail" placeholder={invite} onInput={(e) => grandit(e.currentTarget)} onKeyDown={touche} onBlur={(e) => ajoute(e.currentTarget)} />
    </div>
  );
}

const hauteurAjouts = (m: Souvenir, largeur: number, taille: number) => (m.plus ?? []).reduce((s, a) => s + hauteur('main leg', a.t, largeur, rem(taille)) * 1.25 + 1.5, 3.8);
const texteHaut = (m: Souvenir, classe: string, largeur: number, taille: string) => paragraphes(m.b).reduce((s, p) => s + hauteur(classe, propre(p), largeur, taille), 0);

/** Un moment : son image à gauche, qui revient ; à droite ce que ça sentait, ce jour-là, et ce qu'on a ajouté depuis. */
function Moment({ l, vue, m }: Page) {
  const g0 = l.image(m, 40), h = Math.min(58, 47 * g0.r), w = h / g0.r, g = l.image(m, w), y = 8.4 + (58 - h) / 2, cadre = useRef<HTMLDivElement>(null);
  const odeur = m.s ? `Ça sentait ${m.s.replace(/[.\s]+$/, '')}.` : '', lg = m.b.length, lettrine = lg > 150;
  const reste = 61 - (odeur ? hauteur('odeur', propre(odeur), 44.6) + 3.4 : 0);
  const classe = lettrine ? 'corps justifie' : 'corps';
  const taille = (lettrine ? ['2.2rem', '1.95rem', '1.75rem'] : ['2.5rem', '2.2rem']).find((t) => texteHaut(m, classe, 44.6, t) + (lettrine ? 2.6 : 0) <= reste);
  const long = !taille, n = mots(m.b).length;
  const corps = <Paragraphes texte={m.b} d0={2.9} pas={lg > 500 ? 0.04 : 0.09} lettrine={lettrine} />;
  const sentait = odeur && <p className="odeur"><Mots texte={odeur} d0={1.2} pas={0.16} /></p>;
  const ajouts = <Ajouts l={l} m={m} invite="et aussi…" rot={-1.6} delai={Math.min(8.4, 3.4 + n * 0.05)} />;
  if (!long) l.feuillets.set(m.id, 1);
  const revoir = () => {
    const e = cadre.current;
    if (!e || l.pris || l.encre.calme) return;
    l.encre.apaise(e, true);
    e.getAnimations({ subtree: true }).forEach((a) => { a.currentTime = 0; a.play(); });
    l.encre.repos(e);
    l.revient(e, m.id);
  };
  return (
    <Cadre l={l} vue={vue} gauche="MOMENTS" droite="MOMENTS" basD={<Modifier l={l} m={m} />}>
      {vue.f === 0 && (
        <div className="page g" ref={cadre}>
          <button type="button" aria-label="Revoir l’image revenir" onClick={revoir} style={{ left: rem(40.2 - w / 2), top: rem(y), width: rem(w), height: rem(h) }}>
            <span className="voile"><Planche id={m.id} {...g} h="100%" /></span>
          </button>
          <h1 className="titre-moment imp monte" style={{ top: rem(y + h + 1.9), animationDelay: '1.7s' }}>{propre(titre(m, 60)).toLocaleUpperCase('fr')}</h1>
          <p className="date imp monte" style={{ top: rem(y + h + 2.4 + hauteur('titre-moment', titre(m, 60).toLocaleUpperCase('fr'), 63.2)), animationDelay: '2s' }}>{m.d || <Jour t={jour(m.quand)} />}</p>
        </div>
      )}
      {long ? (
        <Flot l={l} id={m.id} f={vue.f} col={COLONNES} depart="droite" classe="corps justifie texte" surPages={(k) => { m.nf = k; }}>
          {sentait}{corps}<div style={{ marginTop: '2.4rem', breakInside: 'avoid' }}>{ajouts}</div>
        </Flot>
      ) : (
        <div className="page d"><div className="recto">
          {sentait && <div style={{ gridColumn: 1 }}>{sentait}</div>}
          <div className={`${classe} texte`} style={{ gridColumn: 1, fontSize: taille }}>{corps}</div>
          <div style={{ gridColumn: 2, gridRow: odeur ? 2 : 1 }}>{ajouts}</div>
        </div></div>
      )}
    </Cadre>
  );
}

/** Une citation, une idée ou une note : presque rien sur la page, pour qu'on l'entende. */
function Texte({ l, vue, m }: Page) {
  const L = lignes(m.b).filter((t, i, T) => t.trim() || (i && T[i - 1].trim())), citation = m.k === 'citation', note = m.k === 'note';
  const tete = citation ? 'CITATIONS' : note ? 'NOTES' : 'IDÉES', classe = note ? 'main leg' : 'leg', inter = note ? 1.75 : 1.52;
  const ciel = GRAVURES[`ciel-${m.ciel ?? 'nuit'}`], ln = Math.min(36, 37 / ciel.r);
  const o = citation ? { src: adresse('plume'), w: 40, h: 40 * ORNEMENTS.plume, y: 21.4 } : note ? { src: adresse(ciel.grand), w: ln, h: ln * ciel.r, y: 9.4 + (40 - ln * ciel.r) / 2 } : { src: adresse('encrier'), w: 38, h: 38 * ORNEMENTS.encrier, y: 46 - 38 * ORNEMENTS.encrier };
  // Un vers ne se coupe pas si on peut l'éviter ; et tout doit tenir sur la page.
  const large = citation && L.length > 1 ? 58.6 / Math.max(...L.map((t) => largeurLigne(propre(t.trim())) + (/^\s/.test(t) ? 7 / 2.4 : 0))) : 9;
  const place = 61 - (m.auteur ? 4.6 : 0) - (m.source ? 2.6 : 0) - 3.6 - hauteurAjouts(m, 45, 1.8);
  const tailles = (citation ? [2.7, 2.4, 2.16, 1.95] : note ? [2.8, 2.4, 2.1] : [3.1, 2.7, 2.4, 2.1, 1.95]);
  const tient = (t: number) => L.reduce((s, x) => s + Math.max(t * inter, hauteur(classe, propre(x.trim()), 59 - (/^\s/.test(x) ? 7 : 0), rem(t)) * (inter / 1.36)), 0) <= place;
  const taille = tailles.find((t) => t <= large + 0.01 && tient(t)) ?? tailles.find(tient), long = taille === undefined;
  if (!long) l.feuillets.set(m.id, 1);
  let k = 0;
  const texte = L.map((t, i) => {
    const d0 = 1 + 0.13 * k;
    k += mots(t).length;
    return <span key={i} className="l" style={/^\s/.test(t) ? { paddingLeft: '7rem' } : undefined}>{t.trim() ? <Mots texte={t} d0={Math.min(d0, 9)} pas={0.13} /> : ' '}</span>;
  });
  const delai = 1.6 + Math.min(4, k * 0.13);
  const pied = (
    <>
      {m.auteur && <p className="auteur imp monte" style={{ animationDelay: `${delai}s` }}>{m.auteur.toLocaleUpperCase('fr')}</p>}
      {m.source && <p className="source imp monte" style={{ animationDelay: `${delai}s` }}>{propre(m.source)}</p>}
      <div style={{ margin: '3.6rem 0 0 14rem', breakInside: 'avoid' }}><Ajouts l={l} m={m} invite={m.k === 'idee' ? 'et si…' : 'et aussi…'} rot={-1.2} delai={delai} /></div>
    </>
  );
  const dit = <h1 className={`dit texte ${note ? 'main' : ''}`} style={{ fontSize: rem(taille ?? (note ? 1.95 : 2.05)), lineHeight: inter, fontStyle: citation ? 'italic' : undefined }}>{texte}</h1>;
  return (
    <Cadre l={l} vue={vue} gauche={tete} droite={tete} basD={<Modifier l={l} m={m} />}>
      {vue.f === 0 && (
        <div className="page g">
          <img src={o.src} alt="" className="revient" draggable={false} style={{ left: rem(40.2 - o.w / 2), top: rem(o.y), width: rem(o.w), height: rem(o.h) }} />
          <p className="date imp monte" style={{ top: '53rem', animationDelay: '1.4s' }}>{m.d || <Jour t={note ? jourEtHeure(m.quand) : jour(m.quand)} />}</p>
        </div>
      )}
      {long
        ? <Flot l={l} id={m.id} f={vue.f} col={COLONNES} depart="droite" surPages={(q) => { m.nf = q; }}>{dit}{pied}</Flot>
        : <div className="page d"><div className="milieu">{dit}{pied}</div></div>}
    </Cadre>
  );
}
