// Sujet : sonde de robustesse sur la visite guidée (spec robustesse-pentest, story 49 ; ticket 04). Chaque champ de chaque bloc,
// et chaque champ du premier élément de chaque tableau structuré, est remplacé tour à tour par null, "x", 7, {} et [] ; le
// document, passé par window.ardoise.load, s'ouvre sur chaque page en lecture puis en édition sans erreur et sans aucun bloc
// illisible : la normalisation couvre tout ce que le filet rattraperait. Pour tenir dans la limite du banc, un chargement
// remplace le même rang de champ dans tous les blocs à la fois (le champ blocks du groupe à part, pour garder ses enfants) ;
// le bloc fautif est nommé par son identifiant. Tout se joue dans la page, un appel par valeur.
const VALEURS = [null, 'x', 7, {}, []];
// passages d'une valeur : liste de { doc, table: { id du bloc: 'type.champ' } } construite dans la page à partir de la base
const SONDE = (valeur) => `(async () => {
  const V = ${JSON.stringify(valeur)}, base = window.__base, out = [];
  const tous = (d) => { const t = []; const v = (l) => (l || []).forEach((b) => { t.push(b); if (b.type === 'group' && Array.isArray(b.blocks)) v(b.blocks); }); d.pages.forEach((p) => v(p.blocks)); return t; };
  const champs = (b) => Object.keys(b).filter((k) => k !== 'id' && k !== 'type' && !(b.type === 'group' && k === 'blocks'));
  const objet = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  const sousChamps = (b) => { const r = []; champs(b).forEach((k) => { if (Array.isArray(b[k]) && objet(b[k][0])) Object.keys(b[k][0]).filter((e) => e !== 'id').forEach((e) => r.push([k, e])); }); return r; };
  const n = Math.max(...tous(base).map((b) => champs(b).length)), ne = Math.max(...tous(base).map((b) => sousChamps(b).length));
  const passages = [];
  for (let j = 0; j < n; j++) passages.push((b) => { const k = champs(b)[j]; if (k === undefined) return null; b[k] = JSON.parse(JSON.stringify(V)); return b.type + '.' + k; });
  for (let j = 0; j < ne; j++) passages.push((b) => { const s = sousChamps(b)[j]; if (!s) return null; b[s[0]][0][s[1]] = JSON.parse(JSON.stringify(V)); return b.type + '.' + s[0] + '[0].' + s[1]; });
  passages.push((b) => { if (b.type !== 'group') return null; b.blocks = JSON.parse(JSON.stringify(V)); return 'group.blocks'; });
  const image = () => new Promise((r) => requestAnimationFrame(() => r()));
  const touche = (key, o) => document.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ key, bubbles: true, cancelable: true }, o)));
  const edition = () => document.documentElement.classList.contains('is-edit');
  const basculer = async (ed) => { if (edition() !== ed) touche('e', { ctrlKey: true }); await image(); if (edition() !== ed) throw new Error('bascule de mode impossible'); };
  for (const p of passages) {
    const d = JSON.parse(JSON.stringify(base)), table = {};
    tous(d).forEach((b) => { const c = p(b); if (c) table[b.id] = c; });
    if (!Object.keys(table).length) continue;
    window.__erreurs.length = 0;
    const fautes = [];
    const nommer = (id) => (table[id] || 'bloc ' + id) + ' = ' + JSON.stringify(V);
    try {
      await basculer(false);
      if (!window.ardoise.load(d)) throw new Error('document refusé');
      for (const ed of [false, true]) {
        await basculer(ed);
        for (let i = 0; i < window.ardoise.doc.pages.length; i++) {
          // page voisine par Alt+Page précédente / suivante (raccourci de l'éditeur, rendu immédiat)
          for (let k = 0; k < 20 && window.ardoise.doc.cur !== i; k++) touche(window.ardoise.doc.cur > i ? 'PageUp' : 'PageDown', { altKey: true });
          if (window.ardoise.doc.cur !== i) throw new Error('page ' + i + ' non affichée');
          document.querySelectorAll('#app .bloc-illisible').forEach((x) => { const h = x.closest('[data-id]') || x; fautes.push(nommer(h.dataset.id || x.dataset.bid) + ' : cadre (' + (ed ? 'édition' : 'lecture') + ')'); });
        }
      }
      await basculer(false);
    } catch (e) { fautes.push('passage ' + Object.values(table).slice(0, 3).join(', ') + '… = ' + JSON.stringify(V) + ' : ' + String(e && e.stack || e).split('\\n').slice(0, 2).join(' ')); }
    window.__erreurs.forEach((a) => fautes.push(/bloc illisible/.test(a[0]) ? nommer(a[1]) + ' : ' + a[2] : 'erreur ' + Object.values(table).slice(0, 3).join(', ') + '… = ' + JSON.stringify(V) + ' : ' + a.join(' ').slice(0, 200)));
    out.push(...fautes);
  }
  return [...new Set(out)];
})()`;

export const nom = 'sonde de robustesse';
export default async function ({ ecran, charger, evalue, mesure, echec }) {
  await ecran(1100, false);
  await charger();
  await evalue(`(() => { window.__erreurs = []; const ce = console.error; console.error = function () { window.__erreurs.push(Array.prototype.map.call(arguments, (a) => a && a.message ? a.message : String(a))); return ce.apply(console, arguments); };
    addEventListener('error', (e) => window.__erreurs.push(['exception', String(e.message)])); addEventListener('unhandledrejection', (e) => window.__erreurs.push(['promesse', String(e.reason && e.reason.message || e.reason)]));
    window.__base = JSON.parse(JSON.stringify(window.ardoise.doc)); return true; })()`);
  const debut = Date.now();
  // la base elle-même s'ouvre proprement (sinon tout cas échouerait pour une autre raison)
  const base = await evalue(`(async () => { window.__erreurs.length = 0; window.ardoise.load(window.__base); await new Promise((r) => requestAnimationFrame(r)); return window.__erreurs.concat([...document.querySelectorAll('#app .bloc-illisible')].map(() => ['cadre'])); })()`);
  mesure(); if (base.length) { echec('la visite guidée elle-même : ' + JSON.stringify(base)); return; }
  for (const v of VALEURS) {
    const fautes = await evalue(SONDE(v));
    mesure(); if (fautes.length) echec(fautes.length + ' cas en échec pour ' + JSON.stringify(v) + ' :\n  ' + fautes.join('\n  '));
  }
  console.log('sonde de robustesse : ' + Math.round((Date.now() - debut) / 1000) + ' s');
}
