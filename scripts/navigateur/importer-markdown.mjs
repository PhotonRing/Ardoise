// Sujet : importer du Markdown. L'entrée n'existe qu'en édition ; la fenêtre refuse un texte vide, lit un fichier .md
// (BOM et fins de ligne Windows), avertit avant de remplacer une page qui a du contenu, remplace la page courante seulement
// (en-tête et pied de page gardés), assainit le HTML, et Ctrl+Z défait l'import d'un coup. Origine : spec pages-et-fichiers, élément 35.
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const DOC = { v: 5, id: 'doc-md', title: 'Import', tags: { projet: { c: 3 } }, pages: [
  { id: 'p1', title: 'Accueil', blocks: [{ id: 'h1', type: 'header', eyebrow: 'Surtitre', title: 'Accueil', lede: '' }, { id: 'x1', type: 'p', html: 'Texte existant' }, { id: 'f1', type: 'footer', html: 'Pied gardé' }] },
  { id: 'p2', title: 'Vide', blocks: [{ id: 'h2', type: 'header', eyebrow: '', title: 'Vide', lede: '' }, { id: 'v1', type: 'p', html: '' }] },
  { id: 'p3', title: '', blocks: [{ id: 'h3', type: 'header', eyebrow: '', title: 'Suivi de projet', lede: '' }, { id: 's9', type: 'h2', html: 'Étapes clés' }] },
] };
// vocabulaire d'Obsidian (ticket 05) : propriétés, #tag, [[…]], image locale et image intégrée sans réseau (data:)
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
const OBSIDIAN = '---\ntags: [projet, nouveau]\nauteur: Ana\n---\nSuite de #Projet, voir [[suivi de projet#etapes cles]].\n\n![](capture.png)\n\n![Point](' + PNG + ')';
const NOTE = readFileSync(new URL('../fixtures/markdown/note-obsidian.md', import.meta.url), 'utf8') +
  '\nPiège <b onclick="window.piege=1">gras</b><script>window.piege=2<\/script> <img src=x onerror="window.piege=3">\n';

