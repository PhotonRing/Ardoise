// Sujet : synchronisation forgée. Un faux relais dans la page (WebSocket remplacé avant les scripts) envoie à une copie neuve
// des modifications forgées : un bloc, un kanban et ses cartes aux identifiants piégés, des champs html piégés, un tableau mal
// typé, puis une carte en direct et deux présences, l'une avec un bloc `p.b` et un nom piégés. Rien ne s'exécute, en lecture
// comme en édition ; les identifiants sont corrigés, le tableau aussi, la présence piégée est ignorée et la présence témoin
// est montrée sur son bloc. Origine : pentest du 2026-12-05, spec robustesse-pentest, ticket 08 (sujet 6).
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import vm from 'node:vm';
import { jusqua } from './outils/attente.mjs';
import { GUET, SURVOL, DANGERS, IDS } from './outils/charges-pentest.mjs';

// moteur de fusion chargé dans Node (comme scripts/test-synchro.mjs) : il forge les opérations qu'une autre copie enverrait
const src = (f) => readFileSync(new URL('../../src/js/' + f, import.meta.url), 'utf8');
const moteur = vm.createContext({});
vm.runInContext(src('05-synchro-moteur.js') + '\nthis.E = { synCreate, synDiff, synJSON };', moteur);
const { synCreate, synDiff, synJSON } = moteur.E;
const VERSION = +/var VERSION = (\d+)/.exec(src('00-entete.js'))[1];

let n = 0;
const P = () => 'x"\'><img src=x onerror=__x(' + (++n) + ')>';
const H = (s) => s + '<img src=x onerror=__x(' + (++n) + ')>';
const CARTE = P();
const RECU = { title: 'Reçu', pages: [{ id: P(), title: H('Accueil'), blocks: [
  { id: P(), type: 'texte', lignes: [{ html: H('Ligne reçue') }] },
  { id: P(), type: 'kanban', cols: [{ id: P(), title: H('À faire'), cards: [{ id: P(), title: H('Carte reçue'), dep: [CARTE] }, { id: CARTE, title: 'Deux' }] }] },
  { id: 'tm', type: 'table', rows: 'mal typé' },
] }] };
const etat = synCreate('forge');
const TRAME1 = { o: synDiff(etat, {}, RECU), v: VERSION };
const avant = synJSON(etat.root), apres = JSON.parse(JSON.stringify(avant));
apres.pages[0].blocks[1].cols[0].cards.push({ id: P(), title: H('Carte en direct') });
const TRAME2 = { o: synDiff(etat, avant, apres), v: VERSION };

const CLE = randomBytes(32).toString('base64url');
const LOCAL = { title: 'Local', pages: [{ id: 'p1', title: 'Accueil', blocks: [{ id: 'a', type: 'texte', lignes: [{ html: 'local' }] }] }], sync: { relay: 'ws://relais.invalide', key: CLE } };
// faux relais : répond à « rejoindre » par « bienvenue » avec la première trame ; window.__relais envoie la suite
const RELAIS = `(() => {
  const b64u = (u) => btoa(String.fromCharCode(...u)).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '');
  const brut = (s) => { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); };
  const cle = crypto.subtle.importKey('raw', brut(${JSON.stringify(CLE)}), 'AES-GCM', false, ['encrypt']);
  const sceller = async (o) => { const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await cle, new TextEncoder().encode(JSON.stringify(o))));
    const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12); return b64u(out); };
  const R = { prise: null, recus: [] };
  R.recevoir = (m) => R.prise.onmessage({ data: JSON.stringify(m) });
  R.trame = async (s, o) => R.recevoir({ t: 'trame', s, d: await sceller(o) });
  R.presence = async (de, p) => R.recevoir({ t: 'presence', de, d: await sceller(p) });
  class FauxRelais {
    constructor(url) { this.url = url; this.readyState = 0; R.prise = this; queueMicrotask(() => { this.readyState = 1; if (this.onopen) this.onopen(); }); }
    send(t) { const m = JSON.parse(t); R.recus.push(m.t);
      if (m.t === 'rejoindre') sceller(${JSON.stringify(TRAME1)}).then((d) => R.recevoir({ t: 'bienvenue', seq: 1, trames: [{ s: 1, d }], presents: [] })); }
    close() { this.readyState = 3; }
  }
  window.WebSocket = FauxRelais; window.__relais = R; return true; })()`;
const EDITION = 'document.documentElement.classList.contains("is-edit")';
const TEXTE = (t) => `document.getElementById('app').textContent.includes(${JSON.stringify(t)})`;

