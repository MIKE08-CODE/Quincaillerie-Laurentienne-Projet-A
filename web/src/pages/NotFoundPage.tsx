import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { Icon } from "../components/Icon";

export function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <section className="container lost">
      <span className="lost__code">404</span>
      <h1>{t("notFound.title")}</h1>
      <p className="muted">{t("notFound.body")}</p>
      <div className="pay__row">
        <Link to="/" className="button">
          {t("notFound.back")}
        </Link>
        <Link to="/produits" className="button button--secondary">
          <Icon name="search" size={16} />
          {t("nav.catalog")}
        </Link>
      </div>
    </section>
  );
}
