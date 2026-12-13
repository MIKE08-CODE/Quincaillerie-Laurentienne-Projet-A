import { useTranslation } from "react-i18next";

import { Icon } from "../components/Icon";
import { ErrorMessage, Loading } from "../components/StatusMessage";
import { StoreBand } from "../components/StoreBand";
import { nowInStoreZone, openState, useStores } from "../shop/StoresContext";
import { Breadcrumb } from "../components/Breadcrumb";

const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

/** Nos magasins : adresse, téléphone, heures (jour courant en gras), état d'ouverture. */
export function StoresPage() {
  const { t } = useTranslation();
  const { stores } = useStores();
  const today = nowInStoreZone().day;

  return (
    <>
      <StoreBand
        compact
        eyebrow={t("hero.eyebrow")}
        title={t("stores.title")}
        lead={t("stores.lead")}
        aside={null}
      />
      <div className="container page">
        <Breadcrumb items={[{ label: t("stores.title") }]} />
        {stores.status === "loading" && <Loading />}
        {stores.status === "error" && <ErrorMessage error={stores.error} />}
        {stores.status === "success" && Array.isArray(stores.data) && (
          <ul className="stores">
            {stores.data.map((store) => {
              const state = openState(store);
              return (
                <li key={store.id} className="panel panel--pad store">
                  <h2>{store.name}</h2>
                  <span
                    className={`inline-status ${state.open ? "inline-status--ok" : "inline-status--muted"}`}
                  >
                    {state.open
                      ? t("storeCard.openUntil", { time: state.closes })
                      : t("storeCard.closed")}
                  </span>
                  <p className="store__line">
                    <Icon name="pin" />
                    {store.address}
                  </p>
                  {store.phone && (
                    <p className="store__line">
                      <Icon name="phone" />
                      <a href={`tel:${store.phone}`}>{store.phone}</a>
                    </p>
                  )}
                  <h3 className="visually-hidden">{t("stores.hours")}</h3>
                  <dl className="hours">
                    {DAYS.filter((d) => store.opening_hours?.[d]).map((d) => (
                      <div
                        key={d}
                        className={d === today ? "is-today" : undefined}
                      >
                        <dt>{t(`days.${d}`)}</dt>
                        <dd>{store.opening_hours[d]?.join(" – ")}</dd>
                      </div>
                    ))}
                  </dl>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
}
