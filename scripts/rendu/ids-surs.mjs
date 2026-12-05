// Identifiants sûrs à l'entrée (pentest, ticket 01) : normalize remplace tout identifiant hors du motif ^[A-Za-z0-9_-]{1,64}$
// par une empreinte déterministe de lui-même (idSur) ; les références (dépendances du kanban, tableau source d'une carte,
// portée d'une requête) passent par la même fonction et restent reliées.
import { contexte, test, egal, vrai } from './commun.mjs';

const PIEGE = (n) => 'x"\'><img src=x onerror=__x(' + n + ')>';
const MOTIF = /^[A-Za-z0-9_-]{1,64}$/;

test('ids sûrs : idSur garde un id conforme, remplace un id piégé par une empreinte conforme et toujours la même', () => {
  const ctx = contexte();
  egal(ctx.idSur('b1'), 'b1', 'id conforme gardé');
  egal(ctx.idSur('a-Z_09'), 'a-Z_09', 'tirets et soulignés permis');
  const r = ctx.idSur(PIEGE(1));
  vrai(MOTIF.test(r), 'remplaçant conforme : ' + r);
  egal(contexte().idSur(PIEGE(1)), r, 'même remplaçant dans une autre copie');
  vrai(ctx.idSur(PIEGE(2)) !== r, 'deux ids piégés différents, deux remplaçants différents');
  vrai(ctx.idSur('x'.repeat(65)) !== 'x'.repeat(65), 'plus de 64 caractères : remplacé');
  vrai(MOTIF.test(ctx.idSur(42)) && MOTIF.test(ctx.idSur({ a: 1 })), 'id non texte : remplacé par un id conforme');
});

// tous les identifiants piégés : document, page, blocs, enfant de groupe, colonne et cartes du kanban, cartes et filtres de requête,
// bloc d'une version plus récente ; références : dépendance d'une carte, tableau source d'une carte, portée d'une requête
const P = (k) => PIEGE(k);
const docAvec = (P) => ({ id: P('doc'), title: 'Doc', pages: [
  { id: P('p1'), title: 'Accueil', blocks: [
    { id: P('h'), type: 'h2', html: 'Titre' },
    { id: P('g'), type: 'group', title: 'G', blocks: [{ id: P('c'), type: 'texte', lignes: [{ html: 'dedans' }] }] },
    { id: P('kb'), type: 'kanban', cols: [{ id: P('col'), title: 'À faire', cards: [{ id: P('k1'), title: 'Un', dep: [P('k2')] }, { id: P('k2'), title: 'Deux' }] }] },
    { id: P('q'), type: 'query', src: 'check', scope: 'sec:' + P('p1') + '/' + P('h'), cards: [{ id: P('qc'), label: '', total: 'all', filtres: [{ id: P('qf'), prop: 'state', vals: ['done'] }] }],
      filtres: [{ id: P('f'), prop: 'tags', vals: ['a'] }] },
    { id: P('q2'), type: 'query', scope: 'pg:' + P('p1'), cards: [{ label: 'sans id', total: 'none' }] },
    { id: P('t'), type: 'table', rows: [['Pays', 'Valeur'], ['FR', '1']] },
    { id: P('m'), type: 'map', choro: { src: { b: P('t'), k: 0, v: 1 } } },
  ] }] });
const DOC_PIEGE = docAvec(P);
const tous = (d) => { const out = []; JSON.stringify(d, (k, v) => { if (k === 'id') out.push(v); return v; }); return out; };

test('ids sûrs : normalize remplace chaque identifiant piégé et garde les références reliées', () => {
  const ctx = contexte(), d = ctx.normalize(JSON.parse(JSON.stringify(DOC_PIEGE)));
  const ids = tous(d);
  vrai(ids.length >= 14, 'identifiants relevés : ' + ids.length);
  ids.forEach((id) => vrai(MOTIF.test(id), 'identifiant non conforme : ' + id));
  const pg = d.pages[0], b = (k) => pg.blocks.find((x) => x.id === ctx.idSur(P(k)));
  egal(d.id, ctx.idSur(P('doc')), 'document');
  egal(pg.id, ctx.idSur(P('p1')), 'page');
  egal(b('g').blocks[0].id, ctx.idSur(P('c')), 'enfant du groupe');
  const kb = b('kb');
  egal([kb.cols[0].id, kb.cols[0].cards.map((k) => k.id)], [ctx.idSur(P('col')), [ctx.idSur(P('k1')), ctx.idSur(P('k2'))]], 'colonne et cartes');
  egal(kb.cols[0].cards[0].dep, [ctx.idSur(P('k2'))], 'la dépendance suit la carte attendue');
  egal(b('q').scope, 'sec:' + ctx.idSur(P('p1')) + '/' + ctx.idSur(P('h')), 'portée section reliée');
  egal(b('q2').scope, 'pg:' + ctx.idSur(P('p1')), 'portée page reliée');
  egal(b('q').cards[0].filtres[0].id, ctx.idSur(P('qf')), 'filtre d\'une carte de nombre');
  egal(b('q').filtres[0].id, ctx.idSur(P('f')), 'filtre de la requête');
  vrai(!('id' in b('q2').cards[0]), 'une carte de nombre sans id reste sans id');
  egal(b('m').choro.src.b, ctx.idSur(P('t')), 'le tableau source de la carte suit le tableau');
});

test('ids sûrs : un bloc d\'une version plus récente (gardé intact) reçoit aussi un identifiant sûr', () => {
  const ctx = contexte(), brut = { v: 999, title: 'Doc', pages: [{ id: 'p', title: '', blocks: [{ id: P('n'), type: 'inconnu', items: [{ id: P('i') }] }] }] };
  const d = ctx.normalize(brut), n = d.pages[0].blocks[0];
  egal([n.id, n.items[0].id], [ctx.idSur(P('n')), ctx.idSur(P('i'))]);
});

test('ids sûrs : un document aux identifiants conformes sort de normalize avec les mêmes identifiants', () => {
  const ctx = contexte(), brut = docAvec((k) => 'ok_' + k);
  const d = ctx.normalize(brut);
  egal(tous(d).sort(), tous(brut).sort(), 'aucun identifiant changé');
  egal(d.pages[0].blocks[2].cols[0].cards[0].dep, ['ok_k2']);
});
