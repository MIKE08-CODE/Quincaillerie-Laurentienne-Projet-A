import { type FormEvent, useCallback, useState } from "react";

import type { RuleError } from "./rules";

type Values = Record<string, string | boolean>;
export type Validators<T extends Values> = {
  [K in keyof T]?: (value: T[K], all: T) => RuleError;
};

/**
 * État d'un formulaire validé côté client.
 *
 * - L'erreur d'un champ n'apparaît qu'après l'avoir quitté (ou à l'envoi) : on ne gronde pas
 *   l'utilisateur pendant qu'il tape. Une fois affichée, elle disparaît dès que la saisie est valide.
 * - À l'envoi, si un champ est invalide, rien n'est envoyé à l'API et le curseur va sur le
 *   premier champ à corriger (attribut `name` de l'élément).
 * - `setServerError` place une erreur renvoyée par l'API sous le bon champ.
 */
export function useForm<T extends Values>(
  initial: T,
  validators: Validators<T>,
) {
  const [values, setValues] = useState<T>(initial);
  const [touched, setTouched] = useState<Partial<Record<keyof T, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [server, setServer] = useState<Partial<Record<keyof T, string>>>({});

  const errorOf = useCallback(
    (name: keyof T, all: T = values): RuleError =>
      validators[name]?.(all[name], all) ?? null,
    [validators, values],
  );

  function set<K extends keyof T>(name: K, value: T[K]) {
    setValues((current) => ({ ...current, [name]: value }));
    setServer((current) => {
      if (!(name in current)) return current;
      const next = { ...current };
      delete next[name];
      return next;
    });
  }

  /** Erreur à afficher sous le champ (clé de traduction), ou null. */
  function error(name: keyof T): string | null {
    const local = touched[name] || submitted ? errorOf(name) : null;
    return local ?? server[name] ?? null;
  }

  function blur(name: keyof T) {
    setTouched((current) =>
      current[name] ? current : { ...current, [name]: true },
    );
  }

  /** Props communes d'un champ texte : nom, valeur, saisie, sortie, état invalide. */
  function text(name: keyof T & string) {
    return {
      name,
      value: String(values[name]),
      onChange: (event: { target: { value: string } }) =>
        set(name, event.target.value as T[typeof name]),
      onBlur: () => blur(name),
      error: error(name),
    };
  }

  function handleSubmit(onValid: (values: T) => void | Promise<void>) {
    return (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      setSubmitted(true);
      const form = event.currentTarget;
      const invalid = (Object.keys(values) as (keyof T & string)[]).find(
        (name) => errorOf(name) !== null,
      );
      if (invalid) {
        const element = form.elements.namedItem(invalid);
        if (element instanceof HTMLElement) element.focus();
        return;
      }
      void onValid(values);
    };
  }

  function setServerError(name: keyof T, key: string) {
    setServer((current) => ({ ...current, [name]: key }));
  }

  const isValid = (Object.keys(values) as (keyof T)[]).every(
    (name) => errorOf(name) === null,
  );

  return {
    values,
    set,
    error,
    blur,
    text,
    handleSubmit,
    setServerError,
    isValid,
    submitted,
  };
}
