import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { garderImage } from '../encre/photo';
import { adresse, GRAVURES, ORNEMENTS, PLANCHES } from '../gravures';
import { nouvelId, rem } from '../outils';
import { borner, posee } from '../place';
import { cielDe, jour, jourEtHeure } from '../textes';
import type { Brouillon, Genre, Souvenir, Vue } from '../types';
import { Cadre, Filet, Mot, Planche } from './Cadre';
import type { Livre } from './Livre';

const GENRES: [Genre, string][] = [['moment', 'un moment'], ['citation', 'une citation'], ['histoire', 'une histoire'], ['idee', 'une idée']];
const ICI: Record<Genre, string> = { moment: 'Ce jour-là…', histoire: 'Il était une fois…', citation: 'La phrase', idee: 'Et si…', note: '…' };

const vierge = (): Brouillon => ({ k: 'moment', t: '', d: '', s: '', b: '', auteur: '', source: '', img: `ciel-${cielDe(new Date())}` });
const depuis = (m: Souvenir): Brouillon => ({ k: m.k, t: m.t, d: m.d ?? '', s: m.s ?? '', b: m.b, auteur: m.auteur ?? '', source: m.source ?? '', img: m.img ?? 'ciel-nuit', photo: m.photo });
const rempli = (v: Brouillon) => !!(v.t.trim() || v.s.trim() || v.b.trim() || v.auteur.trim() || v.source.trim() || v.photo);

