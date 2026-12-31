import { test, expect } from "@playwright/test";

// Run after backend/qa/fin22.mjs on its own database.
for (const role of ["ADMIN", "FINANCE", "SUPERVISOR", "VIEWER"]) {
  test("Executive dashboard " + role, async ({page}) => {
    await page.goto("/finance");
    await expect(page).toHaveURL(/\/login/);
    await page.getByTestId("login-email").fill(role.toLowerCase()+"@ioter.mx");
    await page.getByTestId("login-password").fill(process.env["QA_"+role+"_PASSWORD"]!);
    await page.getByTestId("login-submit").click();
    await page.waitForURL("/");
    const api = await page.request.get("/api/dashboard/executive");
    if(role !== "ADMIN"){
      expect(api.status()).toBe(403);
      await expect(page.locator('a[href="/finance"]')).toHaveCount(0);
      await page.goto("/finance");
      await expect(page).toHaveURL(/\/$/);
      return;
    }
    expect(api.status()).toBe(200);
    expect(api.headers()["cache-control"]).toContain("no-store");
    const data=await api.json();
    await page.goto("/finance");
    const main=page.locator("main");
    await expect(main).toContainText("$173,000.00");
    await expect(main).toContainText("$73,000.00");
    await expect(main).toContainText("$8,750.00");
    for (const width of [1440,768,390]){
      await page.setViewportSize({width,height:900});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    }
    await page.locator('input[type="month"]').fill(data.results.previous.period);
    await expect(main).toContainText("Sin ventas reconocidas");
    await expect(main).not.toContainText("$73,000.00");
    await expect(main).toContainText("$173,000.00");
    await page.getByRole("button",{name:"Actualizar"}).click();
    await expect(main).toContainText("Sin ventas reconocidas");
  });
}
