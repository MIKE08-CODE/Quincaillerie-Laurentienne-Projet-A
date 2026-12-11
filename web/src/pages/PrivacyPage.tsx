import { useTranslation } from "react-i18next";

import { Icon } from "../components/Icon";
import { Breadcrumb } from "../components/Breadcrumb";

/**
 * Politique de confidentialité — ÉBAUCHE « À valider » (Loi 25). Le texte décrit les traitements
 * réellement effectués par l'application ; il n'est pas définitif tant qu'il n'a pas été approuvé par
 * le responsable du projet. Les éléments que le code ne peut pas établir sont marqués « À compléter ».
 */
export function PrivacyPage() {
  const { t } = useTranslation();
  const sections = [
    "controller",
    "data",
    "purposes",
    "hosting",
    "retention",
    "rights",
    "contact",
  ] as const;
  return (
    <article className="container page prose">
      <Breadcrumb items={[{ label: t("privacy.title") }]} />
      <div className="notice notice--warn" role="note">
        <Icon name="info" />
        <p>{t("privacy.draft")}</p>
      </div>
      <h1 className="section-gap">{t("privacy.title")}</h1>
      <p className="small-muted section-text">{t("privacy.version")}</p>
      {sections.map((key) => (
        <section key={key}>
          <h2>{t(`privacy.${key}.title`)}</h2>
          <p>{t(`privacy.${key}.body`)}</p>
        </section>
      ))}
    </article>
  );
}
