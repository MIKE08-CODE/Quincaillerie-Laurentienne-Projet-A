import { useTranslation } from "react-i18next";

import type { CategoryNode } from "../api/catalog";
import { currentLanguage } from "../i18n";
import { localized } from "../i18n/format";

/**
 * Navigation du catalogue par catégories, affichée comme un arbre de boutons.
 *
 * Le premier bouton, « Toutes les catégories », retire le filtre (`onSelect(null)`).
 * Le bouton de la catégorie sélectionnée porte la classe `is-active` et `aria-current`,
 * pour le style et pour les lecteurs d'écran.
 *les props destructeurs:
 * @param nodes    Catégories racines, telles que renvoyées par `GET /categories`.
 * @param selected Identifiant de la catégorie sélectionnée, ou `null` si aucune.
 * @param onSelect Appelé avec l'identifiant cliqué, ou `null` pour toutes les catégories.
 */
export function CategoryTree({
  nodes,
  selected,
  onSelect,
}: {
  nodes: CategoryNode[];
  selected: string | null;
  onSelect: (id: string | null) => void;
}) {
  const { t } = useTranslation();
  return (
    <nav className="categories" aria-label={t("catalog.categories")}>
      <button
        type="button"
        className={`categories__item${selected === null ? " is-active" : ""}`}
        aria-current={selected === null ? "true" : undefined}
        onClick={() => onSelect(null)}
      >
        {t("catalog.allCategories")}
      </button>
      <Branch nodes={nodes} selected={selected} onSelect={onSelect} />
    </nav>
  );
}

/**
 * Un niveau de l'arbre : une liste `<ul>` dont chaque catégorie s'appelle
 * récursivement sur ses enfants. Les feuilles n'affichent pas de `<ul>` vide.
 *
 * Le nom est affiché dans la langue courante (`name_fr` / `name_en`, repli sur le français).
 */
function Branch({
  nodes,
  selected,
  onSelect,
}: {
  nodes: CategoryNode[];
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const lang = currentLanguage();
  return (
    <ul>
      {nodes.map((node) => (
        <li key={node.id}>
          <button
            type="button"
            className={`categories__item${selected === node.id ? " is-active" : ""}`}
            aria-current={selected === node.id ? "true" : undefined}
            onClick={() => onSelect(node.id)}
          >
            {localized(node, "name", lang)}
          </button>
          {node.children.length > 0 && (
            <Branch
              nodes={node.children}
              selected={selected}
              onSelect={onSelect}
            />
          )}
        </li>
      ))}
    </ul>
  );
}
