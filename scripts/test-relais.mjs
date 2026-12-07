// Essai du relais (relais/relais.mjs) : deux copies, diffusion, rattrapage, instantané, clé refusée, redémarrage,
// puis les plafonds : fragments, place totale, nombre de salons, déchargement et comptage au démarrage.
// node scripts/test-relais.mjs
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import { appendFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';

let dir = mkdtempSync(path.join(tmpdir(), 'relais-'));
const dossiers = [dir];
const port = 20000 + Math.floor(Math.random() * 20000);
const url = `ws://127.0.0.1:${port}`;
let proc;
// env : variables en plus (MAX_TOTAL, MAX_SALONS, ESSAI_DECHARGEMENT_MS…) ; neuf : nouveau dossier DONNEES vide
const demarrer = (env = {}, neuf = false) => new Promise((res, rej) => {
  if (neuf) { dir = mkdtempSync(path.join(tmpdir(), 'relais-')); dossiers.push(dir); }
  proc = spawn(process.execPath, [new URL('../relais/relais.mjs', import.meta.url).pathname], { env: { ...process.env, PORT: port, HOTE: '127.0.0.1', DONNEES: dir, MAX_TRAME: '1', ...env } });
  proc.stdout.on('data', (d) => { if (String(d).includes('Relais')) res(); });
  proc.stderr.on('data', (d) => process.stderr.write(d));
  proc.on('exit', (c) => { if (c) rej(new Error('relais arrêté : ' + c)); });
});
const arreter = () => new Promise((res) => { proc.once('exit', res); proc.kill(); });
const client = () => new Promise((res, rej) => {
  const ws = new WebSocket(url), file = [], att = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); const w = att.findIndex((a) => a.f(m)); if (w >= 0) att.splice(w, 1)[0].r(m); else file.push(m); };
  ws.onopen = () => res({
    ws, send: (o) => ws.send(JSON.stringify(o)),
    attendre: (f, ms = 2000) => new Promise((r, j) => { const i = file.findIndex(f); if (i >= 0) return r(file.splice(i, 1)[0]); const t = setTimeout(() => j(new Error('attente dépassée')), ms); att.push({ f, r: (m) => { clearTimeout(t); r(m); } }); }),
  });
  ws.onerror = rej;
});
const ok = (c, m) => { if (!c) throw new Error(m); };
const salonId = 'S'.repeat(43), auth = 'A'.repeat(43);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
// attend qu'une condition devienne vraie (2 s au plus) plutôt qu'une attente fixe ; rend la dernière valeur
const jusqua = async (f, ms = 2000) => { const fin = Date.now() + ms; let v; while (!(v = f()) && Date.now() < fin) await pause(20); return v; };

