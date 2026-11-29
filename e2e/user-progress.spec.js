const { test, expect } = require("@playwright/test");

test("user sees weekly activity estimate and can sort history by duration", async ({ page }) => {
  let historyRequest;
  await page.route("**/api/v1/users/login", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        status: "success",
        data: {
          id: 21,
          nama: "Demo User",
          username: "demo",
          email: "demo@fitai.local",
          role: "user",
          is_premium: false,
          access_token: "test-user-token",
        },
      }),
    });
  });
  await page.route("**/api/v1/users/21", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        status: "success",
        data: {
          id: 21,
          nama: "Demo User",
          username: "demo",
          email: "demo@fitai.local",
          role: "user",
          is_premium: false,
          umur: 28,
          berat_badan: 70,
          tinggi_badan: 175,
          workout_logs: [],
        },
      }),
    });
  });
  await page.route("**/api/v1/payments/plans", async (route) => {
    await route.fulfill({ contentType: "application/json", body: JSON.stringify({ status: "success", data: [] }) });
  });
  await page.route("**/api/v1/workout-logs/statistik**", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        status: "success",
        data: { total_sesi: 0, gerakan_divariasikan: 0, total_kalori: 0, rata_kalori_per_sesi: 0 },
      }),
    });
  });
  await page.route("**/api/v1/users/21/workout-logs**", async (route) => {
    historyRequest = new URL(route.request().url());
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ status: "success", total: 0, data: [] }),
    });
  });

  await page.goto("/app");
  await page.getByPlaceholder("email@contoh.com").fill("demo@fitai.local");
  await page.getByPlaceholder("••••••••").fill("password123");
  await page.getByRole("button", { name: "MASUK" }).click();
  await expect(page.getByText("ESTIMASI AKTIVITAS 7 HARI")).toBeVisible();
  await expect(page.getByText("613 kcal")).toBeVisible();

  await page.goto("/app#/progress");
  await page.locator("#historySort").selectOption("durasi_menit");
  await page.locator("#historyOrder").selectOption("asc");
  await page.getByRole("button", { name: "FILTER RIWAYAT" }).click();
  await expect.poll(() => historyRequest?.searchParams.get("sort")).toBe("durasi_menit");
  expect(historyRequest.searchParams.get("order")).toBe("asc");
});
