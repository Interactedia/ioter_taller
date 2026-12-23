// QA FE04 real contra backend QA (navegador -> BFF -> NestJS -> PostgreSQL QA).
// Recorrido principal: producción desde el expediente (partidas, etapas, tareas,
// avance ponderado, DRAFT->ACTIVE->DELIVERED, persistencia).
// Negativos: entrega incompleta, etapa con tareas pendientes, VIEWER sin escritura.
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
  await page.getByTestId("customer-name-input").fill(`Cliente FE04 ${suffix}`);
  await page.getByTestId("customer-email-input").fill(`fe04-${suffix}@cliente.mx`);
  await page.getByTestId("customer-create-submit").click();
  await expect(page.getByTestId("customer-create-form")).toBeHidden();

  await page.goto("/projects");
  await page.getByTestId("projects-new-button").click();
  await page.getByTestId("project-customer-select").selectOption({ label: `Cliente FE04 ${suffix}` });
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

async function openProductionTab(page: Page): Promise<void> {
  await page.getByTestId("project-tab-produccion").click();
  await expect(page.getByTestId("project-tab-produccion")).toHaveAttribute("aria-current", "page");
}

// El backend QA ya tiene la plantilla "Mueble estandar QA" (2 etapas: Medidas, Fabricacion)
async function selectTemplate(page: Page, templateName: string): Promise<void> {
  await page.getByTestId("production-item-template").selectOption({ label: templateName });
}


/** Botón "Avance" de la etapa con el nombre dado (opcionalmente dentro de la partida nth). */
/** Tarjeta de la etapa con el nombre dado (opcionalmente dentro de la partida nth). */
function stageCard(page: Page, nombre: string, partida = 0) {
  const item = page.locator('section[data-testid^="production-item-"]').nth(partida);
  return item.getByTestId(/^stage-[0-9a-f]{8}-[0-9a-f]{4}-/).filter({ hasText: nombre }).first();
}

/** Botón "Avance" de la etapa indicada. */
function progressBtn(page: Page, nombre: string, partida = 0) {
  return stageCard(page, nombre, partida).locator('[data-testid^="stage-progress-btn-"]').first();
}

/** Fija el avance de la etapa indicada y confirma. */
async function setStageProgress(page: Page, nombre: string, valor: string, partida = 0) {
  const card = stageCard(page, nombre, partida);
  await card.locator('[data-testid^="stage-progress-btn-"]').first().click();
  await card.getByTestId("stage-progress-input").fill(valor);
  await card.getByTestId("stage-dialog-apply").click();
}

test("recorrido principal: partidas iguales, avance ponderado y DRAFT->ACTIVE->DELIVERED", async ({ page }) => {
  await login(page, "ADMIN");
  await createProjectViaUI(page, `Proyecto FE04 ${Date.now().toString()}`);
  await openProductionTab(page);
  await expect(page.getByTestId("production-empty")).toBeVisible();

  // 1-3. Dos partidas de igual peso (peso 1) con plantilla "Mueble estandar QA"
  for (let i = 1; i <= 2; i++) {
    await page.getByTestId("production-new-item").click();
    await page.getByTestId("production-item-name").fill(`Partida ${i}`);
    await page.getByTestId("production-item-weight").fill("1");
    await selectTemplate(page, "Mueble estandar QA");
    await page.getByTestId("production-item-submit").click();
    await expect(page.getByText(`Partida ${i}`)).toBeVisible();
  }
  // Plantilla con 3 etapas (Medidas 40, Fabricacion 60, Entrega 10) copiada a cada partida
  await expect(page.getByTestId("project-detail-progress")).toContainText("0%");

  // Activar proyecto: el backend exige partida activa con etapas; ahora hay partidas con etapas de plantilla
  await page.getByTestId("transition-to-ACTIVE").click();
  await page.getByTestId("transition-confirm").click();
  await expect(page.getByTestId("project-detail-status")).toContainText("Activo", { timeout: 15000 });

  // 4. Tarea obligatoria en la primera etapa (Medidas) de la primera partida
  const firstToggle = page.getByTestId(/^item-toggle-/).first();
  await firstToggle.click();
  const firstStageToggle = page.getByTestId(/^stage-toggle-/).first();
  await firstStageToggle.click();
  await page.getByTestId(/^task-title-/).first().fill("Levantar medidas obligatorias");
  await page.getByTestId(/^task-add-/).first().click();
  await expect(page.getByText("Levantar medidas obligatorias")).toBeVisible();

  // 5. Negativo: completar etapa con tareas pendientes es rechazado
  const completeBtn = page.getByTestId(/^stage-complete-btn-/).first();
  await completeBtn.click();
  await page.getByTestId("stage-dialog-apply").click();
  await expect(page.getByText("tareas pendientes").first()).toBeVisible();

  // 6. Registrar avance distinto (avance ponderado por peso de etapa: 40/60/10)
  // Cerrar el diálogo "Completar" del negativo antes de abrir "Avance"
  await page.locator('[data-testid^="stage-dialog-"]').getByRole("button", { name: "Cancelar" }).click().catch(() => {});
  // Medidas (peso 40) al 50 => partida (40*50)/110 = 18.18% => proyecto (18.18+0)/2 = 9.09%
  await setStageProgress(page, "Medidas", "50");
  await expect(page.getByTestId("project-detail-progress")).toContainText("9.09%", { timeout: 15000 });

  // Fabricacion (peso 60) al 50 => partida (40*50+60*50)/110 = 45.45% => proyecto 22.73%
  await setStageProgress(page, "Fabricacion", "50");
  await expect(page.getByTestId("project-detail-progress")).toContainText("22.73%", { timeout: 15000 });

  // 7. Cerrar la tarea obligatoria: el avance al 100 exige tareas DONE
  // Las tareas solo existen con la etapa expandida: asegurar expansión antes de cerrar la tarea
  const tareas = stageCard(page, "Medidas").locator('[data-testid^="task-toggle-"]');
  if ((await tareas.count()) === 0) {
    await stageCard(page, "Medidas").locator('[data-testid^="stage-toggle-"]').first().click();
  }
  await tareas.first().click();
  await setStageProgress(page, "Medidas", "100");
  // Partida (40*100+60*50)/110 = 63.64% => proyecto 31.82%
  await expect(page.getByTestId("project-detail-progress")).toContainText("31.82%", { timeout: 15000 });

  // Fabricacion al 100 => partida (40*100+60*100)/110 = 90.91% => proyecto 45.45%
  await setStageProgress(page, "Fabricacion", "100");
  await expect(page.getByTestId("project-detail-progress")).toContainText("45.45%", { timeout: 15000 });

  // Entrega al 100 => partida 100% => proyecto 50%
  await setStageProgress(page, "Entrega", "100");
  await expect(page.getByTestId("project-detail-progress")).toContainText("50%", { timeout: 15000 });

  // Partida 2 completa: llevar sus 3 etapas al 100 => proyecto 100%
  await page.getByTestId(/^item-toggle-/).nth(1).click();
  for (const nombre of ["Medidas", "Fabricacion", "Entrega"]) {
    await setStageProgress(page, nombre, "100", 1);
  }
  await expect(page.getByTestId("project-detail-progress")).toContainText("100%", { timeout: 20000 });

  // 8. ACTIVE -> DELIVERED
  await page.getByTestId("transition-to-DELIVERED").click();
  await page.getByTestId("transition-confirm").click();
  await expect(page.getByTestId("project-detail-status")).toContainText("Entregado", { timeout: 15000 });

  // 9. Persistencia tras recargar
  await page.reload();
  await expect(page.getByTestId("project-detail-status")).toContainText("Entregado");
  await expect(page.getByTestId("project-detail-progress")).toContainText("100%");
  await page.getByTestId("project-tab-produccion").click();
  await expect(page.getByTestId("production-empty")).toHaveCount(0);
});

