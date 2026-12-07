// Sujet : collage piégé. Les 17 HTML de la sonde du pentest sont collés dans une ligne de bloc texte, le surtitre de l'en-tête (une
// ligne riche), un titre de section, un champ riche de plusieurs lignes, une cellule et un champ simple. Le document ne garde que la liste blanche de
// walk ; en édition comme en lecture, la page n'a aucun on*, aucun javascript:, aucun style avec url(), et rien ne s'exécute.
// Origine : pentest du 2026-12-05 (zz-pentest-collage.mjs), spec robustesse-pentest, ticket 08 (sujet 1).
import { jusqua } from './outils/attente.mjs';
import { HTMLS, GUET, SURVOL, DANGERS, HORS_LISTE } from './outils/charges-pentest.mjs';

const DOC = { title: 'Collage piégé', pages: [{ id: 'p1', title: 'Accueil', blocks: [
  { id: 'hd', type: 'header', title: 'Titre', lede: 'Chapeau' },
  { id: 'tx', type: 'texte', lignes: [{ html: 'ligne' }] },
  { id: 's2', type: 'h2', html: 'Section' },
  { id: 'nt', type: 'note', html: 'encadré' },
  { id: 'tb', type: 'table', rows: [['Nom', 'Valeur'], ['a', 'b']] },
  { id: 'fa', type: 'facts', items: [{ k: 'Clé', v: 'valeur' }] },
] }] };
// cibles de la sonde : sélecteur de l'élément où l'on colle
const CIBLES = {
  'ligne de bloc texte': '#app .texte .lg',
  'une ligne riche (surtitre de l\'en-tête)': '#app .fld[data-rich]:not([data-ml]):not([data-cell]):not(.texte)',
  'titre de section': '#app .blk[data-id="s2"] .fld',
  'champ riche de plusieurs lignes': '#app .fld[data-rich][data-ml]:not(.texte)',
  'cellule': '#app .blk[data-id="tb"] .fld[data-cell]',
  'champ simple': '#app .fld:not([data-rich])',
};
const EDITION = 'document.documentElement.classList.contains("is-edit")';
// les 17 collages dans une cible, en fin de champ ; rend le bloc et la clé du champ visé, ou null. La cible est cherchée de
// nouveau avant chaque collage, dans son bloc : coller un tableau ajoute un bloc tableau et rend la page de nouveau
const COLLER = (sel) => `(() => { const premiere = document.querySelector(${JSON.stringify(sel)}); if (!premiere) return null;
  const blk = premiere.closest('.blk[data-id]').dataset.id, champ = { b: (premiere.closest('[data-b]') || {}).dataset?.b, k: (premiere.closest('[data-k]') || {}).dataset?.k };
  const dans = '.blk[data-id="' + blk + '"] ' + ${JSON.stringify(sel)}.replace(/^#app /, '');
  for (const html of ${JSON.stringify(HTMLS)}) {
    const cible = document.querySelector(dans); if (!cible) return Object.assign(champ, { perdu: html });
    const ed = cible.closest('[contenteditable=true]') || cible;
    ed.focus(); const s = getSelection(); s.selectAllChildren(cible); s.collapseToEnd();
    const dt = new DataTransfer(); dt.setData('text/html', html); dt.setData('text/plain', 'brut');
    cible.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); ed.dispatchEvent(new InputEvent('input', { bubbles: true }));
  }
  return champ; })()`;
// chaînes des blocs du document, avec leur chemin
const CHAINES = `(() => { const out = []; const voir = (x, c) => { if (typeof x === 'string') out.push([c, x]); else if (x && typeof x === 'object') for (const k in x) voir(x[k], c + '.' + k); };
  voir(window.ardoise.doc.pages[0].blocks, 'blocs'); return out; })()`;

export const nom = 'collage piégé';
export default async function ({ ecran, charger, cdp, evalue, mesure, echec }) {
  await ecran(1000, false);
  await charger();
  await evalue(GUET);
  if (!(await evalue(`window.ardoise.load(${JSON.stringify(DOC)})`))) throw new Error('document refusé');
  const basculer = async (edition) => {
    for (const type of ['rawKeyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, modifiers: 2, key: 'e', code: 'KeyE', windowsVirtualKeyCode: 69 });
    if (!(await jusqua(evalue, (edition ? '' : '!') + EDITION))) throw new Error('le mode ' + (edition ? 'édition' : 'lecture') + ' ne s\'ouvre pas');
  };
  if (!(await evalue(EDITION))) await basculer(true);
  if (!(await jusqua(evalue, `!!document.querySelector(${JSON.stringify(CIBLES['ligne de bloc texte'])})`))) throw new Error('le document n\'est pas rendu en édition');

  const vus = new Set();
  const releve = async (quand) => {
    await evalue(SURVOL);
    for (const d of await evalue(DANGERS)) if (!vus.has(quand + d)) { vus.add(quand + d); echec(`${quand}, DOM : ${d}`); }
  };
  for (const [quoi, sel] of Object.entries(CIBLES)) {
    mesure();
    const champ = await evalue(COLLER(sel));
    if (!champ) { echec(`cible « ${quoi} » absente (${sel})`); continue; }
    await releve(`collage dans ${quoi} (${champ.b}.${champ.k})`);
  }
  await evalue('document.activeElement && document.activeElement.blur(), true');

  // document : la liste blanche de walk, rien d'autre
  mesure();
  if (!(await jusqua(evalue, `${CHAINES}.some(([c, s]) => s.includes('t15'))`))) echec('le collage n\'est pas entré dans le document');
  for (const [chemin, s] of await evalue(CHAINES)) {
    const ecarts = await evalue(`${HORS_LISTE}(${JSON.stringify(s)})`);
    if (ecarts.length) echec(`document, ${chemin} hors de la liste blanche : ${ecarts.join(', ')}`);
  }
  // rendu depuis le document : lecture, puis retour en édition
  mesure();
  await basculer(false);
  await releve('lecture');
  await basculer(true);
  await releve('édition, après la lecture');
  await jusqua(evalue, 'window.__hits.length > 0', 500);   // une image piégée lève onerror après son essai de chargement
  const err = await evalue('window.__err'); if (err.length) echec('erreurs dans la page : ' + [...new Set(err)].join(' | ').slice(0, 600));
  for (const h of [...new Set(await evalue('window.__hits'))]) echec('exécution de la charge ' + h + ' : ' + HTMLS[h - 1]);
}
