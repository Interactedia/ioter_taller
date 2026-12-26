/**
 * Intérprete compartido de errores de API (UX04).
 *
 * El backend es la autoridad: el `code` que llega decide la categoría, el título
 * y la explicación. Aquí solo se traduce ese código a un texto comprensible y
 * se propone una acción correctiva; nunca se deduce una causa que el backend
 * no informó.
 *
 * Reglas (ADR-13 §5):
 * - No mostrar trazas, SQL, secretos ni nombres de recursos restringidos.
 * - No reintentar mutaciones: este módulo es puramente presentacional.
 * - Un código desconocido se muestra con el mensaje seguro del backend.
 */

export type ApiErrorCategory =
  | "business" // regla de negocio / estado del registro
  | "validation" // datos de entrada
  | "permission" // rol sin permisos
  | "session" // sesión o credenciales
  | "connectivity" // red o backend caído
  | "server"; // fallo del backend

export type ApiErrorSeverity = "error" | "warning" | "info";

export interface ApiErrorAction {
  label: string;
  /** Ruta global; si no hay ruta, el aviso espera un manejador del contexto. */
  href?: string;
}

export interface KnownApiError {
  /** Título corto en español. */
  title: string;
  /** Explicación del requisito incumplido, sin inventar causas. */
  explanation: string;
  category: ApiErrorCategory;
  severity?: ApiErrorSeverity;
  action?: ApiErrorAction;
  /**
   * Propiedad real del DTO que el código señala (p. ej. `netAmount`).
   * El mensaje del backend se muestra junto a ese campo.
   */
  field?: string;
}

export interface InterpretedApiError {
  code: string;
  title: string;
  explanation: string;
  /** Mensaje original del backend, si difiere de la explicación. */
  detail?: string;
  category: ApiErrorCategory;
  severity: ApiErrorSeverity;
  action?: ApiErrorAction;
  /** Errores de validación por campo del DTO (propiedad → mensaje). */
  fieldErrors: Record<string, string>;
  /** Lista de campos con error, en texto. */
  fields: string[];
}

const e = (
  title: string,
  explanation: string,
  category: ApiErrorCategory,
  extra?: Partial<KnownApiError>,
): KnownApiError => ({ title, explanation, category, ...extra });

/**
 * Catálogo de códigos reales emitidos por el backend (AppException + filtro
 * global) y por el propio BFF. Los códigos ausentes se muestran con el
 * mensaje seguro que devuelve el backend.
 */
