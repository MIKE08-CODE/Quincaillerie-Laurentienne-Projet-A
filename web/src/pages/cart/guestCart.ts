import { useSyncExternalStore } from "react";

export interface GuestItem {
  product_id: string;
  name_fr: string;
  name_en: string;
  unit_price_cents: number;
  quantity: number;
}

export interface GuestCart {
  store_id: string | null;
  items: GuestItem[];
}

const STORAGE = "ql.guestCart";
const CHANGE = "ql-guest-cart";
const EMPTY: GuestCart = { store_id: null, items: [] };
let fallback = "";

function read(): string {
  try {
    return localStorage.getItem(STORAGE) ?? fallback;
  } catch {
    return fallback;
  }
}

function parse(raw: string): GuestCart {
  try {
    if (!raw) return EMPTY;
    const value = JSON.parse(raw) as GuestCart | null;
    return value && Array.isArray(value.items) ? value : EMPTY;
  } catch {
    return EMPTY;
  }
}

function subscribe(listener: () => void) {
  window.addEventListener(CHANGE, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(CHANGE, listener);
    window.removeEventListener("storage", listener);
  };
}

export function guestCartSnapshot(): GuestCart {
  return parse(read());
}

export function useGuestCart(): GuestCart {
  return parse(useSyncExternalStore(subscribe, read, () => ""));
}

export function saveGuestCart(cart: GuestCart) {
  fallback = JSON.stringify(cart);
  try {
    localStorage.setItem(STORAGE, fallback);
  } catch {
    // Le panier reste disponible en mémoire si le stockage du navigateur est bloqué.
  }
  window.dispatchEvent(new Event(CHANGE));
}

export function clearGuestCart() {
  saveGuestCart(EMPTY);
}
