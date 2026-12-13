import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { catalogApi } from "../api/catalog";
import { Icon, type IconName } from "../components/Icon";
import { ProductGrid, ProductGridSkeleton } from "../components/ProductCard";
import { ErrorMessage } from "../components/StatusMessage";
import { CategoryTabs, StoreBand } from "../components/StoreBand";
import { useApi } from "../hooks/useApi";
import { useReload } from "../hooks/useReload";
import { currentLanguage } from "../i18n";
import { localized } from "../i18n/format";

const PROMISES: { key: string; icon: IconName }[] = [
  { key: "pickup", icon: "qr" },
  { key: "returns", icon: "returnBox" },
  { key: "payment", icon: "shield" },
];

export function HomePage() {
  const { t } = useTranslation();
  const lang = currentLanguage();
  const [key, reload] = useReload();
  const categories = useApi((s) => catalogApi.categories(s), [key]);
  const newest = useApi(
    (s) => catalogApi.products({ sort: "newest", size: 8 }, s),
    [key],
  );
  const roots = categories.status === "success" ? categories.data : [];

  return (
    <>
      <StoreBand
        eyebrow={t("hero.eyebrow")}
        title={
          <>
            {t("hero.title1")}
            <br />
            {t("hero.title2")}
          </>
        }
        lead={t("hero.lead")}
      />
      <CategoryTabs categories={roots} />

      <div className="container">
        <section className="promise" aria-label={t("home.promiseLabel")}>
          {PROMISES.map(({ key: k, icon }) => (
            <div key={k} className="promise__item">
              <span className="promise__icon">
                <Icon name={icon} />
              </span>
              <div>
                <h3>{t(`home.promises.${k}.title`)}</h3>
                <p>{t(`home.promises.${k}.body`)}</p>
              </div>
            </div>
          ))}
        </section>

        <section className="section" aria-labelledby="home-newest">
          <div className="section__head">
            <div>
              <h2 id="home-newest">{t("home.newest")}</h2>
              <p>{t("home.newestLead")}</p>
            </div>
            <Link to="/produits" className="button button--secondary">
              {t("home.seeAll")}
              <Icon name="arrowRight" size={16} />
            </Link>
          </div>
          {newest.status === "loading" && <ProductGridSkeleton count={4} />}
          {newest.status === "error" && (
            <ErrorMessage error={newest.error} onRetry={reload} />
          )}
          {newest.status === "success" && (
            <ProductGrid products={newest.data.items} columns={4} />
          )}
        </section>

        <section className="section" aria-labelledby="home-categories">
          <div className="section__head">
            <div>
              <h2 id="home-categories">{t("home.categories")}</h2>
              <p>{t("home.categoriesLead")}</p>
            </div>
          </div>
          {categories.status === "error" && (
            <ErrorMessage error={categories.error} onRetry={reload} />
          )}
          {categories.status === "success" && (
            <ul className="category-grid">
              {roots.map((c) => (
                <li key={c.id}>
                  <Link
                    to={`/produits?categorie=${c.id}`}
                    className="category-tile"
                  >
                    <span>
                      <span className="category-tile__name">
                        {localized(c, "name", lang)}
                      </span>
                      {c.children.length > 0 && (
                        <span className="category-tile__sub">
                          {t("home.subcategories", {
                            count: c.children.length,
                          })}
                        </span>
                      )}
                    </span>
                    <span className="category-tile__arrow" aria-hidden="true">
                      <Icon name="arrowRight" size={16} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
