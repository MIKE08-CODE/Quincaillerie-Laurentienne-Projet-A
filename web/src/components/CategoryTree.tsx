import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import type { CategoryNode } from "../api/catalog";
import { currentLanguage } from "../i18n";
import { localized } from "../i18n/format";
import { Icon } from "./Icon";

/** Texte comparable : minuscules, sans accents (« Équerres » trouve « equerre »). */
function normalize(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

/** Garde les nœuds dont le nom correspond, avec leurs ancêtres; un nœud trouvé garde tous ses enfants. */
function filterTree(
  nodes: CategoryNode[],
  query: string,
  lang: ReturnType<typeof currentLanguage>,
): CategoryNode[] {
  const out: CategoryNode[] = [];
  for (const node of nodes) {
    if (normalize(localized(node, "name", lang)).includes(query)) {
      out.push(node);
      continue;
    }
    const children = filterTree(node.children, query, lang);
    if (children.length > 0) out.push({ ...node, children });
  }
  return out;
}

/**
 * Arbre des catégories en accordéon, à choix unique (le filtre `category_id` de l'API inclut
 * déjà les sous-catégories). Le chemin de la catégorie choisie s'ouvre de lui-même; la recherche
 * ouvre toutes les branches qui contiennent un résultat.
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
  const lang = currentLanguage();
  const [query, setQuery] = useState("");
  // Branches ouvertes ou fermées à la main; sinon, seul le chemin de la catégorie choisie est ouvert.
  const [opened, setOpened] = useState<Set<string>>(() => new Set());
  const [closed, setClosed] = useState<Set<string>>(() => new Set());

  const needle = normalize(query);
  const visible = useMemo(
    () => (needle ? filterTree(nodes, needle, lang) : nodes),
    [nodes, needle, lang],
  );
  const activePath = useMemo(
    () => new Set(categoryPath(nodes, selected).map((n) => n.id)),
    [nodes, selected],
  );

  function isExpanded(id: string): boolean {
    return !closed.has(id) && (opened.has(id) || activePath.has(id));
  }

  function toggle(id: string) {
    const open = isExpanded(id);
    const without = (prev: Set<string>) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    };
    const withId = (prev: Set<string>) => new Set(prev).add(id);
    setOpened(open ? without : withId);
    setClosed(open ? withId : without);
  }

  return (
    <nav className="tree" aria-label={t("catalog.categories")}>
      <div className="tree__search">
        <Icon name="search" size={16} />
        <input
          type="search"
          value={query}
          aria-label={t("catalog.searchCategories")}
          placeholder={t("catalog.searchCategories")}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query && (
          <button
            type="button"
            className="tree__search-clear"
            aria-label={t("catalog.clearSearch")}
            onClick={() => setQuery("")}
          >
            <Icon name="close" size={14} />
          </button>
        )}
      </div>

      {!needle && (
        <button
          type="button"
          className={`tree__item tree__item--all${selected === null ? " is-active" : ""}`}
          aria-current={selected === null ? "true" : undefined}
          onClick={() => onSelect(null)}
        >
          <span className="tree__radio" aria-hidden="true" />
          <span className="tree__label">{t("catalog.allCategories")}</span>
        </button>
      )}

      {visible.length === 0 ? (
        <p className="tree__empty">{t("catalog.noCategoryMatch")}</p>
      ) : (
        <Branch
          nodes={visible}
          depth={0}
          selected={selected}
          activePath={activePath}
          isOpen={(id) => needle !== "" || isExpanded(id)}
          canToggle={needle === ""}
          onToggle={toggle}
          onSelect={onSelect}
        />
      )}
    </nav>
  );
}

function Branch({
  nodes,
  depth,
  selected,
  activePath,
  isOpen,
  canToggle,
  onToggle,
  onSelect,
}: {
  nodes: CategoryNode[];
  depth: number;
  selected: string | null;
  activePath: Set<string>;
  isOpen: (id: string) => boolean;
  canToggle: boolean;
  onToggle: (id: string) => void;
  onSelect: (id: string) => void;
}) {
  const { t } = useTranslation();
  const lang = currentLanguage();
  return (
    <ul className={`tree__list tree__list--d${Math.min(depth, 2)}`}>
      {nodes.map((node) => {
        const name = localized(node, "name", lang);
        const hasChildren = node.children.length > 0;
        const open = hasChildren && isOpen(node.id);
        const active = selected === node.id;
        const onPath = !active && activePath.has(node.id);
        return (
          <li key={node.id}>
            <div
              className={`tree__row${active ? " is-active" : ""}${onPath ? " is-on-path" : ""}`}
            >
              <button
                type="button"
                className={`tree__item${depth === 0 ? " tree__item--root" : ""}${active ? " is-active" : ""}`}
                aria-current={active ? "true" : undefined}
                onClick={() => onSelect(node.id)}
              >
                <span className="tree__radio" aria-hidden="true" />
                <span className="tree__label">{name}</span>
              </button>
              {hasChildren && canToggle && (
                <button
                  type="button"
                  className="tree__toggle"
                  aria-expanded={open}
                  aria-label={t(open ? "catalog.collapse" : "catalog.expand", {
                    name,
                  })}
                  onClick={() => onToggle(node.id)}
                >
                  <Icon name="chevronDown" size={16} />
                </button>
              )}
            </div>
            {open && (
              <Branch
                nodes={node.children}
                depth={depth + 1}
                selected={selected}
                activePath={activePath}
                isOpen={isOpen}
                canToggle={canToggle}
                onToggle={onToggle}
                onSelect={onSelect}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Chemin de la racine jusqu'à la catégorie `id` (fil d'Ariane), ou [] si elle est introuvable. */
export function categoryPath(
  nodes: CategoryNode[],
  id: string | null | undefined,
): CategoryNode[] {
  if (!id) return [];
  for (const node of nodes) {
    if (node.id === id) return [node];
    const below = categoryPath(node.children, id);
    if (below.length > 0) return [node, ...below];
  }
  return [];
}
