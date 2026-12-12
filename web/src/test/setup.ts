import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach } from "vitest";

import i18n from "../i18n";

// jsdom n'implémente pas le défilement : on le neutralise pour les changements de page.
window.scrollTo = () => undefined;

beforeEach(async () => {
  await i18n.changeLanguage("fr");
});

afterEach(() => {
  cleanup();
});
