/* ---------- Famille carte et chronologie (types map et timeline) ---------- */
// Pas de facette office : Copier pour Office passe par les éléments neutres (officeHtmlElements) ou l'image préparée. Les aides
// partagées avec le moteur de carte (chView, choroPanel, mapShapeAlive, MapKit) et opt, tog, act restent dans 07-rendu.js.

// couleurs d'un point, d'une zone, d'un itinéraire ou d'un événement : valeur et nom (ici, pour la normalisation sans rendu)
var MK_COLORS = [['accent', 'Accent'], ['ok', 'Vert'], ['bad', 'Rouge'], ['warn', 'Orange'], ['info', 'Bleu']];

// carte : conteneur de la carte, liste des éléments en lecture ; outils et panneau « Éléments de la carte » en édition
function carteRendu(b, x) {
  var e = x.edit, editorUi = x.editor, d = x.d, f = x.f;
  var mh = +b.height || 420, mks = b.markers || [], zns = b.zones || [], rts = b.routes || [];
  var mll = function (m) { return (+m.lat).toFixed(4) + ', ' + (+m.lon).toFixed(4); };
  var rdist = function (r) { if (!MapKit) MapKit = ardoiseMapKit(); return MapKit.fmtDist(MapKit.pathLen(r.pts)); };
  var zdesc = function (z) { return z.shape === 'circle' ? 'cercle de ' + String(+(z.r / 1000).toFixed(2)).replace('.', ',') + ' km' : z.pts.length + ' sommets'; };
  var mapEl = '<div class="map" data-mapid="' + b.id + '"' + (e ? '' : ' data-state="' + esc(JSON.stringify({ view: b.view, bg: b.bg, markers: mks, zones: zns, routes: rts, choro: chView(b, d) || undefined, cities: b.cities !== false, countries: b.countries !== false, lock: !!b.lock, hideBg: !!b.hideBg, key: d.mapKey || undefined })) + '"') +
    ' tabindex="0" role="application" aria-label="Carte" style="height:' + mh + 'px"><div class="map-nojs">Carte interactive : JavaScript nécessaire pour l’afficher.</div></div>';
  if (!e) {
    var li = mks.map(function (m, i) { return '<li><button type="button" data-go="' + i + '"><span class="mdot c-' + esc(m.color || 'accent') + '"></span>' + esc(m.label || 'Point ' + (i + 1)) + '</button><span class="muted">' + mll(m) + '</span></li>'; })
      .concat(zns.map(function (z, i) { return '<li><button type="button" data-gz="' + i + '"><span class="zdot c-' + esc(z.color || 'accent') + (z.shape === 'circle' ? ' round' : '') + '"></span>' + esc(z.label || 'Zone ' + (i + 1)) + '</button>' + (z.shape === 'circle' ? '<span class="muted">' + zdesc(z) + '</span>' : '') + '</li>'; }))
      .concat(rts.map(function (r, i) {
        var nm = (r.names || []).filter(function (n) { return n; });
        return '<li><button type="button" data-gr="' + i + '"><span class="rdot c-' + esc(r.color || 'accent') + '"></span>' + esc(r.label || 'Itinéraire ' + (i + 1)) + '</button><span class="muted">' + [r.hideDist ? '' : rdist(r), nm.length ? esc(nm.join(' → ')) : ''].filter(Boolean).join(' · ') + '</span></li>';
      }));
    return '<div class="mapblk">' + mapEl + ((b.list && li.length) ? '<ol class="map-list">' + li.join('') + '</ol>' : '') + '</div>';
  }
  var colorSel = function (cls, attr, cur) { return '<select class="' + cls + '" data-b="' + b.id + '" ' + attr + ' title="Couleur">' + MK_COLORS.map(function (c) { return opt(c[0], cur || 'accent', c[1]); }).join('') + '</select>'; };
  var mapState = editorUi.map || {}, dk = mapState.draw === b.id ? mapState.kind : null, ed = mapState.editOf === b.id && mapShapeAlive(b, mapState.edit) ? mapState.edit : null;
  var tool = function (kind, label, title) { return '<button type="button" class="ub out" data-act="map-draw" data-kind="' + kind + '" aria-pressed="' + (dk === kind) + '" title="' + title + '">' + label + '</button>'; };
  var rtp = editorUi.routePaste, rtOpen = function (i) { return !!rtp && rtp.b === b.id && rtp.i === i; };
  var rtBox = function (i) {
    // zone de collage ouverte par le contexte d'édition : un nouvel itinéraire (i = -1) ou le remplacement de l'itinéraire i
    return rtOpen(i) ? '<div class="ch-paste rt-paste"><textarea class="ch-ta rt-ta" data-b="' + b.id + '" rows="5" spellcheck="false" placeholder="Une ligne par point : latitude, longitude (ex. 48.38, -4.47), puis un libellé facultatif après une tabulation ou un point-virgule. Un point sans libellé prend le nom d’un lieu de la carte à moins de 50 m."></textarea>' +
      '<div class="ch-r"><button type="button" class="ub" data-act="rt-import" data-i="' + i + '">' + (i < 0 ? 'Créer l’itinéraire' : 'Remplacer les points') + '</button></div></div>' : '';
  };
  var edBtn = function (kind, i) { return '<button type="button" class="mk-b" data-act="shape-edit" data-kind="' + kind + '" data-i="' + i + '" aria-pressed="' + (!!ed && ed.kind === kind && ed.i === i) + '" title="Modifier sur la carte">✎</button>'; };
  return '<div class="mapblk">' + mapEl +
    '<div class="map-tools"><div class="map-search"><input type="text" class="map-q" data-b="' + b.id + '" placeholder="Ajouter un point : ville, port, ou « 48.38, -4.47 »" autocomplete="off" spellcheck="false"><div class="map-res" hidden></div></div>' +
    '<button type="button" class="ub out" data-act="map-addmode" aria-pressed="' + (mapState.add === b.id) + '" title="Placer des points en cliquant sur la carte (Échap pour terminer)">＋ Point</button>' +
    tool('poly', '▱ Zone', 'Dessiner une zone sommet par sommet') + tool('circle', '○ Cercle', 'Dessiner une zone circulaire : centre puis rayon') + tool('route', '⤳ Itinéraire', 'Tracer un itinéraire étape par étape') +
    '<button type="button" class="ub out" data-act="ch-on" aria-pressed="' + !!b.choro + '" title="Colorer les pays selon une valeur (carte choroplèthe)">▦ Pays</button></div>' +
    '<p class="muted map-sum">' + (mks.length + zns.length + rts.length ? [mks.length ? mks.length + ' point' + (mks.length > 1 ? 's' : '') : '', zns.length ? zns.length + ' zone' + (zns.length > 1 ? 's' : '') : '', rts.length ? rts.length + ' itinéraire' + (rts.length > 1 ? 's' : '') : ''].filter(Boolean).join(' · ') + ' — cliquez sur la carte pour afficher la liste à gauche.' : 'Rien sur la carte : cherchez une ville ou un port, placez un point, dessinez une zone, un cercle ou un itinéraire.') + '</p>' +
    '<div class="mk-panel' + (editorUi.panelMin ? ' min' : '') + '" data-b="' + b.id + '"><div class="mk-panel-h"><span class="cheat-dot"></span><b>Éléments de la carte</b><span class="mk-cnt">' + (mks.length + zns.length + rts.length) + '</span><button type="button" data-act="panel-min" title="Réduire / afficher">' + (editorUi.panelMin ? '▸' : '–') + '</button></div>' +
    '<div class="mk-list">' + ((mks.length || zns.length || rts.length || b.choro) ? '' : '<p class="muted">Aucun élément pour l’instant.</p>') + choroPanel(b, d, editorUi) +
      (mks.length ? '<div class="mk-h">Points</div>' : '') + mks.map(function (m, i) {
        return '<div class="mk-item' + (ed && ed.kind === 'marker' && ed.i === i ? ' on' : '') + '"><div class="mk-l1"><span class="mdot c-' + esc(m.color || 'accent') + '"></span>' +
          '<input class="mk-in" data-b="' + b.id + '" data-mk="' + i + '" data-p="label" value="' + esc(m.label) + '" placeholder="Libellé du point">' +
          edBtn('marker', i) + '<button type="button" class="mk-b" data-go="' + i + '" title="Centrer la carte sur ce point">⌖</button><button type="button" class="mk-b" data-act="mk-del" data-i="' + i + '" title="Supprimer le point">×</button></div>' +
          '<div class="mk-l2">' + colorSel('mk-color', 'data-mk="' + i + '"', m.color) +
          '<input class="mk-in mk-ll" data-b="' + b.id + '" data-mk="' + i + '" data-p="ll" value="' + mll(m) + '" title="Latitude, longitude (Entrée pour valider)"></div></div>';
      }).join('') +
      (zns.length ? '<div class="mk-h">Zones</div>' : '') + zns.map(function (z, i) {
        return '<div class="mk-item' + (ed && ed.kind === 'zone' && ed.i === i ? ' on' : '') + '"><div class="mk-l1"><span class="zdot c-' + esc(z.color || 'accent') + (z.shape === 'circle' ? ' round' : '') + '"></span>' +
          '<input class="mk-in zn-in" data-b="' + b.id + '" data-zn="' + i + '" value="' + esc(z.label) + '" placeholder="Nom de la zone">' +
          edBtn('zone', i) + '<button type="button" class="mk-b" data-gz="' + i + '" title="Cadrer la carte sur cette zone">⌖</button><button type="button" class="mk-b" data-act="zone-del" data-i="' + i + '" title="Supprimer la zone">×</button></div>' +
          '<div class="mk-l2">' + colorSel('zn-color', 'data-zn="' + i + '"', z.color) +
          (z.shape === 'circle' ? '<span class="rd-u">rayon</span><input class="mk-in rd-in" data-b="' + b.id + '" data-zn="' + i + '" value="' + String(+(z.r / 1000).toFixed(2)).replace('.', ',') + '" title="Rayon en kilomètres (Entrée pour valider)"><span class="rd-u">km</span>'
            : '<span class="mk-n">' + z.pts.length + ' sommets</span>') + '</div></div>';
      }).join('') +
      '<div class="mk-h">Itinéraires</div>' + '<div class="ch-r"><button type="button" class="mk-b mk-t" data-act="rt-paste" data-i="-1" aria-pressed="' + rtOpen(-1) + '" title="Créer un itinéraire à partir d’une liste de coordonnées collée">Coller un itinéraire…</button></div>' + rtBox(-1) + rts.map(function (r, i) {
        return '<div class="mk-item' + (ed && ed.kind === 'route' && ed.i === i ? ' on' : '') + '"><div class="mk-l1"><span class="rdot c-' + esc(r.color || 'accent') + '"></span>' +
          '<input class="mk-in rt-in" data-b="' + b.id + '" data-rt="' + i + '" value="' + esc(r.label) + '" placeholder="Nom de l’itinéraire">' +
          edBtn('route', i) + '<button type="button" class="mk-b" data-gr="' + i + '" title="Cadrer la carte sur cet itinéraire">⌖</button><button type="button" class="mk-b" data-act="route-del" data-i="' + i + '" title="Supprimer l’itinéraire">×</button></div>' +
          '<div class="mk-l2">' + colorSel('rt-color', 'data-rt="' + i + '"', r.color) + '<span class="mk-n">' + r.pts.length + ' étapes · ' + rdist(r) + '</span>' +
          '<button type="button" class="mk-b mk-t" data-act="route-dist" data-i="' + i + '" aria-pressed="' + !r.hideDist + '" title="Afficher la distance sur la carte">km</button>' +
          '<button type="button" class="mk-b mk-t" data-act="rt-paste" data-i="' + i + '" aria-pressed="' + rtOpen(i) + '" title="Remplacer les étapes par une liste de coordonnées collée (nom et couleur gardés)">Remplacer les points…</button></div>' + rtBox(i) +
          ((ed && ed.kind === 'route' && ed.i === i) ? r.pts.map(function (pt, j) {
            return '<div class="mk-row st-row"><span class="st-n">' + (j + 1) + '</span><input class="mk-in st-in" data-b="' + b.id + '" data-rt="' + i + '" data-s="' + j + '" value="' + esc((r.names || [])[j] || '') + '" placeholder="' + (j === 0 ? 'Départ' : j === r.pts.length - 1 ? 'Arrivée' : 'Étape ' + (j + 1)) + ' (facultatif)">' +
              '<span class="st-ll">' + (+pt[0]).toFixed(3) + ', ' + (+pt[1]).toFixed(3) + '</span></div>';
          }).join('') : '') + '</div>';
      }).join('') + '</div></div></div>';
}
// types de lien entre deux événements (segs d'un événement : lien vers le suivant), plein par défaut
var CHRONO_LIENS = [['solid', 'Plein'], ['dashed', 'Tirets'], ['dotted', 'Pointillés'], ['gap', 'Plein coupé'], ['dgap', 'Tirets coupés'], ['none', 'Aucune']];
function chronoLien(v) { return CHRONO_LIENS.some(function (x) { return x[0] === v; }) ? v : 'solid'; }
// chronologie verticale (liens entre événements) ou horizontale (frise inclinée, fiches ou bulles en lecture)
function chronologieRendu(b, x) {
  var e = x.edit, f = x.f;
  var its = b.items || [];
  // lien relu dans sa liste au point d'insertion (classe s-…) : ce qui arrive par la synchronisation ne passe pas par normalize
  var segOf = function (k) { var it = its[k] || {}; var st = chronoLien(it.segs); return { st: st, base: st === 'gap' ? 'solid' : st === 'dgap' ? 'dashed' : st, cut: st === 'gap' || st === 'dgap', label: it.segl || '' }; };
  var segRow = function (k) {
    // ligne entre l'événement k et le suivant (verticale)
    var sg = segOf(k);
    if (!e && !sg.label && !sg.cut) return '';
    var rail = sg.cut ? '<span class="rl ca s-' + sg.base + '"></span><span class="rl cb s-' + sg.base + '"></span>' : '<span class="rl full s-' + sg.base + '"></span>';
    var body = e ? '<select class="tl-seg-sel" data-b="' + b.id + '" data-i="' + k + '" title="Type de ligne vers l’événement suivant">' + CHRONO_LIENS.map(function (x) { return opt(x[0], sg.st, x[1]); }).join('') + '</select>' +
        f('span', 'tl-seg-lbl', 'items.' + k + '.segl', sg.label, { rich: false, ph: 'Libellé du lien (facultatif)', nl: 1 })
      : '';
    return '<li class="tl-v-seg' + (sg.label || e ? ' has-l' : '') + '"><div class="tl-v-slab">' + (!e && sg.label ? '<span class="tl-seg-txt">' + esc(sg.label) + '</span>' : '') + '</div>' +
      '<div class="tl-v-rail">' + rail + '</div><div class="tl-v-sbody">' + body + '</div></li>';
  };
  var tlv = '<ol class="tl-v">' + its.map(function (it, i) {
    var up = i > 0 ? '<span class="rl up s-' + segOf(i - 1).base + '"></span>' : '', dn = i < its.length - 1 ? '<span class="rl dn s-' + segOf(i).base + '"></span>' : '';
    return '<li class="tl-v-item c-' + esc(it.color || 'accent') + '">' +
      ((e || it.date) ? f('div', 'tl-v-date', 'items.' + i + '.date', it.date, { rich: false, ph: 'Date', nl: 1 }) : '<div class="tl-v-date"></div>') +
      '<div class="tl-v-rail">' + up + dn + (e ? '<button type="button" class="tl-dot" data-act="tl-color" data-i="' + i + '" title="Changer la couleur"></button>' : '<i class="tl-dot"></i>') + '</div>' +
      '<div class="tl-v-body">' + f('div', 'tl-v-title', 'items.' + i + '.title', it.title, { ph: 'Titre de l’événement', nl: 1 }) +
      ((e || !isBlank(it.text)) ? f('div', 'tl-v-text', 'items.' + i + '.text', it.text, { ph: 'Description (facultative)', ml: 1, soft: 1 }) : '') +
      (e ? '<span class="tl-tools"><button type="button" data-act="tl-up" data-i="' + i + '" title="Monter">↑</button><button type="button" data-act="tl-down" data-i="' + i + '" title="Descendre">↓</button><button type="button" data-act="tl-ins" data-i="' + i + '" title="Insérer un événement dessous">+</button><button type="button" data-act="tl-del" data-i="' + i + '" title="Supprimer">×</button></span>' : '') +
      '</div></li>' + (i < its.length - 1 ? segRow(i) : '');
  }).join('') + '</ol>' + (e ? '<button class="add-item tl-add" type="button" data-act="tl-add">+ Événement</button>' : '');
  if (b.orient !== 'h') return '<div class="tl">' + tlv + '</div>';
  var det = its.filter(function (it) { return !isBlank(it.text); }), cardsOn = det.length && !b.noCards, tips = !e && !cardsOn;
  var tlh = '<div class="tl-h' + (tips ? ' tl-tips' : '') + (b.segPos === 'below' ? ' lb-below' : ' lb-above') + '"><div class="tl-h-in" style="--n:' + Math.max(1, its.length) + '">' + its.map(function (it, i) {
    var tt = textOf(it.title) || 'Événement ' + (i + 1);
    return '<div class="tl-h-item c-' + esc(it.color || 'accent') + (i === 0 ? ' first' : '') + (i === its.length - 1 ? ' last' : '') + '"' + (tips ? ' tabindex="0" aria-label="' + esc(tt + (it.date ? ', ' + it.date : '')) + '"' : '') + '>' +
      (!tips ? '' : '<div class="tl-h-tip" hidden>' + (it.date ? '<span class="tb-d">' + esc(it.date) + '</span>' : '') + '<b>' + (isBlank(it.title) ? esc(tt) : R(it.title)) + '</b>' + (isBlank(it.text) ? '' : '<div class="tb-x">' + R(it.text) + '</div>') + '</div>') +
      (i > 0 ? '<span class="tl-sl s-' + segOf(i - 1).base + (segOf(i - 1).cut ? ' cut' : '') + '"></span>' : '') +
      (i < its.length - 1 ? '<span class="tl-sr s-' + segOf(i).base + (segOf(i).cut ? ' cut' : '') + '"></span>' + (segOf(i).label ? '<span class="tl-h-seg" title="' + esc(segOf(i).label) + '">' + esc(segOf(i).label) + '</span>' : '') : '') +
      '<span class="tl-h-title">' + (isBlank(it.title) ? esc(tt) : R(it.title)) + '</span><i class="tl-dot"></i><span class="tl-h-date">' + esc(it.date) + '</span></div>';
  }).join('') + '</div></div>';
  if (e) return '<div class="tl">' + tlh + '<div class="tl-edit-h"><div class="mk-h">Événements (à modifier ici)</div>' + tlv + '</div></div>';
  return '<div class="tl">' + tlh + (cardsOn ? '<div class="tl-det">' + det.map(function (it) {
    return '<div class="tl-card c-' + esc(it.color || 'accent') + '"><div class="tl-card-h"><i class="tl-dot"></i><span class="tl-h-date">' + esc(it.date) + '</span></div><div class="tl-card-t">' + R(it.title) + '</div><div class="tl-card-x">' + R(it.text) + '</div></div>';
  }).join('') + '</div>' : '') + '</div>';
}
function carteReglages(b) {
  return '<select data-act="set" data-prop="height" title="Hauteur">' + opt(300, b.height, 'Petite') + opt(420, b.height, 'Moyenne') + opt(560, b.height, 'Grande') + '</select>' +
    '<select data-act="set" data-prop="bg" title="Fond affiché à l’ouverture">' + opt('vector', b.bg, 'Simplifié') + opt('plan', b.bg, 'Plan') + opt('sat', b.bg, 'Satellite') + '</select>' +
    tog('list', b.list, 'Liste', 'Afficher la liste des points et zones en lecture') + tog('countries', b.countries !== false, 'Pays', 'Afficher les noms des pays sur le fond simplifié (avec des données par pays, le réglage « Étiquettes » peut les afficher sur les pays colorés)') + tog('cities', b.cities !== false, 'Villes', 'Afficher les villes sur le fond simplifié') +
    tog('lock', b.lock, 'Figée', 'Lecture : empêcher de déplacer et de zoomer la carte') + tog('hideBg', b.hideBg, 'Fond fixe', 'Lecture : masquer le bouton de changement de fond');
}
function chronologieReglages(b) {
  return '<select data-act="set" data-prop="orient" title="Orientation">' + opt('v', b.orient || 'v', 'Verticale') + opt('h', b.orient || 'v', 'Horizontale (45°)') + '</select>' + (b.orient === 'h' ? '<select data-act="set" data-prop="segPos" title="Position des libellés de liens">' + opt('above', b.segPos || 'above', 'Libellés au-dessus') + opt('below', b.segPos || 'above', 'Libellés en dessous') + '</select>' + tog('noCards', !b.noCards, 'Fiches', 'Afficher les fiches de description sous la frise') : '') + act('tl-add', '+ événement', 'Ajouter un événement à la fin');
}
// éléments neutres : l'image préparée (opts.images) si elle existe, sinon le titre « Carte » et la liste des éléments ;
// aucun pour une carte au montage impossible (bloc illisible : image { omis: true }, imagesOffice)
function carteElements(b, x) {
  var images = x.images, image = x.image, txt = x.txt, para = x.para, out = [];
  if (images[b.id] && images[b.id].omis) return out;
  if (images[b.id]) { out.push(image(images[b.id], 'Carte')); return out; }
  var pts = (b.markers || []).map(function (m, i) { return { niveau: 0, segs: [txt(m.label || 'Point ' + (i + 1)), txt(' (' + (+m.lat).toFixed(4) + ', ' + (+m.lon).toFixed(4) + ')', { couleur: OFFICE_CLAIR.muted })] }; })
    .concat((b.zones || []).map(function (z, i) { return { niveau: 0, segs: [txt(z.label || 'Zone ' + (i + 1))] }; }))
    .concat((b.routes || []).map(function (r, i) { return { niveau: 0, segs: [txt(r.label || 'Itinéraire ' + (i + 1))] }; }));
  out.push(para([txt('Carte', { gras: true })]));
  if (pts.length) out.push({ t: 'liste', ordonnee: false, items: pts });
  return out;
}
// éléments neutres : l'image préparée si elle existe, sinon la liste des événements (date, titre, description)
function chronologieElements(b, x) {
  var images = x.images, image = x.image, txt = x.txt, gras = x.gras, S = x.S, out = [];
  if (images[b.id]) { out.push(image(images[b.id], 'Chronologie')); return out; }
  var evs = (b.items || []).map(function (it) {
    var segs = (it.date ? [txt(it.date + ' — ', { couleur: OFFICE_CLAIR.muted })] : []).concat(gras(S(it.title)));
    if (!officeVide(S(it.text))) segs = segs.concat([txt(' : ')], S(it.text));
    return { niveau: 0, segs: segs };
  });
  if (evs.length) out.push({ t: 'liste', ordonnee: false, items: evs });
  return out;
}

