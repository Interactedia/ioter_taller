# IOTER Taller — Sistema visual "Signal & Steel"

**Estado:** vigente · **Versión:** 1.0.0 · **Ámbito:** frontend/ (Next.js App Router, Tailwind CSS v4)

Documento de referencia para toda pantalla nueva o modificada del frontend. Es la fuente de verdad
del sistema visual: los tokens viven en `frontend/src/styles/globals.css` y los componentes
compartidos en `frontend/src/components/ui/` y `frontend/src/components/layout/`. Este documento
**describe** lo implementado; si el código y este texto discrepan, se corrige el texto (o el
código, pero nunca se inventa un valor que no exista en el código).

Normativa superior: ADR-13 §10 (sistema visual propuesto) y FRONT-18 (sistema visual compartido).
Este documento **no autoriza** cambios de negocio, contratos API, permisos ni reglas de datos.

---

## 1. Identidad

**Signal & Steel (Señal y Acero).** Estética minimalista empresarial/Suiza: estructura metálica,
retícula de plano técnico, mucho aire, una sola señal de color que marca identidad, foco y avance.
No hay degradados, sombras difusas,Glassmorphism ni ilustraciones decorativas.

- **Marca:** `BrandLockup` / `BrandMark` (`frontend/src/components/layout/brand.tsx`). Signo de
  estructura metálica (dos montantes y un dintel) en un solo color, sin texto incrustado en SVG.
  Dos variantes: `surface` (sobre fondo claro, tinta) y `sidebar` (sobre barra oscura, claro).
  No se inventa logotipo corporativo definitivo.
- **Color de identidad:** naranja señal `#EA580C`. Se usa con significado, no como decoración:
  identidad de la marca, anillo de foco, barra de progreso, sección activa en la navegación.
- **Tinta:** superficies oscuras (barra lateral, panel de login) en `#0C1015` con retícula técnica.

---

## 2. Tokens

Definidos en `@theme` de `frontend/src/styles/globals.css`. Se consumen con utilidades Tailwind
(`bg-surface`, `text-muted-foreground`, `border-border`, …). **Nunca** escribir hex sueltos en JSX
salvo los tintes literales de insignia documentados en §4.

### 2.1 Superficies

| Token | Valor | Uso |
|---|---|---|
| `background` | `#ECEFF3` | Fondo de la aplicación (lienzo de trabajo). |
| `surface` | `#FFFFFF` | Paneles, tarjetas, tablas, campos. |
| `muted` | `#F2F4F7` | Cabeceras de tabla, superficies secundarias, hover suave. |
| `muted-foreground` | `#5B6474` | Texto auxiliar, etiquetas, placeholders. |
| `border` | `#E0E4EA` | Filetes de 1px, separadores. |
| `line-strong` | `#8C95A4` | Borde de control en hover/foco (3:1 contra superficie). |
| `foreground` | `#0C1015` | Texto principal. |

### 2.2 Tinta (superficies oscuras y acción primaria)

| Token | Valor | Uso |
|---|---|---|
| `primary` | `#0C1015` | Acción primaria (botón) y barra lateral. |
| `primary-foreground` | `#FFFFFF` | Texto sobre `primary`. |
| `ink` | `#0C1015` | Fondo oscuro (sidebar, panel de login). |
| `ink-soft` | `#171D26` | Elemento sobre `ink` (nav activo, avatar). |
| `ink-line` | `#2A323F` | Filete sobre `ink`. |
| `on-dark` | `#E8EBF0` | Texto sobre `ink`. |
| `on-dark-muted` | `#97A1B0` | Texto auxiliar sobre `ink`. |

### 2.3 Señal y estado

| Token | Valor | Uso |
|---|---|---|
| `accent` | `#EA580C` | Identidad, foco, avance, sección activa. Uso **gráfico** sobre superficie clara; texto solo sobre tinta. |
| `accent-foreground` | `#FFFFFF` | Texto sobre `accent`. |
| `accent-soft` | `#FDF0E7` | Fondo de realce en superficie clara. |
| `accent-strong` | `#C2410C` | Señal **como texto** sobre superficie clara (folio, cifras destacadas). |
| `success` | `#0F7B3C` | Confirmación, estado positivo. |
| `warning` | `#8A5300` | Aviso, pendiente, atención. |
| `destructive` | `#B42318` | Error, eliminación, anulación. |
| `info` | `#1D4ED8` | Información neutral. |
| `focus` | `#EA580C` | Anillo de foco visible (2px + offset 2px). |

