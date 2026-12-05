// Sujet : identifiants piégés (pentest, ticket 01). Un document chargé une fois, un bloc de chaque type, tous les identifiants
// (page, blocs, enfant de groupe, colonne et cartes du kanban, cartes et filtres de requête) et les références (dépendance,
// tableau source d'une carte, portée d'une requête) porteurs d'une charge : en lecture puis en édition, aucune charge
// n'est exécutée, aucun attribut on* n'apparaît dans le DOM, et chaque identifiant du document suit le motif sûr.
// Ticket 02 : les champs à liste fermée (style du code et de l'encadré, lien et couleur d'une chronologie) portent aussi une charge ;
// la couleur d'une pastille au registre est piégée après le chargement, comme la poserait la synchronisation (hors de normalize).
// Origine : rapport de pentest du 2026-12-05 (sonde zz-pentest-fuzz.mjs, variante html), tickets 01 et 02.
import { jusqua } from './outils/attente.mjs';

let n = 0;
const P = () => 'x"\'><img src=x onerror=__x(' + (++n) + ')>';
const TABLE = P(), PAGE = P(), TITRE = P(), CARTE = P();
const BLOCS = [
  { id: P(), type: 'header', title: 'Accueil', eyebrow: 'Sur', lede: 'Chapeau' },
  { id: TITRE, type: 'h2', html: 'Section' },
  { id: P(), type: 'h3', html: 'Sous-section' },
  { id: P(), type: 'check', items: [{ html: 'case', done: true }] },
  { id: P(), type: 'subtitle', html: 'Sous-titre' },
  { id: P(), type: 'step', num: '1', title: 'Étape' },
  { id: P(), type: 'texte', lignes: [{ html: 'Texte <span class="pill">urgent</span>' }] },
  { id: P(), type: 'list', items: [{ html: 'un' }] },
  { id: P(), type: 'summary', title: 'Sommaire' },
  { id: P(), type: 'note', variant: P(), html: 'Encadré' },
  { id: P(), type: 'facts', items: [{ k: 'Clé', v: 'valeur' }] },
  { id: P(), type: 'cards', cards: [{ title: 'Carte', text: 'texte', checks: [{ html: 'c', done: false }] }] },
  { id: P(), type: 'details', title: 'Dépliable', html: 'dedans', open: true },
  { id: P(), type: 'group', title: 'Groupe', folded: false, blocks: [{ id: P(), type: 'texte', lignes: [{ html: 'enfant' }] }] },
  { id: P(), type: 'diamond', title: 'Diamant', adversaire: 'A' },
  { id: TABLE, type: 'table', rows: [['Pays', 'Valeur'], ['FR', '1']] },
  { id: P(), type: 'map', markers: [{ lat: 1, lon: 2, label: 'Port', color: 'accent' }], choro: { src: { b: TABLE, k: 0, v: 1 } } },
  { id: P(), type: 'map', choro: { src: { b: P(), k: 0, v: 1 } } },
  { id: P(), type: 'timeline', items: [{ date: '2024', title: 'Jalon', text: '', color: P(), segs: P() }, { date: '2025', title: 'Suite', text: '', color: 'accent' }] },
  { id: P(), type: 'image', src: '', caption: 'Légende', alt: '' },
  { id: P(), type: 'code', variant: P(), name: 'f', code: 'x' },
  { id: P(), type: 'formule', tex: 'x^2' },
  { id: P(), type: 'divider' },
  { id: P(), type: 'kanban', cols: [{ id: P(), title: 'À faire', cards: [{ id: P(), title: 'Un', dep: [CARTE] }, { id: CARTE, title: 'Deux' }] }, { id: P(), title: 'Fait', cards: [] }] },
  { id: P(), type: 'query', src: 'check', scope: 'sec:' + PAGE + '/' + TITRE, view: 'count', cards: [{ id: P(), label: 'Cochées', total: 'all', filtres: [{ id: P(), prop: 'state', vals: ['done'] }] }] },
  { id: P(), type: 'query', src: 'kanban', scope: 'pg:' + PAGE, view: 'table', filtres: [{ id: P(), prop: 'kbWho', vals: ['-'] }] },
  { id: P(), type: 'footer', html: 'Pied' },
];
// document du sujet, repris par les vérifications manuelles (fichier d'essai)
export const DOCUMENT = { title: 'Identifiants piégés', pages: [{ id: PAGE, title: 'Accueil', blocks: BLOCS }] };
const CHARGER = `(() => { window.__charges = []; window.__x = (k) => window.__charges.push(k);
  const d = JSON.parse(JSON.stringify(window.ardoise.doc)); d.pages = ${JSON.stringify(DOCUMENT.pages)};
  return window.ardoise.load(d); })()`;
