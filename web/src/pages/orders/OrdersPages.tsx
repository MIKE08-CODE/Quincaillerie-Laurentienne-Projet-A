/**
 * « Mes commandes » (A-ORD-07 suivi; A-PCK-01 code QR; #14).
 *
 * - Liste des commandes du client, puis détail : articles aux prix d'achat, taxes, chronologie des statuts.
 * - Code QR de cueillette affiché seulement quand la commande est prête (l'API répond 409 sinon). Le QR est
 *   produit DANS le navigateur à partir du jeton signé : rien n'est envoyé à un service tiers.
 * - Le jeton n'est ni journalisé ni stocké par la page.
 */
import QRCode from "qrcode";
import { useOrderConfirmation } from "./useOrderConfirmation";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";

import { ApiError } from "../../api/client";
import {
  getOrder,
  getPickupQr,
  listOrders,
  type OrderDetail,
  type OrderStatus,
} from "../../api/orders";
import { useAuth } from "../../auth/AuthContext";
import { Loading } from "../../components/StatusMessage";
import { formatPrice } from "../../i18n/format";

const lang = (language: string): "fr" | "en" =>
  language.startsWith("en") ? "en" : "fr";
import { useApi } from "../../hooks/useApi";
import { useReload } from "../../hooks/useReload";

/** Restaure la session à partir du cookie au premier affichage (même principe que « Mon compte »). */
function useSession(): { token: string | null; checking: boolean } {
  const { token, user, restore } = useAuth();
  const [checking, setChecking] = useState(!user);
  const tried = useRef(false);
  useEffect(() => {
    if (user || tried.current) return;
    tried.current = true;
    void restore().finally(() => setChecking(false));
  }, [user, restore]);
  return { token, checking: checking && !user };
}

function SignedOut() {
  const { t } = useTranslation();
  return (
    <p>
      {t("orders.signedOut")}{" "}
      <Link to="/connexion">{t("auth.login.title")}</Link>
    </p>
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
  const { token, checking } = useSession();
  const [page, setPage] = useState(1);
  const state = useApi(
    () => (token ? listOrders(token, page) : Promise.resolve(null)),
    [token, page],
  );

  if (checking) return <Loading />;
  if (!token)
    return (
      <section>
        <h1>{t("orders.title")}</h1>
        <SignedOut />
      </section>
    );
  return (
    <section className="orders">
      <h1>{t("orders.title")}</h1>
      {state.status === "loading" && <Loading />}
      {state.status === "error" && (
        <p role="alert">{errorText(t, state.error)}</p>
      )}
      {state.status === "success" &&
        state.data &&
        state.data.items.length === 0 && <p>{t("orders.empty")}</p>}
      {state.status === "success" &&
        state.data &&
        state.data.items.length > 0 && (
          <table className="admin__table">
            <thead>
              <tr>
                <th>{t("orders.number")}</th>
                <th>{t("orders.date")}</th>
                <th>{t("orders.store")}</th>
                <th>{t("orders.total")}</th>
                <th>{t("orders.statusLabel")}</th>
              </tr>
            </thead>
            <tbody>
              {state.data.items.map((o) => (
                <tr key={o.id}>
                  <td>
                    <Link to={`/commandes/${o.id}`}>{o.number}</Link>
                  </td>
                  <td>
                    {new Date(o.created_at).toLocaleDateString(i18n.language)}
                  </td>
                  <td>{o.store_name}</td>
                  <td>{formatPrice(o.total_cents, lang(i18n.language))}</td>
                  <td>
                    <StatusBadge status={o.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      {state.status === "success" &&
        state.data &&
        state.data.total > state.data.size && (
          <nav aria-label={t("orders.title")}>
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
            >
              {t("cart.previous")}
            </button>{" "}
            <button
              type="button"
              disabled={page * state.data.size >= state.data.total}
              onClick={() => setPage(page + 1)}
            >
              {t("cart.next")}
            </button>
          </nav>
        )}
    </section>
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
    return <p role="alert">{t("orders.errors.qr")}</p>;
  return (
    <figure className="pickup-qr">
      <img
        src={state.data.image}
        alt={t("orders.qr.alt", { number: order.number })}
        width={280}
        height={280}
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

export function OrderPage() {
  const { t, i18n } = useTranslation();
  const { id = "" } = useParams();
  const { token, checking } = useSession();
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
  const price = (cents: number) => formatPrice(cents, lang(i18n.language));

  if (checking) return <Loading />;
  if (!token)
    return (
      <section>
        <h1>{t("orders.detailTitle")}</h1>
        <SignedOut />
      </section>
    );
  if (state.status === "loading") return <Loading />;
  if (state.status === "error")
    return (
      <section>
        <p role="alert">{errorText(t, state.error)}</p>
        <button type="button" onClick={reload}>
          {t("cart.refreshStatus")}
        </button>
      </section>
    );
  const order =
    confirmation?.kind === "confirmed" ? confirmation.order : initialOrder;
  if (!order) return null;
  return (
    <section className="orders">
      <p>
        <Link to="/commandes">{t("orders.back")}</Link>
      </p>
      <h1>{t("orders.detailHeading", { number: order.number })}</h1>
      <p>
        <StatusBadge status={order.status} /> · {order.store_name}
      </p>
      {order.status === "pending_payment" && (
        <p role="status">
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
      )}
      <button type="button" onClick={reload}>
        {t("cart.refreshStatus")}
      </button>
      {order.status === "ready_for_pickup" && (
        <PickupQrPanel token={token} order={order} />
      )}
      <h2>{t("orders.items")}</h2>
      <ul className="order-items">
        {order.items.map((item) => (
          <li key={item.product_id}>
            {item.quantity} × {item.name} — {price(item.line_total_cents)}
          </li>
        ))}
      </ul>
      <dl className="specs">
        <dt>{t("orders.subtotal")}</dt>
        <dd>{price(order.subtotal_cents)}</dd>
        {order.discount_cents > 0 && (
          <>
            <dt>{t("orders.discount")}</dt>
            <dd>−{price(order.discount_cents)}</dd>
          </>
        )}
        <dt>{t("orders.gst")}</dt>
        <dd>{price(order.gst_cents)}</dd>
        <dt>{t("orders.qst")}</dt>
        <dd>{price(order.qst_cents)}</dd>
        <dt>{t("orders.total")}</dt>
        <dd>
          <strong>{price(order.total_cents)}</strong>
        </dd>
      </dl>
      <h2>{t("orders.timeline")}</h2>
      <ol className="order-timeline">
        {order.history.map((event) => (
          <li key={`${event.status}-${event.at}`}>
            <StatusBadge status={event.status} /> —{" "}
            {new Date(event.at).toLocaleString(i18n.language)}
          </li>
        ))}
      </ol>
    </section>
  );
}
