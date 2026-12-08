import { useTranslation } from "react-i18next";

/**
 * Barre de pagination « Précédent · Page X sur Y · Suivant » sous une liste paginée.
 *
 * Composant contrôlé : il ne garde aucun état. Le parent fournit la page courante et décide quoi
 * faire au clic (dans le catalogue et la recherche, il met à jour `?page=` dans l'URL).
 * Rien n'est affiché s'il n'y a qu'une page. Les boutons sont désactivés aux extrémités.
 *
 * @param page     Page courante (à partir de 1).
 * @param size     Nombre d'éléments par page.
 * @param total    Nombre total d'éléments (champ `total` de la réponse paginée de l'API).
 * @param onChange Appelé avec le numéro de la page demandée (`page - 1` ou `page + 1`).
 */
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
  // Nombre de pages, arrondi au supérieur (50 éléments / 24 = 3 pages); au moins 1 si la liste est vide.
  const pages = Math.max(1, Math.ceil(total / size));
  if (pages <= 1) return null;
  return (
    <nav className="pagination" aria-label={t("pagination.label")}>
      <button
        type="button"
        className="button"
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
      >
        {t("pagination.previous")}
      </button>
      <span>{t("pagination.page", { page, pages })}</span>
      <button
        type="button"
        className="button"
        disabled={page >= pages}
        onClick={() => onChange(page + 1)}
      >
        {t("pagination.next")}
      </button>
    </nav>
  );
}
