// Génère src/validation/commonPasswords.ts depuis la liste de l'API (A-AUTH-03, #156 étape 3).
//
// Usage, depuis mobile/ : node scripts/generate-common-passwords.mjs
//
// Le fichier produit garde le format de api/app/core/data/common_passwords.txt : une entrée par
// ligne, sans guillemet ni virgule entre les entrées. Un tableau littéral (["…", "…"]) place un
// opérateur entre deux entrées voisines : les règles Gitleaks de type « mot-clé, opérateur,
// valeur » y voient alors un secret. Ce format a produit le faux positif linkedin-client-secret du
// commit 43651f3 (#140).
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(
  root,
  "..",
  "api",
  "app",
  "core",
  "data",
  "common_passwords.txt",
);
const target = join(root, "src", "validation", "commonPasswords.ts");

const entries = readFileSync(source, "utf8")
  .split(/\r?\n/)
  .filter((line) => line && !line.startsWith("#"));

for (const entry of entries) {
  if (/[`\\]|\$\{/.test(entry)) {
    throw new Error(
      "Entrée incompatible avec un gabarit String.raw : à traiter à part.",
    );
  }
}

writeFileSync(
  target,
  `/**
 * Mots de passe courants refusés par l'API : copie exacte de
 * \`api/app/core/data/common_passwords.txt\` (${entries.length} entrées, vérifiée par \`validation.test.ts\`).
 *
 * Fichier généré par \`node scripts/generate-common-passwords.mjs\` : ne pas modifier à la main.
 * Une entrée par ligne, comme le fichier de l'API (voir le script pour la raison).
 */
const LIST = String.raw\`
${entries.join("\n")}
\`;

export const COMMON_PASSWORDS: readonly string[] = LIST.split(/\\r?\\n/).filter(
  (entry) => entry.length > 0,
);
`,
);
console.log(`${entries.length} entrées écrites dans ${target}`);
