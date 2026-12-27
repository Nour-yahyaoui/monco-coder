'use strict';
/**
 * Après la compilation, `dist/` doit être explicitement un paquet ESM.
 *
 * Le `package.json` du projet déclare déjà `"type": "module"`, mais on écrit
 * le marqueur dans `dist/` aussi : la fonction déployée reste alors correcte
 * même si le `package.json` racine n'accompagne pas le dossier compilé.
 */
const fs = require('node:fs');
const path = require('node:path');

const dist = path.join(__dirname, '..', 'dist');
if (!fs.existsSync(dist)) {
  console.error('finalize-dist : le dossier dist/ est absent.');
  process.exit(1);
}
fs.writeFileSync(
  path.join(dist, 'package.json'),
  `${JSON.stringify({ type: 'module' }, null, 2)}\n`,
);
