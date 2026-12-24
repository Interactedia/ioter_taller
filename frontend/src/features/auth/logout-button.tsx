"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { LogOut } from "lucide-react";
import { Button, Alert } from "@/components/ui/primitives";
import { browserApi, clearCsrfToken } from "@/lib/api/browser";

export function LogoutButton({ variant = "outline" }: { variant?: "outline" | "onDark" }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function logout() {
    setBusy(true);
    setError(null);
    try {
      const result = await browserApi.logout();
      // Limpiar todo el estado/caché de identidad al cerrar sesión (ADR-13 §4).
      queryClient.clear();
      clearCsrfToken();
      if (!result.logoutConfirmed) {
        setError("La sesión local se cerró, pero no se pudo confirmar la revocación remota.");
        return;
      }
      router.replace("/login");
    } catch {
      setError("No se pudo cerrar la sesión. Inténtelo de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      {error && (
        <Alert severity="warning" data-testid="logout-error">
          {error}
        </Alert>
      )}
      <Button variant={variant} onClick={logout} busy={busy} className="w-full" data-testid="logout-button">
        <LogOut size={16} aria-hidden />
        Cerrar sesión
      </Button>
    </div>
  );
}
