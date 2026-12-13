import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import * as SecureStore from "expo-secure-store";

import App from "../../App";
import { categories, mockApi, page, product } from "./testUtils";

jest.mock("expo-secure-store", () => ({
  isAvailableAsync: jest.fn(async () => true),
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: "this-device-only",
}));

beforeEach(() => {
  mockApi((url) => {
    if (url.pathname.endsWith("/categories")) return { body: categories };
    if (url.pathname.endsWith("/stores")) return { body: [] };
    if (url.pathname.endsWith("/products")) return { body: page([product()]) };
    if (url.pathname.endsWith("/products/p1"))
      return {
        body: {
          ...product(),
          description_fr: "Moteur sans balais.",
          description_en: "Brushless motor.",
          specs: { tension_v: 18 },
          images: [],
          availability: [
            {
              store_id: "s1",
              store_name: "QL — Saint-Jérôme",
              status: "low_stock",
            },
          ],
        },
      };
    if (url.pathname.endsWith("/availability")) return { body: [] };
    return undefined;
  });
});

function savedLanguage(value: string | null) {
  jest
    .mocked(SecureStore.getItemAsync)
    .mockImplementation(async (key: string) =>
      key === "ql-language" ? value : null,
    );
}

it("restaure la langue enregistrée, bascule FR/EN depuis l'accueil et mémorise le choix", async () => {
  savedLanguage("en");
  const first = await render(<App />);
  expect(await screen.findByText("All products")).toBeTruthy();
  expect(screen.getByText("Tools")).toBeTruthy();

  await fireEvent.press(
    screen.getByRole("button", { name: "Passer en français" }),
  );
  expect(await screen.findByText("Tous les produits")).toBeTruthy();
  expect(screen.getByText("Outils")).toBeTruthy();
  await waitFor(() =>
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith(
      "ql-language",
      "fr",
      expect.anything(),
    ),
  );
  await first.unmount();

  savedLanguage("fr");
  await render(<App />);
  expect(await screen.findByText("Tous les produits")).toBeTruthy();
  expect(screen.getByRole("tab", { name: "Accueil" })).toBeTruthy();
});

it("affiche les produits de saison et ouvre la fiche d'un produit", async () => {
  savedLanguage("fr");
  await render(<App />);
  await fireEvent.press(
    (
      await screen.findAllByRole("button", { name: /^Perceuse-visseuse 18 V,/ })
    )[0]!,
  );
  expect(await screen.findByText("Disponibilité en magasin")).toBeTruthy();
  expect(screen.getByText("Tension (V)")).toBeTruthy();
  expect(screen.getByText("Saint-Jérôme")).toBeTruthy();
  expect(screen.getByText("Stock faible")).toBeTruthy();
});

it("ajoute au panier directement depuis une carte de l'accueil", async () => {
  savedLanguage("fr");
  await render(<App />);
  await fireEvent.press(
    (
      await screen.findAllByRole("button", {
        name: "Ajouter au panier : Perceuse-visseuse 18 V",
      })
    )[0]!,
  );
  expect(
    await screen.findByRole("tab", { name: "Panier, 1 article" }),
  ).toBeTruthy();
  expect(screen.getByRole("button", { name: "Voir le panier" })).toBeTruthy();
});
