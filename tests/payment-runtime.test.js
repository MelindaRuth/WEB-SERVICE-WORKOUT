const test = require("node:test");
const assert = require("node:assert/strict");
const supertest = require("supertest");

const express = require("express");
const app = express();
app.use(express.json());
const paymentRouter = require("../src/routes/paymentRoutes");
app.use("/api/v1/payments", paymentRouter);
const { PricingPlan } = require("../src/models");

const request = supertest(app);

test("payment transaction requires authentication", async () => {
  const response = await request
    .post("/api/v1/payments/transaction")
    .send({ plan_id: 1 });
  assert.equal(response.status, 401);
  assert.equal(response.body.status, "fail");
});

test("payment notification stays public for Midtrans webhook", async () => {
  const response = await request
    .post("/api/v1/payments/notification")
    .send({ order_id: "invalid" });
  assert.equal(response.status, 403);
});

test("active pricing plans are publicly readable and exclude inactive plans", async () => {
  const originalFindAll = PricingPlan.findAll;
  let queryOptions;
  PricingPlan.findAll = async (options) => {
    queryOptions = options;
    return [{ id: 1, name: "Premium", price: "25000", duration_days: 30 }];
  };

  try {
    const response = await request.get("/api/v1/payments/plans");
    assert.equal(response.status, 200);
    assert.deepEqual(queryOptions.where, { is_active: true });
    assert.equal(response.body.data[0].id, 1);
  } finally {
    PricingPlan.findAll = originalFindAll;
  }
});
