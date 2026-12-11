/**
 * « Mes commandes » (A-ORD-07 suivi; A-PCK-01 code QR; #14).
 *
 * - Liste des commandes du client, puis détail : articles aux prix d'achat, taxes, chronologie des statuts.
 * - Code QR de cueillette affiché seulement quand la commande est prête (l'API répond 409 sinon). Le QR est
 *   produit DANS le navigateur à partir du jeton signé : rien n'est envoyé à un service tiers.
 * - Le jeton n'est ni journalisé ni stocké par la page.
 */
import QRCode from "qrcode";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";

import { ApiError } from "../../api/client";
import { cancelOrder } from "../../api/l3";
import {
  getOrder,
  getPickupQr,
  listOrders,
  type OrderDetail,
  type OrderStatus,
} from "../../api/orders";
import { useAuth } from "../../auth/AuthContext";
import { Icon } from "../../components/Icon";
import { Empty, Loading } from "../../components/StatusMessage";
import { useApi } from "../../hooks/useApi";
import { useReload } from "../../hooks/useReload";
import { formatPrice } from "../../i18n/format";
import { useOrderConfirmation } from "./useOrderConfirmation";
import { Breadcrumb } from "../../components/Breadcrumb";
import { usePageTitle } from "../../routes/RouteEffects";

const lang = (language: string): "fr" | "en" =>
  language.startsWith("en") ? "en" : "fr";

/** Étapes visibles du suivi (A-ORD-07); les statuts finaux négatifs n'ont pas de barre. */
const PROGRESS: OrderStatus[] = [
  "paid",
  "preparing",
  "ready_for_pickup",
  "picked_up",
];

function SignedOut({ title }: { title: string }) {
  const { t } = useTranslation();
  return (
    <div className="container page narrow">
      <h1>{title}</h1>
      <div className="section-gap">
        <Empty icon="box" message={t("orders.signedOut")}>
          <Link to="/connexion?retour=/commandes" className="button">
            {t("auth.login.submit")}
          </Link>
        </Empty>
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: OrderStatus }) {
  const { t } = useTranslation();
  return (
    <span className={`order-status order-status--${status}`}>
      {t(`orders.status.${status}`)}
    </span>
  );
}

function errorText(t: (k: string) => string, error: ApiError): string {
  if (error.status === 404) return t("orders.errors.notFound");
  if (error.code === "network_error") return t("orders.errors.network");
  return t("orders.errors.generic");
}

export function OrdersPage() {
  const { t, i18n } = useTranslation();
  const { token, ready } = useAuth();
  const [page, setPage] = useState(1);
  const state = useApi(
    () => (token ? listOrders(token, page) : Promise.resolve(null)),
    [token, page],
  );

  if (!ready)
    return (
      <div className="container page">
        <Loading />
      </div>
    );
  if (!token) return <SignedOut title={t("orders.title")} />;
  return (
    <div className="container page">
      <Breadcrumb items={[{ label: t("orders.title") }]} />
      <div className="page-head">
        <div>
          <h1>{t("orders.title")}</h1>
          <p>{t("orders.lead")}</p>
        </div>
      </div>
      {state.status === "loading" && <Loading />}
      {state.status === "error" && (
        <div className="notice notice--error" role="alert">
          <Icon name="alert" />
          <p>{errorText(t, state.error)}</p>
        </div>
      )}
      {state.status === "success" &&
        state.data &&
        state.data.items.length === 0 && (
          <Empty icon="box" message={t("orders.empty")}>
            <Link to="/produits" className="button">
              {t("cart.browse")}
            </Link>
          </Empty>
        )}
      {state.status === "success" &&
        state.data &&
        state.data.items.length > 0 && (
          <ul className="order-list">
            {state.data.items.map((o) => (
              <li key={o.id} className="order-row">
                <Link to={`/commandes/${o.id}`} className="order-row__number">
                  {o.number}
                </Link>
                <span className="order-row__cell">
                  {new Date(o.created_at).toLocaleDateString(i18n.language, {
                    dateStyle: "medium",
                  })}
                </span>
                <span className="order-row__cell">{o.store_name}</span>
                <span className="order-row__total">
                  {formatPrice(o.total_cents, lang(i18n.language))}
                </span>
                <StatusBadge status={o.status} />
              </li>
            ))}
          </ul>
        )}
      {state.status === "success" &&
        state.data &&
        state.data.total > state.data.size && (
          <nav className="pagination" aria-label={t("orders.title")}>
            <button
              type="button"
              className="button button--secondary button--sm"
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
            >
              <Icon name="chevronLeft" size={16} />
              {t("cart.previous")}
            </button>
            <button
              type="button"
              className="button button--secondary button--sm"
              disabled={page * state.data.size >= state.data.total}
              onClick={() => setPage(page + 1)}
            >
              {t("cart.next")}
              <Icon name="chevronRight" size={16} />
            </button>
          </nav>
        )}
    </div>
  );
}

