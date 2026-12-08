import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

/** Page affichée pour toute adresse inconnue (route `*` de AppRoutes.tsx), avec un lien vers l'accueil. */
export function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <section>
      <h1>{t("notFound.title")}</h1>
      <Link to="/">{t("notFound.back")}</Link>
    </section>
  );
}
