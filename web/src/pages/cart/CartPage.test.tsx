import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";

import { mockApi, renderAt } from "../../test/utils";
import { clearGuestCart, saveGuestCart } from "./guestCart";

vi.mock("./PaymentForm", () => ({
  PaymentForm: () => <div data-testid="stripe-form" />,
}));

const customer = {
  id: "u1",
  role: "client",
  first_name: "Marie",
  last_name: "Tremblay",
  email: "marie@example.com",
  is_email_verified: true,
  language: "fr",
};
const pricedCart = {
  store_id: "s1",
  subtotal_cents: 10000,
  has_unavailable_items: false,
  items: [
    {
      id: "line1",
      product_id: "p1",
      name_fr: "Marteau",
      name_en: "Hammer",
      quantity: 1,
      line_total_cents: 10000,
      unavailable_reason: null,
    },
  ],
};

afterEach(() => {
  clearGuestCart();
  vi.unstubAllGlobals();
});

it("fusionne le panier invité et utilise les taxes et l'identifiant de tentative du checkout", async () => {
  saveGuestCart({
    store_id: "s1",
    items: [
      {
        product_id: "p1",
        quantity: 1,
        name_fr: "Marteau",
        name_en: "Hammer",
        unit_price_cents: 9900,
      },
    ],
  });
  const auth = { access_token: "jeton-test", expires_in: 900 };
  const fetchMock = mockApi((url) => {
    switch (url.pathname) {
      case "/api/v1/auth/refresh":
        return { body: auth };
      case "/api/v1/auth/me":
        return { body: customer };
      case "/api/v1/stores":
        return {
          body: [
            {
              id: "s1",
              name: "Saint-Jérôme",
              address: "1200, boulevard du Curé-Labelle",
              phone: null,
              opening_hours: {},
            },
          ],
        };
      case "/api/v1/cart":
        return { body: pricedCart };
      case "/api/v1/cart/merge":
        return { body: { ...pricedCart, ignored_items: [] } };
      case "/api/v1/checkout":
        return {
          body: {
            order_id: "o1",
            subtotal_cents: 10000,
            discount_cents: 1000,
            gst_cents: 450,
            qst_cents: 898,
            total_cents: 10348,
          },
        };
    }
  });
  const user = userEvent.setup();
  renderAt("/paiement");

  const button = await screen.findByRole("button", {
    name: /calculer le total/i,
  });
  await waitFor(() => expect(button).toBeEnabled());
  await user.click(button);
  expect(await screen.findByTestId("stripe-form")).toBeInTheDocument();
  expect(screen.getByText("TPS (5 %)")).toBeInTheDocument();
  expect(screen.getByText("TVQ (9,975 %)")).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: "Suivre la commande" }),
  ).toHaveAttribute("href", "/commandes/o1");

  const calls = fetchMock.mock.calls as unknown as [string, RequestInit][];
  const merge = calls.find(([url]) => url.endsWith("/cart/merge"))?.[1];
  expect(JSON.parse(String(merge?.body))).toEqual({
    store_id: "s1",
    items: [{ product_id: "p1", quantity: 1 }],
  });

  const checkout = calls.find(([url]) => url.endsWith("/checkout"))?.[1];
  expect(checkout?.body).toBeUndefined();
  expect(checkout?.headers).toMatchObject({
    Authorization: "Bearer jeton-test",
    "Idempotency-Key": expect.stringMatching(/^[a-f0-9-]{36}$/),
  });
});
