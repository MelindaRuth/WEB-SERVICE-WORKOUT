const test = require("node:test");
const assert = require("node:assert/strict");
const { schemas } = require("../src/middlewares/validation");

test("role only accepts user or admin", () => {
  const invalid = schemas.adminUserUpdateSchema.validate({ role: "premium" });
  assert.ok(invalid.error);

  const valid = schemas.adminUserUpdateSchema.validate({ role: "admin", is_premium: true });
  assert.equal(valid.error, undefined);
});
