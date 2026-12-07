// Échec connu (robustesse-pentest, décision C) : un sujet qui exporte `echecConnu`, chemin de son ticket hors lot, est un
// vecteur qui cède encore. Rouge, il est annoncé sans faire échouer le banc ; vert, le banc échoue pour qu'on retire la marque.
// Rend les échecs qui comptent et les annonces d'échec connu d'un sujet, d'après ses messages d'échec.
export function bilanSujet(nom, ticket, echecsDuSujet) {
  if (!ticket) return { echecs: echecsDuSujet, connus: [] };
  if (echecsDuSujet.length) return { echecs: [], connus: [`[${nom}] échec connu (${ticket}) : ${echecsDuSujet.join(' | ')}`] };
  return { echecs: [`[${nom}] passe désormais : retirer la marque echecConnu (${ticket})`], connus: [] };
}
