// Types sûrs à l'ouverture (pentest, robustesse ticket 02) : normalize remet chaque champ d'un bloc au genre de make(), retire
// les éléments de tableau qui ne sont pas des objets, corrige les champs d'élément et retire les formes de carte inutilisables.
// corrigerTypes est observée par son poser (objet, clé, valeur, chemin), celui que la réception de la synchronisation reprend.
import { monter, contexte, test, egal, vrai } from './commun.mjs';

const doc1 = (...blocks) => ({ title: 'Doc', pages: [{ id: 'p1', title: 'Accueil', blocks }] });
const ouvrir = (...blocks) => { const { ctx, d } = monter(doc1(...blocks)); return { ctx, d, b: (id) => d.pages[0].blocks.find((x) => x.id === id) }; };
const rendSansErreur = (ctx, d) => { for (const view of ['read', 'export', 'edit']) ctx.renderPage(d, { page: 0, view }); };
const pur = (v) => JSON.parse(JSON.stringify(v));

test('types sûrs : carte, une zone sans forme ni sommets est retirée et la carte s\'affiche', () => {
  const { ctx, d, b } = ouvrir({ id: 'm', type: 'map', zones: [{ label: 'Rien' }, { label: 'Tri', pts: [[1, 2], [3, 4], [5, 6]] }] });
  egal(b('m').zones.map((z) => z.label), ['Tri'], 'zone sans forme retirée, polygone gardé');
  rendSansErreur(ctx, d);
});

test('types sûrs : carte, cercles, itinéraires et points inutilisables retirés, nombres lisibles convertis', () => {
  const { ctx, d, b } = ouvrir({ id: 'm', type: 'map', height: '420',
    zones: [{ label: 'C1', shape: 'circle', c: [1, 2], r: 500 }, { label: 'sans centre', shape: 'circle', r: 500 }, { label: 'r texte', shape: 'circle', c: [1, 2], r: 'x' },
      { label: 'r nul', shape: 'circle', c: [1, 2], r: 0 }, { label: 'r lisible', shape: 'circle', c: ['1', 2], r: '300' }, { label: 'deux couples', pts: [[1, 2], [3, 4], 'x'] }, 'zone'],
    routes: [{ label: 'R1', pts: [[1, 2], 'x', [3, 4]], names: ['A', 'B', 7], np: [null, [1, 1], null] }, { label: 'un couple', pts: [[1, 2]] }, { label: 'sans pts' }, { label: 'noms', pts: [[1, 2], [3, 4]], names: 'AB' }],
    markers: [{ label: 'P1', lat: '48.3', lon: -4 }, { label: 'sans lat', lon: 3 }, { label: 'lat objet', lat: {}, lon: 3 }, null] });
  const m = b('m');
  egal(m.height, 420, 'hauteur en texte lisible');
  egal(pur(m.zones), [{ label: 'C1', shape: 'circle', c: [1, 2], r: 500, color: 'accent' }, { label: 'r lisible', shape: 'circle', c: [1, 2], r: 300, color: 'accent' }], 'cercles sans centre, au rayon non numérique ou nul, polygone de 2 couples : retirés');
  egal(pur(m.routes), [{ label: 'R1', pts: [[1, 2], [3, 4]], names: ['A', ''], np: [null, null], color: 'accent' }, { label: 'noms', pts: [[1, 2], [3, 4]], names: ['', ''], color: 'accent' }], 'itinéraires : couple illisible retiré avec son nom, moins de 2 couples retiré');
  egal(pur(m.markers), [{ label: 'P1', lat: 48.3, lon: -4, color: 'accent' }], 'points sans lat ou lon numériques retirés');
  rendSansErreur(ctx, d);
});

test('types sûrs : un champ de liste reçu sous un autre genre reprend sa valeur par défaut', () => {
  const { ctx, d, b } = ouvrir(
    { id: 't', type: 'table', rows: 'a;b' },
    { id: 'c', type: 'check', items: null },
    { id: 'tl', type: 'timeline', items: 7 },
    { id: 'f', type: 'facts', items: { k: 'x' } },
    { id: 'cd', type: 'cards', cards: 'x', min: '300' },
    { id: 'm', type: 'map', zones: {}, routes: 'x', markers: 3, view: 'monde' });
  egal(pur(b('t').rows), [['Colonne', 'Colonne', 'Colonne'], ['', '', ''], ['', '', '']], 'tableau : rows de make()');
  egal(pur(b('c').items), [{ html: '', done: false }], 'cases');
  egal(b('tl').items.length, 3, 'chronologie : événements de make()');
  egal(b('f').items.length, 3, 'fiche de faits');
  egal([b('cd').cards.length, b('cd').min], [2, 300], 'cartes, et largeur en texte lisible');
  egal(pur([b('m').zones, b('m').routes, b('m').markers, b('m').view]), [[], [], [], { lat: 30, lon: 10, z: 1.6 }], 'carte');
  rendSansErreur(ctx, d);
});

