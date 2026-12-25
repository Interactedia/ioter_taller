"use client";

import Link from "next/link";
import { Alert, Button } from "./primitives";
import { fieldLabel, interpretApiError, type InterpretedApiError } from "@/lib/api/errors";

/**
 * ApiErrorNotice — aviso centralizado de error de API (UX04).
 *
 * Muestra el código real del backend traducido a título, explicación y acción
 * correctiva. Nunca inventa la causa: si el código no está en el catálogo se
 * muestra el mensaje seguro que devolvió el backend.
 *
 * `onAction` permite que el contexto ejecute la acción correctiva (por ejemplo
 * llevar a la pestaña de Producción del expediente).
 */
export function ApiErrorNotice({
  error,
  onAction,
  showFields = true,
}: {
  error: unknown;
  onAction?: (info: InterpretedApiError) => void;
  /** Muestra el resumen de campos con error de validación. */
  showFields?: boolean;
}) {
  const info = interpretApiError(error);
  const action = info.action;
  const canAct = Boolean(action && (action.href || onAction));

  return (
    <Alert severity={info.severity}>
      <div className="space-y-1.5">
        <p className="font-semibold" data-testid="api-error-title">
          {info.title}
        </p>
        <p data-testid="api-error-explanation">{info.explanation}</p>
        {info.detail && (
          <p className="text-muted-foreground text-xs" data-testid="api-error-detail">
            {info.detail}
          </p>
        )}
        {showFields && info.fields.length > 1 && (
          <ul className="text-muted-foreground space-y-0.5 text-xs" data-testid="api-error-fields">
            {info.fields.map((field) => (
              <li key={field}>
                {fieldLabel(field)}: {info.fieldErrors[field]}
              </li>
            ))}
          </ul>
        )}
        {canAct && action && (
          <div className="pt-1">
            {action.href ? (
              <Link
                href={action.href}
                className="border-border bg-surface text-foreground hover:border-line-strong inline-flex h-9 items-center rounded-md border px-3 text-[13px] font-semibold transition-colors duration-150"
                data-testid="api-error-action"
              >
                {action.label}
              </Link>
            ) : (
              <Button size="sm" variant="outline" onClick={() => onAction?.(info)} data-testid="api-error-action">
                {action.label}
              </Button>
            )}
          </div>
        )}
      </div>
    </Alert>
  );
}
