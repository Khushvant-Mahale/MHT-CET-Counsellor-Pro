// src/auth/AuthContext.tsx
import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

type User = { id: number; username: string; role: string };
type AuthContextType = {
  user: User | null;
  token: string | null;
  loading: boolean;
  error: string | null;
  isAuthenticated: boolean;
  signIn: (username: string, password: string) => Promise<boolean>;
  signOut: () => void;
  signUp?: (username: string, password: string) => Promise<boolean>;
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Use env var, fall back to your Render URL, then localhost
const API_BASE =
  import.meta.env.VITE_API_BASE ||
  "https://mhtcet-authentication.onrender.com" ||
  "http://localhost:5174";

// ---- helpers ----
function decodeJwt(token: string): { exp?: number } | null {
  try {
    const [, payload] = token.split(".");
    return JSON.parse(atob(payload));
  } catch {
    return null;
  }
}
function isExpired(token: string | null) {
  if (!token) return true;
  const payload = decodeJwt(token);
  if (!payload?.exp) return false; // if no exp, treat as non-expiring
  const now = Math.floor(Date.now() / 1000);
  return payload.exp <= now;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Restore token on load
  useEffect(() => {
    const t = localStorage.getItem("auth.token");
    if (!t || isExpired(t)) {
      localStorage.removeItem("auth.token");
      setLoading(false);
      return;
    }
    setToken(t);
  }, []);

  // Whenever token changes, (re)fetch profile
  useEffect(() => {
    let cancelled = false;
    async function fetchMe(t: string) {
      try {
        setLoading(true);
        setError(null);
        const r = await fetch(`${API_BASE}/auth/me`, {
          headers: { Authorization: `Bearer ${t}` },
        });
        if (!r.ok) {
          // invalid or expired -> clean up
          if (!cancelled) {
            setUser(null);
            setToken(null);
            localStorage.removeItem("auth.token");
            setError("Session expired. Please sign in again.");
          }
          return;
        }
        const data = await r.json();
        if (!cancelled) {
          setUser(data.user ?? null);
        }
      } catch (e: any) {
        if (!cancelled) setError("Failed to validate session.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    if (token) {
      if (isExpired(token)) {
        setUser(null);
        setToken(null);
        localStorage.removeItem("auth.token");
        setLoading(false);
        setError("Session expired. Please sign in again.");
      } else {
        fetchMe(token);
      }
    } else {
      setUser(null);
      setLoading(false);
    }

    return () => {
      cancelled = true;
    };
  }, [token]);

  // Keep auth state in sync across tabs
  useEffect(() => {
    function onStorage(e: StorageEvent) {
      if (e.key === "auth.token") {
        const newToken = e.newValue;
        setToken(newToken);
        if (!newToken) setUser(null);
      }
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  async function signIn(username: string, password: string) {
    try {
      setLoading(true);
      setError(null);
      const r = await fetch(`${API_BASE}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      if (!r.ok) {
        setError("Invalid credentials.");
        return false;
      }
      const data = await r.json(); // expects { token, user }
      if (!data?.token) {
        setError("Server did not return a token.");
        return false;
      }
      localStorage.setItem("auth.token", data.token);
      setToken(data.token);
      setUser(data.user ?? null);
      return true;
    } catch (e: any) {
      setError("Unable to sign in. Please try again.");
      return false;
    } finally {
      setLoading(false);
    }
  }

  function signOut() {
    setUser(null);
    setToken(null);
    localStorage.removeItem("auth.token");
    setError(null);
  }

  async function signUp(username: string, password: string) {
    try {
      setLoading(true);
      setError(null);
      const r = await fetch(`${API_BASE}/auth/signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      if (!r.ok) {
        setError("Sign up failed.");
        return false;
      }
      // Optional: auto-login after signup
      return await signIn(username, password);
    } catch {
      setError("Sign up failed.");
      return false;
    } finally {
      setLoading(false);
    }
  }

  const isAuthenticated = useMemo(() => !!user && !!token, [user, token]);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        error,
        isAuthenticated,
        signIn,
        signOut,
        signUp,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be inside <AuthProvider>");
  return ctx;
}