export const API_ERROR_CATALOG: Record<string, KnownApiError> = {
  // ── Sesión y credenciales ────────────────────────────────────────────────
  UNAUTHENTICATED: e("Sesión requerida", "Debe iniciar sesión para continuar.", "session"),
  NOT_AUTHENTICATED: e(
    "Sesión requerida",
    "Su sesión no está activa o expiró. Inicie sesión de nuevo para continuar.",
    "session",
    { action: { label: "Ir al inicio de sesión", href: "/login" } },
  ),
  INVALID_CREDENTIALS: e(
    "Credenciales incorrectas",
    "El correo o la contraseña no coinciden con una cuenta activa.",
    "session",
  ),
  INVALID_CURRENT_PASSWORD: e(
    "Contraseña actual incorrecta",
    "La contraseña actual no coincide; escríbala de nuevo para confirmar su identidad.",
    "validation",
    { field: "currentPassword" },
  ),
  USER_INACTIVE: e(
    "Cuenta desactivada",
    "La cuenta está desactivada y no puede iniciar sesión.",
    "permission",
  ),
  RATE_LIMITED: e(
    "Demasiados intentos",
    "Se superó el límite de intentos. Espere unos minutos antes de volver a intentarlo.",
    "session",
    { severity: "warning" },
  ),

  // ── Permisos ─────────────────────────────────────────────────────────────
  FORBIDDEN: e(
    "Permiso denegado",
    "Su rol no tiene permiso para esta operación.",
    "permission",
    { severity: "warning" },
  ),
  ORIGIN_NOT_ALLOWED: e(
    "Origen no autorizado",
    "La solicitud no proviene de un origen permitido por la configuración.",
    "permission",
    { severity: "warning" },
  ),
  CSRF_INVALID: e(
    "Token de seguridad inválido",
    "La sesión de seguridad del formulario venció o no coincide. Recargue la página e intente de nuevo.",
    "session",
    { severity: "warning" },
  ),

  // ── Genéricos del backend (filtro de excepciones) ─────────────────────────
  NOT_FOUND: e(
    "Recurso no encontrado",
    "El recurso solicitado no existe o ya no está disponible.",
    "business",
  ),
  CONFLICT: e(
    "Conflicto con un registro existente",
    "Ya existe un registro con los mismos datos únicos.",
    "business",
  ),
  DEPENDENCY_UNAVAILABLE: e(
    "Dependencia no disponible",
    "Un servicio requerido no está disponible en este momento.",
    "connectivity",
  ),
  USER_NOT_FOUND: e(
    "Usuario no encontrado",
    "El usuario no existe o no está disponible.",
    "business",
  ),

  // ── Validación de entrada ───────────────────────────────────────────────
  VALIDATION_ERROR: e(
    "Datos por corregir",
    "El backend rechazó los datos enviados. Revise los campos marcados.",
    "validation",
  ),
  INVALID_PAYLOAD: e(
    "Solicitud inválida",
    "El cuerpo de la solicitud no cumple el formato esperado.",
    "validation",
  ),
  INVALID_QUERY: e(
    "Búsqueda inválida",
    "Los parámetros de la búsqueda no son válidos.",
    "validation",
  ),
  INVALID_ID: e(
    "Identificador inválido",
    "El identificador de la ruta no tiene un formato válido.",
    "validation",
  ),
  INVALID_DATE_RANGE: e(
    "Rango de fechas inválido",
    "La fecha inicial no puede ser posterior a la fecha final.",
    "validation",
  ),
  INVALID_RESPONSIBLE: e(
    "Responsable inválido",
    "El responsable indicado no es un usuario válido.",
    "validation",
    { field: "responsibleUserId" },
  ),
  REASON_REQUIRED: e(
    "Motivo obligatorio",
    "Esta operación exige un motivo; se registrará en el historial.",
    "validation",
    { field: "reason" },
  ),
  DOCUMENT_FILE_REQUIRED: e("Falta el archivo", "Debe adjuntar un archivo.", "validation"),

  // ── Conectividad y servidor ──────────────────────────────────────────────
  UPSTREAM_UNAVAILABLE: e(
    "El backend no está disponible",
    "No hay respuesta del servidor en este momento. Inténtelo más tarde.",
    "connectivity",
  ),
  UPSTREAM_TIMEOUT: e(
    "El backend no respondió a tiempo",
    "La operación tardó demasiado. Inténtelo de nuevo.",
    "connectivity",
  ),
  UPSTREAM_ERROR: e(
    "Error del backend",
    "El servidor devolvió un error sin detalle exploitable.",
    "server",
  ),
  INTERNAL_ERROR: e(
    "Error interno del servidor",
    "El servidor no pudo completar la operación.",
    "server",
  ),
  ERROR: e("Error del servidor", "El servidor no pudo completar la operación.", "server"),

  // ── Proyectos y transiciones de estado ───────────────────────────────────
  PRODUCTION_INCOMPLETE: e(
    "Falta producción para activar el proyecto",
    "Para activar el proyecto se requiere al menos una partida activa con etapas.",
    "business",
    { action: { label: "Ir a Producción" } },
  ),
  INVALID_TRANSITION: e(
    "Transición no permitida",
    "El proyecto no puede cambiar al estado solicitado desde su estado actual.",
    "business",
  ),
  PROJECT_IMMUTABLE: e(
    "Proyecto bloqueado",
    "En el estado actual del proyecto no se admiten cambios de producción.",
    "business",
  ),
  PROJECT_READ_ONLY: e(
    "Proyecto de solo lectura",
    "El proyecto está cerrado o bloqueado para este tipo de operación.",
    "business",
  ),
  PROJECT_FINANCIAL_LOCKED: e(
    "Cambios financieros bloqueados",
    "El proyecto tiene movimientos financieros que impiden modificar sus importes.",
    "business",
  ),
  PROJECT_NOT_FOUND: e("Proyecto no encontrado", "El proyecto no existe o no está disponible.", "business"),
  PROJECT_ITEM_NOT_FOUND: e("Partida no encontrada", "La partida indicada no existe en este proyecto.", "business"),
  PROJECT_STAGE_NOT_FOUND: e("Etapa no encontrada", "La etapa indicada no existe en esta partida.", "business"),
  PROJECT_NOT_SETTLED: e(
    "Proyecto con saldo pendiente",
    "El proyecto aún tiene saldo por cobrar.",
    "business",
    { severity: "warning" },
  ),
  PROJECT_HAS_PAYMENTS: e(
    "El proyecto tiene cobros",
    "No se puede eliminar o cancelar un proyecto con cobros registrados.",
    "business",
  ),
  PROJECT_PENDING_EXPENSES: e(
    "El proyecto tiene gastos pendientes",
    "Hay gastos registrados que impiden la operación.",
    "business",
  ),
  PROJECT_NOT_PAYABLE: e(
    "Proyecto no pagable",
    "El proyecto no admite cobros en su estado actual.",
    "business",
  ),
  PROJECT_NOT_EXPENSIBLE: e(
    "Proyecto no admitting gastos",
    "El proyecto no admite gastos en su estado actual.",
    "business",
  ),
  PROJECT_NOT_TIMEABLE: e(
    "Proyecto sin horas admitidas",
    "El proyecto no admite registro de horas en su estado actual.",
    "business",
  ),
  PROJECT_REMAINING_ESTIMATE_NOT_ZERO: e(
    "Queda estimación de costo",
    "La estimación de costo restante debe ser cero para continuar.",
    "business",
  ),
  PROJECT_REMAINING_ESTIMATE_UNKNOWN: e(
    "Estimación de costo desconocida",
    "No hay estimación de costo registrada para decidir esta operación.",
    "business",
  ),

  // ── Producción ───────────────────────────────────────────────────────────
  ITEM_HAS_RECORDS: e(
    "La partida ya tiene etapas o tareas",
    "No se puede eliminar una partida con etapas o tareas; cancele la partida.",
    "business",
    { action: { label: "Ir a Producción" } },
  ),
  ITEM_ALREADY_CANCELLED: e("Partida cancelada", "La partida ya está cancelada.", "business"),
  ITEM_CANCELLED: e("Partida cancelada", "La partida está cancelada y no admite cambios.", "business"),
  ITEM_COMPLETED: e("Partida completada", "La partida está completada y no admite cambios.", "business"),
  ITEM_NOT_FOUND: e("Partida no encontrada", "La partida no existe o no está disponible.", "business"),
  STAGE_IMMUTABLE: e(
    "Etapa bloqueada",
    "La etapa no admite cambios en el estado actual de la partida.",
    "business",
  ),
  STAGE_COMPLETED: e("Etapa completada", "La etapa ya está completada.", "business"),
  STAGE_TASKS_PENDING: e(
    "La etapa tiene tareas pendientes",
    "Complete o cancele las tareas antes de continuar.",
    "business",
  ),
  STAGE_HAS_TASKS: e(
    "La etapa tiene tareas",
    "No se puede eliminar una etapa que ya tiene tareas.",
    "business",
  ),
  STAGE_HAS_PROGRESS: e(
    "La etapa tiene avance",
    "La etapa ya registró avance; no puede eliminarse.",
    "business",
  ),
  STAGE_SKIPPED: e("Etapa omitida", "La etapa está omitida y no admite cambios.", "business"),
  STAGE_NOT_FOUND: e("Etapa no encontrada", "La etapa no existe o no está disponible.", "business"),
  LAST_APPLICABLE_STAGE: e(
    "Última etapa aplicable",
    "No se puede modificar la última etapa aplicable del proyecto.",
    "business",
  ),
  TASK_DONE_IMMUTABLE: e("Tarea completada", "La tarea está completada y no admite cambios.", "business"),
  TASK_NOT_FOUND: e("Tarea no encontrada", "La tarea no existe o no está disponible.", "business"),
  TASK_DONE: e("Tarea completada", "La tarea está completada y no admite cambios.", "business"),

  // ── Cobros ───────────────────────────────────────────────────────────────
  PAYMENT_EXCEEDS_BALANCE: e(
    "El cobro excede el saldo",
    "El importe del cobro es mayor que el saldo por cobrar del proyecto.",
    "business",
  ),
  PAYMENT_AMOUNT_INVALID: e(
    "Importe de cobro inválido",
    "El importe debe ser un número decimal positivo.",
    "validation",
    { field: "amount" },
  ),
  PAYMENT_DATE_IN_FUTURE: e(
    "Fecha de cobro futura",
    "La fecha del cobro no puede ser posterior a hoy.",
    "validation",
    { field: "paidOn" },
  ),
  PAYMENT_ALREADY_VOIDED: e("Cobro anulado", "El cobro ya fue anulado.", "business"),
  PAYMENT_NOT_FOUND: e("Cobro no encontrado", "El cobro no existe o no está disponible.", "business"),
  SALE_BELOW_COLLECTED: e(
    "Venta menor a lo cobrado",
    "El importe de venta no puede ser menor a lo ya cobrado.",
    "business",
  ),

  // ── Gastos ───────────────────────────────────────────────────────────────
  EXPENSE_AMOUNT_INVALID: e(
    "Importe de gasto inválido",
    "El importe debe ser un número decimal positivo.",
    "validation",
    { field: "netAmount" },
  ),
  EXPENSE_TAX_INVALID: e("IVA de gasto inválido", "El IVA debe ser un número decimal válido.", "validation",
    { field: "taxAmount" },
  ),
  EXPENSE_TAX_EXCEEDS: e(
    "IVA mayor al importe",
    "El IVA del gasto no puede ser mayor que el importe del gasto.",
    "business",
    { field: "nonRecoverableTax" },
  ),
  EXPENSE_DATE_IN_FUTURE: e(
    "Fecha de gasto futura",
    "La fecha del gasto no puede ser posterior a hoy.",
    "validation",
    { field: "incurredOn" },
  ),
  EXPENSE_PAID_DATE_IN_FUTURE: e(
    "Fecha de pago futura",
    "La fecha de pago no puede ser posterior a hoy.",
    "validation",
    { field: "paidOn" },
  ),
  EXPENSE_PAID_DATE_INVALID: e(
    "Fecha de pago inválida",
    "La fecha de pago no puede ser anterior a la fecha del gasto.",
    "validation",
    { field: "paidOn" },
  ),
  EXPENSE_ALREADY_PAID: e("Gasto ya pagado", "El gasto ya está pagado.", "business"),
  EXPENSE_ALREADY_VOIDED: e("Gasto anulado", "El gasto ya fue anulado.", "business"),
  EXPENSE_VOIDED: e("Gasto anulado", "El gasto está anulado y no admite cambios.", "business"),
  EXPENSE_VOID_REASON_REQUIRED: e(
    "Motivo de anulación obligatorio",
    "La anulación de un gasto exige un motivo.",
    "validation",
    { field: "reason" },
  ),
  EXPENSE_NOT_FOUND: e("Gasto no encontrado", "El gasto no existe o no está disponible.", "business"),
  EXPENSE_ITEM_CANCELLED: e(
    "Partida cancelada",
    "No se pueden registrar gastos en una partida cancelada.",
    "business",
  ),
  EXPENSE_ITEM_PROJECT_MISMATCH: e(
    "La partida no pertenece al proyecto",
    "La partida indicada no pertenece al proyecto del gasto.",
    "business",
  ),

  // ── Horas y trabajadores ────────────────────────────────────────────────
  TIME_MINUTES_INVALID: e(
    "Minutos inválidos",
    "Los minutos deben ser un número entero positivo.",
    "validation",
    { field: "minutes" },
  ),
  TIME_DATE_IN_FUTURE: e(
    "Fecha de trabajo futura",
    "La fecha del trabajo no puede ser posterior a hoy.",
    "validation",
    { field: "workedOn" },
  ),
  TIME_DAILY_LIMIT_EXCEEDED: e(
    "Límite diario excedido",
    "Ya se registró el máximo de minutos permitidos para ese trabajador en ese día.",
    "business",
    { field: "minutes" },
  ),
  TIME_ENTRY_ALREADY_VOIDED: e("Hora anulada", "El registro de horas ya fue anulado.", "business"),
  TIME_ENTRY_NOT_FOUND: e("Hora no encontrada", "El registro de horas no existe o no está disponible.", "business"),
  TIME_VOID_REASON_REQUIRED: e(
    "Motivo de anulación obligatorio",
    "La anulación de horas exige un motivo.",
    "validation",
    { field: "reason" },
  ),
  TIME_ITEM_CANCELLED: e(
    "Partida cancelada",
    "No se pueden registrar horas en una partida cancelada.",
    "business",
  ),
  TIME_ITEM_PROJECT_MISMATCH: e(
    "La partida no pertenece al proyecto",
    "La partida indicada no pertenece al proyecto del registro de horas.",
    "business",
  ),
  TIME_STAGE_ITEM_MISMATCH: e(
    "La etapa no pertenece a la partida",
    "La etapa indicada no pertenece a la partida del registro de horas.",
    "business",
  ),
  TIME_STAGE_REQUIRES_ITEM: e(
    "La etapa requiere partida",
    "Debe elegir una partida antes de registrar horas en una etapa.",
    "validation",
    { field: "itemId" },
  ),
  TIME_STAGE_SKIPPED: e(
    "Etapa omitida",
    "No se pueden registrar horas en una etapa omitida.",
    "business",
  ),
  WORKER_DEACTIVATED: e(
    "Trabajador desactivado",
    "El trabajador está desactivado y no admite nuevos registros.",
    "business",
  ),
  WORKER_ALREADY_DEACTIVATED: e("Trabajador ya desactivado", "El trabajador ya estaba desactivado.", "business"),
  WORKER_NAME_EXISTS: e(
    "Nombre de trabajador repetido",
    "Ya existe un trabajador con ese nombre.",
    "validation",
    { field: "name" },
  ),
  WORKER_NOT_FOUND: e("Trabajador no encontrado", "El trabajador no existe o no está disponible.", "business"),
  WORKER_RATE_DUPLICATE: e(
    "Tarifa duplicada",
    "Ya existe una tarifa vigente con la misma fecha de vigencia.",
    "validation",
    { field: "effectiveFrom" },
  ),
  WORKER_RATE_NOT_APPLICABLE: e(
    "Tarifa no aplicable",
    "No hay una tarifa vigente para la fecha del trabajo registrado.",
    "business",
  ),

  // ── Clientes, proveedores y catálogos ────────────────────────────────────
  CUSTOMER_ARCHIVED: e("Cliente archivado", "El cliente está archivado y no admite cambios.", "business"),
  CUSTOMER_ALREADY_ARCHIVED: e("Cliente ya archivado", "El cliente ya estaba archivado.", "business"),
  CUSTOMER_NOT_FOUND: e("Cliente no encontrado", "El cliente no existe o no está disponible.", "business"),
  SUPPLIER_ARCHIVED: e("Proveedor archivado", "El proveedor está archivado y no admite cambios.", "business"),
  SUPPLIER_ALREADY_ARCHIVED: e("Proveedor ya archivado", "El proveedor ya estaba archivado.", "business"),
  SUPPLIER_NOT_FOUND: e("Proveedor no encontrado", "El proveedor no existe o no está disponible.", "business"),
  EXPENSE_CATEGORY_ARCHIVED: e(
    "Categoría archivada",
    "La categoría está archivada y no admite cambios.",
    "business",
  ),
  EXPENSE_CATEGORY_ALREADY_ARCHIVED: e(
    "Categoría ya archivada",
    "La categoría ya estaba archivada.",
    "business",
  ),
  EXPENSE_CATEGORY_NAME_TAKEN: e(
    "Nombre de categoría repetido",
    "Ya existe una categoría con ese nombre.",
    "validation",
    { field: "name" },
  ),
  EXPENSE_CATEGORY_NOT_FOUND: e(
    "Categoría no encontrada",
    "La categoría no existe o no está disponible.",
    "business",
  ),
  TEMPLATE_ALREADY_ARCHIVED: e("Plantilla ya archivada", "La plantilla ya estaba archivada.", "business"),
  TEMPLATE_NOT_FOUND: e("Plantilla no encontrada", "La plantilla no existe o no está disponible.", "business"),
  POSITIONS_DUPLICATED: e(
    "Posiciones repetidas",
    "La plantilla ya contiene una partida con ese nombre.",
    "validation",
    { field: "stages" },
  ),
  REORDER_CONFLICT: e(
    "Orden en conflicto",
    "El orden solicitado choca con el estado actual de la plantilla.",
    "business",
  ),
  REORDER_INVALID: e("Orden inválido", "La posición solicitada no es válida.", "validation"),
  LAST_ACTIVE_ADMIN: e(
    "Último administrador activo",
    "No se puede desactivar al único administrador activo del sistema.",
    "business",
  ),

  // ── Documentos y almacenamiento ──────────────────────────────────────────
  DOCUMENT_EMPTY: e("Archivo vacío", "El archivo adjunto no tiene contenido.", "validation"),
  DOCUMENT_NAME_INVALID: e("Nombre de archivo inválido", "El nombre del archivo no es válido.", "validation"),
  DOCUMENT_TYPE_INVALID: e("Tipo de documento inválido", "Ese tipo de documento no está admitido.", "validation"),
  DOCUMENT_TYPE_NOT_ALLOWED: e(
    "Tipo de documento no admitido",
    "Ese tipo de documento no está permitido.",
    "validation",
  ),
  DOCUMENT_TOO_LARGE: e(
    "Archivo demasiado grande",
    "El archivo supera el límite de 25 MiB.",
    "validation",
  ),
  DOCUMENT_MIME_MISMATCH: e(
    "Contenido y extensión no coinciden",
    "El contenido del archivo no corresponde a su extensión.",
    "validation",
  ),
  DOCUMENT_CLASSIFICATION_REQUIRED: e(
    "Clasificación requerida",
    "Debe indicar a qué se asocia el documento.",
    "validation",
    { field: "classification" },
  ),
  DOCUMENT_ASSOCIATION_INVALID: e(
    "Asociación inválida",
    "El documento no se puede asociar a ese registro.",
    "validation",
  ),
  DOCUMENT_ASSOCIATION_MISMATCH: e(
    "Asociación incorrecta",
    "El documento no pertenece a la entidad indicada.",
    "business",
  ),
  DOCUMENT_PERSIST_FAILED: e(
    "No se pudo registrar el documento",
    "El archivo se subió pero no se pudo registrar el movimiento.",
    "server",
  ),
  FINANCIAL_DOCUMENT_IMMUTABLE: e(
    "Documento financiero inmutable",
    "El documento está ligado a un movimiento financiero y no puede modificarse.",
    "business",
  ),
  STORAGE_INCONSISTENT: e(
    "Archivo inconsistente",
    "El registro y el archivo guardado no coinciden.",
    "server",
  ),
  STORAGE_READ_FAILED: e("No se pudo leer el archivo", "El archivo no pudo descargarse.", "server"),
  STORAGE_WRITE_FAILED: e("No se pudo guardar el archivo", "El archivo no pudo guardarse.", "server"),
  STORAGE_UNAVAILABLE: e(
    "Almacenamiento no disponible",
    "El servicio de archivos no está disponible en este momento.",
    "connectivity",
  ),
  STORAGE_ORPHANED_OBJECT: e(
    "Archivo sin registro",
    "El archivo guardado no tiene un movimiento asociado.",
    "server",
  ),

  // ── Idempotencia ─────────────────────────────────────────────────────────
  IDEMPOTENCY_KEY_CONFLICT: e(
    "Solicitud duplicada",
    "Ya existe una operación con la misma clave de idempotencia y distinto contenido.",
    "business",
  ),
};

