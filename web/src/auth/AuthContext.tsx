import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";

import { authApi, type CurrentUser, type ProfileInput } from "../api/auth";
import { cartApi } from "../api/cart";
import { guestCartSnapshot, saveGuestCart } from "../pages/cart/guestCart";

/**
 * Session web. Le jeton d'accès (15 min) reste EN MÉMOIRE seulement : jamais dans localStorage ni
 * sessionStorage (un script injecté ne peut pas le relire après rechargement). Le jeton de
 * rafraîchissement est un cookie httpOnly géré par le navigateur et l'API (A-AUTH-02).
 */
interface AuthState {
  token: string | null;
  user: CurrentUser | null;
  signIn: (token: string) => Promise<CurrentUser>;
  restore: () => Promise<CurrentUser | null>;
  signOut: () => Promise<void>;
  updateProfile: (profile: ProfileInput) => Promise<void>;
  /** Jeton limité du personnel sans MFA : sert seulement à configurer la MFA (A-AUTH-06). */
  setupToken: string | null;
  startMfaSetup: (limitedToken: string) => void;
}

// `null` par défaut : useAuth() détecte ainsi un appel fait hors de <AuthProvider>.
const AuthContext = createContext<AuthState | null>(null);

/**
 * Fournit la session à toute l'application (placé autour des routes dans AppRoutes.tsx).
 *
 * Les fonctions sont stabilisées par `useCallback` et l'objet partagé par `useMemo` : les pages ne
 * sont re-rendues que lorsqu'une valeur de la session change réellement.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [setupToken, setSetupToken] = useState<string | null>(null);

  /**
   * Ouvre la session : lit le profil (`GET /auth/me`) avec le jeton, puis enregistre jeton et
   * utilisateur. Si `/me` échoue, rien n'est enregistré (on ne garde jamais un jeton invalide).
   */
  const signIn = useCallback(async (accessToken: string) => {
    const me = await authApi.me(accessToken);
    const guest = guestCartSnapshot();
    if (me.role === "client" && (guest.items.length > 0 || guest.store_id)) {
      try {
        const merged = await cartApi.merge(accessToken, {
          store_id: guest.store_id,
          items: guest.items.map(({ product_id, quantity }) => ({
            product_id,
            quantity,
          })),
        });
        const ignored = new Set(
          merged.ignored_items.map(({ product_id }) => product_id),
        );
        saveGuestCart({
          store_id: null,
          items: guest.items.filter((item) => ignored.has(item.product_id)),
        });
      } catch {
        // Conserver le panier local lorsque la fusion ne peut pas être confirmée.
      }
    }
    setToken(accessToken);
    setUser(me);
    setSetupToken(null);
    return me;
  }, []);

  /** Après un rechargement de page : nouveau jeton d'accès à partir du cookie, s'il existe. */
  const restore = useCallback(async () => {
    try {
      const { access_token } = await authApi.refresh();
      return await signIn(access_token);
    } catch {
      return null;
    }
  }, [signIn]);

  const updateProfile = useCallback(
    async (profile: ProfileInput) => {
      if (!token || user?.role !== "client")
        throw new Error("Session client requise");
      const updated = await authApi.updateProfile(token, profile);
      setUser((current) =>
        current?.id === user.id ? { ...current, ...updated } : current,
      );
    },
    [token, user],
  );

  /**
   * Ferme la session : l'API révoque le cookie de rafraîchissement, puis l'état local est vidé
   * dans le `finally`, même si l'API est injoignable.
   */
  const signOut = useCallback(async () => {
    try {
      await authApi.logout(token ?? undefined);
    } finally {
      setToken(null);
      setUser(null);
      setSetupToken(null);
    }
  }, [token]);

  /**
   * Personnel sans MFA : garde seulement le jeton limité reçu à la connexion. On n'appelle pas
   * `/auth/me` avec ce jeton, l'API le refuserait (403 `mfa_required`).
   */
  const startMfaSetup = useCallback((limitedToken: string) => {
    setToken(null);
    setUser(null);
    setSetupToken(limitedToken);
  }, []);

  const value = useMemo(
    () => ({
      token,
      user,
      signIn,
      restore,
      signOut,
      updateProfile,
      setupToken,
      startMfaSetup,
    }),
    [
      token,
      user,
      signIn,
      restore,
      signOut,
      updateProfile,
      setupToken,
      startMfaSetup,
    ],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/**
 * Accès à la session depuis n'importe quel composant.
 *
 * @throws Error si le composant n'est pas placé dans <AuthProvider> (erreur visible tout de suite
 *         plutôt qu'un bug silencieux).
 */
export function useAuth(): AuthState {
  const context = useContext(AuthContext);
  if (!context)
    throw new Error("useAuth doit être utilisé dans <AuthProvider>");
  return context;
}
