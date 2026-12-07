// Corrections de la normalisation trouvées par la sonde de robustesse (robustesse-pentest, ticket 04 ; sujet navigateur
// sonde-robustesse) : chaque champ remplacé par un autre genre s'ouvre sans erreur et sans bloc illisible.
import { monter, test, egal, vrai } from './commun.mjs';

const doc1 = (...blocks) => ({ title: 'Doc', pages: [{ id: 'p1', title: 'Accueil', blocks }] });
// document ouvert puis rendu en lecture et en édition ; rend le bloc id et les erreurs de rendu (cadres compris)
function ouvrir(bloc) {
  const { ctx, d } = monter(doc1(bloc)), erreurs = [];
  ctx.console = { error: (...a) => erreurs.push(a.map((x) => (x && x.message) || String(x)).join(' ')), log() {}, warn() {} };
  for (const view of ['read', 'edit']) if (ctx.renderPage(d, { page: 0, view, editor: {} }).includes('bloc-illisible')) erreurs.push('cadre ' + view);
  return { b: d.pages[0].blocks[0], erreurs };
}

test('sonde : tableau sans ligne, gardé tel quel (Office et .docx n\'en écrivent rien), il s\'affiche', () => {
  const { b, erreurs } = ouvrir({ id: 't', type: 'table', rows: [] });
  egal(erreurs, [], 'rendu sans erreur');
  egal(b.rows, [], 'lignes gardées');
});

test('sonde : carte aux pays (choro) d\'un autre genre que l\'objet, elle s\'affiche sans pays', () => {
  for (const v of ['x', 7, [], true]) {
    const { b, erreurs } = ouvrir({ id: 'm', type: 'map', choro: v });
    egal(erreurs, [], 'rendu sans erreur pour ' + JSON.stringify(v));
    egal(b.choro, null, 'pays retirés pour ' + JSON.stringify(v));
  }
  egal(ouvrir({ id: 'm', type: 'map', choro: { pal: 'bleu', data: {} } }).b.choro.pal, 'bleu', 'objet gardé');
});

test('sonde : requête au tri (sortBy, sortDir) d\'un autre genre que le texte, il est remis à vide', () => {
  for (const v of [7, {}, [], null]) {
    const { b, erreurs } = ouvrir({ id: 'q', type: 'query', src: 'facts', sortBy: v, sortDir: v });
    egal(erreurs, [], 'rendu sans erreur pour ' + JSON.stringify(v));
    egal([b.sortBy, b.sortDir], ['', ''], 'tri remis à vide pour ' + JSON.stringify(v));
  }
  egal(ouvrir({ id: 'q', type: 'query', sortBy: 'c:nom', sortDir: 'desc' }).b.sortBy, 'c:nom', 'texte gardé');
});

test('sonde : requête aux cartes de nombre (cards) d\'un autre genre que le tableau, le document s\'ouvre', () => {
  for (const v of ['x', 7, {}]) {
    const { b, erreurs } = ouvrir({ id: 'q', type: 'query', view: 'list', src: 'check', cards: v });
    egal(erreurs, [], 'rendu sans erreur pour ' + JSON.stringify(v));
    vrai(Array.isArray(b.cards) && b.cards.length === 1, 'carte par défaut pour ' + JSON.stringify(v));
  }
});
