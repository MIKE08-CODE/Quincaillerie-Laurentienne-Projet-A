import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { ProductSummary } from "../api/catalog";
import { currentLanguage } from "../i18n";
import { formatPrice, localized } from "../i18n/format";
import { ProductImage } from "./ProductImage";

/**
 * Carte d'un produit dans une grille : image, marque, nom, prix et SKU.
 *
 * Toute la carte est un lien vers la fiche `/produits/:id`. Le nom est affiché dans la langue
 * courante (repli sur le français) et le prix, reçu en cents, est formaté en dollars canadiens.
 * L'image a un texte de remplacement vide : le nom est juste en dessous, un lecteur d'écran ne le
 * lit donc pas deux fois.
 *
 * @param product Résumé du produit, tel que renvoyé par `GET /products` ou `GET /search`.
 */
export function ProductCard({ product }: { product: ProductSummary }) {
  const { t } = useTranslation();
  const lang = currentLanguage();
  const name = localized(product, "name", lang);
  return (
    <li className="card">
      <Link to={`/produits/${product.id}`} className="card__link">
        <div className="card__image">
          <ProductImage
            src={product.main_image_url}
            alt=""
            width={240}
            height={180}
            lazy
          />
        </div>
        <div className="card__body">
          {product.brand && <p className="card__brand">{product.brand}</p>}
          <h3 className="card__title">{name}</h3>
          <p className="card__price">
            {formatPrice(product.price_cents, lang)}
          </p>
          <p className="card__sku">
            {t("product.sku")} {product.sku}
          </p>
        </div>
      </Link>
    </li>
  );
}

/**
 * Grille de cartes produits (2 colonnes sur mobile, automatique à partir de 720 px).
 *
 * `aria-live="polite"` : quand les résultats changent (filtre, tri, page), les lecteurs d'écran
 * l'annoncent sans interrompre l'utilisateur.
 *
 * @param products Produits de la page courante.
 */
export function ProductGrid({ products }: { products: ProductSummary[] }) {
  return (
    <ul className="grid" aria-live="polite">
      {products.map((p) => (
        <ProductCard key={p.id} product={p} />
      ))}
    </ul>
  );
}
