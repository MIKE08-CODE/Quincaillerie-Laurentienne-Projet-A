import {
  type InputHTMLAttributes,
  type ReactNode,
  useEffect,
  useId,
  useState,
} from "react";
import { useTranslation } from "react-i18next";

import {
  charCount,
  isCommonPassword,
  loadCommonPasswords,
  type PasswordContext,
  passwordChecks,
} from "../validation/rules";
import { Icon } from "./Icon";

type FieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "onChange"> & {
  label: string;
  /** Contenu à droite de l'étiquette (p. ex. « Mot de passe oublié? »). */
  aside?: ReactNode;
  hint?: string;
  /** Clé de traduction de l'erreur à afficher, ou null. */
  error?: string | null;
  /** Affiche « 12 / 100 » quand on approche de la limite. */
  limit?: number;
  /** Mention « facultatif » à côté de l'étiquette. */
  optional?: boolean;
  onChange?: (event: { target: { value: string } }) => void;
  children?: ReactNode;
};

/** Message d'erreur sous un champ, relié au champ par aria-describedby. */
export function FieldError({
  id,
  error,
}: {
  id: string;
  error?: string | null;
}) {
  const { t } = useTranslation();
  if (!error) return null;
  return (
    <span id={id} className="field__error">
      <Icon name="alert" size={15} />
      {t(error)}
    </span>
  );
}

function Counter({ value, limit }: { value: string; limit: number }) {
  const { t } = useTranslation();
  const used = charCount(value);
  if (used < limit * 0.8) return null;
  return (
    <span
      className={`field__counter${used > limit ? " is-over" : ""}`}
      aria-live="polite"
    >
      {t("validation.counter", { used, limit })}
    </span>
  );
}

function describedBy(...ids: (string | false | undefined)[]) {
  const list = ids.filter(Boolean).join(" ");
  return list || undefined;
}

/** Champ texte : étiquette au-dessus, aide, erreur et compteur en dessous. */
export function TextField({
  label,
  aside,
  hint,
  error,
  limit,
  optional,
  id: givenId,
  className = "input",
  children,
  ...input
}: FieldProps) {
  const { t } = useTranslation();
  const autoId = useId();
  const id = givenId ?? autoId;
  return (
    <div className={`field${error ? " field--invalid" : ""}`}>
      <span className="field__label">
        <label htmlFor={id}>
          {label}
          {optional && (
            <span className="field__optional"> {t("validation.optional")}</span>
          )}
        </label>
        {aside}
      </span>
      <input
        id={id}
        className={className}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(
          hint && `${id}-hint`,
          error ? `${id}-error` : undefined,
        )}
        {...input}
      />
      <FieldError id={`${id}-error`} error={error} />
      {(hint || limit) && (
        <span className="field__foot">
          {hint && (
            <span id={`${id}-hint`} className="field__hint">
              {hint}
            </span>
          )}
          {limit && <Counter value={String(input.value ?? "")} limit={limit} />}
        </span>
      )}
      {children}
    </div>
  );
}

/** Mot de passe avec bouton « Afficher / Masquer ». */
export function PasswordField({
  label,
  aside,
  hint,
  error,
  id: givenId,
  children,
  ...input
}: FieldProps) {
  const { t } = useTranslation();
  const autoId = useId();
  const id = givenId ?? autoId;
  const [visible, setVisible] = useState(false);
  return (
    <div className={`field${error ? " field--invalid" : ""}`}>
      <span className="field__label">
        <label htmlFor={id}>{label}</label>
        {aside}
      </span>
      <div className="input-group">
        <input
          id={id}
          className="input"
          type={visible ? "text" : "password"}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(
            hint && `${id}-hint`,
            error ? `${id}-error` : undefined,
            children ? `${id}-rules` : undefined,
          )}
          {...input}
        />
        <button
          type="button"
          className="input-group__action"
          aria-pressed={visible}
          aria-controls={id}
          onClick={() => setVisible((v) => !v)}
        >
          {visible ? t("auth.hide") : t("auth.show")}
        </button>
      </div>
      <FieldError id={`${id}-error`} error={error} />
      {hint && (
        <span id={`${id}-hint`} className="field__hint">
          {hint}
        </span>
      )}
      {children && <div id={`${id}-rules`}>{children}</div>}
    </div>
  );
}

/** Liste des mots de passe courants de l'API, chargée à la demande. */
export function useCommonPasswords(): Set<string> | null {
  const [list, setList] = useState<Set<string> | null>(null);
  useEffect(() => {
    let alive = true;
    loadCommonPasswords().then(
      (set) => alive && setList(set),
      () => undefined, // hors ligne : l'API fera la vérification
    );
    return () => {
      alive = false;
    };
  }, []);
  return list;
}

/** Règles du mot de passe cochées en direct, dans l'ordre de l'API. */
export function PasswordRules({
  password,
  context,
  common,
}: {
  password: string;
  context?: PasswordContext;
  common: Set<string> | null;
}) {
  const { t } = useTranslation();
  const checks = passwordChecks(password, context);
  const empty = password.length === 0;
  // Sans contexte (lien de réinitialisation), le nom et le courriel ne sont pas connus ici :
  // la règle n'est pas cochée à tort, l'API la vérifie et son message s'affiche sous le champ.
  const rules: [string, boolean][] = [
    ["validation.rules.length", checks.length && checks.notTooLong],
    ["validation.rules.varied", !empty && checks.varied],
    ...(context
      ? [
          ["validation.rules.personal", !empty && checks.notPersonal] as [
            string,
            boolean,
          ],
        ]
      : []),
    [
      "validation.rules.common",
      !empty && common !== null && !isCommonPassword(password, common),
    ],
  ];
  return (
    <ul className="rules" aria-label={t("validation.rules.title")}>
      {rules.map(([key, ok]) => (
        <li key={key} className={ok ? "is-ok" : undefined}>
          <Icon name={ok ? "check" : "dot"} size={14} />
          <span>{t(key)}</span>
          <span className="visually-hidden">
            {ok ? t("validation.rules.ok") : t("validation.rules.todo")}
          </span>
        </li>
      ))}
    </ul>
  );
}
