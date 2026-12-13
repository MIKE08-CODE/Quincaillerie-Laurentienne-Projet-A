import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react-native";
import * as SecureStore from "expo-secure-store";

import App from "../../App";
import {
  bodyOf,
  categories,
  mockApi,
  page,
  product,
  type Handler,
} from "./testUtils";

jest.mock("expo-secure-store", () => ({
  isAvailableAsync: jest.fn(async () => true),
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: "this-device-only",
}));

const STORE = {
  id: "s1",
  name: "Quincaillerie Laurentienne — Saint-Jérôme",
  address: "1, rue Principale",
  phone: null,
  opening_hours: { mon: ["08:00", "21:00"] },
};

const USER = {
  id: "u1",
  email: "marie@example.com",
  first_name: "Marie",
  last_name: "Gagnon",
  language: "fr",
  role: "client",
  is_email_verified: true,
  marketing_opt_in: false,
};

function api(extra: Handler = () => undefined) {
  return mockApi((url, init) => {
    const custom = extra(url, init);
    if (custom) return custom;
    if (url.pathname.endsWith("/categories")) return { body: categories };
    if (url.pathname.endsWith("/stores")) return { body: [STORE] };
    if (url.pathname.endsWith("/products")) return { body: page([product()]) };
    if (url.pathname.endsWith("/products/p1"))
      return {
        body: {
          ...product(),
          description_fr: null,
          description_en: null,
          specs: {},
          images: [],
          availability: [
            { store_id: "s1", store_name: STORE.name, status: "in_stock" },
          ],
        },
      };
    if (url.pathname.endsWith("/availability")) return { body: [] };
    return undefined;
  });
}

const storage = new Map<string, string>();
beforeEach(() => {
  storage.clear();
  jest
    .mocked(SecureStore.getItemAsync)
    .mockImplementation(async (key: string) => storage.get(key) ?? null);
  jest
    .mocked(SecureStore.setItemAsync)
    .mockImplementation(async (key: string, value: string) => {
      storage.set(key, value);
    });
  jest
    .mocked(SecureStore.deleteItemAsync)
    .mockImplementation(async (key: string) => {
      storage.delete(key);
    });
});

async function openSignIn() {
  await render(<App />);
  await fireEvent.press(
    await screen.findByRole("button", { name: "Se connecter" }),
  );
  expect(await screen.findByText("Bon retour parmi nous")).toBeTruthy();
}

