import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
test("Crédito, transferencia y reversión", async ({ page }) => {
  test.setTimeout(120000);
  test.skip(
    process.env.QA_FINANCIAL_CYCLE !== "isolated",
    "Requires the isolated database after cycle.spec.ts",
  );
  await page.goto("/login");
  await page.getByTestId("login-email").fill("admin@ioter.mx");
  await page.getByTestId("login-password").fill(process.env.QA_ADMIN_PASSWORD!);
  await page.getByTestId("login-submit").click();
  await page.waitForURL("/");
  const api = page.request;
  const token = (await (await api.get("/api/auth/csrf")).json()).token;
  async function send(route: string, data?: object) {
    const r = await api.fetch("/api/finance/" + route, {
      method: data ? "POST" : "GET",
      headers: { "x-ioter-csrf": token, origin: new URL(page.url()).origin },
      data,
    });
    expect(r.ok(), route + " " + (r.ok() ? "" : (await r.text()).slice(0, 160))).toBeTruthy();
    return r.json();
  }
  const bank = (await send("accounts")).items.find((r: { code: string }) => r.code === "BANCO");
  const occurredOn = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Merida" }).format(new Date());
  const key = () => ({ clientRequestId: randomUUID(), occurredOn, reason: "QA crédito" });
  const line = await send("accounts", {
    name: "Préstamo QA",
    code: "L" + randomUUID().slice(0, 6),
    type: "CREDIT_LINE",
    creditLimit: "50000",
  });
  await send("opening?id=" + line.id, { ...key(), amount: "0" });
  const loan = await send("loans", { accountId: line.id, kind: "BANK_LOAN" });
  const transfer = { ...key(), sourceId: line.id, destinationId: bank.id, amount: "2000" };
  const op = await send("transfer", transfer);
  expect((await send("transfer", transfer)).id).toBe(op.id);
  const balance = async (id: string) => (await send("movements?id=" + id)).balance;
  expect(await balance(bank.id)).toBe("175000.00");
  expect(await balance(line.id)).toBe("-2000.00");
  await page.goto("/finance/operations");
  await page.getByRole("button", { name: "Financiamiento", exact: true }).click();
  await expect(page.getByText("$2,000.00").first()).toBeVisible();
  await page.getByRole("button", { name: "Ver detalle" }).first().click();
  await page.getByRole("button", { name: "Programar capital" }).click();
  await page.locator("#op-amount").fill("2000");
  await page.getByRole("button", { name: "Confirmar registro" }).click();
  await expect(page.getByText("Registro confirmado.")).toBeVisible();
  expect((await send("entries?id=" + loan.id)).items[0].amount).toBe("2000.00");
  await send("reverse?id=" + op.id, key());
  expect(await balance(bank.id)).toBe("173000.00");
  expect(await balance(line.id)).toBe("0.00");
});