test('types sûrs : un élément qui n\'est pas un objet est retiré, ses voisins restent ; un champ d\'élément mal typé est corrigé', () => {
  const { ctx, d, b } = ouvrir(
    { id: 'c', type: 'check', items: [{ html: 'un', done: false }, 'x', null, { html: 5, done: 'oui' }] },
    { id: 'tl', type: 'timeline', items: [null, { date: '2024', title: 3, text: 'ok' }] },
    { id: 'f', type: 'facts', items: [{ k: 'Nom', v: 'A', alert: 'non' }, 4] },
    { id: 'cd', type: 'cards', cards: [{ title: 'A', checks: [null, { html: 'c', done: 1 }] }, 'x'] },
    { id: 'tx', type: 'texte', lignes: [{ html: 'a' }, 7, null, { html: 'b' }] });
  egal(pur(b('c').items), [{ html: 'un', done: false }, { html: '', done: false }], 'cases');
  egal(pur(b('tl').items), [{ date: '2024', title: '', text: 'ok', color: 'accent' }], 'chronologie');
  egal(pur(b('f').items), [{ k: 'Nom', v: 'A', alert: false }], 'fiche de faits');
  egal(pur(b('cd').cards), [{ title: 'A', checks: [{ html: 'c', done: false }] }], 'cartes et leurs cases');
  egal(pur(b('tx').lignes), [{ html: 'a' }, { html: 'b' }], 'bloc texte (normLignes)');
  rendSansErreur(ctx, d);
});

test('types sûrs : tableau, une ligne qui n\'est pas un tableau est retirée, une cellule en nombre devient son texte', () => {
  const { ctx, d, b } = ouvrir({ id: 't', type: 'table', rows: [['A', 'B'], 'x', [5, null], { a: 1 }, ['c', true]] });
  egal(pur(b('t').rows), [['A', 'B'], ['5', ''], ['c', '']], 'lignes et cellules');
  rendSansErreur(ctx, d);
});

test('types sûrs : requête et kanban, cartes, filtres, colonnes, cartes de colonne', () => {
  const { ctx, d, b } = ouvrir(
    { id: 'q', type: 'query', src: 'check', title: 3, filtres: 'x', colonnes: 7, champs: [], cards: [{ id: 'n1', label: 2, total: 'all' }, null, { id: 'n2', label: '', total: 'none', filtres: [{ id: 'f1', prop: 'state', vals: ['done', 3] }] }] },
    { id: 'k', type: 'kanban', cols: [{ id: 'c1', title: 4, cards: [null, { id: 'k1', title: 9, html: 'h', due: 5, who: 'Moi' }] }, 'x', { id: 'c2', title: 'B', cards: 'rien' }] },
    { id: 'k2', type: 'kanban', cols: 'x' });
  const q = b('q');
  egal([q.title, q.filtres, q.colonnes, q.champs], ['', undefined, {}, {}], 'requête : champs simples, filtres, colonnes et champs');
  egal(pur(q.cards), [{ id: 'n1', label: '', total: 'all' }, { id: 'n2', label: '', total: 'none', filtres: [{ id: 'f1', prop: 'state', vals: ['done', ''] }] }], 'cartes de nombre et leurs filtres');
  egal(pur(b('k').cols), [{ id: 'c1', title: '4', cards: [{ id: 'k1', title: '9', html: 'h', due: '', who: 'Moi' }] }, { id: 'c2', title: 'B', cards: [] }], 'kanban (titre de colonne en texte : kanbanNormaliser ; titre de carte en nombre : son texte)');
  egal(pur(b('k2').cols), [], 'colonnes en texte : aucune');
  rendSansErreur(ctx, d);
});

test('types sûrs : un champ absent de make() n\'est pas touché, un bloc d\'un groupe est corrigé', () => {
  const { ctx, d, b } = ouvrir(
    { id: 'l', type: 'list', items: [{ html: 'a', lv: 'x' }], autre: 5 },
    { id: 'g', type: 'group', title: 'G', blocks: [{ id: 'gm', type: 'map', zones: [{ label: 'rien' }], height: 'haut' }] });
  egal([b('l').items[0].lv, b('l').autre], ['x', 5], 'champs hors de make()');
  egal(pur([b('g').blocks[0].zones, b('g').blocks[0].height]), [[], 420], 'enfant du groupe');
  rendSansErreur(ctx, d);
});

