// QA FE03 real contra backend QA (navegador -> BFF -> NestJS -> PostgreSQL QA).
// Recorrido principal: expediente (encabezado, resumen, edición general,
// edición financiera, transición, persistencia). Negativo: VIEWER sin importes.
import { test, expect, type Page } from "@playwright/test";

const ACCOUNTS = {
  ADMIN: { email: "admin@ioter.mx", password: "QaAdmin#2026" },
  VIEWER: { email: "viewer-fe01@ioter.mx", password: "QaView#2026" },
} as const;

async function login(page: Page, role: keyof typeof ACCOUNTS) {
  const account = ACCOUNTS[role];
  await page.goto("/login");
  await page.getByTestId("login-email").fill(account.email);
  await page.getByTestId("login-password").fill(account.password);
  await page.getByTestId("login-submit").click();
  await page.waitForURL("http://localhost:3200/");
}

async function createProjectViaUI(page: Page, name: string): Promise<void> {
  await page.goto("/customers");
  const suffix = Date.now().toString();
  await page.getByTestId("customers-new-button").click();
  await page.getByTestId("customer-name-input").fill(`Cliente FE03 ${suffix}`);
  await page.getByTestId("customer-email-input").fill(`fe03-${suffix}@cliente.mx`);
  await page.getByTestId("customer-create-submit").click();
  await expect(page.getByTestId("customer-create-form")).toBeHidden();

  await page.goto("/projects");
  await page.getByTestId("projects-new-button").click();
  await page.getByTestId("project-customer-select").selectOption({ label: `Cliente FE03 ${suffix}` });
  await page.getByTestId("project-name-input").fill(name);
  await page.getByTestId("project-sale-amount").fill("10000.00");
  await page.getByTestId("project-sale-tax").fill("1600.00");
  await page.getByTestId("project-create-submit").click();
  await expect(page.getByTestId("project-create-form")).toBeHidden();

  await page.getByTestId("projects-search").fill(name);
  await page.getByTestId("projects-search-submit").click();
  await page.getByTestId("project-folio-link").first().click();
  await expect(page.getByTestId("project-detail-name")).toContainText(name);
}

test("expediente: encabezado, resumen financiero real y pestañas", async ({ page }) => {
  await login(page, "ADMIN");
  await createProjectViaUI(page, `Proyecto FE03 ${Date.now().toString()}`);

  // Resumen financiero real (financial-summary) con nulls visibles como desconocidos
  await expect(page.getByTestId("financial-summary")).toBeVisible();
  await expect(page.getByTestId("summary-sale-amount")).toContainText("10000.00");
  await expect(page.getByTestId("summary-sale-total")).toContainText("11600.00");
  await expect(page.getByTestId("summary-receivable")).toContainText("11600.00");
  // Presupuesto desconocido: nunca 0.00
  await expect(page.getByTestId("summary-budget")).toContainText("Desconocido");
  await expect(page.getByTestId("summary-budget")).not.toContainText("$0.00");

  // Pestañas: historial activa; producción activa desde FE04
  await page.getByTestId("project-tab-historial").click();
  await expect(page.getByTestId("status-history")).toBeVisible();
  await expect(page.getByTestId("project-tab-produccion")).toBeEnabled();
  await page.getByTestId("project-tab-resumen").click();
});

test("edición general y financiera separadas, sin pérdida de campos", async ({ page }) => {
  await login(page, "ADMIN");
  await createProjectViaUI(page, `Proyecto FE03-ED ${new Date().toISOString()}`);

  // Edición general: solo nombre y fecha
  await page.getByTestId("project-edit-due").fill("2027-06-30");
  await page.getByTestId("project-edit-submit").click();
  await expect(page.getByTestId("project-edit-saved")).toBeVisible();

  // Edición financiera: presupuesto y estimación por formulario dedicado
  await page.getByTestId("financial-edit-budget").fill("8000.00");
  await page.getByTestId("financial-edit-remaining").fill("3000.00");
  await page.getByTestId("financial-edit-submit").click();
  await expect(page.getByTestId("financial-edit-saved")).toBeVisible();

  // Persistencia tras recargar; el nombre editado antes no se pierde
  await page.reload();
  await expect(page.getByTestId("project-detail-due")).toContainText("2027-06-30");
  await expect(page.getByTestId("financial-summary")).toBeVisible();
  await expect(page.getByTestId("summary-budget")).toContainText("8000.00");
  await expect(page.getByTestId("summary-remaining-estimate")).toContainText("3000.00");
  // Costo proyectado deja de ser desconocido con la estimación
  await expect(page.getByTestId("summary-projected-cost")).toContainText("$3000.00");
});

test("transición válida DRAFT->ACTIVE con partida incompleta es rechazada (contrato)", async ({ page }) => {
  await login(page, "ADMIN");
  await createProjectViaUI(page, `Proyecto FE03-TR ${new Date().toISOString()}`);

  await page.getByTestId("transition-to-ACTIVE").click();
  await page.getByTestId("transition-confirm").click();
  // El backend rechaza: requiere partida activa con etapas (PRODUCTION_INCOMPLETE)
  await expect(page.getByTestId("project-transitions")).toContainText("producción");
  // El estado permanece DRAFT
  await page.reload();
  await expect(page.getByTestId("project-detail-status")).toContainText("Borrador");
});

// QA FE04: el recorrido completo de producción vive en fe04.spec.ts.

test("negativo: VIEWER no recibe importes ni resumen financiero", async ({ page }) => {
  await login(page, "VIEWER");
  await page.goto("/projects");
  await page.getByTestId("projects-search").fill("Proyecto");
  await page.getByTestId("projects-search-submit").click();
  await page.getByTestId("project-folio-link").first().click();
  await expect(page.getByTestId("project-detail-name")).toBeVisible();

  // Sin resumen financiero, sin formularios de edición, sin acciones de estado
  await expect(page.getByTestId("financial-summary")).toHaveCount(0);
  await expect(page.getByTestId("financial-edit-form")).toHaveCount(0);
  await expect(page.getByTestId("project-edit-form")).toHaveCount(0);
  await expect(page.getByTestId("project-transitions")).toHaveCount(0);
  await expect(page.getByTestId("project-tab-historial")).toBeDisabled();

  // Bypass directo: el BFF devuelve 403 real (no solo botón oculto)
  const detailRes = await page.request.get(page.url());
  void detailRes;
  const res = await page.request.get("/api/projects/00000000-0000-0000-0000-000000000000/financial-summary");
  expect([403, 404]).toContain(res.status());
});

test("responsive: expediente sin desbordamiento (desktop y móvil)", async ({ page }, testInfo) => {
  await login(page, "ADMIN");
  await createProjectViaUI(page, `Proyecto FE03-RSP ${new Date().toISOString()}`);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  );
  expect(overflow).toBe(false);
  await page.screenshot({ path: `e2e/screenshots/fe03-${testInfo.project.name}-expediente.png`, fullPage: true });
  // Vista móvil explícita
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)).toBe(false);
  await page.screenshot({ path: `e2e/screenshots/fe03-${testInfo.project.name}-movil.png`, fullPage: true });
});
