import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { authApi, type CurrentUser, type ProfileInput } from "../api/auth";
import { cartApi } from "../api/cart";
import { guestCartSnapshot, saveGuestCart } from "../pages/cart/guestCart";

/**
 * Session web. Le jeton d'accès (15 min) reste EN MÉMOIRE seulement : jamais dans localStorage ni
 * sessionStorage (un script injecté ne peut pas le relire après rechargement). Le jeton de
 * rafraîchissement est un cookie httpOnly géré par le navigateur et l'API (A-AUTH-02).
 *
 * La session est restaurée UNE seule fois au démarrage, puis partagée : deux appels simultanés à
 * /auth/refresh avec le même cookie seraient vus par l'API comme une réutilisation de jeton
 * (rotation) et fermeraient toutes les sessions de l'utilisateur.
 */
interface AuthState {
  token: string | null;
  user: CurrentUser | null;
  /** Vrai dès que la tentative de restauration de session au démarrage est terminée. */
  ready: boolean;
  signIn: (token: string) => Promise<CurrentUser>;
  restore: () => Promise<CurrentUser | null>;
  signOut: () => Promise<void>;
  updateProfile: (profile: ProfileInput) => Promise<void>;
  /** Jeton limité du personnel sans MFA : sert seulement à configurer la MFA (A-AUTH-06). */
  setupToken: string | null;
  startMfaSetup: (limitedToken: string) => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [setupToken, setSetupToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const restoring = useRef<Promise<CurrentUser | null> | null>(null);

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
    setReady(true);
    return me;
  }, []);

  /**
   * Nouveau jeton d'accès à partir du cookie, s'il existe (#147).
   * Un seul /auth/refresh à la fois : deux appels simultanés présenteraient le même cookie, et l'API
   * (rotation des jetons) traiterait le second comme une réutilisation et révoquerait les sessions.
   * La promesse partagée est libérée une fois réglée : une restauration ultérieure reste possible.
   */
  const restore = useCallback(() => {
    restoring.current ??= (async () => {
      try {
        const { access_token } = await authApi.refresh();
        if (typeof access_token !== "string" || !access_token)
          throw new Error("Réponse de rafraîchissement invalide");
        return await signIn(access_token);
      } catch {
        return null;
      }
    })().finally(() => {
      restoring.current = null;
      setReady(true);
    });
    return restoring.current;
  }, [signIn]);

  useEffect(() => {
    void restore();
  }, [restore]);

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

  const signOut = useCallback(async () => {
    try {
      await authApi.logout(token ?? undefined);
    } finally {
      restoring.current = Promise.resolve(null);
      setToken(null);
      setUser(null);
      setSetupToken(null);
    }
  }, [token]);

  const startMfaSetup = useCallback((limitedToken: string) => {
    setToken(null);
    setUser(null);
    setSetupToken(limitedToken);
  }, []);

  const value = useMemo(
    () => ({
      token,
      user,
      ready,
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
      ready,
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

export function useAuth(): AuthState {
  const context = useContext(AuthContext);
  if (!context)
    throw new Error("useAuth doit être utilisé dans <AuthProvider>");
  return context;
}
