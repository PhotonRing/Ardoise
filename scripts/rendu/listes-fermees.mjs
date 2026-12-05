// Champs à liste fermée (pentest, ticket 02) : une valeur hors de sa liste n'entre jamais brute dans une classe ou un attribut.
// Deux gardes : la normalisation ramène chaque champ à sa liste (fichier ouvert, importé, collé), et les points d'insertion
// bruts (classe v-… de l'éditeur de code, classe s-… des liens d’une chronologie) relisent la liste, parce que ce qui arrive
// par la synchronisation ne passe pas par normalize.
import { monter, test, egal, vrai } from './commun.mjs';

const PIEGE = '"><img src=x onerror=__x(1)>';
const doc = (blocks) => ({ title: 'D', pages: [{ title: 'A', blocks }] });
const ev = (o) => Object.assign({ date: '1', title: 'a', text: '' }, o);
const charges = (html) => (html.match(/<img src=x/g) || []).length;

test('listes fermées : variant du code et liens de chronologie piégés après la normalisation (reçus par la synchro) : rien d\'injecté', () => {
  const { ctx, d } = monter(doc([
    { id: 'cd', type: 'code', code: 'x' },
    { id: 'tv', type: 'timeline', items: [ev({}), ev({})] },
    { id: 'th', type: 'timeline', orient: 'h', items: [ev({}), ev({})] },
    { id: 'nt', type: 'note', html: 'x' },
  ]));
  const [cd, tv, th, nt] = d.pages[0].blocks;
  cd.variant = PIEGE; tv.items[0].segs = PIEGE; th.items[0].segs = PIEGE; nt.variant = PIEGE;
  vrai(/class="note n-warn"/.test(ctx.renderPage(d, { page: 0, view: 'read' })), 'style d’encadré inconnu : Attention');
  for (const view of ['read', 'edit']) egal(charges(ctx.renderPage(d, { page: 0, view })), 0, view + ' : charge injectée');
  const h = ctx.renderPage(d, { page: 0, view: 'edit' });
  vrai(/class="ta-wrap v-dark"/.test(h), 'variant inconnu : éditeur sombre');
  vrai(/class="rl dn s-solid"/.test(h), 'lien inconnu : trait plein');
});

// bloc lu dans un document normalisé
const normalise = (blocks) => monter(doc(blocks)).d.pages[0].blocks;

test('listes fermées : la normalisation ramène le style du code à Sombre, Boîte ou Commande, et oublie un langage inconnu', () => {
  const [a, bx, cm, l] = normalise([
    { id: 'a', type: 'code', variant: PIEGE, lang: PIEGE },
    { id: 'b', type: 'code', variant: 'box', lang: 'py' },
    { id: 'c', type: 'code', variant: 'cmd' },
    { id: 'l', type: 'code', lang: 'constructor' },
  ]);
  egal([a.variant, bx.variant, cm.variant], ['dark', 'box', 'cmd']);
  egal([a.lang, bx.lang, l.lang], [undefined, 'py', undefined], 'langage hors liste : Auto');
});

test('listes fermées : la normalisation ramène le style de l’encadré à sa liste (Trait seul compris)', () => {
  const [a, b] = normalise([{ id: 'a', type: 'note', variant: PIEGE, html: 'x' }, { id: 'b', type: 'note', variant: 'line', html: 'x' }]);
  egal([a.variant, b.variant], ['warn', 'line']);
});

test('listes fermées : la normalisation ramène orientation, position des libellés, couleurs et liens d’une chronologie', () => {
  const [t, ok] = normalise([
    { id: 't', type: 'timeline', orient: PIEGE, segPos: PIEGE, items: [ev({ color: PIEGE, segs: PIEGE }), ev({ color: 'constructor', segs: 'toString' })] },
    { id: 'ok', type: 'timeline', orient: 'h', segPos: 'below', items: [ev({ color: 'bad', segs: 'dgap' }), ev({})] },
  ]);
  egal([t.orient, t.segPos, t.items.map((i) => [i.color, i.segs])], ['v', undefined, [['accent', undefined], ['accent', undefined]]]);
  egal([ok.orient, ok.segPos, ok.items.map((i) => [i.color, i.segs])], ['h', 'below', [['bad', 'dgap'], ['accent', undefined]]]);
});

test('listes fermées : la normalisation ramène le fond et les couleurs d’une carte', () => {
  const [m, ok] = normalise([
    { id: 'm', type: 'map', bg: PIEGE, markers: [{ lat: 1, lon: 2, color: PIEGE }], zones: [{ shape: 'circle', lat: 1, lon: 2, r: 1000, color: PIEGE }], routes: [{ pts: [[1, 2], [3, 4]], names: ['', ''], color: PIEGE }] },
    { id: 'ok', type: 'map', bg: 'sat', markers: [{ lat: 1, lon: 2, color: 'info' }] },
  ]);
  egal([m.bg, m.markers[0].color, m.zones[0].color, m.routes[0].color], ['vector', 'accent', 'accent', 'accent']);
  egal([ok.bg, ok.markers[0].color], ['sat', 'info']);
});

test('listes fermées : un document d’une version plus récente garde ses valeurs (lecture seule)', () => {
  const { d } = monter({ v: 999, title: 'D', pages: [{ title: 'A', blocks: [{ id: 'a', type: 'note', variant: 'astuce', html: 'x' }, { id: 'c', type: 'code', variant: 'neuf', code: 'x' }] }] });
  egal(d.pages[0].blocks.map((b) => b.variant), ['astuce', 'neuf']);
});

test('listes fermées : une priorité de carte hors de P1, P2, P3 (clé héritée comprise) n’est ni une classe ni un badge, au kanban ni en requête', () => {
  const { ctx, d } = monter(doc([
    { id: 'kb', type: 'kanban', cols: [{ id: 'c1', title: 'À faire', cards: [{ id: 'k1', title: 'Un', prio: 'constructor', due: '2026-01-01' }, { id: 'k2', title: 'Deux', prio: 'p1' }] }] },
    { id: 'q', type: 'query', src: 'kanban', view: 'list' },
    { id: 'q2', type: 'query', src: 'kanban', view: 'table' },
  ]));
  for (const view of ['read', 'edit', 'export']) {
    const h = ctx.renderPage(d, { page: 0, view });
    vrai(!/constructor/i.test(h), view + ' : priorité héritée rendue');
    vrai(/P1/.test(h), view + ' : P1 rendue');
  }
});

test('listes fermées : la carte et la chronologie d’un document d’une version plus récente gardent leurs valeurs', () => {
  const { d } = monter({ v: 999, title: 'D', pages: [{ title: 'A', blocks: [
    { id: 'm', type: 'map', bg: 'relief', markers: [{ lat: 1, lon: 2, color: 'violet' }] },
    { id: 't', type: 'timeline', orient: 'diag', segPos: 'milieu', items: [ev({ color: 'violet', segs: 'vague' })] },
  ] }] });
  const [m, t] = d.pages[0].blocks;
  egal([m.bg, m.markers[0].color], ['relief', 'violet']);
  egal([t.orient, t.segPos, t.items[0].color, t.items[0].segs], ['diag', 'milieu', 'violet', 'vague']);
});
