/* ---------- Bloc kanban ---------- */
// Colonnes de cartes (titre, description, échéance, responsable et priorité facultatifs). Les cartes se déplacent par
// glisser-déposer ou par « Déplacer vers… », en édition comme en lecture (le déplacement est enregistré).
function kbNewCard() { return { id: uid(), title: '', html: '', due: '', who: '' }; }
// priorité : P1 (haute, cadre rouge), P2 (moyenne, orange), P3 (basse, bleu) ; absente par défaut
var KB_PRIO = { p1: 'haute', p2: 'moyenne', p3: 'basse' };
// priorité admise : clé propre de KB_PRIO (une clé héritée, constructor ou toString, n'en est pas une)
function kbPrioValide(p) { return typeof p === 'string' && Object.prototype.hasOwnProperty.call(KB_PRIO, p); }
function kbPrio(p) { return kbPrioValide(p) ? '<span class="kb-prio ' + p + '" title="Priorité ' + KB_PRIO[p] + '">' + p.toUpperCase() + '</span>' : ''; }
function kbToday(n, u) {
  // date du jour (aaaa-mm-jj), ou dans n jours (u = 'j'), semaines ('s') ou mois ('m')
  var d = new Date(); d.setHours(12, 0, 0, 0);
  if (n) { if (u === 'm') d.setMonth(d.getMonth() + n); else d.setDate(d.getDate() + n * (u === 's' ? 7 : 1)); }
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
}
function kbDate(iso, long) {
  // aaaa-mm-jj → « 12 mars 2025 » (long) ou « 12/03/2025 »
  var m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); if (!m) return String(iso || '');
  if (!long) return m[3] + '/' + m[2] + '/' + m[1];
  try { return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }); } catch (_) { return m[3] + '/' + m[2] + '/' + m[1]; }
}
function kbParseDate(text, today) {
  // date saisie (j/m, j/m/aa, j/m/aaaa ; séparateurs / . - ; jour avant mois) → « aaaa-mm-jj », '' si vide, null si impossible
  var t = String(text || '').trim(); if (!t) return '';
  var m = t.match(/^(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{2}|\d{4}))?$/); if (!m) return null;
  var y = m[3] ? +m[3] + (m[3].length === 2 ? 2000 : 0) : +String(today).slice(0, 4), mo = +m[2], j = +m[1];
  var d = new Date(Date.UTC(y, mo - 1, j)); d.setUTCFullYear(y);
  if (d.getUTCFullYear() !== y || d.getUTCMonth() !== mo - 1 || d.getUTCDate() !== j) return null;
  return ('000' + y).slice(-4) + '-' + ('0' + mo).slice(-2) + '-' + ('0' + j).slice(-2);
}
function kbLate(iso, last) {
  // échéance passée (hors dernière colonne, considérée comme « terminé »)
  if (!iso || last) return false;
  return iso < kbToday();
}
function kbWho(name) {
  var n = String(name || '').trim(); if (!n) return '';
  return '<span class="kb-who"><i aria-hidden="true">' + esc(n.charAt(0).toUpperCase()) + '</i>' + esc(n) + '</span>';
}
// dépendances : k.dep liste les identifiants des cartes attendues, du même kanban ; le sens inverse se calcule au rendu
function kbCards(b) { var index = {}; (b.cols || []).forEach(function (c, ci) { (c.cards || []).forEach(function (k, ki) { index['$' + k.id] = { k: k, ci: ci, ki: ki }; }); }); return index; }
// une carte est finie dans la dernière colonne (même règle que l'échéance)
function kbDeps(b, id, index) {
  index = index || kbCards(b);
  var last = (b.cols || []).length - 1, me = index['$' + id], waits = [], blocks = [];
  if (me) (me.k.dep || []).forEach(function (d) { var entry = index['$' + d]; if (entry && d !== id) waits.push(entry.k); });
  Object.keys(index).forEach(function (key) { var other = index[key].k; if ((other.dep || []).indexOf(id) >= 0 && other.id !== id) blocks.push(other); });
  return { waits: waits, blocks: blocks, blocked: waits.some(function (k) { return index['$' + k.id].ci !== last; }) };
}
// cartes proposables comme dépendances de id, par colonne : ni elle-même, ni une carte qui l'attend déjà, directement ou non ;
// une carte déjà cochée reste proposée, même dans un cycle venu des données (synchro, JSON à la main), pour pouvoir la décocher
function kbDepCandidates(b, id) {
  var index = kbCards(b), me = index['$' + id], checked = (me && me.k.dep) || [], excluded = {}, queue = [id];
  excluded['$' + id] = 1;
  while (queue.length) {
    var cur = queue.shift();
    Object.keys(index).forEach(function (key) { var k = index[key].k; if (!excluded[key] && (k.dep || []).indexOf(cur) >= 0) { excluded[key] = 1; queue.push(k.id); } });
  }
  var allowed = function (k) { return k.id !== id && (!excluded['$' + k.id] || checked.indexOf(k.id) >= 0); };
  return (b.cols || []).map(function (c, ci) { return { ci: ci, title: c.title, cards: (c.cards || []).filter(allowed) }; });
}
function kbCardTitle(k) { return textOf(k.title) || 'Carte sans titre'; }
// lignes « Attend » et « Bloque » ; titres cliquables hors export (défilement jusqu'à la carte)
function kbDepNames(b, list, isStatic) { return list.map(function (other) { var n = esc(kbCardTitle(other)); return isStatic ? '<span class="kb-dref">' + n + '</span>' : '<button type="button" class="kb-dref" data-kbgo="' + b.id + '|' + other.id + '">' + n + '</button>'; }).join(', '); }
// ligne « Attend » seule (partagée avec les cartes d'une requête, 07-requetes.js) ; rien sans carte attendue
function kbLigneAttend(b, waits, blocked, isStatic) { return waits.length ? '<div class="kb-wait' + (blocked ? ' blocked' : '') + '">Attend : ' + kbDepNames(b, waits, isStatic) + '</div>' : ''; }
function kbDepLines(b, k, index, isStatic) {
  var r = kbDeps(b, k.id, index);
  return { blocked: r.blocked, html: kbLigneAttend(b, r.waits, r.blocked, isStatic) + (r.blocks.length ? '<div class="kb-blocks">Bloque : ' + kbDepNames(b, r.blocks, isStatic) + '</div>' : '') };
}
// colonne réduite : état pour soi ({ red, base }) tant que le fichier garde la valeur base, sinon le champ du fichier
function kbCollapsed(c, ctx) { var v = (ctx.kbCols || {})[c.id], f = !!c.collapsed; return v && v.base === f ? !!v.red : f; }
// retire les états pour soi dont la colonne a changé dans le fichier (synchronisation, annulation) ou a disparu
function kbColsPerimes(vc, d) {
  var ids = Object.keys(vc), cols = {}; if (!ids.length) return;
  d.pages.forEach(function (pg) { blocsDe(pg.blocks, function (b) { if (b.type === 'kanban') (b.cols || []).forEach(function (c) { cols[c.id] = !!c.collapsed; }); }); });
  ids.forEach(function (id) { if (cols[id] !== vc[id].base) delete vc[id]; });
}
function kanbanHTML(b, ctx, f) {
  // vue 'export' : cartes sans commandes de déplacement (page exportée sans script d'édition) ; une colonne réduite y garde
  // ses cartes, masquées, que le runtime de lecture affiche au clic sur la bande et l'impression toujours
  var cols = b.cols || [], e = ctx.edit, st = ctx.static, index = kbCards(b);
  return '<div class="kb' + (e ? ' kb-edit' : '') + '" data-kb="' + b.id + '"><div class="kb-cols">' + cols.map(function (c, ci) {
    var last = ci === cols.length - 1, cards = c.cards || [], red = kbCollapsed(c, ctx), fold = b.id + '|' + esc(c.id);
    var band = '<button type="button" class="kb-band" data-kbfold="' + fold + '" title="Afficher la colonne" aria-expanded="' + !red + '">' +
      '<span class="kb-title">' + esc(c.title || 'Colonne ' + (ci + 1)) + '</span><span class="kb-n">' + cards.length + '</span></button>';
    if (red && !st) return '<section class="kb-col" data-ci="' + ci + '" data-red>' + band + '</section>';
    return '<section class="kb-col" data-ci="' + ci + '"' + (red ? ' data-red' : '') + '>' + (st ? band : '') + '<div class="kb-head">' + f('span', 'kb-title', 'cols.' + ci + '.title', c.title, { rich: false, ph: 'Colonne', nl: 1 }) +
      '<span class="kb-n">' + cards.length + '</span>' +
      '<button type="button" class="kb-fold" data-kbfold="' + fold + '" title="Réduire la colonne" aria-expanded="' + !red + '">⇤</button>' +
      (e ? '<span class="kb-ctools"><button type="button" data-act="kb-col-left" data-i="' + ci + '" title="Déplacer la colonne à gauche"' + (ci ? '' : ' disabled') + '>←</button>' +
        '<button type="button" data-act="kb-col-right" data-i="' + ci + '" title="Déplacer la colonne à droite"' + (last ? ' disabled' : '') + '>→</button>' +
        '<button type="button" data-act="kb-col-del" data-i="' + ci + '" title="Supprimer la colonne">×</button></span>' : '') + '</div>' +
      '<div class="kb-list" data-ci="' + ci + '">' + cards.map(function (k, ki) {
        var base = 'cols.' + ci + '.cards.' + ki, meta, deps = kbDepLines(b, k, index, st);
        if (e) meta = '<div class="kb-meta"><select class="kb-prio-in' + (kbPrioValide(k.prio) ? ' ' + k.prio : '') + '" data-b="' + b.id + '" data-k="' + base + '.prio" title="Priorité (facultative)">' +
            [['', 'Priorité'], ['p1', 'P1 · haute'], ['p2', 'P2 · moyenne'], ['p3', 'P3 · basse']].map(function (o) { return '<option value="' + o[0] + '"' + ((k.prio || '') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>' +
          '<label class="kb-duei" title="Échéance (facultative)"><span aria-hidden="true">Échéance</span><input type="text" class="kb-due-in" inputmode="numeric" autocomplete="off" placeholder="dd/mm/aaaa" data-b="' + b.id + '" data-k="' + base + '.due" value="' + esc(kbDate(k.due)) + '">' +
            '<button type="button" class="kb-due-cal" data-act="kb-due-cal" title="Choisir dans le calendrier" aria-label="Choisir dans le calendrier">📅</button>' +
            '<input type="date" class="kb-due-pick" data-act="kb-due-cal" tabindex="-1" aria-hidden="true" data-b="' + b.id + '" data-k="' + base + '.due" value="' + esc(k.due || '') + '"></label>' +
          f('span', 'kb-whoi', base + '.who', k.who, { rich: false, ph: 'Responsable', nl: 1 }) +
          '<button type="button" class="kb-depb" data-kbdep="' + b.id + '|' + k.id + '" title="Cartes à finir avant celle-ci">Dépend de…</button>' + '</div>';
        else meta = k.due || k.who || kbPrioValide(k.prio) ? '<div class="kb-meta">' + kbPrio(k.prio) + (k.due ? '<span class="kb-due' + (kbLate(k.due, last) ? ' late' : '') + '" title="Échéance">' + esc(kbDate(k.due, true)) + '</span>' : '') + kbWho(k.who) + '</div>' : '';
        return '<article class="kb-card' + (kbPrioValide(k.prio) ? ' prio-' + k.prio : '') + (deps.blocked ? ' kb-blocked' : '') + '" data-ci="' + ci + '" data-ki="' + ki + '" data-kid="' + esc(k.id) + '"' + (e || st ? '' : ' draggable="true"') + '>' +
          (st ? '' : '<div class="kb-ctl">' + (e ? '<span class="kb-grip" title="Glisser pour déplacer">⋮⋮</span>' : '') +
          '<button type="button" class="kb-mv" data-kbmove="' + b.id + '|' + ci + '|' + ki + '" title="Déplacer vers…" aria-label="Déplacer vers une autre colonne">⇄</button>' +
          (e ? '<button type="button" class="kb-del" data-act="kb-card-del" data-ci="' + ci + '" data-ki="' + ki + '" title="Supprimer la carte">×</button>' : '') + '</div>') +
          f('div', 'kb-ct', base + '.title', k.title, { ph: 'Titre de la carte', nl: 1 }) +
          ((e || !isBlank(k.html)) ? f('div', 'kb-tx', base + '.html', k.html, { ph: 'Description (facultative)', ml: 1, soft: 1 }) : '') + deps.html + meta + '</article>';
      }).join('') + (!cards.length && !e ? '<p class="kb-empty">—</p>' : '') + '</div>' +
      (e ? '<button type="button" class="kb-add" data-act="kb-card-add" data-i="' + ci + '">+ Carte</button>' : '') + '</section>';
  }).join('') + (e ? '<button type="button" class="kb-addcol" data-act="kb-col-add" title="Ajouter une colonne">+ Colonne</button>' : '') + '</div></div>';
}
function kbMove(b, ci, ki, tc, tk) {
  // déplace la carte (ci, ki) vers la colonne tc, à la position tk (fin si absente) ; enregistré, en lecture comme en édition
  var from = b.cols[ci] && b.cols[ci].cards, to = b.cols[tc] && b.cols[tc].cards; if (!from || !to || !from[ki]) return;
  if (tk == null) tk = to.length;
  if (tc === ci && (tk === ki || tk === ki + 1)) return;
  var sy = scrollY;
  session.modifier(function () { var c = from.splice(ki, 1)[0]; if (tc === ci && tk > ki) tk--; to.splice(tk, 0, c); });
  scrollTo(0, sy);
}
function kbMoveMenu(anchor, b, ci, ki) {
  closePop();
  var p = document.createElement('div'); p.className = 'pop'; pop = p;
  p.innerHTML = '<h4>Déplacer vers</h4>' + b.cols.map(function (c, i) {
    return '<button class="mi" type="button" data-tc="' + i + '"' + (i === ci ? ' disabled style="opacity:.4"' : '') + '><span class="ic">' + (i + 1) + '</span><span>' + esc(c.title || 'Colonne ' + (i + 1)) + '</span></button>';
  }).join('');
  p.addEventListener('click', function (e) { var x = e.target.closest('[data-tc]'); if (!x || x.disabled) return; closePop(); kbMove(b, ci, ki, +x.dataset.tc); });
  placePop(p, anchor);
}
// panneau « Dépend de » : une case par carte proposable, regroupées par colonne ; chaque coche est une étape annulable
function kbDepMenu(anchor, bid, kid) {
  closePop();
  var p = document.createElement('div'); p.className = 'pop kb-depmenu'; pop = p;
  var fill = function () {
    var b = byId(bid), entry = b && kbCards(b)['$' + kid]; if (!entry) { closePop(); return; }
    var dep = entry.k.dep || [], groups = kbDepCandidates(b, kid).filter(function (g) { return g.cards.length; });
    p.innerHTML = '<h4>Dépend de</h4>' + (groups.length ? groups.map(function (g) {
      return '<div class="kb-depg"><div class="kb-depc">' + esc(textOf(g.title) || 'Colonne ' + (g.ci + 1)) + '</div>' + g.cards.map(function (k) {
        return '<label class="kb-depi"><input type="checkbox" value="' + esc(k.id) + '"' + (dep.indexOf(k.id) >= 0 ? ' checked' : '') + '> ' + esc(kbCardTitle(k)) + '</label>';
      }).join('') + '</div>';
    }).join('') : '<p class="kb-depv">Aucune autre carte possible.</p>');
  };
  p.addEventListener('change', function (e) {
    var box = e.target, b = byId(bid), entry = b && kbCards(b)['$' + kid]; if (!entry || box.type !== 'checkbox') return;
    var k = entry.k, v = box.value, on = box.checked;
    session.modifier(function () { var list = (k.dep || []).filter(function (d) { return d !== v; }); if (on) list.push(v); kbSetDeps(k, list); });
    fill();
  });
  fill(); placePop(p, anchor);
}
// bascule une colonne : enregistrée en édition (seule la colonne rouverte par un saut se referme sans étape), pour soi en lecture
function kbFold(bid, cid) {
  var b = byId(bid), c = b && (b.cols || []).filter(function (x) { return x.id === cid; })[0]; if (!c) return;
  var red = !kbCollapsed(c, viewCtx()), sy = scrollY;
  if (mode === 'edit') {
    viewCol = {};
    if (red === !!c.collapsed) render();
    else session.modifier(function () { if (red) c.collapsed = true; else delete c.collapsed; });
  } else { viewCol[cid] = { red: red, base: !!c.collapsed }; render(); }
  scrollTo(0, sy);
}
// défile jusqu'à la carte et la met brièvement en surbrillance ; sa colonne, si elle est réduite, est d'abord rouverte pour soi
function kbGo(bid, kid) {
  var b = byId(bid), entry = b && kbCards(b)['$' + kid], c = entry && b.cols[entry.ci];
  if (c && kbCollapsed(c, viewCtx())) { var sy = scrollY; viewCol[c.id] = { red: false, base: !!c.collapsed }; render(); scrollTo(0, sy); }
  var el = $('.kb[data-kb="' + bid + '"] .kb-card[data-kid="' + kid + '"]', app); if (!el) return;
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  el.classList.remove('kb-flash'); void el.offsetWidth; el.classList.add('kb-flash');
  setTimeout(function () { el.classList.remove('kb-flash'); }, 1600);
}
