/**
 * Règles de saisie du site, alignées une à une sur celles de l'API.
 *
 * Chaque fonction renvoie `null` si la valeur est acceptée, sinon une clé de traduction
 * (`validation.*`). Le front refuse donc exactement ce que l'API refuserait, avant l'envoi :
 * l'utilisateur voit l'erreur sous le champ concerné au lieu d'un message générique.
 *
 * Sources côté API :
 * - courriel : `EmailStr` de Pydantic (bibliothèque email-validator), sans vérification DNS;
 * - nom, prénom : `app/schemas/auth.py` (`Name`, 1 à 100 caractères, espaces retirés);
 * - mot de passe : `app/services/password_policy.py` (12 à 128 caractères après NFKC, etc.);
 * - code MFA : `app/schemas/auth.py` (exactement 6 chiffres);
 * - recherche : `GET /products/search`, `q` de 1 à 100 caractères;
 * - conseiller : `app/schemas/chat.py` (1 à 1000 caractères);
 * - produit (admin) : `app/schemas/catalog.py` (noms 1 à 200, prix 0 à 1 000 000 $);
 * - image (admin) : `app/core/config.py` (5 Mio, 6000 px par côté, JPEG/PNG/WebP).
 */

export type RuleError = string | null;

export const LIMITS = {
  emailMax: 254,
  emailLocalMax: 64,
  nameMax: 100,
  passwordMin: 12,
  passwordMax: 128,
  searchMax: 100,
  questionMax: 1000,
  productNameMax: 200,
  priceMaxCents: 100_000_000,
  imageMaxBytes: 5 * 1024 * 1024,
  imageMaxDimension: 6000,
} as const;

export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

/** Nombre de caractères Unicode (comme `len()` en Python), pas d'unités UTF-16. */
export function charCount(value: string): number {
  return [...value].length;
}

