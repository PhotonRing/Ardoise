// Vérifications rapides du fichier assemblé (utilisées par la CI)
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../dist/ardoise.html', import.meta.url), 'utf8');
const grab = (id) => {
  const m = html.match(new RegExp(`<script id="${id}"[^>]*>([\\s\\S]*?)</script>`));
  if (!m) throw new Error(`balise #${id} introuvable`);
  return m[1];
};
new vm.Script(grab('ardoise-app'), { filename: 'ardoise-app.js' }); // erreur de syntaxe = échec
JSON.parse(grab('ardoise-geo'));
if (grab('ardoise-doc').trim() !== '{}') throw new Error('le document embarqué doit être vide ({})');
if (!/<style id="page-css">[\s\S]+?<\/style>/.test(html) || !/<style id="editor-css">[\s\S]+?<\/style>/.test(html)) throw new Error('styles manquants');
if (/\{\{[\w./-]+\}\}/.test(html)) throw new Error('marqueur de gabarit non remplacé');
console.log('dist/ardoise.html : OK');

// Migrations du format du document (src/js/05-migrations.js) : une étape par format, sans trou,
// et chaque document de scripts/fixtures/format-N.json donne exactement format-N.attendu.json
const js = (f) => readFileSync(new URL('../src/js/' + f, import.meta.url), 'utf8');
const VERSION = +(js('00-entete.js').match(/var VERSION = (\d+);/) || [])[1];
const escSrc = (js('00-entete.js').match(/var esc = [^\n]+/) || [])[0];
if (!VERSION || !escSrc) throw new Error('migrations : VERSION ou esc introuvable dans 00-entete.js');
const ctx = vm.createContext({});
vm.runInContext(`var VERSION = ${VERSION};\n${escSrc}\n${js('05-lignes.js')}\n${js('05-migrations.js')}\nthis.migrate = migrate; this.MIGRATIONS = MIGRATIONS; this.miroirFiltres = miroirFiltres;`, ctx, { filename: '05-migrations.js' });
for (let v = 1; v < VERSION; v++) {
  const n = ctx.MIGRATIONS.filter((m) => m.from === v).length;
  if (n !== 1) throw new Error(`migrations : ${n} étape(s) pour le format ${v} → ${v + 1} (une seule attendue)`);
}
if (ctx.MIGRATIONS.some((m) => !(m.from >= 1 && m.from < VERSION) || !m.desc)) throw new Error('migrations : étape hors des formats connus ou sans description');
const fixtures = readdirSync(new URL('./fixtures/', import.meta.url)).filter((f) => /^format-\d+\.json$/.test(f));
for (let v = 1; v < VERSION; v++) if (!fixtures.includes(`format-${v}.json`)) throw new Error(`migrations : scripts/fixtures/format-${v}.json manquant`);
const fx = (f) => JSON.parse(readFileSync(new URL('./fixtures/' + f, import.meta.url), 'utf8'));
const canon = (o) => JSON.stringify(o, (k, val) => (val && typeof val === 'object' && !Array.isArray(val) ? Object.fromEntries(Object.keys(val).sort().map((x) => [x, val[x]])) : val));
for (const f of fixtures) {
  const input = fx(f), before = JSON.stringify(input), r = ctx.migrate(input);
  if (JSON.stringify(input) !== before) throw new Error(`migrations : ${f} modifié en place (une copie est attendue)`);
  if (r.doc.v !== VERSION || r.newer) throw new Error(`migrations : ${f} n'arrive pas au format ${VERSION}`);
  if (canon(r.doc) !== canon(fx(f.replace('.json', '.attendu.json')))) throw new Error(`migrations : ${f} ne donne pas ${f.replace('.json', '.attendu.json')}\n${canon(r.doc)}`);
  if (ctx.migrate(r.doc).doc !== r.doc) throw new Error(`migrations : ${f} migré une seconde fois`);
}
// miroir des anciens filtres (format 7) : une version 1.23 relit les filtres à une valeur du document de référence format-6
{
  const f6 = fx('format-6.json'), m = ctx.miroirFiltres(ctx.migrate(f6).doc), anciens = ['tags', 'match', 'state', 'col', 'kbWho', 'kbPrio', 'kbDue', 'kbDueN', 'kbDueU', 'bloquees'];
  const pick = (b) => Object.fromEntries(anciens.filter((k) => k in b).map((k) => [k, b[k]]));
  if (canon(pick(m.pages[0].blocks[1])) !== canon(pick(f6.pages[0].blocks[1]))) throw new Error('miroir : anciens champs de format-6 (q1) non retrouvés\n' + canon(pick(m.pages[0].blocks[1])));
  const c = m.pages[0].blocks[2].cards[1];
  if (canon([c.tags, c.match, c.ttags, c.tmatch, c.tcol]) !== canon([['prod', 'client'], 'all', ['prod'], 'any', 'fait'])) throw new Error('miroir : carte de nombre de format-6 (q2)');
}
const future = { v: VERSION + 1, pages: [] }, rf = ctx.migrate(future);
if (!rf.newer || rf.doc !== future) throw new Error('migrations : un format plus récent doit être signalé et laissé intact');
console.log(`migrations : OK (format ${VERSION}, ${fixtures.length} document(s) de référence)`);