describe("connexion (A-AUTH-02)", () => {
  it("vérifie les champs avant tout envoi", async () => {
    const fetchMock = api();
    await openSignIn();
    const calls = fetchMock.mock.calls.length;
    const footer = screen
      .getAllByRole("button", { name: "Se connecter" })
      .at(-1)!;

    await fireEvent.press(footer);
    expect(screen.getAllByText("Ce champ est obligatoire.")).toHaveLength(2);

    await fireEvent.changeText(
      screen.getByLabelText("Courriel"),
      "marie@poste.local",
    );
    await fireEvent.press(footer);
    expect(
      screen.getByText("Le domaine de ce courriel n’est pas valide."),
    ).toBeTruthy();
    expect(fetchMock.mock.calls.length).toBe(calls);
  });

  it("connecte le client, fusionne le panier invité et garde le magasin choisi", async () => {
    storage.set("ql-store", "s1");
    let merged: unknown = null;
    const fetchMock = api((url, init) => {
      if (url.pathname.endsWith("/auth/login"))
        return { body: { access_token: "a", refresh_token: "r" } };
      if (url.pathname.endsWith("/auth/me")) return { body: USER };
      if (url.pathname.endsWith("/cart/merge")) {
        merged = {
          store_id: "s1",
          store_name: STORE.name,
          items: [
            {
              id: "line1",
              product_id: "p1",
              sku: "PERC-18V",
              name_fr: "Perceuse-visseuse 18 V",
              name_en: "18 V drill driver",
              main_image_url: null,
              unit_price_cents: 12999,
              quantity: 1,
              line_total_cents: 12999,
              is_available: true,
            },
          ],
          item_count: 1,
          subtotal_cents: 12999,
          has_unavailable_items: false,
          ignored_items: [],
        };
        return { body: merged };
      }
      if (url.pathname.endsWith("/cart") && init.method !== "PUT")
        return {
          body: merged ?? {
            store_id: "s1",
            store_name: STORE.name,
            items: [],
            item_count: 0,
            subtotal_cents: 0,
            has_unavailable_items: false,
          },
        };
      if (url.pathname.endsWith("/orders"))
        return { body: { items: [], total: 0, page: 1, size: 20 } };
      return undefined;
    });

    await render(<App />);
    // Panier invité : un article ajouté depuis la fiche produit.
    await fireEvent.press(
      (
        await screen.findAllByRole("button", {
          name: /^Perceuse-visseuse 18 V,/,
        })
      )[0]!,
    );
    await fireEvent.press(
      await screen.findByRole("button", {
        name: "Ajouter au panier : Perceuse-visseuse 18 V",
      }),
    );
    // La fiche cache les onglets : le message « Ajouté » propose le panier.
    expect(
      await screen.findByRole("button", { name: "Voir le panier" }),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Retour" }));
    expect(
      await screen.findByRole("tab", { name: "Panier, 1 article" }),
    ).toBeTruthy();

    await fireEvent.press(
      screen.getByRole("tab", { name: "Panier, 1 article" }),
    );
    await fireEvent.press(
      await screen.findByRole("button", { name: "Se connecter pour payer" }),
    );
    await fireEvent.changeText(
      screen.getByLabelText("Courriel"),
      "marie@example.com",
    );
    await fireEvent.changeText(
      screen.getByLabelText("Mot de passe"),
      "Trois pommes vertes",
    );
    await fireEvent.press(
      screen.getAllByRole("button", { name: "Se connecter" }).at(-1)!,
    );

    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(([u]) => String(u).endsWith("/cart/merge")),
      ).toBe(true),
    );
    const merge = fetchMock.mock.calls.find(([u]) =>
      String(u).endsWith("/cart/merge"),
    )!;
    expect(bodyOf(merge[1])).toEqual({
      store_id: "s1",
      items: [{ product_id: "p1", quantity: 1 }],
    });
    const login = fetchMock.mock.calls.find(([u]) =>
      String(u).endsWith("/auth/login"),
    )!;
    expect(bodyOf(login[1])).toMatchObject({ client: "native" });
    expect(
      await screen.findByRole("button", { name: "Passer au paiement" }),
    ).toBeTruthy();
    expect(screen.getByText("Saint-Jérôme")).toBeTruthy();
  });
});