### 2.4 Contraste verificado (WCAG 2.1)

| Par | Ratio | Nota |
|---|---|---|
| `foreground` / `surface` | ≈ 18:1 | AA |
| `muted-foreground` / `surface` | ≈ 6:1 | AA para texto normal |
| `muted-foreground` / `muted` | ≈ 5.4:1 | AA para texto normal |
| `success` / `warning` / `destructive` / `info` sobre `surface` | 5.3:1 – 6.7:1 | AA |
| `on-dark` / `ink` | ≈ 16:1 | AA |
| `on-dark-muted` / `ink` | ≈ 7.3:1 | AA |
| `accent` / `ink` | ≈ 5.3:1 | AA |
| `accent` / `surface` | ≈ 3.6:1 | Solo elemento **no textual** (ícono, barra, foco). Nunca texto de cuerpo. |
| `accent-strong` / `surface` | ≈ 5.2:1 | AA para texto normal: es el acento para texto sobre superficie clara. |
| `accent-strong` / `accent-soft` | ≈ 4.6:1 | AA (folio en etiqueta). |
| `line-strong` / `surface` | ≈ 3:1 | Cumple 1.4.11 (borde de control). |

Regla: **el texto de estado nunca depende solo del color**; la insignia lleva siempre etiqueta.
Sobre superficie clara, el naranja se usa como **texto** solo con `accent-strong`; `accent` puro queda
para elementos gráficos (foco, barra de avance, ícono de marca) y para texto sobre tinta.

### 2.5 Tipografía

- Sans: **Barlow** (`next/font/google`, autoalojada en build; sin CDN en runtime) con respaldo de
  sistema. Pesos: 400/500/600/700.
- Mono: **IBM Plex Mono** (400/500/600) para folios, códigos y datos técnicos.
- Escala base **14px** (`body`), no 16px: app interna de alta densidad.
  | Rol | Tamaño | Peso |
  |---|---|---|
  | Título de página | 26px | 600 (`tracking -0.015em`) |
  | Título de panel | 15px | 600 |
  | Cuerpo | 14px | 400–500 |
  | Etiqueta / rótulo | 12–13px | 600 |
  | Texto auxiliar | 12px | 400 |
  | Insignia | 11.5px | 600 |
- Cifras tabulares (`.tnum`) en **importes, folios, pesos, porcentajes y Advances**: siempre.
- `font-mono` para folios y valores de código.

### 2.6 Espaciado, radio y elevación

- Espaciado en múltiplos de 4 (8/12/16/24/32). Separación vertical entre bloques: `space-y-6`
  en el contenedor de página; `gap-4` entre paneles; `gap-2` entre controles.
- Radios: `rounded-md` (6px) en botones, campos y cuadrados de icono; `.panel` (10px) en
  paneles; `rounded-lg` (8px) en tarjetas y enlaces de módulo; `rounded-[4px]` en insignias;
  `rounded-full` en puntos y píldoras.
- **Sin sombras** salvo sombra de modal/dropdown cuando el componente la requiera. La jerarquía se
  construye con filete, fondo y espacio, no con profundidad falsa.
- Transiciones: `duration-150` para color y fondo; `duration-300` solo para el ancho de la barra de
  avance. Sin animaciones complejas.

---

## 3. Estructura y layout

- **Shell:** `AppShell` (`frontend/src/components/layout/app-shell.tsx`).
  - Escritorio (≥ 1024px): barra lateral fija `w-64` en `ink`; contenido con `lg:pl-64`,
    ancho máximo `1360px`, márgenes `px-4`/`sm:px-6`/`lg:px-8`.
  - Móvil (< 1024px): encabezado `sticky h-14` en `ink` con marca y botón de menú; cajón lateral
    con velo; barra inferior fija con los destinos frecuentes (destino al alcance del pulgar).
  - Encabezado de nivel superior de la barra lateral: marca + **etiqueta de sección en mayúsculas
    de 12px** (`tracking 0.08em`) sobre el contenido.
- **Página tipo:** `PageHeader` (contexto arriba, acciones a la derecha, filete inferior) →
  `Panel`/`Toolbar` → tabla o lista → `EmptyState`/`Spinner` cuando aplique.
- **Grilla de expediente:** `lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]` — columna de contexto
  estrecha + contenido principal ancho.