export const nom = 'synchronisation forgée';
export default async function ({ ecran, cdp, evalue, visibles, mesure, echec }) {
  const dir = mkdtempSync(join(tmpdir(), 'ardoise-synchro-'));
  const scripts = [];
  try {
    const source = readFileSync(new URL('../../dist/ardoise.html', import.meta.url), 'utf8');
    const balise = '<script id="ardoise-doc" type="application/json">{}</script>';
    if (!source.includes(balise)) throw new Error('document embarqué introuvable dans dist/ardoise.html');
    const fichier = join(dir, 'synchro.html');
    writeFileSync(fichier, source.replace(balise, balise.replace('{}', JSON.stringify(LOCAL).replace(/</g, '\\u003c'))));
    await ecran(1000, false);
    for (const s of [GUET, RELAIS]) scripts.push((await cdp('Page.addScriptToEvaluateOnNewDocument', { source: s })).result.identifier);
    await cdp('Page.navigate', { url: 'file://' + fichier });
    const basculer = async (edition) => {
      for (const type of ['rawKeyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, modifiers: 2, key: 'e', code: 'KeyE', windowsVirtualKeyCode: 69 });
      if (!(await jusqua(evalue, (edition ? '' : '!') + EDITION))) throw new Error('le mode ' + (edition ? 'édition' : 'lecture') + ' ne s\'ouvre pas');
    };
    const releve = async (quand) => {
      mesure();
      await evalue(SURVOL);
      await jusqua(evalue, 'window.__hits.length > 0', 500);   // une image piégée lève onerror après son essai de chargement
      for (const h of [...new Set(await evalue('window.__hits'))]) echec(`${quand} : exécution de la charge ${h}`);
      for (const d of await evalue(DANGERS)) echec(`${quand}, DOM : ${d}`);
      const ids = await evalue(IDS); if (ids.length) echec(`${quand} : identifiants hors du motif : ${ids.join(' | ').slice(0, 200)}`);
    };

    // la copie neuve adopte le document du relais : identifiants corrigés, tableau mal typé corrigé
    if (!(await jusqua(evalue, TEXTE('Carte reçue') + ' && ' + TEXTE('Ligne reçue'), 10000))) {
      echec('le document reçu n\'est pas rendu (envois vus par le relais : ' + await evalue('window.__relais && window.__relais.recus.join(", ")') + ')'); return;
    }
    if (await evalue(EDITION)) await basculer(false);
    await releve('lecture');
    const tableau = await evalue(`JSON.stringify((window.ardoise.doc.pages[0].blocks.find((b) => b.id === 'tm') || {}).rows)`);
    if (!tableau || !tableau.startsWith('[')) echec('tableau reçu mal typé non corrigé : rows = ' + tableau);

    // en édition : une carte en direct, une présence piégée et une présence témoin sur le bloc texte
    await basculer(true);
    const page = await evalue('window.ardoise.doc.pages[0].id'), bloc = await evalue(`window.ardoise.doc.pages[0].blocks.find((b) => b.type === 'texte').id`);
    await evalue(`window.__relais.trame(2, ${JSON.stringify(TRAME2)}).then(() => true)`);
    await evalue(`window.__relais.presence('pair-piege', ${JSON.stringify({ a: 'acteur-piege', n: H('Piège'), pg: page, b: P(), m: 'edit', ver: '1' })}).then(() => true)`);
    await evalue(`window.__relais.presence('pair-temoin', ${JSON.stringify({ a: 'acteur-temoin', n: 'Témoin', pg: page, b: bloc, m: 'edit', ver: '1' })}).then(() => true)`);
    if (!(await jusqua(evalue, TEXTE('Carte en direct')))) echec('édition : la carte reçue en direct n\'apparaît pas');
    if (!(await jusqua(evalue, `!!document.querySelector('#app .blk[data-id="${bloc}"].syn-peer[data-syn="Témoin"]')`))) echec('édition : la présence témoin n\'est pas montrée sur son bloc');
    const avatars = await visibles('.syn-av', 'return x.title');
    if (JSON.stringify(avatars) !== JSON.stringify(['Témoin'])) echec('édition : personnes affichées ' + JSON.stringify(avatars) + ' au lieu de ["Témoin"] (la présence piégée doit être ignorée)');
    await releve('édition');
    await basculer(false);
    await releve('lecture, après l\'édition');
    const err = await evalue('window.__err'); if (err.length) echec('erreurs dans la page : ' + [...new Set(err)].join(' | ').slice(0, 600));
  } finally {
    for (const identifier of scripts) await cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier });
    rmSync(dir, { recursive: true, force: true });
  }
}
