import { useState } from "react";

/** Image locale affichée quand un produit n'a pas d'image ou que l'image ne se charge pas. */
export const PLACEHOLDER_IMAGE = "/produit-sans-image.svg";

/**
 * Image d'un produit, avec une image de remplacement locale si elle manque ou ne se charge pas.
 *
 * L'état `failed` passe à vrai sur l'événement `onError` du navigateur. L'image de remplacement est
 * décorative (`alt=""`), marquée `data-placeholder="true"` pour les tests, et servie par le site
 * lui-même (compatible avec la CSP `img-src 'self'`).
 *
 * @param src    URL de l'image, ou `null`/`undefined` si le produit n'en a pas.
 * @param alt    Texte de remplacement de la vraie image.
 * @param width  Largeur réservée, en pixels (évite que la page « saute » au chargement).
 * @param height Hauteur réservée, en pixels.
 * @param lazy   `true` : chargement différé (`loading="lazy"`), utile dans les grilles.
 */
export function ProductImage({
  src,
  alt,
  width,
  height,
  lazy = false,
}: {
  src: string | null | undefined;
  alt: string;
  width: number;
  height: number;
  lazy?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const usePlaceholder = !src || failed;
  return (
    <img
      src={usePlaceholder ? PLACEHOLDER_IMAGE : src}
      alt={usePlaceholder ? "" : alt}
      data-placeholder={usePlaceholder ? "true" : undefined}
      loading={lazy ? "lazy" : undefined}
      width={width}
      height={height}
      onError={() => setFailed(true)}
    />
  );
}
