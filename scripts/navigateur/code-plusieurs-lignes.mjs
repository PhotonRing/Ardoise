// Sujet : Code et Lien sur une sélection de plusieurs lignes d'un bloc texte : une forme par ligne, sur la partie
// sélectionnée, sans ligne vide ajoutée ni réglage de ligne perdu ; Code une seconde fois retire ; Pastille : rien.
// Origine : ticket 06 du lot elements-insecables (décisions du 2026-12-05).
import { jusqua } from './outils/attente.mjs';
import { figer, ecart } from './outils/geste-refuse.mjs';

const CHAMP = '.fld[data-b="ba"]';
// bloc texte remis à lignes ([html, réglages]), puis sélection du texte de l'index a à b (texte des lignes mis bout à bout,
// sans balises) ; a 'tout' : du début de la première ligne à la fin de la dernière ; 'triple' : la première ligne entière
// jusqu'au tout début de la suivante (triple-clic, Maj+Bas) ; 'bord' : de la toute fin de la première ligne à la fin de la seconde
const PREPARER = (lignes, a, b) => `(async () => {
  const d = JSON.parse(JSON.stringify(window.ardoise.doc));
  d.pages[0].blocks = [{ id: 'ba', type: 'texte', lignes: ${JSON.stringify(lignes.map(([html, r]) => ({ html, ...r })))} }, { id: 'bb', type: 'texte', lignes: [{ html: 'Autre' }] }];
  const champ = () => document.querySelector(${JSON.stringify(CHAMP)}), ancien = champ();
  window.ardoise.load(d);
  for (let i = 0; i < 300 && (!champ() || champ() === ancien); i++) await new Promise(requestAnimationFrame);   // champ rendu à neuf
  const el = champ(); el.focus({ preventScroll: true });
  const pos = (n) => { const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let t; while ((t = w.nextNode())) { if (n <= t.nodeValue.length) return [t, n]; n -= t.nodeValue.length; } return [el, el.childNodes.length]; };
  const r = document.createRange(), a = ${JSON.stringify(a)}, b = ${JSON.stringify(b)};
  const ls = el.querySelectorAll('.lg');
  if (a === 'tout') { r.setStart(ls[0], 0); r.setEnd(ls[ls.length - 1], ls[ls.length - 1].childNodes.length); }
  else if (a === 'triple') { r.setStart(ls[0], 0); r.setEnd(ls[1], 0); }
  else if (a === 'bord') { r.setStart(ls[0], ls[0].childNodes.length); r.setEnd(ls[1], ls[1].childNodes.length); }
  else { const [t1, o1] = pos(a), [t2, o2] = pos(b); r.setStart(t1, o1); r.setEnd(t2, o2); }
  const s = getSelection(); s.removeAllRanges(); s.addRange(r); return true; })()`;
// lignes enregistrées : html (sans espaces sans chasse) et réglages, une par élément
const VALEUR = `(() => { const b = window.ardoise.doc.pages[0].blocks.find((x) => x.id === 'ba');
  return JSON.stringify(b.lignes.map((l) => ({ ...l, html: l.html.replace(/\\u200b/g, '') }))); })()`;
const L = (...lignes) => JSON.stringify(lignes.map(([html, r]) => ({ html, ...r })));
const LIEN = (t, h = 'https://exemple.fr') => `<a href="${h}" target="_blank" rel="noopener">${t}</a>`;
const C = (t) => `<code>${t}</code>`;

