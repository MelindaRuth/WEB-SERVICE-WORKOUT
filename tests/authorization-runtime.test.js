const test = require("node:test");
const assert = require("node:assert/strict");
const supertest = require("supertest");

const app = require("express")();
app.use(require("express").json());

const { requireAuth, requirePremium, requireAdmin, optionalAuth } = require("../src/middlewares/auth");
app.get("/protected", requireAuth, (req, res) => res.json({ status: "success", data: req.auth }));
app.get("/admin", requireAuth, requireAdmin, (req, res) => res.json({ status: "success" }));

const request = supertest(app);

test("protected route rejects missing bearer token", async () => {
  const response = await request.get("/protected");
  assert.equal(response.status, 401);
  assert.equal(response.body.status, "fail");
});

test("admin route rejects missing bearer token", async () => {
  const response = await request.get("/admin");
  assert.equal(response.status, 401);
});

test("protected route rejects malformed bearer token", async () => {
  const response = await request.get("/protected").set("Authorization", "Bearer invalid-token");
  assert.equal(response.status, 401);
});

test("Premium image generation middleware denies Free users", async () => {
  let nextCalled = false;
  const res = {
    code: null,
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await requirePremium({ auth: { user: { is_premium: false } } }, res, () => { nextCalled = true; });
  assert.equal(res.code, 403);
  assert.equal(nextCalled, false);
});

test("Premium image generation middleware denies expired Premium", async () => {
  let updated = null;
  let nextCalled = false;
  const user = {
    is_premium: true,
    premium_expires_at: new Date(Date.now() - 1000),
    async update(changes) { updated = changes; },
  };
  const res = {
    code: null,
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await requirePremium({ auth: { user, is_premium: true } }, res, () => { nextCalled = true; });
  assert.equal(res.code, 403);
  assert.deepEqual(updated, { is_premium: false });
  assert.equal(nextCalled, false);
});

test("public catalog optional authentication accepts requests without a token", async () => {
  let nextCalled = false;
  const req = { headers: {} };
  await optionalAuth(req, {}, () => { nextCalled = true; });
  assert.equal(nextCalled, true);
  assert.equal(req.auth, null);
});

test("public catalog treats invalid bearer tokens as anonymous", async () => {
  let nextCalled = false;
  const req = { headers: { authorization: "Bearer invalid-token" } };
  await optionalAuth(req, {}, () => { nextCalled = true; });
  assert.equal(nextCalled, true);
  assert.equal(req.auth, null);
});
