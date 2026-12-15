const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const supertest = require("supertest");

const app = express();
app.use("/admin", require("../src/routes/adminRoutes"));

test("admin audit log route is registered and requires authentication", async () => {
  const response = await supertest(app).get("/admin/audit-logs");
  assert.equal(response.status, 401);
});
