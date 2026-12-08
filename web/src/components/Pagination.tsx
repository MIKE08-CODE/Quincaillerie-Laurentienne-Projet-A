import { useTranslation } from "react-i18next";

import { Icon } from "./Icon";

/** Pages à afficher : la première, la dernière et deux voisines de la page courante. */
function pageList(page: number, pages: number): (number | "gap")[] {
  const wanted = new Set([1, pages, page - 1, page, page + 1]);
  const list: (number | "gap")[] = [];
  let previous = 0;
  for (let p = 1; p <= pages; p += 1) {
    if (!wanted.has(p)) continue;
    if (p - previous > 1) list.push("gap");
    list.push(p);
    previous = p;
  }
  return list;
}

export function Pagination({
  page,
  size,
  total,
  onChange,
}: {
  page: number;
  size: number;
  total: number;
  onChange: (page: number) => void;
}) {
  const { t } = useTranslation();
  const pages = Math.max(1, Math.ceil(total / size));
  if (pages <= 1) return null;
  return (
    <nav className="pagination" aria-label={t("pagination.label")}>
      <button
        type="button"
        className="pagination__item"
        disabled={page <= 1}
        aria-label={t("pagination.previous")}
        onClick={() => onChange(page - 1)}
      >
        <Icon name="chevronLeft" size={16} />
      </button>
      {pageList(page, pages).map((p, i) =>
        p === "gap" ? (
          <span key={`gap-${i}`} className="pagination__gap" aria-hidden="true">
            …
          </span>
        ) : (
          <button
            key={p}
            type="button"
            className="pagination__item"
            aria-current={p === page ? "page" : undefined}
            aria-label={t("pagination.goTo", { page: p })}
            onClick={() => onChange(p)}
          >
            {p}
          </button>
        ),
      )}
      <button
        type="button"
        className="pagination__item"
        disabled={page >= pages}
        aria-label={t("pagination.next")}
        onClick={() => onChange(page + 1)}
      >
        <Icon name="chevronRight" size={16} />
      </button>
      <span className="visually-hidden" aria-live="polite">
        {t("pagination.page", { page, pages })}
      </span>
    </nav>
  );
}
