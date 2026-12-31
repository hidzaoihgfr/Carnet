import { dessus, extrait, extraitCitation, imageHistoire, large } from '../place';
import { rem } from '../outils';
import { chapitre, propre, titre } from '../textes';
import { adresse, timbreDuCiel, tirage } from '../gravures';
import type { Souvenir, Vue } from '../types';
import { Cadre, Filet, Mot, Planche } from './Cadre';
import type { Livre } from './Livre';
import { etirer, prendre } from './tenir';

/** Le tableau : tout ce qui a été gardé, posé sur les pages. */
export function Mur({ l, vue }: { l: Livre; vue: Extract<Vue, { k: 'mur' }> }) {
  const n = vue.n, noms = l.carnet.noms ?? {};
  const planches = l.vivants().filter((m) => m.k === 'moment').sort((a, b) => a.p! - b.p!);
  const arrachee = l.arrachee ? l.trouve(l.arrachee) : undefined;
  const nomme = (t: string) => {
    const v = t.trim(), suite = { ...noms };
    if (v === (noms[n] ?? '')) return;
    if (v) suite[n] = v; else delete suite[n];
    l.carnet.noms = suite;
    void l.fond.entete({ noms: suite });
    void l.redessine();
  };
  return (
    <Cadre
      l={l}
      vue={vue}
      gauche={
        <input
          className="tete imp" aria-label="Nom de ces pages" placeholder="MOMENTS" maxLength={36} defaultValue={noms[n] ?? ''} spellCheck={false} autoComplete="off"
          onBlur={(e) => nomme(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.stopPropagation(); e.currentTarget.blur(); } }}
        />
      }
      droite={l.vivants().length ? <Mot classe="tete imp discret" onClick={() => void l.va({ k: 'table', f: 0 })}>TABLE</Mot> : 'MOMENTS'}
      basG={<Mot classe="cap imp centre" onClick={() => void l.pose({ note: true })}>ÉCRIRE UNE NOTE</Mot>}
      basD={<Mot classe="cap imp centre" onClick={() => void l.va({ k: 'neuf' })}>GARDER UN MOMENT</Mot>}
    >
      <h1 style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clipPath: 'inset(50%)' }}>{noms[n] ?? 'Moments'}</h1>
      {l.surMur(n).map((m) => <Piece key={m.id} l={l} m={m} no={planches.indexOf(m) + 1} />)}
      {arrachee?.arrache && arrachee.p! >> 1 === n && (
        <Mot classe="lum monte" style={place(arrachee)} onClick={() => l.remet(arrachee)}><i>Remettre la page</i></Mot>
      )}
    </Cadre>
  );
}

const place = (m: Souvenir) => ({
  left: `calc(${m.p! % 2 ? 75 : 25}vw - 39rem + ${rem(m.x!)})`, top: `calc(50vh - 41rem + ${rem(m.y!)})`, width: rem(m.w!), zIndex: m.z ?? 0,
});

function Piece({ l, m, no }: { l: Livre; m: Souvenir; no: number }) {
  const toile = (e: React.MouseEvent) => e.currentTarget.querySelector<HTMLCanvasElement>('canvas[data-vie]');
  const entre = (e: React.MouseEvent) => {
    const c = toile(e), cadre = e.currentTarget;
    if (!c || l.pris || l.prise) return;
    void l.encre.anime(c, c.dataset.gravure).then((t) => { if (t && !cadre.matches(':hover')) t.stop!(); });
    if (c.dataset.gravure && m.k === 'moment') void l.encre.image(tirage(c.dataset.gravure, 1e4));
  };
  return (
    <button
      type="button" className="lum" data-id={m.id} aria-label={titre(m, 60)}
      style={{ ...place(m), visibility: l.porte === m.id ? 'hidden' : undefined }}
      onClick={() => { if (!l.prise && !l.etire) void l.va({ k: 'ouvert', id: m.id, f: 0 }); }}
      onPointerDown={(e) => prendre(l, m, e)}
      onMouseEnter={entre}
      onMouseLeave={(e) => l.encre.de(toile(e))?.stop?.()}
    >
      <span className={dessus(m, l.carnet.souvenirs) ? 'colle pose' : 'colle'} aria-hidden="true" />
      <span className="papier" aria-hidden="true" />
      <Dedans l={l} m={m} no={no} />
      <Filet />
    </button>
  );
}

function Dedans({ l, m, no }: { l: Livre; m: Souvenir; no: number }) {
  switch (m.k) {
    case 'moment': {
      const g = l.image(m, m.w!);
      return (
        <>
          <Planche id={m.id} {...g} h={rem(m.w! * g.r)}><span className="coin" onPointerDown={(e) => etirer(l, m, e)} onClick={(e) => e.stopPropagation()} /></Planche>
          <span className="leg planche imp"><span className="sc">Fig.</span> {no}. {propre(titre(m, 60))}</span>
        </>
      );
    }
    case 'citation':
      return (
        <>
          <span className="imp" style={{ display: 'block', position: 'relative' }}>
            {extraitCitation(m).map((t, i) => <span key={i} className="leg vers" style={/^\s/.test(t) ? { paddingLeft: '3.4rem' } : undefined}>{propre(t.trim())}</span>)}
          </span>
          {m.auteur && <span className="signe imp">{m.auteur.toLocaleUpperCase('fr')}</span>}
        </>
      );
    case 'idee':
      return (
        <>
          {m.orn === 'filet'
            ? <span style={{ display: 'block', position: 'relative', height: '2.2rem' }}><span className="filet" style={{ left: 'calc(50% - 3rem)', right: 'calc(50% - 3rem)', top: '.7rem', bottom: 'auto' }} /></span>
            : <span style={{ display: 'block', width: '12.4rem', margin: '0 auto 1rem' }}><Planche id={m.id} src={adresse('encrier-s')} alt="" h="11.26rem" /></span>}
          <span className="leg idee imp" style={{ position: 'relative' }}>{propre(extrait(m))}</span>
        </>
      );
    case 'note':
      return (
        <span data-rot={m.rot ?? 0} style={{ display: 'block', position: 'relative', paddingLeft: '4.4rem', minHeight: '3.9rem', transform: `rotate(${m.rot ?? 0}deg)` }}>
          <img src={timbreDuCiel(m.ciel)} alt="" draggable={false} style={{ position: 'absolute', left: '-.2rem', top: '.1rem', width: '3.9rem', height: '3.9rem' }} />
          <span className="main leg billet">{extrait(m)}</span>
        </span>
      );
    case 'histoire': {
      const vue = large(m), i = imageHistoire(m), t = extrait(m);
      const texte = (
        <span className={t.length < 70 ? 'imp court' : 'imp'} style={{ display: 'block', flex: 1, minWidth: 0, position: 'relative' }}>
          <span style={{ display: 'block', fontSize: '1.25rem', letterSpacing: '.26em', textIndent: '.26em' }}>{chapitre(0)}</span>
          <span className="leg recit">{propre(titre(m, 60))}</span>
          <span className="debut">{propre(t)}</span>
        </span>
      );
      if (!vue) return texte;
      return (
        <span style={{ display: 'flex', position: 'relative', alignItems: 'center', gap: '2.6rem' }}>
          <span style={{ flex: 'none', width: rem(i.w) }}><Planche id={m.id} {...l.image(m, i.w)} h={rem(i.h)} /></span>
          {texte}
        </span>
      );
    }
  }
}
