import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router-dom";

import { catalogApi, type ProductDetail } from "../api/catalog";
import { categoryPath } from "../components/CategoryTree";
import { askAdvisor } from "../components/ChatWidget";
import { Icon } from "../components/Icon";
import { ProductImage } from "../components/ProductImage";
import { Empty, ErrorMessage, Loading } from "../components/StatusMessage";
import { ProductReviews } from "../components/ProductReviews";
import { useApi } from "../hooks/useApi";
import { useReload } from "../hooks/useReload";
import { currentLanguage } from "../i18n";
import { formatPrice, localized } from "../i18n/format";
import { MAX_PER_PRODUCT, useCart } from "../shop/CartContext";
import { shortStoreName, useStores } from "../shop/StoresContext";
import { Breadcrumb } from "../components/Breadcrumb";
import { usePageTitle } from "../routes/RouteEffects";

function specValue(value: unknown, yes: string, no: string): string {
  if (typeof value === "boolean") return value ? yes : no;
  if (Array.isArray(value)) return value.join(", ");
  return String(value);
}

function specLabel(key: string): string {
  const text = key.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function Gallery({ product, name }: { product: ProductDetail; name: string }) {
  const { t } = useTranslation();
  const lang = currentLanguage();
  const images = [...product.images].sort((a, b) => a.position - b.position);
  const [index, setIndex] = useState(0);
  const image = images[index] ?? images[0];
  return (
    <div className="gallery">
      <div className="gallery__main">
        <ProductImage
          src={image?.url}
          alt={image ? localized(image, "alt", lang) || name : ""}
          width={720}
          height={720}
        />
      </div>
      {images.length > 1 && (
        <ul className="gallery__thumbs">
          {images.slice(0, 8).map((img, i) => (
            <li key={img.id}>
              <button
                type="button"
                className="gallery__thumb"
                aria-current={i === index ? "true" : undefined}
                aria-label={t("product.imageN", { n: i + 1 })}
                onClick={() => setIndex(i)}
              >
                <img
                  src={img.url}
                  alt=""
                  loading="lazy"
                  width={160}
                  height={120}
                />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function BuyBox({ product }: { product: ProductDetail }) {
  const { t } = useTranslation();
  const lang = currentLanguage();
  const navigate = useNavigate();
  const cart = useCart();
  const { find } = useStores();
  const [quantity, setQuantity] = useState(1);
  const inCart = cart.quantityOf(product.id);
  const room = Math.max(0, MAX_PER_PRODUCT - inCart);
  const qty = Math.min(quantity, Math.max(1, room));
  const selected = product.availability.find(
    (a) => a.store_id === cart.storeId,
  );
  const outHere = selected?.status === "out_of_stock";
  const storeName = (() => {
    const s = find(cart.storeId);
    return s
      ? shortStoreName(s.name)
      : selected
        ? shortStoreName(selected.store_name)
        : null;
  })();
  const total = formatPrice(product.price_cents * qty, lang);

  async function add(thenCheckout: boolean) {
    if (await cart.add(product, qty)) {
      setQuantity(1);
      if (thenCheckout) navigate("/paiement");
      else cart.openDrawer();
    }
  }

  return (
    <div className="buy">
      <div className="buy__price">
        <strong>{formatPrice(product.price_cents, lang)}</strong>
        <span className="small-muted">{t("product.taxesExtra")}</span>
      </div>

      <fieldset className="buy__fieldset">
        <legend className="buy__step-title">{t("product.stepStore")}</legend>
        <div className="store-options">
          {product.availability.map((a) => (
            <label
              key={a.store_id}
              className={`store-option${a.status === "out_of_stock" ? " store-option--out" : ""}`}
            >
              <input
                type="radio"
                name="pickup-store"
                value={a.store_id}
                checked={cart.storeId === a.store_id}
                disabled={cart.busy}
                onChange={() => void cart.setStore(a.store_id)}
              />
              <span className="store-option__name">
                {shortStoreName(a.store_name)}
              </span>
              <span
                className={`store-option__status store-option__status--${a.status}`}
              >
                {t(`status.${a.status}`)}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="buy__step">
        <p className="buy__step-title" id="qty-label">
          {t("product.stepQuantity")}
        </p>
        <div className="qty-row">
          <div className="stepper" role="group" aria-labelledby="qty-label">
            <button
              type="button"
              aria-label={t("product.decrease")}
              disabled={qty <= 1}
              onClick={() => setQuantity(Math.max(1, qty - 1))}
            >
              <Icon name="minus" size={16} />
            </button>
            <output aria-live="polite">{qty}</output>
            <button
              type="button"
              aria-label={t("product.increase")}
              disabled={qty >= room}
              onClick={() => setQuantity(Math.min(room, qty + 1))}
            >
              <Icon name="plus" size={16} />
            </button>
          </div>
          <span className="small-muted">
            {t("product.max", { max: MAX_PER_PRODUCT })}
          </span>
        </div>
      </div>

      <div className="buy__actions">
        <button
          type="button"
          className="button button--lg button--block"
          disabled={cart.busy || room === 0 || outHere}
          onClick={() => void add(false)}
        >
          <Icon name="plus" />
          {inCart > 0
            ? t("product.addMore", { price: total })
            : t("product.addToCart", { price: total })}
        </button>
        <button
          type="button"
          className="button button--outline button--lg button--block"
          disabled={cart.busy || room === 0 || outHere}
          onClick={() => void add(true)}
        >
          {t("product.buyNow")}
        </button>
      </div>

      {inCart > 0 && (
        <p className="buy__confirm" role="status">
          <Icon name="check" size={16} />
          {storeName
            ? t("product.inCart", { count: inCart, store: storeName })
            : t("product.inCartNoStore", { count: inCart })}
        </p>
      )}
      {outHere && storeName && (
        <p className="buy__warn">
          {t("product.outHere", { store: storeName })}
        </p>
      )}
      {room === 0 && <p className="buy__warn">{t("cart.limit")}</p>}
      {cart.problem && (
        <p className="buy__warn" role="alert">
          {t(cart.problem === "limit" ? "cart.limit" : "cart.error")}
        </p>
      )}

      <div className="trust">
        <div>
          <Icon name="qr" />
          <span>{t("product.trust.pickup")}</span>
        </div>
        <div>
          <Icon name="returnBox" />
          <span>{t("product.trust.returns")}</span>
        </div>
        <div>
          <Icon name="lock" />
          <span>{t("product.trust.payment")}</span>
        </div>
      </div>
    </div>
  );
}

/** Fiche produit (A-CAT-02) : galerie, disponibilité par magasin, achat, caractéristiques. */
export function ProductPage() {
  const { t } = useTranslation();
  const lang = currentLanguage();
  const { id = "" } = useParams();
  const [key, reload] = useReload();
  const product = useApi((s) => catalogApi.product(id, s), [id, key]);
  const categories = useApi((s) => catalogApi.categories(s), []);
  usePageTitle(
    product.status === "success"
      ? localized(product.data, "name", lang)
      : product.status === "error"
        ? t("product.notFoundTitle")
        : null,
  );

  if (product.status === "loading")
    return (
      <div className="container page">
        <Loading />
      </div>
    );
  if (product.status === "error") {
    if (product.error.status === 404 || product.error.status === 422) {
      return (
        <div className="container page">
          <Empty
            title={t("product.notFoundTitle")}
            message={t("product.notFound")}
            icon="search"
          >
            <Link to="/produits" className="button button--sm">
              {t("product.back")}
            </Link>
          </Empty>
        </div>
      );
    }
    return (
      <div className="container page">
        <ErrorMessage error={product.error} onRetry={reload} />
      </div>
    );
  }

  const p = product.data;
  const name = localized(p, "name", lang);
  const description = localized(p, "description", lang);
  const path =
    categories.status === "success"
      ? categoryPath(categories.data, p.category_id)
      : [];
  const specs = Object.entries(p.specs ?? {});

  return (
    <div className="container page">
      <Breadcrumb
        items={[
          { label: t("nav.catalog"), to: "/produits" },
          ...path.map((c) => ({
            label: localized(c, "name", lang),
            to: `/produits?categorie=${c.id}`,
          })),
          { label: name },
        ]}
      />

      <article className="product">
        <Gallery product={p} name={name} />

        <div>
          <p className="product__meta">
            {p.brand && <span>{p.brand} · </span>}
            <span>{t("product.sku")}</span> {p.sku}
          </p>
          <h1 className="product__title">{name}</h1>
          {description && <p className="product__desc">{description}</p>}

          <BuyBox product={p} />

          {specs.length > 0 && (
            <section className="specs" aria-labelledby="specs-title">
              <h2 id="specs-title">{t("product.specs")}</h2>
              <table className="spec-table">
                <tbody>
                  {specs.map(([k, v]) => (
                    <tr key={k}>
                      <th scope="row">{specLabel(k)}</th>
                      <td>{specValue(v, t("product.yes"), t("product.no"))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          <aside className="ask" aria-labelledby="ask-title">
            <span className="ask__icon" aria-hidden="true">
              <Icon name="chat" size={17} />
            </span>
            <div>
              <p>
                <strong id="ask-title">{t("product.askTitle")}</strong>{" "}
                {t("product.askBody")}
              </p>
              <div className="ask__chips">
                <button
                  type="button"
                  className="chip"
                  onClick={() => askAdvisor(t("product.askAbout", { name }))}
                >
                  {t("product.askChipProduct")}
                </button>
                <button
                  type="button"
                  className="chip"
                  onClick={() => askAdvisor(t("product.askReturns"))}
                >
                  {t("product.askChipReturns")}
                </button>
              </div>
            </div>
          </aside>
        </div>
      </article>
      <ProductReviews productId={id} />
    </div>
  );
}