/** Etiquetas legibles de los campos del backend para los errores de validación. */
const FIELD_LABELS: Record<string, string> = {
  name: "Nombre",
  description: "Descripción",
  email: "Correo",
  role: "Rol",
  password: "Contraseña",
  newPassword: "Nueva contraseña",
  customerId: "Cliente",
  customer: "Cliente",
  supplierId: "Proveedor",
  categoryId: "Categoría",
  itemId: "Partida",
  stageId: "Etapa",
  taskId: "Tarea",
  templateId: "Plantilla",
  workerId: "Trabajador",
  projectId: "Proyecto",
  responsibleUserId: "Responsable",
  folio: "Folio",
  saleAmount: "Importe de venta",
  saleTax: "IVA de venta",
  budgetAmount: "Presupuesto",
  remainingCostEstimate: "Estimación de costo restante",
  startDate: "Fecha de inicio",
  dueDate: "Fecha de entrega",
  date: "Fecha",
  paidDate: "Fecha de pago",
  workedDate: "Fecha de trabajo",
  effectiveFrom: "Vigencia desde",
  amount: "Importe",
  tax: "IVA",
  minutes: "Minutos",
  weight: "Peso relativo",
  reason: "Motivo",
  specialty: "Especialidad",
  contactName: "Contacto",
  phone: "Teléfono",
  hourlyRate: "Tarifa por hora",
  documentType: "Tipo de documento",
  // Propiedades reales de los DTO del backend.
  currentPassword: "Contraseña actual",
  netAmount: "Importe neto",
  taxAmount: "Impuesto registrado",
  nonRecoverableTax: "Impuesto no recuperable",
  incurredOn: "Fecha incurrida",
  paidOn: "Fecha de pago",
  workedOn: "Fecha trabajada",
  classification: "Clasificación",
  stages: "Etapas",
  method: "Método de pago",
  notes: "Notas",
  reference: "Referencia",
  clientRequestId: "Clave de idempotencia",
  position: "Posición",
};