describe("création de compte (A-AUTH-01, A-AUTH-03)", () => {
  it("refuse un mot de passe courant et exige le consentement, sans appeler l'API", async () => {
    const fetchMock = api();
    await openSignIn();
    await fireEvent.press(screen.getByRole("tab", { name: "Créer un compte" }));
    await fireEvent.changeText(screen.getByLabelText("Prénom"), "Marie");
    await fireEvent.changeText(
      screen.getByLabelText("Nom de famille"),
      "Gagnon",
    );
    await fireEvent.changeText(
      screen.getByLabelText("Courriel"),
      "marie@example.com",
    );
    await fireEvent.changeText(
      screen.getByLabelText("Mot de passe"),
      "000000000000",
    );
    const calls = fetchMock.mock.calls.length;
    await fireEvent.press(
      screen.getByRole("button", { name: "Créer mon compte" }),
    );

    expect(
      screen.getByText(
        "Ce mot de passe est trop courant et facile à deviner. Choisissez-en un autre.",
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "Vous devez accepter la politique de confidentialité pour créer un compte.",
      ),
    ).toBeTruthy();
    expect(fetchMock.mock.calls.length).toBe(calls);
  });

  it("envoie l'inscription complète puis invite à confirmer le courriel", async () => {
    const fetchMock = api((url) =>
      url.pathname.endsWith("/auth/register")
        ? { status: 202, body: { message: "ok" } }
        : undefined,
    );
    await openSignIn();
    await fireEvent.press(screen.getByRole("tab", { name: "Créer un compte" }));
    await fireEvent.changeText(screen.getByLabelText("Prénom"), " Marie ");
    await fireEvent.changeText(
      screen.getByLabelText("Nom de famille"),
      "Gagnon",
    );
    await fireEvent.changeText(
      screen.getByLabelText("Courriel"),
      "marie@example.com",
    );
    await fireEvent.changeText(
      screen.getByLabelText("Mot de passe"),
      "Trois pommes vertes au marché",
    );
    await fireEvent.press(
      screen.getByRole("checkbox", { name: /J’accepte la politique/ }),
    );
    await fireEvent.press(
      screen.getByRole("button", { name: "Créer mon compte" }),
    );

    expect(
      await screen.findByText("Vérifiez votre boîte de réception"),
    ).toBeTruthy();
    const call = fetchMock.mock.calls.find(([u]) =>
      String(u).endsWith("/auth/register"),
    )!;
    expect(bodyOf(call[1])).toEqual({
      email: "marie@example.com",
      password: "Trois pommes vertes au marché",
      first_name: "Marie",
      last_name: "Gagnon",
      language: "fr",
      accept_privacy_policy: true,
      marketing_opt_in: false,
    });
  });
});

