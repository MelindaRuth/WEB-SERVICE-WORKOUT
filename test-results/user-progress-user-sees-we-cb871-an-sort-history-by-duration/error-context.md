# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: user-progress.spec.js >> user sees weekly activity estimate and can sort history by duration
- Location: e2e\user-progress.spec.js:3:1

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByText('ESTIMASI AKTIVITAS 7 HARI')
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByText('ESTIMASI AKTIVITAS 7 HARI') with timeout 5000ms
  - waiting for getByText('ESTIMASI AKTIVITAS 7 HARI')

```

```yaml
- banner:
  - button "Buka navigasi": ☰
  - text: FITAI
  - button "Ganti mode terang dan gelap": 🌙
  - text: 0 🔥
  - button "Buka profil": D
- complementary "Navigasi utama":
  - text: NAVIGATION
  - button "Tutup navigasi": ×
  - navigation:
    - link "⚡ HOME Ringkasan aktivitas":
      - /url: "#/home"
      - text: ⚡
      - strong: HOME
      - text: Ringkasan aktivitas
    - link "📋 LOG Catat latihan":
      - /url: "#/log"
      - text: 📋
      - strong: LOG
      - text: Catat latihan
    - link "✦ AI COACH Program latihan":
      - /url: "#/coach"
      - text: ✦
      - strong: AI COACH
      - text: Program latihan
    - link "📈 PROGRESS Lihat perkembangan":
      - /url: "#/progress"
      - text: 📈
      - strong: PROGRESS
      - text: Lihat perkembangan
- main:
  - text: ⚠️
  - paragraph: api.listActivePricingPlans is not a function
  - button "COBA LAGI"
```

# Test source

```ts
  1  | const { test, expect } = require("@playwright/test");
  2  | 
  3  | test("user sees weekly activity estimate and can sort history by duration", async ({ page }) => {
  4  |   let historyRequest;
  5  |   await page.route("**/api/v1/users/login", async (route) => {
  6  |     await route.fulfill({
  7  |       contentType: "application/json",
  8  |       body: JSON.stringify({
  9  |         status: "success",
  10 |         data: {
  11 |           id: 21,
  12 |           nama: "Demo User",
  13 |           username: "demo",
  14 |           email: "demo@fitai.local",
  15 |           role: "user",
  16 |           is_premium: false,
  17 |           access_token: "test-user-token",
  18 |         },
  19 |       }),
  20 |     });
  21 |   });
  22 |   await page.route("**/api/v1/users/21", async (route) => {
  23 |     await route.fulfill({
  24 |       contentType: "application/json",
  25 |       body: JSON.stringify({
  26 |         status: "success",
  27 |         data: {
  28 |           id: 21,
  29 |           nama: "Demo User",
  30 |           username: "demo",
  31 |           email: "demo@fitai.local",
  32 |           role: "user",
  33 |           is_premium: false,
  34 |           umur: 28,
  35 |           berat_badan: 70,
  36 |           tinggi_badan: 175,
  37 |           workout_logs: [],
  38 |         },
  39 |       }),
  40 |     });
  41 |   });
  42 |   await page.route("**/api/v1/payments/plans", async (route) => {
  43 |     await route.fulfill({ contentType: "application/json", body: JSON.stringify({ status: "success", data: [] }) });
  44 |   });
  45 |   await page.route("**/api/v1/workout-logs/statistik**", async (route) => {
  46 |     await route.fulfill({
  47 |       contentType: "application/json",
  48 |       body: JSON.stringify({
  49 |         status: "success",
  50 |         data: { total_sesi: 0, gerakan_divariasikan: 0, total_kalori: 0, rata_kalori_per_sesi: 0 },
  51 |       }),
  52 |     });
  53 |   });
  54 |   await page.route("**/api/v1/users/21/workout-logs**", async (route) => {
  55 |     historyRequest = new URL(route.request().url());
  56 |     await route.fulfill({
  57 |       contentType: "application/json",
  58 |       body: JSON.stringify({ status: "success", total: 0, data: [] }),
  59 |     });
  60 |   });
  61 | 
  62 |   await page.goto("/app");
  63 |   await page.getByPlaceholder("email@contoh.com").fill("demo@fitai.local");
  64 |   await page.getByPlaceholder("••••••••").fill("password123");
  65 |   await page.getByRole("button", { name: "MASUK" }).click();
> 66 |   await expect(page.getByText("ESTIMASI AKTIVITAS 7 HARI")).toBeVisible();
     |                                                             ^ Error: expect(locator).toBeVisible() failed
  67 |   await expect(page.getByText("613 kcal")).toBeVisible();
  68 | 
  69 |   await page.goto("/app#/progress");
  70 |   await page.locator("#historySort").selectOption("durasi_menit");
  71 |   await page.locator("#historyOrder").selectOption("asc");
  72 |   await page.getByRole("button", { name: "FILTER RIWAYAT" }).click();
  73 |   await expect.poll(() => historyRequest?.searchParams.get("sort")).toBe("durasi_menit");
  74 |   expect(historyRequest.searchParams.get("order")).toBe("asc");
  75 | });
  76 | 
```