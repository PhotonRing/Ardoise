// Sujet : bloc illisible (spec robustesse-pentest, A2 ; ticket 01). Dans une copie de dist/ardoise.html, un correctif injecté avant
// le démarrage fait lever le rendu, la facette office et les éléments de deux encadrés (l'un dans la page, l'autre dans un groupe
// repliable) et le montage d'une carte. En lecture puis en édition : cadre au libellé exact à leur place, voisins et autre carte
// affichés, barre réduite, erreur et identifiant dans la console ; données inchangées à l'enregistrement ; blocs omis de la page
// exportée (montage des cartes compris) et de Copier pour Office. T et MapKit sont privés à l'IIFE : d'où l'injection.
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { jusqua } from './outils/attente.mjs';

const LIBELLE = (l) => 'Ce bloc (' + l + ') n\'a pas pu s\'afficher : ses données sont gardées telles quelles.';
const CARTE = (id, label) => ({ id, type: 'map', height: 240, bg: 'vector', view: { lat: 48, lon: 2, z: 4 }, markers: [{ lat: 48.85, lon: 2.35, label, color: 'bad' }], zones: [], routes: [], list: true });
const DOC = { v: 6, id: 'doc-bloc-illisible', title: 'Illisible', pages: [
  { id: 'p1', title: 'Accueil', blocks: [
    { id: 'av', type: 'note', variant: 'info', html: 'Voisin avant' },
    { id: 'kc', type: 'note', variant: 'info', html: 'Encadré cassé' },
    { id: 'g1', type: 'group', title: 'Groupe', folded: false, blocks: [
      { id: 'gc', type: 'note', variant: 'info', html: 'Enfant cassé' },
      { id: 'gv', type: 'note', variant: 'info', html: 'Enfant voisin' }] },
    CARTE('mc', 'Carte cassée'),
    CARTE('mv', 'Carte voisine'),
    { id: 'ap', type: 'note', variant: 'info', html: 'Voisin après' },
  ] },
  { id: 'p2', title: 'Suite', blocks: [{ id: 'y1', type: 'note', variant: 'info', html: 'Autre page' }] },
] };
const CASSES = ['kc', 'gc', 'mc'];
const INJECTION = `
window.__erreurs = []; var __ce = console.error; console.error = function () { window.__erreurs.push(Array.prototype.map.call(arguments, String)); return __ce.apply(console, arguments); };
['rendu', 'office', 'elements'].forEach(function (n) { var f0 = T.note[n]; T.note[n] = function (b) { if (b.id === 'kc' || b.id === 'gc') throw new Error(n + ' forcé'); return f0.apply(this, arguments); }; });
MapKit = ardoiseMapKit(); var __mk = MapKit.mount; MapKit.mount = function (el) { if (el.dataset && el.dataset.mapid === 'mc') throw new Error('montage forcé'); return __mk.apply(this, arguments); };
`;
const GUET = `(() => { window.__export = null; const o = URL.createObjectURL, c = HTMLAnchorElement.prototype.click;
  URL.createObjectURL = (b) => { window.__blob = b; return o.call(URL, b); };
  HTMLAnchorElement.prototype.click = function () { if (this.download) { window.__blob.text().then((t) => { window.__export = t; }); return; } return c.call(this); }; return true; })()`;
const BASCULER = `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', ctrlKey: true, bubbles: true }))`;

