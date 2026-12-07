// Sujet : import JSON piégé. Un document d'un bloc de chaque type, dont chaque chaîne (hors type, v et identifiants) porte la
// charge de la variante html de la sonde, est importé par Fichier → Importer du JSON. En lecture comme en édition, rien ne
// s'exécute, la page n'a aucun attribut dangereux et chaque identifiant suit le motif sûr.
// Origine : pentest du 2026-12-05 (zz-pentest-fuzz.mjs, variante html sans les identifiants), spec robustesse-pentest, ticket 08 (sujet 2).
import { jusqua } from './outils/attente.mjs';
import { GUET, SURVOL, DANGERS, IDS } from './outils/charges-pentest.mjs';

const BLOCS = [
  { id: 'hd', type: 'header', title: 'Accueil', eyebrow: 'Sur', lede: 'Chapeau' },
  { id: 'h2', type: 'h2', html: 'Section' },
  { id: 'h3', type: 'h3', html: 'Sous-section' },
  { id: 'ck', type: 'check', items: [{ html: 'case', done: true }] },
  { id: 'st', type: 'subtitle', html: 'Sous-titre' },
  { id: 'sp', type: 'step', num: '1', title: 'Étape' },
  { id: 'tx', type: 'texte', lignes: [{ html: 'Texte <span class="pill">urgent</span>' }] },
  { id: 'li', type: 'list', items: [{ html: 'un' }] },
  { id: 'sm', type: 'summary', title: 'Sommaire' },
  { id: 'nt', type: 'note', variant: 'warn', html: 'Encadré' },
  { id: 'fa', type: 'facts', items: [{ k: 'Clé', v: 'valeur' }] },
  { id: 'cd', type: 'cards', cards: [{ title: 'Carte', text: 'texte', checks: [{ html: 'c', done: false }] }] },
  { id: 'dt', type: 'details', title: 'Dépliable', html: 'dedans', open: true },
  { id: 'gr', type: 'group', title: 'Groupe', folded: false, blocks: [{ id: 'ge', type: 'texte', lignes: [{ html: 'enfant' }] }] },
  { id: 'dm', type: 'diamond', title: 'Diamant', adversaire: 'A', capacite: 'C', infrastructure: 'I', victime: 'V' },
  { id: 'tb', type: 'table', rows: [['Pays', 'Valeur'], ['FR', '1']] },
  { id: 'mp', type: 'map', markers: [{ lat: 1, lon: 2, label: 'Port', color: 'accent' }], choro: { src: { b: 'tb', k: 0, v: 1 } } },
  { id: 'tl', type: 'timeline', items: [{ date: '2024', title: 'Jalon', text: 'suite', color: 'accent' }] },
  { id: 'im', type: 'image', src: '', caption: 'Légende', alt: 'texte' },
  { id: 'co', type: 'code', variant: 'js', name: 'f', code: 'x' },
  { id: 'fo', type: 'formule', tex: 'x^2' },
  { id: 'dv', type: 'divider' },
  { id: 'kb', type: 'kanban', cols: [{ id: 'k1', title: 'À faire', cards: [{ id: 'c1', title: 'Un', dep: ['c2'] }, { id: 'c2', title: 'Deux' }] }, { id: 'k2', title: 'Fait', cards: [] }] },
  { id: 'q1', type: 'query', src: 'check', scope: 'doc', view: 'count', cards: [{ id: 'qc', label: 'Cochées', total: 'all', filtres: [{ id: 'qf', prop: 'state', vals: ['done'] }] }] },
  { id: 'q2', type: 'query', src: 'kanban', scope: 'doc', view: 'table' },
  { id: 'ft', type: 'footer', html: 'Pied' },
];
// variante html : chaque chaîne suivie d'une charge numérotée ; type, v et identifiants intacts
const OU = {}; let n = 0;
const muter = (x, chemin) => {
  if (typeof x === 'string') { OU[++n] = chemin; return x + '"\'><img src=x onerror=__x(' + n + ')>'; }
  if (Array.isArray(x)) return x.map((v, i) => muter(v, chemin + '[' + i + ']'));
  if (x && typeof x === 'object') { const o = {}; for (const k in x) o[k] = ['type', 'v', 'id'].includes(k) ? x[k] : muter(x[k], chemin + '.' + k); return o; }
  return x;
};
const PIEGE = { title: muter('Import piégé', 'title'), pages: [{ id: 'p1', title: muter('Accueil', 'page.title'), blocks: BLOCS.map((b) => muter(b, b.id)) }] };
const EDITION = 'document.documentElement.classList.contains("is-edit")';

