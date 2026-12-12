import { Route, Routes } from "react-router-dom";

import { AuthProvider } from "../auth/AuthContext";
import { AdminLayout } from "../layouts/AdminLayout";
import { AuthLayout } from "../layouts/AuthLayout";
import { CheckoutLayout } from "../layouts/CheckoutLayout";
import { MainLayout } from "../layouts/MainLayout";
import { AdminDashboardPage } from "../pages/admin/AdminDashboardPage";
import { AdminAuditPage } from "../pages/admin/AdminAuditPage";
import { AdminProductsPage } from "../pages/admin/AdminProductsPage";
import { AdminReviewsPage } from "../pages/admin/AdminReviewsPage";
import { AdminStaffPage } from "../pages/admin/AdminStaffPage";
import { AdminToolsPage } from "../pages/admin/AdminToolsPage";
import { AccountPage } from "../pages/auth/AccountPage";
import { LoginPage } from "../pages/auth/LoginPage";
import { MfaSetupPage } from "../pages/auth/MfaSetupPage";
import {
  ForgotPasswordPage,
  ResetPasswordPage,
} from "../pages/auth/PasswordPages";
import { RegisterPage } from "../pages/auth/RegisterPage";
import { VerifyEmailPage } from "../pages/auth/VerifyEmailPage";
import { CartPage } from "../pages/cart/CartPage";
import { CheckoutPage } from "../pages/cart/CheckoutPage";
import { CatalogPage } from "../pages/CatalogPage";
import { HomePage } from "../pages/HomePage";
import { NotFoundPage } from "../pages/NotFoundPage";
import { OrderPage, OrdersPage } from "../pages/orders/OrdersPages";
import { PrivacyPage } from "../pages/PrivacyPage";
import { ProductPage } from "../pages/ProductPage";
import { SearchPage } from "../pages/SearchPage";
import { StoresPage } from "../pages/StoresPage";
import { CartProvider } from "../shop/CartContext";
import { ShopUiProvider } from "../shop/ShopUi";
import { StoresProvider } from "../shop/StoresContext";
import { RouteEffects } from "./RouteEffects";

export function AppRoutes() {
  return (
    <AuthProvider>
      <StoresProvider>
        <CartProvider>
          <ShopUiProvider>
            <RouteEffects />
            <Routes>
              <Route element={<MainLayout />}>
                <Route index element={<HomePage />} />
                <Route path="produits" element={<CatalogPage />} />
                <Route path="produits/:id" element={<ProductPage />} />
                <Route path="recherche" element={<SearchPage />} />
                <Route path="magasins" element={<StoresPage />} />
                <Route path="panier" element={<CartPage />} />
                <Route path="commandes" element={<OrdersPage />} />
                <Route path="commandes/:id" element={<OrderPage />} />
                <Route path="compte" element={<AccountPage />} />
                <Route path="confidentialite" element={<PrivacyPage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Route>
              <Route element={<AuthLayout />}>
                <Route path="connexion" element={<LoginPage />} />
                <Route path="inscription" element={<RegisterPage />} />
                <Route path="verifier-courriel" element={<VerifyEmailPage />} />
                <Route
                  path="mot-de-passe-oublie"
                  element={<ForgotPasswordPage />}
                />
                <Route
                  path="reinitialiser-mot-de-passe"
                  element={<ResetPasswordPage />}
                />
                <Route path="compte/mfa" element={<MfaSetupPage />} />
              </Route>
              <Route element={<CheckoutLayout />}>
                <Route path="paiement" element={<CheckoutPage />} />
              </Route>
              <Route element={<AdminLayout />}>
                <Route path="admin" element={<AdminDashboardPage />} />
                <Route path="admin/produits" element={<AdminProductsPage />} />
                <Route path="admin/personnel" element={<AdminStaffPage />} />
                <Route path="admin/audit" element={<AdminAuditPage />} />
                <Route path="admin/avis" element={<AdminReviewsPage />} />
                <Route path="admin/outils" element={<AdminToolsPage />} />
              </Route>
            </Routes>
          </ShopUiProvider>
        </CartProvider>
      </StoresProvider>
    </AuthProvider>
  );
}
