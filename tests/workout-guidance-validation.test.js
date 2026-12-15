const test = require("node:test");
const assert = require("node:assert/strict");
const { schemas } = require("../src/middlewares/validation");

test("exercise catalog mode defaults to repetition and accepts timed mode", () => {
  const base = { nama_latihan: "Push Up", kategori: "upper body", kalori_per_menit: 7 };
  assert.equal(schemas.exerciseCreateSchema.validate(base).value.mode_latihan, "repetition");
  assert.equal(
    schemas.exerciseCreateSchema.validate({ ...base, mode_latihan: "timed" }).value.mode_latihan,
    "timed"
  );
  assert.equal(
    schemas.adminExerciseUpdateSchema.validate({ mode_latihan: "timed" }).value.mode_latihan,
    "timed"
  );
  assert.ok(schemas.exerciseCreateSchema.validate({ ...base, mode_latihan: "automatic" }).error);
});

test("workout details accept repetitions or precise timed seconds, but not both", () => {
  const base = { user_id: 1, tanggal: "2026-12-01" };
  const reps = schemas.workoutLogCreateSchema.validate({
    ...base,
    details: [{ exercise_id: 1, set: 3, repetition: 12 }],
  });
  assert.equal(reps.error, undefined);
  assert.equal(reps.value.details[0].set, 3);

  const timed = schemas.workoutLogCreateSchema.validate({
    ...base,
    details: [{ exercise_id: 2, set: 4, durasi_detik: 30 }],
  });
  assert.equal(timed.error, undefined);
  assert.equal(timed.value.details[0].durasi_detik, 30);

  const ambiguous = schemas.workoutLogCreateSchema.validate({
    ...base,
    details: [{ exercise_id: 2, repetition: 12, durasi_detik: 30 }],
  });
  assert.ok(ambiguous.error);
});