function PickupQrPanel({
  token,
  order,
}: {
  token: string;
  order: OrderDetail;
}) {
  const { t, i18n } = useTranslation();
  const state = useApi(
    async (signal) => {
      void signal;
      const qr = await getPickupQr(token, order.id);
      const image = await QRCode.toDataURL(qr.qr_payload, {
        errorCorrectionLevel: "M",
        margin: 2,
        width: 280,
      });
      return { image, expiresAt: qr.expires_at };
    },
    [token, order.id],
  );
  if (state.status === "loading") return <Loading />;
  if (state.status === "error")
    return (
      <div className="notice notice--error" role="alert">
        <Icon name="alert" />
        <p>{t("orders.errors.qr")}</p>
      </div>
    );
  return (
    <figure className="qr-card">
      <h2>{t("orders.qr.title")}</h2>
      <img
        src={state.data.image}
        alt={t("orders.qr.alt", { number: order.number })}
        width={240}
        height={240}
      />
      <figcaption>
        {t("orders.qr.help", { store: order.store_name })}{" "}
        {t("orders.qr.expires", {
          date: new Date(state.data.expiresAt).toLocaleString(i18n.language),
        })}
      </figcaption>
    </figure>
  );
}

/** Annulation avant la préparation (A-ORD-09) : remboursement Stripe et stock libéré par l'API. */
function CancelOrder({
  token,
  orderId,
  onDone,
}: {
  token: string;
  orderId: string;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<unknown>(null);
  const cancel = () => {
    if (!window.confirm(t("orders.cancelConfirm"))) return;
    setBusy(true);
    cancelOrder(token, orderId)
      .then(onDone, setFailed)
      .finally(() => setBusy(false));
  };
  return (
    <div className="stack">
      <button
        type="button"
        className="button button--danger"
        disabled={busy}
        onClick={cancel}
      >
        {t("orders.cancel")}
      </button>
      {failed ? (
        <p className="notice notice--error" role="alert">
          {errorText(
            t,
            failed instanceof ApiError
              ? failed
              : new ApiError(0, "unknown", ""),
          )}
        </p>
      ) : null}
    </div>
  );
}

export function OrderPage() {
  const { t, i18n } = useTranslation();
  const { id = "" } = useParams();
  const { token, ready } = useAuth();
  const [version, reload] = useReload();
  const state = useApi(
    (signal) =>
      token
        ? getOrder(
            token,
            id,
            AbortSignal.any([signal, AbortSignal.timeout(8_000)]),
          )
        : Promise.resolve(null),
    [token, id, version],
  );
  const initialOrder = state.status === "success" ? state.data : null;
  const confirmation = useOrderConfirmation(token, initialOrder);
  usePageTitle(
    initialOrder
      ? t("orders.detailHeading", { number: initialOrder.number })
      : null,
  );
  const price = (cents: number) => formatPrice(cents, lang(i18n.language));

  if (!ready)
    return (
      <div className="container page">
        <Loading />
      </div>
    );
  if (!token) return <SignedOut title={t("orders.detailTitle")} />;
  if (state.status === "loading")
    return (
      <div className="container page">
        <Loading />
      </div>
    );
  if (state.status === "error")
    return (
      <div className="container page narrow">
        <div className="notice notice--error" role="alert">
          <Icon name="alert" />
          <div className="notice__body">
            <p>{errorText(t, state.error)}</p>
            <button
              type="button"
              className="button button--secondary button--sm"
              onClick={reload}
            >
              {t("cart.refreshStatus")}
            </button>
          </div>
        </div>
      </div>
    );
  const order =
    confirmation?.kind === "confirmed" ? confirmation.order : initialOrder;
  if (!order) return null;
  const reached = PROGRESS.indexOf(order.status);
  const showProgress = order.status === "pending_payment" || reached >= 0;

  return (
    <div className="container page">
      <Breadcrumb
        items={[
          { label: t("orders.title"), to: "/commandes" },
          { label: order.number },
        ]}
      />
      <div className="page-head">
        <div>
          <h1>{t("orders.detailHeading", { number: order.number })}</h1>
          <p>
            {new Date(order.created_at).toLocaleString(i18n.language, {
              dateStyle: "long",
              timeStyle: "short",
            })}{" "}
            · {order.store_name}
          </p>
        </div>
        <StatusBadge status={order.status} />
      </div>
      {order.status === "paid" && (
        <CancelOrder token={token} orderId={order.id} onDone={reload} />
      )}

      <div className="order">
        <div className="checkout__steps">
          <section
            className="panel panel--pad"
            aria-labelledby="order-progress"
          >
            <div className="panel__head">
              <h2 id="order-progress">{t("orders.timeline")}</h2>
              <button
                type="button"
                className="button button--secondary button--sm"
                onClick={reload}
              >
                <Icon name="reset" size={15} />
                {t("cart.refreshStatus")}
              </button>
            </div>
            {order.status === "pending_payment" && (
              <div className="notice notice--warn" role="status">
                <Icon name="clock" />
                <p>
                  {t(
                    confirmation?.kind === "timed_out"
                      ? "cart.confirmationTimedOut"
                      : confirmation?.kind === "stopped"
                        ? "cart.confirmationStopped"
                        : confirmation?.kind === "retrying"
                          ? "cart.confirmationRetrying"
                          : "cart.awaitingConfirmation",
                  )}
                </p>
              </div>
            )}
            {showProgress && (
              <ol className="progress" aria-label={t("orders.progressLabel")}>
                {PROGRESS.map((step, i) => (
                  <li
                    key={step}
                    className={reached >= i ? "is-done" : undefined}
                  >
                    {t(`orders.steps.${step}`)}
                  </li>
                ))}
              </ol>
            )}
            <ol className="timeline section-gap">
              {order.history.map((event) => (
                <li key={`${event.status}-${event.at}`}>
                  <span>{t(`orders.status.${event.status}`)}</span>
                  <time dateTime={event.at}>
                    {new Date(event.at).toLocaleString(i18n.language, {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                  </time>
                </li>
              ))}
            </ol>
          </section>

          <section className="panel panel--pad" aria-labelledby="order-items">
            <h2 id="order-items" className="summary-title">
              {t("orders.items")}
            </h2>
            <ul className="plain-list">
              {order.items.map((item) => (
                <li key={item.product_id} className="summary__item">
                  <span className="thumb" aria-hidden="true">
                    <Icon name="wrench" size={20} strokeWidth={1.5} />
                  </span>
                  <span>
                    <Link
                      to={`/produits/${item.product_id}`}
                      className="cart-line__name"
                    >
                      {item.quantity} × {item.name}
                    </Link>
                    <small>{price(item.unit_price_cents)} / u.</small>
                  </span>
                  <strong>{price(item.line_total_cents)}</strong>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <div className="checkout__steps summary-sticky">
          {order.status === "ready_for_pickup" && (
            <PickupQrPanel token={token} order={order} />
          )}
          <aside className="panel panel--pad" aria-labelledby="order-total">
            <h2 id="order-total" className="summary-title">
              {t("orders.summary")}
            </h2>
            <dl className="totals">
              <div>
                <dt>{t("orders.subtotal")}</dt>
                <dd>{price(order.subtotal_cents)}</dd>
              </div>
              {order.discount_cents > 0 && (
                <div>
                  <dt>{t("orders.discount")}</dt>
                  <dd>−{price(order.discount_cents)}</dd>
                </div>
              )}
              <div>
                <dt>{t("orders.gst")}</dt>
                <dd>{price(order.gst_cents)}</dd>
              </div>
              <div>
                <dt>{t("orders.qst")}</dt>
                <dd>{price(order.qst_cents)}</dd>
              </div>
              <div className="totals__total">
                <dt>{t("orders.total")}</dt>
                <dd>{price(order.total_cents)}</dd>
              </div>
            </dl>
          </aside>
        </div>
      </div>
    </div>
  );
}
