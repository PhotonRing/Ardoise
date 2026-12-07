// Sujet : échappement à l'enregistrement. Un texte avec </script>, U+2028 et U+2029 (bloc code, et titre de l'en-tête d'où
// vient le titre du document) ressort intact après enregistrement et réouverture du fichier, sans exécution ; le fichier
// chiffré n'a ni contenu dans #app ni titre en clair, et se rouvre intact avec son mot de passe.
// Origine : pentest du 2026-12-05 (rapport, « Enregistrement »), spec robustesse-pentest, ticket 07 (sujet 5).
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { jusqua } from './outils/attente.mjs';

const PIEGE = 'a</script><script>__x(1)</script>\u2028b\u2029c<!--d';
const SECRET = 'secret-7f3q';
const DOC = { title: 'Doc ' + PIEGE, pages: [{ id: 'p1', title: 'Accueil', blocks: [
  { id: 'hd', type: 'header', title: 'Titre ' + SECRET + ' ' + PIEGE, lede: '' },
  { id: 'cd', type: 'code', name: 'piege', code: SECRET + ' ' + PIEGE },
] }] };
const MDP = 'phrase de passe longue';
const CHAMPS = `(() => { const d = window.ardoise.doc, b = (id) => d.pages[0].blocks.find((x) => x.id === id) || {};
  return { entete: b('hd').title, code: b('cd').code }; })()`;
// témoin d'exécution et erreurs, posés à chaque ouverture de page
const GUET = `(() => { window.__hits = []; window.__x = (i) => window.__hits.push(i); window.__err = [];
  addEventListener('error', (e) => window.__err.push(String(e.message))); addEventListener('unhandledrejection', (e) => window.__err.push(String(e.reason && e.reason.stack || e.reason))); return true; })()`;

