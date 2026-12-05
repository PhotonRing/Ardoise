/* ---------- Document ---------- */
var doc, mode = 'view', freshDoc = false;
function attach(d) {
  // « doc.blocks » désigne les blocs de la page affichée ; « doc.cur » (page affichée) n'est pas enregistré
  if (!Object.getOwnPropertyDescriptor(d, 'cur')) Object.defineProperty(d, 'cur', { value: 0, writable: true, enumerable: false, configurable: true });
  Object.defineProperty(d, 'blocks', { get: function () { return d.pages[d.cur].blocks; }, set: function (v) { d.pages[d.cur].blocks = v; }, enumerable: false, configurable: true });
  return d;
}
/* Identifiants sûrs : un identifiant entre brut dans les attributs du rendu (data-id, data-b, href="#b-…"), il est donc
   validé à l'entrée (normalize, réception de la synchronisation) et jamais échappé aux points d'insertion. Hors du motif,
   il est remplacé par une empreinte de lui-même : deux copies qui reçoivent le même identifiant posent le même remplaçant. */
var ID_SUR = /^[A-Za-z0-9_-]{1,64}$/;
function idValide(v) { return typeof v === 'string' && ID_SUR.test(v); }
function idSur(v) {
  if (idValide(v)) return v;
  var s = typeof v === 'string' ? v : JSON.stringify(v) + '', h1 = 0x811c9dc5, h2 = 0x01000193;   // deux FNV-1a 32 bits, graines différentes
  for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 0x01000193); h2 = Math.imul(h2 ^ c, 0x01000193); }
  return 'x' + (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36);
}
// portée d'une requête ('pg:<page>' ou 'sec:<page>/<bloc>') : identifiants passés par idSur, pour rester reliée
function porteeSure(sc) {
  var m = typeof sc === 'string' && sc.match(/^(?:pg:(.+)|sec:([^/]+)\/(.+))$/);
  return !m ? sc : m[1] ? 'pg:' + idSur(m[1]) : 'sec:' + idSur(m[2]) + '/' + idSur(m[3]);
}
/* Parcourt une valeur JSON et appelle poser(objet, clé, valeur sûre, chemin) pour chaque identifiant à remplacer : toute
   clé id présente (blocs, enfants, pages, colonnes et cartes du kanban, cartes et filtres de requête, bloc d'une version
   plus récente), et les références qui en dépendent : dépendances d'une carte (dep, remplacé en entier), tableau source
   d'une carte (choro.src.b), portée d'une requête (scope). chemin : clés et rangs depuis la racine jusqu'à l'objet.
   Pur : sert à normalize et à la réception de la synchronisation. */
