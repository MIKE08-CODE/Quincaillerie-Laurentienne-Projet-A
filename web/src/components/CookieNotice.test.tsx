import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";

import i18n from "../i18n";
import { COOKIE_NOTICE_KEY, CookieNotice } from "./CookieNotice";

function show() {
  return render(
    <MemoryRouter>
      <CookieNotice />
    </MemoryRouter>,
  );
}

describe("CookieNotice (A-PRV-04)", () => {
  beforeEach(async () => {
    window.localStorage.clear();
    await i18n.changeLanguage("fr");
  });

  it("informe sur le seul témoin essentiel et renvoie à la politique", () => {
    show();
    const region = screen.getByRole("region", { name: "Avis sur les témoins" });
    expect(region).toHaveTextContent("témoin essentiel");
    expect(
      screen.getByRole("link", { name: /politique de confidentialité/i }),
    ).toHaveAttribute("href", "/confidentialite");
  });

  it("disparaît après lecture et ne revient pas", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "J'ai compris" }));
    expect(
      screen.queryByRole("region", { name: "Avis sur les témoins" }),
    ).toBeNull();
    expect(window.localStorage.getItem(COOKIE_NOTICE_KEY)).toBe("1");
    show();
    expect(
      screen.queryByRole("region", { name: "Avis sur les témoins" }),
    ).toBeNull();
  });

  it("existe en anglais", async () => {
    await i18n.changeLanguage("en");
    show();
    expect(
      screen.getByRole("region", { name: "Cookie notice" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Got it" })).toBeInTheDocument();
  });
});
