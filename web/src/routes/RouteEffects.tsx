import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router-dom";

/** Titre de l'onglet par adresse (les pages au titre dynamique le précisent avec usePageTitle). */
const TITLES: [RegExp, string][] = [
  [/^\/$/, "home.title"],
  [/^\/produits\/?$/, "nav.catalog"],
  [/^\/recherche\/?$/, "search.eyebrow"],
  [/^\/magasins\/?$/, "stores.title"],
  [/^\/panier\/?$/, "cart.title"],
  [/^\/paiement\/?$/, "checkout.title"],
  [/^\/commandes\/?$/, "orders.title"],
  [/^\/commandes\/.+/, "orders.detailTitle"],
  [/^\/compte\/mfa\/?$/, "mfa.title"],
  [/^\/compte\/?$/, "nav.account"],
  [/^\/confidentialite\/?$/, "privacy.title"],
  [/^\/connexion\/?$/, "nav.login"],
  [/^\/inscription\/?$/, "auth.register.title"],
  [/^\/mot-de-passe-oublie\/?$/, "auth.forgot.title"],
  [/^\/reinitialiser-mot-de-passe\/?$/, "auth.reset.title"],
  [/^\/verifier-courriel\/?$/, "auth.verify.title"],
  [/^\/admin\/?$/, "admin.dashboard.title"],
  [/^\/admin\/produits\/?$/, "admin.title"],
];

export function setDocumentTitle(title: string | null, brand: string) {
  document.title = title ? `${title} · ${brand}` : brand;
}

/** Titre précis d'une page (nom du produit, numéro de commande…). */
export function usePageTitle(title: string | null | undefined) {
  const { t } = useTranslation();
  const brand = t("brand");
  useEffect(() => {
    if (title) setDocumentTitle(title, brand);
  }, [title, brand]);
}

/**
 * À chaque changement de page :
 * - titre de l'onglet mis à jour (historique, favoris, lecteurs d'écran);
 * - retour en haut de la page (sauf ancre « #… » et retour arrière, que le navigateur gère);
 * - focus placé sur le contenu principal et nom de la page annoncé aux lecteurs d'écran,
 *   comme lors d'un vrai chargement de page.
 * Un simple changement de filtre (même adresse, autres paramètres) ne déplace rien.
 */
export function RouteEffects() {
  const { t, i18n } = useTranslation();
  const { pathname, hash } = useLocation();
  const first = useRef(true);
  const [announce, setAnnounce] = useState("");

  useEffect(() => {
    const match = TITLES.find(([pattern]) => pattern.test(pathname));
    setDocumentTitle(match ? t(match[1]) : t("notFound.title"), t("brand"));
  }, [pathname, t, i18n.language]);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (!hash && typeof window.scrollTo === "function") {
      try {
        window.scrollTo({ top: 0, left: 0 });
      } catch {
        // environnement sans défilement (tests)
      }
    }
    const main = document.getElementById("contenu");
    if (main && !main.contains(document.activeElement)) {
      main.focus({ preventScroll: true });
    }
    // Laisse aux pages le temps de préciser leur titre avant de l'annoncer.
    const timer = window.setTimeout(() => setAnnounce(document.title), 300);
    return () => window.clearTimeout(timer);
  }, [pathname, hash]);

  return (
    <div className="visually-hidden" role="status" aria-live="polite">
      {announce}
    </div>
  );
}