- Sin scroll horizontal global: las tablas anchas viven en su propia región (`overflow-x-auto` con
  `min-w-[560px]`).

---

## 4. Catálogo de componentes

Todos en `frontend/src/components/ui/` salvo `brand.tsx` (`layout/`).

| Componente | Archivo | Uso |
|---|---|---|
| `PageHeader` | `ds.tsx` | Título de pantalla, antetítulo, descripción, acciones a la derecha. |
| `Panel` | `ds.tsx` | Superficie blanca con filete; `title`, `description`, `actions`, `bodyClassName`. |
| `Toolbar` | `ds.tsx` | Filtros y acciones en una línea (`items-end`). |
| `Meter` | `ds.tsx` | Avance: riel de 6px, relleno `accent`, valor tabular a la derecha. |
| `Stat` | `ds.tsx` | Dato puntual: rótulo arriba, valor con jerarquía, nota debajo; `emphasis` para cifras de señal. |
| `Button` | `primitives.tsx` | `primary`, `outline`, `ghost`, `danger`, `quiet`, `onDark`; `sm`/`md`; `busy` deshabilita y muestra spinner. |
| `Field`, `Input`, `Select`, `PasswordInput` | `primitives.tsx` | Controles con rótulo, pista y error; altura táctil 44px en móvil, 40px en escritorio. |
| `Alert`, `SuccessNote` | `primitives.tsx` | Mensajes con icono y rol `alert`/`status`. |
| `ApiErrorNotice` | `error-notice.tsx` | Aviso de error de API: título, explicación, detalle, campos con error y acción correctiva. Envuelve `Alert`; es el único bloque de error de la app (§6). |
| `Badge` | `table.tsx` | Estado con texto. Tonos: `neutral`, `muted`, `info`, `success`, `warning`, `danger`. |
| `Table` | `table.tsx` | Tabla con cabecera `muted/70`, `divide-y`, `min-w-[560px]`. |
| `EmptyState`, `Spinner` | `table.tsx` | Estados vacío y de carga con `role="status"`. |
| `FormDrawer` | `form-drawer.tsx` | Panel lateral para crear/editar sin desplazar la pantalla: lateral derecho en escritorio (≥ md), pantalla completa en móvil; overlay, encabezado y pie fijos con Guardar/Cancelar, trampa de foco, cierre con Esc, aviso de cambios sin guardar y estado de error. Obligatorio para todo formulario de creación/edición futuro. |
| `BrandMark`, `BrandLockup` | `layout/brand.tsx` | Signo y lockup de marca. |

Tintes literales de insignia (únicos hex fuera de tokens): `info` `#EEF2FF`/`#DBE3FD`,
`success` `#E9F6EE`/`#CFE9D9`, `warning` `#FDF3E3`/`#F2E2C4`, `danger` `#FDECEB`/`#F6D5D2`.

### Clases utilitarias propias (`@layer components` en `globals.css`)

| Clase | Qué hace |
|---|---|
| `.panel` | Superficie blanca, filete 1px, radio 10px, sin sombra. |
| `.panel-flat` | Igual, con fondo `muted`. |
| `.label` | Rótulo de campo: 13px, peso 600. |
| `.blueprint` | Fondo `ink` con retícula de plano técnico (56px). |
| `.tnum` | Cifras tabulares. |

---

## 5. Checklist para una pantalla nueva

1. Reutilizar `PageHeader`, `Panel`, `Toolbar`, `Table`, `Badge`, `EmptyState`, `Spinner`. **No**
   crear un segundo patrón si ya existe uno equivalente.
2. Color solo por token semántico; nada de hex sueltos.
3. Importes, folios, pesos y porcentajes con `.tnum`.
4. Toda acción destructiva con `variant="danger"` y confirmación contextual; motivo cuando el
   backend lo exige (ADR-13 §7).
5. Estados vacío, de carga y de error explícitos; nunca datos ficticios en runtime.
6. Iconos Lucide con nombre accesible; **sin emojis** como iconos funcionales.
7. Responsive obligatorio: probar 375, 768, 1024 y 1440px. Controles táctiles ≥ 44×44px en móvil.
8. Navegación por teclado, foco visible en todo elemento interactivo, `aria-current` en la sección
   activa, foco restaurado al cerrar diálogos.
9. Nada de cálculo de saldo, margen o avance en la UI: el backend es la autoridad (ADR-13 §5, FRONT-14).
10. Permisos: la UI esconde lo no autorizado, pero la autorización real vive en el backend (ADR-03).