/** Traducción de los mensajes de class-validator que devuelve el backend. */
function translateValidation(message: string): string {
  const m = message.trim();
  if (m.includes("should not exist")) return "Campo no permitido.";
  if (m.includes("should not be empty")) return "Es obligatorio.";
  if (m.includes("must be a UUID")) return "No es un identificador válido.";
  if (m.includes("must be a date string") || m.includes("must be a valid ISO")) return "No es una fecha válida.";
  if (m.includes("must be an enum value")) return "Valor no válido.";
  if (m.includes("must be one of the following values")) return "Valor no válido.";
  if (m.includes("must be longer than or equal to")) {
    const n = m.match(/(\d+)\s+characters/)?.[1];
    return n ? `Debe tener al menos ${n} caracteres.` : "Es demasiado corto.";
  }
  if (m.includes("must be shorter than or equal to")) {
    const n = m.match(/(\d+)\s+characters/)?.[1];
    return n ? `No puede exceder ${n} caracteres.` : "Es demasiado largo.";
  }
  if (m.includes("must be an integer number")) return "Debe ser un número entero.";
  if (m.includes("must be a number")) return "Debe ser numérico.";
  if (m.includes("must be a string")) return "Debe ser texto.";
  if (m.includes("must match")) return "El formato no es válido.";
  return m;
}

