// Bloc illisible (spec robustesse-pentest, A2) : un bloc dont le rendu lève devient un cadre d'alerte à sa place, ses voisins
// s'affichent, sa barre d'édition se réduit à le déplacer ou le supprimer, il est omis de l'export HTML et de Copier pour Office,
// et ses données ne changent pas. Le rendu du type est forcé à lever pour un identifiant donné.
import { monter, test, egal, vrai } from './commun.mjs';

const LIBELLE = (l) => 'Ce bloc (' + l + ') n\'a pas pu s\'afficher : ses données sont gardées telles quelles.';
const DOC = () => ({
  title: 'Doc',
  pages: [
    { id: 'p1', title: 'Accueil', blocks: [
      { id: 'av', type: 'note', variant: 'info', html: 'avant' },
      { id: 'kc', type: 'note', variant: 'info', html: 'cassé' },
      { id: 'g1', type: 'group', title: 'Groupe', folded: false, blocks: [
        { id: 'gc', type: 'note', variant: 'info', html: 'enfant cassé' },
        { id: 'gv', type: 'note', variant: 'info', html: 'enfant voisin' },
      ] },
      { id: 'ap', type: 'note', variant: 'info', html: 'après' },
    ] },
    { id: 'p2', title: 'Suite', blocks: [{ id: 'y1', type: 'note', variant: 'info', html: 'autre page' }] },
  ],
});
const CASSES = ['kc', 'gc'];
// contexte monté dont la facette nom du type lève pour les blocs CASSES ; console espionne (le contexte vm n'en a pas)
function casse(type, noms) {
  const m = monter(DOC()), T = m.ctx.T;
  m.erreurs = [];
  m.ctx.console = { error: (...a) => m.erreurs.push(a), log: () => {}, warn: () => {} };
  for (const nom of noms || ['rendu']) {
    const f0 = T[type][nom];
    T[type][nom] = function (b) { if (CASSES.includes(b.id)) throw new Error(nom + ' forcé'); return f0.apply(this, arguments); };
  }
  return m;
}
// élément racine d'un bloc en édition (.blk[data-id]) jusqu'à la fin du HTML (assez pour lire sa barre et son contenu)
const blocEdition = (html, id) => {
  const i = html.indexOf('data-id="' + id + '"'); vrai(i >= 0, 'bloc ' + id + ' absent');
  const j = html.slice(i).search(/<div class="blk[ "]|data-act="(add-end|grp-add)"/);
  return html.slice(i, j < 0 ? undefined : i + j);
};

test('bloc illisible : cadre unique au libellé exact à la place du bloc, voisins rendus (lecture)', () => {
  const { ctx, d } = casse('note');
  const h = ctx.renderPage(d, { page: 0, view: 'read' });
  egal((h.match(/class="bloc-illisible"/g) || []).length, 2, 'deux cadres : le bloc et l\'enfant du groupe');
  vrai(h.includes('>' + LIBELLE('Encadré') + '</div>'), 'libellé exact');
  for (const t of ['avant', 'enfant voisin', 'après']) vrai(h.includes(t), 'voisin rendu : ' + t);
  vrai(!h.includes('>cassé<') && !h.includes('enfant cassé'), 'contenu du bloc cassé absent');
  vrai(/<div data-bid="kc"[^>]*class="bloc-illisible"/.test(h), 'attributs d\'ancrage posés sur le cadre');
});

test('bloc illisible : en édition, barre réduite à Monter, Descendre, glisser, Déplacer vers la page et Supprimer, sans champ', () => {
  const { ctx, d } = casse('note');
  const h = ctx.renderPage(d, { page: 0, view: 'edit', editor: {} });
  for (const id of CASSES) {
    const bl = blocEdition(h, id), acts = [...bl.matchAll(/data-act="([^"]+)"/g)].map((m) => m[1]);
    egal(acts, ['drag', 'up', 'down', 'deplacer-page', 'del'], 'actions du bloc ' + id);
    vrai(bl.includes(LIBELLE('Encadré')), 'cadre en édition : ' + id);
    vrai(!bl.includes('contenteditable') && !/<(select|input|textarea)\b/.test(bl), 'aucun champ éditable ni réglage : ' + id);
  }
  const voisin = blocEdition(h, 'av');
  vrai(voisin.includes('data-act="dup"') && voisin.includes('data-act="menu-bloc"') && voisin.includes('contenteditable'), 'barre complète pour un voisin');
});