export const nom = 'Code et Lien sur plusieurs lignes d\'un bloc texte';
export default async function ({ ecran, charger, evalue, cdp, mesure, echec }) {
  const clic = async (sel) => {
    const p = await evalue(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b || !b.getClientRects().length) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    if (!p) { echec(`${sel} absent de l'écran`); return false; }
    for (const type of ['mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: 1 });
    return true;
  };
  const touche = async (key, code, vk, modifiers) => { for (const type of ['rawKeyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: vk, modifiers }); };
  const GESTES = {
    code: () => clic('.bmf [data-mf="code"]'), pill: () => clic('.bmf [data-mf="pill"]'),
    link: async () => {
      if (!(await clic('.bmf [data-mf="link"]'))) return;
      if (!(await jusqua(evalue, `!!document.querySelector('.link-pop [data-url]')`))) { echec('fenêtre de lien absente'); return; }
      await evalue(`document.querySelector('.link-pop [data-url]').value = 'https://exemple.fr', true`);
      await clic('.link-pop [data-url-ok]');
    },
  };
  const resultat = async (attendu, depart) => {
    const v = await jusqua(evalue, `(() => { const h = ${VALEUR}; return h === ${JSON.stringify(attendu)} && h !== ${JSON.stringify(depart)} ? h : ''; })()`, attendu === depart ? 400 : 5000);
    return v || evalue(VALEUR);
  };
  // morceaux aux bords de la sélection affichée
  const BORDS = `(() => { const r = getSelection().getRangeAt(0), a = r.startContainer.childNodes[r.startOffset], z = r.endContainer.childNodes[r.endOffset - 1];
    return ((a && a.outerHTML) + '…' + (z && z.outerHTML)).replace(/ (target|rel)="[^"]*"/g, ''); })()`;

  await ecran(1000, false);
  await charger();

  const DEUX = [['un deux'], ['trois quatre']];
  // [lignes de départ, début et fin de la sélection, geste, lignes attendues, quoi]
  const cas = [
    [DEUX, 3, 10, 'code', L([`un ${C('deux')}`], [`${C('tro')}is quatre`]), 'Code sur deux lignes : un code par ligne, sans ligne vide'],
    [[['un deux', { lv: 1, genre: 'puce' }], ['trois', { genre: 'numero', align: 'centre', taille: 'grand' }]], 3, 12, 'code',
      L([`un ${C('deux')}`, { lv: 1, genre: 'puce' }], [C('trois'), { genre: 'numero', align: 'centre', taille: 'grand' }]), 'Code sur deux lignes : réglages des lignes gardés'],
    [[[`un ${C('deux')}`], [C('trois')]], 3, 12, 'code', L(['un deux'], ['trois']), 'Code sur des parties toutes en code : retiré partout'],
    [[[`un ${C('deux')}`], ['trois']], 0, 12, 'code', L([C('un deux')], [C('trois')]), 'Code sur une sélection mêlée : posé partout'],
    [[[`un ${C('deux')}`], [`${C('trois')} six`]], 4, 10, 'code', L([`un ${C('d')}eux`], [`tro${C('is')} six`]), 'Code retiré de la partie sélectionnée seulement'],
    // une ligne touchée seulement à son bord ne compte pas : la sélection tient sur une ligne (d2)
    [DEUX, 'triple', null, 'pill', L(['<span class="pill">un deux</span>'], ['trois quatre']), 'Triple-clic puis Pastille : pastille sur la ligne'],
    [DEUX, 'triple', null, 'code', L([C('un deux')], ['trois quatre']), 'Triple-clic puis Code : code sur la ligne'],
    [DEUX, 'bord', null, 'pill', L(['un deux'], ['<span class="pill">trois quatre</span>']), 'Pastille depuis la toute fin de la ligne précédente'],
    [[['un'], [''], ['deux']], 'tout', null, 'code', L([C('un')], [''], [C('deux')]), 'Code : ligne vide au milieu sans code vide'],
    [DEUX, 3, 10, 'link', L([`un ${LIEN('deux')}`], [`${LIEN('tro')}is quatre`]), 'Lien sur deux lignes : deux liens à la même adresse'],
    [[[`un ${LIEN('deux', 'https://ancien.fr')}`], ['trois']], 0, 12, 'link', L([LIEN('un deux')], [LIEN('trois')]), 'Lien sur un ancien lien : nouvelle adresse'],
  ];
  for (const [lignes, a, b, geste, attendu, quoi] of cas) {
    const depart = L(...lignes);
    await evalue(PREPARER(lignes, a, b));
    await GESTES[geste]();
    const h = await resultat(attendu, depart); mesure();
    if (h !== attendu) echec(`${quoi} : ${h}, attendu ${attendu}`);
  }

  // un seul Ctrl+Z défait le geste entier ; la sélection va du premier au dernier morceau posé
  for (const [geste, premier, dernier, attendu] of [
    ['code', C('deux'), C('tro'), L([`un ${C('deux')}`], [`${C('tro')}is quatre`])],
    ['link', LIEN('deux'), LIEN('tro'), L([`un ${LIEN('deux')}`], [`${LIEN('tro')}is quatre`])],
  ]) {
    const depart = L(...DEUX);
    await evalue(PREPARER(DEUX, 3, 10));
    await GESTES[geste]();
    if ((await resultat(attendu, depart)) !== attendu) { echec(`${geste} sur deux lignes avant Ctrl+Z`); continue; }
    const sel = await evalue(BORDS); mesure();
    if (sel !== (premier + '…' + dernier).replace(/ (target|rel)="[^"]*"/g, '')) echec(`sélection après ${geste} sur deux lignes : ${sel}`);
    await touche('z', 'KeyZ', 90, 2);
    const hz = await resultat(depart, attendu); mesure();
    if (hz !== depart) echec(`un Ctrl+Z après ${geste} sur deux lignes : ${hz}, attendu ${depart}`);
  }

  // gestes refusés : ni HTML, ni historique, ni sélection ne bougent
  for (const [lignes, a, b, geste, quoi] of [
    [DEUX, 3, 10, 'pill', 'Pastille sur deux lignes'],
    [[[''], ['']], 'tout', null, 'code', 'Code sur deux lignes sans texte'],
  ]) {
    await evalue(PREPARER(lignes, a, b));
    const avant = await figer(evalue, CHAMP);
    await GESTES[geste]();
    const e = await ecart(evalue, avant); mesure();
    if (e) echec(`${quoi} : ${e}`);
  }
}
