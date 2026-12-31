import { memo, useEffect, useRef } from 'react';
import { rem } from '../outils';
import { chapitre, lignes, propre, titre } from '../textes';
import type { Chapitre } from '../types';
import { Cadre, Mot, Planche } from './Cadre';
import { Flot } from './Flot';
import { COLONNES, Modifier, type Page } from './Ouvert';
import { bords } from './Texte';

const SUITE = 'et ensuite…';

/** Ce qui est écrit dans la page, un paragraphe par ligne. */
const lire = (e: HTMLElement) => [...e.children].map((p) => (p as HTMLElement).innerText.replace(/\u00a0([:»?!;])/g, ' $1').replace(/«\u00a0/g, '« ').trimEnd()).join('\n').replace(/\n+$/, '');

function paragraphe(t = '') {
  const p = document.createElement('p');
  if (t) p.textContent = propre(t); else p.append(document.createElement('br'));
  return p;
}

/** Après chaque lettre : une seule invitation, tout à la fin, et la grande lettre bien calée. */
function range(e: HTMLElement, finir: boolean) {
  for (const n of [...e.childNodes]) if (n.nodeType === 3 || (n as Element).tagName !== 'P') { const p = paragraphe(n.textContent ?? ''); n.replaceWith(p); }
  if (!e.children.length) e.append(paragraphe());
  if (finir && e.lastElementChild!.textContent) e.append(paragraphe());
  const vide = e.children.length === 1 && !e.textContent ? 'Il était une fois…' : SUITE;
  [...e.children].forEach((p, i, T) => {
    const q = p as HTMLElement;
    if (i === T.length - 1 && !q.textContent) q.dataset.vide = vide; else delete q.dataset.vide;
  });
  const debut = e.firstElementChild!.textContent!.trim();
  e.classList.toggle('lettrine', debut.length > 110);
  const b = bords(debut[0] ?? 'I');
  e.style.setProperty('--lg', b.g);
  e.style.setProperty('--ld', b.d);
}

/** On écrit directement dans le livre. React n'y touche plus une fois posé : le curseur et « annuler » restent à qui écrit. */
const Ecrit = memo(function Ecrit({ c, change }: { c: Chapitre; change: (c: Chapitre, fini: boolean) => void }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const e = el.current!, L = lignes(c.b);
    e.replaceChildren(...(c.b ? L.map(paragraphe) : [paragraphe()]));
    range(e, true);
    e.dispatchEvent(new CustomEvent('mesure', { bubbles: true }));
  }, []);
  const saisie = () => { const e = el.current!; range(e, false); c.b = lire(e); change(c, false); e.parentElement?.dispatchEvent(new CustomEvent('mesure')); };
  return (
    <div
      ref={el} className="ecrit" contentEditable suppressContentEditableWarning spellCheck={false} role="textbox" aria-multiline="true" aria-label="L’histoire"
      onFocus={() => document.execCommand('defaultParagraphSeparator', false, 'p')}
      onInput={saisie}
      onBeforeInput={(e) => { if ((e.nativeEvent as InputEvent).inputType?.startsWith('format')) e.preventDefault(); }}
      onPaste={(e) => { const t = e.clipboardData.getData('text/plain'); if (!t && e.clipboardData.files.length) return; e.preventDefault(); e.stopPropagation(); ecrire(t); }}
      onDrop={(e) => { const t = e.dataTransfer.getData('text/plain'); if (t) { e.preventDefault(); ecrire(t); } }}
      onBlur={() => { range(el.current!, true); change(c, true); el.current!.parentElement?.dispatchEvent(new CustomEvent('mesure')); }}
    />
  );
}, () => true);

/** Le texte collé garde ses paragraphes, et rien d'autre. */
function ecrire(t: string) {
  t.replace(/\r/g, '').split(/\n+/).forEach((l, i) => {
    if (i) document.execCommand('insertParagraph');
    if (l) document.execCommand('insertText', false, propre(l));
  });
}

