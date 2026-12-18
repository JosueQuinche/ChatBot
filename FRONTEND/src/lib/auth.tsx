// Sesión del usuario: token firmado por el backend guardado en localStorage.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { authRequest, getMe } from "./api";
import { local } from "./storage";

export interface User {
  id: string;
  email: string;
  name: string;
  role: "admin" | "user";
  avatar_url?: string | null;
}

interface AuthState {
  user: User | null;
  checking: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string, invite?: string) => Promise<void>;
  loginWithGoogle: (credential: string) => Promise<void>;
  logout: () => void;
}

const Ctx = createContext<AuthState | null>(null);
export const TOKEN_KEY = "aria.token";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);

  const logout = useCallback(() => {
    local.remove(TOKEN_KEY);
    setUser(null);
    (window as any).google?.accounts?.id?.disableAutoSelect?.();
  }, []);

  // Validar la sesión guardada al abrir la app
  useEffect(() => {
    if (!local.get(TOKEN_KEY)) {
      setChecking(false);
      return;
    }
    getMe()
      .then((r) => setUser(r.user))
      .catch(() => local.remove(TOKEN_KEY))
      .finally(() => setChecking(false));
  }, []);

  // Cualquier 401 del backend cierra la sesión
  useEffect(() => {
    const onExpired = () => logout();
    window.addEventListener("aria:unauthorized", onExpired);
    return () => window.removeEventListener("aria:unauthorized", onExpired);
  }, [logout]);

  const accept = (r: { token: string; user: User }) => {
    local.set(TOKEN_KEY, r.token);
    setUser(r.user);
  };

  const value = useMemo<AuthState>(
    () => ({
      user,
      checking,
      logout,
      login: async (email, password) => accept(await authRequest({ action: "login", email, password })),
      register: async (name, email, password, invite) => accept(await authRequest({ action: "register", name, email, password, invite })),
      loginWithGoogle: async (credential) => accept(await authRequest({ action: "google", credential })),
    }),
    [user, checking, logout],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth fuera de AuthProvider");
  return v;
}