export const nom = 'bloc illisible';
export default async function ({ ecran, cdp, evalue, visibles, mesure, echec }) {
  const attendu = (cas, ok, vu) => { mesure(); if (!ok) echec(cas + ' : ' + JSON.stringify(vu)); };
  const dir = mkdtempSync(join(tmpdir(), 'ardoise-illisible-'));
  try {
    const source = readFileSync(new URL('../../dist/ardoise.html', import.meta.url), 'utf8');
    const balise = '<script id="ardoise-doc" type="application/json">{}</script>', depart = '\nvar initial = loadInitial();';
    if (!source.includes(balise) || source.split(depart).length !== 2) throw new Error('document embarqué ou démarrage introuvable dans dist/ardoise.html, adapter le sujet');
    const fichier = join(dir, 'illisible.html');
    writeFileSync(fichier, source.replace(balise, balise.replace('{}', JSON.stringify(DOC).replace(/<\//g, '<\\/'))).replace(depart, INJECTION + depart));
    await ecran(1100, false);
    await cdp('Page.navigate', { url: 'file://' + fichier });
    await jusqua(evalue, 'document.readyState === "complete" && !!document.querySelector("#app .map canvas")');

    // la page, en lecture puis en édition : cadres au libellé exact, voisins et autre carte affichés, console
    const page = async (vue) => {
      const cadres = await visibles('#app .bloc-illisible');
      attendu(vue + ' : trois cadres au libellé exact', JSON.stringify(cadres) === JSON.stringify([LIBELLE('Encadré'), LIBELLE('Encadré'), LIBELLE('Carte')]), cadres);
      const textes = await visibles('#app .note');
      attendu(vue + ' : voisins affichés, encadrés cassés absents', ['Voisin avant', 'Enfant voisin', 'Voisin après'].every((t) => textes.includes(t)) && !textes.some((t) => /cassé/.test(t)), textes);
      const cartes = await evalue(`[...document.querySelectorAll('#app .map[data-mapid]')].map((m) => [m.dataset.mapid, !!m.querySelector('canvas')])`);
      attendu(vue + ' : l\'autre carte montée, la carte cassée remplacée', JSON.stringify(cartes) === JSON.stringify([['mv', true]]), cartes);
      const err = await evalue('window.__erreurs.filter((a) => /bloc illisible/.test(a[0])).map((a) => a[1])');
      attendu(vue + ' : erreur et identifiant dans la console', CASSES.every((id) => err.includes(id)) && err.every((id) => CASSES.includes(id)), err);
    };
    await page('lecture');
    const grp = await visibles('#app details.grp .grp-body > *');
    attendu('lecture : le reste du groupe visible', grp.length === 2 && grp[0] === LIBELLE('Encadré') && grp[1] === 'Enfant voisin', grp);

    await evalue('window.__erreurs.length = 0, true');
    await evalue(BASCULER); await jusqua(evalue, `document.documentElement.classList.contains('is-edit') && !!document.querySelector('#app .map canvas')`);
    await page('édition');
    // barre d'un bloc illisible, survolé : Monter, Descendre, Déplacer vers la page, Supprimer, et la poignée ; aucun champ
    for (const id of CASSES) {
      const p = await evalue(`(() => { const b = document.querySelector('.blk[data-id="${id}"]'); b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return { x: r.left + 20, y: r.top + r.height / 2 }; })()`);
      await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y, button: 'none' });
      await jusqua(evalue, `getComputedStyle(document.querySelector('.blk[data-id="${id}"] > .collant > .blk-bar')).visibility === 'visible'`);
      const barre = await visibles(`.blk[data-id="${id}"] > .collant > .blk-bar button, .blk[data-id="${id}"] > .blk-gut button`, 'return x.dataset.act');
      attendu('édition : barre réduite de ' + id, JSON.stringify(barre) === JSON.stringify(['drag', 'up', 'down', 'deplacer-page', 'del']), barre);
      const champs = await evalue(`document.querySelectorAll('.blk[data-id="${id}"] [contenteditable], .blk[data-id="${id}"] input, .blk[data-id="${id}"] select, .blk[data-id="${id}"] textarea').length`);
      attendu('édition : aucun champ dans ' + id, champs === 0, champs);
    }
    const voisin = await evalue(`!!document.querySelector('.blk[data-id="av"] [data-act="dup"]') && !!document.querySelector('.blk[data-id="av"] [contenteditable]')`);
    attendu('édition : barre complète d\'un voisin', voisin, voisin);

    // données inchangées, dans le document et dans le fichier enregistré
    const brut = (b) => JSON.stringify({ id: b.id, type: b.type, html: b.html, markers: b.markers });
    const avant = DOC.pages[0].blocks.flatMap((b) => [b].concat(b.blocks || [])).filter((b) => CASSES.includes(b.id)).map(brut);
    const enDoc = await evalue(`(() => { const t = []; const v = (l) => l.forEach((b) => { t.push(b); if (b.blocks) v(b.blocks); }); v(window.ardoise.doc.pages[0].blocks);
      return t.filter((b) => ${JSON.stringify(CASSES)}.includes(b.id)).map((b) => JSON.stringify({ id: b.id, type: b.type, html: b.html, markers: b.markers })); })()`);
    attendu('données inchangées dans le document', JSON.stringify(enDoc) === JSON.stringify(avant), enDoc);
    await evalue(GUET);
    await evalue(`Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true }), window.ardoise.save(), true`);
    await jusqua(evalue, '!!window.__export');
    const enFichier = await evalue(`(() => { const d = new DOMParser().parseFromString(window.__export || '', 'text/html'), j = JSON.parse(d.getElementById('ardoise-doc').textContent), t = [];
      const v = (l) => l.forEach((b) => { t.push(b); if (b.blocks) v(b.blocks); }); v((j.pages ? j.pages[0] : j).blocks);
      return t.filter((b) => ${JSON.stringify(CASSES)}.includes(b.id)).map((b) => JSON.stringify({ id: b.id, type: b.type, html: b.html, markers: b.markers })); })()`);
    attendu('données inchangées à l\'enregistrement', JSON.stringify(enFichier) === JSON.stringify(avant), enFichier);

    // Copier pour Office du groupe : l'enfant illisible omis, son voisin gardé, aucune alerte
    await cdp('Browser.grantPermissions', { permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] });
    await cdp('Emulation.setFocusEmulationEnabled', { enabled: true });
    await evalue('navigator.clipboard.writeText("vide").then(() => true)');
    await evalue(`(() => { const b = document.querySelector('.blk[data-id="g1"] > .collant [data-act="menu-bloc"]'); b.scrollIntoView({ block: 'center' }); b.click(); return true; })()`);
    const mi = await jusqua(evalue, `(() => { const x = [...document.querySelectorAll('.menu-bloc .mi')].find((m) => m.textContent.includes('Copier pour Office')); if (!x) return null; const r = x.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    if (!mi) echec('« Copier pour Office » absent du menu ⋯ du groupe');
    else {
      for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type, x: mi.x, y: mi.y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 });
      const pp = await jusqua(evalue, `(async () => { const o = {}; for (const i of await navigator.clipboard.read()) for (const t of i.types) o[t] = await (await i.getType(t)).text(); return o['text/html'] ? o : null; })()`);
      const ok = !!pp && ['text/html', 'text/plain'].every((t) => pp[t].includes('Enfant voisin') && !pp[t].includes('Enfant cassé') && !pp[t].includes('pas pu s\'afficher'));
      attendu('Copier pour Office : enfant illisible omis, voisin gardé', ok, pp);
    }

    // page exportée : ni cadre ni encadré cassé ; une carte au montage impossible est omise, l'autre se monte
    await evalue(`window.__export = null, document.querySelector('[data-ui="file"]').click(), document.querySelector('[data-f="export"]').click(), true`);
    await jusqua(evalue, '!!window.__export');
    const ex = await evalue('window.__export');
    attendu('export : ni cadre ni bloc cassé', !!ex && !ex.includes('pas pu s\'afficher') && !/cassé</.test(ex) && ex.includes('Voisin avant') && ex.includes('Enfant voisin'), (ex || '').length);
    const casse = (ex || '').replace(/(data-mapid="mc" data-state=")[^"]*/, '$1{');
    attendu('export : état de la carte à casser trouvé', casse !== ex, '');
    const exporte = join(dir, 'export.html');
    writeFileSync(exporte, casse);
    await cdp('Page.navigate', { url: 'file://' + exporte });
    await jusqua(evalue, 'document.readyState === "complete" && !!document.querySelector(".map canvas")');
    const exCartes = await evalue(`[...document.querySelectorAll('.map[data-mapid]')].map((m) => [m.dataset.mapid, !!m.querySelector('canvas')]).concat([[document.querySelectorAll('.mapblk').length]])`);
    attendu('export : carte au montage impossible omise, l\'autre montée', JSON.stringify(exCartes) === JSON.stringify([['mv', true], [1]]), exCartes);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