function corrigerIds(racine, poser) {
  (function voir(x, chemin) {
    if (Array.isArray(x)) { x.forEach(function (e, i) { voir(e, chemin.concat([i])); }); return; }
    if (!x || typeof x !== 'object') return;
    if (x.id != null && !idValide(x.id)) poser(x, 'id', idSur(x.id), chemin);
    if (Array.isArray(x.dep) && x.dep.some(function (d) { return !idValide(d); })) poser(x, 'dep', x.dep.map(idSur), chemin);
    if (typeof x.scope === 'string' && porteeSure(x.scope) !== x.scope) poser(x, 'scope', porteeSure(x.scope), chemin);
    var src = x.choro && typeof x.choro === 'object' && x.choro.src;
    if (src && typeof src === 'object' && src.b != null && !idValide(src.b)) poser(src, 'b', idSur(src.b), chemin.concat(['choro', 'src']));
    Object.keys(x).forEach(function (k) { if (x[k] && typeof x[k] === 'object') voir(x[k], chemin.concat([k])); });
  })(racine, []);
}
function normBlocks(arr, newer) {
  var out = [];
  (arr || []).forEach(function (b) {
    if (!b || typeof b !== 'object') return;
    if (b.type === 'p' && !newer) { b = JSON.parse(JSON.stringify(b)); paragrapheEnTexte(b); }   // ancien paragraphe (JSON écrit à la main, collé, reçu) : 05-lignes.js
    if (!T[b.type]) { if (newer) out.push(b); return; }   // bloc d'une version plus récente : gardé intact (lecture seule)
    var nb = T[b.type].make();
    for (var k in b) nb[k] = b[k];
    // normalisation propre au type : facette normaliser de l'inscription (absence déclarée : rien)
    var nz = facette(nb.type, 'normaliser');
    if (nz) nz(nb, b, newer);
    nb.id = b.id || uid(); out.push(nb);
    if (nb.type === 'group') {
      // groupe : ses blocs, un seul niveau ; un bloc refusé dans un groupe est remis dans la page juste après lui
      var dedans = [], dehors = [];
      (Array.isArray(b.blocks) ? b.blocks : []).forEach(function (c) { (c && HORS_GROUPE[c.type] ? dehors : dedans).push(c); });
      nb.blocks = normBlocks(dedans, newer); nb.folded = !!nb.folded; nb.title = String(nb.title || '');
      Array.prototype.push.apply(out, normBlocks(dehors, newer));
    }
  });
  return out;
}
function normalize(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
  if (!Array.isArray(d.pages) && Array.isArray(d.blocks)) {
    // forme courte d'un document d'une seule page (JSON copié ou écrit à la main), acceptée quel que soit le format
    var one = {}; for (var k in d) if (k !== 'blocks' && k !== 'pageTitle') one[k] = d[k];
    one.pages = [{ title: d.pageTitle || '', blocks: d.blocks }]; d = one;
  }
  var mg = migrate(d); d = mg.doc;   // 05-migrations.js
  if (!Array.isArray(d.pages)) return null;
  var out = { v: mg.newer ? mg.from : VERSION, id: d.id || uid() + uid(), title: d.title || '', palette: d.palette || 'ambre', typo: d.typo || 'display',
    width: +d.width || 820, theme: d.theme || 'auto', savedAt: d.savedAt || null, nav: d.nav || 'auto', pages: [] };
  d.pages.forEach(function (pg) {
    if (!pg || !Array.isArray(pg.blocks)) return;
    var np = { id: pg.id || uid(), title: String(pg.title || ''), blocks: normBlocks(pg.blocks, mg.newer) };
    // niveau dans l'arborescence : au plus un de plus que la page qui précède
    var lv = Math.min(Math.max(0, Math.floor(+pg.lv) || 0), out.pages.length ? (+out.pages[out.pages.length - 1].lv || 0) + 1 : 0, 8);
    if (lv) np.lv = lv;
    out.pages.push(np);
  });
  if (!out.pages.length) out.pages.push({ id: uid(), title: '', blocks: [] });
  attach(out);
  // format plus récent que cet éditeur : lecture seule (le fichier d'origine sert à la mise à jour, voir applyUpdate)
  if (mg.newer) Object.defineProperty(out, 'newer', { value: mg.from, enumerable: false, configurable: true });
  if (d.mapKey) out.mapKey = String(d.mapKey);
  // synchronisation entre copies : configuration et état, hors du contenu (voir 24-synchronisation.js)
  if (d.sync && typeof d.sync === 'object' && typeof d.sync.key === 'string' && typeof d.sync.relay === 'string') synSetCfg(out, { relay: d.sync.relay, key: d.sync.key, seq: +d.sync.seq || 0, state: d.sync.state || null, pending: Array.isArray(d.sync.pending) ? d.sync.pending : [] });
  if (d.tags && typeof d.tags === 'object') {
    // registre des pastilles : nom → couleur
    var tg = {}; for (var tk in d.tags) { var c = d.tags[tk] && Math.floor(+d.tags[tk].c); if (tagKey(tk) === tk && c >= 0 && c < TAG_COLORS) tg[tk] = { c: c }; }
    if (Object.keys(tg).length) out.tags = tg;
  }
  if (d.lock && d.lock.hash && d.lock.salt) {
    out.lock = { salt: d.lock.salt, hash: d.lock.hash, iter: +d.lock.iter || 210000 };
    if (d.lock.enc && d.lock.encSalt) { out.lock.enc = true; out.lock.encSalt = d.lock.encSalt; out.lock.encIter = +d.lock.encIter || ENC_ITER; }
  }
  corrigerIds(out, function (o, k, v) { o[k] = v; });   // identifiants sûrs : document, pages, blocs et sous-objets, références
  return out;
}
var TEMPLATES_V = 9;   // format dans lequel les modèles (04-modeles.js) sont écrits : s'il change, ils passent par les migrations
function template(kind) { var t = TEMPLATES[kind](); t.v = TEMPLATES_V; return t; }
var sealed = null, origStored = '';   // fichier chiffré en attente du mot de passe
function loadInitial() {
  var raw = $('#ardoise-doc').textContent.trim(), d = null, j = null; origStored = raw;
  try { j = JSON.parse(raw); } catch (e) { j = null; }
  if (j && j.enc && j.enc.ct) { sealed = j; return null; }
  try { d = normalize(j); } catch (e) { d = null; }
  if (!d) { d = normalize(template('tour')); d.id = uid() + uid(); freshDoc = true; }
  return d;
}
/* Parcours des blocs d'une page, enfants des groupes compris (un seul niveau) : fn(bloc, liste qui le contient, position
   dans cette liste, groupe parent ou null), les enfants d'un groupe juste après lui. Pur : sert aussi aux bancs. */
