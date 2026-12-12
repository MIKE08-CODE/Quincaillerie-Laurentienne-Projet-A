import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import {
  isCommonPassword,
  loadCommonPasswords,
  parsePrice,
  validateEmail,
  validateName,
  validateNewPassword,
  validateOtp,
} from "./rules";

describe("Courriel : mêmes décisions que l'API (EmailStr / email-validator)", () => {
  // Résultats relevés en interrogeant directement le schéma Pydantic de l'API.
  const accepted = [
    "a@b.co",
    "a@b.c",
    "a@example.com",
    "é@ex.com",
    "a@éx.com",
    "a+b@c.com",
    "A@C.COM",
    "a!#$%&'*/=?^`{|}~@c.com",
    "  marie@example.com  ",
  ];
  const refused = [
    "a@b",
    "a..b@c.com",
    ".a@c.com",
    "a.@c.com",
    "a@-b.com",
    "a@b-.com",
    "a@b.123",
    "a@localhost",
    "a@x.local",
    "a@x.test",
    "a b@c.com",
    '"a"@c.com',
    "a@c.com.",
    "a@[1.2.3.4]",
    "a@b.c1",
    "a@b.co1",
    "a@b_c.com",
    `${"x".repeat(65)}@c.com`,
    "",
  ];
  it.each(accepted)("accepte %s", (email) => {
    expect(validateEmail(email)).toBeNull();
  });
  it.each(refused)("refuse %s", (email) => {
    expect(validateEmail(email)).not.toBeNull();
  });
});

describe("Mot de passe : politique de l'API (password_policy.py)", () => {
  const ctx = {
    email: "marie.gagnon@example.com",
    firstName: "Marie",
    lastName: "Gagnon",
  };
  it.each([
    ["", "validation.required"],
    ["court", "auth.errors.password_too_short"],
    ["x".repeat(129), "auth.errors.password_too_long"],
    ["abababababab", "auth.errors.password_too_simple"],
    ["Marie-perceuse-42", "auth.errors.password_contains_personal_info"],
    ["Perceuse-GAGNON-42", "auth.errors.password_contains_personal_info"],
    ["marie.gagnon-2026!", "auth.errors.password_contains_personal_info"],
    ["Quincaillerie-2026", "auth.errors.password_contains_personal_info"],
    ["Rivière-Pelle-Écrou-42", null],
  ])("%s → %s", (password, expected) => {
    expect(validateNewPassword(password, ctx)).toBe(expected);
  });

  it("compte les caractères après normalisation NFKC, comme l'API", () => {
    // 12 « é » décomposés (e + accent) = 24 unités, mais 12 caractères une fois normalisés.
    const decomposed = "é".repeat(6) + "abcdef";
    expect(validateNewPassword(decomposed)).toBeNull();
  });

  it("refuse les mots de passe courants de la liste de l'API", async () => {
    const list = await loadCommonPasswords();
    const sample = [...list][0] ?? "";
    expect(isCommonPassword(sample.toUpperCase(), list)).toBe(true);
    expect(validateNewPassword(sample, {}, true)).toBe(
      "auth.errors.password_too_common",
    );
    expect(isCommonPassword("Rivière-Pelle-Écrou-42", list)).toBe(false);
  });

  const apiList = resolve(
    __dirname,
    "../../../api/app/core/data/common_passwords.txt",
  );
  it.skipIf(!existsSync(apiList))(
    "la liste du site est identique à celle de l'API",
    () => {
      const web = readFileSync(
        resolve(__dirname, "common-passwords.txt"),
        "utf8",
      );
      expect(web).toBe(readFileSync(apiList, "utf8"));
    },
  );
});

describe("Autres règles", () => {
  it("noms : 1 à 100 caractères, espaces retirés", () => {
    expect(validateName("   ")).toBe("validation.required");
    expect(validateName("x".repeat(100))).toBeNull();
    expect(validateName("x".repeat(101))).toBe("validation.tooLong");
  });

  it("code MFA : exactement 6 chiffres", () => {
    expect(validateOtp("123456")).toBeNull();
    expect(validateOtp("12345")).toBe("validation.otp");
    expect(validateOtp("12a456")).toBe("validation.otp");
  });

  it.each([
    ["129,99", 12999],
    ["129.9", 12990],
    ["1 299,99 $", 129999],
    ["0", 0],
    ["1000000", 100_000_000],
  ])("prix %s → %i cents", (raw, cents) => {
    expect(parsePrice(raw)).toEqual({ cents });
  });

  it.each(["", "abc", "-5", "12,345", "1e3", "1000000.01"])(
    "prix %s refusé",
    (raw) => {
      expect(parsePrice(raw)).toHaveProperty("error");
    },
  );
});
