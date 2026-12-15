const test = require("node:test");
const assert = require("node:assert/strict");
const { schemas } = require("../src/middlewares/validation");

test("admin exercise update accepts full edit fields", () => {
  const result = schemas.adminExerciseUpdateSchema.validate({
    nama_latihan: "Barbell Squat",
    kategori: "lower body",
    equipment: "barbell",
    body_part: "legs",
    kalori_per_menit: 8,
    is_premium_only: true,
  });
  assert.equal(result.error, undefined);
});

test("admin exercise update requires at least one field", () => {
  const result = schemas.adminExerciseUpdateSchema.validate({});
  assert.ok(result.error);
});

test("pricing update accepts dynamic full edit fields", () => {
  const result = schemas.pricingPlanUpdateSchema.validate({
    name: "Premium Tahunan",
    price: 250000,
    duration_days: 365,
    features: ["AI Coach", "Custom Equipment"],
  });
  assert.equal(result.error, undefined);
});

test("admin user update accepts role and premium", () => {
  const result = schemas.adminUserUpdateSchema.validate({ role: "admin", is_premium: true });
  assert.equal(result.error, undefined);
});
