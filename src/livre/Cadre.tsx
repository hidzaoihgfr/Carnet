import type { ReactNode } from 'react';
import type { Vue } from '../types';
import type { Livre } from './Livre';

export const Filet = () => <span className="filet" aria-hidden="true" />;

export function Mot({ classe = '', children, ...reste }: { classe?: string; children: ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className={`r ${classe}`} {...reste}>
      <span className="mot">{children}<Filet /></span>
    </button>
  );
}

/** Ce qui entoure toute double page : les numéros, les titres courants, et en bas d'où l'on vient et ce qui suit. */
export function Cadre({ l, vue, gauche, droite, numero = true, basG, basD, children }: {
  l: Livre; vue: Vue; gauche?: ReactNode; droite?: ReactNode; numero?: boolean; basG?: ReactNode; basD?: ReactNode; children?: ReactNode;
}) {
  const { retour, suite } = l.liens(vue), f = numero ? l.folio(vue) : 0;
  const tete = (t: ReactNode) => (typeof t === 'string' ? <span className="tete imp">{t}</span> : t);
  return (
    <>
      <div className="page g">
        {numero && <span className="folio imp">{f}</span>}
        {tete(gauche)}
      </div>
      <div className="page d">
        {tete(droite)}
        {numero && <span className="folio imp">{f + 1}</span>}
      </div>
      {children}
      <div className="page g">
        {basG}
        {retour && <Mot classe="imp retour" onClick={() => void l.va(retour.vue)}>{retour.texte}</Mot>}
      </div>
      <div className="page d">
        {basD}
        {suite && <Mot classe="imp reclame" onClick={() => void l.va(suite.vue)}>{suite.texte}</Mot>}
      </div>
    </>
  );
}

/** Une image et ses deux toiles : l'encre qui revient, et ce qui bouge. */
export function Planche({ id, src, alt, gravure, vie, h, children }: { id: string; src: string; alt: string; gravure?: string; vie?: string; h: string; children?: ReactNode }) {
  return (
    <span className="pl" style={{ height: h }}>
      <img className="encre" src={src} alt={alt} draggable={false} onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} />
      <canvas data-encre={id} data-gravure={gravure} />
      <canvas data-vie={vie ?? ''} data-gravure={gravure} />
      {children}
    </span>
  );
}
