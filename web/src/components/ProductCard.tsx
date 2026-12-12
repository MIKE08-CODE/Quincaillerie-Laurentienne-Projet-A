import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { ProductSummary } from "../api/catalog";
import { currentLanguage } from "../i18n";
import { formatPrice, localized } from "../i18n/format";
import { useCart } from "../shop/CartContext";
import { Icon } from "./Icon";
import { ProductImage } from "./ProductImage";

/**
 * Carte d'un produit : image, marque et SKU, nom, prix, bouton « Ajouter ».
 *
 * Le nom est le lien vers la fiche; son pseudo-élément couvre toute la carte (cible tactile large)
 * sans imbriquer le bouton dans le lien. L'image a un texte de remplacement vide : le nom est juste
 * en dessous, un lecteur d'écran ne le lit donc pas deux fois.
 */
export function ProductCard({ product }: { product: ProductSummary }) {
  const { t } = useTranslation();
  const lang = currentLanguage();
  const cart = useCart();
  const [added, setAdded] = useState(false);
  const name = localized(product, "name", lang);

  async function add() {
    if (await cart.add(product)) {
      setAdded(true);
      cart.openDrawer();
      window.setTimeout(() => setAdded(false), 1600);
    }
  }

  return (
    <li className="card">
      <div className="card__media">
        <ProductImage
          src={product.main_image_url}
          alt=""
          width={320}
          height={240}
          lazy
        />
      </div>
      <div className="card__body">
        <p className="card__meta">
          {product.brand && <span>{product.brand} · </span>}
          <span className="visually-hidden">{t("product.sku")} </span>
          {product.sku}
        </p>
        <h3 className="card__title">
          <Link to={`/produits/${product.id}`} className="card__link">
            {name}
          </Link>
        </h3>
        <div className="card__foot">
          <p className="card__price">
            {formatPrice(product.price_cents, lang)}
          </p>
          <button
            type="button"
            className="button button--sm card__add"
            aria-label={t("catalog.addLabel", { name })}
            disabled={cart.busy}
            onClick={() => void add()}
          >
            {added ? (
              <>
                <Icon name="check" size={16} />
                {t("catalog.added")}
              </>
            ) : (
              t("catalog.add")
            )}
          </button>
        </div>
      </div>
    </li>
  );
}

/**
 * Grille de cartes produits (2 colonnes sur mobile, automatique ensuite).
 * `aria-live="polite"` : un changement de filtre, de tri ou de page est annoncé sans interrompre.
 */
export function ProductGrid({
  products,
  columns,
}: {
  products: ProductSummary[];
  columns?: 4;
}) {
  return (
    <ul className={`grid${columns ? " grid--4" : ""}`} aria-live="polite">
      {products.map((p) => (
        <ProductCard key={p.id} product={p} />
      ))}
    </ul>
  );
}

/** Squelette de la grille pendant le chargement (même gabarit, aucun saut de mise en page). */
export function ProductGridSkeleton({ count = 8 }: { count?: number }) {
  const { t } = useTranslation();
  return (
    <div role="status" aria-live="polite">
      <span className="visually-hidden">{t("state.loading")}</span>
      <ul className="grid grid-skeleton" aria-hidden="true">
        {Array.from({ length: count }, (_, i) => (
          <li key={i} className="card">
            <div className="card__media skeleton" />
            <div className="card__body">
              <div className="skeleton" style={{ height: 12, width: "50%" }} />
              <div
                className="skeleton"
                style={{ height: 16, width: "90%", marginTop: 12 }}
              />
              <div
                className="skeleton"
                style={{ height: 16, width: "70%", marginTop: 8 }}
              />
              <div className="card__foot">
                <div className="skeleton" style={{ height: 22, width: 80 }} />
                <div className="skeleton" style={{ height: 38, width: 84 }} />
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
