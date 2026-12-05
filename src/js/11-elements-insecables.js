/* ---------- Éléments insécables ---------- */
// Élément insécable (glossaire) : pastille ou formule posée dans un texte, jamais coupée ni enveloppée par une forme qui la change.
// Zone sans saisie automatique : élément insécable, code ou lien, où « $…$ » et « # » restent du texte.
var ELEMENTS_INSECABLES = 'span.pill, span.formule';
var ZONES_SANS_SAISIE_AUTO = ELEMENTS_INSECABLES + ', code, a';
function estInsecable(n) { return n.nodeType === 1 && n.matches(ELEMENTS_INSECABLES); }
function contientInsecable(r) { return !!r.cloneContents().querySelector(ELEMENTS_INSECABLES); }
// un bord de la plage r pris dans un élément insécable (sous borne) est repoussé hors de lui ; les deux bords dans le même : r reste
function repousserHorsInsecables(r, borne) {
  var dans = function (n) { for (; n && n !== borne; n = n.parentNode) if (estInsecable(n)) return n; return null; };
  var a = dans(r.startContainer), z = dans(r.endContainer);
  if (a !== z) { if (a) r.setStartBefore(a); if (z) r.setEndAfter(z); }
  return r;
}
