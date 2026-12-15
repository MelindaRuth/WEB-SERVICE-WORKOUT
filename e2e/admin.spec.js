const { test, expect } = require("@playwright/test");
const fs = require("node:fs/promises");

const adminDashboardData = {
  total_users: 4,
  free_users: 2,
  premium_users: 1,
  active_premium_users: 1,
  admin_users: 1,
  total_exercises: 10,
  total_equipments: 5,
  total_workout_logs: 3,
  paid_transactions: 1,
  report: {
    schema_version: 1,
    timezone: "Asia/Jakarta",
    period: { start_date: "2026-01-01", end_date: "2026-01-30", granularity: "day" },
    summary: {
      new_users: 1,
      active_users: 1,
      workout_sessions: 2,
      average_sessions_per_active_user: 2,
      estimated_calories_burned: 200,
      paid_transactions: 1,
      revenue_by_currency: [{ currency: "IDR", amount: 50000 }],
    },
    trend: [
      {
        period_start: "2026-01-01",
        period_end: "2026-01-01",
        new_users: 2,
        active_users: 1,
        workout_sessions: 3,
        estimated_calories: 220,
        paid_transactions: 1,
        revenue_by_currency: [{ currency: "IDR", amount: 50000 }],
      },
      {
        period_start: "2026-01-02",
        period_end: "2026-01-02",
        new_users: 1,
        active_users: 2,
        workout_sessions: 4,
        estimated_calories: 310,
        paid_transactions: 0,
        revenue_by_currency: [],
      },
    ],
    top_exercises: [{ exercise_id: 1, name: "Squat", usage_count: 7 }],
  },
};

test("admin can login and open management panels", async ({ page }) => {
  await page.route("**/api/v1/users/login", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        status: "success",
        data: {
          id: 4,
          nama: "Administrator",
          username: "admin",
          email: "admin@fitai.local",
          role: "admin",
          is_premium: false,
          access_token: "test-access-token",
          refresh_token: "test-refresh-token",
        },
      }),
    });
  });

  await page.route("**/api/v1/users/4", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        status: "success",
        data: { id: 4, nama: "Administrator", username: "admin", email: "admin@fitai.local", role: "admin", is_premium: false, workout_logs: [] },
      }),
    });
  });

  await page.route("**/api/v1/admin/dashboard**", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ status: "success", data: adminDashboardData }),
    });
  });

  await page.route("**/api/v1/admin/equipments**", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ status: "success", data: [], total: 0, limit: 10, offset: 0 }),
    });
  });
  await page.route("**/api/v1/admin/exercises**", async (route) => {
    await route.fulfill({ contentType: "application/json", body: JSON.stringify({ status: "success", data: [], total: 0 }) });
  });
  await page.route("**/api/v1/admin/pricing-plans", async (route) => {
    await route.fulfill({ contentType: "application/json", body: JSON.stringify({ status: "success", data: [] }) });
  });

  await page.goto("/app");
  await page.getByPlaceholder("email@contoh.com").fill("admin@fitai.local");
  await page.getByPlaceholder("••••••••").fill("password123");
  await page.getByRole("button", { name: "MASUK" }).click();

  await expect(page.getByText("FITAI").first()).toBeVisible();
  await expect(page).toHaveURL(/#\/admin\/dashboard$/);
  await expect(page.getByText("CONTROL CENTER")).toBeVisible();
  await expect(page.locator("#desktopSidebar .admin-only")).toBeVisible();
  await expect(page.locator("#desktopSidebar .user-only").first()).toBeHidden();
  await expect(page.locator("#bottomnav .user-only").first()).toBeHidden();

  await page.goto("/app#/home");
  await expect(page).toHaveURL(/#\/admin\/dashboard$/);

  await page.goto("/app#/admin/equipments");
  await expect(page.getByRole("button", { name: "+ TAMBAH" })).toBeVisible();

  await page.goto("/app#/admin/exercises");
  await expect(page.getByRole("button", { name: "+ TAMBAH" })).toBeVisible();

  await page.goto("/app#/admin/pricing");
  await expect(page.getByRole("button", { name: "+ TAMBAH" })).toBeVisible();
});

