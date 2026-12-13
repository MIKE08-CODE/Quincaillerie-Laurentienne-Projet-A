import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { CartLineRow, CartTotals } from "../../components/CartDrawer";
import { Icon } from "../../components/Icon";
import { Empty, Loading } from "../../components/StatusMessage";
import { StoreSummary } from "../../components/StoreSummary";
import { useCart } from "../../shop/CartContext";
import { Breadcrumb } from "../../components/Breadcrumb";

/** Panier complet (A-ORD-01, A-ORD-02) : lignes, magasin de cueillette, aperçu des montants. */
export function CartPage() {
  const { t } = useTranslation();
  const cart = useCart();

  return (
    <div className="container page">
      <Breadcrumb items={[{ label: t("cart.title") }]} />
      <div className="page-head">
        <div>
          <h1>{t("cart.title")}</h1>
          <p>{t("cart.lead", { count: cart.count })}</p>
        </div>
        <Link to="/produits" className="back-link">
          <Icon name="chevronLeft" size={16} />
          {t("cart.continue")}
        </Link>
      </div>

      {cart.status === "loading" && <Loading />}
      {cart.status === "error" && (
        <div className="notice notice--error" role="alert">
          <Icon name="alert" />
          <div className="notice__body">
            <p>{t("cart.error")}</p>
            <button
              type="button"
              className="button button--secondary button--sm"
              onClick={cart.reload}
            >
              {t("cart.retry")}
            </button>
          </div>
        </div>
      )}

      {cart.status === "ready" && cart.lines.length === 0 && (
        <Empty
          icon="cart"
          title={t("cart.emptyTitle")}
          message={t("cart.emptyBody")}
        >
          <Link to="/produits" className="button">
            {t("cart.browse")}
          </Link>
        </Empty>
      )}

      {cart.status === "ready" && cart.lines.length > 0 && (
        <div className="cart-page">
          <section
            className="panel panel--pad"
            aria-labelledby="cart-lines-title"
          >
            <h2 id="cart-lines-title" className="visually-hidden">
              {t("cart.items")}
            </h2>
            <StoreSummary label={t("cart.store")} />
            <ul className="plain-list">
              {cart.lines.map((line) => (
                <CartLineRow key={line.key} line={line} />
              ))}
            </ul>
            {cart.problem && (
              <p className="cart-line__issue" role="alert">
                {t(cart.problem === "limit" ? "cart.limit" : "cart.error")}
              </p>
            )}
          </section>

          <aside
            className="panel panel--pad summary-sticky"
            aria-labelledby="cart-summary-title"
          >
            <h2 id="cart-summary-title" className="summary-title">
              {t("cart.summary")}
            </h2>
            <CartTotals subtotalCents={cart.subtotalCents} />
            {cart.hasUnavailable && (
              <p className="cart-line__issue">
                {t("checkout.someUnavailable")}
              </p>
            )}
            <Link
              to="/paiement"
              className="button button--lg button--block summary-cta"
            >
              {t("cart.checkout")}
            </Link>
            {cart.mode === "guest" && (
              <p className="totals__note summary-note">{t("cart.guestNote")}</p>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