export const nom = 'import JSON piégé';
export default async function ({ ecran, charger, cdp, evalue, mesure, echec }) {
  await ecran(1000, false);
  await charger();
  await evalue(GUET);
  if (!(await evalue(`window.ardoise.load(${JSON.stringify({ title: 'Avant', pages: [{ id: 'p1', title: 'Accueil', blocks: [{ id: 'a', type: 'texte', lignes: [{ html: 'avant' }] }] }] })})`))) throw new Error('document refusé');
  const basculer = async (edition) => {
    for (const type of ['rawKeyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, modifiers: 2, key: 'e', code: 'KeyE', windowsVirtualKeyCode: 69 });
    if (!(await jusqua(evalue, (edition ? '' : '!') + EDITION))) throw new Error('le mode ' + (edition ? 'édition' : 'lecture') + ' ne s\'ouvre pas');
  };
  if (!(await evalue(EDITION))) await basculer(true);

  // Fichier → Importer du JSON…, le document piégé dans la fenêtre, Importer
  mesure();
  if (!(await jusqua(evalue, '!!document.querySelector(\'[data-ui="file"]\')'))) throw new Error('bouton Fichier absent en édition');
  await evalue('document.querySelector(\'[data-ui="file"]\').click(), true');
  if (!(await jusqua(evalue, '!!document.querySelector(\'[data-f="json-import"]\')'))) throw new Error('entrée « Importer du JSON » absente du menu Fichier');
  await evalue('document.querySelector(\'[data-f="json-import"]\').click(), true');
  if (!(await jusqua(evalue, '!!document.querySelector(".modal-bg textarea")'))) throw new Error('fenêtre d\'import absente');
  await evalue(`(() => { document.querySelector('.modal-bg textarea').value = ${JSON.stringify(JSON.stringify(PIEGE))};
    [...document.querySelectorAll('.modal-bg button')].find((b) => b.textContent.trim() === 'Importer').click(); return true; })()`);
  if (!(await jusqua(evalue, `window.ardoise.doc.pages[0].blocks.length === ${BLOCS.length} && !document.querySelector('.modal-bg textarea')`))) {
    echec('import refusé : ' + await evalue('(document.querySelector("#jerr") || {}).textContent || window.ardoise.doc.pages[0].blocks.length + " blocs"')); return;
  }
  const ids = await evalue(IDS); if (ids.length) echec('identifiants hors du motif après l\'import : ' + ids.join(' | ').slice(0, 200));

  for (const vue of ['édition', 'lecture', 'édition, après la lecture']) {
    if (vue !== 'édition') await basculer(vue !== 'lecture');
    if (!(await jusqua(evalue, 'document.getElementById("app").textContent.includes("Pied")'))) echec(vue + ' : le document importé n\'est pas rendu');
    mesure();
    await evalue(SURVOL);
    for (const d of await evalue(DANGERS)) echec(`${vue}, DOM : ${d}`);
  }
  await jusqua(evalue, 'window.__hits.length > 0', 500);   // une image piégée lève onerror après son essai de chargement
  const err = await evalue('window.__err'); if (err.length) echec('erreurs dans la page : ' + [...new Set(err)].join(' | ').slice(0, 600));
  for (const h of [...new Set(await evalue('window.__hits'))]) echec('exécution de la charge ' + h + ' posée en ' + OU[h]);
}