// Session du document (src/js/05-session.js) : seule elle réaffecte le document courant et écrit l'historique.
// Les anciens noms (change, snapshot, markDirty, consigner) et les anciennes variables d'historique ne reviennent pas.
const sansTextes = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/g, "''").replace(/\/\/[^\n]*/g, '');
const ANCIENS = [
  [/(^|[^.\w$])(change|snapshot|markDirty)\s*\(/, 'ancien nom'],
  [/\.consigner\b/, 'ancien nom'],
  [/\b(htimer|hpos|histMarks|restoreHist|histGo)\b/, 'ancienne variable d\'historique'],
  [/(^|[^.\w$])doc\s*=(?!=)/, 'réaffectation du document hors de la session'],
];
// Bancs navigateur : un test vérifie ce qui est visible (outils visibles, ordreEcran, ou getClientRects), jamais l'attribut hidden,
// que le CSS peut annuler (vérification c32 du lot 5) ; écrire hidden pour préparer une capture reste permis
{
  const dossier = new URL('../scripts/navigateur/', import.meta.url);
  for (const f of readdirSync(dossier).filter((x) => x.endsWith('.mjs'))) {
    readFileSync(new URL(f, dossier), 'utf8').split('\n').forEach((ligne, i) => {
      if (/\.hidden\b(?!\s*=[^=])/.test(ligne)) throw new Error(`bancs navigateur : lecture de .hidden dans ${f}:${i + 1} ; vérifier ce qui est visible (outils visibles, ordreEcran)`);
    });
  }
  console.log('bancs navigateur : OK (aucune lecture de .hidden)');
}
// Bancs navigateur : une attente à durée fixe après une action échoue de temps en temps sous charge (ticket 13 du lot 9) ;
// un nouveau sujet attend l'état avec jusqua (outils/attente.mjs). Les anciennes attentes sont plafonnées : le plafond
// ne fait que baisser, il suit le compte exact quand on en retire.
{
  const PLAFOND_ATTENTES = 491;
  const dossier = new URL('../scripts/navigateur/', import.meta.url);
  let n = 0;
  for (const f of readdirSync(dossier).filter((x) => x.endsWith('.mjs'))) {
    n += (readFileSync(new URL(f, dossier), 'utf8').match(/\battendre\(\s*\d+\s*\)|\bsetTimeout\(\s*\w+\s*,\s*\d+\s*\)/g) ?? []).length;
  }
  if (n > PLAFOND_ATTENTES) throw new Error(`bancs navigateur : ${n} attentes à durée fixe pour un plafond de ${PLAFOND_ATTENTES} ; attendre l'état avec jusqua(evalue, expr) de scripts/navigateur/outils/attente.mjs`);
  if (n < PLAFOND_ATTENTES) throw new Error(`bancs navigateur : ${n} attentes à durée fixe, moins que le plafond : baisser PLAFOND_ATTENTES à ${n} dans scripts/check.mjs`);
  console.log(`bancs navigateur : OK (${n} attentes à durée fixe, plafond atteint, aucune nouvelle)`);
}
// Bancs navigateur : échec connu (robustesse-pentest, décision C). La règle du lanceur est essayée ici sans Chromium,
// et la marque d'un sujet est un chemin de ticket relatif à la mémoire, jamais un chemin du poste.
{
  const { bilanSujet } = await import('./navigateur/outils/echec-connu.mjs');
  const T = 'specs/robustesse-pentest/issues/09-exemple.md';
  const egal = (cas, r, attendu) => { if (JSON.stringify(r) !== JSON.stringify(attendu)) throw new Error(`échec connu, ${cas} : ${JSON.stringify(r)} au lieu de ${JSON.stringify(attendu)}`); };
  egal('sujet vert sans marque', bilanSujet('s', undefined, []), { echecs: [], connus: [] });
  egal('sujet rouge sans marque', bilanSujet('s', undefined, ['[s] a']), { echecs: ['[s] a'], connus: [] });
  egal('sujet rouge marqué', bilanSujet('s', T, ['[s] a', '[s] b']), { echecs: [], connus: [`[s] échec connu (${T}) : [s] a | [s] b`] });
  egal('sujet vert marqué', bilanSujet('s', T, []), { echecs: [`[s] passe désormais : retirer la marque echecConnu (${T})`], connus: [] });
  const dossier = new URL('../scripts/navigateur/', import.meta.url);
  for (const f of readdirSync(dossier).filter((x) => x.endsWith('.mjs'))) {
    for (const m of readFileSync(new URL(f, dossier), 'utf8').matchAll(/export\s+const\s+echecConnu\s*=\s*([^;\n]*)/g)) {
      if (!/^'specs\/[\w-]+\/issues\/\d+-[\w-]+\.md'$/.test(m[1].trim())) throw new Error(`bancs navigateur : marque echecConnu de ${f} hors du motif 'specs/<spec>/issues/<NN>-<nom>.md' : ${m[1].trim()}`);
    }
  }
  console.log('bancs navigateur : OK (règle de l\'échec connu, marques au bon format)');
}
// Commentaires de src/js : trois lignes au plus (agents/standards.md). Les anciens plus longs sont plafonnés comme les
// attentes : le plafond ne fait que baisser, il suit le compte exact quand on en raccourcit un.
{
  const PLAFOND_COMMENTAIRES = 12;
  const longs = [];
  for (const f of readdirSync(new URL('../src/js/', import.meta.url)).filter((x) => x.endsWith('.js'))) {
    const s = js(f), ligne = (i) => s.slice(0, i).split('\n').length;
    for (const m of s.matchAll(/\/\*[\s\S]*?\*\//g)) if (m[0].split('\n').length > 3) longs.push(`${f}:${ligne(m.index)}`);
    let suite = 0;
    s.split('\n').forEach((l, i) => { if (/^\s*\/\//.test(l)) { if (++suite === 4) longs.push(`${f}:${i - 2}`); } else suite = 0; });
  }
  if (longs.length > PLAFOND_COMMENTAIRES) throw new Error(`commentaires : ${longs.length} de plus de trois lignes pour un plafond de ${PLAFOND_COMMENTAIRES} ; raccourcir le nouveau (${longs.join(', ')})`);
  if (longs.length < PLAFOND_COMMENTAIRES) throw new Error(`commentaires : ${longs.length} de plus de trois lignes, moins que le plafond : baisser PLAFOND_COMMENTAIRES à ${longs.length} dans scripts/check.mjs`);
  console.log(`commentaires : OK (${longs.length} anciens de plus de trois lignes, plafond atteint, aucun nouveau)`);
}
// Noms de premier niveau : tous les fichiers de src/js forment un seul script, un nom déclaré deux fois remplace le premier sans erreur
{
  const vus = new Map();
  for (const f of readdirSync(new URL('../src/js/', import.meta.url)).filter((x) => x.endsWith('.js')).sort()) {
    sansTextes(js(f)).split('\n').forEach((ligne, i) => {
      const m = ligne.match(/^(?:function\s*\*?\s*|var\s+|let\s+|const\s+)([\w$]+)/);
      if (!m) return;
      if (vus.has(m[1])) throw new Error(`noms : ${m[1]} déclaré dans ${vus.get(m[1])} et dans ${f}:${i + 1}`);
      vus.set(m[1], `${f}:${i + 1}`);
    });
  }
  console.log(`noms : OK (${vus.size} noms de premier niveau, aucun en double)`);
}
// Types de blocs : l'inscription T est le seul aiguillage. Pas de switch par type ni de ligne de famille dans les six points
// d'entrée communs, plus d'OFFICE_RENDUS ni de fichier 09-office-*.js (lot types-de-blocs, ticket 08)
{
  const fichiers = readdirSync(new URL('../src/js/', import.meta.url)).filter((x) => x.endsWith('.js'));
  const office = fichiers.filter((f) => /^09-office-.*\.js$/.test(f));
  if (office.length) throw new Error(`types de blocs : fichiers 09-office-*.js revenus (${office.join(', ')})`);
  for (const f of fichiers) if (/\bOFFICE_RENDUS\b/.test(sansTextes(js(f)))) throw new Error(`types de blocs : OFFICE_RENDUS revenu dans ${f}`);
  if (/\/\/ famille /.test(js('03-types-de-blocs.js'))) throw new Error('types de blocs : ligne de séparation de famille dans 03-types-de-blocs.js');
  const POINTS = [['07-rendu.js', 'renderBlock'], ['07-rendu.js', 'settings'], ['08-office.js', 'officeBloc'], ['08-office.js', 'officeHtmlContenu'],
    ['05-document.js', 'normBlocks'], ['05-libelle-etape.js', 'libelleNature']];
  for (const [f, nom] of POINTS) {
    const src = js(f), i = src.indexOf('\nfunction ' + nom + '(');
    if (i < 0) throw new Error(`types de blocs : ${nom} introuvable dans ${f}, adapter la vérification`);
    const corps = src.slice(i, src.indexOf('\n}\n', i));
    if (/switch\s*\(b\.type\)|\bcase '|\/\/ famille /.test(corps)) throw new Error(`types de blocs : switch, case ou ligne de famille dans ${nom} (${f})`);
  }
  console.log('types de blocs : OK (inscription seul aiguillage des six points d\'entrée)');
}
// Saisie par bloc : 12-saisie.js ne teste que les types communs et ne vise aucun champ propre à un type (lot saisie-par-bloc,
// ticket 06). Exceptions nommées, une fois chacune ; e.type est le type de l'événement, pas celui d'un bloc.
{
  const COMMUNS = ['table', 'list', 'check', 'cards'];
  const EXCEPTIONS = [["app.addEventListener('paste'", 'image'], ['function collerPlage(', 'texte']];
  const PREFIXES = /(?<![\w-])(mk|rt|zn|rd|st|map|ch|kb|tl|code|formule|img|q)-\w/;
  const fautesSaisie = (src) => {
    const fautes = [], vues = new Map();
    let fonction = '';
    src.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' ')).split('\n').forEach((brute, i) => {
      if (/^\S/.test(brute)) fonction = brute;
      const ligne = brute.replace(/(^|\s)\/\/\s.*$/, '');
      const p = ligne.match(PREFIXES);
      if (p) fautes.push(`12-saisie.js:${i + 1} : préfixe de champ propre à un type (${p[1]}-) : ${brute.trim()}`);
      for (const m of ligne.matchAll(/(?<![\w$.])([\w$]+\.)?type\s*[!=]==?\s*'([^']*)'/g)) {
        if (m[1] === 'e.' || COMMUNS.includes(m[2])) continue;
        const ex = EXCEPTIONS.findIndex(([f, t]) => t === m[2] && fonction.startsWith(f) && /^b\.type\s*===/.test(m[0]));
        if (ex >= 0 && !vues.has(ex)) { vues.set(ex, i); continue; }
        fautes.push(`12-saisie.js:${i + 1} : test du type '${m[2]}' : ${brute.trim()}`);
      }
      // appartenance du type à une liste : [...].indexOf(b.type), .includes(type) (aucun usage commun à admettre)
      const l = ligne.match(/\.(?:indexOf|includes)\(\s*([\w$]+\.)?type\s*\)/);
      if (l && l[1] !== 'e.') fautes.push(`12-saisie.js:${i + 1} : type testé dans une liste : ${brute.trim()}`);
    });
    return fautes;
  };
  const exprès = ["app.addEventListener('paste', function (e) {", "  if (b.type === 'image') x();", "  if (b.type === 'image') y();", '});',
    'function f(el, b) {', "  if (b.type !== 'map') return;", "  var c = $('.kb-card', el);", "  if (['map', 'timeline'].indexOf(b.type) >= 0) z();", "  if (L.includes(type)) z();", '}'];
  const attendues = fautesSaisie(exprès.join('\n')).map((f) => f.split(' ')[0]);
  if (attendues.join() !== '12-saisie.js:3,12-saisie.js:6,12-saisie.js:7,12-saisie.js:8,12-saisie.js:9') throw new Error(`saisie par bloc : le garde-fou ne refuse plus les lignes fautives écrites exprès (${attendues.join(', ')})`);
  const fautes = fautesSaisie(js('12-saisie.js'));
  if (fautes.length) throw new Error(`saisie par bloc : la saisie propre à un type revient dans 12-saisie.js (l'inscrire avec son type)\n${fautes.join('\n')}`);
  console.log('saisie par bloc : OK (12-saisie.js ne teste que table, list, check et cards, deux exceptions nommées)');
}
// Éléments insécables : les fichiers d'édition ne réécrivent pas la liste des éléments insécables ni celle des zones sans
// saisie automatique, ils lisent 11-elements-insecables.js (lot elements-insecables, ticket 05). span.pill seul est admis.
{
  const EDITION = ['11-focus-curseur.js', '12-saisie.js', '12-bloc-texte.js', '15-formules.js', '16-interface.js', '16-pastille-clavier.js'];
  const REMEDE = 'lire 11-elements-insecables.js (ELEMENTS_INSECABLES, ZONES_SANS_SAISIE_AUTO, estInsecable)';
  const fautesInsecables = (f, src) => {
    const fautes = [];
    let avant = '';
    src.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' ')).split('\n').forEach((brute, i) => {
      const ligne = brute.replace(/(^|\s)\/\/\s.*$/, '');
      for (const [, , s] of ligne.matchAll(/(['"`])((?:\\.|(?!\1).)*)\1/g)) {
        if (!/\bspan\.pill\b/.test(s)) continue;
        if (/\bspan\.formule\b/.test(s) || /(^|[\s,(>+~])code(?![\w-])/.test(s)) fautes.push(`${f}:${i + 1} : liste en dur dans une chaîne : ${brute.trim()}`);
      }
      const pill = /classList\.contains\(\s*['"]pill['"]\s*\)/, formule = /classList\.contains\(\s*['"]formule['"]\s*\)/;
      const suite = /(\|\||&&)\s*$/.test(avant) ? avant + ligne : ligne;   // condition coupée après || ou &&
      if (pill.test(suite) && formule.test(suite) && (pill.test(ligne) || formule.test(ligne)))
        fautes.push(`${f}:${i + 1} : test en dur de la pastille et de la formule : ${brute.trim()}`);
      avant = ligne;
    });
    return fautes;
  };
  const exprès = ["var A = 'span.pill, span.formule';", "if (n.closest('code, span.pill')) x();", "var B = ['span.pill'].concat(['code', 'a']).join(', ');",
    "var C = 'span.pill', D = 'span.formule', E = n.closest('a, span.pill');", "// $$('span.pill, span.formule', el)",
    "if (n.classList.contains('pill') ||", "    n.classList.contains('formule')) y();", "if (n.classList.contains('pill')) z();",
    "/* 'span.pill, code' */ var F = 'span.pill > code';", 'var G = "span.formule, span.pill, a";'];
  const obtenues = fautesInsecables('x.js', exprès.join('\n')).map((f) => f.split(' ')[0]);
  if (obtenues.join() !== 'x.js:1,x.js:2,x.js:7,x.js:9,x.js:10') throw new Error(`éléments insécables : le garde-fou ne refuse plus les lignes fautives écrites exprès (${obtenues.join(', ')})`);
  const fautes = EDITION.flatMap((f) => fautesInsecables(f, js(f)));
  if (fautes.length) throw new Error(`éléments insécables : liste en dur revenue dans un fichier d'édition (${REMEDE})\n${fautes.join('\n')}`);
  console.log(`éléments insécables : OK (${EDITION.length} fichiers d'édition sans liste en dur de la pastille, de la formule et du code)`);
}
for (const f of readdirSync(new URL('../src/js/', import.meta.url)).filter((x) => x.endsWith('.js') && x !== '05-session.js')) {
  sansTextes(js(f)).split('\n').forEach((ligne, i) => {
    for (const [re, quoi] of ANCIENS) if (re.test(ligne)) throw new Error(`session : ${quoi} dans ${f}:${i + 1} : ${ligne.trim()}`);
  });
}
console.log('session : OK (aucun ancien nom ni réaffectation du document hors de la session)');
