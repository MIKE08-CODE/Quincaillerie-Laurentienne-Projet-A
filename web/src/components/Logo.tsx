import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

/**
 * Symbole officiel (maquette/logo/ql-symbole-vert.svg) : équerre « L » et sommet des Laurentides.
 * `tone="light"` sur fond vert (symbole blanc), `tone="dark"` sur fond clair (symbole vert).
 */
export function LogoMark({
  tone = "light",
  className = "brand__mark",
}: {
  tone?: "light" | "dark";
  className?: string;
}) {
  const fill = tone === "light" ? "#FFFFFF" : "#1E4D3B";
  const ridge = tone === "light" ? "#1E4D3B" : "#FFFFFF";
  return (
    <svg
      viewBox="6 6 52 52"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <path d="M8 8h11v37h37v11H8z" fill={fill} />
      <path d="M24 41 37 17 51 41z" fill={fill} />
      <path
        d="M31 29.5l3 2.5 3-4 3 4 3-2.5"
        fill="none"
        stroke={ridge}
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Logo cliquable vers l'accueil. `stacked` : nom sur deux lignes, comme dans l'en-tête des maquettes. */
export function Logo({
  tone = "light",
  stacked = false,
  to = "/",
}: {
  tone?: "light" | "dark";
  stacked?: boolean;
  to?: string;
}) {
  const { t } = useTranslation();
  return (
    <Link to={to} className="brand" aria-label={t("brandHome")}>
      <LogoMark tone={tone} />
      {stacked ? (
        <span className="brand__name" aria-hidden="true">
          <span>Quincaillerie</span>
          <span>Laurentienne</span>
        </span>
      ) : (
        <span className="brand__name brand__name--line" aria-hidden="true">
          {t("brand")}
        </span>
      )}
    </Link>
  );
}
