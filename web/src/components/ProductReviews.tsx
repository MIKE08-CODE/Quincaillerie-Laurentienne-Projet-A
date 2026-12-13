import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";

import { ApiError } from "../api/client";
import { reviewApi } from "../api/l3";
import { useAuth } from "../auth/AuthContext";
import { useApi } from "../hooks/useApi";
import { currentLanguage } from "../i18n";
import { ProductGrid } from "./ProductCard";
import { TextField } from "./Field";

function Stars({ rating }: { rating: number }) {
  const { t } = useTranslation();
  const full = Math.round(rating);
  return (
    <span
      className="review-stars"
      role="img"
      aria-label={t("reviews.ratingLabel", { rating })}
    >
      {"★".repeat(full)}
      {"☆".repeat(5 - full)}
    </span>
  );
}

function ReviewForm({
  token,
  productId,
}: {
  token: string;
  productId: string;
}) {
  const { t } = useTranslation();
  const [rating, setRating] = useState(5);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    reviewApi
      .submit(token, productId, {
        rating,
        title,
        body,
        language: currentLanguage(),
      })
      .then(
        () => {
          setSent(true);
          setError(null);
        },
        (reason: unknown) => {
          const code = reason instanceof ApiError ? reason.code : "unknown";
          setError(
            t(`reviews.errors.${code}`, { defaultValue: t("state.error") }),
          );
        },
      );
  };

  if (sent)
    return (
      <p className="notice notice--ok" role="status">
        {t("reviews.pending")}
      </p>
    );
  return (
    <form className="stack" onSubmit={submit}>
      <h3>{t("reviews.write")}</h3>
      <label className="field">
        <span className="field__label">{t("reviews.rating")}</span>
        <select
          className="input"
          value={rating}
          onChange={(e) => setRating(Number(e.target.value))}
        >
          {[5, 4, 3, 2, 1].map((value) => (
            <option key={value} value={value}>
              {"★".repeat(value)}
            </option>
          ))}
        </select>
      </label>
      <TextField
        label={t("reviews.reviewTitle")}
        value={title}
        minLength={3}
        maxLength={120}
        required
        onChange={(e) => setTitle(e.target.value)}
      />
      <label className="field">
        <span className="field__label">{t("reviews.body")}</span>
        <textarea
          className="input"
          rows={4}
          minLength={10}
          maxLength={2000}
          required
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
      </label>
      {error && (
        <p className="notice notice--error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="button">
        {t("reviews.submit")}
      </button>
    </form>
  );
}

/** Avis publiés (A-CAT-05) et « souvent achetés ensemble » (A-CAT-06) sous la fiche produit. */
export function ProductReviews({ productId }: { productId: string }) {
  const { t } = useTranslation();
  const { token, user } = useAuth();
  const reviews = useApi(
    (s) => reviewApi.forProduct(productId, 1, s),
    [productId],
  );
  const related = useApi((s) => reviewApi.related(productId, s), [productId]);

  return (
    <>
      {related.status === "success" && related.data.length > 0 && (
        <section className="section-gap" aria-labelledby="related-title">
          <h2 id="related-title">{t("reviews.related")}</h2>
          <ProductGrid products={related.data} columns={4} />
        </section>
      )}
      <section
        className="panel panel--pad stack section-gap"
        aria-labelledby="reviews-title"
      >
        <h2 id="reviews-title">{t("reviews.title")}</h2>
        {reviews.status === "success" &&
          (reviews.data.review_count === 0 ? (
            <p className="section-text">{t("reviews.none")}</p>
          ) : (
            <>
              <p>
                <Stars rating={reviews.data.average_rating ?? 0} />{" "}
                {t("reviews.average", {
                  rating: reviews.data.average_rating,
                  count: reviews.data.review_count,
                })}
              </p>
              <ul className="review-list">
                {reviews.data.items.map((review) => (
                  <li key={review.id} className="review">
                    <p className="review__head">
                      <Stars rating={review.rating} />{" "}
                      <strong>{review.title}</strong> · {review.author}
                    </p>
                    {/* Texte brut : React échappe tout HTML (A-CAT-05). */}
                    <p className="review__body">{review.body}</p>
                  </li>
                ))}
              </ul>
            </>
          ))}
        {token && user?.role === "client" ? (
          <ReviewForm token={token} productId={productId} />
        ) : (
          <p className="small-muted">{t("reviews.onlyBuyers")}</p>
        )}
      </section>
    </>
  );
}
