import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const audit = fileURLToPath(
  new URL("./audit-check.mjs", import.meta.url),
);

function clean() {
  return {
    auditReportVersion: 2,
    vulnerabilities: {},
    metadata: {
      vulnerabilities: {
        info: 0,
        low: 0,
        moderate: 0,
        high: 0,
        critical: 0,
        total: 0,
      },
    },
  };
}

const cases = [
  ["Clean audit", clean(), 0, false],
];

for (const severity of [
  "info", "low", "moderate", "high", "critical",
]) {
  const report = clean();
  report.vulnerabilities["test-package"] = { severity };
  report.metadata.vulnerabilities[severity] = 1;
  report.metadata.vulnerabilities.total = 1;
  cases.push([`Severity ${severity}`, report, 1, false]);
}

function invalid(name, mutate) {
  const report = clean();
  mutate(report);
  cases.push([name, report, 1, false]);
}

invalid("Inconsistent counters", (r) => {
  r.vulnerabilities["test-package"] = {
    severity: "moderate",
  };
});

invalid("Nonzero total", (r) => {
  r.metadata.vulnerabilities.total = 1;
});

invalid("Missing metadata", (r) => {
  delete r.metadata;
});

invalid("Invalid structure", (r) => {
  r.vulnerabilities = [];
});

invalid("Invalid report version", (r) => {
  r.auditReportVersion = 1;
});

invalid("Negative counter", (r) => {
  r.metadata.vulnerabilities.low = -1;
});

invalid("Registry error", (r) => {
  r.error = { code: "E503" };
});

cases.push(["Invalid JSON", "{invalid", 1, false]);
cases.push(["npm failure", clean(), 1, true]);

const mock = `
const cp = require("node:child_process");
const { syncBuiltinESMExports } = require("node:module");

cp.execFileSync = function (command, args) {
  if (
    command !== "npm" ||
    JSON.stringify(args) !== JSON.stringify(["audit", "--json"])
  ) {
    throw new Error("Unexpected command");
  }

  if (process.env.QL_MOCK_FAILURE === "1") {
    throw new Error("Simulated npm failure");
  }

  return process.env.QL_MOCK_REPORT;
};

syncBuiltinESMExports();
`;

for (const [name, report, expected, failure] of cases) {
  test(name, () => {
    const dir = mkdtempSync(join(tmpdir(), "ql-audit-"));

    try {
      const preload = join(dir, "mock-npm.cjs");
      writeFileSync(preload, mock, "utf8");

      const result = spawnSync(
        process.execPath,
        ["--require", preload, audit],
        {
          encoding: "utf8",
          timeout: 20000,
          env: {
            ...process.env,
            QL_MOCK_REPORT:
              typeof report === "string"
                ? report
                : JSON.stringify(report),
            QL_MOCK_FAILURE: failure ? "1" : "0",
          },
        },
      );

      assert.ifError(result.error);
      assert.equal(result.signal, null);

      const output = result.stdout + result.stderr;

      assert.equal(result.status, expected, output);

      assert.match(
        output,
        expected === 0
          ? /Audit conforme : 0 vulnerabilite/
          : /Audit npm/,
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}
