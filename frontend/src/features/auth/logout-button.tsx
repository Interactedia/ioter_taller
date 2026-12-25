"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { LogOut } from "lucide-react";
import { Button, Alert } from "@/components/ui/primitives";
import { ApiErrorNotice } from "@/components/ui/error-notice";
import { browserApi, clearCsrfToken } from "@/lib/api/browser";

export function LogoutButton({ variant = "outline" }: { variant?: "outline" | "onDark" }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ReactNode | null>(null);

  async function logout() {
    setBusy(true);
    setError(null);
    try {
      const result = await browserApi.logout();
      // Limpiar todo el estado/caché de identidad al cerrar sesión (ADR-13 §4).
      queryClient.clear();
      clearCsrfToken();
      if (!result.logoutConfirmed) {
        setError(
          <Alert severity="warning" data-testid="logout-error">
            La sesión local se cerró, pero no se pudo confirmar la revocación remota.
          </Alert>,
        );
        return;
      }
      router.replace("/login");
    } catch (e) {
      setError(<ApiErrorNotice error={e} />);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      {error}
      <Button variant={variant} onClick={logout} busy={busy} className="w-full" data-testid="logout-button">
        <LogOut size={16} aria-hidden />
        Cerrar sesión
      </Button>
    </div>
  );
}
