import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router-dom";

import type { Store } from "../api/catalog";
import { Icon } from "../components/Icon";
import { useDialog } from "../hooks/useDialog";
import { useCart } from "./CartContext";
import { openState, shortStoreName, useStores } from "./StoresContext";

/**
 * Éléments d'interface partagés par toutes les pages de la boutique :
 * - le panneau « Choisir mon magasin » (un seul, ouvert depuis l'en-tête, l'accueil, le panier
 *   ou le paiement);
 * - les messages de confirmation (« toasts ») annoncés aux lecteurs d'écran.
 */
export interface ToastMessage {
  text: string;
  tone?: "ok" | "warn";
  action?: { label: string; to: string };
}

interface ShopUiState {
  openStoreChooser: () => void;
  notify: (message: ToastMessage) => void;
}

const ShopUiContext = createContext<ShopUiState | null>(null);

export function useShopUi(): ShopUiState {
  const context = useContext(ShopUiContext);
  if (!context)
    throw new Error("useShopUi doit être utilisé dans <ShopUiProvider>");
  return context;
}

export function ShopUiProvider({ children }: { children: ReactNode }) {
  const [chooserOpen, setChooserOpen] = useState(false);
  const [toast, setToast] = useState<(ToastMessage & { id: number }) | null>(
    null,
  );

  const openStoreChooser = useCallback(() => setChooserOpen(true), []);
  const closeStoreChooser = useCallback(() => setChooserOpen(false), []);
  const notify = useCallback(
    (message: ToastMessage) => setToast({ ...message, id: Date.now() }),
    [],
  );
  const dismiss = useCallback(() => setToast(null), []);

  const value = useMemo(
    () => ({ openStoreChooser, notify }),
    [openStoreChooser, notify],
  );

  return (
    <ShopUiContext.Provider value={value}>
      {children}
      <StoreChooser
        open={chooserOpen}
        onClose={closeStoreChooser}
        onDone={notify}
      />
      <Toast toast={toast} onDismiss={dismiss} />
    </ShopUiContext.Provider>
  );
}

// ---------------------------------------------------------------------------
// Panneau « Choisir mon magasin »
// ---------------------------------------------------------------------------
function StoreHours({ store }: { store: Store }) {
  const { t } = useTranslation();
  const state = openState(store);
  const text = state.open
    ? t("storeCard.openUntil", { time: state.closes })
    : state.opens && state.day
      ? t("storeCard.closedOpensDay", {
          day: t(`days.${state.day}`).toLowerCase(),
          time: state.opens,
        })
      : state.opens
        ? t("storeCard.closedOpens", { time: state.opens })
        : t("storeCard.closed");
  return (
    <span className={`store-option__hours${state.open ? " is-open" : ""}`}>
      <span
        className={`dot${state.open ? "" : " dot--closed"}`}
        aria-hidden="true"
      />
      {text}
    </span>
  );
}

function StoreChooser({
  open,
  onClose,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  onDone: (message: ToastMessage) => void;
}) {
  const { t } = useTranslation();
  const { list } = useStores();
  const cart = useCart();
  const location = useLocation();
  const panel = useRef<HTMLDivElement>(null);
  const current = useRef<HTMLButtonElement>(null);
  const [pending, setPending] = useState<string | null>(null);

  useDialog(open, onClose, panel, current);

  // Fermer si l'on change de page (lien « Voir les heures »).
  useEffect(() => {
    onClose();
  }, [location.pathname, onClose]);

  // Magasins ouverts d'abord, ordre de l'API sinon (tri stable).
  const ordered = [...list].sort(
    (a, b) => Number(openState(b).open) - Number(openState(a).open),
  );

  async function choose(store: Store) {
    if (store.id === cart.storeId) {
      onClose();
      return;
    }
    setPending(store.id);
    const unavailable = await cart.setStore(store.id);
    setPending(null);
    onClose();
    const name = shortStoreName(store.name);
    onDone(
      unavailable
        ? {
            tone: "warn",
            text: t("storeChooser.changedUnavailable", { store: name }),
            action: { label: t("storeChooser.seeCart"), to: "/panier" },
          }
        : { tone: "ok", text: t("storeChooser.changed", { store: name }) },
    );
  }

  return (
    <div className={`sheet${open ? " is-open" : ""}`} aria-hidden={!open}>
      <button
        type="button"
        className="drawer__scrim sheet__scrim"
        tabIndex={-1}
        aria-label={t("storeChooser.close")}
        onClick={onClose}
      />
      <div
        ref={panel}
        className="sheet__panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="store-chooser-title"
        aria-describedby="store-chooser-lead"
        tabIndex={-1}
      >
        {open && (
          <>
            <div className="sheet__grip" aria-hidden="true" />
            <div className="sheet__head">
              <div>
                <h2 id="store-chooser-title">{t("storeChooser.title")}</h2>
                <p id="store-chooser-lead">{t("storeChooser.lead")}</p>
              </div>
              <button
                type="button"
                className="icon-button"
                aria-label={t("storeChooser.close")}
                onClick={onClose}
              >
                <Icon name="close" />
              </button>
            </div>
            <ul
              className="store-choices"
              aria-label={t("storeChooser.listLabel")}
            >
              {ordered.map((store) => {
                const selected = store.id === cart.storeId;
                const busy = pending === store.id;
                return (
                  <li key={store.id}>
                    <button
                      ref={selected ? current : undefined}
                      type="button"
                      className={`store-choice${selected ? " is-selected" : ""}`}
                      aria-current={selected ? "true" : undefined}
                      disabled={pending !== null}
                      onClick={() => void choose(store)}
                    >
                      <span className="store-choice__radio" aria-hidden="true">
                        {selected && (
                          <Icon name="check" size={14} strokeWidth={2.5} />
                        )}
                      </span>
                      <span className="store-choice__body">
                        <span className="store-choice__name">
                          {shortStoreName(store.name)}
                          {selected && (
                            <span className="badge badge--ok">
                              {t("storeChooser.current")}
                            </span>
                          )}
                        </span>
                        <span className="store-choice__address">
                          {store.address}
                        </span>
                        <StoreHours store={store} />
                      </span>
                      {busy && <span className="spinner" aria-hidden="true" />}
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="sheet__foot">
              <Link to="/magasins" className="back-link">
                {t("storeChooser.allHours")}
                <Icon name="arrowRight" size={16} />
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Message de confirmation
// ---------------------------------------------------------------------------
function Toast({
  toast,
  onDismiss,
}: {
  toast: (ToastMessage & { id: number }) | null;
  onDismiss: () => void;
}) {
  const { t } = useTranslation();

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(onDismiss, toast.action ? 9000 : 5000);
    return () => window.clearTimeout(timer);
  }, [toast, onDismiss]);

  return (
    <div className="toast-region" role="status" aria-live="polite">
      {toast && (
        <div key={toast.id} className={`toast toast--${toast.tone ?? "ok"}`}>
          <Icon name={toast.tone === "warn" ? "alert" : "check"} size={18} />
          <p>{toast.text}</p>
          {toast.action && (
            <Link
              to={toast.action.to}
              className="toast__action"
              onClick={onDismiss}
            >
              {toast.action.label}
            </Link>
          )}
          <button
            type="button"
            className="toast__close"
            aria-label={t("storeChooser.dismiss")}
            onClick={onDismiss}
          >
            <Icon name="close" size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