/** Une histoire : des chapitres, qui se lisent comme un livre, et qu'on continue où l'on veut. */
export function Histoire({ l, vue, m }: Page) {
  const chap = (m.chap ??= [{ t: '', b: '' }]), g0 = l.image(m, 38), h = Math.min(27.6, 38 * g0.r), w = h / g0.r;
  const minuteur = useRef(0), ici = useRef(vue);
  ici.current = vue;
  const sauve = () => { clearTimeout(minuteur.current); minuteur.current = 0; m.nf = l.feuillets.get(m.id) ?? 1; l.sauve(m); };
  const change = useRef((_c: Chapitre, fini: boolean) => {
    clearTimeout(minuteur.current);
    if (fini) sauve(); else minuteur.current = window.setTimeout(sauve, 700);
  }).current;

  // Le curseur passe sur la page suivante ? Le livre se tourne tout seul.
  useEffect(() => {
    const suit = () => {
      const e = l.cote[l.state.ici]?.querySelector<HTMLElement>('.flot'), a = document.activeElement;
      if (!e || !a || !e.contains(a) || l.vue !== ici.current) return;
      const s = getSelection();
      let r: DOMRect | undefined;
      if (a.tagName === 'INPUT') r = a.getBoundingClientRect();
      else if (s?.rangeCount) {
        const q = document.createRange();
        q.setStart(s.focusNode!, s.focusOffset);
        r = q.getClientRects()[0] ?? (s.focusNode!.nodeType === 1 ? (s.focusNode as Element) : s.focusNode!.parentElement!).getClientRects()[0];
      }
      if (!r) return;
      const c = getComputedStyle(e), P = parseFloat(c.columnWidth) + parseFloat(c.columnGap);
      const f = Math.max(0, Math.floor((r.left - e.getBoundingClientRect().left + 2) / P / 2));
      if (f !== ici.current.f) void l.va({ ...ici.current, f, ecrire: false });
    };
    document.addEventListener('selectionchange', suit);
    return () => {
      document.removeEventListener('selectionchange', suit);
      if (minuteur.current) sauve();
    };
  }, []);

  const n = l.feuillets.get(m.id) ?? 1, nom = propre(titre(m, 60));
  const nouveau = () => {
    if (chap.at(-1)!.b || chap.length === 1) chap.push({ t: '', b: '' });
    void l.garde(m).then(() => {
      const e = l.cote[l.state.ici]?.querySelector<HTMLElement>(`[data-chap="${chap.length - 1}"] input`);
      const f = (l.feuillets.get(m.id) ?? 1) - 1;
      void l.va({ ...ici.current, f, ecrire: false }).then(() => e?.focus({ preventScroll: true }));
    });
  };
  const nomme = (c: Chapitre, t: string) => { if (c.t !== t.trim()) { c.t = t.trim(); sauve(); } };
  return (
    <Cadre l={l} vue={vue} gauche="HISTOIRES" droite={nom.toLocaleUpperCase('fr')} basD={vue.f === 0 && <Modifier l={l} m={m} />} basG={vue.f === n - 1 && <Mot classe="cap imp centre" onClick={nouveau}>NOUVEAU CHAPITRE</Mot>}>
      <Flot l={l} id={m.id} f={vue.f} col={COLONNES} depart="gauche" classe="texte">
        <div className="illustre">
          <span className="revient" style={{ display: 'block', width: rem(w), margin: '0 auto' }}><Planche id={m.id} {...l.image(m, w)} h={rem(h)} /></span>
          <p className="chap imp monte" style={{ marginTop: '1.2rem', animationDelay: '1s' }}>{chapitre(0)}</p>
          <h1 className="nom-histoire imp monte" style={{ animationDelay: '1s' }}>{nom}</h1>
        </div>
        <Ecrit c={chap[0]} change={change} />
        {chap.slice(1).map((c, i) => (
          <div key={i} data-chap={i + 1} style={{ display: 'contents' }}>
            <div className="nouveau-chap">
              <p className="chap imp">{chapitre(i + 1)}</p>
              <input defaultValue={c.t} placeholder="un titre" aria-label="Titre du chapitre" spellCheck={false} autoComplete="off" onFocus={() => document.dispatchEvent(new Event('selectionchange'))} onBlur={(e) => nomme(c, e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); (e.currentTarget.closest('[data-chap]')!.querySelector('.ecrit') as HTMLElement).focus(); } }} />
            </div>
            <Ecrit c={c} change={change} />
          </div>
        ))}
      </Flot>
    </Cadre>
  );
}

/** Le curseur tout au bout, prêt à continuer. */
export function auBout(el: Element) {
  const e = [...el.querySelectorAll<HTMLElement>('.ecrit')].at(-1);
  if (!e) return;
  e.focus({ preventScroll: true });
  const s = getSelection(), r = document.createRange();
  r.selectNodeContents(e.lastElementChild ?? e);
  r.collapse(e.lastElementChild?.textContent ? false : true);
  s?.removeAllRanges();
  s?.addRange(r);
}
