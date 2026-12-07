// Sujet : import Markdown piégé. Le texte Markdown de la sonde du pentest (charges 101 à 118 : liens javascript:, liens wiki,
// images, étiquette, bloc de code, tableau, encadré, case, formules) est importé par Fichier → Importer du Markdown, en
// édition. En édition comme en lecture, rien ne s'exécute, la page n'a aucun attribut dangereux, et aucun lien javascript:
// ne survit, ni dans la page ni dans le document. Origine : pentest du 2026-12-05 (zz-pentest-collage.mjs, MD), ticket 08 (sujet 3).
import { jusqua } from './outils/attente.mjs';
import { MD, GUET, SURVOL, DANGERS, HORS_LISTE } from './outils/charges-pentest.mjs';

const EDITION = 'document.documentElement.classList.contains("is-edit")';
const FENETRE = '.modal-bg [role=dialog][aria-label="Importer du Markdown"]';
// chaînes des blocs de la page, avec leur chemin
const CHAINES = `(() => { const out = []; const voir = (x, c) => { if (typeof x === 'string') out.push([c, x]); else if (x && typeof x === 'object') for (const k in x) voir(x[k], c + '.' + k); };
  voir(window.ardoise.doc.pages[0].blocks, 'blocs'); return out; })()`;

export const nom = 'import Markdown piégé';
export default async function ({ ecran, charger, cdp, evalue, dialogues, mesure, echec }) {
  await ecran(1000, false);
  await charger();
  await evalue(GUET);
  if (!(await evalue(`window.ardoise.load(${JSON.stringify({ title: 'Avant', pages: [{ id: 'p1', title: 'Accueil', blocks: [{ id: 'a', type: 'texte', lignes: [{ html: 'avant' }] }] }] })})`))) throw new Error('document refusé');
  const basculer = async (edition) => {
    for (const type of ['rawKeyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, modifiers: 2, key: 'e', code: 'KeyE', windowsVirtualKeyCode: 69 });
    if (!(await jusqua(evalue, (edition ? '' : '!') + EDITION))) throw new Error('le mode ' + (edition ? 'édition' : 'lecture') + ' ne s\'ouvre pas');
  };
  if (!(await evalue(EDITION))) await basculer(true);

  // Fichier → Importer du Markdown…, le texte de la sonde, Importer ; la page n'est pas vide : confirmation acceptée
  mesure();
  if (!(await jusqua(evalue, '!!document.querySelector(\'[data-ui="file"]\')'))) throw new Error('bouton Fichier absent en édition');
  await evalue('document.querySelector(\'[data-ui="file"]\').click(), true');
  if (!(await jusqua(evalue, '!!document.querySelector(\'[data-f="md-import"]\')'))) throw new Error('entrée « Importer du Markdown » absente du menu Fichier');
  await evalue('document.querySelector(\'[data-f="md-import"]\').click(), true');
  if (!(await jusqua(evalue, `!!document.querySelector('${FENETRE} textarea')`))) throw new Error('fenêtre d\'import absente');
  const nd = dialogues.length;
  await evalue(`(() => { document.querySelector('${FENETRE} textarea').value = ${JSON.stringify(MD)}; document.querySelector('${FENETRE} [data-m="2"]').click(); return true; })()`);
  if (!(await jusqua(evalue, `!document.querySelector('${FENETRE}') && document.getElementById('app').textContent.includes('corps')`))) {
    echec('import refusé : ' + await evalue('(document.querySelector("#mderr") || {}).textContent || ""')); return;
  }
  if (dialogues.length !== nd + 1 || dialogues[nd].type !== 'confirm') echec('pas de confirmation avant de remplacer la page : ' + JSON.stringify(dialogues.slice(nd)));

  // document : aucun lien ni aucune image en javascript:, ni en champ ni dans un HTML stocké (relevé de la liste blanche, liens seuls)
  mesure();
  for (const [chemin, s] of await evalue(CHAINES)) {
    if (/^(src|href)$/.test(chemin.split('.').pop()) && /^\s*javascript:/i.test(s)) echec(`document, ${chemin} en javascript: : ${s.slice(0, 60)}`);
    if (/^blocs\.\d+\.type$|\.(code|tex|variant|src|alt|name)$/.test(chemin)) continue;   // texte brut, ou valeur d'une liste fermée
    const ecarts = (await evalue(`${HORS_LISTE}(${JSON.stringify(s)})`)).filter((e) => /javascript/i.test(e));
    if (ecarts.length) echec(`document, ${chemin} garde un lien javascript: : ${ecarts.join(', ')}`);
  }
  for (const vue of ['édition', 'lecture', 'édition, après la lecture']) {
    if (vue !== 'édition') await basculer(vue !== 'lecture');
    if (!(await jusqua(evalue, 'document.getElementById("app").textContent.includes("corps")'))) echec(vue + ' : le document importé n\'est pas rendu');
    mesure();
    await evalue(SURVOL);
    for (const d of await evalue(DANGERS)) echec(`${vue}, DOM : ${d}`);
  }
  await jusqua(evalue, 'window.__hits.length > 0', 500);   // une image piégée lève onerror après son essai de chargement
  const err = await evalue('window.__err'); if (err.length) echec('erreurs dans la page : ' + [...new Set(err)].join(' | ').slice(0, 600));
  for (const h of [...new Set(await evalue('window.__hits'))]) echec('exécution de la charge ' + h);
}
