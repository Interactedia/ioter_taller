// QA FE02 real contra backend QA (sin page.route que simule endpoints; ADR-13 §11).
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

// ─── Recorrido principal (packet: PRIMARY_SCENARIO) ───
test("recorrido principal: crear cliente, crear proyecto, listar, editar y persistir", async ({ page }) => {
  await login(page, "ADMIN");
  const suffix = Date.now().toString();

  // Navegación activa: Clientes y Proyectos visibles
  await expect(page.getByTestId("sidebar-nav")).toContainText("Clientes");
  await expect(page.getByTestId("sidebar-nav")).toContainText("Proyectos");

  // 1. Clientes: ir, crear
  await page.goto("/customers");
  await expect(page.getByTestId("customers-new-button")).toBeVisible();
  await page.getByTestId("customers-new-button").click();
  await page.getByTestId("customer-name-input").fill(`Cliente UI ${suffix}`);
  await page.getByTestId("customer-email-input").fill(`ui${suffix}@cliente.mx`);
  await page.getByTestId("customer-create-submit").click();
  await expect(page.getByTestId("customer-create-form")).toBeHidden();
  await expect(page.getByTestId("customers-search")).toBeVisible();

  // 2. Encontrarlo en el listado
  await page.getByTestId("customers-search").fill(`ui${suffix}@cliente.mx`);
  await page.getByTestId("customers-search-submit").click();
  const link = page.getByTestId("customer-name-link").first();
  await expect(link).toBeVisible();

  // 3. Consultar y editar cliente
  await link.click();
  await page.getByTestId("customer-edit-phone").fill("5550001111");
  await page.getByTestId("customer-edit-submit").click();
  await expect(page.getByTestId("customer-edit-saved")).toBeVisible();

  // 4. Proyectos: crear asociado al cliente
  await page.goto("/projects");
  await page.getByTestId("projects-new-button").click();
  const select = page.getByTestId("project-customer-select");
  await select.selectOption({ label: `Cliente UI ${suffix}` });
  await page.getByTestId("project-name-input").fill(`Proyecto UI ${suffix}`);
  await page.getByTestId("project-sale-amount").fill("12000.00");
  await page.getByTestId("project-sale-tax").fill("1920.00");
  await page.getByTestId("project-create-submit").click();
  await expect(page.getByTestId("project-create-form")).toBeHidden();

  // 5. Encontrarlo en el listado con búsqueda por folio/nombre
  await page.getByTestId("projects-search").fill(`Proyecto UI ${suffix}`);
  await page.getByTestId("projects-search-submit").click();
  const folioLink = page.getByTestId("project-folio-link").first();
  await expect(folioLink).toBeVisible();

  // 6. Consultar y editar proyecto
  await folioLink.click();
  await expect(page.getByTestId("project-detail-name")).toContainText(`Proyecto UI ${suffix}`);
  await page.getByTestId("project-edit-due").fill("2027-03-15");
  await page.getByTestId("project-edit-submit").click();
  await expect(page.getByTestId("project-edit-saved")).toBeVisible();

  // 7. Recargar y comprobar persistencia
  await page.reload();
  await expect(page.getByTestId("project-detail-name")).toContainText(`Proyecto UI ${suffix}`);
  await expect(page.getByTestId("project-detail-due")).toContainText("2027-03-15");
});

// ─── Escenario negativo (packet: NEGATIVE_SCENARIO) ───
test("VIEWER consulta clientes y proyectos pero la mutación es rechazada de verdad", async ({ page }) => {
  await login(page, "VIEWER");
  await page.goto("/customers");
  // Sin botón de creación para VIEWER
  await expect(page.getByTestId("customers-new-button")).toBeHidden();
  await expect(page.getByTestId("customers-search")).toBeVisible();
  // Consulta real posible
  await page.getByTestId("customers-search").fill("a");
  await page.getByTestId("customers-search-submit").click();

  await page.goto("/projects");
  await expect(page.getByTestId("projects-new-button")).toBeHidden();

  // Rechazo efectivo (bypass directo al BFF; no solo botón oculto)
  const res = await page.request.post("/api/customers", {
    headers: { origin: "http://localhost:3200" },
    data: { name: "No permitido" },
  });
  expect([401, 403]).toContain(res.status());
});

// ─── Regresión básica de login y navegación ───
test("regresión: login, identidad y navegación entre módulos", async ({ page }) => {
  await login(page, "ADMIN");
  await expect(page.getByTestId("home-user-name")).toBeVisible();
  await page.goto("/customers");
  await expect(page.getByRole("heading", { name: "Clientes" })).toBeVisible();
  await page.goto("/projects");
  await expect(page.getByRole("heading", { name: "Proyectos" })).toBeVisible();
  await page.goto("/");
  await expect(page.getByTestId("home-user-name")).toBeVisible();
});

// ─── Responsive: revisión desktop y móvil ───
test("responsive: clientes y proyectos sin desbordamiento (desktop y móvil)", async ({ page }, testInfo) => {
  await login(page, "ADMIN");
  for (const path of ["/customers", "/projects"]) {
    await page.goto(path);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    );
    expect(overflow).toBe(false);
    await page.screenshot({ path: `e2e/screenshots/fe02-${testInfo.project.name}${path.replace("/", "-")}.png`, fullPage: true });
  }
});
