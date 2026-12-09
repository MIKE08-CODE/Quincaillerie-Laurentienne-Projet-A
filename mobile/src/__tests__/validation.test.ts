/**
 * @jest-environment node
 */
declare const __dirname: string;
const { readFileSync } = jest.requireActual<{
  readFileSync: (path: string, encoding: string) => string;
}>("fs");

import { messages } from "../i18n";
import { COMMON_PASSWORDS } from "../validation/commonPasswords";
import {
  errorText,
  isCommonPassword,
  validateEmail,
  validateName,
  validateNewPassword,
  validateOtp,
  validateQuestion,
  validateSearch,
} from "../validation/rules";

describe("courriel (même règle que l'API)", () => {
  it.each([
    "marie@example.com",
    " marie.gagnon+qc@exemple.ca ",
    "élise@courriel.qc.ca",
  ])("accepte %s", (email) => {
    expect(validateEmail(email)).toBeNull();
  });

  it.each([
    ["", "required"],
    ["marie", "emailFormat"],
    ["@example.com", "emailFormat"],
    ["marie@", "emailFormat"],
    ["ma rie@example.com", "emailFormat"],
    ["marie..g@example.com", "emailFormat"],
    ["marie@example", "emailDomain"],
    ["marie@exa_mple.com", "emailDomain"],
    ["marie@poste.local", "emailDomain"],
    ["marie@qa.test", "emailDomain"],
    [`${"a".repeat(65)}@example.com`, "emailFormat"],
  ])("refuse « %s » (%s)", (email, code) => {
    expect(validateEmail(email)).toBe(code);
  });
});

describe("mot de passe (A-AUTH-03, même ordre que password_policy.py)", () => {
  const context = {
    email: "marie.gagnon@example.com",
    firstName: "Marie",
    lastName: "Gagnon",
  };

  it("accepte une phrase de passe", () => {
    expect(
      validateNewPassword("Trois pommes vertes au marché", context),
    ).toBeNull();
  });

  it.each([
    ["", "required"],
    ["court1!", "password_too_short"],
    ["x".repeat(129) + "yz", "password_too_long"],
    ["000000000000", "password_too_common"],
    ["abababababab", "password_too_simple"],
    ["MonNomEstGagnon2026", "password_contains_personal_info"],
    ["J'aime la Quincaillerie!", "password_contains_personal_info"],
  ])("refuse « %s » : %s", (password, code) => {
    expect(validateNewPassword(password, context)).toBe(code);
  });

  it("compte les caractères Unicode après normalisation NFKC, comme len() en Python", () => {
    expect(validateNewPassword("ééééééééééé".normalize("NFD") + "x")).toBe(
      "password_too_simple",
    );
  });

  it("utilise exactement la liste de l'API", () => {
    const api = readFileSync(
      `${__dirname}/../../../api/app/core/data/common_passwords.txt`,
      "utf8",
    )
      .split(/\r?\n/)
      .filter((line: string) => line && !line.startsWith("#"));
    expect([...COMMON_PASSWORDS]).toEqual(api);
    expect(isCommonPassword("000000000000")).toBe(true);
  });
});

describe("autres champs", () => {
  it("nom : 1 à 100 caractères, espaces retirés", () => {
    expect(validateName("  ")).toBe("required");
    expect(validateName("Gagnon")).toBeNull();
    expect(validateName("a".repeat(101))).toBe("tooLong");
  });

  it("code MFA : exactement 6 chiffres", () => {
    expect(validateOtp("")).toBe("required");
    expect(validateOtp("12345")).toBe("otp");
    expect(validateOtp("12a456")).toBe("otp");
    expect(validateOtp("123456")).toBeNull();
  });

  it("recherche : 1 à 100 caractères", () => {
    expect(validateSearch("  ")).toBe("required");
    expect(validateSearch("perceuse")).toBeNull();
    expect(validateSearch("p".repeat(101))).toBe("tooLong");
  });

  it("question au Conseiller : 1 à 1000 caractères", () => {
    expect(validateQuestion("Quelle perceuse?")).toBeNull();
    expect(validateQuestion("q".repeat(1001))).toBe("question");
  });

  it("traduit chaque code d'erreur dans les deux langues", () => {
    for (const lang of ["fr", "en"] as const) {
      const t = messages(lang);
      expect(errorText(t, "required")).toBe(t.validation.required);
      expect(errorText(t, "tooLong", 100)).toContain("100");
      expect(errorText(t, "password_too_common")).toBe(
        t.auth.errors.password_too_common,
      );
      expect(errorText(t, null)).toBeUndefined();
    }
  });
});
