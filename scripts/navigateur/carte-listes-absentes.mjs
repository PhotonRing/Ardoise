// Sujet : carte reçue sans ses listes (robustesse, ticket 03). Une modification reçue d'une autre copie n'ajoute pas les champs
// absents : un bloc carte peut arriver sans markers ni zones. En édition, ajouter un point (recherche « 48.38, -4.47 » + Entrée)
// et dessiner un cercle (« ○ Cercle », centre puis rayon) créent la liste absente au lieu de lever dans le geste.
import { jusqua } from './outils/attente.mjs';

const DOC = { title: 'Carte reçue', pages: [{ id: 'p1', title: 'Accueil', blocks: [{ id: 'm', type: 'map', height: 360 }] }] };
const MODE = `document.documentElement.classList.contains('is-edit')`;
const basculer = `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', ctrlKey: true, bubbles: true }))`;
const BLOC = `JSON.parse(JSON.stringify(window.ardoise.doc.pages[0].blocks.find((x) => x.id === 'm')))`;

export const nom = 'carte reçue sans ses listes';
export default async function ({ ecran, charger, evalue, cdp, attendre, visibles, mesure, echec }) {
  const touche = async (key, code) => { for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: { Enter: 13 }[key], ...(key === 'Enter' && type === 'keyDown' ? { text: '\r' } : {}) }); };
  const cliquerA = async (p) => { for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 }); };
  const centre = (sel) => evalue(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  // listes retirées comme les laisse une modification reçue (hors de normalize), puis la page rendue de nouveau (deux bascules)
  const recue = async () => {
    await evalue(`(() => { const b = window.ardoise.doc.pages[0].blocks.find((x) => x.id === 'm'); delete b.markers; delete b.zones; return true; })()`);
    for (let i = 0; i < 2; i++) { const avant = await evalue(MODE); await evalue(basculer); await jusqua(evalue, (avant ? '!' : '') + MODE); }
    if (!(await jusqua(evalue, `${MODE} && !!document.querySelector('.blk[data-id="m"] .map canvas')`))) { echec('la carte ne se remonte pas en édition'); return false; }
    const b = await evalue(BLOC);
    if ('markers' in b || 'zones' in b) { echec('listes non retirées : ' + JSON.stringify(b)); return false; }
    return true;
  };

  await ecran(1000, false);
  await charger();
  await evalue(`window.ardoise.load(${JSON.stringify(DOC)})`);
  if (!(await evalue(MODE))) await evalue(basculer);
  if (!(await recue())) return;

  // ajouter un point par la recherche : Entrée choisit « Point 48.38, -4.47 »
  const q = await centre('.map-q[data-b="m"]');
  await cliquerA(q);
  await cdp('Input.insertText', { text: '48.38, -4.47' });
  await jusqua(evalue, `!document.querySelector('.blk[data-id="m"] .map-res').hidden`);
  await touche('Enter', 'Enter');
  const point = await jusqua(evalue, `(${BLOC}.markers || []).length === 1`);
  mesure();
  if (!point) echec('ajouter un point : liste des points non créée ' + JSON.stringify(await evalue(BLOC)));
  else if ((await visibles('.blk[data-id="m"] .mk-h')).join('|') !== 'Points|Itinéraires') echec('ajouter un point : panneau ' + JSON.stringify(await visibles('.blk[data-id="m"] .mk-h')));

  // dessiner un cercle : centre au milieu de la carte, rayon 60 px plus à droite
  if (!(await recue())) return;
  await cliquerA(await centre('.blk[data-id="m"] [data-act="map-draw"][data-kind="circle"]'));
  await jusqua(evalue, `document.querySelector('.blk[data-id="m"] [data-act="map-draw"][data-kind="circle"]').getAttribute('aria-pressed') === 'true'`);
  const c = await centre('.blk[data-id="m"] .map canvas');
  await cliquerA(c); await attendre(60);
  await cliquerA({ x: c.x + 60, y: c.y });
  const cercle = await jusqua(evalue, `(${BLOC}.zones || []).length === 1`);
  mesure();
  if (!cercle) echec('dessiner un cercle : liste des zones non créée ' + JSON.stringify(await evalue(BLOC)));
  else if ((await evalue(BLOC)).zones[0].shape !== 'circle') echec('dessiner un cercle : ' + JSON.stringify((await evalue(BLOC)).zones));
}
