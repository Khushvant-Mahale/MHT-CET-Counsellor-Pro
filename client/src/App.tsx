// src/App.tsx
import React from "react";
import { AuthProvider, useAuth } from "@/auth/AuthContext";
import MinimalCounsellorDashboard from "./components/MinimalCounsellorDashboard";
import LoginPage from "./components/LoginPage";

function AppInner() {
  const { user } = useAuth();
  return user ? <MinimalCounsellorDashboard /> : <LoginPage />;
}

export default function App() {
  return (
    <AuthProvider>
      <AppInner />
    </AuthProvider>
  );
}