function blocsDe(blocks, fn) {
  (blocks || []).forEach(function (b, i) {
    fn(b, blocks, i, null);
    if (b && b.type === 'group' && Array.isArray(b.blocks)) b.blocks.forEach(function (c, j) { fn(c, b.blocks, j, b); });
  });
}
// liste plate des blocs d'une page, enfants compris
function tousBlocs(blocks) { var out = []; blocsDe(blocks, function (b) { out.push(b); }); return out; }
// où est le bloc id parmi les blocs d'une page : { b, liste, i, parent } (parent : le groupe qui le contient, sinon null), ou null
function ouEst(blocks, id) {
  var r = null;
  blocsDe(blocks, function (b, liste, i, parent) { if (!r && b && b.id === id) r = { b: b, liste: liste, i: i, parent: parent }; });
  return r;
}
// page qui contient un bloc, enfants des groupes compris (-1 sinon)
function pageDuBloc(pages, bid) { for (var i = 0; i < pages.length; i++) if (ouEst(pages[i].blocks, bid)) return i; return -1; }
// copie profonde d'un bloc, identifiant neuf pour lui et pour chaque bloc qu'il contient
function copieBloc(b) {
  var c = JSON.parse(JSON.stringify(b)); c.id = uid();
  if (c.type === 'group' && Array.isArray(c.blocks)) c.blocks.forEach(function (x) { x.id = uid(); });
  return c;
}
/* Ranger les blocs d'une page dans ses groupes : chaque geste rend false (ou null) sans rien changer s'il est refusé.
   Un groupe vidé reste en place ; les types de HORS_GROUPE n'entrent jamais dans un groupe. */
