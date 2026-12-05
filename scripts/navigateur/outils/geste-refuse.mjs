// Geste refusé (« ne fait rien ») : ni le HTML du champ, ni l'historique, ni la sélection affichée ne bougent. `figer` relève
// les trois et compte les mises à jour du bouton Annuler ; `ecart` attend `delai` ms un changement et le décrit, '' sinon.
// Origine : rétrospective du candidat 3 (un refus testé sur l'historique seul laissait passer une sélection modifiée).
import { jusqua } from './attente.mjs';

const ETAT = (champ) => `(() => { const el = document.querySelector(${JSON.stringify(champ)}), s = getSelection(), r = s.rangeCount ? s.getRangeAt(0) : null;
  return { html: el ? el.innerHTML : null, sel: r ? [r.startContainer.nodeName, r.startOffset, r.endContainer.nodeName, r.endOffset, s.toString()].join('|') : '' }; })()`;

export async function figer(evalue, champ) {
  await evalue(`(() => { const u = document.querySelector('#ui [data-ui=undo]'); if (window.__refus) window.__refus.disconnect();
    window.__refusN = 0; window.__refus = new MutationObserver(() => { window.__refusN++; }); window.__refus.observe(u, { attributes: true, attributeFilter: ['aria-label'] }); return true; })()`);
  return { champ, ...(await evalue(ETAT(champ))) };
}

export async function ecart(evalue, avant, delai = 700) {
  const bouge = `(() => { const e = ${ETAT(avant.champ)}; return window.__refusN > 0 || e.html !== ${JSON.stringify(avant.html)} || e.sel !== ${JSON.stringify(avant.sel)}; })()`;
  await jusqua(evalue, bouge, delai);
  const e = await evalue(ETAT(avant.champ)), n = await evalue('window.__refusN');
  return [n > 0 && `${n} étape(s) d'historique`, e.html !== avant.html && `HTML ${e.html}, avant ${avant.html}`,
    e.sel !== avant.sel && `sélection ${e.sel}, avant ${avant.sel}`].filter(Boolean).join(' ; ');
}
