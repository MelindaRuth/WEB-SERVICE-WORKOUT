const { test, expect } = require("@playwright/test");

test.beforeEach(async ({ page }) => {
  await page.route("**/api/v1/payments/sync", (route) =>
    route.fulfill({ json: { status: "success", data: { user_id: 21, is_premium: false } } }));
});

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
  await expect(page.locator("#topbarActions")).toBeHidden();
  await page.getByPlaceholder("email@contoh.com").fill("demo@fitai.local");
  await page.getByPlaceholder("••••••••").fill("password123");
  await page.getByRole("button", { name: "MASUK" }).click();
  await expect(page.locator("#topbarActions")).toBeVisible();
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
  let workoutPayload;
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
    const data = Array.from({ length: 28 }, (_, index) => ({
      id: index + 1,
      nama_latihan: `Exercise ${index + 1}`,
      equipment: "bodyweight",
      body_part: "full body",
      mode_latihan: index === 1 ? "timed" : "repetition",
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
  await page.route("**/api/v1/workout-logs", async (route) => {
    if (route.request().method() === "POST") {
      workoutPayload = route.request().postDataJSON();
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({ status: "success", data: { id: 700 } }),
      });
      return;
    }
    await route.continue();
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
  await expect(exercisePicker.locator(".fit-ex-btn")).toHaveCount(28);
  await expect(page.getByRole("button", { name: "LIHAT LEBIH BANYAK" })).toHaveCount(0);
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
  const scrolledPicker = await exercisePicker.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
    return { scrollTop: element.scrollTop, clientHeight: element.clientHeight, scrollHeight: element.scrollHeight };
  });
  expect(scrolledPicker.scrollTop).toBeGreaterThan(0);
  expect(scrolledPicker.scrollTop + scrolledPicker.clientHeight).toBeGreaterThanOrEqual(scrolledPicker.scrollHeight - 1);
  await exercisePicker.evaluate((element) => {
    element.scrollTop = 0;
  });
  const firstExercise = exercisePicker.locator('[data-id="1"]');
  await firstExercise.scrollIntoViewIfNeeded();
  await firstExercise.click();
  await expect(firstExercise).toHaveAttribute("aria-pressed", "true");
  const secondExercise = exercisePicker.locator('[data-id="2"]');
  await secondExercise.scrollIntoViewIfNeeded();
  await secondExercise.click();
  await expect(page.locator(".fit-plan-item")).toHaveCount(2);
  await expect(page.locator('[data-plan-id="1"][data-plan-field="sets"]')).toHaveValue("3");
  await expect(page.locator('[data-plan-id="1"][data-plan-field="target"]')).toHaveValue("12");
  await expect(page.locator('[data-plan-id="2"][data-plan-field="sets"]')).toHaveValue("4");
  await expect(page.locator('[data-plan-id="2"][data-plan-field="target"]')).toHaveValue("30");
  await page.locator('[data-plan-id="1"][data-plan-field="sets"]').fill("1");
  await page.locator('[data-plan-id="1"][data-plan-field="rest"]').fill("1");
  await page.locator('[data-plan-id="2"][data-plan-field="sets"]').fill("1");
  await page.locator('[data-plan-id="2"][data-plan-field="target"]').fill("1");
  await page.locator('[data-plan-id="2"][data-plan-field="rest"]').fill("1");
  await page.getByRole("button", { name: "MULAI LATIHAN · 2" }).click();

  await expect(page.locator("#guidedWorkoutModal")).toHaveClass(/show/);
  await expect(page.locator("#guidedWorkoutLabel")).toHaveText("Exercise 1");
  await expect(page.locator("#guidedWorkoutPhase")).toHaveText("GERAKAN · REPETISI");
  await page.locator("#btnGuidedAction").click();
  await expect(page.locator("#guidedWorkoutPhase")).toHaveText("ISTIRAHAT");
  await expect(page.locator("#btnGuidedAdvance")).toBeEnabled({ timeout: 3000 });
  await expect(page.locator("#btnGuidedAdvance")).toHaveText("LANJUT · Exercise 2");
  await page.locator("#btnGuidedAdvance").click();
  await expect(page.locator("#guidedWorkoutLabel")).toHaveText("Exercise 2");
  await expect(page.locator("#guidedWorkoutStatus")).toHaveText("TEKAN SAAT SIAP");
  await expect(page.locator("#btnGuidedStart")).toBeVisible();
  await page.waitForTimeout(1100);
  await expect(page.locator("#guidedWorkoutStatus")).toHaveText("TEKAN SAAT SIAP");
  await page.locator("#btnGuidedStart").click();
  await expect(page.locator("#guidedWorkoutStatus")).toHaveText("WAKTU SET SELESAI", { timeout: 3000 });
  await page.locator("#btnGuidedAdvance").click();
  await expect(page.locator("#guidedWorkoutPhase")).toHaveText("ISTIRAHAT");
  await expect(page.locator("#btnGuidedAdvance")).toBeEnabled({ timeout: 3000 });
  await expect(page.locator("#btnGuidedAdvance")).toHaveText("SELESAI & SIMPAN LOG");
  await page.locator("#btnGuidedAdvance").click();
  await expect.poll(() => workoutPayload?.details?.length).toBe(2);
  expect(workoutPayload.details.map((detail) => detail.exercise_id)).toEqual([1, 2]);
  expect(workoutPayload.details).toEqual([
    { exercise_id: 1, set: 1, repetition: 12 },
    { exercise_id: 2, set: 1, durasi_detik: 1 },
  ]);
});