test("negativo: entrega con producción incompleta es rechazada", async ({ page }) => {
  await login(page, "ADMIN");
  await createProjectViaUI(page, `Proyecto FE04-NEG ${Date.now().toString()}`);
  await openProductionTab(page);

  // Una partida con etapas al 50%: el backend rechaza DELIVERED
  await page.getByTestId("production-new-item").click();
  await page.getByTestId("production-item-name").fill("Partida incompleta");
  await selectTemplate(page, "Mueble estandar QA");
  await page.getByTestId("production-item-submit").click();
  await page.getByTestId("transition-to-ACTIVE").click();
  await page.getByTestId("transition-confirm").click();
  await expect(page.getByTestId("project-detail-status")).toContainText("Activo", { timeout: 15000 });

  await page.getByTestId(/^item-toggle-/).first().click();
  const progressBtn = page.getByTestId(/^stage-progress-btn-/).first();
  await progressBtn.click();
  await page.getByTestId("stage-progress-input").fill("50");
  await page.getByTestId("stage-dialog-apply").click();
  // Medidas (peso 40) al 50 => partida (40*50)/110 = 18.18%
  await expect(page.getByTestId("project-detail-progress")).toContainText("18.18%", { timeout: 15000 });

  await page.getByTestId("transition-to-DELIVERED").click();
  await page.getByTestId("transition-confirm").click();
  // PRODUCTION_INCOMPLETE: mensaje visible y estado intacto
  await expect(page.getByTestId("project-transitions")).toContainText("producción", { timeout: 15000 });
  await page.reload();
  await expect(page.getByTestId("project-detail-status")).toContainText("Activo");
});

test("negativo: VIEWER lee producción pero no puede escribir", async ({ page }) => {
  await login(page, "VIEWER");
  await page.goto("/projects");
  await page.getByTestId("projects-search").fill("Proyecto");
  await page.getByTestId("projects-search-submit").click();
  await page.getByTestId("project-folio-link").first().click();
  await expect(page.getByTestId("project-detail-name")).toBeVisible();

  await page.getByTestId("project-tab-produccion").click();
  // Lectura autorizada: sin formulario de alta de partida
  await expect(page.getByTestId("production-new-item")).toHaveCount(0);
  // Bypass directo: el BFF devuelve 403 real
  const res = await page.request.post("/api/projects/00000000-0000-0000-0000-000000000000/items", {
    data: { name: "intruso" },
  });
  expect([401, 403]).toContain(res.status());
});

test("responsive: producción sin desbordamiento (desktop y móvil)", async ({ page }, testInfo) => {
  await login(page, "ADMIN");
  await createProjectViaUI(page, `Proyecto FE04-RSP ${new Date().toISOString()}`);
  await openProductionTab(page);
  await page.getByTestId("production-new-item").click();
  await page.getByTestId("production-item-name").fill("Partida móvil");
  await selectTemplate(page, "Mueble estandar QA");
  await page.getByTestId("production-item-submit").click();
  await page.getByTestId(/^item-toggle-/).first().click();
  await page.getByTestId(/^stage-toggle-/).first().click();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  );
  expect(overflow).toBe(false);
  await page.screenshot({ path: `e2e/screenshots/fe04-${testInfo.project.name}-produccion.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)).toBe(false);
  await page.screenshot({ path: `e2e/screenshots/fe04-${testInfo.project.name}-movil.png`, fullPage: true });
});
