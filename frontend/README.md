# IOTER Taller — Frontend (FE01)

Aplicación web interna: Next.js App Router + BFF ligero + backend NestJS QA real.

## Instalación

```bash
npm install
```

Requisitos: Node.js ≥ 20, npm con lockfile (`package-lock.json`).

## Configuración

Copiar `.env.example` a `.env.local`:

- `BACKEND_API_URL` — URL del backend NestJS (server-only; nunca `NEXT_PUBLIC`).
- `FRONTEND_ALLOWED_ORIGINS` — orígenes exactos autorizados para login/logout, separados por comas.
- `FRONTEND_SECURE_COOKIES=true` — fuerza cookies `__Host-` con `Secure` (automático en producción).

No versionar secretos.

## Arranque

```bash
# Desarrollo
npm run dev        # http://localhost:3200

# Producción local
npm run build && npm run start
```

## QA

```bash
npm run typecheck   # guardrail
npm run build       # guardrail
npx playwright install chromium   # solo la primera vez
E2E_BASE_URL=http://localhost:3200 npx playwright test
```

Requiere el backend QA real (`ioter_taller_qa`) en ejecución y cuentas QA con contraseñas vigentes. Las pruebas de navegador no simulan endpoints. Capturas de evidencia en `e2e/screenshots/`.

## Sistema visual

`design-system/ioter-taller/MASTER.md` es la referencia del sistema visual "Signal & Steel"
(tokens, tipografía, layout, catálogo de componentes, accesibilidad y checklist para pantallas
nuevas). Los tokens viven en `src/styles/globals.css` y los patrones compartidos en
`src/components/ui/ds.tsx`, `src/components/ui/primitives.tsx`, `src/components/ui/table.tsx` y
`src/components/layout/`. Toda pantalla nueva debe seguir ese documento.

## Arquitectura (ADR-13)

- Sesión opaca del backend en cookie HttpOnly (prefijo `__Host-` en producción); nunca accesible por JavaScript.
- Toda ruta protegida valida la sesión contra `/api/v1/auth/me` real: la cookie sola no acredita sesión.
- Mutaciones (login/logout) exigen Origin autorizado + token CSRF en header (`/api/auth/csrf`).
- El cliente del navegador habla solo con el BFF (mismo origen); el BFF habla solo con endpoints explícitos del backend.