/**
 * Convierte `details` del backend en errores por campo.
 * Acepta dos formatos: `["propName mensaje", ...]` (ValidationPipe del backend)
 * y `{ propName: "mensaje" }` (validación del BFF).
 */
export function fieldErrorsFromDetails(details: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (Array.isArray(details)) {
    for (const raw of details) {
      if (typeof raw !== "string") continue;
      const match = /^([A-Za-z][A-Za-z0-9_]*)\s+(.*)$/.exec(raw.trim());
      if (!match) continue;
      const [, prop, rest] = match;
      out[prop] = translateValidation(rest);
    }
    return out;
  }
  if (details && typeof details === "object") {
    for (const [prop, message] of Object.entries(details as Record<string, unknown>)) {
      if (typeof message === "string" && message) out[prop] = message;
    }
  }
  return out;
}

/** Etiqueta legible de una propiedad del DTO. */
export function fieldLabel(prop: string): string {
  return FIELD_LABELS[prop] ?? prop;
}

/** Extrae el código y el mensaje seguro de un error de la API. */
function readError(error: unknown): { code: string; message: string; status?: number; details?: unknown } {
  if (error && typeof error === "object") {
    const e = error as { code?: unknown; message?: unknown; status?: unknown; details?: unknown };
    const code = typeof e.code === "string" && e.code ? e.code : "UNKNOWN";
    const message = typeof e.message === "string" && e.message ? e.message : "";
    const status = typeof e.status === "number" ? e.status : undefined;
    return { code, message, status, details: e.details };
  }
  return { code: "UNKNOWN", message: "", status: undefined, details: undefined };
}

