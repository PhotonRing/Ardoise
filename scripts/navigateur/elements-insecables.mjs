// Sujet : une pastille ou une formule (élément insécable) n'est jamais coupée par la barre de mise en forme. Bord de sélection
// dans une pastille : la plage s'étend à la pastille entière ; Pastille n'y fait rien, Code et Lien la laissent dehors,
// couleur et surlignage l'enveloppent. Code et Lien sur un élément entier : posés sur le texte autour ; Pastille : rien.
// Origine : spec elements-insecables, tickets 02 à 04.
import { jusqua } from './outils/attente.mjs';

// bloc à placer seul (avec un paragraphe voisin), champ à trouver, valeur enregistrée à relire ; ligne : seconde ligne d'un bloc texte
const AVANT_LIGNE = 'Première ligne';
const BLOCS = {
  p: (html) => ({ id: 'ba', type: 'p', html }),
  ligne: (html) => ({ id: 'ba', type: 'p', html: AVANT_LIGNE + '<br>' + html }),
  table: (html) => ({ id: 'ba', type: 'table', rows: [['Titre', 'Autre'], [html, 'x']] }),
};
const CHAMP = { p: `.fld[data-b="ba"]`, ligne: `.fld[data-b="ba"]`, table: `.blk[data-id="ba"] [data-k="rows.1.0"]` };
const LIRE = { p: 'b.lignes.map((l) => l.html).join("<br>")', ligne: 'b.lignes.slice(1).map((l) => l.html).join("<br>")', table: 'b.rows[1][0]' };
const DECALAGE = { p: 0, ligne: AVANT_LIGNE.length, table: 0 };
// bloc remis à html, puis sélection de son texte de l'index a à b (texte sans balises) ; a chaîne : du début du nœud texte a
// à la fin du nœud texte b (b nul : a tout entier) ; a 'avant' : juste avant la formule ; a 'formule' : la formule seule
const PREPARER = (genre, html, a, b) => `(async () => {
  const d = JSON.parse(JSON.stringify(window.ardoise.doc)); d.pages[0].blocks = [${JSON.stringify(BLOCS[genre](html))}, { id: 'bb', type: 'p', html: 'Autre' }];
  const champ = () => document.querySelector(${JSON.stringify(CHAMP[genre])}), ancien = champ();
  window.ardoise.load(d);
  for (let i = 0; i < 300 && (!champ() || champ() === ancien); i++) await new Promise(requestAnimationFrame);   // champ rendu à neuf
  const el = champ(); el.focus({ preventScroll: true });
  const pos = (n) => { const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let t; while ((t = w.nextNode())) { if (n <= t.nodeValue.length) return [t, n]; n -= t.nodeValue.length; } return [el, el.childNodes.length]; };
  const r = document.createRange();
  const noeud = (v) => { const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let t; while ((t = w.nextNode()) && t.nodeValue !== v); return t; };
  const a = ${JSON.stringify(a)}, b = ${JSON.stringify(b)};
  if (a === 'formule') r.selectNode(el.querySelector('span.formule'));
  else if (typeof a === 'string') { if (a === 'avant') r.setStartBefore(el.querySelector('span.formule')); else r.setStart(noeud(a), 0); const z = noeud(b === null ? a : b); r.setEnd(z, z.nodeValue.length); }
  else { const [t1, o1] = pos(a + ${DECALAGE[genre]}), [t2, o2] = pos(b + ${DECALAGE[genre]}); r.setStart(t1, o1); r.setEnd(t2, o2); }
  const s = getSelection(); s.removeAllRanges(); s.addRange(r); return true; })()`;
const VALEUR = (genre) => `(() => { const b = window.ardoise.doc.pages[0].blocks.find((x) => x.id === 'ba'); return (${LIRE[genre]}).replace(/\\u200b/g, ''); })()`;

const PILL = (t) => `<span class="pill">${t}</span>`, F = (s) => `<span class="formule">${s}</span>`;
const LIEN = (t) => `<a href="https://exemple.fr" target="_blank" rel="noopener">${t}</a>`;
const AFB = 'a ' + F('x^2') + ' b', APB = 'a ' + PILL('Un mot') + ' b';
const FIN = PILL('Un mot') + ' fin', DEBUT = 'début ' + PILL('Un mot'), DEUX = PILL('Un mot') + ' milieu ' + PILL('Deux mots');