test('types sûrs : un bloc d\'une version plus récente n\'est pas corrigé', () => {
  const ctx = contexte(), zones = [{ label: 'rien' }];
  const d = ctx.normalize({ v: 9999, title: 'Doc', pages: [{ id: 'p1', blocks: [{ id: 'm', type: 'map', zones, height: 'haut' }, { id: 'x', type: 'inconnu', a: 1 }] }] });
  vrai(d.newer, 'document d\'un format plus récent');
  egal(pur([d.pages[0].blocks[0].zones, d.pages[0].blocks[0].height, d.pages[0].blocks[1]]), [zones, 'haut', { id: 'x', type: 'inconnu', a: 1 }], 'gardés tels quels');
});

// corrigerTypes, observée par son poser : celui que la réception de la synchronisation reprend (ticket 03)
const appels = (ctx, racine) => { const out = []; ctx.corrigerTypes(racine, (o, k, v, chemin) => { out.push({ k, v: pur(v), chemin: [...chemin], objet: !Array.isArray(o) && typeof o === 'object' }); }); return out; };
test('types sûrs : corrigerTypes, rien à poser sur un document bien typé', () => {
  const { ctx, d } = monter({ title: 'Doc', pages: [{ id: 'p1', blocks: [{ id: 'm', type: 'map', zones: [{ shape: 'circle', c: [1, 2], r: 3 }], markers: [{ lat: 1, lon: 2 }] },
    { id: 'k', type: 'kanban' }, { id: 'q', type: 'query' }, { id: 't', type: 'table' }, { id: 'g', type: 'group', blocks: [{ id: 'c', type: 'check' }] }] }] });
  egal(appels(ctx, pur(d)), [], 'aucun appel');
  const visite = ctx.normalize(ctx.template('tour'));
  egal(appels(ctx, pur(visite)), [], 'visite guidée : aucun appel');
});

test('types sûrs : corrigerTypes pose la clé sur son parent, au plus profond, sans id ni uid, et deux copies posent la même chose', () => {
  const racine = () => ({ pages: [{ id: 'p1', blocks: [
    'x',
    { id: 'm', type: 'map', zones: [{ label: 'rien' }, { shape: 'circle', c: [1, 2], r: 3 }], height: '420' },
    { id: 'c', type: 'check', items: [{ html: 'a', done: 'oui' }] },
    { id: 'k', type: 'kanban', cols: 'x' },
    { id: 'g', type: 'group', blocks: [{ id: 't', type: 'table', rows: 'x', id2: 1 }] }] }] });
  const a = appels(contexte(), racine());
  egal(a.map((x) => [x.chemin.join('.'), x.k]), [['pages.0', 'blocks'], ['pages.0.blocks.0', 'height'], ['pages.0.blocks.0', 'zones'], ['pages.0.blocks.1.items.0', 'done'], ['pages.0.blocks.2', 'cols'], ['pages.0.blocks.3.blocks.0', 'rows']], 'chemins et clés');
  vrai(a.every((x) => x.objet), 'toujours un objet parent');
  egal(a.slice(1).map((x) => x.v), [420, [{ shape: 'circle', c: [1, 2], r: 3 }], false, [], [['Colonne', 'Colonne', 'Colonne'], ['', '', ''], ['', '', '']]], 'valeurs posées');
  egal(appels(contexte(), racine()), a, 'même suite d\'appels dans une autre copie');
});

test('types sûrs : corrigerTypes pose null pour des pays (choro) de carte d\'un autre genre que l\'objet', () => {
  const racine = { pages: [{ id: 'p1', blocks: [{ id: 'm1', type: 'map', choro: 'x' }, { id: 'm2', type: 'map', choro: 4 }, { id: 'm3', type: 'map', choro: [] },
    { id: 'm4', type: 'map', choro: { pal: 'bleu' } }, { id: 'm5', type: 'map', choro: null }] }] };
  egal(appels(contexte(), racine).map((x) => [x.chemin.join('.'), x.k, x.v]), [['pages.0.blocks.0', 'choro', null], ['pages.0.blocks.1', 'choro', null], ['pages.0.blocks.2', 'choro', null]], 'texte, nombre et tableau : null ; objet et null gardés');
});

// réception (ticket 03) : un champ absent reçu n'est pas ajouté ; le rendu d'une carte sans ses listes ne lève pas et ne les ajoute pas
test('types sûrs : une carte reçue sans markers, zones ni routes se rend sans erreur', () => {
  const ctx = contexte(), d = ctx.attach({ title: 'Doc', pages: [{ id: 'p1', title: 'Accueil', blocks: [{ id: 'm', type: 'map', height: 300 }] }] });
  ctx.mode = 'view';
  for (const view of ['read', 'export', 'edit']) vrai(ctx.renderPage(d, { page: 0, view }).includes('data-mapid="m"'), view + ' : carte rendue');
  egal(Object.keys(d.pages[0].blocks[0]).sort(), ['height', 'id', 'type'], 'aucune liste ajoutée');
});
