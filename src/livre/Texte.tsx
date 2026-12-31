import { toile } from '../outils';
import { mots, paragraphes } from '../textes';

let regle: CanvasRenderingContext2D | undefined;

/** La grande lettre s'aligne sur son encre, pas sur le vide autour d'elle. */
export function bords(lettre: string) {
  regle ??= toile(1, 1).getContext('2d')!;
  regle.font = "200px 'Old Standard TT', Didot, Georgia, serif";
  const m = regle.measureText(lettre);
  return { g: `${(m.actualBoundingBoxLeft / 200).toFixed(3)}em`, d: `${((m.actualBoundingBoxRight - m.width) / 200 + 0.062).toFixed(3)}em` };
}

/** La largeur d'une ligne imprimée à 1 rem, en rem. */
export function largeurLigne(texte: string, style = 'italic') {
  regle ??= toile(1, 1).getContext('2d')!;
  regle.font = `${style} 100px 'Old Standard TT', Didot, Georgia, serif`;
  return regle.measureText(texte).width / 100;
}

/** Des paragraphes dont les mots reviennent l'un après l'autre. La première lettre est grande quand le texte est assez long. */
export function Paragraphes({ texte, d0, pas, lettrine }: { texte: string; d0: number; pas: number; lettrine: boolean }) {
  let k = 0;
  return paragraphes(texte).map((t, i) => {
    let m = mots(t), l = '';
    if (!i && lettrine && m.length) {
      const n = /^[«"“'’\s\u00a0(—–-]*./u.exec(m[0])![0].length;
      l = m[0].slice(0, n);
      m = [m[0].slice(n), ...m.slice(1)];
    }
    const b = l ? bords(l) : null;
    return (
      <p key={i} className={i ? '' : 'premier'}>
        {l && b && <span className="initiale m" style={{ animationDelay: `${d0}s`, marginLeft: b.g, marginRight: b.d }}>{l}</span>}
        {m.map((w, j) => (w ? <span key={j} className={!i && !j && lettrine ? 'sc m' : 'm'} style={{ animationDelay: `${(d0 + k++ * pas).toFixed(2)}s` }}>{w} </span> : null))}
      </p>
    );
  });
}

/** Une ligne dont les mots reviennent. */
export function Mots({ texte, d0, pas }: { texte: string; d0: number; pas: number }) {
  return mots(texte).map((w, i) => <span key={i} className="m" style={{ animationDelay: `${(d0 + i * pas).toFixed(2)}s` }}>{w} </span>);
}

/** « 1er juin » : les deux petites lettres montent, comme dans un livre. */
export function Jour({ t }: { t: string }) {
  const m = /^(.*?\b1)er\b(.*)$/s.exec(t);
  return m ? <>{m[1]}<sup>er</sup>{m[2]}</> : t;
}
