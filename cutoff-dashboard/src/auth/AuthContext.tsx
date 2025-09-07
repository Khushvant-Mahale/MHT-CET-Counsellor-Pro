// src/auth/AuthContext.tsx
import React, { createContext, useContext, useEffect, useState } from "react";

type User = { id: number; username: string; role: string };
type AuthContextType = {
  user: User | null;
  token: string | null;
  signIn: (username: string, password: string) => Promise<boolean>;
  signOut: () => void;
  signUp?: (username: string, password: string) => Promise<boolean>;
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:5174";

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);

  // Restore from localStorage
  useEffect(() => {
    const t = localStorage.getItem("auth.token");
    if (t) {
      setToken(t);
      // validate token / fetch profile
      fetch(`${API_BASE}/auth/me`, {
        headers: { Authorization: `Bearer ${t}` },
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => data && setUser(data.user))
        .catch(() => {
          setUser(null);
          setToken(null);
          localStorage.removeItem("auth.token");
        });
    }
  }, []);

  async function signIn(username: string, password: string) {
    try {
      const r = await fetch(`${API_BASE}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      if (!r.ok) return false;
      const data = await r.json();
      setToken(data.token);
      setUser(data.user);
      localStorage.setItem("auth.token", data.token);
      return true;
    } catch {
      return false;
    }
  }

  function signOut() {
    setUser(null);
    setToken(null);
    localStorage.removeItem("auth.token");
  }

  async function signUp(username: string, password: string) {
    const r = await fetch(`${API_BASE}/auth/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    return r.ok;
  }

  return (
    <AuthContext.Provider value={{ user, token, signIn, signOut, signUp }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be inside <AuthProvider>");
  return ctx;
}