// saisie de la carte (facette saisie, 12-saisie.js) : libellés appliqués en direct, valeurs validées à la sortie (change) ;
// aucun champ de la carte n'est un .fld : ceux qu'aucune branche ne traitait restent ignorés (vrai rendu)
function carteSaisieFrappe(el, b) {
  if (el.matches('.mk-in[data-p=label]')) { b.markers[+el.dataset.mk].label = el.value; var mm = mapOf(b.id); if (mm) mm.setMarkers(b.markers); session.saisir(); return true; }
  if (el.matches('.map-q')) { mapSearch(el); return true; }
  if (el.matches('.ch-q')) { chSearch(el); return true; }
  if (el.matches('.ch-txt')) {
    // titre et unité : appliqués en direct (le centre, un nombre, à la validation)
    if (el.dataset.p === 'mid') return true;
    b.choro[el.dataset.p] = el.value; chRefresh(b); session.saisir(); return true;
  }
  if (el.matches('.ch-v') || el.matches('.ch-ta')) return true;
  if (el.matches('.rt-in')) { b.routes[+el.dataset.rt].label = el.value; var mr = mapOf(b.id); if (mr) mr.setRoutes(b.routes); session.saisir(); return true; }
  if (el.matches('.rd-in')) return true;
  if (el.matches('.st-in')) { var rr = b.routes[+el.dataset.rt]; if (!rr.names) rr.names = rr.pts.map(function () { return ''; }); rr.names[+el.dataset.s] = el.value; var ms = mapOf(b.id); if (ms) ms.setRoutes(b.routes); session.saisir(); return true; }
  if (el.matches('.zn-in')) { b.zones[+el.dataset.zn].label = el.value; var mz = mapOf(b.id); if (mz) mz.setZones(b.zones); session.saisir(); return true; }
  return false;
}
function carteSaisieChangement(el, b) {
  if (el.matches('.ch-v')) {
    var vid = el.dataset.id, nv = el.value.trim() === '' ? null : MapKit.choro.num(el.value);
    if (nv === null && el.value.trim() !== '') { toast('Valeur non reconnue : indiquez un nombre (ex. 12,5 ou 1 250)'); el.value = chRaw(b.choro.data[vid]); return true; }
    session.saisir(function () { b.choro.data[vid] = nv; }); session.valider(); el.value = chRaw(nv); chRefresh(b); return true;
  }
  if (el.matches('.ch-txt[data-p=mid]')) {
    var mv = el.value.trim() === '' ? null : MapKit.choro.num(el.value);
    if (mv === null && el.value.trim() !== '') { toast('Centre non reconnu : indiquez un nombre, ou laissez vide'); el.value = chRaw(b.choro.mid); return true; }
    keepView(b); session.modifier(function () { if (mv === null) delete b.choro.mid; else b.choro.mid = mv; }); return true;
  }
  if (el.matches('.ch-txt')) { session.valider(); return true; }
  if (el.matches('.ch-set')) {
    var sp = el.dataset.p, sv = el.value;
    keepView(b); session.modifier(function () {
      if (sp === 'src.k' || sp === 'src.v') { b.choro.src[sp.slice(4)] = +sv; return; }
      b.choro[sp] = sp === 'classes' ? +sv : sv; if (sp === 'pal' && (sv === 'perso' || sv === 'perso3')) b.choro.cols = [];
    }); return true;
  }
  if (el.matches('.ch-src')) {
    // source des valeurs : saisie dans la liste, ou un tableau du document (colonnes devinées)
    var tid = el.value, tb = null;
    doc.pages.forEach(function (pg) { blocsDe(pg.blocks, function (x) { if (x.id === tid) tb = x; }); });
    keepView(b); chPaste = null;
    session.modifier(function () { if (!tid || !tb) delete b.choro.src; else { var g = chGuessCols(tb); b.choro.src = { b: tid, k: g.k, v: g.v }; } }); return true;
  }
  if (el.matches('.ch-col')) {
    var ck = +el.dataset.k, cv0 = el.value;
    keepView(b); session.modifier(function () { var a = (b.choro.cols || []).slice(); while (a.length <= ck) a.push(null); a[ck] = cv0; b.choro.cols = a; }); return true;
  }
  if (el.matches('.rt-color')) { keepView(b); session.modifier(function () { b.routes[+el.dataset.rt].color = el.value; }); return true; }
  if (el.matches('.rd-in')) {
    var zi = +el.dataset.zn, km = parseFloat(el.value.replace(',', '.'));
    if (!(km > 0)) { toast('Rayon non reconnu : indiquez un nombre de kilomètres'); el.value = String(+(b.zones[zi].r / 1000).toFixed(2)).replace('.', ','); return true; }
    keepView(b); session.modifier(function () { b.zones[zi].r = Math.round(km * 1000); }); return true;
  }
  if (el.matches('.zn-color')) { keepView(b); session.modifier(function () { b.zones[+el.dataset.zn].color = el.value; }); return true; }
  if (el.matches('.mk-color')) { keepView(b); session.modifier(function () { b.markers[+el.dataset.mk].color = el.value; }); return true; }
  if (el.matches('.mk-in[data-p=ll]')) {
    var i2 = +el.dataset.mk, cc = parseLL(el.value);
    if (!cc) { toast('Coordonnées non reconnues. Format : latitude, longitude (ex. 48.38, -4.47)'); el.value = b.markers[i2].lat + ', ' + b.markers[i2].lon; return true; }
    keepView(b); session.modifier(function () { b.markers[i2].lat = cc.lat; b.markers[i2].lon = cc.lon; }); return true;
  }
  return false;   // réglages de la carte (select data-act=set…) : chemin commun
}
// résultats d'une recherche (lieux de .map-q, pays de .ch-q) : Entrée choisit, Échap vide, flèches parcourent
function carteRechercheTouche(el, e, choisir) {
  var res = el.parentNode.querySelector('.map-res'), n = (res._items || []).length;
  if (e.key === 'Enter') { e.preventDefault(); if (n) choisir(el, res._cur || 0); }
  else if (e.key === 'Escape') { el.value = ''; res.hidden = true; }
  else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && n) {
    e.preventDefault(); res._cur = Math.max(0, Math.min(n - 1, (res._cur || 0) + (e.key === 'ArrowDown' ? 1 : -1)));
    $$('.mi', res).forEach(function (m, j) { m.classList.toggle('act', j === res._cur); });
  }
  return true;
}
function carteSaisieTouche(el, b, e) {
  if (el.matches('.map-q')) return carteRechercheTouche(el, e, pickResult);
  if (el.matches('.ch-q')) return carteRechercheTouche(el, e, chPick);
  if (el.matches('.ch-v') && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter')) {
    // passer d'une valeur à l'autre au clavier (la valeur est validée en quittant le champ)
    e.preventDefault();
    var all = $$('.ch-v[data-b="' + el.dataset.b + '"]', app), ix = all.indexOf(el) + (e.key === 'ArrowUp' ? -1 : 1), nx = all[ix];
    if (nx) { nx.focus(); nx.select(); } else el.blur();
    return true;
  }
  if (el.matches('.mk-in')) { if (e.key === 'Enter') { e.preventDefault(); el.blur(); } return true; }
  return false;
}
// quitter une recherche masque ses résultats (après le clic sur un résultat)
function carteSaisieSortie(el) {
  if (!el.matches('.ch-q, .map-q')) return false;
  var res = el.parentNode.querySelector('.map-res'); setTimeout(function () { res.hidden = true; }, 150); return true;
}
// chronologie : style de la ligne vers l'événement suivant ; frise horizontale redessinée par minuteur pendant la frappe
function chronologieSaisieChangement(el, b) {
  if (!el.matches('.tl-seg-sel')) return false;
  var ti = +el.dataset.i; session.modifier(function () { if (el.value === 'solid') delete b.items[ti].segs; else b.items[ti].segs = el.value; }); return true;
}
var tlTimers = {};
function chronologieSaisieChamp(el, bl) {
  if (bl.orient !== 'h') return;
  clearTimeout(tlTimers[bl.id]); tlTimers[bl.id] = setTimeout(function () { var hb = $('.blk[data-id="' + bl.id + '"] .tl-h', app); if (hb) { var tmp = document.createElement('div'); tmp.innerHTML = rendreFormules(renderBlock(bl, doc, { page: doc.cur, view: 'read' }, null), false); var nh = tmp.querySelector('.tl-h'); if (nh) { hb.replaceWith(nh); Reader.tlFit($('.blk[data-id="' + bl.id + '"]', app)); } } }, 250);
}