// déplace le bloc bid avant ou après le bloc cible.id (de la page ou d'un groupe), ou à la fin du groupe cible.dans
function rangerBloc(blocks, bid, cible) {
  var o = ouEst(blocks, bid), t = ouEst(blocks, cible.dans || cible.id); if (!o || !t || t.b === o.b) return false;
  if (cible.dans && (t.b.type !== 'group' || t.parent)) return false;
  var dest = cible.dans ? t.b.blocks : t.liste;
  if (dest !== blocks && HORS_GROUPE[o.b.type]) return false;
  o.liste.splice(o.i, 1);
  dest.splice(cible.dans ? dest.length : dest.indexOf(t.b) + (cible.before ? 0 : 1), 0, o.b);
  return true;
}
// sort un bloc de son groupe : juste après le groupe, ou juste avant
function sortirDuGroupe(blocks, bid, avant) {
  var o = ouEst(blocks, bid); if (!o || !o.parent) return false;
  o.liste.splice(o.i, 1); blocks.splice(blocks.indexOf(o.parent) + (avant ? 0 : 1), 0, o.b);
  return true;
}
// enveloppe un bloc de la page dans un groupe neuf, sans titre, placé à sa place ; rend le groupe
function mettreDansGroupe(blocks, bid) {
  var o = ouEst(blocks, bid); if (!o || o.parent || HORS_GROUPE[o.b.type]) return null;
  var g = mk('group', {}); g.blocks = [o.b]; blocks.splice(o.i, 1, g);
  return g;
}
// remet les blocs d'un groupe à sa place, dans l'ordre, et retire le groupe
function degrouper(blocks, gid) {
  var o = ouEst(blocks, gid); if (!o || o.parent || o.b.type !== 'group') return false;
  Array.prototype.splice.apply(blocks, [o.i, 1].concat(o.b.blocks));
  return true;
}
function byId(id) { var o = ouEst(doc.blocks, id); return o ? o.b : null; }
// position d'un bloc de la page affichée : { liste, i, parent } (liste : la page ou le groupe qui le contient), ou null
function position(b) { var o = b ? ouEst(doc.blocks, b.id) : null; return o && o.b === b ? o : null; }
// position au premier niveau seulement (-1 pour un bloc d'un groupe) : ses appels ne reçoivent que des blocs de la page, un enfant passe par position
function idx(b) { return doc.blocks.indexOf(b); }
function getPath(o, k) { var p = k.split('.'); for (var i = 0; i < p.length; i++) { if (o == null) return undefined; o = o[p[i]]; } return o; }
function ligneVide(l) { return l.every(function (v) { return !v; }); }   // ligne (ou colonne) de tableau sans texte
function setPath(o, k, v) { var p = k.split('.'); for (var i = 0; i < p.length - 1; i++) o = o[p[i]]; o[p[p.length - 1]] = v; }
function docTitle() {
  var h = doc.pages[0].blocks.filter(function (b) { return b.type === 'header'; })[0];
  return (h && titreTexte(h.title)) || doc.title || 'Sans titre';   // formule lue $source$ (nom du fichier)
}
// titre du document dans le <title> du fichier enregistré et de la page exportée : formules retirées (titreFenetre)
function titreFenetreDocument() {
  var h = doc.pages[0].blocks.filter(function (b) { return b.type === 'header'; })[0];
  return (h && titreFenetre(h.title)) || doc.title || 'Sans titre';
}
// nom de fichier lisible tiré d'un titre : sans accents ni caractère interdit, 60 caractères au plus ('page' s'il ne reste rien)
function nomDeFichier(titre) { return String(titre || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'page'; }
function fileName() {
  var s = nomDeFichier(docTitle());
  if (!/\.html?$/i.test(s)) s = s + '.html';
  return s;
}
// nom du fichier local d'où la page est ouverte (dernier segment décodé de l'adresse) ; null hors d'un fichier local
function nomFichierOuvert(adresse) {
  var m = /^file:\/\/[^?#]*/i.exec(String(adresse || '')); if (!m) return null;
  var nom = m[0].slice(m[0].lastIndexOf('/') + 1);
  try { nom = decodeURIComponent(nom); } catch (_) {}
  return nom.normalize('NFC');
}
// nom proposé au sélecteur : la poignée gardée ; poignée écartée, le fichier ouvert (sinon son ancien nom) ; sinon le titre
function nomPropose(nomPoignee, nomEcarte, adresse, nomTitre) { return nomPoignee || (nomEcarte != null ? nomFichierOuvert(adresse) || nomEcarte : nomTitre); }
// la poignée porte-t-elle le nom du fichier ouvert ? Casse ignorée (Windows, macOS), accents comparés en NFC (macOS les décompose)
function memeNomQueFichierOuvert(nomPoignee, adresse) {
  var nom = nomFichierOuvert(adresse); if (nom === null) return true;
  return String(nomPoignee || '').normalize('NFC').toLowerCase() === nom.toLowerCase();
}

