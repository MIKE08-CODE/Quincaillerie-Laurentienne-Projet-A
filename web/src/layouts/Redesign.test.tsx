import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { clearGuestCart, guestCartSnapshot } from "../pages/cart/guestCart";
import { categories, mockApi, page, product, renderAt } from "../test/utils";

const stores = [
  {
    id: "s1",
    name: "Quincaillerie Laurentienne — Saint-Jérôme",
    address: "1200, boulevard du Curé-Labelle",
    phone: null,
    opening_hours: { mon: ["08:00", "21:00"] },
  },
];

afterEach(() => clearGuestCart());

describe("Refonte : session, panier et paiement", () => {
  it("ne restaure la session qu'une seule fois au démarrage", async () => {
    const fetchMock = mockApi((url) => {
      if (url.pathname.endsWith("/categories")) return { body: categories };
      if (url.pathname.endsWith("/products"))
        return { body: page([product()]) };
      if (url.pathname.endsWith("/stores")) return { body: stores };
      return undefined;
    });
    renderAt("/");
    await screen.findByText("Perceuse-visseuse sans fil 18 V");
    const refreshes = fetchMock.mock.calls.filter(([u]) =>
      String(u).endsWith("/auth/refresh"),
    );
    expect(refreshes).toHaveLength(1);
  });

  it("ajoute un produit depuis sa carte et ouvre le tiroir du panier", async () => {
    mockApi((url) => {
      if (url.pathname.endsWith("/categories")) return { body: categories };
      if (url.pathname.endsWith("/products"))
        return { body: page([product()]) };
      if (url.pathname.endsWith("/stores")) return { body: stores };
      return undefined;
    });
    renderAt("/produits");
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Ajouter Perceuse-visseuse sans fil 18 V au panier",
      }),
    );
    const drawer = await screen.findByRole("dialog", { name: "Votre panier" });
    expect(
      within(drawer).getAllByText("Perceuse-visseuse sans fil 18 V")[0],
    ).toBeInTheDocument();
    expect(within(drawer).getByText("Total estimé")).toBeInTheDocument();
    expect(guestCartSnapshot()).toMatchObject({
      store_id: "s1",
      items: [{ product_id: product().id, quantity: 1 }],
    });
    expect(
      screen.getByRole("button", { name: "Panier, 1 article" }),
    ).toBeInTheDocument();
  });

  it("invite le visiteur à se connecter avant de payer, avec retour au paiement", async () => {
    mockApi((url) =>
      url.pathname.endsWith("/stores") ? { body: stores } : undefined,
    );
    renderAt("/paiement");
    const link = await screen.findByRole("link", { name: "Se connecter" });
    expect(link).toHaveAttribute("href", "/connexion?retour=/paiement");
    await waitFor(() =>
      expect(
        screen.getByRole("heading", { name: "Connectez-vous pour payer" }),
      ).toBeInTheDocument(),
    );
  });

  it("choisit le magasin dans un panneau clair et confirme le changement", async () => {
    const twoStores = [
      ...stores,
      {
        id: "s2",
        name: "Quincaillerie Laurentienne — Mont-Tremblant",
        address: "640, rue de Saint-Jovite",
        phone: null,
        opening_hours: { mon: ["08:00", "21:00"] },
      },
    ];
    mockApi((url) => {
      if (url.pathname.endsWith("/categories")) return { body: categories };
      if (url.pathname.endsWith("/products"))
        return { body: page([product()]) };
      if (url.pathname.endsWith("/stores")) return { body: twoStores };
      return undefined;
    });
    renderAt("/");
    const opener = await screen.findByRole("button", {
      name: "Magasin : Saint-Jérôme. Changer de magasin",
    });
    await userEvent.click(opener);
    const dialog = await screen.findByRole("dialog", {
      name: "Choisir mon magasin",
    });
    // Adresse visible pour comparer, magasin actuel signalé.
    expect(
      within(dialog).getByText("640, rue de Saint-Jovite"),
    ).toBeInTheDocument();
    const current = within(dialog).getByRole("button", { current: true });
    expect(current).toHaveTextContent("Saint-Jérôme");
    expect(current).toHaveFocus();

    await userEvent.click(
      within(dialog).getByRole("button", { name: /Mont-Tremblant/ }),
    );
    expect(
      await screen.findByText(/Magasin choisi : Mont-Tremblant/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("dialog", { name: "Choisir mon magasin" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "Magasin : Mont-Tremblant. Changer de magasin",
      }),
    ).toHaveFocus();
    expect(guestCartSnapshot().store_id).toBe("s2");
  });
});
