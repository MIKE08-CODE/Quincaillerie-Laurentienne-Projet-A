import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { cartApi, type Checkout } from "../../api/cart";
import { ApiError } from "../../api/client";
import { useAuth } from "../../auth/AuthContext";
import { CartTotals } from "../../components/CartDrawer";
import { Icon } from "../../components/Icon";
import { Empty, Loading } from "../../components/StatusMessage";
import { currentLanguage } from "../../i18n";
import { formatPrice } from "../../i18n/format";
import { useCart } from "../../shop/CartContext";
import { useStores } from "../../shop/StoresContext";
import { PaymentForm } from "./PaymentForm";
import { StoreSummary } from "../../components/StoreSummary";

/**
 * Identifiant de tentative de paiement, conservé pour l'onglet : un double clic ou un rechargement
 * réutilise la même clé d'idempotence et donc la même commande côté API.
 */
function rememberAttempt(
  customerId: string,
  value?: string | null,
): string | null {
  try {
    const key = `ql.checkout.${customerId}`;
    if (value === null) sessionStorage.removeItem(key);
    else if (value) sessionStorage.setItem(key, value);
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Secondes restantes avant `iso` (mise à jour chaque seconde), ou null sans échéance. */
function useCountdown(iso: string | undefined): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!iso) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [iso]);
  if (!iso) return null;
  const end = Date.parse(iso);
  return Number.isNaN(end) ? null : Math.max(0, Math.round((end - now) / 1000));
}

function Summary({ checkout }: { checkout: Checkout | null }) {
  const { t } = useTranslation();
  const lang = currentLanguage();
  const cart = useCart();
  const price = (cents: number) => formatPrice(cents, lang);
  return (
    <aside className="summary summary-sticky" aria-labelledby="summary-title">
      <h2 id="summary-title">{t("checkout.summary", { count: cart.count })}</h2>
      <ul className="summary__items">
        {cart.lines.map((line) => (
          <li key={line.key} className="summary__item">
            <span className="thumb" aria-hidden="true">
              <Icon name="wrench" size={20} strokeWidth={1.5} />
            </span>
            <span>
              {lang === "en" ? line.nameEn || line.nameFr : line.nameFr}
              <small>{t("checkout.qty", { count: line.quantity })}</small>
            </span>
            <strong>{price(line.lineTotalCents)}</strong>
          </li>
        ))}
      </ul>
      {checkout ? (
        <dl className="totals">
          <div>
            <dt>{t("cart.subtotal")}</dt>
            <dd>{price(checkout.subtotal_cents)}</dd>
          </div>
          {checkout.discount_cents > 0 && (
            <div>
              <dt>{t("cart.discount")}</dt>
              <dd>−{price(checkout.discount_cents)}</dd>
            </div>
          )}
          <div>
            <dt>{t("cart.gst")}</dt>
            <dd>{price(checkout.gst_cents)}</dd>
          </div>
          <div>
            <dt>{t("cart.qst")}</dt>
            <dd>{price(checkout.qst_cents)}</dd>
          </div>
          <div>
            <dt>{t("checkout.pickup")}</dt>
            <dd>{t("checkout.free")}</dd>
          </div>
          <div className="totals__total">
            <dt>{t("cart.total")}</dt>
            <dd>{price(checkout.total_cents)}</dd>
          </div>
        </dl>
      ) : (
        <div className="summary__estimate">
          <CartTotals subtotalCents={cart.subtotalCents} />
        </div>
      )}
    </aside>
  );
}