// Poignée de main brute (node:net) : le WebSocket de Node ne sait ni fragmenter ni poser d'en-tête.
// brut({ entetes }) → { statut, sock, trame(op, donnees, fin), envoyer(o), attendre(f, ms), fermeture(ms) }.
// Un statut autre que 101 (un refus HTTP) est rendu aussi, avec la socket telle que le relais l'a laissée.
const brut = ({ entetes = {} } = {}) => new Promise((res, rej) => {
  const sock = net.connect(port, '127.0.0.1');
  const lignes = Object.entries({ Host: `127.0.0.1:${port}`, Upgrade: 'websocket', Connection: 'Upgrade', 'Sec-WebSocket-Key': crypto.randomBytes(16).toString('base64'), 'Sec-WebSocket-Version': '13', ...entetes })
    .map(([k, v]) => `${k}: ${v}\r\n`).join('');
  let tampon = Buffer.alloc(0), ouvert = false, code = null, ferme = false;
  const file = [], att = [], attFerme = [];
  const recu = (m) => { const w = att.findIndex((a) => a.f(m)); if (w >= 0) att.splice(w, 1)[0].r(m); else file.push(m); };
  const lire = () => {
    for (;;) {
      if (tampon.length < 2) return;
      let n = tampon[1] & 127, o = 2;
      if (n === 126) { if (tampon.length < 4) return; n = tampon.readUInt16BE(2); o = 4; }
      else if (n === 127) { if (tampon.length < 10) return; n = Number(tampon.readBigUInt64BE(2)); o = 10; }
      if (tampon.length < o + n) return;
      const op = tampon[0] & 15, p = tampon.subarray(o, o + n); tampon = tampon.subarray(o + n);
      if (op === 1) recu(JSON.parse(p.toString('utf8')));
      else if (op === 8) code = p.length >= 2 ? p.readUInt16BE(0) : 1005;
    }
  };
  const r = {
    sock, statut: 0,
    // trame masquée, comme l'envoie un navigateur ; fin = false pour un fragment
    trame: (op, donnees, fin = true) => {
      const d = Buffer.from(donnees), n = d.length, k = crypto.randomBytes(4), b0 = (fin ? 0x80 : 0) | op;
      const h = n < 126 ? Buffer.from([b0, 0x80 | n]) : n < 65536 ? Buffer.from([b0, 0x80 | 126, n >> 8, n & 255]) : Buffer.alloc(10);
      if (n >= 65536) { h[0] = b0; h[1] = 0x80 | 127; h.writeBigUInt64BE(BigInt(n), 2); }
      for (let i = 0; i < n; i++) d[i] ^= k[i & 3];
      if (!sock.destroyed) sock.write(Buffer.concat([h, k, d]));
    },
    envoyer: (o) => r.trame(1, JSON.stringify(o)),
    attendre: (f, ms = 2000) => new Promise((ok2, ko) => { const i = file.findIndex(f); if (i >= 0) return ok2(file.splice(i, 1)[0]); const t = setTimeout(() => ko(new Error('attente dépassée')), ms); att.push({ f, r: (m) => { clearTimeout(t); ok2(m); } }); }),
    // une fois la socket fermée : code de la trame de fermeture reçue, ou null sans elle
    fermeture: (ms = 2000) => new Promise((ok2, ko) => { if (ferme) return ok2(code); const t = setTimeout(() => ko(new Error('fermeture attendue')), ms); attFerme.push((c) => { clearTimeout(t); ok2(c); }); }),
  };
  sock.on('connect', () => sock.write(`GET / HTTP/1.1\r\n${lignes}\r\n`));
  sock.on('data', (d) => {
    tampon = Buffer.concat([tampon, d]);
    if (!ouvert) {
      const i = tampon.indexOf('\r\n\r\n'); if (i < 0) return;
      r.statut = +tampon.subarray(0, i).toString().split(' ')[1]; tampon = tampon.subarray(i + 4); ouvert = true;
      res(r);
    }
    lire();
  });
  sock.on('close', () => { ferme = true; if (!ouvert) { ouvert = true; res(r); } attFerme.splice(0).forEach((f) => f(code)); });
  sock.on('error', (e) => { if (!ouvert) rej(e); });
});
// rejoint un salon et rend le bienvenue ou l'erreur
const rejoindre = (x, salon, cle = auth, depuis = 0) => { x.send({ t: 'rejoindre', salon, auth: cle, depuis }); return x.attendre((m) => m.t === 'bienvenue' || m.t === 'erreur'); };
const salonN = (i) => 'N' + String(i).padStart(42, '0');

