import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { CategoryNode } from "../api/catalog";
import { currentLanguage } from "../i18n";
import { localized } from "../i18n/format";
import { useCart } from "../shop/CartContext";
import { openState, shortStoreName, useStores } from "../shop/StoresContext";
import { useShopUi } from "../shop/ShopUi";

/** Carte vitrée « Votre magasin » : nom, adresse et état d'ouverture calculé à l'heure du Québec. */
export function StoreCard() {
  const { t } = useTranslation();
  const { list, find, stores } = useStores();
  const cart = useCart();
  const { openStoreChooser } = useShopUi();
  const store = find(cart.storeId);

  if (stores.status === "loading") {
    return (
      <div className="glass-card" aria-hidden="true">
        <div className="store-card__top">{t("storeCard.label")}</div>
        <div className="store-card__name">&nbsp;</div>
      </div>
    );
  }
  if (!store) return null;

  const state = openState(store);
  const hours = state.open
    ? t("storeCard.openUntil", { time: state.closes })
    : state.opens && state.day
      ? t("storeCard.closedOpensDay", {
          day: t(`days.${state.day}`).toLowerCase(),
          time: state.opens,
        })
      : state.opens
        ? t("storeCard.closedOpens", { time: state.opens })
        : t("storeCard.closed");

  return (
    <section className="glass-card" aria-labelledby="store-card-name">
      <div className="store-card__top">
        <span>{t("storeCard.label")}</span>
        {list.length > 1 && (
          <button
            type="button"
            className="store-card__change"
            aria-haspopup="dialog"
            onClick={openStoreChooser}
          >
            {t("storeCard.change")}
            <span className="visually-hidden">
              {" "}
              {t("storeChooser.titleLower")}
            </span>
          </button>
        )}
      </div>
      <h2 id="store-card-name" className="store-card__name">
        {shortStoreName(store.name)}
      </h2>
      <p className="store-card__address">{store.address}</p>
      <p className="store-card__hours">
        <span
          className={`dot${state.open ? "" : " dot--closed"}`}
          aria-hidden="true"
        />
        {hours}
      </p>
    </section>
  );
}

/** Bande verte d'en-tête de page : sur-titre, titre, texte, et carte du magasin à droite. */
export function StoreBand({
  eyebrow,
  title,
  lead,
  compact = false,
  aside,
  titleAs: Title = "h1",
}: {
  eyebrow?: string;
  title: ReactNode;
  lead?: string;
  compact?: boolean;
  aside?: ReactNode;
  /** Le titre de la bande est le h1 de la page, sauf si la page a son propre h1 plus bas. */
  titleAs?: "h1" | "p";
}) {
  return (
    <section className={`band${compact ? " band--compact" : ""}`}>
      <div className="container band__inner">
        <div>
          {eyebrow && <p className="eyebrow">{eyebrow}</p>}
          <Title className="band__title">{title}</Title>
          {lead && <p className="band__lead">{lead}</p>}
        </div>
        {aside === undefined ? <StoreCard /> : aside}
      </div>
    </section>
  );
}

/** Onglets des catégories principales, posés à cheval sur le bas de la bande verte. */
export function CategoryTabs({
  categories,
  selectedRoot,
}: {
  categories: CategoryNode[];
  selectedRoot?: string | null;
}) {
  const { t } = useTranslation();
  const lang = currentLanguage();
  if (categories.length === 0) return null;
  return (
    <nav className="cat-tabs container" aria-label={t("catalog.departments")}>
      <ul className="cat-tabs__list">
        {categories.map((c) => (
          <li key={c.id}>
            <Link
              to={`/produits?categorie=${c.id}`}
              className="cat-tab"
              aria-current={selectedRoot === c.id ? "page" : undefined}
            >
              {localized(c, "name", lang)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
