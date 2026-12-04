import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { type Cart, cartApi, type Checkout } from "../../api/cart";
import { catalogApi, type ProductDetail } from "../../api/catalog";
import { ApiError } from "../../api/client";
import { useAuth } from "../../auth/AuthContext";
import { Loading } from "../../components/StatusMessage";
import { useApi } from "../../hooks/useApi";
import { useReload } from "../../hooks/useReload";
import { currentLanguage } from "../../i18n";
import { formatPrice } from "../../i18n/format";
import { guestCartSnapshot, saveGuestCart, useGuestCart } from "./guestCart";
import { PaymentForm } from "./PaymentForm";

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

export function AddToCart({ product }: { product: ProductDetail }) {
  const { t } = useTranslation();
  const { token, user } = useAuth();
  const [state, setState] = useState<"ready" | "busy" | "saved" | "error">(
    "ready",
  );

  async function add() {
    setState("busy");
    try {
      if (user?.role === "client" && token) {
        await cartApi.add(token, product.id);
      } else {
        const guest = guestCartSnapshot();
        const index = guest.items.findIndex(
          (item) => item.product_id === product.id,
        );
        const item = guest.items[index];
        if (
          (item?.quantity ?? 0) >= 20 ||
          (!item && guest.items.length >= 50)
        ) {
          setState("error");
          return;
        }
        const next = {
          product_id: product.id,
          name_fr: product.name_fr,
          name_en: product.name_en,
          unit_price_cents: product.price_cents,
          quantity: (item?.quantity ?? 0) + 1,
        };
        const items =
          index < 0
            ? [...guest.items, next]
            : guest.items.map((value, i) => (i === index ? next : value));
        saveGuestCart({ ...guest, items });
      }
      setState("saved");
    } catch {
      setState("error");
    }
  }

  return (
    <div>
      <button
        className="button"
        type="button"
        onClick={() => void add()}
        disabled={state === "busy"}
      >
        {t("cart.add")}
      </button>{" "}
      {state === "saved" && <Link to="/panier">{t("cart.added")}</Link>}
      {state === "error" && <p role="alert">{t("cart.error")}</p>}
    </div>
  );
}

