/* ---------- Éléments insécables ---------- */
// Élément insécable (glossaire) : pastille ou formule posée dans un texte, jamais coupée ni enveloppée par une forme qui la change.
// Zone sans saisie automatique : élément insécable, code ou lien, où « $…$ » et « # » restent du texte.
var ELEMENTS_INSECABLES = 'span.pill, span.formule';
var ZONES_SANS_SAISIE_AUTO = ELEMENTS_INSECABLES + ', code, a';
function estInsecable(n) { return n.nodeType === 1 && n.matches(ELEMENTS_INSECABLES); }
// élément insécable qui contient n (n compris), sous borne, ou null
function insecableAncetre(n, borne) { for (; n && n !== borne; n = n.parentNode) if (estInsecable(n)) return n; return null; }
function contientInsecable(r) { return !!r.cloneContents().querySelector(ELEMENTS_INSECABLES); }
// un bord de la plage r pris dans un élément insécable (sous borne) est repoussé hors de lui ; les deux bords dans le même : r reste
function repousserHorsInsecables(r, borne) {
  var a = insecableAncetre(r.startContainer, borne), z = insecableAncetre(r.endContainer, borne);
  if (a !== z) { if (a) r.setStartBefore(a); if (z) r.setEndAfter(z); }
  return r;
}