function categoryByStatus(status: number | undefined, code: string): ApiErrorCategory {
  if (code === "UPSTREAM_UNAVAILABLE" || code === "UPSTREAM_TIMEOUT" || code === "STORAGE_UNAVAILABLE") {
    return "connectivity";
  }
  if (status === 401) return "session";
  if (status === 403) return "permission";
  if (status === 400 || status === 422) return "validation";
  if (status === 404 || status === 409) return "business";
  if (status !== undefined && status >= 500) return "server";
  return "business";
}

/**
 * El frontend nunca muestra detalles internos (SQL, stack traces, rutas o
 * secretos). Si el mensaje del backend parece interno, se sustituye por un
 * texto seguro genérico.
 */
const INTERNAL_PATTERNS = [
  /\bSELECT\b[\s\S]*\bFROM\b/i,
  /\b(INSERT|UPDATE|DELETE)\b[\s\S]*\b(INTO|FROM|SET)\b/i,
  /PrismaClient\w*Error/,
  /\bnode_modules\b/,
  /(^|\n)\s*at\s+\S+\s+\(/,
  /(^|\n)\s*at\s+[\w.]+ \(/,
  /\/home\/|\/usr\/lib|\/var\/www|[A-Z]:\\/,
  /\b(error|exception)\s*:\s*\{/i,
  /Nest\w*Exception|QueryFailedError|ECONNREFUSED/,
];

function safeMessageFor(message: string, category: ApiErrorCategory): string {
  if (!message) return "";
  if (category === "server") return "El servidor no pudo completar la operación.";
  if (INTERNAL_PATTERNS.some((pattern) => pattern.test(message))) {
    return "La operación no pudo completarse; contacte al administrador.";
  }
  return message;
}

/** Compara mensajes ignorando acentos, mayúsculas y puntuación final. */
function normalize(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[.!?:;\s]+$/g, "");
}

/**
 * Un mensaje es redundante si dice lo mismo que el otro con distinta
 * puntuación o redacción (mismo significado, no texto idéntico).
 */
function repeats(a: string, b: string): boolean {
  const na = normalize(a);
  const nb = normalize(b);
  if (!na || !nb) return false;
  if (na === nb || na.includes(nb) || nb.includes(na)) return true;
  const wa = new Set(na.split(" ").filter((w) => w.length > 3));
  const wb = new Set(nb.split(" ").filter((w) => w.length > 3));
  if (wb.size === 0) return false;
  let shared = 0;
  for (const w of wb) if (wa.has(w)) shared += 1;
  return shared / wb.size >= 0.6;
}

/**
 * Interpreta cualquier error de API y devuelve título, explicación, categoría,
 * acción correctiva y errores por campo. Nunca lanza.
 */export function interpretApiError(error: unknown): InterpretedApiError {
  const { code, message, status, details } = readError(error);
  const known = API_ERROR_CATALOG[code];
  const fieldErrors = fieldErrorsFromDetails(details);

  if (known) {
    const fields = Object.keys(fieldErrors);
    // El mensaje del backend se muestra, pero nunca con contenido interno.
    const safe = safeMessageFor(message, known.category);
    const detailMessage = safe === message ? message : safe;
    const explanation =
      known.category === "validation" && fields.length > 0
        ? `${known.explanation} Campos: ${fields.map(fieldLabel).join(", ")}.`
        : known.explanation;
    // Si el mensaje del backend repite la explicación, no se muestra dos veces.
    const redundant = detailMessage ? repeats(detailMessage, explanation) : false;
    // Código conocido que señala una propiedad concreta del DTO: el mensaje
    // seguro del backend se muestra junto a ese campo.
    const withField = { ...fieldErrors };
    if (known.field && detailMessage && !withField[known.field]) {
      withField[known.field] = detailMessage;
    }
    const allFields = Object.keys(withField);
    return {
      code,
      title: known.title,
      explanation,
      detail: detailMessage && !redundant ? detailMessage : undefined,
      category: known.category,
      severity: known.severity ?? "error",
      action: known.action,
      fieldErrors: withField,
      fields: allFields,
    };
  }

  // Código desconocido: el backend sigue siendo la autoridad; se muestra su
  // mensaje sanitizado sin inventar la causa.
  const category = categoryByStatus(status, code);
  const safeMessage = safeMessageFor(message, category);
  return {
    code,
    title:
      category === "validation"
        ? "Datos por corregir"
        : category === "permission"
          ? "Permiso denegado"
          : category === "session"
            ? "Sesión requerida"
            : category === "connectivity"
              ? "Sin conexión con el backend"
              : category === "server"
                ? "Error del servidor"
                : "No se pudo completar la acción",
    explanation:
      safeMessage || "La operación fue rechazada. Revise los datos e intente de nuevo.",
    detail: undefined,
    category,
    severity: category === "permission" ? "warning" : "error",
    action:
      category === "session" ? { label: "Ir al inicio de sesión", href: "/login" } : undefined,
    fieldErrors,
    fields: Object.keys(fieldErrors),
  };
}

/** Mensaje de una línea para contextos que no admiten bloque (toasts, texto). */
export function errorMessage(error: unknown): string {
  const info = interpretApiError(error);
  return info.detail ? `${info.explanation} ${info.detail}` : info.explanation;
}

/**
 * Error de validación del backend para una propiedad del DTO, listo para
 * mostrarse junto al campo. Devuelve `undefined` si el backend no señaló ese
 * campo (el mensaje del cliente sigue mandando).
 */
export function fieldError(error: unknown, prop: string): string | undefined {
  return interpretApiError(error).fieldErrors[prop];
}