## 6. Errores de API (UX04)

Todo error que venga del backend se interpreta en un solo lugar:
`frontend/src/lib/api/errors.ts`.

| Pieza | Ubicación | Qué hace |
|---|---|---|
| `API_ERROR_CATALOG` | `lib/api/errors.ts` | Código del backend → título, explicación, categoría, severidad y acción correctiva. Cubre los 88 códigos del backend más los genéricos del filtro de excepciones. |
| `interpretApiError(error)` | `lib/api/errors.ts` | Normaliza el error a `{ code, title, explanation, detail, category, severity, action, fieldErrors, fields }`. Un solo punto de decisión para toda la app. |
| `ApiErrorNotice` | `components/ui/error-notice.tsx` | Aviso compartido: título, explicación, detalle, lista de campos y botón de acción correctiva. Envuelve `Alert`; ningún módulo dibuja su propio bloque de error. |
| `fieldError(error, prop)` | `lib/api/errors.ts` | Mensaje de una propiedad del DTO para mostrarlo junto al campo (`<Field error={...}>`). |

Reglas:

1. **Validación por campo**: el mensaje se muestra junto al campo, no solo en un aviso general. El
   backend es la autoridad: `details` del backend (array `"prop mensaje"` o mapa `prop → mensaje`)
   y la propiedad del DTO señalada por el catálogo (`field`) alimentan `fieldErrors`. El formulario
   permanece abierto y conserva lo capturado; no se borra lo escrito por el usuario.
2. **Acciones correctivas**: el catálogo declara la acción cuando existe (`Ir a Producción` para
   `PRODUCTION_INCOMPLETE`, `Ir al inicio de sesión` para sesión expirada). El aviso la ejecuta o
   la enlaza; el backend nunca se modifica para "darle paso" a la UI.
3. **Errores desconocidos**: el backend sigue siendo la autoridad y se muestra su mensaje seguro.
   El frontend nunca muestra SQL, stack traces, rutas internas ni secretos: si el mensaje parece
   interno (patrones de consulta, `node_modules`, `at … (`) se sustituye por un texto genérico.
4. **Sin duplicados**: si el mensaje del backend repite la explicación del catálogo, se muestra una
   sola vez. La lista resumida de campos aparece solo cuando falla más de un campo (el mensaje de un
   solo campo ya va junto a su control).
5. **Estados visuales**: los estados de error, éxito, carga y vacío usan `Alert`, `SuccessNote`,
   `Spinner` y `EmptyState` del catálogo de componentes. No hay colores ni iconos propios por módulo.

## 7. Fechas (patrón obligatorio)
Utilidades compartidas en `frontend/src/lib/dates.ts`, zona **America/Merida**:

- `formatDate(iso)` → `DD/MM/AAAA`. Para timestamps, usar `formatDateTime(iso)` → `DD/MM/AAAA HH:mm`.
- **Nunca** convertir a `Date` local del navegador ni usar `toISOString().slice()` para presentar:
  la parte textual `YYYY-MM-DD` se formatea directamente; los timestamps con `Intl` en zona fija.
  Esto evita desplazamientos de un día en clientes fuera de Merida.
- El backend conserva su formato ISO original; estas funciones solo presentan.
- Captura de fechas: usar el componente compartido `DateInput`
  (`frontend/src/components/ui/date-input.tsx`), que muestra **DD/MM/AAAA fijo**
  (máscara manual + calendario en español, zona America/Merida) independientemente
  del locale del navegador. Valor interno siempre ISO crudo `YYYY-MM-DD`; vacío = `""`.
  Preservar límites `min`/`max` (ISO) del calendario y validación. No usar inputs
  `type="date"` nativos para captura de negocio: su formato visible depende del
  locale del navegador (MM/DD/YYYY en en-US; causa raíz del bug BUG-FECHA-01).

## 8. Qué no hacer

- No introducir dark mode, PWA offline, animaciones complejas ni gráficas decorativas.
- No usar `emoji` como icono; no usar `aria-hidden` en el único elemento que porta el significado.
- No publicar logos, colores de marca definitivos ni claim de identidad corporativa: la paleta es
  propuesta inicial (ADR-13 §10).
- No duplicar reglas de negocio ni recalcular importes en el cliente.
- No modificar tokens o este documento sin actualizar la sección correspondiente aquí y en
  `globals.css` en el mismo cambio.
