import { expect, test } from "@playwright/test";

test("home navigation, CSP, and the Work hub render", async ({ page }) => {
  const response = await page.goto("/");
  expect(response?.headers()["content-security-policy"]).toContain("script-src");
  await expect(page.getByRole("heading", { level: 1, name: "SWAYAM PURWAR" })).toBeVisible();

  await page.getByRole("link", { name: "Browse All Work" }).click();
  await expect(page).toHaveURL(/\/work$/);
  await expect(page.getByRole("heading", { level: 1, name: "WORK" })).toBeVisible();
});

test("project preview and protected analytics endpoint respond correctly", async ({ page }) => {
  const imageResponse = await page.goto("/assets/images/project/placeholder-preview.webp");
  expect(imageResponse?.status()).toBe(200);

  const analyticsResponse = await page.request.get("/api/analytics/summary");
  expect(analyticsResponse.status()).toBe(401);

  const sessionResponse = await page.request.get("/api/analytics/session");
  await expect(sessionResponse).toBeOK();
  await expect(sessionResponse.json()).resolves.toEqual({ authenticated: false });
});
