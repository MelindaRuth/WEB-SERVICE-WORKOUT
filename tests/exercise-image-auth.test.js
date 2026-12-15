const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const request = require("supertest");
const { exerciseRouter } = require("../src/routes");
const { User } = require("../src/models");
const { signAccessToken } = require("../src/utils/authTokens");

test("Free user is rejected by the image-generation API", async () => {
  const originalFindByPk = User.findByPk;
  const oldSecret = process.env.JWT_ACCESS_SECRET;
  process.env.JWT_ACCESS_SECRET = "test-access-secret-for-unit-test";
  User.findByPk = async () => ({ id: 17, role: "user", is_premium: false, premium_expires_at: null });
  const app = express();
  app.use(express.json());
  app.use("/api/v1/exercises", exerciseRouter);
  const token = signAccessToken({ id: 17, role: "user", is_premium: false });

  try {
    const response = await request(app)
      .post("/api/v1/exercises/1/generate-image")
      .set("Authorization", `Bearer ${token}`)
      .send({ prompt: "Clear exercise technique illustration" });

    assert.equal(response.status, 403);
    assert.match(response.body.message, /Premium/);
  } finally {
    User.findByPk = originalFindByPk;
    if (oldSecret === undefined) delete process.env.JWT_ACCESS_SECRET;
    else process.env.JWT_ACCESS_SECRET = oldSecret;
  }
});