// attributs on* et URL javascript: hors des copies du code de l'application
const SCAN = `(() => { const out = [];
  for (const el of document.querySelectorAll('*')) {
    if (el.closest('#ardoise-app,#ardoise-geo,#ardoise-doc')) continue;
    for (const a of el.attributes) if (/^on/i.test(a.name) || (/^(href|src)$/i.test(a.name) && /^\\s*javascript:/i.test(a.value))) out.push(el.tagName + ' ' + a.name);
  }
  return [...new Set(out)].join(', '); })()`;
const IDS = `(() => { const out = []; JSON.stringify(window.ardoise.doc, (k, v) => { if (k === 'id' && !/^[A-Za-z0-9_-]{1,64}$/.test(v)) out.push(v); return v; }); return out.join(' | '); })()`;
const CTRL_E = `(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', ctrlKey: true, bubbles: true, cancelable: true })); return true; })()`;

export const nom = 'identifiants piégés';
export default async function ({ ecran, charger, evalue, echec, mesure }) {
  await ecran(1000, false);
  await charger();
  if (!(await evalue(CHARGER))) { echec('le document aux identifiants piégés est refusé'); return; }
  // le document de la visite s'ouvre en édition : chaque vue est relevée dans l'ordre où elle se présente, puis l'autre
  const RENDU = "document.body.innerText.includes('Pied') && document.body.innerText.includes('Jalon')", EDITION = "!!document.querySelector('#app [contenteditable=\"true\"]')";
  if (!(await jusqua(evalue, RENDU))) { echec('le document aux identifiants piégés n\'est pas rendu'); return; }
  mesure();
  const malsains = await evalue(IDS);
  if (malsains) echec('identifiants hors du motif après le chargement : ' + malsains.slice(0, 200));
  const premiere = (await evalue(EDITION)) ? 'édition' : 'lecture';
  for (const vue of [premiere, premiere === 'édition' ? 'lecture' : 'édition']) {
    if (vue !== premiere) {
      await evalue(CTRL_E);
      if (!(await jusqua(evalue, (vue === 'édition' ? '' : '!') + EDITION + ' && ' + RENDU))) { echec(vue + ' : la vue ne s\'ouvre pas'); return; }
    }
    // les images d'une charge tentent leur chargement puis lèvent onerror : on laisse le temps à l'erreur d'arriver
    await jusqua(evalue, 'window.__charges.length > 0', 500);
    mesure();
    const charges = await evalue('window.__charges.join(",")'), attributs = await evalue(SCAN);
    if (charges) echec(`${vue} : charges exécutées (${charges})`);
    if (attributs) echec(`${vue} : attributs dangereux dans le DOM (${attributs})`);
  }
  // reçus par la synchronisation (hors de normalize) : couleur d'une pastille au registre, inversion et couleurs personnelles du
  // panneau « Données par pays » ; puis la page est rendue de nouveau (deux bascules de vue)
  await evalue(`(() => { window.__charges = []; window.ardoise.doc.tags = { urgent: { c: ${JSON.stringify(P())} } };
    const ch = window.ardoise.doc.pages[0].blocks.find((b) => b.type === 'map' && b.choro).choro;
    ch.pal = 'perso3'; ch.rev = ${JSON.stringify(P())}; ch.cols = [${JSON.stringify(P())}, '#123456', ${JSON.stringify(P())}]; return true; })()`);
  for (const vue of ['bascule', 'retour']) {
    const avant = await evalue(EDITION);
    await evalue(CTRL_E);
    if (!(await jusqua(evalue, (avant ? '!' : '') + EDITION + ' && ' + RENDU))) { echec('pastille piégée, ' + vue + ' : la vue ne s\'ouvre pas'); return; }
    if (!avant && !(await jusqua(evalue, "document.querySelectorAll('#app .ch-col').length === 3"))) echec('édition : le panneau « Données par pays » n\'affiche pas ses trois couleurs');
    await jusqua(evalue, 'window.__charges.length > 0', 500);
    mesure();
    const charges = await evalue('window.__charges.join(",")'), attributs = await evalue(SCAN);
    if (charges) echec(`pastille piégée, ${vue} : charges exécutées (${charges})`);
    if (attributs) echec(`pastille piégée, ${vue} : attributs dangereux dans le DOM (${attributs})`);
  }
}