export const nom = 'éléments insécables : bord dans une pastille';
export default async function ({ ecran, charger, evalue, cdp, mesure, echec }) {
  const clic = async (sel) => {
    const p = await evalue(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b || !b.getClientRects().length) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    if (!p) { echec(`${sel} absent de l'écran`); return false; }
    for (const type of ['mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: 1 });
    return true;
  };
  const touche = async (key, code, vk, modifiers) => { for (const type of ['rawKeyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: vk, modifiers }); };
  // gestes : un bouton de la barre, une case de palette (couleur, surlignage) ou la fenêtre de lien remplie
  const GESTES = {
    pill: () => clic('.bmf [data-mf="pill"]'), code: () => clic('.bmf [data-mf="code"]'), bold: () => clic('.bmf [data-mf="bold"]'),
    clear: () => clic('.bmf [data-mf="clear"]'), lienSeul: () => clic('.bmf [data-mf="link"]'),
    link: async () => {
      if (!(await clic('.bmf [data-mf="link"]'))) return;
      if (!(await jusqua(evalue, `!!document.querySelector('.link-pop [data-url]')`))) { echec('fenêtre de lien absente'); return; }
      await evalue(`document.querySelector('.link-pop [data-url]').value = 'https://exemple.fr', true`);
      await clic('.link-pop [data-url-ok]');
    },
    vert: async () => { if (await clic('.bmf [data-mf="couleur"]')) { await jusqua(evalue, `!!document.querySelector('.bmf-pal [aria-label="Vert"]')`); await clic('.bmf-pal [aria-label="Vert"]'); } },
    jaune: async () => { if (await clic('.bmf [data-mf="surlignage"]')) { await jusqua(evalue, `!!document.querySelector('.bmf-pal [aria-label="Jaune"]')`); await clic('.bmf-pal [aria-label="Jaune"]'); } },
  };
  // valeur enregistrée attendue : relue jusqu'à l'égalité ; un geste sans effet attend un changement qui ne vient pas
  // étapes d'historique : chaque mise à jour du bouton Annuler (#ui [data-ui=undo]) est comptée depuis le dernier appel
  const compterEtapes = () => evalue(`(() => { const u = document.querySelector('#ui [data-ui=undo]'); if (window.__etapes) window.__etapes.disconnect();
    window.__n = 0; window.__etapes = new MutationObserver(() => { window.__n++; }); window.__etapes.observe(u, { attributes: true, attributeFilter: ['aria-label'] }); return true; })()`);
  const etapePosee = async (quoi) => { if (!(await jusqua(evalue, 'window.__n > 0'))) echec(`${quoi} : aucune étape d'historique`); };
  const resultat = async (genre, attendu, depart) => {
    const v = await jusqua(evalue, `(() => { const h = ${VALEUR(genre)}; return h === ${JSON.stringify(attendu)} && h !== ${JSON.stringify(depart)} ? h : ''; })()`, attendu === depart ? 400 : 5000);
    return v || evalue(VALEUR(genre));
  };

  await ecran(1000, false);
  await charger();

  // [genres, html de départ, début et fin de la sélection, geste, html enregistré attendu, quoi]
  const TOUS = ['p', 'ligne', 'table'];
  const cas = [
    [TOUS, FIN, 3, 10, 'pill', FIN, 'Pastille à cheval sur une pastille (fin) : rien'],
    [TOUS, FIN, 3, 10, 'code', PILL('Un mot') + '<code> fin</code>', 'Code à cheval sur une pastille (fin)'],
    [['p'], DEBUT, 0, 9, 'pill', DEBUT, 'Pastille à cheval sur une pastille (début) : rien'],
    [['p'], DEBUT, 0, 9, 'code', '<code>début </code>' + PILL('Un mot'), 'Code à cheval sur une pastille (début)'],
    [['p'], DEUX, 3, 18, 'pill', DEUX, 'Pastille d\'une pastille à l\'autre : rien'],
    [['p'], DEUX, 3, 18, 'code', PILL('Un mot') + '<code> milieu </code>' + PILL('Deux mots'), 'Code d\'une pastille à l\'autre'],
    [['p'], FIN, 3, 10, 'link', PILL('Un mot') + LIEN(' fin'), 'Lien à cheval sur une pastille'],
    [['p'], FIN, 3, 10, 'vert', '<span class="c-vert">' + FIN + '</span>', 'couleur à cheval sur une pastille'],
    [['p'], FIN, 3, 10, 'jaune', '<span class="s-jaune">' + FIN + '</span>', 'surlignage à cheval sur une pastille'],
    [['p'], DEUX, 3, 18, 'vert', '<span class="c-vert">' + DEUX + '</span>', 'couleur d\'une pastille à l\'autre'],
    [TOUS, AFB, 'a ', ' b', 'code', '<code>a </code>' + F('x^2') + '<code> b</code>', 'Code sur une formule entière'],
    [['p'], AFB, 'a ', ' b', 'link', LIEN('a ') + F('x^2') + LIEN(' b'), 'Lien sur une formule entière'],
    [['p'], APB, 'a ', ' b', 'code', '<code>a </code>' + PILL('Un mot') + '<code> b</code>', 'Code sur une pastille entière'],
    [['p'], APB, 'a ', ' b', 'link', LIEN('a ') + PILL('Un mot') + LIEN(' b'), 'Lien sur une pastille entière'],
    [['p'], F('x^2') + ' b', 'avant', ' b', 'code', F('x^2') + '<code> b</code>', 'Code : morceau vide avant la formule non enveloppé'],
    [['p'], AFB, 'formule', null, 'code', AFB, 'Code sur la formule seule : rien'],
    [['p'], '<b>a ' + F('x^2') + '</b> b', 'a ', ' b', 'code', '<b><code>a </code>' + F('x^2') + '</b><code> b</code>', 'Code : le gras autour de la formule reste'],
    [['p'], 'a <code>c</code> ' + F('x^2') + ' b', 'a ', ' b', 'code', '<code>a c </code>' + F('x^2') + '<code> b</code>', 'Code : code intérieur défait autour d\'une formule'],
    [TOUS, AFB, 'a ', ' b', 'pill', AFB, 'Pastille sur une formule entière : rien'],
    [['p'], APB, 'a ', ' b', 'pill', APB, 'Pastille sur une pastille entière : rien'],
    [['p'], FIN, 1, 3, 'code', FIN, 'Code dans le nom d\'une pastille : rien'],
    [['p'], FIN, 1, 3, 'lienSeul', FIN, 'Lien dans le nom d\'une pastille : rien'],
    // sondé le 2026-12-05 : sur deux lignes, la voie sans formule met aussi les lignes dans le code et ajoute des lignes vides
    [['p'], 'a ' + F('x^2') + ' b<br>c d', 'a ', 'c d', 'code', '<br><code>a </code>' + F('x^2') + '<code> b</code><br><code>c d</code><br>', 'Code sur deux lignes dont une a une formule'],
    // témoins : rien ne change
    [['p'], FIN, 1, 3, 'pill', 'Un mot fin', 'témoin : Pastille dans une pastille (sélection) la retire'],
    [['p'], FIN, 2, 2, 'pill', 'Un mot fin', 'témoin : Pastille dans une pastille (curseur) la retire'],
    [['p'], '<code>Un mot</code> fin', 1, 3, 'code', 'Un mot fin', 'témoin : Code dans un code le retire'],
    [['p'], FIN, 3, 10, 'bold', PILL('Un mot') + '<b> fin</b>', 'témoin : gras à cheval sur une pastille'],
    [['p'], '<b>mot' + F('x^2') + '</b>', 'mot', null, 'clear', 'mot<b>' + F('x^2') + '</b>', 'témoin : Effacer avant une formule dans un gras'],
    [['p'], '<b>' + F('x^2') + 'mot</b>', 'mot', null, 'clear', '<b>' + F('x^2') + '</b>mot', 'témoin : Effacer après une formule dans un gras'],
    [['p'], 'Un mot fin', 3, 6, 'code', 'Un <code>mot</code> fin', 'témoin : Code sur un texte sans élément insécable'],
  ];
  for (const [genres, depart, a, b, geste, attendu, quoi] of cas) {
    for (const genre of genres) {
      await evalue(PREPARER(genre, depart, a, b));
      await GESTES[geste]();
      const h = await resultat(genre, attendu, depart); mesure();
      if (h !== attendu) echec(`${quoi} (${genre}) : ${h}, attendu ${attendu}`);
    }
  }

  // Code ou Lien sur un élément entier : sélection du premier au dernier morceau ; Ctrl+Z rend le HTML d'avant
  for (const [depart, geste, premier, dernier, attendu, quoi] of [
    [AFB, 'code', '<code>a </code>', '<code> b</code>', '<code>a </code>' + F('x^2') + '<code> b</code>', 'Code sur une formule'],
    [AFB, 'link', LIEN('a '), LIEN(' b'), LIEN('a ') + F('x^2') + LIEN(' b'), 'Lien sur une formule'],
    [APB, 'link', LIEN('a '), LIEN(' b'), LIEN('a ') + PILL('Un mot') + LIEN(' b'), 'Lien sur une pastille'],
  ]) {
    await evalue(PREPARER('p', depart, 'a ', ' b')); await compterEtapes();
    await GESTES[geste]();
    if ((await resultat('p', attendu, depart)) !== attendu) { echec(`${quoi} avant Ctrl+Z`); continue; }
    const sel = await evalue(`(() => { const r = getSelection().getRangeAt(0), a = r.startContainer.childNodes[r.startOffset], z = r.endContainer.childNodes[r.endOffset - 1];
      return (a && a.outerHTML) + '…' + (z && z.outerHTML); })()`); mesure();
    if (sel.replace(/ (target|rel)="[^"]*"/g, '') !== (premier + '…' + dernier).replace(/ (target|rel)="[^"]*"/g, '')) echec(`sélection après ${quoi} : ${sel}`);
    await etapePosee(quoi); await touche('z', 'KeyZ', 90, 2);
    const hz = await resultat('p', depart, attendu); mesure();
    if (hz !== depart) echec(`Ctrl+Z après ${quoi} : ${hz}, attendu ${depart}`);
  }
  // Code sur une espace sans chasse seule, sans élément insécable : enveloppée comme avant (l'enregistrement retire ce code vide)
  await evalue(PREPARER('p', 'Unmot', 2, 2));
  await cdp('Input.insertText', { text: '\u200b' });
  await evalue(`(() => { const el = document.querySelector('.fld[data-b="ba"]'), w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let t; while ((t = w.nextNode()) && t.nodeValue.indexOf('\u200b') < 0);
    const i = t.nodeValue.indexOf('\u200b'), r = document.createRange(); r.setStart(t, i); r.setEnd(t, i + 1); getSelection().removeAllRanges(); getSelection().addRange(r); return true; })()`);
  await GESTES.code();
  const zw = await jusqua(evalue, `document.querySelector('.fld[data-b="ba"] code') ? document.querySelector('.fld[data-b="ba"] .lg').innerHTML : ''`, 1000); mesure();
  if (zw !== 'Un<code>\u200b</code>mot') echec(`Code sur une espace sans chasse seule : ${JSON.stringify(zw)}, attendu le code posé comme avant`);
  // un geste refusé ne change pas la sélection affichée
  for (const [depart, a, b, geste, texte, quoi] of [
    [FIN, 3, 10, 'pill', 'mot fin', 'Pastille à cheval refusée'],
    [PILL('Un mot') + PILL('Deux'), 3, 8, 'code', 'motDe', 'Code entre deux pastilles voisines refusé'],
    [AFB, 'formule', null, 'code', null, 'Code sur la formule seule refusé'],
  ]) {
    await evalue(PREPARER('p', depart, a, b));
    const avant = await evalue(`(() => { const r = getSelection().getRangeAt(0); return [r.startContainer.nodeName, r.startOffset, r.endContainer.nodeName, r.endOffset, getSelection().toString()].join('|'); })()`);
    await GESTES[geste]();
    await resultat('p', depart, depart);
    const apres = await evalue(`(() => { const r = getSelection().getRangeAt(0); return [r.startContainer.nodeName, r.startOffset, r.endContainer.nodeName, r.endOffset, getSelection().toString()].join('|'); })()`); mesure();
    if (apres !== avant || (texte !== null && !avant.endsWith('|' + texte))) echec(`${quoi} : sélection ${apres}, avant ${avant}`);
  }
  // Code sur la formule seule : pas d'étape d'historique
  await evalue(PREPARER('p', AFB, 'formule', null)); await compterEtapes();
  await GESTES.code();
  if (await jusqua(evalue, 'window.__n > 0', 700)) echec('Code sur la formule seule : une étape d\'historique posée');
  mesure();

  // Lien dans le nom d'une pastille : la fenêtre de lien ne s'ouvre pas
  await evalue(PREPARER('p', FIN, 1, 3));
  await clic('.bmf [data-mf="link"]');
  if (await jusqua(evalue, `!!document.querySelector('.link-pop')`, 400)) { echec('Lien dans le nom d\'une pastille : fenêtre de lien ouverte'); await touche('Escape', 'Escape', 27, 0); }
  mesure();
  // Pastille refusée : pas d'étape ; Ctrl+Z annule la frappe d'avant
  await evalue(PREPARER('p', AFB, 'a ', ' b')); await compterEtapes();
  await GESTES.pill();
  if (await jusqua(evalue, 'window.__n > 0', 700)) echec('Pastille sur une formule : une étape d\'historique posée');
  await evalue(PREPARER('p', AFB, ' b', null)); await compterEtapes();
  await cdp('Input.insertText', { text: 'x' });
  const afbx = 'a ' + F('x^2') + 'x';
  if ((await resultat('p', afbx, AFB)) === afbx) {
    await etapePosee('frappe avant Pastille');
    await evalue(`(() => { const el = document.querySelector('.fld[data-b="ba"]'), r = document.createRange(); r.setStart(el.querySelector('span.formule').previousSibling, 0); r.setEndAfter(el.querySelector('span.formule'));
      const s = getSelection(); s.removeAllRanges(); s.addRange(r); return true; })()`);
    await GESTES.pill();
    const h = await resultat('p', afbx, afbx); mesure();
    if (h !== afbx) echec(`Pastille sur « a <formule> » : ${h}`);
    await touche('z', 'KeyZ', 90, 2);
    const hz = await resultat('p', AFB, afbx); mesure();
    if (hz !== AFB) echec(`Ctrl+Z après Pastille refusée : ${hz}, attendu ${AFB} (la frappe annulée)`);
  } else echec('Pastille refusée : frappe non enregistrée');

  // Ctrl+Z après chaque correctif : le HTML d'avant, en une étape (la frappe « x » qui précède reste)
  const avecX = FIN + 'x';
  for (const [geste, apres] of [['code', PILL('Un mot') + '<code> finx</code>'], ['link', PILL('Un mot') + LIEN(' finx')], ['vert', '<span class="c-vert">' + avecX + '</span>'], ['jaune', '<span class="s-jaune">' + avecX + '</span>']]) {
    await evalue(PREPARER('p', FIN, 10, 10)); await compterEtapes();
    await cdp('Input.insertText', { text: 'x' });
    if ((await resultat('p', avecX, FIN)) !== avecX) { echec(`Ctrl+Z (${geste}) : frappe non enregistrée`); continue; }
    await etapePosee(`frappe avant ${geste}`); await compterEtapes();
    await evalue(`(() => { const el = document.querySelector('.fld[data-b="ba"]'), t = el.querySelector('span.pill').firstChild, r = document.createRange();
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let z, n; while ((n = w.nextNode())) if (n.nodeValue.replace(/\u200b/g, '')) z = n;
      r.setStart(t, 3); r.setEnd(z, z.nodeValue.length); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return true; })()`);
    await GESTES[geste]();
    const h = await resultat('p', apres, avecX); mesure();
    if (h !== apres) { echec(`${geste} avant Ctrl+Z : ${h}, attendu ${apres}`); continue; }
    await etapePosee(geste);
    await touche('z', 'KeyZ', 90, 2);
    const hz = await resultat('p', avecX, apres); mesure();
    if (hz !== avecX) echec(`Ctrl+Z après ${geste} à cheval sur une pastille : ${hz}, attendu ${avecX}`);
  }
}