export const nom = 'échappement à l\'enregistrement';
export default async function ({ ecran, charger, cdp, evalue, mesure, echec }) {
  const dir = mkdtempSync(join(tmpdir(), 'ardoise-enreg-'));
  let guet = null;   // témoin posé avant les scripts de la page, retiré à la fin pour les sujets suivants
  // Ctrl+S sans sélecteur de fichier : le fichier part en téléchargement, son contenu est relu au passage
  const enregistrer = async () => {
    await evalue(`(() => { window.showSaveFilePicker = undefined; window.__fichier = null; const o = URL.createObjectURL;
      URL.createObjectURL = (b) => { URL.createObjectURL = o; b.text().then((t) => { window.__fichier = t; }); return o.call(URL, b); };
      window.ardoise.save(); return true; })()`);
    const html = await jusqua(evalue, 'window.__fichier', 15000);
    if (!html) throw new Error('aucun fichier enregistré (' + await evalue('(document.querySelector(".toast") || {}).textContent || ""') + ')');
    return html;
  };
  const ouvrir = async (html, nomFichier) => {
    const f = join(dir, nomFichier); writeFileSync(f, html);
    if (!guet) guet = (await cdp('Page.addScriptToEvaluateOnNewDocument', { source: GUET })).result.identifier;
    await cdp('Page.navigate', { url: 'file://' + f });
  };
  const bilan = async (quand) => {
    const err = await evalue('window.__err'); if (err.length) echec(quand + ' : erreurs dans la page : ' + [...new Set(err)].join(' | ').slice(0, 600));
    for (const h of [...new Set(await evalue('window.__hits'))]) echec(quand + ' : exécution de la charge ' + h);
  };
  const attendu = { entete: DOC.pages[0].blocks[0].title, code: DOC.pages[0].blocks[1].code };
  try {
    await ecran(1000, false);
    await charger();
    if (!(await evalue(`window.ardoise.load(${JSON.stringify(DOC)})`))) throw new Error('document refusé');

    // fichier en clair : </script> et les séparateurs de ligne échappés dans #ardoise-doc, le texte intact à la réouverture
    mesure();
    const clair = await enregistrer();
    const json = (clair.match(/<script id="ardoise-doc" type="application\/json">([\s\S]*?)<\/script>/) || [])[1];
    if (json == null) echec('fichier en clair : document embarqué introuvable');
    else {
      if (/[\u2028\u2029]/.test(json)) echec('fichier en clair : U+2028 ou U+2029 littéral dans #ardoise-doc');
      if (json.includes('<')) echec('fichier en clair : « < » littéral dans #ardoise-doc');
    }
    await ouvrir(clair, 'clair.html');
    const relu = await jusqua(evalue, `window.ardoise && window.ardoise.doc && ${CHAMPS}`);
    if (JSON.stringify(relu) !== JSON.stringify(attendu)) echec('fichier en clair rouvert : ' + JSON.stringify(relu) + ' au lieu de ' + JSON.stringify(attendu));
    await bilan('fichier en clair rouvert');

    // fichier chiffré : Fichier → Protéger par mot de passe, contenu chiffré
    mesure();
    for (const type of ['rawKeyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, modifiers: 2, key: 'e', code: 'KeyE', windowsVirtualKeyCode: 69 });
    if (!(await jusqua(evalue, '!!document.querySelector(\'[data-ui="file"]\')'))) throw new Error('le bouton Fichier n\'apparaît pas en édition');
    await evalue('document.querySelector(\'[data-ui="file"]\').click(), true');
    if (!(await jusqua(evalue, '!!document.querySelector(\'[data-f="pw-set"]\')'))) throw new Error('entrée « Protéger par mot de passe » absente du menu Fichier');
    await evalue('document.querySelector(\'[data-f="pw-set"]\').click(), true');
    if (!(await jusqua(evalue, 'document.querySelectorAll("[data-pw]").length === 2'))) throw new Error('fenêtre du mot de passe absente');
    await evalue(`(() => { for (const i of document.querySelectorAll('[data-pw]')) i.value = ${JSON.stringify(MDP)}; const c = document.querySelector('[data-enc]'); c.checked = true;
      document.querySelector('.modal-bg .row .primary').click(); return true; })()`);
    if (!(await jusqua(evalue, '!!(window.ardoise.doc.lock && window.ardoise.doc.lock.enc)', 15000))) throw new Error('le document n\'est pas chiffré');
    const chiffre = await enregistrer();
    const titre = (chiffre.match(/<title>([\s\S]*?)<\/title>/) || [])[1];
    if (titre !== 'Document protégé') echec('fichier chiffré : titre ' + JSON.stringify(titre) + ' au lieu de « Document protégé »');
    if (chiffre.includes(SECRET)) echec('fichier chiffré : le texte du document apparaît en clair dans le fichier');
    await ouvrir(chiffre, 'chiffre.html');
    if (!(await jusqua(evalue, '!!document.querySelector("#app .lock-card input")'))) echec('fichier chiffré rouvert : pas d\'écran de mot de passe');
    if (await evalue(`document.title !== 'Document protégé' || document.getElementById('app').textContent.includes(${JSON.stringify(SECRET)})`)) echec('fichier chiffré rouvert : titre ou contenu en clair avant le mot de passe');
    await evalue(`(() => { const i = document.querySelector('#app .lock-card input'); i.value = ${JSON.stringify(MDP)}; document.querySelector('#app .lock-card button').click(); return true; })()`);
    const ouvert = await jusqua(evalue, `window.ardoise && window.ardoise.doc && ${CHAMPS}`, 15000);
    if (JSON.stringify(ouvert) !== JSON.stringify(attendu)) echec('fichier chiffré déverrouillé : ' + JSON.stringify(ouvert) + ' au lieu de ' + JSON.stringify(attendu));
    await bilan('fichier chiffré déverrouillé');
  } finally {
    if (guet) await cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier: guet });
    rmSync(dir, { recursive: true, force: true });
  }
}
