import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { court } from '../textes';
import { unite } from '../outils';
import type { Livre } from './Livre';

export interface Colonnes { gauche: number; droite: number; largeur: number; haut: number; hauteur: number }

/** Les premiers mots qui se lisent à partir de cette abscisse. */
function premiersMots(el: Element, x0: number): string {
  const g = document.createRange(), t = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (t.nextNode()) {
    const n = t.currentNode as Text;
    if (!n.data.trim()) continue;
    g.selectNodeContents(n);
    const rs = [...g.getClientRects()];
    if (!rs.length || Math.max(...rs.map((r) => r.left)) < x0) continue;
    // Le texte commence avant et finit après : on cherche la lettre où il passe la page.
    let a = 0, b = n.data.length - 1;
    while (a < b) {
      const m = (a + b) >> 1;
      g.setStart(n, m);
      g.setEnd(n, m + 1);
      const r = g.getClientRects()[0];
      if (r && r.left >= x0) b = m; else a = m + 1;
    }
    // Quelques mots, dans le même paragraphe : ils peuvent être chacun à part.
    const p = n.parentElement!.closest('p,h1,h2,div');
    let s = n.data.slice(a);
    while (s.trim().split(/\s+/).length < 5 && t.nextNode() && p?.contains(t.currentNode)) s += (t.currentNode as Text).data;
    return court(s.trim().split(/\s+/).slice(0, 4).join(' '), 22);
  }
  return '';
}

/** Un texte qui coule de page en page, comme dans un livre : des colonnes, dont on ne voit que deux à la fois. */
export function Flot({ l, id, f, col, depart, classe = '', surPages, children }: {
  l: Livre; id: string; f: number; col: Colonnes; depart: 'gauche' | 'droite'; classe?: string; surPages?: (n: number) => void; children: ReactNode;
}) {
  const el = useRef<HTMLDivElement>(null);
  const periode = `(50vw + ${col.droite - col.gauche}rem)`;
  const mesure = () => {
    const e = el.current;
    if (!e) return;
    const s = getComputedStyle(e), P = parseFloat(s.columnWidth) + parseFloat(s.columnGap);
    const c = Math.max(1, Math.round((e.scrollWidth + parseFloat(s.columnGap)) / P));
    const n = depart === 'gauche' ? Math.ceil(c / 2) : 1 + Math.ceil((c - 1) / 2);
    const x = e.getBoundingClientRect().left;
    let change = (l.feuillets.get(id) ?? 1) !== n;
    for (let i = 0; i < n - 1; i++) {
      const k = `${id} ${i}`, m = premiersMots(e, x + (depart === 'gauche' ? 2 * (i + 1) : 2 * i + 1) * P - 0.6 * unite());
      if (l.reclames.get(k) !== m) { l.reclames.set(k, m); change = true; }
    }
    l.feuillets.set(id, n);
    if (change) { surPages?.(n); void l.redessine(); }
  };
  useLayoutEffect(mesure);
  useLayoutEffect(() => {
    const e = el.current!;
    e.addEventListener('mesure', mesure);
    return () => e.removeEventListener('mesure', mesure);
  });
  return (
    <div
      ref={el} className={`flot ${classe}`} data-depart={depart}
      style={{
        left: depart === 'gauche' ? `calc(25vw - 39rem + ${col.gauche}rem - ${2 * f} * ${periode})` : `calc(75vw - 39rem + ${col.droite}rem - ${2 * f} * ${periode})`,
        top: `calc(50vh - 41rem + ${col.haut}rem)`,
        width: depart === 'gauche' ? `calc(${periode} + ${col.largeur}rem)` : `${col.largeur}rem`,
        height: `${col.hauteur}rem`,
        columnWidth: `${col.largeur}rem`,
        columnGap: `calc(${periode} - ${col.largeur}rem)`,
      }}
    >
      {children}
    </div>
  );
}
