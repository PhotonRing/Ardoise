// Sujet : carte au montage impossible (revue du lot robustesse-pentest). En lecture, le cadre qui la remplace reprend les
// attributs de lecture de la carte (data-fh, data-bid…) : caché tant que sa section est pliée, affiché quand on la déplie, caché
// de nouveau quand on la replie. Copier pour Office d'un groupe qui en contient une l'omet, comme l'export, sans son équivalent
// texte ; le voisin reste. Injection avant le démarrage, comme bloc-illisible.
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { jusqua } from './outils/attente.mjs';
import { copierPourOffice } from './outils/copier-office.mjs';

const CARTE = (id, label) => ({ id, type: 'map', height: 240, bg: 'vector', view: { lat: 48, lon: 2, z: 4 }, markers: [{ lat: 48.85, lon: 2.35, label, color: 'bad' }], zones: [], routes: [], list: true });
const DOC = { v: 6, id: 'doc-carte-pliee', title: 'Carte pliée', pages: [
  { id: 'p1', title: 'Accueil', blocks: [
    { id: 'av', type: 'note', variant: 'info', html: 'Voisin avant' },
    { id: 'sp', type: 'h2', html: 'Section pliée', folded: true },
    CARTE('mc', 'Carte cassée'),
    { id: 'so', type: 'h2', html: 'Section ouverte' },
    { id: 'ap', type: 'note', variant: 'info', html: 'Voisin après' },
    { id: 'g1', type: 'group', title: 'Groupe', folded: false, blocks: [CARTE('gm', 'Point du groupe'), { id: 'gn', type: 'note', variant: 'info', html: 'Voisin du groupe' }] },
  ] },
] };
const INJECTION = `
MapKit = ardoiseMapKit(); var __mk = MapKit.mount; MapKit.mount = function (el) { if (el.dataset && (el.dataset.mapid === 'mc' || el.dataset.mapid === 'gm')) throw new Error('montage forcé'); return __mk.apply(this, arguments); };
`;

export const nom = 'carte au montage impossible';
export default async function ({ ecran, cdp, evalue, visibles, mesure, echec }) {
  const attendu = (cas, ok, vu) => { mesure(); if (!ok) echec(cas + ' : ' + JSON.stringify(vu)); };
  const dir = mkdtempSync(join(tmpdir(), 'ardoise-carte-pliee-'));
  try {
    const source = readFileSync(new URL('../../dist/ardoise.html', import.meta.url), 'utf8');
    const balise = '<script id="ardoise-doc" type="application/json">{}</script>', depart = '\nvar initial = loadInitial();';
    if (!source.includes(balise) || source.split(depart).length !== 2) throw new Error('document embarqué ou démarrage introuvable dans dist/ardoise.html, adapter le sujet');
    const fichier = join(dir, 'carte-pliee.html');
    writeFileSync(fichier, source.replace(balise, balise.replace('{}', JSON.stringify(DOC).replace(/<\//g, '<\\/'))).replace(depart, INJECTION + depart));
    await ecran(1100, false);
    await cdp('Page.navigate', { url: 'file://' + fichier });
    await jusqua(evalue, 'document.readyState === "complete" && !!document.querySelector("#app .bloc-illisible")');

    const etat = async () => ({ cadres: await visibles('#app .bloc-illisible[data-bid="mc"]', 'return "cadre"'), notes: await visibles('#app .note') });
    let vu = await etat();
    attendu('section pliée : le cadre de la carte reste caché, les voisins affichés', vu.cadres.length === 0 && vu.notes.join('|') === 'Voisin avant|Voisin après|Voisin du groupe', vu);

    const plier = `(() => { const b = document.querySelector('#app [data-bid="sp"] [data-vfold]'); b.click(); return true; })()`;
    await evalue(plier);
    vu = await etat();
    attendu('section dépliée : le cadre affiché', vu.cadres.length === 1, vu);
    await evalue(plier);
    vu = await etat();
    attendu('section repliée : le cadre caché de nouveau', vu.cadres.length === 0, vu);

    // Copier pour Office du groupe, en édition : la carte au montage impossible omise, ni image ni équivalent texte
    for (const type of ['rawKeyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, modifiers: 2, key: 'e', code: 'KeyE', windowsVirtualKeyCode: 69 });
    await jusqua(evalue, `document.documentElement.classList.contains('is-edit') && !!document.querySelector('.blk[data-id="g1"]')`);
    await cdp('Browser.grantPermissions', { permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] });
    await cdp('Emulation.setFocusEmulationEnabled', { enabled: true });
    await evalue('navigator.clipboard.writeText("vide").then(() => true)');
    if (!(await copierPourOffice({ cdp, evalue }, 'g1'))) echec('« Copier pour Office » absent du menu ⋯ du groupe');
    else {
      const pp = await jusqua(evalue, `(async () => { const o = {}; for (const i of await navigator.clipboard.read()) for (const t of i.types) o[t] = await (await i.getType(t)).text(); return o['text/html'] ? o : null; })()`, 15000);
      const ok = !!pp && ['text/html', 'text/plain'].every((t) => pp[t].includes('Voisin du groupe') && !pp[t].includes('Point du groupe') && !/Carte/.test(pp[t])) && !/<img/.test(pp['text/html']);
      attendu('Copier pour Office du groupe : carte au montage impossible omise, voisin gardé', ok, pp);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
