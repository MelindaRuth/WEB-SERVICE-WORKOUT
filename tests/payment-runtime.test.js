const test = require("node:test");
const assert = require("node:assert/strict");
const supertest = require("supertest");
const crypto = require("node:crypto");
const midtrans = require("midtrans-client");
const Transaction = require("midtrans-client/lib/transaction");

process.env.MIDTRANS_SERVER_KEY = "test-sandbox";
process.env.MIDTRANS_IS_PRODUCTION = "false";
process.env.JWT_ACCESS_SECRET = "test-access-secret";
process.env.APP_URL = "";

const express = require("express");
const app = express();
app.use(express.json());
const paymentRouter = require("../src/routes/paymentRoutes");
app.use("/api/v1/payments", paymentRouter);
app.use(require("../src/middlewares/errorHandler"));
const { PricingPlan, PaymentTransaction, User, sequelize } = require("../src/models");
const { signAccessToken } = require("../src/utils/authTokens");

const request = supertest(app);

const paymentFixture = (t, status = {}) => {
  const db = { LOCK: { UPDATE: "UPDATE" } };
  const user = {
    id: 21, role: "user", is_premium: false, premium_expires_at: new Date(0),
    async reload() { return this; },
    async update(fields, options) {
      assert.equal(options.transaction, db);
      Object.assign(this, fields);
    },
  };
  const payment = {
    order_id: "PREM-21-123", user_id: 21, plan_id: 1, status: "pending",
    amount_snapshot: "25000.00", currency: "IDR", paid_at: null,
    async update(fields, options) {
      assert.equal(options.transaction, db);
      Object.assign(this, fields);
    },
  };
  const body = {
    order_id: payment.order_id, transaction_status: "settlement", gross_amount: "25000.00",
    status_code: "200", currency: "IDR", fraud_status: "accept", ...status,
  };
  t.mock.method(sequelize, "transaction", async (callback) => callback(db));
  t.mock.method(User, "findByPk", async (id) => id === user.id ? user : null);
  t.mock.method(PricingPlan, "findByPk", async () => ({ duration_days: 14 }));
  t.mock.method(PaymentTransaction, "findAll", async ({ where }) => {
    assert.equal(where.user_id, user.id);
    assert.equal(where.paid_at, null);
    return [payment];
  });
  t.mock.method(PaymentTransaction, "findOne", async (opts) => {
    assert.equal(opts.where.order_id, payment.order_id);
    assert.equal(opts.lock, db.LOCK.UPDATE);
    return payment;
  });
  t.mock.method(Transaction.prototype, "status", async () => body);
  const auth = "Bearer " + signAccessToken(user);
  const sync = () => request.post("/api/v1/payments/sync").set("Authorization", auth);
  const notify = (payload) => request.post("/api/v1/payments/notification").send({
    ...payload,
    signature_key: crypto.createHash("sha512")
      .update(payload.order_id + payload.status_code + payload.gross_amount + process.env.MIDTRANS_SERVER_KEY)
      .digest("hex"),
  });
  return { user, payment, body, auth, sync, notify };
};

test("local Sandbox redirects back to the same app origin", async (t) => {
  const { auth } = paymentFixture(t);
  t.mock.method(PricingPlan, "findOne", async () => ({ id: 1, name: "Premium", price: 25000, currency: "IDR" }));
  t.mock.method(PaymentTransaction, "create", async () => {});
  const snap = t.mock.method(midtrans.Snap.prototype, "createTransaction", async () => ({ token: "token" }));
  await request.post("/api/v1/payments/transaction").set("Authorization", auth)
    .set("Host", "localhost:3000").send({ plan_id: 1 }).expect(201);
  assert.equal(snap.mock.calls[0].arguments[0].callbacks.finish, "http://localhost:3000/app");
});

test("sync requires authentication", async () => {
  await request.post("/api/v1/payments/sync").expect(401);
});

test("sync recovers a paid order behind an abandoned checkout and saves the same expiry", async (t) => {
  const { user, payment, sync, body, notify } = paymentFixture(t);
  PaymentTransaction.findAll.mock.mockImplementationOnce(async () => [{ order_id: "PREM-21-456" }, payment]);
  Transaction.prototype.status.mock.mockImplementationOnce(async () => { throw { httpStatusCode: 404 }; });
  const response = await sync().expect(200);
  assert.equal(response.body.data.is_premium, true);
  assert.equal(user.is_premium, true);
  assert.equal(payment.status, "settlement");
  assert.equal(payment.signature_verified, false);
  assert.equal(payment.premium_expires_at, user.premium_expires_at);
  const expiry = new Date(payment.premium_starts_at);
  expiry.setDate(expiry.getDate() + 14);
  assert.deepEqual(user.premium_expires_at, expiry);
  assert.equal(response.body.data.premium_expires_at, expiry.toISOString());
  await notify({ ...body, transaction_status: "pending", status_code: "201" }).expect(200);
  assert.equal(payment.status, "settlement");
  user.is_premium = false;
  await notify(body).expect(200);
  assert.equal(user.is_premium, false);
  assert.equal(payment.signature_verified, true);
});

test("sync ignores client payment fields when Midtrans reports pending", async (t) => {
  const { sync, user, payment } = paymentFixture(t, { transaction_status: "pending", status_code: "201" });
  const result = await sync().send({ user_id: 7, order_id: "PREM-7-999", transaction_status: "settlement" }).expect(200);
  assert.equal(result.body.data.has_pending_payment, true);
  assert.equal(user.is_premium, false);
  assert.equal(payment.paid_at, null);
  assert.equal(Transaction.prototype.status.mock.calls[0].arguments[0], payment.order_id);
});

test("signed capture waits for fraud acceptance, then activates once", async (t) => {
  const { notify, body, payment, user } = paymentFixture(t, { transaction_status: "capture" });
  await notify({ ...body, fraud_status: "challenge" }).expect(200);
  assert.equal(payment.status, "capture_pending");
  assert.equal(user.is_premium, false);
  await notify(body).expect(200);
  assert.equal(user.is_premium, true);
  const expiry = user.premium_expires_at;
  await notify({ ...body, transaction_status: "settlement" }).expect(200);
  assert.equal(payment.status, "settlement");
  assert.equal(user.premium_expires_at, expiry);
});

test("mismatched amounts, unrelated orders and upstream errors cannot grant Premium", async (t) => {
  const { sync, user, payment, body } = paymentFixture(t, { gross_amount: "123.00" });
  await sync().expect(400);
  body.order_id = "PREM-21-999";
  await sync().expect(502);
  Transaction.prototype.status.mock.mockImplementationOnce(async () => { throw { httpStatusCode: 403 }; });
  await sync().expect(502);
  assert.equal(payment.paid_at, null);
  assert.equal(user.is_premium, false);
});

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