/** Finaliser la commande (maquette 3) : coordonnées, magasin, paiement Stripe (A-ORD-03 à 05). */
export function CheckoutPage() {
  const { t } = useTranslation();
  const lang = currentLanguage();
  const { user, token, ready, updateProfile } = useAuth();
  const cart = useCart();
  const { find } = useStores();
  const [checkout, setCheckout] = useState<Checkout | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [marketing, setMarketing] = useState<boolean | null>(null);
  const attempt = useRef<string | null>(null);
  const remaining = useCountdown(checkout?.expires_at);
  const clientToken = user?.role === "client" ? token : null;

  if (!ready || cart.status === "loading") {
    return (
      <div className="container page">
        <Loading />
      </div>
    );
  }

  const title = (
    <section className="checkout-band">
      <div className="container">
        <h1>{t("checkout.title")}</h1>
      </div>
    </section>
  );

  if (!user || !clientToken) {
    return (
      <>
        {title}
        <div className="container checkout">
          <div className="step step--active">
            <div className="step__head">
              <span className="step__num">1</span>
              <h2>
                {t(user ? "checkout.clientOnlyTitle" : "checkout.signInTitle")}
              </h2>
            </div>
            <div className="step__body">
              <p>
                {t(user ? "checkout.clientOnlyBody" : "checkout.signInBody")}
              </p>
              {!user && (
                <div className="pay__row checkout-actions">
                  <Link
                    to="/connexion?retour=/paiement"
                    className="button button--lg"
                  >
                    {t("auth.login.submit")}
                  </Link>
                  <Link
                    to="/inscription"
                    className="button button--outline button--lg"
                  >
                    {t("auth.login.register")}
                  </Link>
                </div>
              )}
            </div>
          </div>
          {cart.lines.length > 0 && <Summary checkout={null} />}
        </div>
      </>
    );
  }

  if (cart.lines.length === 0 && !checkout) {
    return (
      <>
        {title}
        <div className="container checkout">
          <div className="step">
            <Empty
              icon="cart"
              title={t("cart.emptyTitle")}
              message={t("cart.emptyBody")}
            >
              <Link to="/produits" className="button">
                {t("cart.browse")}
              </Link>
            </Empty>
          </div>
        </div>
      </>
    );
  }

  const customer = user;
  const accessToken = clientToken;
  const store = find(cart.storeId);
  const verified = customer.is_email_verified;
  const unavailable = cart.lines.filter((l) => l.unavailable);
  const canPrepare =
    Boolean(cart.storeId) &&
    !cart.hasUnavailable &&
    cart.lines.length > 0 &&
    !busy;
  const expired = remaining === 0;
  const optIn = marketing ?? customer.marketing_opt_in ?? false;

  async function prepare() {
    if (!canPrepare) return;
    setBusy(true);
    setError(null);
    attempt.current ??= rememberAttempt(customer.id) ?? crypto.randomUUID();
    rememberAttempt(customer.id, attempt.current);
    try {
      setCheckout(await cartApi.checkout(accessToken, attempt.current));
    } catch (failure) {
      if (
        failure instanceof ApiError &&
        ["checkout_closed", "insufficient_stock"].includes(failure.code)
      ) {
        attempt.current = null;
        rememberAttempt(customer.id, null);
        cart.reload();
      }
      setError(
        failure instanceof ApiError && failure.code === "email_not_verified"
          ? "cart.verifyEmail"
          : failure instanceof ApiError && failure.code === "insufficient_stock"
            ? "checkout.stockChanged"
            : "cart.error",
      );
    } finally {
      setBusy(false);
    }
  }

  function restart() {
    attempt.current = null;
    rememberAttempt(customer.id, null);
    setCheckout(null);
    cart.reload();
  }

  async function toggleMarketing(value: boolean) {
    setMarketing(value);
    try {
      await updateProfile({
        first_name: customer.first_name,
        last_name: customer.last_name,
        language: customer.language,
        marketing_opt_in: value,
      });
    } catch {
      setMarketing(!value);
    }
  }

  const minutes = remaining === null ? null : Math.floor(remaining / 60);
  const seconds =
    remaining === null ? null : String(remaining % 60).padStart(2, "0");

  return (
    <>
      {title}
      <div className="container checkout">
        <div className="checkout__steps">
          <section className="step" aria-labelledby="step-contact">
            <div className="step__head">
              <span className="step__num step__num--done" aria-hidden="true">
                <Icon name="check" size={14} strokeWidth={2.4} />
              </span>
              <h2 id="step-contact">{t("checkout.contact")}</h2>
              <Link to="/compte" className="link-button">
                {t("checkout.edit")}
              </Link>
            </div>
            <div className="step__body">
              <p>
                {customer.first_name} {customer.last_name} · {customer.email} ·{" "}
                <span className={verified ? undefined : "text-danger"}>
                  {t(verified ? "checkout.verified" : "checkout.notVerified")}
                </span>
              </p>
            </div>
          </section>

          <section className="step" aria-labelledby="step-store">
            <div className="step__head">
              <span
                className={`step__num${store && !cart.hasUnavailable ? " step__num--done" : ""}`}
                aria-hidden="true"
              >
                {store && !cart.hasUnavailable ? (
                  <Icon name="check" size={14} strokeWidth={2.4} />
                ) : (
                  "2"
                )}
              </span>
              <h2 id="step-store">{t("cart.store")}</h2>
            </div>
            <div className="step__body">
              <StoreSummary
                label={t("checkout.pickupAt")}
                disabled={checkout !== null}
              />
              <div className="step__row">
                {store && !cart.hasUnavailable && (
                  <span className="inline-status inline-status--ok">
                    {t("checkout.allAvailable", { count: cart.count })}
                  </span>
                )}
                {cart.hasUnavailable && (
                  <span className="inline-status inline-status--bad">
                    {t("checkout.someUnavailable")}
                  </span>
                )}
              </div>
              {unavailable.length > 0 && (
                <ul className="issue-list">
                  {unavailable.map((l) => (
                    <li key={l.key}>
                      {lang === "en" ? l.nameEn || l.nameFr : l.nameFr} —{" "}
                      {t(`cart.availability.${l.unavailable}`)}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          <section className="step step--active" aria-labelledby="step-pay">
            <div className="step__head">
              <span className="step__num" aria-hidden="true">
                3
              </span>
              <h2 id="step-pay">{t("checkout.payment")}</h2>
            </div>
            <div className="step__body">
              <p>{t("checkout.paymentIntro")}</p>
              <div className="pay">
                {!verified && (
                  <div className="notice notice--warn">
                    <Icon name="info" />
                    <p>{t("cart.verifyEmail")}</p>
                  </div>
                )}
                {error && (
                  <div className="notice notice--error" role="alert">
                    <Icon name="alert" />
                    <p>{t(error)}</p>
                  </div>
                )}
                <label className="check">
                  <input
                    type="checkbox"
                    checked={optIn}
                    onChange={(e) => void toggleMarketing(e.target.checked)}
                  />
                  <span>{t("checkout.marketing")}</span>
                </label>
                {!checkout && (
                  <div className="pay__row">
                    <button
                      type="button"
                      className="button button--lg"
                      disabled={!canPrepare || !verified}
                      onClick={() => void prepare()}
                    >
                      <Icon name="lock" size={16} />
                      {t("cart.prepare")}
                    </button>
                    <span className="timer">
                      <Icon name="clock" size={16} />
                      {t("checkout.holdNote")}
                    </span>
                  </div>
                )}
                {checkout && !expired && (
                  <>
                    {minutes !== null && (
                      <p className="timer" role="timer" aria-live="off">
                        <Icon name="clock" size={16} />
                        {t("checkout.reservation", {
                          time: `${minutes}:${seconds}`,
                        })}
                      </p>
                    )}
                    <PaymentForm checkout={checkout} />
                    <Link
                      to={`/commandes/${checkout.order_id}`}
                      className="link-button"
                    >
                      {t("cart.follow")}
                    </Link>
                  </>
                )}
                {checkout && expired && (
                  <div className="notice notice--warn" role="alert">
                    <Icon name="clock" />
                    <div className="notice__body">
                      <p>{t("checkout.expired")}</p>
                      <button
                        type="button"
                        className="button button--secondary button--sm"
                        onClick={restart}
                      >
                        {t("checkout.restart")}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>

        <Summary checkout={checkout} />
      </div>
    </>
  );
}