export const nom = 'importer du Markdown';
export default async function ({ ecran, cdp, evalue, attendre, dialogues, visibles, mesure, echec }) {
  const dir = mkdtempSync(join(tmpdir(), 'ardoise-md-'));
  try {
    const source = readFileSync(new URL('../../dist/ardoise.html', import.meta.url), 'utf8');
    const balise = '<script id="ardoise-doc" type="application/json">{}</script>';
    if (!source.includes(balise)) throw new Error('document embarqué introuvable dans dist/ardoise.html');
    const fichier = join(dir, 'import.html'), note = join(dir, 'note.md');
    writeFileSync(fichier, source.replace(balise, balise.replace('{}', JSON.stringify(DOC).replace(/<\//g, '<\\/'))));
    writeFileSync(note, '﻿' + NOTE.replace(/\n/g, '\r\n'));
    await ecran(1000, false);
    await cdp('Emulation.setFocusEmulationEnabled', { enabled: true });
    await cdp('Page.navigate', { url: 'file://' + fichier });
    for (let i = 0; i < 100 && !(await evalue('document.readyState === "complete" && !!document.querySelector("#app .b-header")')); i++) await attendre(50);
    const touche = async (k, modifiers = 2, code = 'Key' + k.toUpperCase(), vk = k.toUpperCase().charCodeAt(0)) => {
      for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, modifiers, key: k, code, windowsVirtualKeyCode: vk });
      await attendre(150);
    };
    const clic = async (sel) => { const ok = await evalue(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`); await attendre(120); return ok; };
    const ouvrir = async () => { await clic('[data-ui="file"]'); if (!(await clic('[data-f="md-import"]'))) echec('entrée « Importer du Markdown… » absente du menu Fichier'); };
    const fenetre = '.modal-bg [role=dialog][aria-label="Importer du Markdown"]';
    const texte = (sel) => evalue(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e ? e.textContent : null; })()`);

    // lecture : ni bouton Fichier, ni entrée dans le menu de lecture
    mesure();
    await clic('[data-ui="vmenu"]');
    if (await evalue('!!document.querySelector(\'[data-ui="file"], [data-f="md-import"]\')')) echec('lecture : l\'import Markdown est proposé');
    await touche('Escape', 0, 'Escape', 27);

    await touche('e');   // Ctrl+E : édition
    for (let i = 0; i < 40 && !(await evalue('!!document.querySelector(".fld[data-b=x1]")')); i++) await attendre(50);

    // texte vide : erreur dans la fenêtre, qui reste ouverte, page intacte
    mesure();
    await ouvrir();
    if (!(await evalue(`!!document.querySelector('${fenetre}')`))) echec('la fenêtre ne s\'ouvre pas');
    await evalue(`document.querySelector('${fenetre} textarea').value = '  \\n '`);
    await clic(fenetre + ' [data-m="2"]');
    if (!(await texte('#mderr'))) echec('texte vide : pas de message d\'erreur');
    if (!(await evalue(`!!document.querySelector('${fenetre}')`))) echec('texte vide : la fenêtre s\'est fermée');

    // fichier .md (BOM, \r\n) injecté dans le champ de fichier : il remplit la zone de texte
    mesure();
    const { root } = (await cdp('DOM.getDocument', { depth: -1, pierce: true })).result;
    const { nodeId } = (await cdp('DOM.querySelector', { nodeId: root.nodeId, selector: fenetre + ' input[type=file]' })).result;
    await cdp('DOM.setFileInputFiles', { nodeId, files: [note] });
    for (let i = 0; i < 40 && !(await evalue(`document.querySelector('${fenetre} textarea').value.length > 10`)); i++) await attendre(50);
    const zone = await evalue(`document.querySelector('${fenetre} textarea').value`);
    if (!zone.startsWith('# Réunion de lancement\n')) echec('fichier : zone de texte ' + JSON.stringify(zone.slice(0, 40)));
    if (await texte('#mderr')) echec('fichier : l\'erreur précédente reste affichée');

    // page avec du contenu : avertissement, puis la page est remplacée, en-tête (titre) et pied de page gardés
    mesure();
    const nd = dialogues.length;
    await clic(fenetre + ' [data-m="2"]');
    await attendre(200);
    if (dialogues.length !== nd + 1 || dialogues[nd].type !== 'confirm' || !/Accueil/.test(dialogues[nd].message)) echec('pas d\'avertissement avant de remplacer la page : ' + JSON.stringify(dialogues.slice(nd)));
    if (await evalue(`!!document.querySelector('${fenetre}')`)) echec('import : la fenêtre reste ouverte');
    const vu = await evalue(`(() => { const a = document.querySelector('#app'); return {
      titre: a.querySelector('.b-header [data-k="title"]').textContent, surtitre: a.querySelector('.b-header [data-k="eyebrow"]').textContent,
      h2: [...a.querySelectorAll('h2')].map((e) => e.textContent), h3: [...a.querySelectorAll('h3')].map((e) => e.textContent),
      lignes: [...a.querySelectorAll('.texte > .lg[data-g]')].map((e) => e.dataset.g + (e.dataset.n || '') + ':' + (e.dataset.lv || 0)),
      cases: [...a.querySelectorAll('.texte > .lg[data-g=case]')].map((e) => e.hasAttribute('data-done')), listes: a.querySelectorAll('.list, ul.check, input[type=checkbox]').length,
      warn: (a.querySelector('.note.n-warn') || {}).innerHTML, info: a.querySelectorAll('.note.n-info').length, plie: !!a.querySelector('.fold-edit'),
      table: [...a.querySelectorAll('table th')].map((e) => e.textContent), lien: !!a.querySelector('table a[href="https://exemple.fr/devis"]'),
      code: (a.querySelector('.code textarea') || {}).value, sep: a.querySelectorAll('hr').length, pied: a.textContent.includes('Pied gardé'), ancien: a.textContent.includes('Texte existant'),
      piege: window.piege || 0, onclick: !!a.querySelector('[onclick], img, script'),
      enregistre: /onclick|<script|<img/.test(JSON.stringify(window.ardoise.doc.pages[0].blocks)) }; })()`);
    const attendu = { titre: 'Réunion de lancement', surtitre: 'Surtitre', h2: ['Ordre du jour'], h3: ['Tâches'], lignes: ['numero1:0', 'numero2:0', 'puce:1', 'puce:1', 'case:0', 'case:0', 'case:1', 'puce:0'], cases: [true, false, false], listes: 0,
      info: 1, plie: true, table: ['Poste', 'Montant'], lien: true, code: '# installation\nnpm install', sep: 1, pied: true, ancien: false, piege: 0, onclick: false, enregistre: false };
    for (const k in attendu) if (JSON.stringify(vu[k]) !== JSON.stringify(attendu[k])) echec(`import : ${k} = ${JSON.stringify(vu[k])} au lieu de ${JSON.stringify(attendu[k])}`);
    if (!/<b>Budget serré<\/b>/.test(vu.warn || '')) echec('import : titre de l\'encadré perdu : ' + vu.warn);

    // une seule étape « page importée du Markdown », défaite d'un Ctrl+Z
    mesure();
    const libelle = await evalue('document.querySelector(\'[data-ui="undo"]\').title');
    if (!/page importée du Markdown/.test(libelle)) echec('libellé d\'annulation « ' + libelle + ' »');
    await touche('z');
    const apres = await evalue('[document.querySelector("#app .b-header [data-k=title]").textContent, document.querySelector("#app").textContent.includes("Texte existant"), document.querySelectorAll("#app h2").length]');
    if (JSON.stringify(apres) !== JSON.stringify(['Accueil', true, 0])) echec('Ctrl+Z ne rend pas la page d\'avant : ' + JSON.stringify(apres));

    // page vide : pas d'avertissement, seule la page courante change ; sans titre #, l'en-tête garde son titre
    mesure();
    await touche('PageDown', 1, 'PageDown', 34);
    await ouvrir();
    // liste mêlée (puces, numéro, case cochée avec pastille) : un seul bloc texte, une ligne par élément, assainie et colorée
    await evalue(`document.querySelector('${fenetre} textarea').value = '## Section\\n\\n- a\\n  1. b\\n- [x] c #projet'`);
    const nv = dialogues.length;
    await clic(fenetre + ' [data-m="2"]');
    if (dialogues.length !== nv) echec('page vide : avertissement inutile');
    const p2 = await evalue('[document.querySelector("#app .b-header [data-k=title]").textContent, [...document.querySelectorAll("#app h2")].map((e) => e.textContent), window.ardoise.doc.pages[1].blocks.map((b) => b.type)]');
    if (JSON.stringify(p2) !== JSON.stringify(['Vide', ['Section'], ['header', 'h2', 'texte']])) echec('page vide : ' + JSON.stringify(p2));
    const mele = await visibles('#app .texte > .lg', 'return (x.dataset.g || "") + (x.dataset.n || "") + ":" + (x.dataset.lv || 0) + (x.hasAttribute("data-done") ? "✓" : "") + ":" + x.textContent.trim()');
    if (JSON.stringify(mele) !== JSON.stringify(['puce:0:a', 'numero1:1:b', 'case:0✓:c projet'])) echec('liste mêlée à l\'écran : ' + JSON.stringify(mele));
    const ligneCase = await evalue('window.ardoise.doc.pages[1].blocks[2].lignes[2]');
    // la couleur du registre est posée au rendu, jamais enregistrée (15-pastilles.js) : une pastille enregistrée avec pa-N garderait cette couleur
    if (!/class="pill"/.test((ligneCase || {}).html) || /pa-\d/.test(ligneCase.html) || ligneCase.genre !== 'case' || ligneCase.done !== true) echec('liste mêlée enregistrée : ' + JSON.stringify(ligneCase));
    const pastilleCase = await visibles('#app .texte .lg .pill', 'return x.textContent + ":" + /\\bpa-3\\b/.test(x.className)');
    if (JSON.stringify(pastilleCase) !== JSON.stringify(['projet:true'])) echec('pastille importée à l\'écran, couleur du registre : ' + JSON.stringify(pastilleCase));
    await touche('PageUp', 1, 'PageUp', 33);
    if (!(await evalue('document.querySelector("#app").textContent.includes("Texte existant")'))) echec('l\'import a touché une autre page que la page courante');

    // Obsidian (page 2, qui a maintenant du contenu) : fiche juste après l'en-tête, pastilles à la couleur connue, lien suivi,
    // image locale à remettre (légende), image intégrée, message qui compte les images à remettre, un seul Ctrl+Z
    mesure();
    await touche('PageDown', 1, 'PageDown', 34);
    await ouvrir();
    await evalue(`document.querySelector('${fenetre} textarea').value = ${JSON.stringify(OBSIDIAN)}`);
    await clic(fenetre + ' [data-m="2"]');
    for (let i = 0; i < 60 && (await evalue(`!!document.querySelector('${fenetre}')`)); i++) await attendre(50);
    if (await evalue(`!!document.querySelector('${fenetre}')`)) echec('Obsidian : la fenêtre reste ouverte : ' + (await texte('#mdetat')) + ' ' + (await texte('#mderr')));
    const ob = await evalue(`(() => { const a = document.querySelector('#app'), bl = window.ardoise.doc.pages[1].blocks; return {
      types: bl.map((b) => b.type), faits: [...a.querySelectorAll('dl.facts dt')].map((e) => e.textContent),
      fiche: [...a.querySelectorAll('dl.facts dd .pill')].map((e) => e.textContent + ':' + /\\bpa-3\\b/.test(e.className)),
      pastille: [...a.querySelectorAll('.texte .pill')].map((e) => e.textContent + ':' + /\\bpa-3\\b/.test(e.className)),
      lien: (a.querySelector('a[href="#pg-p3/s9"]') || {}).textContent, legende: (a.querySelector('.img-new figcaption') || {}).textContent,
      integree: /^data:image\\//.test(bl[4].src), message: (document.querySelector('#ui .toast') || {}).textContent }; })()`);
    const vuOb = { types: ['header', 'facts', 'texte', 'image', 'image'], faits: ['tags', 'auteur'], fiche: ['projet:true', 'nouveau:false'], pastille: ['Projet:true'],
      lien: 'suivi de projet › etapes cles', legende: 'capture.png', integree: true, message: '4 blocs importés · 1 image à remettre' };
    for (const k in vuOb) if (JSON.stringify(ob[k]) !== JSON.stringify(vuOb[k])) echec(`Obsidian : ${k} = ${JSON.stringify(ob[k])} au lieu de ${JSON.stringify(vuOb[k])}`);
    await evalue(`document.querySelector('#app a[href="#pg-p3/s9"]').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }))`);
    await attendre(200);
    if ((await evalue('document.querySelector("#app .b-header [data-k=title]").textContent')) !== 'Suivi de projet') echec('Obsidian : Ctrl+clic sur le lien n\'ouvre pas la page liée');
    await touche('PageUp', 1, 'PageUp', 33);
    await touche('z');
    const avant = await evalue('window.ardoise.doc.pages[1].blocks.map((b) => b.type).join(",")');
    if (avant !== 'header,h2,texte') echec('Obsidian : un Ctrl+Z ne défait pas tout l\'import : ' + avant);

    // formules (lot 9, ticket 07), sur la page « Vide » (courante) : $…$ en formule rendue, \$ et prix restent du texte, paragraphe $$…$$ sur plusieurs lignes → bloc formule
    mesure();
    await ouvrir();
    await evalue(`document.querySelector('${fenetre} textarea').value = ${JSON.stringify('Aire $x^2$, coût \\$5, prix 5 $ et 10 $.\n\n$$\n\\frac{a}{b}\n- 1\n$$\n\nFin')}`);
    await clic(fenetre + ' [data-m="2"]');
    for (let i = 0; i < 60 && (await evalue(`!!document.querySelector('${fenetre}')`)); i++) await attendre(50);
    const fo = await evalue(`(() => { const bl = window.ardoise.doc.pages[window.ardoise.doc.cur].blocks; return {
      types: bl.map((b) => b.type), tex: (bl.find((b) => b.type === 'formule') || {}).tex, html: (bl.find((b) => b.type === 'texte') || { lignes: [{}] }).lignes[0].html }; })()`);
    const vuFo = { types: ['header', 'texte', 'formule', 'texte'], tex: '\\frac{a}{b}\n- 1', html: 'Aire <span class="formule">x^2</span>, coût $5, prix 5 $ et 10 $.' };
    for (const k in vuFo) if (JSON.stringify(fo[k]) !== JSON.stringify(vuFo[k])) echec(`formules : ${k} = ${JSON.stringify(fo[k])} au lieu de ${JSON.stringify(vuFo[k])}`);
    const ecranFo = await visibles('#app .texte .lg span.formule math, #app .formule-bloc .formule-apercu math', 'return x.querySelector("annotation").textContent');
    if (JSON.stringify(ecranFo) !== JSON.stringify(['x^2', '\\frac{a}{b}\n- 1'])) echec('formules à l\'écran : ' + JSON.stringify(ecranFo));
    const texteFo = await evalue('document.querySelector("#app .texte .lg").textContent');
    if (!/coût \$5, prix 5 \$ et 10 \$\./.test(texteFo)) echec('formules : texte autour à l\'écran ' + JSON.stringify(texteFo));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