// ---------------------------------------------------------------------------
// Courriel
// ---------------------------------------------------------------------------
// Partie locale « dot-atom » : caractères ASCII autorisés par la RFC 5322, ou tout caractère
// non ASCII (adresses internationalisées). Pas de guillemets, d'espace ni de point en bord.
const LOCAL_ATOM = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~\-\u0080-￿]+$/u;
const DOMAIN_LABEL = /^[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?$/u;
const TOP_LEVEL = /^(?:\p{L}+|xn--[a-z0-9-]+)$/iu;
/** Domaines réservés refusés par l'API (email-validator, SPECIAL_USE_DOMAIN_NAMES). */
const SPECIAL_USE = ["arpa", "invalid", "local", "localhost", "onion", "test"];

export function validateEmail(raw: string): RuleError {
  const value = raw.trim();
  if (!value) return "validation.required";
  if (charCount(value) > LIMITS.emailMax) return "validation.emailTooLong";
  const at = value.lastIndexOf("@");
  if (at < 1 || at === value.length - 1 || value.indexOf("@") !== at) {
    return "validation.emailFormat";
  }
  const local = value.slice(0, at);
  const domain = value.slice(at + 1).toLowerCase();
  if (charCount(local) > LIMITS.emailLocalMax) return "validation.emailFormat";
  if (local.split(".").some((atom) => !LOCAL_ATOM.test(atom))) {
    return "validation.emailFormat";
  }
  const labels = domain.split(".");
  if (labels.length < 2 || labels.some((label) => !DOMAIN_LABEL.test(label))) {
    return "validation.emailDomain";
  }
  if (!TOP_LEVEL.test(labels[labels.length - 1] ?? "")) {
    return "validation.emailDomain";
  }
  if (SPECIAL_USE.some((d) => domain === d || domain.endsWith(`.${d}`))) {
    return "validation.emailDomain";
  }
  return null;
}

// ---------------------------------------------------------------------------
// Noms
// ---------------------------------------------------------------------------
function textLength(raw: string, max: number): RuleError {
  const value = raw.trim();
  if (!value) return "validation.required";
  if (charCount(value) > max) return "validation.tooLong";
  return null;
}

export const validateName = (raw: string) => textLength(raw, LIMITS.nameMax);
export const validateProductName = (raw: string) =>
  textLength(raw, LIMITS.productNameMax);

// ---------------------------------------------------------------------------
// Mot de passe (A-AUTH-03)
// ---------------------------------------------------------------------------
const CONTEXT_WORDS = ["quincaillerie", "laurentienne"];

export interface PasswordContext {
  email?: string;
  firstName?: string;
  lastName?: string;
}

export interface PasswordChecks {
  length: boolean;
  notTooLong: boolean;
  varied: boolean;
  notPersonal: boolean;
}

/** Contrôles du mot de passe, un par règle de l'API (sauf la liste des mots courants, voir plus bas). */
export function passwordChecks(
  raw: string,
  context: PasswordContext = {},
): PasswordChecks {
  const password = raw.normalize("NFKC");
  const lowered = password.toLowerCase();
  const length = charCount(password);
  const localPart = (context.email ?? "").split("@")[0]?.toLowerCase() ?? "";
  const personal = [localPart, context.firstName ?? "", context.lastName ?? ""]
    .map((word) => word.trim().toLowerCase())
    .filter((word) => charCount(word) >= 3);
  return {
    length: length >= LIMITS.passwordMin,
    notTooLong: length <= LIMITS.passwordMax,
    varied: length === 0 || new Set(lowered).size > 2,
    notPersonal:
      length === 0 ||
      ![...personal, ...CONTEXT_WORDS].some((word) => lowered.includes(word)),
  };
}

/** Même ordre de vérification que l'API, donc la même première erreur. */
export function validateNewPassword(
  raw: string,
  context: PasswordContext = {},
  isCommon = false,
): RuleError {
  if (!raw) return "validation.required";
  const checks = passwordChecks(raw, context);
  if (!checks.length) return "auth.errors.password_too_short";
  if (!checks.notTooLong) return "auth.errors.password_too_long";
  if (isCommon) return "auth.errors.password_too_common";
  if (!checks.varied) return "auth.errors.password_too_simple";
  if (!checks.notPersonal) return "auth.errors.password_contains_personal_info";
  return null;
}

let commonPasswords: Promise<Set<string>> | null = null;

/**
 * Liste des mots de passe courants de l'API (copie exacte de
 * `api/app/core/data/common_passwords.txt`, vérifiée par un test). Chargée à la demande, dans un
 * fichier séparé, pour ne pas alourdir le chargement des autres pages.
 */
export function loadCommonPasswords(): Promise<Set<string>> {
  commonPasswords ??= import("./common-passwords.txt?raw").then(
    ({ default: text }) =>
      new Set(
        text.split(/\r?\n/).filter((line) => line && !line.startsWith("#")),
      ),
  );
  return commonPasswords;
}

export function isCommonPassword(raw: string, list: Set<string>): boolean {
  return list.has(raw.normalize("NFKC").toLowerCase());
}

// ---------------------------------------------------------------------------
// Divers
// ---------------------------------------------------------------------------
export function validateOtp(raw: string): RuleError {
  if (!raw) return "validation.required";
  return /^\d{6}$/.test(raw) ? null : "validation.otp";
}

export function validateRequired(raw: string): RuleError {
  return raw ? null : "validation.required";
}

export function validateSearch(raw: string): RuleError {
  return textLength(raw, LIMITS.searchMax);
}

/**
 * Prix saisi en dollars (« 129,99 », « 129.99 », « 1 299,99 ») → cents entiers.
 * Au plus deux décimales, entre 0 $ et 1 000 000 $ comme l'API.
 */
export function parsePrice(raw: string): { cents: number } | { error: string } {
  const value = raw.replace(/[\s$]/g, "").replace(",", ".");
  if (!value) return { error: "validation.required" };
  if (!/^\d+(?:\.\d{1,2})?$/.test(value)) return { error: "validation.price" };
  const [dollars = "0", decimals = ""] = value.split(".");
  const cents = Number(dollars) * 100 + Number(decimals.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents) || cents > LIMITS.priceMaxCents) {
    return { error: "validation.priceMax" };
  }
  return { cents };
}

async function imageSize(
  file: File,
): Promise<{ width: number; height: number } | null> {
  if (typeof createImageBitmap !== "function") return null;
  try {
    const bitmap = await createImageBitmap(file);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  } catch {
    return { width: 0, height: 0 }; // illisible : refusé comme l'API le ferait
  }
}

export async function validateImage(file: File | null): Promise<RuleError> {
  if (!file) return "validation.required";
  if (!(IMAGE_TYPES as readonly string[]).includes(file.type)) {
    return "validation.imageType";
  }
  if (file.size > LIMITS.imageMaxBytes) return "validation.imageSize";
  const size = await imageSize(file);
  if (size && (size.width === 0 || size.height === 0)) {
    return "validation.imageUnreadable";
  }
  if (
    size &&
    (size.width > LIMITS.imageMaxDimension ||
      size.height > LIMITS.imageMaxDimension)
  ) {
    return "validation.imageDimensions";
  }
  return null;
}
