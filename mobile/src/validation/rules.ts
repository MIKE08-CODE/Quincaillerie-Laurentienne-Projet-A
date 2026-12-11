/**
 * Règles de saisie de l'application, alignées une à une sur celles de l'API (mêmes que le site web).
 *
 * Chaque fonction renvoie `null` si la valeur est acceptée, sinon un code d'erreur traduit par
 * `errorText`. L'application refuse donc exactement ce que l'API refuserait, avant l'envoi.
 *
 * Sources côté API :
 * - courriel : `EmailStr` de Pydantic (email-validator), sans vérification DNS;
 * - nom, prénom : `app/schemas/auth.py` (`Name`, 1 à 100 caractères, espaces retirés);
 * - mot de passe : `app/services/password_policy.py` (12 à 128 caractères après NFKC, etc.);
 * - code MFA : exactement 6 chiffres;
 * - recherche : `GET /search`, `q` de 1 à 100 caractères;
 * - conseiller : `app/schemas/chat.py` (1 à 1000 caractères).
 */
import type { Messages } from "../i18n";
import { COMMON_PASSWORDS } from "./commonPasswords";

export type PasswordError =
  | "password_too_short"
  | "password_too_long"
  | "password_too_common"
  | "password_too_simple"
  | "password_contains_personal_info";

export type RuleError =
  | "required"
  | "tooLong"
  | "emailFormat"
  | "emailDomain"
  | "emailTooLong"
  | "otp"
  | "consent"
  | "question"
  | PasswordError
  | null;

export const LIMITS = {
  emailMax: 254,
  emailLocalMax: 64,
  nameMax: 100,
  passwordMin: 12,
  passwordMax: 128,
  searchMax: 100,
  questionMax: 1000,
} as const;

/** Nombre de caractères Unicode (comme `len()` en Python), pas d'unités UTF-16. */
export function charCount(value: string): number {
  return [...value].length;
}

// Courriel -------------------------------------------------------------------
const LOCAL_ATOM = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~\-\u0080-￿]+$/u;
const DOMAIN_LABEL = /^[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?$/u;
const TOP_LEVEL = /^(?:\p{L}+|xn--[a-z0-9-]+)$/iu;
/** Domaines réservés refusés par l'API (email-validator, SPECIAL_USE_DOMAIN_NAMES). */
const SPECIAL_USE = ["arpa", "invalid", "local", "localhost", "onion", "test"];

export function validateEmail(raw: string): RuleError {
  const value = raw.trim();
  if (!value) return "required";
  if (charCount(value) > LIMITS.emailMax) return "emailTooLong";
  const at = value.lastIndexOf("@");
  if (at < 1 || at === value.length - 1 || value.indexOf("@") !== at) {
    return "emailFormat";
  }
  const local = value.slice(0, at);
  const domain = value.slice(at + 1).toLowerCase();
  if (charCount(local) > LIMITS.emailLocalMax) return "emailFormat";
  if (local.split(".").some((atom) => !LOCAL_ATOM.test(atom)))
    return "emailFormat";
  const labels = domain.split(".");
  if (labels.length < 2 || labels.some((label) => !DOMAIN_LABEL.test(label))) {
    return "emailDomain";
  }
  if (!TOP_LEVEL.test(labels[labels.length - 1] ?? "")) return "emailDomain";
  if (SPECIAL_USE.some((d) => domain === d || domain.endsWith(`.${d}`))) {
    return "emailDomain";
  }
  return null;
}

// Noms -----------------------------------------------------------------------
export function validateName(raw: string): RuleError {
  const value = raw.trim();
  if (!value) return "required";
  if (charCount(value) > LIMITS.nameMax) return "tooLong";
  return null;
}

// Mot de passe (A-AUTH-03) ---------------------------------------------------
const CONTEXT_WORDS = ["quincaillerie", "laurentienne"];
const COMMON = new Set(COMMON_PASSWORDS);

export interface PasswordContext {
  email?: string;
  firstName?: string;
  lastName?: string;
}

export function isCommonPassword(raw: string): boolean {
  return COMMON.has(raw.normalize("NFKC").toLowerCase());
}

/** Même ordre de vérification que l'API, donc la même première erreur. */
export function validateNewPassword(
  raw: string,
  context: PasswordContext = {},
): RuleError {
  if (!raw) return "required";
  const password = raw.normalize("NFKC");
  const lowered = password.toLowerCase();
  const length = charCount(password);
  if (length < LIMITS.passwordMin) return "password_too_short";
  if (length > LIMITS.passwordMax) return "password_too_long";
  if (COMMON.has(lowered)) return "password_too_common";
  if (new Set(lowered).size <= 2) return "password_too_simple";
  const localPart = (context.email ?? "").split("@")[0] ?? "";
  const personal = [localPart, context.firstName ?? "", context.lastName ?? ""]
    .map((word) => word.trim().toLowerCase())
    .filter((word) => charCount(word) >= 3);
  if ([...personal, ...CONTEXT_WORDS].some((word) => lowered.includes(word))) {
    return "password_contains_personal_info";
  }
  return null;
}

// Divers ---------------------------------------------------------------------
export function validateRequired(raw: string): RuleError {
  return raw ? null : "required";
}

export function validateOtp(raw: string): RuleError {
  if (!raw) return "required";
  return /^\d{6}$/.test(raw) ? null : "otp";
}

export function validateSearch(raw: string): RuleError {
  const value = raw.trim();
  if (!value) return "required";
  return charCount(value) > LIMITS.searchMax ? "tooLong" : null;
}

export function validateQuestion(raw: string): RuleError {
  const value = raw.trim();
  if (!value) return "required";
  return charCount(value) > LIMITS.questionMax ? "question" : null;
}

/** Message affiché sous le champ pour un code d'erreur. */
export function errorText(
  t: Messages,
  error: RuleError,
  max: number = LIMITS.nameMax,
): string | undefined {
  if (!error) return undefined;
  if (error.startsWith("password_"))
    return t.auth.errors[error as PasswordError];
  if (error === "tooLong") return t.validation.tooLong(max);
  return t.validation[
    error as Exclude<RuleError, PasswordError | "tooLong" | null>
  ];
}