/** Une page à écrire, ou à reprendre. Ce qu'on y met attend sagement qu'on revienne, même le livre fermé. */
export function Neuf({ l, vue }: { l: Livre; vue: Extract<Vue, { k: 'neuf' }> }) {
  const m = vue.id ? l.trouve(vue.id) : undefined, cle = vue.id ?? 'neuf';
  const [v, pose] = useState<Brouillon>(() => l.attente[cle] ?? (m ? depuis(m) : vierge()));
  const [etat, dit] = useState<'' | 'attend' | 'rate'>('');
  const [planche, feuillette] = useState(() => Math.max(0, PLANCHES.findIndex((p) => p.includes(v.img))));
  const formulaire = useRef<HTMLFormElement>(null), dernier = useRef(v), fini = useRef(false), minuteur = useRef(0);
  dernier.current = v;

  const enHistoire = v.k === 'histoire', avecImage = v.k === 'moment' || enHistoire, reprise = !!m && m.k === 'histoire';
  const change = (c: Partial<Brouillon>) => pose((q) => ({ ...q, ...c }));

  // Rien ne se perd : ce qui est écrit ici est gardé au fur et à mesure.
  const garde = () => { if (!fini.current) l.brouillon(cle, rempli(dernier.current) && (!m || JSON.stringify(dernier.current) !== JSON.stringify(depuis(m))) ? dernier.current : null); };
  useEffect(() => { clearTimeout(minuteur.current); minuteur.current = window.setTimeout(garde, 600); }, [v]);
  useEffect(() => {
    l.finit = garde;
    return () => { clearTimeout(minuteur.current); garde(); if (l.finit === garde) l.finit = null; };
  }, []);

  const recoit = async (f: File) => {
    if (dernier.current.k !== 'moment' && dernier.current.k !== 'histoire') change({ k: 'moment' });
    dit('attend');
    const photo = await garderImage(l.fond, f).catch(() => null);
    dit(photo ? '' : 'rate');
    if (photo) change({ photo });
  };
  useEffect(() => {
    l.recoit = (f) => void recoit(f);
    if (l.imageEnAttente) { const f = l.imageEnAttente; l.imageEnAttente = null; void recoit(f); }
    return () => { l.recoit = null; };
  }, []);

  // L'encre dessine l'image qu'on vient de choisir.
  const premiere = useRef(true);
  useLayoutEffect(() => {
    if (premiere.current) { premiere.current = false; return; }
    const e = formulaire.current?.querySelector('[data-image]');
    if (e) { l.encre.apaise(e, true); l.encre.encrer(e, 60, 1700, 150); l.encre.repos(e); }
  }, [v.img, v.photo?.id, avecImage]);

  const texte = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => { const z = texte.current; if (z) { z.style.height = ''; if (v.k === 'citation') z.style.height = `${z.scrollHeight}px`; } }, [v.b, v.k]);

  const garder = () => {
    if (l.pris || etat === 'attend') return;
    const p = { t: v.t.trim(), b: v.b.replace(/\s+$/, ''), s: v.s.trim().replace(/^ça sentait\s*/i, '') };
    if (!p.t && !p.b.trim() && !(v.k === 'moment' && (p.s || v.photo)) && !reprise) { formulaire.current?.querySelector<HTMLElement>('[data-premier]')?.focus(); return; }
    const s: Souvenir = {
      ...(m ?? { id: nouvelId(), quand: new Date().toISOString() }), k: v.k, t: v.k === 'moment' || enHistoire ? p.t : '', b: enHistoire ? '' : p.b,
      d: v.d.trim() || undefined, s: (v.k === 'moment' && p.s) || undefined,
      auteur: (v.k === 'citation' && v.auteur.trim()) || undefined, source: (v.k === 'citation' && v.source.trim()) || undefined,
      img: avecImage && !v.photo ? v.img : undefined, photo: avecImage ? v.photo : undefined,
    };
    if (enHistoire) s.chap = m?.chap ?? [{ t: '', b: p.b }]; else delete s.chap;
    if (s.k === 'note') s.ciel ??= cielDe(s.quand);
    if (s.k === 'idee') s.orn ??= 'filet';
    fini.current = true;
    l.brouillon(cle, null);
    if (!m) {
      if (enHistoire) void l.poseHistoire(s); else void l.posePage(s);
      return;
    }
    for (const k of Object.keys(m) as (keyof Souvenir)[]) if (!(k in s) || s[k] === undefined) delete m[k];
    for (const [k, x] of Object.entries(s)) if (x !== undefined) Object.assign(m, { [k]: x });
    if (posee(m)) Object.assign(m, borner(m, m.p, m.x, m.y, m.w));
    void l.garde(m);
    void l.va({ k: 'ouvert', id: m.id, f: 0 });
  };

  const touche = (e: React.KeyboardEvent<HTMLFormElement>) => {
    if (e.key !== 'Enter') return;
    if (e.ctrlKey) { e.preventDefault(); garder(); return; }
    const c = e.target as HTMLInputElement;
    if (c.tagName !== 'INPUT' || c.type === 'file') return;
    // Entrée passe à la ligne suivante, comme sur du papier.
    e.preventDefault();
    const L = [...e.currentTarget.querySelectorAll<HTMLElement>('input:not([type=file]),textarea')];
    L[L.indexOf(c) + 1]?.focus();
  };

  const g0 = l.image(v, 40), h = Math.min(44, 47 * g0.r), w = h / g0.r, g = l.image(v, w);
  const o = v.k === 'citation' ? { src: adresse('plume'), w: 40, h: 40 * ORNEMENTS.plume } : { src: adresse('encrier'), w: 38, h: 38 * ORNEMENTS.encrier };
  const grand = v.k === 'citation' || v.k === 'idee' || v.k === 'note', quand = m ? new Date(m.quand) : new Date();
  const tete = m ? 'REPRENDRE LA PAGE' : 'NOUVELLE PAGE', genres = m?.k === 'note' ? [['note', 'une note'] as [Genre, string], ...GENRES] : GENRES;
  const champ = { spellCheck: false, autoComplete: 'off' } as const;
  return (
    <form ref={formulaire} onSubmit={(e) => { e.preventDefault(); garder(); }} onKeyDown={touche}>
      <Cadre
        l={l} vue={vue} gauche={tete} droite={tete}
        basG={m && <Mot classe="cap imp centre" onClick={() => { fini.current = true; l.arrache(m); }}>ARRACHER LA PAGE</Mot>}
        basD={<Mot classe="cap imp centre" onClick={garder}>GARDER</Mot>}
      >
        <div className="page g">
          {avecImage ? (
            <>
              <div data-image style={{ left: rem(40.2 - w / 2), top: rem(8.4 + (44 - h) / 2), width: rem(w), height: rem(h) }}><Planche id="neuf" {...g} h="100%" /></div>
              <div className="timbres">
                {PLANCHES[planche].map((k) => (
                  <button key={k} type="button" className="r choix" aria-pressed={!v.photo && v.img === k} onClick={() => { dit(''); change({ img: k, photo: undefined }); }}>
                    <img src={adresse(GRAVURES[k].timbre)} alt="" draggable={false} />
                    <span className="mot">{GRAVURES[k].nom}<Filet /></span>
                  </button>
                ))}
              </div>
              {planche > 0 && <button type="button" className="tourne choix" aria-label="Images précédentes" style={{ left: '4.2rem' }} onClick={() => feuillette(planche - 1)}><span className="fleche inverse" /></button>}
              {planche < PLANCHES.length - 1 && <button type="button" className="tourne choix" aria-label="Images suivantes" style={{ left: '71.4rem' }} onClick={() => feuillette(planche + 1)}><span className="fleche" /></button>}
              <label className="r sienne">
                <input className="photo" type="file" accept="image/*,.heic,.heif" onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (f) void recoit(f); }} />
                <span className="mot">{etat === 'attend' ? 'un instant…' : etat === 'rate' ? 'cette image ne s’ouvre pas, une autre ?' : v.photo ? 'une autre image' : 'ou une image à toi'}<Filet /></span>
              </label>
            </>
          ) : <img src={o.src} alt="" className="monte" draggable={false} style={{ left: rem(40.2 - o.w / 2), top: rem(34 - o.h / 2), width: rem(o.w), height: rem(o.h) }} />}
        </div>
        <div className="page d">
          <div className="champs">
            {!reprise && (
              <div className="genres">
                {genres.map(([k, n]) => <button key={k} type="button" className="r choix" aria-pressed={v.k === k} onClick={() => { change(k === 'histoire' && !v.photo && v.img.startsWith('ciel-') && !m ? { k, img: 'chemin' } : { k }); if (k === 'histoire' && !v.photo && !m) feuillette(2); }}><span className="mot">{n}<Filet /></span></button>)}
              </div>
            )}
            {avecImage && <input data-premier className="titre" aria-label="Titre" placeholder="Un titre" value={v.t} onChange={(e) => change({ t: e.target.value })} {...champ} />}
            <input className="quand" aria-label="Quand" placeholder={v.k === 'note' ? jourEtHeure(quand) : jour(quand)} value={v.d} onChange={(e) => change({ d: e.target.value })} {...champ} />
            {v.k === 'moment' && <label className="sentait"><span>Ça sentait</span><input placeholder="la pluie, le café…" value={v.s} onChange={(e) => change({ s: e.target.value })} {...champ} /></label>}
            {!reprise && <textarea ref={texte} data-defile data-premier={avecImage ? undefined : ''} rows={1} aria-label="Texte" className={v.k === 'note' ? 'main' : ''} placeholder={ICI[v.k]} value={v.b} onChange={(e) => change({ b: e.target.value })} spellCheck={false}
              style={{ flex: v.k === 'citation' ? 'none' : '1 1 0', fontSize: v.k === 'note' ? '2.6rem' : grand ? '3rem' : '2.2rem', fontStyle: v.k === 'citation' ? 'italic' : undefined, lineHeight: v.k === 'note' ? 1.75 : undefined }} />}
            {v.k === 'citation' && <input className="qui" aria-label="Qui l’a dit" placeholder="Qui l’a dit ?" value={v.auteur} onChange={(e) => change({ auteur: e.target.value })} {...champ} />}
            {v.k === 'citation' && <input className="ou" aria-label="Où" placeholder="dans quel livre, quel film ?" value={v.source} onChange={(e) => change({ source: e.target.value })} {...champ} />}
          </div>
        </div>
      </Cadre>
    </form>
  );
}
