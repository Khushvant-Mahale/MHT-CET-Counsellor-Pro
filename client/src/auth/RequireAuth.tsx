// src/auth/RequireAuth.tsx
import React from "react";
import { useAuth } from "@/auth/AuthContext";
import LoginPage from "@/components/LoginPage";

export default function RequireAuth({
  children,
}: {
  children: React.ReactNode;
}) {
  const { loading, user } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen grid place-items-center text-sm text-zinc-600">
        Checking session…
      </div>
    );
  }
  return user ? <>{children}</> : <LoginPage />;
}