try {
  await demarrer();
  const a = await client(), b = await client();
  a.send({ t: 'rejoindre', salon: salonId, auth, depuis: 0 });
  const w = await a.attendre((m) => m.t === 'bienvenue'); ok(w.seq === 0 && !w.trames.length, 'salon vide');
  b.send({ t: 'rejoindre', salon: salonId, auth, depuis: 0 }); await b.attendre((m) => m.t === 'bienvenue');
  a.send({ t: 'presence', d: 'chiffré-A' }); ok((await b.attendre((m) => m.t === 'presence')).d === 'chiffré-A', 'présence diffusée');
  a.send({ t: 'envoi', id: 1, d: 'x1' });
  ok((await a.attendre((m) => m.t === 'recu')).s === 1, 'accusé de réception');
  ok((await b.attendre((m) => m.t === 'trame')).d === 'x1', 'trame diffusée');
  for (let i = 2; i <= 5; i++) { a.send({ t: 'envoi', id: i, d: 'x' + i }); await a.attendre((m) => m.t === 'recu'); }
  // une copie en retard rattrape ce qui lui manque
  const c = await client(); c.send({ t: 'rejoindre', salon: salonId, auth, depuis: 2 });
  const wc = await c.attendre((m) => m.t === 'bienvenue');
  ok(wc.trames.map((t) => t.d).join() === 'x3,x4,x5' && wc.presents.length === 1, 'rattrapage depuis 2 : ' + JSON.stringify(wc));
  // instantané : remplace les trames 1 à 4
  a.send({ t: 'instantane', jusqua: 4, d: 'etat-1-4' }); await new Promise((r) => setTimeout(r, 100));
  // mauvaise clé
  const d = await client(); d.send({ t: 'rejoindre', salon: salonId, auth: 'B'.repeat(43), depuis: 0 });
  ok((await d.attendre((m) => m.t === 'erreur')).code === 'cle', 'clé refusée');
  // trop gros (MAX_TRAME = 1 Mo)
  a.send({ t: 'envoi', id: 9, d: 'z'.repeat(1.2 * 1024 * 1024) });
  ok((await a.attendre((m) => m.t === 'erreur')).code === 'trop-gros', 'envoi trop gros refusé');
  // départ
  b.ws.close(); ok((await a.attendre((m) => m.t === 'depart')).de, 'départ annoncé');
  [a, c, d].forEach((x) => x.ws.close());
  // redémarrage : tout est relu depuis le disque
  await arreter(); await demarrer();
  const e = await client(); e.send({ t: 'rejoindre', salon: salonId, auth, depuis: 0 });
  const we = await e.attendre((m) => m.t === 'bienvenue');
  ok(we.seq === 5 && we.snap && we.snap.d === 'etat-1-4' && we.trames.map((t) => t.d).join() === 'x5', 'après redémarrage : ' + JSON.stringify(we));
  e.send({ t: 'envoi', id: 1, d: 'x6' }); ok((await e.attendre((m) => m.t === 'recu')).s === 6, 'numérotation reprise');
  e.ws.close();
  await arreter();

  // ---------- Fragments : la taille cumulée d'un message fragmenté est bornée à 2 × MAX_TRAME + 64 Ko ----------
  await demarrer({}, true);
  const f = await brut(); ok(f.statut === 101, 'poignée de main brute : ' + f.statut);
  f.envoyer({ t: 'rejoindre', salon: salonId, auth, depuis: 0 }); await f.attendre((m) => m.t === 'bienvenue');
  const morceau = 'y'.repeat(64 * 1024);
  f.trame(1, morceau, false);
  for (let i = 0; i < 40 && !f.sock.destroyed; i++) { f.trame(0, morceau, false); await pause(5); }
  ok((await f.attendre((m) => m.t === 'erreur')).code === 'trop-gros', 'fragments au-delà de la borne : trop-gros');
  ok((await f.fermeture()) === 1009, 'fragments au-delà de la borne : fermeture 1009');
  await arreter();

  // ---------- Place totale : MAX_TOTAL (Mo) compte tous les salons ----------
  await demarrer({ MAX_TOTAL: '0.01' }, true); // 10 485 octets
  const g = await client(); await rejoindre(g, salonId);
  g.send({ t: 'envoi', id: 1, d: 'a'.repeat(6000) }); ok((await g.attendre((m) => m.t === 'recu')).s === 1, 'premier envoi sous le plafond');
  g.send({ t: 'envoi', id: 2, d: 'b'.repeat(6000) });
  const pg = await g.attendre((m) => m.t === 'erreur');
  ok(pg.code === 'plein' && pg.id === 2 && pg.msg === 'Le relais est plein pour ce document', 'envoi au-delà du plafond : ' + JSON.stringify(pg));
  // un autre salon partage la même place
  const g2 = await client(); await rejoindre(g2, salonN(1));
  g2.send({ t: 'envoi', id: 1, d: 'c'.repeat(5000) }); ok((await g2.attendre((m) => m.t === 'erreur')).code === 'plein', 'plafond commun à tous les salons');
  // un instantané qui réduit la place est accepté, même relais plein
  g.send({ t: 'instantane', jusqua: 1, d: 'i'.repeat(1000) });
  await pause(100);
  const g3 = await client();
  ok((await rejoindre(g3, salonId)).snap?.d.length === 1000, 'instantané qui réduit la place accepté');
  g.send({ t: 'envoi', id: 3, d: 'b'.repeat(6000) }); ok((await g.attendre((m) => m.t === 'recu')).s === 2, 'place libérée par l’instantané');
  // un instantané qui ferait dépasser le plafond est ignoré
  g.send({ t: 'instantane', jusqua: 2, d: 'j'.repeat(11000) });
  await pause(100);
  const g4 = await client(); const wg4 = await rejoindre(g4, salonId);
  ok(wg4.snap.s === 1 && wg4.trames.length === 1, 'instantané au-delà du plafond ignoré : ' + JSON.stringify({ s: wg4.snap.s, n: wg4.trames.length }));
  [g, g2, g3, g4].forEach((x) => x.ws.close());
  await arreter();

  // ---------- Nombre de salons : MAX_SALONS refuse un salon inconnu, un salon connu entre toujours ----------
  await demarrer({ MAX_SALONS: '2', ESSAI_DECHARGEMENT_MS: '200' }, true);
  const h1 = await client(), h2 = await client(), h3 = await client();
  await rejoindre(h1, salonN(1)); h1.send({ t: 'envoi', id: 1, d: 'a'.repeat(6000) }); await h1.attendre((m) => m.t === 'recu');
  await rejoindre(h2, salonN(2)); h2.send({ t: 'envoi', id: 1, d: 'b'.repeat(10) }); await h2.attendre((m) => m.t === 'recu');
  const ph = await rejoindre(h3, salonN(3));
  ok(ph.t === 'erreur' && ph.code === 'plein' && ph.msg === 'Le relais n’accepte plus de nouveau document', 'salon inconnu au-delà du plafond : ' + JSON.stringify(ph));
  ok(!existsSync(path.join(dir, salonN(3))), 'salon refusé : rien écrit sur le disque');
  const h4 = await client(); ok((await rejoindre(h4, salonN(1))).t === 'bienvenue', 'salon connu accepté au plafond');

  // ---------- Déchargement : un salon sans connexion sort de la mémoire, puis il est relu du disque sans perte ----------
  [h1, h2, h3, h4].forEach((x) => x.ws.close());
  await pause(400);
  // relu du disque : une ligne ajoutée au journal pendant qu'il est déchargé apparaît au retour d'une copie
  appendFileSync(path.join(dir, salonN(1), 'journal.jsonl'), JSON.stringify({ s: 2, d: 'disque' }) + '\n');
  const h5 = await client(); const wh5 = await rejoindre(h5, salonN(1));
  ok(wh5.seq === 2 && wh5.trames.map((t) => t.d.slice(0, 6)).join() === 'aaaaaa,disque', 'salon déchargé puis relu sans perte : ' + JSON.stringify({ seq: wh5.seq, n: wh5.trames.length }));
  h5.ws.close();
  await arreter();

  // ---------- Comptage au démarrage : salons et place sont comptés d'après les fichiers, sans charger les journaux ----------
  await demarrer({ MAX_SALONS: '2', MAX_TOTAL: '0.01' });
  const k1 = await client(); ok((await rejoindre(k1, salonN(3))).code === 'plein', 'au redémarrage : salons du disque comptés');
  const k2 = await client(); ok((await rejoindre(k2, salonN(2))).t === 'bienvenue', 'au redémarrage : salon connu accepté');
  // le salon 1 (6 000 octets) n'est pas chargé, mais sa place compte
  k2.send({ t: 'envoi', id: 1, d: 'c'.repeat(5000) }); ok((await k2.attendre((m) => m.t === 'erreur')).code === 'plein', 'au redémarrage : place du disque comptée');
  k2.send({ t: 'envoi', id: 2, d: 'c'.repeat(3000) }); ok((await k2.attendre((m) => m.t === 'recu')).s === 2, 'au redémarrage : envoi sous le plafond');
  [k1, k2].forEach((x) => x.ws.close());
  await arreter();
  // plafond abaissé sous la place déjà prise : un instantané qui réduit la place passe encore, même au-delà du plafond
  await demarrer({ MAX_TOTAL: '0.002' }); // 2 097 octets, pour environ 9 000 sur le disque
  const k3 = await client(); await rejoindre(k3, salonN(1));
  k3.send({ t: 'instantane', jusqua: 2, d: 'r'.repeat(1000) });
  await pause(100);
  const k4 = await client(); const wk4 = await rejoindre(k4, salonN(1));
  ok(wk4.snap?.s === 2 && wk4.snap.d.length === 1000, 'relais au-delà du plafond : instantané qui réduit accepté');
  [k3, k4].forEach((x) => x.ws.close());
  await arreter();

  // ---------- Salon vide : sans aucun envoi, il est effacé au déchargement, et il ne compte plus ----------
  await demarrer({ MAX_SALONS: '1', ESSAI_DECHARGEMENT_MS: '200' }, true);
  const v1 = await client(); await rejoindre(v1, salonN(7)); v1.ws.close();
  await pause(50);
  // une connexion revenue avant le délai l'annule
  const v2 = await client(); await rejoindre(v2, salonN(7));
  await pause(400);
  ok(existsSync(path.join(dir, salonN(7), 'cle')), 'délai annulé par une connexion revenue');
  v2.ws.close();
  ok(await jusqua(() => !existsSync(path.join(dir, salonN(7)))), 'salon sans envoi effacé du disque');
  const v3 = await client(); ok((await rejoindre(v3, salonN(8))).t === 'bienvenue', 'salon effacé : il ne compte plus dans le plafond');
  v3.ws.close();
  await arreter();

  // ---------- Connexions par adresse : MAX_CONNEXIONS_IP, au-delà HTTP 429 sans passer en WebSocket ----------
  await demarrer({ MAX_CONNEXIONS_IP: '2' }, true);
  // toute connexion compte, même sans rejoindre de salon
  const i1 = await brut(), i2 = await brut();
  ok(i1.statut === 101 && i2.statut === 101, 'connexions sous la limite acceptées');
  const i3 = await brut();
  ok(i3.statut === 429, 'au-delà de la limite par adresse : ' + i3.statut);
  ok((await i3.fermeture()) === null, '429 : socket fermée, sans trame WebSocket');
  // la fermeture d'une connexion libère sa place
  i1.sock.destroy();
  let i4; for (const fin = Date.now() + 2000; Date.now() < fin; await pause(50)) { i4 = await brut(); if (i4.statut === 101) break; }
  ok(i4.statut === 101, 'place libérée à la fermeture');
  [i2, i4].forEach((x) => x.sock.destroy());
  await arreter();

  // avec IP_ENTETE : la dernière adresse de l'en-tête, les précédentes (écrites par le client) ne comptent pas
  await demarrer({ MAX_CONNEXIONS_IP: '2', IP_ENTETE: 'X-Forwarded-For' }, true);
  const xff = (v) => brut({ entetes: { 'X-Forwarded-For': v } });
  const j1 = await xff('1.1.1.1, 9.9.9.9'), j2 = await xff('2.2.2.2,9.9.9.9');
  ok(j1.statut === 101 && j2.statut === 101, 'en-tête : connexions sous la limite acceptées');
  ok((await xff('3.3.3.3, 9.9.9.9')).statut === 429, 'en-tête : adresses fausses en tête comptées pour une seule');
  const j3 = await xff('9.9.9.8'); ok(j3.statut === 101, 'en-tête : une autre dernière adresse a sa propre limite');
  const j4 = await brut(); ok(j4.statut === 101, 'sans l’en-tête : adresse de la socket');
  [j1, j2, j3, j4].forEach((x) => x.sock.destroy());
  await arreter();

  console.log('relais : OK');
} finally {
  if (proc && proc.exitCode === null && proc.signalCode === null) await arreter();
  for (const x of dossiers) rmSync(x, { recursive: true, force: true });
}
