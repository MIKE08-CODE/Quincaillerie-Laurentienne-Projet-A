import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { type ModerationReview, reviewApi } from "../../api/l3";
import type { Page } from "../../api/orders";
import { Pagination } from "../../components/Pagination";
import { ApiError } from "../../api/client";
import { Empty, ErrorMessage, Loading } from "../../components/StatusMessage";
import { AdminGate } from "./AdminGate";

function Moderation({ token }: { token: string }) {
  const { t } = useTranslation();
  const [status, setStatus] = useState("pending");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Page<ModerationReview> | null>(null);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(() => {
    reviewApi
      .queue(token, status, page)
      .then((result) => {
        setData(result);
        setError(null);
      })
      .catch(setError);
  }, [token, status, page]);
  useEffect(load, [load]);

  const decide = (id: string, approve: boolean) =>
    reviewApi.moderate(token, id, approve).then(load, setError);

  return (
    <>
      <header className="admin-band">
        <div className="admin-band__inner">
          <div>
            <h1>{t("reviews.moderation")}</h1>
            <p>{t("reviews.moderationLead")}</p>
          </div>
        </div>
      </header>
      <div className="admin-content">
        <section className="panel panel--pad stack">
          <div
            className="segmented"
            role="group"
            aria-label={t("reviews.status")}
          >
            {(["pending", "approved", "rejected"] as const).map((key) => (
              <button
                key={key}
                type="button"
                className={`segmented__item${status === key ? " is-active" : ""}`}
                aria-pressed={status === key}
                onClick={() => {
                  setPage(1);
                  setStatus(key);
                }}
              >
                {t(`reviews.states.${key}`)}
              </button>
            ))}
          </div>
          {error ? (
            <ErrorMessage
              error={
                error instanceof ApiError
                  ? error
                  : new ApiError(0, "unknown", "")
              }
            />
          ) : null}
          {!data ? (
            <Loading />
          ) : data.items.length === 0 ? (
            <Empty icon="check" message={t("reviews.queueEmpty")} />
          ) : (
            <ul className="review-list">
              {data.items.map((review) => (
                <li key={review.id} className="review">
                  <p className="review__head">
                    <span
                      aria-label={t("reviews.ratingLabel", {
                        rating: review.rating,
                      })}
                    >
                      {"★".repeat(review.rating)}
                      {"☆".repeat(5 - review.rating)}
                    </span>{" "}
                    <strong>{review.title}</strong> · {review.sku} ·{" "}
                    {review.author}
                  </p>
                  {/* Texte brut : React échappe tout HTML (A-CAT-05). */}
                  <p className="review__body">{review.body}</p>
                  {review.status === "pending" && (
                    <div className="actions">
                      <button
                        type="button"
                        className="button"
                        onClick={() => decide(review.id, true)}
                      >
                        {t("reviews.approve")}
                      </button>
                      <button
                        type="button"
                        className="button button--ghost"
                        onClick={() => decide(review.id, false)}
                      >
                        {t("reviews.reject")}
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          {data && (
            <Pagination
              page={page}
              size={20}
              total={data.total}
              onChange={setPage}
            />
          )}
        </section>
      </div>
    </>
  );
}

/** Modération des avis avant publication (A-CAT-05). */
export function AdminReviewsPage() {
  return <AdminGate>{({ token }) => <Moderation token={token} />}</AdminGate>;
}