test('bloc illisible : titre de section plié en édition, seul « déplier » s\'ajoute à la barre réduite', () => {
  const m = monter({ title: 'Doc', pages: [{ id: 'p1', title: 'A', blocks: [
    { id: 'kc', type: 'h2', html: 'Section', folded: true }, { id: 'x1', type: 'note', variant: 'info', html: 'masqué' }] }] });
  m.ctx.console = { error: () => {} };
  const r0 = m.ctx.T.h2.rendu; m.ctx.T.h2.rendu = function (b) { if (b.id === 'kc') throw new Error('forcé'); return r0.apply(this, arguments); };
  const h = m.ctx.renderPage(m.d, { page: 0, view: 'edit', editor: {} });
  egal([...blocEdition(h, 'kc').matchAll(/data-act="([^"]+)"/g)].map((x) => x[1]), ['drag', 'up', 'down', 'del', 'fold'], 'déplier gardé');
  const ouvert = monter({ title: 'Doc', pages: [{ id: 'p1', title: 'A', blocks: [{ id: 'kc', type: 'h2', html: 'Section' }] }] });
  ouvert.ctx.console = { error: () => {} }; ouvert.ctx.T.h2.rendu = () => { throw new Error('forcé'); };
  egal([...ouvert.ctx.renderPage(ouvert.d, { page: 0, view: 'edit', editor: {} }).matchAll(/data-act="([^"]+)"/g)].map((x) => x[1]), ['drag', 'up', 'down', 'del', 'add-end'], 'section ouverte : pas de pli');
});

test('bloc illisible : libellé du type, sinon type brut échappé ; erreur et identifiant dans la console ; données inchangées', () => {
  const m = casse('note'), avant = JSON.stringify(m.d);
  m.ctx.renderPage(m.d, { page: 0, view: 'read' });
  egal(m.erreurs.map((a) => [a[1], a[2] && a[2].message]), [['kc', 'rendu forcé'], ['gc', 'rendu forcé']], 'console');
  egal(JSON.stringify(m.d), avant, 'document inchangé');
  delete m.ctx.T.note.label;
  const b = { id: 'kc', type: 'note', html: '' };
  vrai(m.ctx.renderBlock(b, m.d, m.ctx.renderCtx(m.d, {}), null).includes('Ce bloc (note) n'), 'type brut sans label');
  m.ctx.T['<i>x'] = { rendu: () => { throw new Error('x'); } };
  vrai(m.ctx.renderBlock({ id: 'z', type: '<i>x' }, m.d, m.ctx.renderCtx(m.d, {}), null).includes('Ce bloc (&lt;i&gt;x) n'), 'type brut échappé');
});

test('bloc illisible : omis de la page exportée, voisins gardés', () => {
  const { ctx, d } = casse('note');
  const h = ctx.renderPage(d, { page: 0, view: 'export' });
  vrai(!h.includes('bloc-illisible') && !h.includes('pas pu s\'afficher'), 'aucun cadre dans l\'export');
  for (const t of ['avant', 'enfant voisin', 'après']) vrai(h.includes(t), 'voisin exporté : ' + t);
});

test('bloc illisible : omis de Copier pour Office (HTML stylé et texte d\'un groupe), voisin gardé, console', () => {
  const m = casse('note', ['office', 'elements']), g = m.d.pages[0].blocks[2];
  const html = m.ctx.officeHtmlBloc(g, m.d, { page: 0 }), texte = m.ctx.officeTexte(m.ctx.officeBloc(g, m.d, { page: 0 }));
  vrai(html.includes('enfant voisin') && !html.includes('enfant cassé'), 'HTML : ' + html);
  vrai(texte.includes('enfant voisin') && !texte.includes('enfant cassé'), 'texte : ' + texte);
  vrai(!html.includes('pas pu s\'afficher') && !texte.includes('pas pu s\'afficher'), 'pas d\'alerte dans les sorties');
  egal(m.ctx.officeBloc(m.d.pages[0].blocks[1], m.d, { page: 0 }), [], 'bloc seul : aucun élément');
  egal(m.ctx.officeHtmlContenu(m.d.pages[0].blocks[1], m.d, { page: 0 }), '', 'bloc seul : aucun HTML');
  vrai(m.erreurs.length >= 3 && m.erreurs.every((a) => CASSES.includes(a[1])), 'console : identifiants');
});
