import { type FormEvent, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";

import { useAuth } from "../auth/AuthContext";
import { CartDrawer } from "../components/CartDrawer";
import { ChatWidget } from "../components/ChatWidget";
import { CookieNotice } from "../components/CookieNotice";
import { Icon } from "../components/Icon";
import { Logo } from "../components/Logo";
import { useCart } from "../shop/CartContext";
import { useShopUi } from "../shop/ShopUi";
import { shortStoreName, useStores } from "../shop/StoresContext";

/** Bouton FR/EN : un seul bouton (« Changer la langue »), deux états visibles. */
export function LanguageSwitch({
  variant = "green",
}: {
  variant?: "green" | "light";
}) {
  const { t, i18n } = useTranslation();
  const en = i18n.language === "en";
  return (
    <button
      type="button"
      className={variant === "green" ? "lang-switch" : "lang-toggle"}
      aria-label={t("language.label")}
      onClick={() => void i18n.changeLanguage(en ? "fr" : "en")}
    >
      <span className={en ? undefined : "is-active"} lang="fr">
        FR
      </span>
      <span className={en ? "is-active" : undefined} lang="en">
        EN
      </span>
    </button>
  );
}

function SearchBox() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const input = useRef<HTMLInputElement>(null);
  const initial =
    location.pathname === "/recherche"
      ? (new URLSearchParams(location.search).get("q") ?? "")
      : "";
  const [query, setQuery] = useState(initial);
  const [lastInitial, setLastInitial] = useState(initial);
  if (initial !== lastInitial) {
    setLastInitial(initial);
    setQuery(initial);
  }

  // « / » place le curseur dans la recherche, sauf pendant la saisie dans un autre champ.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target?.closest("input, textarea, select, [contenteditable='true']") !==
        null;
      if (event.key === "/" && !typing && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        input.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  function submit(event: FormEvent) {
    event.preventDefault();
    const q = query.trim();
    if (q) navigate(`/recherche?q=${encodeURIComponent(q)}`);
  }

  return (
    <form className="search topbar__search" role="search" onSubmit={submit}>
      <label htmlFor="search-input" className="visually-hidden">
        {t("search.label")}
      </label>
      <Icon name="search" className="search__icon" />
      <input
        ref={input}
        id="search-input"
        className="search__input"
        type="search"
        value={query}
        maxLength={100}
        autoComplete="off"
        enterKeyHint="search"
        placeholder={t("search.placeholder")}
        onChange={(e) => setQuery(e.target.value)}
      />
      <kbd className="search__key" aria-hidden="true">
        /
      </kbd>
      <button
        type="submit"
        className="search__submit"
        aria-label={t("search.submit")}
      >
        <Icon name="arrowRight" size={16} />
      </button>
    </form>
  );
}

function StorePicker() {
  const { t } = useTranslation();
  const { list, find } = useStores();
  const cart = useCart();
  const { openStoreChooser } = useShopUi();
  if (list.length === 0) return null;
  const store = find(cart.storeId);
  const name = store ? shortStoreName(store.name) : t("cart.selectStore");
  return (
    <button
      type="button"
      className="on-green store-picker topbar__store"
      aria-haspopup="dialog"
      aria-label={
        store ? t("header.storeButton", { store: name }) : t("cart.selectStore")
      }
      onClick={openStoreChooser}
    >
      <Icon name="pin" className="store-picker__pin" />
      <span className="store-picker__name">
        <span className="store-picker__prefix">{t("header.pickupAt")} </span>
        {name}
      </span>
      <Icon name="chevronDown" size={16} className="store-picker__chev" />
    </button>
  );
}

function AccountMenu() {
  const { t } = useTranslation();
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const [lastPath, setLastPath] = useState(location.pathname);
  if (lastPath !== location.pathname) {
    setLastPath(location.pathname);
    setOpen(false);
  }

  if (!user) {
    return (
      <Link
        to="/connexion"
        className="on-green on-green--icon topbar__account"
        aria-label={t("nav.login")}
        title={t("nav.login")}
      >
        <Icon name="user" />
      </Link>
    );
  }

  return (
    <div className="menu topbar__account" ref={root}>
      <button
        type="button"
        className="on-green on-green--icon"
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={t("header.accountMenu", { name: user.first_name })}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="user" />
      </button>
      {open && (
        <div className="menu__list">
          <div className="menu__header">
            <strong>
              {user.first_name} {user.last_name}
            </strong>
            <span>{user.email}</span>
          </div>
          <Link to="/compte" className="menu__item">
            <Icon name="user" />
            {t("nav.account")}
          </Link>
          {user.role === "client" && (
            <Link to="/commandes" className="menu__item">
              <Icon name="box" />
              {t("orders.title")}
            </Link>
          )}
          {user.role === "admin" && (
            <Link to="/admin" className="menu__item">
              <Icon name="grid" />
              {t("nav.admin")}
            </Link>
          )}
          <button
            type="button"
            className="menu__item"
            onClick={() => void signOut().then(() => navigate("/"))}
          >
            <Icon name="logout" />
            {t("auth.account.logout")}
          </button>
        </div>
      )}
    </div>
  );
}

function CartButton() {
  const { t } = useTranslation();
  const cart = useCart();
  return (
    <button
      type="button"
      className="cart-button topbar__cart"
      aria-label={t("header.cartLabel", { count: cart.count })}
      onClick={cart.openDrawer}
    >
      <Icon name="cart" />
      <span className="cart-button__label">{t("header.cart")}</span>
      {cart.count > 0 && <span className="count-dot">{cart.count}</span>}
    </button>
  );
}

function SiteFooter() {
  const { t } = useTranslation();
  const { list } = useStores();
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="site-footer__grid">
          <div>
            <Logo tone="dark" />
            <p className="site-footer__about">{t("footer.about")}</p>
          </div>
          <nav aria-labelledby="footer-shop">
            <h2 id="footer-shop">{t("footer.shop")}</h2>
            <ul>
              <li>
                <Link to="/produits">{t("nav.catalog")}</Link>
              </li>
              <li>
                <Link to="/magasins">{t("nav.stores")}</Link>
              </li>
              <li>
                <Link to="/commandes">{t("orders.title")}</Link>
              </li>
              <li>
                <Link to="/compte">{t("nav.account")}</Link>
              </li>
            </ul>
          </nav>
          <div>
            <h2>{t("footer.stores")}</h2>
            <ul>
              {list.map((s) => (
                <li key={s.id}>
                  <Link to="/magasins">{shortStoreName(s.name)}</Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="site-footer__legal">
          <span>{t("footer.legal")}</span>
          <Link to="/confidentialite">{t("nav.privacy")}</Link>
        </div>
      </div>
    </footer>
  );
}

export function MainLayout() {
  const { t } = useTranslation();
  return (
    <div className="app">
      <a href="#contenu" className="skip-link">
        {t("nav.skip")}
      </a>
      <header className="site-header">
        <div className="container">
          <div className="topbar">
            <div className="topbar__logo">
              <Logo stacked />
            </div>
            <SearchBox />
            <StorePicker />
            <div className="topbar__lang">
              <LanguageSwitch />
            </div>
            <AccountMenu />
            <CartButton />
          </div>
        </div>
      </header>
      <main id="contenu" className="app__main" tabIndex={-1}>
        <Outlet />
      </main>
      <SiteFooter />
      <CartDrawer />
      <ChatWidget />
      <CookieNotice />
    </div>
  );
}
