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

function CardPayment({ checkout }: { checkout: Checkout }) {
  const { t } = useTranslation();
  const stripe = useStripe();
  const elements = useElements();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);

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
    <form onSubmit={(event) => void submit(event)}>
      <CardElement onChange={(event) => setReady(event.complete)} />
      {failed && <p role="alert">{t("cart.paymentError")}</p>}
      <button
        type="submit"
        className="button"
        disabled={!stripe || !ready || busy}
      >
        {t("cart.pay")}
      </button>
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

  if (!valid) return <p role="alert">{t("cart.paymentError")}</p>;
  return (
    <Elements
      stripe={stripe}
      options={{ locale: i18n.language.startsWith("en") ? "en" : "fr" }}
    >
      <CardPayment checkout={checkout} />
    </Elements>
  );
}
