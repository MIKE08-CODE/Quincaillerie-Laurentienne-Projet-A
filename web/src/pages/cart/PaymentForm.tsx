import {
  CardElement,
  Elements,
  useElements,
  useStripe,
} from "@stripe/react-stripe-js";
import { loadStripe } from "@stripe/stripe-js/pure";
import { type FormEvent, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import type { Checkout } from "../../api/cart";
import { Icon } from "../../components/Icon";
import { currentLanguage } from "../../i18n";
import { formatPrice } from "../../i18n/format";

/** Style du champ carte de Stripe, aligné sur les champs du site. */
const CARD_STYLE = {
  base: {
    color: "#16191A",
    fontSize: "16px",
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
    "::placeholder": { color: "#8D9490" },
  },
  invalid: { color: "#A12A2A", iconColor: "#A12A2A" },
};

function CardPayment({ checkout }: { checkout: Checkout }) {
  const { t } = useTranslation();
  const stripe = useStripe();
  const elements = useElements();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [focused, setFocused] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const card = elements?.getElement(CardElement);
    if (!stripe || !card || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const result = await stripe.confirmCardPayment(checkout.client_secret, {
        payment_method: { card },
      });
      if (result.error) {
        setFailed(true);
      } else {
        navigate(`/commandes/${checkout.order_id}`, { replace: true });
      }
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="payment-form" onSubmit={(event) => void submit(event)}>
      <div className="field">
        <span className="field__label">{t("checkout.cardLabel")}</span>
        <div className={`card-field${focused ? " is-focused" : ""}`}>
          <CardElement
            options={{ style: CARD_STYLE, hidePostalCode: false }}
            onChange={(event) => setReady(event.complete)}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
          />
        </div>
        <span className="field__hint">{t("checkout.testMode")}</span>
      </div>
      {failed && (
        <div className="notice notice--error" role="alert">
          <Icon name="alert" />
          <p>{t("cart.paymentError")}</p>
        </div>
      )}
      <div>
        <button
          type="submit"
          className="button button--lg"
          disabled={!stripe || !ready || busy}
        >
          {busy && (
            <span className="spinner spinner--light" aria-hidden="true" />
          )}
          {t("checkout.pay", {
            total: formatPrice(checkout.total_cents, currentLanguage()),
          })}
        </button>
      </div>
    </form>
  );
}

export function PaymentForm({ checkout }: { checkout: Checkout }) {
  const { t, i18n } = useTranslation();
  const valid = checkout.publishable_key.startsWith("pk_test_");
  const stripe = useMemo(
    () => (valid ? loadStripe(checkout.publishable_key) : null),
    [checkout.publishable_key, valid],
  );

  if (!valid)
    return (
      <div className="notice notice--error" role="alert">
        <Icon name="alert" />
        <p>{t("cart.paymentError")}</p>
      </div>
    );
  return (
    <Elements
      stripe={stripe}
      options={{ locale: i18n.language.startsWith("en") ? "en" : "fr" }}
    >
      <CardPayment checkout={checkout} />
    </Elements>
  );
}
