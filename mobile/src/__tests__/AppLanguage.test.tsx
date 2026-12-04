import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import * as SecureStore from "expo-secure-store";
import { Text as MockText } from "react-native";

import App from "../../App";
import type { Language } from "../i18n";

jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
}));
jest.mock("../screens/CustomerApp", () => ({
  CustomerApp: ({ lang }: { lang: Language }) => (
    <MockText>{lang === "en" ? "Cart" : "Panier"}</MockText>
  ),
}));

it("restaure la langue, réactualise l'écran et enregistre le dernier choix", async () => {
  jest.mocked(SecureStore.getItemAsync).mockResolvedValue("en");
  const first = await render(<App />);
  expect(await screen.findByText("Cart")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Français" }));
  expect(await screen.findByText("Panier")).toBeTruthy();
  await waitFor(() =>
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith("ql-language", "fr"),
  );
  await first.unmount();
  jest.mocked(SecureStore.getItemAsync).mockResolvedValue("fr");
  await render(<App />);
  expect(await screen.findByText("Panier")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "English" }));
  expect(await screen.findByText("Cart")).toBeTruthy();
});
