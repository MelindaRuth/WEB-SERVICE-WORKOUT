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

test("workout history renders exercise details in batches of five while scrolling", async ({ page }) => {
  const exercises = Array.from({ length: 12 }, (_, index) => ({
    id: index + 1,
    nama_latihan: `Exercise ${index + 1}`,
    WorkoutDetail: { set: 3, repetition: 12, kalori_terbakar: 10 },
  }));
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
          workout_logs: [],
        },
      }),
    });
  });
  await page.route("**/api/v1/payments/plans", async (route) => {
    await route.fulfill({ contentType: "application/json", body: JSON.stringify({ status: "success", data: [] }) });
  });
  await page.route("**/api/v1/exercises**", async (route) => {
    const data = Array.from({ length: 20 }, (_, index) => ({
      id: index + 1,
      nama_latihan: `Exercise ${index + 1}`,
      equipment: "bodyweight",
      body_part: "full body",
      is_premium_only: false,
    }));
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ status: "success", total: data.length, data }),
    });
  });
  await page.route("**/api/v1/workout-logs/statistik**", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        status: "success",
        data: { total_sesi: 1, gerakan_divariasikan: 12, total_kalori: 120, rata_kalori_per_sesi: 120 },
      }),
    });
  });
  await page.route("**/api/v1/users/21/workout-logs**", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        status: "success",
        total: 1,
        data: [{ id: 501, tanggal: "2026-11-30", total_kalori: 120, durasi_menit: 30 }],
      }),
    });
  });
  await page.route("**/api/v1/workout-logs/501", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        status: "success",
        data: { id: 501, tanggal: "2026-11-30", exercises },
      }),
    });
  });

  await page.goto("/app");
  await page.getByPlaceholder("email@contoh.com").fill("demo@fitai.local");
  await page.getByPlaceholder("••••••••").fill("password123");
  await page.getByRole("button", { name: "MASUK" }).click();
  await expect(page.getByText("ESTIMASI AKTIVITAS 7 HARI")).toBeVisible();
  await page.goto("/app#/progress");

  await expect(page.getByRole("heading", { name: "PROGRESS" })).toBeVisible();
  const exerciseList = page.locator("[data-history-exercises]");
  await expect(exerciseList.locator(".fit-detail-line")).toHaveCount(5);
  await exerciseList.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
    element.dispatchEvent(new Event("scroll"));
  });
  await expect(exerciseList.locator(".fit-detail-line")).toHaveCount(10);
  await expect(exerciseList.getByText("Gulir untuk memuat gerakan · 10 / 12")).toBeVisible();

  await page.goto("/app#/log");
  await expect(page.getByRole("heading", { name: "ADD EXERCISE" })).toBeVisible();
  const exercisePicker = page.locator("#exercisePicker");
  const initialPicker = await exercisePicker.evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    const visibleCards = [...element.querySelectorAll(".fit-ex-btn")].filter((card) => {
      const cardBounds = card.getBoundingClientRect();
      return cardBounds.top >= bounds.top && cardBounds.bottom <= bounds.bottom;
    });
    return { visibleCount: visibleCards.length, scrollHeight: element.scrollHeight, clientHeight: element.clientHeight };
  });
  expect(initialPicker.visibleCount).toBe(10);
  expect(initialPicker.scrollHeight).toBeGreaterThan(initialPicker.clientHeight);
  await exercisePicker.evaluate((element) => { element.scrollTop = element.scrollHeight; });
  const eleventhCard = exercisePicker.locator('[data-id="11"]');
  await expect.poll(() => eleventhCard.evaluate((card) => {
    const cardBounds = card.getBoundingClientRect();
    const pickerBounds = card.parentElement.getBoundingClientRect();
    return cardBounds.top >= pickerBounds.top && cardBounds.bottom <= pickerBounds.bottom;
  })).toBe(true);
});
