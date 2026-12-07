import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

export interface Crumb {
  label: string;
  /** Lien; absent pour la page courante (toujours la dernière). */
  to?: string;
}

/**
 * Fil d'Ariane : « Accueil / … / page courante ». Présent sur toutes les pages intérieures, pour
 * qu'on sache toujours où l'on est et comment remonter d'un niveau.
 */
export function Breadcrumb({ items }: { items: Crumb[] }) {
  const { t } = useTranslation();
  const all: Crumb[] = [{ label: t("nav.home"), to: "/" }, ...items];
  return (
    <nav aria-label={t("product.breadcrumb")} className="breadcrumb-nav">
      <ol className="breadcrumb">
        {all.map((crumb, index) => {
          const last = index === all.length - 1;
          return (
            <li key={`${crumb.label}-${index}`}>
              {crumb.to && !last ? (
                <Link to={crumb.to}>{crumb.label}</Link>
              ) : (
                <span aria-current={last ? "page" : undefined}>
                  {crumb.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
