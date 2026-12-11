import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router-dom";

import { useDialog } from "../hooks/useDialog";
import { currentLanguage } from "../i18n";
import { formatPrice } from "../i18n/format";
import {
  type CartLine,
  estimateTaxes,
  MAX_PER_PRODUCT,
  useCart,
} from "../shop/CartContext";
import { shortStoreName, useStores } from "../shop/StoresContext";
import { Icon } from "./Icon";
import { Empty, Loading } from "./StatusMessage";

/** Ligne de panier : vignette, nom (lien vers la fiche), quantité, prix, « Retirer ». */
export function CartLineRow({
  line,
  onNavigate,
}: {
  line: CartLine;
  onNavigate?: () => void;
}) {
  const { t } = useTranslation();
  const lang = currentLanguage();
  const cart = useCart();
  const name = lang === "en" ? line.nameEn || line.nameFr : line.nameFr;
  return (
    <li className="cart-line">
      <div className="thumb" aria-hidden="true">
        <Icon name="wrench" size={22} strokeWidth={1.5} />
      </div>
      <div>
        <Link
          to={`/produits/${line.productId}`}
          className="cart-line__name"
          onClick={onNavigate}
        >
          {name}
        </Link>
        <div className="cart-line__row">
          <div
            className="stepper stepper--sm"
            role="group"
            aria-label={t("cart.quantity", { name })}
          >
            <button
              type="button"
              aria-label={t("product.decrease")}
              disabled={cart.busy || line.quantity <= 1}
              onClick={() => void cart.setQuantity(line, line.quantity - 1)}
            >
              <Icon name="minus" size={14} />
            </button>
            <output aria-live="polite">{line.quantity}</output>
            <button
              type="button"
              aria-label={t("product.increase")}
              disabled={cart.busy || line.quantity >= MAX_PER_PRODUCT}
              onClick={() => void cart.setQuantity(line, line.quantity + 1)}
            >
              <Icon name="plus" size={14} />
            </button>
          </div>
          <span className="cart-line__price">
            {formatPrice(line.lineTotalCents, lang)}
          </span>
        </div>
        {line.unavailable && (
          <p className="cart-line__issue">
            {t(`cart.availability.${line.unavailable}`)}
          </p>
        )}
        <button
          type="button"
          className="link-button cart-line__remove"
          disabled={cart.busy}
          onClick={() => void cart.remove(line)}
        >
          {t("cart.remove")}
          <span className="visually-hidden"> {name}</span>
        </button>
      </div>
    </li>
  );
}

/** Sous-total, TPS, TVQ et total estimés : le montant facturé est recalculé par l'API au paiement. */
export function CartTotals({ subtotalCents }: { subtotalCents: number }) {
  const { t } = useTranslation();
  const lang = currentLanguage();
  const price = (cents: number) => formatPrice(cents, lang);
  const { gst, qst, total } = estimateTaxes(subtotalCents);
  return (
    <>
      <dl className="totals">
        <div>
          <dt>{t("cart.subtotal")}</dt>
          <dd>{price(subtotalCents)}</dd>
        </div>
        <div>
          <dt>{t("cart.gst")}</dt>
          <dd>{price(gst)}</dd>
        </div>
        <div>
          <dt>{t("cart.qst")}</dt>
          <dd>{price(qst)}</dd>
        </div>
        <div className="totals__total">
          <dt>{t("cart.estimatedTotal")}</dt>
          <dd>{price(total)}</dd>
        </div>
      </dl>
      <p className="totals__note">{t("cart.estimateNote")}</p>
    </>
  );
}

export function CartDrawer() {
  const { t } = useTranslation();
  const cart = useCart();
  const { find } = useStores();
  const location = useLocation();
  const panel = useRef<HTMLDivElement>(null);
  const { drawerOpen, closeDrawer } = cart;

  // Fermer le tiroir quand on change de page.
  useEffect(() => {
    closeDrawer();
  }, [location.pathname, closeDrawer]);

  useDialog(drawerOpen, closeDrawer, panel);

  const store = find(cart.storeId);
  const storeName = store ? shortStoreName(store.name) : null;

  return (
    <div
      className={`drawer${drawerOpen ? " is-open" : ""}`}
      aria-hidden={!drawerOpen}
    >
      <button
        type="button"
        className="drawer__scrim"
        tabIndex={-1}
        aria-label={t("cart.close")}
        onClick={closeDrawer}
      />
      <div
        ref={panel}
        className="drawer__panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cart-drawer-title"
        tabIndex={-1}
      >
        {drawerOpen && (
          <>
            <div className="drawer__head">
              <div>
                <h2 id="cart-drawer-title">{t("cart.drawerTitle")}</h2>
                <p className="drawer__meta">
                  {storeName
                    ? t("cart.drawerMeta", {
                        count: cart.count,
                        store: storeName,
                      })
                    : t("cart.drawerMetaNoStore", { count: cart.count })}
                </p>
              </div>
              <button
                type="button"
                className="icon-button"
                aria-label={t("cart.close")}
                onClick={closeDrawer}
              >
                <Icon name="close" />
              </button>
            </div>
            <div className="drawer__body">
              {cart.status === "loading" && <Loading />}
              {cart.status !== "loading" && cart.lines.length === 0 && (
                <div className="drawer__empty">
                  <Empty
                    icon="cart"
                    title={t("cart.emptyTitle")}
                    message={t("cart.emptyBody")}
                  >
                    <Link
                      to="/produits"
                      className="button button--sm"
                      onClick={closeDrawer}
                    >
                      {t("cart.browse")}
                    </Link>
                  </Empty>
                </div>
              )}
              {cart.lines.length > 0 && (
                <ul className="plain-list">
                  {cart.lines.map((line) => (
                    <CartLineRow
                      key={line.key}
                      line={line}
                      onNavigate={closeDrawer}
                    />
                  ))}
                </ul>
              )}
              {cart.problem && (
                <p className="cart-line__issue" role="alert">
                  {t(cart.problem === "limit" ? "cart.limit" : "cart.error")}
                </p>
              )}
            </div>
            {cart.lines.length > 0 && (
              <div className="drawer__foot">
                <CartTotals subtotalCents={cart.subtotalCents} />
                <Link
                  to="/paiement"
                  className="button button--lg button--block"
                >
                  {t("cart.checkout")}
                </Link>
                <Link
                  to="/panier"
                  className="button button--ghost button--block"
                >
                  {t("cart.viewCart")}
                </Link>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
