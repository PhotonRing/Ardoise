// Sujet : formules aux noms de propriétés d'objet (\constructor, \__proto__, \toString, \hasOwnProperty, \valueOf). Dans une ligne
// de bloc texte, une cellule, un fait, un titre et un bloc formule, en lecture puis en édition : chaque formule est rendue, la
// commande inconnue en texte rouge, sans erreur ni exécution, le document inchangé. Les mêmes noms sans barre oblique partent
// chacun en image dans Copier pour Office (formules[mode][source] lisait Object.prototype).
// Origine : pentest du 2026-12-05 (sonde zz-pentest-collage.mjs), spec robustesse-pentest, ticket 07 (sujet 4).
import { jusqua } from './outils/attente.mjs';

const NOMS = ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf'];
const TEX = NOMS.map((n) => '\\' + n);
// commandes inconnues : rendues en mtext.f-err ; \__proto__ se lit \_ puis des indices (nom d'une commande : lettres, ou un seul autre caractère)
const INCONNUES = TEX.filter((t) => t !== '\\__proto__');
const AUTRES = ['\\begin{constructor}x\\end{constructor}', '\\left\\constructor x \\right\\toString', '\\constructor{__x(1)}'];
const F = (s) => '<span class="formule">' + s + '</span>';
const TOUTES = TEX.concat(AUTRES).map(F).join(' ');
const DOC = { title: 'Formules piégées', pages: [{ id: 'p1', title: 'Accueil', blocks: [
  { id: 'h2', type: 'h2', html: 'Titre ' + F('\\toString') },
  { id: 'tx', type: 'texte', lignes: [{ html: 'Ligne ' + TOUTES }] },
  { id: 'tb', type: 'table', rows: [['Nom', 'Valeur'], ['a', TEX.map(F).join(' ')]] },
  { id: 'fa', type: 'facts', items: [{ k: 'Clé', v: TEX.map(F).join(' ') }] },
  { id: 'fb', type: 'formule', tex: '\\constructor' },
  { id: 'nu', type: 'p', html: 'Sans barre ' + NOMS.map(F).join(' ') + ' fin' },
] }] };
// formules affichées dans la page, dans l'ordre du document (les blocs n'ont pas de cadre en lecture) : source et textes rouges
const RENDU = `[...document.querySelectorAll('#app math')].filter((m) => m.getClientRects().length)
  .map((m) => ({ src: (m.querySelector('annotation') || {}).textContent, err: [...m.querySelectorAll('mtext.f-err')].map((x) => x.textContent) }))`;
const ATTENDU = ['\\toString'].concat(TEX, AUTRES, TEX, TEX, ['\\constructor'], NOMS);
const SOURCES = `JSON.stringify(window.ardoise.doc.pages[0].blocks)`;

export const nom = 'formules piégées';
export default async function ({ ecran, charger, cdp, evalue, mesure, echec }) {
  await ecran(1000, false);
  await charger();
  await cdp('Browser.grantPermissions', { permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] });
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true });
  await evalue(`(() => { window.__hits = []; window.__x = (i) => window.__hits.push(i); window.__err = [];
    addEventListener('error', (e) => window.__err.push(String(e.message))); addEventListener('unhandledrejection', (e) => window.__err.push(String(e.reason && e.reason.stack || e.reason))); return true; })()`);
  if (!(await evalue(`window.ardoise.load(${JSON.stringify(DOC)})`))) throw new Error('document refusé');
  const avant = await evalue(SOURCES);
  const enEdition = () => evalue('document.documentElement.classList.contains("is-edit")');
  const basculer = async (edition) => {
    for (const type of ['rawKeyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, modifiers: 2, key: 'e', code: 'KeyE', windowsVirtualKeyCode: 69 });
    if (!(await jusqua(evalue, `document.documentElement.classList.contains("is-edit") === ${edition}`))) throw new Error('le mode ' + (edition ? 'édition' : 'lecture') + ' ne s\'ouvre pas');
  };
  if (await enEdition()) await basculer(false);

  const verifier = async (mode) => {
    mesure();
    const r = await jusqua(evalue, `(() => { const r = ${RENDU}; return r.length >= ${ATTENDU.length} && r; })()`);
    const vus = (r || await evalue(RENDU)).map((f) => f.src);
    if (JSON.stringify(vus) !== JSON.stringify(ATTENDU)) { echec(`${mode} : formules rendues ${JSON.stringify(vus)} au lieu de ${JSON.stringify(ATTENDU)}`); return; }
    r.forEach((f) => {
      if (INCONNUES.includes(f.src) && JSON.stringify(f.err) !== JSON.stringify([f.src])) echec(`${mode} : ${f.src} rendue ${JSON.stringify(f.err)} au lieu du texte rouge ${f.src}`);
      if ((f.src === '\\__proto__' || NOMS.includes(f.src)) && f.err.length) echec(`${mode} : ${f.src} en erreur ${JSON.stringify(f.err)}`);
    });
  };
  await verifier('lecture');
  await basculer(true);
  await verifier('édition');
  if ((await evalue(SOURCES)) !== avant) echec('le document a changé : ' + (await evalue(SOURCES)).slice(0, 400));

  // Copier pour Office des formules sans barre oblique : une image par formule, de vraie source et de vraie taille
  mesure();
  await evalue('navigator.clipboard.writeText("vide").then(() => true)');
  await evalue(`(() => { const t = document.querySelector('.toast'); if (t) t.remove(); const b = document.querySelector('.blk[data-id="nu"] [data-act="menu-bloc"]'); b.scrollIntoView({ block: 'center' }); b.click(); return true; })()`);
  const p = await jusqua(evalue, `(() => { const x = [...document.querySelectorAll('.menu-bloc .mi')].find((m) => m.textContent.includes('Copier pour Office')); if (!x) return null; const r = x.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!p) echec('« Copier pour Office » absent du menu ⋯ du paragraphe');
  else {
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 });
    const html = await jusqua(evalue, `(async () => { for (const i of await navigator.clipboard.read()) if (i.types.includes('text/html')) return (await i.getType('text/html')).text(); return null; })()`, 15000);
    if (!html) echec('Copier pour Office : aucun HTML dans le presse-papier (' + await evalue('(document.querySelector(".toast") || {}).textContent || ""') + ')');
    else {
      const imgs = await evalue(`(() => { const d = new DOMParser().parseFromString(${JSON.stringify(html)}, 'text/html');
        return [...d.querySelectorAll('img')].map((i) => ({ alt: i.getAttribute('alt'), data: /^data:image\\/png;base64,/.test(i.getAttribute('src') || ''), l: +i.getAttribute('width'), h: +i.getAttribute('height') })); })()`);
      const alts = imgs.map((i) => i.alt);
      if (JSON.stringify(alts) !== JSON.stringify(NOMS)) echec('Copier pour Office : images des formules sans barre ' + JSON.stringify(alts) + ' au lieu de ' + JSON.stringify(NOMS));
      for (const i of imgs) if (!i.data || !(i.l > 0) || !(i.h > 0)) echec('Copier pour Office : image de ' + i.alt + ' sans PNG ou sans taille ' + JSON.stringify(i));
    }
  }
  const err = await evalue('window.__err'); if (err.length) echec('erreurs dans la page : ' + [...new Set(err)].join(' | ').slice(0, 600));
  for (const h of [...new Set(await evalue('window.__hits'))]) echec('exécution de la charge ' + h);
}
