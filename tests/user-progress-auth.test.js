const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const request = require("supertest");
const { userRouter } = require("../src/routes");

test("user workout history requires authentication before reading request auth", async () => {
  const app = express();
  app.use("/api/v1/users", userRouter);
  const response = await request(app).get("/api/v1/users/21/workout-logs");

  assert.equal(response.status, 401);
  assert.match(response.body.message, /Autentikasi diperlukan/);
});
