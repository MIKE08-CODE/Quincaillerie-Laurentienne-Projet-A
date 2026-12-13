import { useTranslation } from "react-i18next";
import { Link, Outlet } from "react-router-dom";

import { Icon } from "../components/Icon";
import { Logo } from "../components/Logo";

/** Gabarit du paiement (maquette 3) : en-tête épuré, sans recherche ni distraction. */
export function CheckoutLayout() {
  const { t } = useTranslation();
  return (
    <div className="app">
      <header className="checkout-header">
        <div className="container checkout-header__bar">
          <Logo />
          <Link to="/panier" className="back-link checkout-header__back">
            <Icon name="chevronLeft" size={16} />
            {t("checkout.backToCart")}
          </Link>
          <span className="checkout-header__secure">
            <Icon name="lock" size={16} />
            {t("checkout.secure")}
          </span>
        </div>
      </header>
      <main id="contenu" className="app__main" tabIndex={-1}>
        <Outlet />
      </main>
    </div>
  );
}
