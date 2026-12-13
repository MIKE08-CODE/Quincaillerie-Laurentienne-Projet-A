// Audit npm strict : aucune exception de securite.
import { execFileSync } from "node:child_process";

let report;

try {
  const raw = execFileSync("npm", ["audit", "--json"], {
    encoding: "utf8",
    shell: process.platform === "win32",
  });
  report = JSON.parse(raw);
} catch {
  console.error("Audit npm en echec : vulnerabilite ou erreur du registre.");
  process.exit(1);
}

const counts = report?.metadata?.vulnerabilities;

if (
  report?.error ||
  report?.auditReportVersion !== 2 ||
  !report.vulnerabilities ||
  typeof report.vulnerabilities !== "object" ||
  Array.isArray(report.vulnerabilities) ||
  !counts ||
  typeof counts !== "object" ||
  Array.isArray(counts) ||
  !["info", "low", "moderate", "high", "critical", "total"].every(
    (key) => Number.isInteger(counts[key]) && counts[key] >= 0,
  )
) {
  console.error("Audit npm indisponible : rapport invalide.");
  process.exit(1);
}

if (
  Object.keys(report.vulnerabilities).length !== 0 ||
  Object.values(counts).some((count) => count !== 0)
) {
  console.error("Audit npm non conforme : vulnerabilites detectees.");
  process.exit(1);
}

console.log("Audit conforme : 0 vulnerabilite, aucune exception.");