describe("panier invité (A-ORD-01)", () => {
  it("plafonne la quantité d'un article à 20, comme l'API", async () => {
    api();
    await render(<App />);
    await fireEvent.press(
      (
        await screen.findAllByRole("button", {
          name: /^Perceuse-visseuse 18 V,/,
        })
      )[0]!,
    );
    const add = await screen.findByRole("button", {
      name: "Ajouter au panier : Perceuse-visseuse 18 V",
    });
    for (let i = 0; i < 21; i++) {
      await fireEvent.press(add);
    }
    expect(
      await screen.findByText("Quantité maximale atteinte pour cet article."),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Retour" }));
    await fireEvent.press(
      await screen.findByRole("tab", { name: "Panier, 20 articles" }),
    );
    const card = await screen.findByLabelText("Quantité : 20");
    expect(
      within(card).getByRole("button", {
        name: "Augmenter la quantité de Perceuse-visseuse 18 V",
      }),
    ).toBeDisabled();
  });
});

describe("code QR hors ligne (A-PCK-01)", () => {
  it("affiche le dernier code chargé quand l'API est injoignable", async () => {
    storage.set("ql-customer-refresh", "r");
    storage.set(
      "ql-last-pickup",
      JSON.stringify({
        order_id: "o1",
        qr_payload: "jeton-signe",
        expires_at: new Date(Date.now() + 86_400_000).toISOString(),
        ownerId: "u1",
        number: "QL-2CA88C8B",
        storeName: "Saint-Jérôme",
        lastName: "Gagnon",
        itemCount: 3,
      }),
    );
    globalThis.fetch = jest.fn(async () => {
      throw new TypeError("Network request failed");
    }) as unknown as typeof fetch;

    await render(<App />);
    await fireEvent.press(
      await screen.findByRole("button", { name: /Commande QL-2CA88C8B/ }),
    );
    expect(await screen.findByText("QL-2CA88C8B")).toBeTruthy();
    expect(screen.getByText("Disponible hors ligne")).toBeTruthy();
    expect(screen.getByText("GAGNON · 3 articles")).toBeTruthy();
  });
});

describe("parcours de connexion : personne ne se perd", () => {
  it("n'offre pas « Plus tard » mais une flèche Retour, et explique pourquoi se connecter", async () => {
    api();
    await render(<App />);
    await fireEvent.press(
      await screen.findByRole("tab", { name: "Commandes" }),
    );
    await fireEvent.press(
      await screen.findByRole("button", { name: "Se connecter" }),
    );
    expect(
      await screen.findByText(
        "Vos commandes et vos codes de cueillette vous attendent.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText("Plus tard")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Retour" }));
    expect(await screen.findByText("Suivez vos commandes")).toBeTruthy();
  });

  it("propose de se connecter avec un courriel déjà inscrit, en le gardant", async () => {
    api((url) =>
      url.pathname.endsWith("/auth/register")
        ? {
            status: 409,
            body: { detail: { code: "email_already_registered" } },
          }
        : undefined,
    );
    await openSignIn();
    await fireEvent.press(screen.getByRole("tab", { name: "Créer un compte" }));
    await fireEvent.changeText(screen.getByLabelText("Prénom"), "Marie");
    await fireEvent.changeText(
      screen.getByLabelText("Nom de famille"),
      "Gagnon",
    );
    await fireEvent.changeText(
      screen.getByLabelText("Courriel"),
      "marie@example.com",
    );
    await fireEvent.changeText(
      screen.getByLabelText("Mot de passe"),
      "Trois pommes vertes au marché",
    );
    await fireEvent.press(
      screen.getByRole("checkbox", { name: /J’accepte la politique/ }),
    );
    await fireEvent.press(
      screen.getByRole("button", { name: "Créer mon compte" }),
    );
    await fireEvent.press(
      await screen.findByRole("button", {
        name: "Se connecter avec ce courriel",
      }),
    );
    expect(await screen.findByText("Bon retour parmi nous")).toBeTruthy();
    expect(screen.getByLabelText("Courriel").props.value).toBe(
      "marie@example.com",
    );
  });

  it("au code MFA, Retour ramène au formulaire; six chiffres valident seuls", async () => {
    const fetchMock = api((url) => {
      if (url.pathname.endsWith("/auth/login"))
        return { body: { mfa_required: true, mfa_token: "m" } };
      if (url.pathname.endsWith("/auth/mfa/verify"))
        return { body: { access_token: "a", refresh_token: "r" } };
      if (url.pathname.endsWith("/auth/me")) return { body: USER };
      if (url.pathname.endsWith("/orders"))
        return { body: { items: [], total: 0, page: 1, size: 20 } };
      if (url.pathname.endsWith("/cart"))
        return {
          body: {
            store_id: null,
            store_name: null,
            items: [],
            item_count: 0,
            subtotal_cents: 0,
            has_unavailable_items: false,
          },
        };
      return undefined;
    });
    await openSignIn();
    const signIn = async () => {
      await fireEvent.changeText(
        screen.getByLabelText("Courriel"),
        "marie@example.com",
      );
      await fireEvent.changeText(
        screen.getByLabelText("Mot de passe"),
        "Trois pommes vertes",
      );
      await fireEvent.press(
        screen.getAllByRole("button", { name: "Se connecter" }).at(-1)!,
      );
      expect(
        await screen.findByText("Vérification en deux étapes"),
      ).toBeTruthy();
    };
    await signIn();
    await fireEvent.press(
      screen.getByRole("button", { name: "Revenir à la connexion" }),
    );
    expect(await screen.findByText("Bon retour parmi nous")).toBeTruthy();

    await signIn();
    await fireEvent.changeText(
      screen.getByLabelText("Code de vérification"),
      "123456",
    );
    expect(await screen.findByText("Bienvenue, Marie!")).toBeTruthy();
    const verify = fetchMock.mock.calls.find(([u]) =>
      String(u).endsWith("/auth/mfa/verify"),
    )!;
    expect(bodyOf(verify[1])).toEqual({
      mfa_token: "m",
      code: "123456",
      client: "native",
    });
  });
});
