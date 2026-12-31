import '@fontsource/old-standard-tt/latin-400.css';
import '@fontsource/old-standard-tt/latin-400-italic.css';
import '@fontsource/old-standard-tt/latin-ext-400.css';
import '@fontsource/old-standard-tt/latin-ext-400-italic.css';
import '@fontsource/homemade-apple/latin-400.css';

/** Rien ne se montre avant que les lettres soient là : tout se mesure avec elles. */
export const polices = () => Promise.all(['400 20px "Old Standard TT"', 'italic 400 20px "Old Standard TT"', '400 20px "Homemade Apple"'].map((p) => document.fonts.load(p, 'Aéœ’'))).catch(() => undefined);

/** L'apostrophe droite des claviers devient celle des livres. */
export function apostrophes() {
  document.addEventListener('beforeinput', (e) => {
    if (e.data !== "'" || e.inputType !== 'insertText') return;
    e.preventDefault();
    document.execCommand('insertText', false, '’');
  });
}
