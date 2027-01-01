import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
// Disposable isolated database only, QA users bootstrapped. No network mocks.
test("Ciclo financiero del taller", async ({ page: p }) => {
  test.skip(process.env.QA_FINANCIAL_CYCLE !== "isolated", "Requires an empty isolated FIN QA database");
  p.setDefaultTimeout(40000);
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Merida" }).format(new Date());
  test.setTimeout(480000);
  const id = (s: string) => p.getByTestId(s);
  const click = async (s: string) => p.getByRole("button", { name: s, exact: true }).first().click();
  const name = "Taller " + randomUUID().slice(0, 6);
  p.on("pageerror", (e) => console.log(e.message.slice(0, 150)));
  p.on("response", async (r) => {
    if (r.status() >= 400 && r.url().includes("/api/"))
      console.log(r.url(), r.status(), (await r.text().catch(() => "")).slice(0, 160));
  });
  await p.goto("/login");
  await id("login-email").fill("admin@ioter.mx");
  await id("login-password").fill(process.env.QA_ADMIN_PASSWORD!);
  await id("login-submit").click();
  await p.waitForURL("/");
  const csrf = (await (await p.request.get("/api/auth/csrf")).json()).token;
  async function api(path: string, body?: object, method = body ? "POST" : "GET") {
    const r = await p.request.fetch("/api/" + path, {
      method,
      headers: { origin: new URL(p.url()).origin, "x-ioter-csrf": csrf },
      data: body,
    });
    expect(r.ok(), path + " " + (r.ok() ? "" : (await r.text()).slice(0, 200))).toBeTruthy();
    return r.json();
  }
  const operations = () => p.goto("/finance/operations");
  async function submit(values: Record<string, string>) {
    for (const [key, value] of Object.entries(values)) {
      const f = p.locator("#op-" + key);
      if ((await f.evaluate((el) => el.tagName)) === "SELECT") await f.selectOption(value);
      else await f.fill(value);
    }
    const response = p.waitForResponse(
      (r) => r.request().method() === "POST" && r.url().includes("/api/finance/"),
    );
    await click("Confirmar registro");
    const res = await response;
    expect(res.ok(), await res.text()).toBeTruthy();
    await expect(p.getByText("Registro confirmado.")).toBeVisible();
    return res.json();
  }
  expect((await api("finance/accounts")).total).toBe(0);
  await operations();
  await click("Nueva cuenta");
  const bank = await submit({ name, code: "BANCO", type: "BANK" });
  await click("Saldo e historial");
  await click("Registrar apertura");
  await submit({ amount: "100000", reason: name });
  await expect(p.getByText("$100,000.00").first()).toBeVisible();
  console.log("PASS apertura");
  const customer = await api("customers", { name });
  const t = await api("templates/create", {
    name,
    stages: [{ name: "Fabricación", weight: 1, position: 1 }],
  });
  const category = await api("expense-categories", { name });
  const worker = await api("workers", { name });
  await api("workers/" + worker.id + "/rates", { effectiveFrom: day, hourlyRate: "100.00" });
  await p.goto("/projects");
  await id("projects-new-button").click();
  await id("project-customer-select").selectOption(customer.id);
  await id("project-name-input").fill(name);
  await id("project-sale-amount").fill("100000");
  await id("project-sale-tax").fill("16000");
  await id("project-budget").fill("30000");
  const creation = p.waitForResponse(
    (r) => r.url().endsWith("/api/projects") && r.request().method() === "POST",
  );
  await click("Crear proyecto");
  const project = await (await creation).json();
  const root = "projects/" + project.id;
  const item = await api(root + "/items", { name, templateId: t.id });
  const stages = await api("items/" + item.id + "/stages");
  async function transition(status: string) {
    await p.goto("/" + root);
    await id("transition-to-" + status).click();
    const changed = p.waitForResponse((r) => r.url().endsWith("/transition"));
    await id("transition-confirm").click();
    expect((await changed).ok()).toBeTruthy();
  }
  await transition("ACTIVE");
  console.log("PASS proyecto activo");
  async function collect() {
    await p.goto("/" + root);
    await id("project-tab-cobros").click();
    await id("payments-new").click();
    await id("payment-amount").fill("58000");
    await id("treasury-account").selectOption(bank.id);
    await p.locator("form button[type=submit]").last().click();
    await expect(id("payment-created-note")).toBeVisible();
  }
  await collect();
  expect((await api("dashboard/executive")).liquidity.opening).toBe("158000.00");
  console.log("PASS anticipo");
  await id("project-tab-gastos").click();
  await id("expenses-new").click();
  await id("expense-category").selectOption(category.id);
  await id("expense-description").fill(name);
  await p.getByLabel("Importe total (MXN)").fill("23200");
  await p.getByRole("combobox", {name:"Comprobante",exact:true}).selectOption("INVOICE");
  await id("expense-paid-toggle").selectOption("yes");
  await id("treasury-account").selectOption(bank.id);
  await p.locator("form button[type=submit]").last().click();
  await expect(id("expense-created-note")).toBeVisible();
  await api(root + "/time-entries", {
    workerId: worker.id,
    workedOn: day,
    minutes: 480,
    clientRequestId: randomUUID(),
  });
  await api("stages/" + stages[0].id + "?action=progress", { progress: 100 });
  await api(root, { remainingCostEstimate: "0.00" }, "PUT");
  console.log("PASS gasto y producción");
  await operations();
  await click("Gastos generales");
  await click("Nuevo gasto");
  await p.getByRole("combobox", {name:"IVA",exact:true}).selectOption("none");
  await p.getByLabel("Importe total (MXN)").fill("6000");
  await p.getByRole("combobox", {name:"Comprobante",exact:true}).selectOption("TICKET");
  await submit({ description: name, categoryId: category.id });
  await click("Cuentas por pagar");
  await click("Abonar");
  await submit({ accountId: bank.id, amount: "6000", reason: name });
  await click("Nómina");
  await click("Registrar nómina");
  await submit({ workerId: worker.id, amount: "1000", reason: name });
  await click("Abonar");
  await submit({ accountId: bank.id, amount: "1000", reason: name });
  console.log("PASS gastos y nómina");
  await transition("DELIVERED");
  expect((await api(root + "/financial-summary")).receivable).toBe("58000.00");
  await collect();
  await transition("CLOSED");
  const summary = await api(root + "/financial-summary");
  expect([summary.receivable, summary.directCost, summary.finalMarginAmount]).toEqual([
    "0.00",
    "20800.00",
    "79200.00",
  ]);
  console.log("PASS cierre");
  await operations();
  await click("Equilibrio");
  await click("Clasificar categoría");
  await submit({ id: category.id, kind: "VARIABLE", reason: name, evidence: name });
  await click("Clasificar trabajador");
  await submit({ id: worker.id, reason: name, evidence: name });
  await click("Clasificar gasto");
  await submit({ reason: name, evidence: name });
  await click("IVA");
  for (const [origin, vatAmount] of [
    ["General", "0"],
    ["Proyecto", "3200"],
  ]) {
    await p
      .getByRole("row")
      .filter({ hasText: origin })
      .getByRole("button", { name: "Clasificar IVA" })
      .first()
      .click();
    await submit({ vatAmount, reason: name, reference: name });
  }
  const before = await api("dashboard/executive");
  expect([before.liquidity.opening, before.liquidity.reserve, before.equilibrium.breakEven]).toEqual([
    "185800.00",
    "12800.00",
    "8750.00",
  ]);
  await click("Pagar IVA");
  await submit({ accountId: bank.id, amount: "12800", reason: name, reference: name });
  await click("Resultados");
  await expect(p.getByText("$73,000.00").first()).toBeVisible();
  await click("Flujo de caja");
  await expect(p.getByText("$173,000.00").first()).toBeVisible();
  await p.goto("/finance");
  await expect(p.locator("main")).toContainText("$73,000.00");
  const d = await api("dashboard/executive");
  expect([
    d.results.operating,
    d.equilibrium.residual,
    d.liquidity.available,
    d.liquidity.reserve,
    d.receivables.outstanding,
    d.obligations.suppliers.outstanding,
    d.obligations.payroll.outstanding,
  ]).toEqual(["73000.00", "0.00", "173000.00", "0.00", "0.00", "0.00", "0.00"]);
  console.log("PASS conciliación final");
});
