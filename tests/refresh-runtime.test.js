const test = require("node:test");
const assert = require("node:assert/strict");
const supertest = require("supertest");
const express = require("express");
const cookieParser = require("cookie-parser");
const { validate, schemas } = require("../src/middlewares/validation");
const { refreshAccessToken } = require("../src/middlewares/auth");

const app = express();
app.use(express.json());
app.use(cookieParser());
app.post("/api/v1/users/refresh", validate(schemas.authRefreshSchema), refreshAccessToken);
const request = supertest(app);

test("refresh cookie-only request without token returns controlled 401", async () => {
  const response = await request.post("/api/v1/users/refresh").send({});
  assert.equal(response.status, 401);
  assert.equal(response.body.status, "fail");
});

test("refresh rejects malformed cookie token", async () => {
  const response = await request
    .post("/api/v1/users/refresh")
    .set("Cookie", "fitai_refresh_token=invalid.jwt.token");
  assert.equal(response.status, 401);
});
