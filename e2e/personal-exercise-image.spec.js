const { test, expect } = require("@playwright/test");

async function signInAs(page, isPremium) {
  await page.route("**/api/v1/payments/sync", (route) =>
    route.fulfill({ json: { status: "success", data: { user_id: 21, is_premium: isPremium } } }));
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
          is_premium: isPremium,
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
          is_premium: isPremium,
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
      body: JSON.stringify({ status: "success", data: { total_sesi: 0, gerakan_divariasikan: 0, total_kalori: 0, rata_kalori_per_sesi: 0 } }),
    });
  });

  await page.goto("/app");
  await page.getByPlaceholder("email@contoh.com").fill("demo@fitai.local");
  await page.getByPlaceholder("••••••••").fill("password123");
  await page.getByRole("button", { name: "MASUK" }).click();
  await expect(page.getByText("FITAI").first()).toBeVisible();
}

test("Premium can generate a per-user exercise image and reuse it in the demo modal", async ({ page }) => {
  let generated = false;
  let generationRequest;
  const personalMedia = {
    id: 901,
    url: "/api/v1/exercises/1/media/901/content",
    media_type: "image",
    is_primary: true,
    status: "ready",
    credit: "Cloudflare Workers AI",
    source: "text_to_image",
    is_personal: true,
  };
  let generationCount = 0;
  let confirmationText = "";
  page.on("dialog", async (dialog) => {
    confirmationText = dialog.message();
    await dialog.accept();
  });
  await signInAs(page, true);
  await page.route("**/api/v1/exercises**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname.endsWith("/image-quota")) {
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({
          status: "success",
          data: { monthlyLimit: 30, dailyLimit: 5, monthlyRemaining: 29, dailyRemaining: 4 },
        }),
      });
      return;
    }
    if (url.pathname.endsWith("/content")) {
      await route.fulfill({ contentType: "image/jpeg", body: Buffer.from([0xff, 0xd8, 0xff, 0xd9]) });
      return;
    }
    if (request.method() === "POST") {
      generationRequest = request.postDataJSON();
      generationCount += 1;
      generated = true;
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({
          status: "success",
          data: { ...personalMedia, id: 900 + generationCount },
        }),
      });
      return;
    }
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        status: "success",
        total: 1,
        data: [{
          id: 1,
          nama_latihan: "Plank",
          kategori: "core",
          equipment: "bodyweight",
          body_part: "core",
          mode_latihan: "timed",
          is_premium_only: false,
          media: generated ? [personalMedia] : [],
        }],
      }),
    });
  });

  await page.goto("/app#/log");
  const generate = page.getByRole("button", { name: "BUAT CONTOH AI", exact: true });
  await expect(generate).toBeVisible();
  await generate.click();
  await expect.poll(() => generated).toBe(true);
  expect(generationRequest.prompt).toContain("Plank");
  await expect(page.locator('[data-generate-personal-image="1"]')).toHaveCount(0);

  const regenerate = page.locator('[data-regenerate-personal-image="1"]');
  await expect(regenerate).toBeVisible();
  await regenerate.click();
  await expect.poll(() => generationCount).toBe(2);
  expect(confirmationText).toContain("4/5 hari ini");
  expect(confirmationText).toContain("29/30 bulan ini");

  await page.locator('[data-demo-id="1"]').click();
  await expect(page.locator("#modalDemoBody img")).toHaveAttribute("src", /blob:/);
});

test("Free user gets a Premium upsell instead of a generation action", async ({ page }) => {
  await signInAs(page, false);
  await page.route("**/api/v1/exercises**", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        status: "success",
        total: 1,
        data: [{
          id: 1,
          nama_latihan: "Plank",
          kategori: "core",
          equipment: "bodyweight",
          body_part: "core",
          mode_latihan: "timed",
          is_premium_only: false,
          media: [],
        }],
      }),
    });
  });

  await page.goto("/app#/log");
  await expect(page.getByRole("button", { name: "AI · PREMIUM ✦", exact: true })).toBeVisible();
  await expect(page.locator("[data-generate-personal-image]")).toHaveCount(0);
});

test("Free badge opens Premium benefits and takes the user to the package offer", async ({ page }) => {
  await signInAs(page, false);
  await page.goto("/app#/coach");

  await page.getByRole("button", { name: "FREE", exact: true }).click();
  const modal = page.locator("#modalPremiumUpgrade");
  await expect(modal).toBeVisible();
  await expect(modal).toContainText("Program AI yang disesuaikan dengan tujuan dan profilmu");
  await expect(modal).toContainText("Pemetaan alat latihan yang lebih lengkap");

  await page.getByRole("button", { name: "LIHAT PAKET PREMIUM" }).click();
  const packageOffer = page.locator("#premiumUpgradeCard");
  await expect(packageOffer).toBeVisible();
  await expect(packageOffer).toContainText("UPGRADE KE PREMIUM");
});

test("Clicking or keyboard-activating a locked exercise opens the Premium upsell without selecting it", async ({ page }) => {
  await signInAs(page, false);
  await page.route("**/api/v1/exercises**", async (route) => {
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        status: "success",
        total: 1,
        data: [{
          id: 7,
          nama_latihan: "Dragon Flag",
          kategori: "core",
          equipment: "bodyweight",
          body_part: "core",
          mode_latihan: "repetition",
          is_premium_only: true,
          media: [],
        }],
      }),
    });
  });

  await page.goto("/app#/log");
  const exercise = page.locator('[data-id="7"]');
  await expect(exercise).toHaveAttribute("tabindex", "0");
  await exercise.click();

  const modal = page.locator("#modalPremiumUpgrade");
  await expect(modal).toBeVisible();
  await expect(modal).toContainText("Dragon Flag khusus Premium");
  await expect(exercise).not.toHaveClass(/\bactive\b/);

  await page.getByRole("button", { name: "LANJUT GRATIS" }).click();
  await exercise.focus();
  await page.keyboard.press("Enter");
  await expect(modal).toBeVisible();
});
