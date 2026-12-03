import { randomUUID } from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { initStripe, useStripe } from "@stripe/stripe-react-native";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Button,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import QRCode from "react-native-qrcode-svg";

import type { ProductSummary } from "../api/catalog";
import { getJson, ApiError } from "../api/client";
import {
  commerce,
  type Cart,
  type Checkout,
  type Order,
  type OrderSummary,
  type Pickup,
} from "../api/commerce";
import { nativeSession, type Customer } from "../api/session";
import { formatPrice, type Language } from "../i18n";
import { ProductListScreen } from "./ProductListScreen";

const STATUS = {
  pending_payment: ["Paiement en attente", "Payment pending"],
  paid: ["Payée", "Paid"],
  preparing: ["En préparation", "Preparing"],
  ready_for_pickup: ["Prête pour la cueillette", "Ready for pickup"],
  picked_up: ["Cueillie", "Picked up"],
  cancelled: ["Annulée", "Cancelled"],
  refunded: ["Remboursée", "Refunded"],
  expired: ["Expirée", "Expired"],
} as const;

type ViewName = "catalogue" | "cart" | "orders";
type CachedPickup = Pickup & { ownerId: string };

export function CustomerApp({ lang }: { lang: Language }) {
  const en = lang === "en";
  const tr = (fr: string, eng: string) => (en ? eng : fr);
  const statusLabel = (status: string) =>
    STATUS[status as keyof typeof STATUS]?.[en ? 1 : 0] ?? status;
  const price = (cents: number) => formatPrice(cents, lang);
  const { initPaymentSheet, presentPaymentSheet } = useStripe();
  const [tab, setTab] = useState<ViewName>("catalogue");
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [loadedSession, setLoadedSession] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [challenge, setChallenge] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [cart, setCart] = useState<Cart | null>(null);
  const [guestItems, setGuestItems] = useState<
    { product: ProductSummary; quantity: number }[]
  >([]);
  const [guestStore, setGuestStore] = useState<string | null>(null);
  const [stores, setStores] = useState<{ id: string; name: string }[]>([]);
  const [checkout, setCheckout] = useState<Checkout | null>(null);
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [detail, setDetail] = useState<Order | null>(null);
  const [pickup, setPickup] = useState<Pickup | null>(null);
  const [cached, setCached] = useState<CachedPickup | null>(null);
  const attempt = useRef<string | null>(null);

  useEffect(() => {
    void nativeSession
      .restore()
      .then(setCustomer, () => undefined)
      .finally(() => setLoadedSession(true));
    void SecureStore.isAvailableAsync()
      .then(async (available) => {
        if (!available) return;
        const saved = await SecureStore.getItemAsync("ql-last-pickup");
        if (saved) setCached(JSON.parse(saved) as CachedPickup);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!pickup) return;
    const timeout = setTimeout(
      () => setPickup(null),
      Math.max(0, Date.parse(pickup.expires_at) - Date.now()),
    );
    return () => clearTimeout(timeout);
  }, [pickup]);

  const accessiblePickup =
    cached && (!customer || cached.ownerId === customer.id) ? cached : null;

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      await action();
    } catch (error) {
      if (error instanceof ApiError && error.code === "checkout_closed")
        attempt.current = null;
      setMessage(
        error instanceof ApiError && error.code === "email_not_verified"
          ? tr("Vérifiez votre adresse courriel.", "Verify your email address.")
          : tr(
              "L’action a échoué. Réessayez.",
              "The action failed. Try again.",
            ),
      );
    } finally {
      setBusy(false);
    }
  }

  async function loadOrders(targetPage: number) {
    const result = await commerce.orders(targetPage);
    setOrders(result.items);
    setPage(targetPage);
    setTotal(result.total);
  }

  function switchTab(next: ViewName) {
    setTab(next);
    setDetail(null);
    if (next === "cart") {
      void run(async () => {
        const [data, options] = await Promise.all([
          customer ? commerce.cart() : Promise.resolve(null),
          getJson<{ id: string; name: string }[]>("/stores"),
        ]);
        setCart(data);
        setStores(options);
      });
    } else if (next === "orders" && customer) {
      void run(() => loadOrders(1));
    }
  }

  async function login() {
    const result = challenge
      ? await nativeSession.verify(challenge, code)
      : await nativeSession.login(email.trim(), password);
    setPassword("");
    if ("mfa_token" in result) {
      setChallenge(result.mfa_token);
    } else {
      setChallenge("");
      setCode("");
      if (cached && cached.ownerId !== result.id) {
        setCached(null);
        await SecureStore.deleteItemAsync("ql-last-pickup");
      }
      setCustomer(result);
      setTab("catalogue");
      await mergeGuestCart();
    }
  }

  async function mergeGuestCart() {
    if (!guestItems.length && !guestStore) return;
    const merged = await commerce.merge(
      guestStore,
      guestItems.map(({ product, quantity }) => ({
        product_id: product.id,
        quantity,
      })),
    );
    const ignored = new Set(
      merged.ignored_items.map(({ product_id }) => product_id),
    );
    setGuestItems((items) =>
      items.filter(({ product }) => ignored.has(product.id)),
    );
    setGuestStore(null);
    setCart(merged);
    if (ignored.size)
      setMessage(
        tr(
          "Certains articles restent dans le panier invité.",
          "Some items remain in the guest cart.",
        ),
      );
  }

  function addProduct(product: ProductSummary) {
    if (customer) {
      void run(async () => {
        setCart(await commerce.add(product.id));
        setCheckout(null);
        attempt.current = null;
        setMessage(tr("Ajouté au panier.", "Added to cart."));
      });
      return;
    }

    const existing = guestItems.find((item) => item.product.id === product.id);
    if (
      (existing?.quantity ?? 0) >= 20 ||
      (!existing && guestItems.length >= 50)
    ) {
      setMessage(tr("Limite du panier atteinte.", "Cart limit reached."));
      return;
    }
    setGuestItems((items) =>
      existing
        ? items.map((item) =>
            item.product.id === product.id
              ? { ...item, quantity: item.quantity + 1 }
              : item,
          )
        : [...items, { product, quantity: 1 }],
    );
    setMessage(tr("Ajouté au panier invité.", "Added to guest cart."));
  }

  function changeCart(update: () => Promise<Cart>) {
    void run(async () => {
      setCart(await update());
      setCheckout(null);
      attempt.current = null;
    });
  }

  async function showPickup(order: Order) {
    if (!customer) return;
    let value: Pickup;
    try {
      value = await commerce.pickup(order.id);
    } catch (error) {
      if (
        !(error instanceof ApiError) ||
        error.status !== 0 ||
        accessiblePickup?.order_id !== order.id
      )
        throw error;
      value = accessiblePickup;
    }
    if (!validPickup(value)) throw new Error("QR expiré");
    const stored = { ...value, ownerId: customer.id };
    setCached(stored);
    setPickup(value);
    await SecureStore.setItemAsync("ql-last-pickup", JSON.stringify(stored), {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  }

  async function pay(payment: Checkout) {
    if (!payment.publishable_key.startsWith("pk_test_"))
      throw new Error("Mode test requis");
    await initStripe({ publishableKey: payment.publishable_key });
    const prepared = await initPaymentSheet({
      merchantDisplayName: "Quincaillerie Laurentienne",
      paymentIntentClientSecret: payment.client_secret,
      allowsDelayedPaymentMethods: false,
    });
    if (prepared.error) throw new Error(prepared.error.code);
    const confirmed = await presentPaymentSheet();
    if (confirmed.error?.code === "Canceled") return;
    if (confirmed.error) throw new Error(confirmed.error.code);
    setCheckout(null);
    attempt.current = null;
    setTab("orders");
    setDetail(await commerce.order(payment.order_id));
  }

  return (
    <View style={styles.root}>
      <View style={styles.nav}>
        <Button
          title="Catalogue"
          onPress={() => switchTab("catalogue")}
          disabled={busy}
        />
        <Button
          title={tr("Panier", "Cart")}
          onPress={() => switchTab("cart")}
          disabled={busy}
        />
        <Button
          title={tr("Commandes", "Orders")}
          onPress={() => switchTab("orders")}
          disabled={busy}
        />
      </View>
      {busy && (
        <ActivityIndicator accessibilityLabel={tr("Chargement", "Loading")} />
      )}
      {!!message && <Text accessibilityRole="alert">{message}</Text>}
      {tab === "catalogue" && (
        <ProductListScreen lang={lang} onAdd={busy ? undefined : addProduct} />
      )}
      {tab !== "catalogue" && (
        <ScrollView contentContainerStyle={styles.content}>
          {!customer && tab === "cart" && (
            <>
              <Text accessibilityRole="header">
                {tr("Panier invité", "Guest cart")}
              </Text>
              {stores.map((store) => (
                <Button
                  key={store.id}
                  title={store.name}
                  disabled={busy || guestStore === store.id}
                  onPress={() => setGuestStore(store.id)}
                />
              ))}
              {guestItems.map(({ product, quantity }) => (
                <View key={product.id} style={styles.row}>
                  <Text>
                    {quantity} × {en ? product.name_en : product.name_fr} ·{" "}
                    {price(quantity * product.price_cents)}
                  </Text>
                  <Button
                    title={tr("Retirer", "Remove")}
                    disabled={busy}
                    onPress={() =>
                      setGuestItems((items) =>
                        items.filter((item) => item.product.id !== product.id),
                      )
                    }
                  />
                </View>
              ))}
            </>
          )}
          {!customer && loadedSession && (
            <>
              {challenge ? (
                <TextInput
                  value={code}
                  onChangeText={setCode}
                  keyboardType="number-pad"
                  accessibilityLabel={tr("Code MFA", "MFA code")}
                  style={styles.input}
                />
              ) : (
                <>
                  <TextInput
                    value={email}
                    onChangeText={setEmail}
                    autoCapitalize="none"
                    keyboardType="email-address"
                    accessibilityLabel={tr("Courriel", "Email")}
                    style={styles.input}
                  />
                  <TextInput
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry
                    accessibilityLabel={tr("Mot de passe", "Password")}
                    style={styles.input}
                  />
                </>
              )}
              <Button
                disabled={busy || (challenge ? !code : !email || !password)}
                title={tr("Se connecter", "Sign in")}
                onPress={() => void run(login)}
              />
            </>
          )}
          {tab === "orders" && validPickup(accessiblePickup) && (
            <Button
              title={tr(
                "Dernier QR enregistré hors ligne",
                "Last saved offline QR",
              )}
              onPress={() => setPickup(accessiblePickup)}
            />
          )}
          {customer && tab === "cart" && (
            <>
              <Button
                title={tr("Actualiser le panier", "Refresh cart")}
                onPress={() => switchTab("cart")}
                disabled={busy}
              />
              {(guestItems.length > 0 || guestStore) && (
                <Button
                  title={tr("Fusionner le panier invité", "Merge guest cart")}
                  disabled={busy}
                  onPress={() => void run(mergeGuestCart)}
                />
              )}
              <Text accessibilityRole="header">
                {tr("Magasin de cueillette", "Pickup store")}
              </Text>
              {stores.map((store) => (
                <Button
                  key={store.id}
                  title={store.name}
                  disabled={busy || cart?.store_id === store.id}
                  onPress={() => changeCart(() => commerce.store(store.id))}
                />
              ))}
              {cart?.items.map((item) => (
                <View key={item.id} style={styles.row}>
                  <Text>
                    {item.quantity} × {en ? item.name_en : item.name_fr} ·{" "}
                    {price(item.line_total_cents)}
                  </Text>
                  {!item.is_available && (
                    <Text>
                      {tr(
                        "Non disponible dans le magasin choisi",
                        "Unavailable at selected store",
                      )}
                    </Text>
                  )}
                  <View style={styles.nav}>
                    <Button
                      title="−"
                      disabled={busy || item.quantity <= 1}
                      onPress={() =>
                        changeCart(() =>
                          commerce.quantity(item.id, item.quantity - 1),
                        )
                      }
                    />
                    <Button
                      title="+"
                      disabled={busy || item.quantity >= 20}
                      onPress={() =>
                        changeCart(() =>
                          commerce.quantity(item.id, item.quantity + 1),
                        )
                      }
                    />
                    <Button
                      title={tr("Retirer", "Remove")}
                      disabled={busy}
                      onPress={() => changeCart(() => commerce.remove(item.id))}
                    />
                  </View>
                </View>
              ))}
              {cart && (
                <Text>
                  {tr("Sous-total", "Subtotal")} · {price(cart.subtotal_cents)}
                </Text>
              )}
              {cart?.store_id &&
                cart.items.length > 0 &&
                !cart.has_unavailable_items &&
                !checkout && (
                  <Button
                    title={tr("Préparer le paiement", "Prepare payment")}
                    disabled={busy}
                    onPress={() =>
                      void run(async () => {
                        attempt.current ??= randomUUID();
                        setCheckout(await commerce.checkout(attempt.current));
                      })
                    }
                  />
                )}
              {checkout && (
                <>
                  <Text>
                    {tr("Remise", "Discount")} ·{" "}
                    {price(checkout.discount_cents)}
                  </Text>
                  <Text>
                    {en ? "GST" : "TPS"} · {price(checkout.gst_cents)}
                  </Text>
                  <Text>
                    {en ? "QST" : "TVQ"} · {price(checkout.qst_cents)}
                  </Text>
                  <Text>
                    {tr("Total", "Total")} · {price(checkout.total_cents)}
                  </Text>
                  <Button
                    disabled={busy}
                    title={tr("Payer en mode test", "Pay in test mode")}
                    onPress={() => void run(() => pay(checkout))}
                  />
                </>
              )}
            </>
          )}
          {customer &&
            tab === "orders" &&
            (detail ? (
              <>
                <Button
                  title={tr("Retour aux commandes", "Back to orders")}
                  onPress={() => switchTab("orders")}
                />
                <Text accessibilityRole="header">
                  {detail.number} · {statusLabel(detail.status)}
                </Text>
                <Text>
                  {detail.store_name} · {price(detail.total_cents)}
                </Text>
                <Button
                  title={tr("Actualiser le statut", "Refresh status")}
                  disabled={busy}
                  onPress={() =>
                    void run(async () =>
                      setDetail(await commerce.order(detail.id)),
                    )
                  }
                />
                {detail.items.map((item) => (
                  <Text key={item.product_id}>
                    {item.quantity} × {item.name} ·{" "}
                    {price(item.line_total_cents)}
                  </Text>
                ))}
                {detail.history.map((entry) => (
                  <Text key={`${entry.status}-${entry.at}`}>
                    {statusLabel(entry.status)} ·{" "}
                    {new Date(entry.at).toLocaleString(lang)}
                  </Text>
                ))}
                {detail.status === "ready_for_pickup" && (
                  <Button
                    title={tr("Afficher le QR de cueillette", "Show pickup QR")}
                    disabled={busy}
                    onPress={() => void run(() => showPickup(detail))}
                  />
                )}
              </>
            ) : (
              <>
                <Button
                  title={tr("Actualiser les commandes", "Refresh orders")}
                  disabled={busy}
                  onPress={() => switchTab("orders")}
                />
                {orders.map((order) => (
                  <Button
                    key={order.id}
                    title={`${order.number} · ${statusLabel(order.status)}`}
                    disabled={busy}
                    onPress={() =>
                      void run(async () =>
                        setDetail(await commerce.order(order.id)),
                      )
                    }
                  />
                ))}
                {page > 1 && (
                  <Button
                    title={tr("Page précédente", "Previous page")}
                    disabled={busy}
                    onPress={() => void run(() => loadOrders(page - 1))}
                  />
                )}
                {page * 20 < total && (
                  <Button
                    title={tr("Page suivante", "Next page")}
                    disabled={busy}
                    onPress={() => void run(() => loadOrders(page + 1))}
                  />
                )}
              </>
            ))}
          {customer && (
            <Button
              title={tr("Se déconnecter", "Sign out")}
              disabled={busy}
              onPress={() =>
                void run(async () => {
                  setCustomer(null);
                  setCart(null);
                  setOrders([]);
                  setDetail(null);
                  setCheckout(null);
                  setCached(null);
                  setPickup(null);
                  attempt.current = null;
                  try {
                    await SecureStore.deleteItemAsync("ql-last-pickup");
                  } finally {
                    await nativeSession.logout();
                  }
                })
              }
            />
          )}
        </ScrollView>
      )}
      <Modal
        visible={validPickup(pickup)}
        onRequestClose={() => setPickup(null)}
      >
        {pickup && (
          <View style={styles.qr}>
            <Text accessibilityRole="header">
              {tr("Code de cueillette", "Pickup code")}
            </Text>
            <QRCode value={pickup.qr_payload} size={260} quietZone={14} />
            <Text>{new Date(pickup.expires_at).toLocaleString(lang)}</Text>
            <Button
              title={tr("Fermer", "Close")}
              onPress={() => setPickup(null)}
            />
          </View>
        )}
      </Modal>
    </View>
  );
}

function validPickup(pickup: Pickup | null): boolean {
  return pickup !== null && Date.parse(pickup.expires_at) > Date.now();
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  nav: {
    flexDirection: "row",
    justifyContent: "space-evenly",
    flexWrap: "wrap",
    gap: 6,
  },
  content: { padding: 16, gap: 12 },
  row: { paddingVertical: 8, gap: 6 },
  input: {
    borderColor: "#66756a",
    borderWidth: 1,
    padding: 10,
    backgroundColor: "#fff",
  },
  qr: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    gap: 16,
    backgroundColor: "#fff",
  },
});