test("session history displays ten sessions per page and paginates server results", async ({ page }) => {
  let historyRequest;
  await page.addInitScript(() => {
    localStorage.setItem("fitai_user_id", "21");
    localStorage.setItem("fitai_access_token", "test-user-token");
  });
  await page.route("**/api/v1/users/21", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        status: "success",
        data: { id: 21, nama: "Demo User", username: "demo", role: "user", is_premium: false, workout_logs: [] },
      }),
    });
  });
  await page.route("**/api/v1/workout-logs/statistik**", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        status: "success",
        data: { total_sesi: 25, gerakan_divariasikan: 1, total_kalori: 250, rata_kalori_per_sesi: 10 },
      }),
    });
  });
  await page.route("**/api/v1/users/21/workout-logs**", async (route) => {
    historyRequest = new URL(route.request().url());
    const limit = Number(historyRequest.searchParams.get("limit"));
    const offset = Number(historyRequest.searchParams.get("offset"));
    const total = 25;
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        status: "success",
        total,
        limit,
        offset,
        data: Array.from({ length: Math.max(0, Math.min(limit, total - offset)) }, (_, index) => {
          const id = offset + index + 1;
          return {
            id,
            tanggal: new Date(Date.UTC(2026, 0, id)).toISOString().slice(0, 10),
            total_kalori: 10,
            durasi_menit: 5,
            catatan: null,
          };
        }),
      }),
    });
  });
  await page.route(/\/api\/v1\/workout-logs\/\d+$/, async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ status: "success", data: { id: Number(new URL(route.request().url()).pathname.split("/").pop()), exercises: [] } }),
    });
  });

  await page.goto("/app#/progress");
  await expect(page.locator("[data-history-exercises]")).toHaveCount(10);
  expect(historyRequest.searchParams.get("limit")).toBe("10");
  await expect(page.getByText("1–10 / 25")).toBeVisible();

  await page.getByRole("button", { name: "SELANJUTNYA →" }).click();
  await expect.poll(() => historyRequest?.searchParams.get("offset")).toBe("10");
  await expect(page.locator("[data-history-exercises]")).toHaveCount(10);
  await expect(page.getByText("11–20 / 25")).toBeVisible();

  await page.getByRole("button", { name: "SELANJUTNYA →" }).click();
  await expect.poll(() => historyRequest?.searchParams.get("offset")).toBe("20");
  await expect(page.locator("[data-history-exercises]")).toHaveCount(5);
  await expect(page.getByText("21–25 / 25")).toBeVisible();
  await expect(page.getByRole("button", { name: "SELANJUTNYA →" })).toBeDisabled();

  await page.getByRole("button", { name: "← SEBELUMNYA" }).click();
  await expect.poll(() => historyRequest?.searchParams.get("offset")).toBe("10");
  await expect(page.locator("[data-history-exercises]")).toHaveCount(10);
  await expect(page.getByText("11–20 / 25")).toBeVisible();
});
