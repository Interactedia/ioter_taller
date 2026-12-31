import { test, expect } from "@playwright/test";
for (const role of ["ADMIN", "FINANCE", "SUPERVISOR", "VIEWER"]) {
  test("Operaciones privadas · " + role, async ({ page }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/finance/operations");
    await expect(page).toHaveURL(/\/login/);
    await page.getByTestId("login-email").fill(role.toLowerCase() + "@ioter.mx");
    await page.getByTestId("login-password").fill(process.env["QA_" + role + "_PASSWORD"]!);
    await page.getByTestId("login-submit").click();
    await page.waitForURL("/");
    const allowed = ["ADMIN", "FINANCE"].includes(role);
    const check = async (resource: string, status: number) => {
      const res = await page.request.get("/api/finance/" + resource);
      expect(res.status(), resource).toBe(status);
      if (status === 200) expect(res.headers()["cache-control"]).toContain("no-store");
    };
    await check("accounts", allowed ? 200 : 403);
    await check("payroll", role === "ADMIN" ? 200 : 403);
    await check("unknown", 404);
    expect((await page.request.post("/api/finance/accounts", { data: {} })).status()).toBe(403);
    await page.goto("/finance/operations");
    if (!allowed) {
      await expect(page).toHaveURL(/\/$/);
      return;
    }
    const month = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Merida" })
      .format(new Date())
      .slice(0, 7);
    for (const resource of [
      "receivables",
      "payables",
      "general",
      "recurring",
      "occurrences",
      "loans",
      "vat?period=" + month,
    ])
      await check(resource, 200);
    if (role === "ADMIN")
      for (const resource of [
        "partners",
        "forecast",
        "rules",
        "results?period=" + month,
        "equilibrium?period=" + month,
        "productivity?from=" + month + "-01&to=" + month + "-01",
      ])
        await check(resource, 200);
    else await expect(page.getByRole("button", { name: "Nómina" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Transferir" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  });
}
