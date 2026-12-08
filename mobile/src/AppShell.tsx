/** Coquille de l'application : écran de l'onglet actif, barre d'onglets et écrans plein écran. */
import { StatusBar } from "expo-status-bar";
import { StyleSheet, View } from "react-native";

import { TabBar, ToastHost } from "./components/layout";
import { type Overlay, type Route, useNav } from "./state/Navigation";
import { AdvisorScreen } from "./screens/AdvisorScreen";
import { AuthScreen } from "./screens/AuthScreen";
import { CartScreen } from "./screens/CartScreen";
import { CatalogScreen } from "./screens/CatalogScreen";
import { CheckoutScreen } from "./screens/CheckoutScreen";
import { ForgotScreen } from "./screens/ForgotScreen";
import { HomeScreen } from "./screens/HomeScreen";
import { OrderScreen } from "./screens/OrderScreen";
import { OrdersScreen } from "./screens/OrdersScreen";
import { PickupScreen } from "./screens/PickupScreen";
import { ProductScreen } from "./screens/ProductScreen";
import { ProfileScreen } from "./screens/ProfileScreen";
import { SearchScreen } from "./screens/SearchScreen";
import { StorePicker } from "./screens/StorePicker";
import { colors } from "./theme/tokens";

function renderRoute(route: Route) {
  switch (route.name) {
    case "home":
      return <HomeScreen />;
    case "catalog":
      return <CatalogScreen categoryId={route.categoryId} sort={route.sort} />;
    case "search":
      return <SearchScreen initialQuery={route.query} />;
    case "product":
      return <ProductScreen id={route.id} />;
    case "cart":
      return <CartScreen />;
    case "orders":
      return <OrdersScreen />;
    case "order":
      return <OrderScreen id={route.id} />;
    case "advisor":
      return <AdvisorScreen />;
    case "profile":
      return <ProfileScreen />;
  }
}

function renderOverlay(overlay: Overlay) {
  switch (overlay.name) {
    case "auth":
      return (
        <AuthScreen
          initialMode={overlay.mode}
          reason={overlay.reason ?? "account"}
        />
      );
    case "forgot":
      return <ForgotScreen initialEmail={overlay.email} />;
    case "pickup":
      return <PickupScreen orderId={overlay.orderId} />;
    case "checkout":
      return <CheckoutScreen />;
    case "stores":
      return null; // feuille affichée par-dessus l'écran courant
  }
}

function routeKey(route: Route, index: number): string {
  return `${index}-${route.name}-${"id" in route ? route.id : "categoryId" in route ? route.categoryId : ""}`;
}

export function AppShell() {
  const nav = useNav();
  const overlay = nav.overlay;
  const fullScreen = overlay && overlay.name !== "stores";
  const onProduct = nav.route.name === "product";
  const onGreen =
    nav.route.name === "home" ||
    overlay?.name === "auth" ||
    overlay?.name === "pickup";

  return (
    <View style={styles.root}>
      <StatusBar style={onGreen ? "light" : "dark"} />
      {/* Les écrans précédents de l'onglet restent montés : le défilement est conservé au retour. */}
      {nav.stack.map((route, index) => (
        <View
          key={`${nav.tab}:${routeKey(route, index)}`}
          style={[
            styles.layer,
            index !== nav.stack.length - 1 && styles.hidden,
          ]}
          importantForAccessibility={
            index === nav.stack.length - 1 && !fullScreen
              ? "auto"
              : "no-hide-descendants"
          }
          accessibilityElementsHidden={
            index !== nav.stack.length - 1 || !!fullScreen
          }
        >
          {renderRoute(route)}
        </View>
      ))}
      {/* La fiche produit a sa propre barre d'achat : les onglets laissent la place au bouton. */}
      {!fullScreen && !onProduct && <TabBar />}
      {fullScreen && (
        <View style={styles.overlay}>{renderOverlay(overlay)}</View>
      )}
      {overlay?.name === "stores" && <StorePicker onClose={nav.close} />}
      <ToastHost withTabs={!fullScreen} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  layer: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
  hidden: { display: "none" },
  overlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.bg,
  },
});