export function CartPage() {
  const { t } = useTranslation();
  const { token, user, restore } = useAuth();
  const [checkingSession, setCheckingSession] = useState(!token);
  const [revision, reload] = useReload();
  const [cartUpdate, setCartUpdate] = useState<{
    token: string;
    value: Cart;
  } | null>(null);
  const [checkout, setCheckout] = useState<Checkout | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const attempt = useRef<string | null>(null);
  const restored = useRef(false);
  const clientToken = user?.role === "client" ? token : null;
  const initialCart = useApi(
    () => (clientToken ? cartApi.get(clientToken) : Promise.resolve(null)),
    [clientToken, revision],
  );
  const stores = useApi(catalogApi.stores, []);
  const guest = useGuestCart();
  const cart =
    cartUpdate && cartUpdate.token === clientToken
      ? cartUpdate.value
      : initialCart.status === "success"
        ? initialCart.data
        : null;

  useEffect(() => {
    if (token || restored.current) return;
    restored.current = true;
    void restore().finally(() => setCheckingSession(false));
  }, [token, restore]);

  async function change(update: (accessToken: string) => Promise<Cart>) {
    if (!clientToken || busy) return;
    setBusy(true);
    setError(null);
    try {
      setCartUpdate({ token: clientToken, value: await update(clientToken) });
      setCheckout(null);
      attempt.current = null;
      if (user) rememberAttempt(user.id, null);
    } catch {
      setError("error");
    } finally {
      setBusy(false);
    }
  }

  async function preparePayment() {
    if (!clientToken || !user || busy) return;
    setBusy(true);
    setError(null);
    attempt.current ??= rememberAttempt(user.id) ?? crypto.randomUUID();
    rememberAttempt(user.id, attempt.current);
    try {
      setCheckout(await cartApi.checkout(clientToken, attempt.current));
    } catch (failure) {
      if (
        failure instanceof ApiError &&
        ["checkout_closed", "insufficient_stock"].includes(failure.code)
      ) {
        attempt.current = null;
        rememberAttempt(user.id, null);
        setCartUpdate(null);
        reload();
      }
      setError(
        failure instanceof ApiError && failure.code === "email_not_verified"
          ? "verifyEmail"
          : "error",
      );
    } finally {
      setBusy(false);
    }
  }

  const language = currentLanguage();
  const price = (cents: number) => formatPrice(cents, language);

  return (
    <section>
      <h1>{t("cart.title")}</h1>
      {checkingSession && !token && <Loading />}
      {!checkingSession && !clientToken && (
        <>
          <label>
            {t("cart.store")}{" "}
            <select
              value={guest.store_id ?? ""}
              disabled={stores.status !== "success"}
              onChange={(event) =>
                saveGuestCart({ ...guest, store_id: event.currentTarget.value })
              }
            >
              <option value="" disabled>
                {t("cart.selectStore")}
              </option>
              {stores.status === "success" &&
                stores.data.map((store) => (
                  <option key={store.id} value={store.id}>
                    {store.name}
                  </option>
                ))}
            </select>
          </label>
          {guest.items.length === 0 && <p>{t("cart.empty")}</p>}
          <ul>
            {guest.items.map((item) => {
              const name = language === "fr" ? item.name_fr : item.name_en;
              return (
                <li key={item.product_id}>
                  <Link to={`/produits/${item.product_id}`}>{name}</Link>{" "}
                  <select
                    aria-label={t("cart.quantity", { name })}
                    value={item.quantity}
                    onChange={(event) => {
                      const quantity = Number(event.currentTarget.value);
                      saveGuestCart({
                        ...guest,
                        items: guest.items.map((value) =>
                          value.product_id === item.product_id
                            ? { ...value, quantity }
                            : value,
                        ),
                      });
                    }}
                  >
                    {Array.from({ length: 20 }, (_, i) => (
                      <option key={i + 1}>{i + 1}</option>
                    ))}
                  </select>{" "}
                  {price(item.unit_price_cents * item.quantity)}{" "}
                  <button
                    type="button"
                    onClick={() =>
                      saveGuestCart({
                        ...guest,
                        items: guest.items.filter(
                          (value) => value.product_id !== item.product_id,
                        ),
                      })
                    }
                  >
                    {t("cart.remove")}
                  </button>
                </li>
              );
            })}
          </ul>
          <Link to="/connexion">{t("cart.signIn")}</Link>
        </>
      )}
      {clientToken && guest.items.length > 0 && (
        <p role="status">{t("cart.mergePending")}</p>
      )}
      {clientToken && initialCart.status === "loading" && !cart && <Loading />}
      {clientToken && initialCart.status === "error" && (
        <p role="alert">
          {t("cart.error")}{" "}
          <button type="button" onClick={reload}>
            {t("cart.retry")}
          </button>
        </p>
      )}
      {error && <p role="alert">{t(`cart.${error}`)}</p>}
      {clientToken && cart && (
        <>
          <fieldset disabled={busy || checkout !== null}>
            <legend>{t("cart.title")}</legend>
            <label>
              {t("cart.store")}{" "}
              <select
                value={cart.store_id ?? ""}
                disabled={stores.status !== "success"}
                onChange={(event) => {
                  const storeId = event.currentTarget.value;
                  void change((accessToken) =>
                    cartApi.store(accessToken, storeId),
                  );
                }}
              >
                <option value="" disabled>
                  {t("cart.selectStore")}
                </option>
                {stores.status === "success" &&
                  stores.data.map((store) => (
                    <option key={store.id} value={store.id}>
                      {store.name}
                    </option>
                  ))}
              </select>
            </label>
            {stores.status === "error" && <p role="alert">{t("cart.error")}</p>}
            {cart.items.length === 0 && <p>{t("cart.empty")}</p>}
            <ul>
              {cart.items.map((item) => {
                const name = language === "fr" ? item.name_fr : item.name_en;
                return (
                  <li key={item.id}>
                    <Link to={`/produits/${item.product_id}`}>{name}</Link>{" "}
                    <select
                      aria-label={t("cart.quantity", { name })}
                      value={item.quantity}
                      onChange={(event) => {
                        const quantity = Number(event.currentTarget.value);
                        void change((accessToken) =>
                          cartApi.quantity(accessToken, item.id, quantity),
                        );
                      }}
                    >
                      {Array.from({ length: 20 }, (_, i) => (
                        <option key={i + 1}>{i + 1}</option>
                      ))}
                    </select>{" "}
                    {price(item.line_total_cents)}{" "}
                    <button
                      type="button"
                      onClick={() =>
                        void change((accessToken) =>
                          cartApi.remove(accessToken, item.id),
                        )
                      }
                    >
                      {t("cart.remove")}
                    </button>
                    {item.unavailable_reason && (
                      <p>{t(`cart.availability.${item.unavailable_reason}`)}</p>
                    )}
                  </li>
                );
              })}
            </ul>
            <p>
              {t("cart.subtotal")} {price(cart.subtotal_cents)}
            </p>
            <button
              className="button"
              type="button"
              disabled={
                !cart.store_id ||
                cart.items.length === 0 ||
                cart.has_unavailable_items
              }
              onClick={() => void preparePayment()}
            >
              {t("cart.prepare")}
            </button>
          </fieldset>
          {checkout && (
            <section>
              <h2>{t("cart.payment")}</h2>
              <dl>
                <dt>{t("cart.subtotal")}</dt>
                <dd>{price(checkout.subtotal_cents)}</dd>
                {checkout.discount_cents > 0 && (
                  <>
                    <dt>{t("cart.discount")}</dt>
                    <dd>{price(checkout.discount_cents)}</dd>
                  </>
                )}
                <dt>{t("cart.gst")}</dt>
                <dd>{price(checkout.gst_cents)}</dd>
                <dt>{t("cart.qst")}</dt>
                <dd>{price(checkout.qst_cents)}</dd>
                <dt>{t("cart.total")}</dt>
                <dd>{price(checkout.total_cents)}</dd>
              </dl>
              <PaymentForm checkout={checkout} />
              <Link to={`/commandes/${checkout.order_id}`}>
                {t("cart.follow")}
              </Link>
            </section>
          )}
        </>
      )}
    </section>
  );
}
