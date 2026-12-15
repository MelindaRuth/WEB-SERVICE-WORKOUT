const test = require("node:test");
const assert = require("node:assert/strict");
const { schemas } = require("../src/middlewares/validation");

test("workout history accepts duration sorting", () => {
  const result = schemas.userWorkoutLogsQuerySchema.validate({
    sort: "durasi_menit",
    order: "desc",
  });
  assert.equal(result.error, undefined);
});
