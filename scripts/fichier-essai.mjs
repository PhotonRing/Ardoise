// Fichier d'essai d'une vérification manuelle : dist/ardoise.html du checkout donné (déjà construit), avec le document
// JSON donné à la place du document vide, écrit dans <sortie.html> puis ouvert par ouvrir-sans-erreur.mjs.
//   node scripts/fichier-essai.mjs <checkout construit> <document.json> <sortie.html>
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';

const [checkout, document, sortie] = process.argv.slice(2);
if (!sortie) { console.error('usage : node scripts/fichier-essai.mjs <checkout construit> <document.json> <sortie.html>'); process.exit(2); }
const page = readFileSync(join(checkout, 'dist/ardoise.html'), 'utf8');
const doc = JSON.parse(readFileSync(document, 'utf8'));
const vide = '<script id="ardoise-doc" type="application/json">{}</script>';
if (!page.includes(vide)) { console.error('balise ardoise-doc vide introuvable dans dist/ardoise.html'); process.exit(1); }
// « < » échappé : un « </script> » dans le texte du document fermerait la balise
writeFileSync(sortie, page.replace(vide, () => vide.replace('{}', JSON.stringify(doc).replace(/</g, '\\u003c'))));
execFileSync(process.execPath, [new URL('./ouvrir-sans-erreur.mjs', import.meta.url).pathname, resolve(sortie)], { stdio: 'inherit' });
console.log(resolve(sortie));
