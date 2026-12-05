// Fichier d'essai d'une vérification manuelle : dist/ardoise.html du checkout donné, reconstruit, avec le document JSON
// donné à la place du document vide, ouvert par ouvrir-sans-erreur.mjs ; sa source est notée dans <sortie.html>.source.json.
// --refaire régénère les fichiers d'un dossier dont le checkout a un autre commit (après une ronde de corrections).
//   node scripts/fichier-essai.mjs <checkout> <document.json> <sortie.html>
//   node scripts/fichier-essai.mjs --refaire <dossier>
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';

const SUFFIXE = '.source.json';
const commitDe = checkout => execFileSync('git', ['-C', checkout, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
// Un worktree modifié a un état que le commit ne nomme pas : on régénère toujours
const modifie = checkout => execFileSync('git', ['-C', checkout, 'status', '--porcelain', '--untracked-files=no'], { encoding: 'utf8' }).trim() !== '';

function ecrire(checkout, document, sortie) {
  checkout = resolve(checkout); document = resolve(document); sortie = resolve(sortie);
  execFileSync(process.execPath, ['build.mjs'], { cwd: checkout, stdio: 'ignore' });
  const page = readFileSync(join(checkout, 'dist/ardoise.html'), 'utf8');
  const doc = JSON.parse(readFileSync(document, 'utf8'));
  const vide = '<script id="ardoise-doc" type="application/json">{}</script>';
  if (!page.includes(vide)) { console.error('balise ardoise-doc vide introuvable dans dist/ardoise.html'); process.exit(1); }
  // « < » échappé : un « </script> » dans le texte du document fermerait la balise
  writeFileSync(sortie, page.replace(vide, () => vide.replace('{}', JSON.stringify(doc).replace(/</g, '\\u003c'))));
  writeFileSync(sortie + SUFFIXE, JSON.stringify({ checkout, document, commit: commitDe(checkout), modifie: modifie(checkout) }, null, 1) + '\n');
  execFileSync(process.execPath, [new URL('./ouvrir-sans-erreur.mjs', import.meta.url).pathname, sortie], { stdio: 'inherit' });
  console.log(sortie);
}

function refaire(dossier) {
  let echecs = 0, refaits = 0, a_jour = 0;
  for (const nom of readdirSync(dossier).filter(n => n.endsWith(SUFFIXE))) {
    const sortie = resolve(dossier, nom.slice(0, -SUFFIXE.length));
    const src = JSON.parse(readFileSync(join(dossier, nom), 'utf8'));
    if (!existsSync(src.checkout) || !existsSync(src.document)) { console.error(`introuvable pour ${sortie} : ${existsSync(src.checkout) ? src.document : src.checkout}`); echecs++; continue; }
    if (!src.modifie && !modifie(src.checkout) && commitDe(src.checkout) === src.commit) { a_jour++; continue; }
    ecrire(src.checkout, src.document, sortie); refaits++;
  }
  console.log(`fichiers d'essai : ${refaits} régénéré(s), ${a_jour} à jour, ${echecs} introuvable(s)`);
  if (echecs) process.exit(1);
}

const args = process.argv.slice(2);
if (args[0] === '--refaire' && args[1]) refaire(args[1]);
else if (args.length === 3) ecrire(...args);
else { console.error('usage : node scripts/fichier-essai.mjs <checkout> <document.json> <sortie.html>\n        node scripts/fichier-essai.mjs --refaire <dossier>'); process.exit(2); }
