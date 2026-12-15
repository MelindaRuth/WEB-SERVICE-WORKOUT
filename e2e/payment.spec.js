const { test, expect } = require("@playwright/test");

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("fitai_user_id", "21");
    localStorage.setItem("fitai_access_token", "test-user-token");
  });
  await page.route("**/api/v1/users/21", (route) => route.fulfill({
    json: { data: { id: 21, username: "demo", role: "user", is_premium: false, workout_logs: [] } },
  }));
  await page.route("**/api/v1/payments/plans", (route) => route.fulfill({
    json: { data: [{ id: 1, name: "Bulanan", price: 25000, duration_days: 30 }] },
  }));
});

const paid = { data: { user_id: 21, is_premium: true, premium_expires_at: "2099-05-10T12:00:00Z" } };

test("Home recovers an earlier payment without a redirect or new checkout", async ({ page }) => {
  await page.route("**/api/v1/payments/sync", (route) => {
    expect(route.request().method()).toBe("POST");
    expect(route.request().headers().authorization).toBe("Bearer test-user-token");
    return route.fulfill({ json: paid });
  });
  await page.goto("/app");
  await expect(page.getByText(/PREMIUM ✦ · BERAKHIR 2099-05-10/)).toBeVisible();
  await expect(page.locator("#btnSubscribe")).toHaveCount(0);
  await page.locator("#btnProfile").click();
  await expect(page.locator("#pfEmail")).toContainText("PREMIUM");
});

test("Home waits for server confirmation even on a success URL and allows retry", async ({ page }) => {
  let confirmed = false;
  await page.route("**/api/v1/payments/sync", (route) => route.fulfill({
    json: confirmed ? paid : {
      data: { user_id: 21, is_premium: false, has_pending_payment: true },
      message: "Pembayaran belum terkonfirmasi",
    },
  }));
  await page.goto("/app?order_id=PREM-21-123&transaction_status=settlement&status_code=200");
  await expect(page.locator("#paymentMessage")).toContainText("belum terkonfirmasi");
  await expect(page.getByText(/UMUR: .* · FREE/)).toBeVisible();
  confirmed = true;
  await page.getByRole("button", { name: "CEK STATUS PEMBAYARAN" }).click();
  await expect(page.getByText(/PREMIUM ✦ · BERAKHIR/)).toBeVisible();
});