test("admin filters dashboard reports and exports CSV and JSON", async ({ page }) => {
  let dashboardQuery;
  await page.addInitScript(() => {
    localStorage.setItem("fitai_user_id", "4");
    localStorage.setItem("fitai_access_token", "test-access-token");
  });
  await page.route("**/api/v1/users/4", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        status: "success",
        data: { id: 4, nama: "Administrator", username: "admin", email: "admin@fitai.local", role: "admin", is_premium: false, workout_logs: [] },
      }),
    });
  });
  await page.route("**/api/v1/admin/dashboard**", async (route) => {
    const url = new URL(route.request().url());
    dashboardQuery = Object.fromEntries(url.searchParams.entries());
    const data = JSON.parse(JSON.stringify(adminDashboardData));
    data.report.period = {
      start_date: dashboardQuery.start_date || "2026-01-01",
      end_date: dashboardQuery.end_date || "2026-01-30",
      granularity: dashboardQuery.granularity || "day",
    };
    await route.fulfill({ contentType: "application/json", body: JSON.stringify({ status: "success", data }) });
  });

  await page.goto("/app#/admin/dashboard");
  await expect(page.getByText("LAPORAN PERIODE")).toBeVisible();
  await page.locator("#adminReportStart").fill("2026-02-01");
  await page.locator("#adminReportEnd").fill("2026-02-28");
  await page.locator("#adminReportGranularity").selectOption("month");
  await expect(page.locator("#adminReportStart")).toHaveValue("2026-02-01");
  await expect(page.locator("#adminReportEnd")).toHaveValue("2026-02-28");
  await page.getByRole("button", { name: "TERAPKAN" }).click();
  await expect(page.getByRole("heading", { name: "LAPORAN PERIODE · 2026-02-01 — 2026-02-28" })).toBeVisible();
  expect(dashboardQuery).toEqual({ start_date: "2026-02-01", end_date: "2026-02-28", granularity: "month" });
  await expect(page.getByRole("img", { name: "Grafik pengguna baru dan aktif" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Grafik sesi workout" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Grafik lima latihan terpopuler" })).toBeVisible();

  const csvDownloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "EKSPOR CSV" }).click();
  const csvDownload = await csvDownloadPromise;
  expect(csvDownload.suggestedFilename()).toBe("fitai-admin-report-2026-02-01-2026-02-28.csv");
  const csvContent = await fs.readFile(await csvDownload.path(), "utf8");
  expect(csvContent).toContain("schema_version,generated_at,timezone,period_type");
  expect(csvContent).toContain("new_users,1,users");

  const jsonDownloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "EKSPOR JSON" }).click();
  const jsonDownload = await jsonDownloadPromise;
  expect(jsonDownload.suggestedFilename()).toBe("fitai-admin-report-2026-02-01-2026-02-28.json");
  const jsonContent = JSON.parse(await fs.readFile(await jsonDownload.path(), "utf8"));
  expect(jsonContent.report_type).toBe("fitai_admin_statistics");
  expect(jsonContent.report.period.granularity).toBe("month");
});

test("admin equipment and exercise lists paginate ten items at a time", async ({ page }) => {
  let equipmentOffset = null;
  let exerciseOffset = null;
  await page.addInitScript(() => {
    localStorage.setItem("fitai_user_id", "4");
    localStorage.setItem("fitai_access_token", "test-access-token");
  });
  await page.route("**/api/v1/users/4", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        status: "success",
        data: { id: 4, nama: "Administrator", username: "admin", email: "admin@fitai.local", role: "admin", is_premium: false, workout_logs: [] },
      }),
    });
  });
  await page.route("**/api/v1/admin/equipments**", async (route) => {
    const url = new URL(route.request().url());
    const limit = Number(url.searchParams.get("limit"));
    equipmentOffset = Number(url.searchParams.get("offset"));
    const total = 11;
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        status: "success",
        total,
        limit,
        offset: equipmentOffset,
        data: Array.from({ length: Math.min(limit, total - equipmentOffset) }, (_, index) => ({
          id: equipmentOffset + index + 1,
          name: `Equipment ${equipmentOffset + index + 1}`,
          slug: `equipment_${equipmentOffset + index + 1}`,
          category: "other",
          icon: "🏋️",
          is_active: true,
        })),
      }),
    });
  });
  await page.route("**/api/v1/admin/exercises**", async (route) => {
    const url = new URL(route.request().url());
    const limit = Number(url.searchParams.get("limit"));
    exerciseOffset = Number(url.searchParams.get("offset"));
    const total = 11;
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        status: "success",
        total,
        limit,
        offset: exerciseOffset,
        data: Array.from({ length: Math.min(limit, total - exerciseOffset) }, (_, index) => ({
          id: exerciseOffset + index + 1,
          nama_latihan: `Exercise ${exerciseOffset + index + 1}`,
          kategori: "core",
          equipment: "bodyweight",
          body_part: "core",
          mode_latihan: "repetition",
        })),
      }),
    });
  });

  await page.goto("/app#/admin/equipments");
  await expect(page.locator("[data-edit-equipment]")).toHaveCount(10);
  expect((await page.locator("#adminAddEquipment").boundingBox()).width).toBeLessThan(200);
  expect(equipmentOffset).toBe(0);
  await page.getByRole("button", { name: "SELANJUTNYA →" }).click();
  await expect(page.locator("[data-edit-equipment]")).toHaveCount(1);
  expect(equipmentOffset).toBe(10);

  await page.goto("/app#/admin/exercises");
  await expect(page.locator("[data-edit-exercise]")).toHaveCount(10);
  expect((await page.locator("#adminAddExercise").boundingBox()).width).toBeLessThan(200);
  expect(exerciseOffset).toBe(0);
  await page.getByRole("button", { name: "SELANJUTNYA →" }).click();
  await expect(page.locator("[data-edit-exercise]")).toHaveCount(1);
  expect(exerciseOffset).toBe(10);
});