// listes fermées d'une carte et d'une chronologie, à la normalisation (un document d'une version plus récente garde ses valeurs) :
// couleur hors de MK_COLORS ramenée à Accent sur chaque élément objet d'une liste
function couleursAdmises(liste) {
  (Array.isArray(liste) ? liste : []).forEach(function (o) {
    if (o && typeof o === 'object' && !MK_COLORS.some(function (c) { return c[0] === o.color; })) o.color = 'accent';
  });
}
function carteNormaliser(nb, b, newer) {
  if (newer) return;
  if (['vector', 'plan', 'sat'].indexOf(nb.bg) < 0) nb.bg = 'vector';
  couleursAdmises(nb.markers); couleursAdmises(nb.zones); couleursAdmises(nb.routes);
}
function chronologieNormaliser(nb, b, newer) {
  if (newer) return;
  if (nb.orient !== 'h') nb.orient = 'v';
  if (nb.segPos != null && nb.segPos !== 'above' && nb.segPos !== 'below') delete nb.segPos;
  couleursAdmises(nb.items);
  (Array.isArray(nb.items) ? nb.items : []).forEach(function (it) { if (it && typeof it === 'object' && it.segs != null && chronoLien(it.segs) !== it.segs) delete it.segs; });
}
// Types sûrs (05-document.js) : formes inutilisables retirées en silence, nombres lisibles convertis, libellé et couleur en texte
var CARTE_ELEMENT = { label: '', color: 'accent' };
// couple [lat, lon] de nombres (textes lisibles convertis), le même s'il l'est déjà ; sinon null
function carteCouple(p) {
  if (!Array.isArray(p) || p.length < 2) return null;
  var a = nombreLisible(p[0]), o = nombreLisible(p[1]);
  return a == null || o == null ? null : a === p[0] && o === p[1] ? p : [a, o].concat(p.slice(2));
}
// pts : couples gardés et leurs rangs dans pts ; pts lui-même si rien ne change
function carteCouples(pts) {
  var out = [], rangs = [], change = !Array.isArray(pts);
  (Array.isArray(pts) ? pts : []).forEach(function (p, i) { var c = carteCouple(p); if (c !== p) change = true; if (c) { out.push(c); rangs.push(i); } });
  return { pts: change ? out : pts, rangs: rangs };
}
// pays (choro) d'un autre genre que l'objet : carte sans pays (null)
function carteChoroSur(v) { return v == null || genreDe(v) === 'objet' ? v : null; }
function carteCopie(x) { var o = {}; for (var k in x) o[k] = x[k]; return o; }
function carteGarder(arr, garder) {
  var change = false, out = [];
  arr.forEach(function (x) { var g = genreDe(x) === 'objet' ? garder(corrigerSelon(x, CARTE_ELEMENT, CARTE_ELEMENT)) : null; if (g !== x) change = true; if (g) out.push(g); });
  return change ? out : arr;
}
function carteGarderPoints(arr) {
  return carteGarder(arr, function (m) {
    var lat = nombreLisible(m.lat), lon = nombreLisible(m.lon);
    if (lat == null || lon == null) return null;
    if (lat === m.lat && lon === m.lon) return m;
    m = carteCopie(m); m.lat = lat; m.lon = lon; return m;
  });
}
// cercle : centre et rayon strictement positif ; sinon polygone d'au moins 3 couples
function carteGarderZones(arr) {
  return carteGarder(arr, function (z) {
    if (z.shape === 'circle') {
      var c = carteCouple(z.c), r = nombreLisible(z.r);
      if (!c || r == null || r <= 0) return null;
      if (c === z.c && r === z.r) return z;
      z = carteCopie(z); z.c = c; z.r = r; return z;
    }
    var cp = carteCouples(z.pts);
    if (cp.pts.length < 3) return null;
    if (cp.pts === z.pts) return z;
    z = carteCopie(z); z.pts = cp.pts; return z;
  });
}
// itinéraire d'au moins 2 couples ; noms et positions d'étiquette des couples retirés partent avec eux, un nom non texte devient vide
function carteGarderItineraires(arr) {
  return carteGarder(arr, function (r) {
    var cp = carteCouples(r.pts), o = r;
    if (cp.pts.length < 2) return null;
    var auRang = function (l) { return cp.pts === r.pts ? l : cp.rangs.map(function (i) { return l[i]; }); };
    var copie = function () { if (o === r) o = carteCopie(r); return o; };
    if (cp.pts !== r.pts) copie().pts = cp.pts;
    if ('names' in r) {
      var nm = Array.isArray(r.names) ? auRang(r.names) : cp.pts.map(function () { return ''; });
      if (nm.some(function (n) { return typeof n !== 'string'; })) nm = nm.map(function (n) { return typeof n === 'string' ? n : ''; });
      if (nm !== r.names) copie().names = nm;
    }
    if ('np' in r) { if (!Array.isArray(r.np)) delete copie().np; else if (cp.pts !== r.pts) copie().np = auRang(r.np); }
    return o;
  });
}
T.map = { label: 'Carte', ic: '◎', desc: 'Points, zones, cercles, itinéraires · hors ligne ou plan / satellite', kw: 'carte map geo port ville zone cercle itineraire route trajet distance localisation monde', make: function () { return { height: 420, bg: 'vector', view: { lat: 30, lon: 10, z: 1.6 }, markers: [], zones: [], routes: [], list: true, cities: true, lock: false, hideBg: false }; }, sans: ['office', 'libelle'],
  formes: { markers: formeTableau(carteGarderPoints), zones: formeTableau(carteGarderZones), routes: formeTableau(carteGarderItineraires), choro: carteChoroSur },
  rendu: carteRendu, normaliser: carteNormaliser, reglages: carteReglages, elements: carteElements,
  saisie: { input: carteSaisieFrappe, change: carteSaisieChangement, keydown: carteSaisieTouche, focusout: carteSaisieSortie } };
T.timeline = { label: 'Chronologie', ic: '⟿', desc: 'Événements datés, verticale ou horizontale', kw: 'timeline chronologie frise evenements dates historique deroule',
    make: function () { return { orient: 'v', items: [{ date: '', title: '', text: '', color: 'accent' }, { date: '', title: '', text: '', color: 'accent' }, { date: '', title: '', text: '', color: 'accent' }] }; }, sans: ['office', 'libelle'],
  rendu: chronologieRendu, normaliser: chronologieNormaliser, reglages: chronologieReglages, elements: chronologieElements,
  saisie: { change: chronologieSaisieChangement, champ: chronologieSaisieChamp } };
