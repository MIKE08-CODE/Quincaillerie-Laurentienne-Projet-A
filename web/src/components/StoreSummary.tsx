import { useTranslation } from "react-i18next";

import { useCart } from "../shop/CartContext";
import { useShopUi } from "../shop/ShopUi";
import { openState, shortStoreName, useStores } from "../shop/StoresContext";
import { Icon } from "./Icon";

/** Magasin de cueillette choisi (nom, adresse, heures) avec un bouton « Changer ». */
export function StoreSummary({
  label,
  disabled = false,
}: {
  label: string;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const { find, list } = useStores();
  const cart = useCart();
  const { openStoreChooser } = useShopUi();
  const store = find(cart.storeId);
  const state = store ? openState(store) : null;

  return (
    <div className="store-summary">
      <span className="store-summary__icon" aria-hidden="true">
        <Icon name="pin" size={18} />
      </span>
      <div className="store-summary__body">
        <span className="store-summary__label">{label}</span>
        {store ? (
          <>
            <strong>{shortStoreName(store.name)}</strong>
            <span className="store-summary__meta">
              {store.address}
              {state && (
                <>
                  {" · "}
                  {state.open
                    ? t("storeCard.openUntil", { time: state.closes })
                    : t("storeCard.closed")}
                </>
              )}
            </span>
          </>
        ) : (
          <strong>{t("cart.selectStore")}</strong>
        )}
      </div>
      {list.length > 1 && (
        <button
          type="button"
          className="button button--secondary button--sm"
          aria-haspopup="dialog"
          disabled={disabled || cart.busy}
          onClick={openStoreChooser}
        >
          {store ? t("storeCard.change") : t("storeChooser.choose")}
          <span className="visually-hidden">
            {" "}
            {t("storeChooser.titleLower")}
          </span>
        </button>
      )}
    </div>
  );
}
