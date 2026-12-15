const test = require("node:test");
const assert = require("node:assert/strict");
const axios = require("axios");
const fs = require("fs");
const {
  DEFAULT_IMAGE_MODEL,
  CloudflareImageError,
  decodeJpeg,
  generateCloudflareImage,
} = require("../src/services/cloudflareImage");
const { Exercise, ExerciseMedia, User } = require("../src/models");
const { sequelize } = require("../src/config/database");
const { generateExerciseImage } = require("../src/controllers/adminController");
const { generatePersonalExerciseImage } = require("../src/controllers/exerciseController");

const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
const responseFor = (data) => ({ data: { success: true, result: { image: data } } });
const createTransaction = () => ({
  LOCK: { UPDATE: "UPDATE" },
  finished: null,
  async commit() { this.finished = "commit"; },
  async rollback() { this.finished = "rollback"; },
});

test("Cloudflare Workers AI uses the documented endpoint and returns a validated JPEG", async () => {
  let request;
  const result = await generateCloudflareImage({
    accountId: "account-123",
    apiToken: "test-token",
    model: DEFAULT_IMAGE_MODEL,
    prompt: "Clean exercise illustration",
    timeout: 12345,
    httpClient: {
      post: async (...args) => {
        request = args;
        return responseFor(jpeg.toString("base64"));
      },
    },
  });

  assert.equal(result.toString("hex"), jpeg.toString("hex"));
  assert.equal(request[0], `https://api.cloudflare.com/client/v4/accounts/account-123/ai/run/${DEFAULT_IMAGE_MODEL}`);
  assert.deepEqual(request[1], { prompt: "Clean exercise illustration" });
  assert.equal(request[2].headers.Authorization, "Bearer test-token");
  assert.equal(request[2].timeout, 12345);
});

test("Cloudflare response parser rejects missing, malformed, and non-JPEG image data", async () => {
  assert.throws(() => decodeJpeg("not-base64"), { code: "INVALID_IMAGE" });
  assert.throws(() => decodeJpeg(Buffer.from("not jpeg").toString("base64")), { code: "INVALID_IMAGE" });
  await assert.rejects(
    generateCloudflareImage({
      accountId: "account-123",
      apiToken: "test-token",
      prompt: "Exercise",
      httpClient: { post: async () => ({ data: { success: true, result: {} } }) },
    }),
    { code: "INVALID_RESPONSE" },
  );
});

test("Cloudflare image generation requires server credentials", async () => {
  await assert.rejects(
    generateCloudflareImage({
      accountId: "",
      apiToken: "",
      prompt: "Exercise",
      httpClient: { post: async () => assert.fail("must not make an upstream request") },
    }),
    (error) => error instanceof CloudflareImageError && error.code === "CONFIG_MISSING",
  );
});

test("admin image endpoint reports missing Cloudflare configuration without calling upstream", async () => {
  const originalFindByPk = Exercise.findByPk;
  const oldAccountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const oldApiToken = process.env.CLOUDFLARE_API_TOKEN;
  const originalTransaction = sequelize.transaction;
  const originalFindUser = User.findByPk;
  const originalCount = ExerciseMedia.count;
  delete process.env.CLOUDFLARE_ACCOUNT_ID;
  delete process.env.CLOUDFLARE_API_TOKEN;
  Exercise.findByPk = async () => ({ id: 8 });
  sequelize.transaction = async () => createTransaction();
  User.findByPk = async () => ({ id: 17 });
  ExerciseMedia.count = async () => 0;

  const res = {
    code: null,
    body: null,
    status(code) {
      this.code = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  try {
    await generateExerciseImage({ params: { id: "8" }, validated: {} }, res);
    assert.equal(res.code, 503);
    assert.match(res.body.message, /Cloudflare Workers AI/);
  } finally {
    Exercise.findByPk = originalFindByPk;
    sequelize.transaction = originalTransaction;
    User.findByPk = originalFindUser;
    ExerciseMedia.count = originalCount;
    if (oldAccountId === undefined) delete process.env.CLOUDFLARE_ACCOUNT_ID;
    else process.env.CLOUDFLARE_ACCOUNT_ID = oldAccountId;
    if (oldApiToken === undefined) delete process.env.CLOUDFLARE_API_TOKEN;
    else process.env.CLOUDFLARE_API_TOKEN = oldApiToken;
  }
});

test("Cloudflare failure during regeneration keeps the existing personal primary image", async () => {
  const originalFindByPk = Exercise.findByPk;
  const originalFindUser = User.findByPk;
  const originalCount = ExerciseMedia.count;
  const originalCreate = ExerciseMedia.create;
  const originalUpdate = ExerciseMedia.update;
  const originalTransaction = sequelize.transaction;
  const originalPost = axios.post;
  const oldAccountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const oldApiToken = process.env.CLOUDFLARE_API_TOKEN;
  process.env.CLOUDFLARE_ACCOUNT_ID = "test-account";
  process.env.CLOUDFLARE_API_TOKEN = "test-token";
  const existing = { id: 44, owner_user_id: 17, status: "ready", is_primary: true };
  const operations = { destroyed: false, updates: 0, providerCalls: 0 };
  Exercise.findByPk = async () => ({
    id: 8,
    nama_latihan: "Plank",
    kategori: "core",
    equipment: "bodyweight",
    body_part: "core",
  });
  User.findByPk = async () => ({ id: 17 });
  ExerciseMedia.count = async () => 0;
  sequelize.transaction = async () => createTransaction();
  ExerciseMedia.create = async (attributes) => ({
    ...attributes,
    id: 77,
    async destroy() { operations.destroyed = true; },
  });
  ExerciseMedia.update = async () => { operations.updates += 1; };
  axios.post = async () => {
    operations.providerCalls += 1;
    throw new Error("Cloudflare unavailable");
  };
  const res = {
    code: null,
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; },
  };

  try {
    await generatePersonalExerciseImage({
      params: { id: "8" },
      auth: { user_id: 17 },
      validated: { prompt: "Clear plank instruction", is_primary: true },
    }, res);
    assert.equal(res.code, 503);
    assert.equal(operations.providerCalls, 1);
    assert.equal(operations.destroyed, true);
    assert.equal(operations.updates, 0);
    assert.equal(existing.is_primary, true);
  } finally {
    Exercise.findByPk = originalFindByPk;
    User.findByPk = originalFindUser;
    ExerciseMedia.count = originalCount;
    ExerciseMedia.create = originalCreate;
    ExerciseMedia.update = originalUpdate;
    sequelize.transaction = originalTransaction;
    axios.post = originalPost;
    if (oldAccountId === undefined) delete process.env.CLOUDFLARE_ACCOUNT_ID;
    else process.env.CLOUDFLARE_ACCOUNT_ID = oldAccountId;
    if (oldApiToken === undefined) delete process.env.CLOUDFLARE_API_TOKEN;
    else process.env.CLOUDFLARE_API_TOKEN = oldApiToken;
  }
});

test("server rejects image generation when the daily quota is exhausted", async () => {
  const originals = {
    findByPk: Exercise.findByPk,
    findUser: User.findByPk,
    count: ExerciseMedia.count,
    create: ExerciseMedia.create,
    transaction: sequelize.transaction,
    post: axios.post,
    accountId: process.env.CLOUDFLARE_ACCOUNT_ID,
    apiToken: process.env.CLOUDFLARE_API_TOKEN,
  };
  const operations = { providerCalls: 0 };
  Exercise.findByPk = async () => ({ id: 8, nama_latihan: "Plank" });
  User.findByPk = async () => ({ id: 17 });
  ExerciseMedia.count = async () => 5;
  ExerciseMedia.create = async () => assert.fail("quota rejection must happen before reservation");
  sequelize.transaction = async () => createTransaction();
  axios.post = async () => { operations.providerCalls += 1; };
  process.env.CLOUDFLARE_ACCOUNT_ID = "test-account";
  process.env.CLOUDFLARE_API_TOKEN = "test-token";
  const res = {
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; },
  };

  try {
    await generatePersonalExerciseImage({
      params: { id: "8" },
      auth: { user_id: 17 },
      validated: { prompt: "Clear plank instruction", is_primary: true },
    }, res);

    assert.equal(res.code, 429);
    assert.equal(res.body.data.dailyLimit, 5);
    assert.equal(res.body.data.monthlyLimit, 30);
    assert.equal(res.body.data.dailyRemaining, 0);
    assert.equal(operations.providerCalls, 0);
  } finally {
    Exercise.findByPk = originals.findByPk;
    User.findByPk = originals.findUser;
    ExerciseMedia.count = originals.count;
    ExerciseMedia.create = originals.create;
    sequelize.transaction = originals.transaction;
    axios.post = originals.post;
    if (originals.accountId === undefined) delete process.env.CLOUDFLARE_ACCOUNT_ID;
    else process.env.CLOUDFLARE_ACCOUNT_ID = originals.accountId;
    if (originals.apiToken === undefined) delete process.env.CLOUDFLARE_API_TOKEN;
    else process.env.CLOUDFLARE_API_TOKEN = originals.apiToken;
  }
});

test("Premium can generate and regenerate private images for the same exercise", async () => {
  const originals = {
    findByPk: Exercise.findByPk,
    findOne: ExerciseMedia.findOne,
    findUser: User.findByPk,
    count: ExerciseMedia.count,
    transaction: sequelize.transaction,
    create: ExerciseMedia.create,
    update: ExerciseMedia.update,
    post: axios.post,
    mkdirSync: fs.mkdirSync,
    writeFileSync: fs.writeFileSync,
    accountId: process.env.CLOUDFLARE_ACCOUNT_ID,
    apiToken: process.env.CLOUDFLARE_API_TOKEN,
  };
  process.env.CLOUDFLARE_ACCOUNT_ID = "test-account";
  process.env.CLOUDFLARE_API_TOKEN = "test-token";
  sequelize.transaction = async () => createTransaction();
  User.findByPk = async () => ({ id: 17 });
  ExerciseMedia.count = async () => 0;
  const operations = { creates: [], updates: [], providerCalls: 0, writtenPaths: [] };
  Exercise.findByPk = async () => ({
    id: 8,
    nama_latihan: "Plank",
    kategori: "core",
    equipment: "bodyweight",
    body_part: "core",
  });
  ExerciseMedia.findOne = async () => null;
  ExerciseMedia.create = async (attributes) => {
    const id = 100 + operations.creates.length;
    operations.creates.push(attributes);
    const claim = {
      ...attributes,
      id,
      async update(changes) { Object.assign(this, changes); },
      async destroy() {},
    };
    return claim;
  };
  ExerciseMedia.update = async (changes, options) => {
    operations.updates.push({ changes, where: options.where });
    return [1];
  };
  axios.post = async () => {
    operations.providerCalls += 1;
    return responseFor(jpeg.toString("base64"));
  };
  fs.mkdirSync = () => {};
  fs.writeFileSync = (filePath) => { operations.writtenPaths.push(filePath); };
  const res = {
    code: null,
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; },
  };

  try {
    const request = {
      params: { id: "8" },
      auth: { user_id: 17 },
      validated: { prompt: "Clear plank instruction", is_primary: true },
    };
    await generatePersonalExerciseImage(request, res);
    const regeneratedRes = {
      code: null,
      status(code) { this.code = code; return this; },
      json(body) { this.body = body; return this; },
    };
    await generatePersonalExerciseImage(request, regeneratedRes);

    assert.equal(res.code, 201);
    assert.equal(regeneratedRes.code, 201);
    assert.equal(operations.providerCalls, 2);
    assert.equal(operations.creates.length, 2);
    assert.equal(operations.creates[0].owner_user_id, 17);
    assert.equal(operations.creates[0].status, "pending");
    assert.deepEqual(operations.updates[0].where, {
      exercise_id: 8,
      owner_user_id: 17,
      source: "text_to_image",
      is_primary: true,
    });
    assert.equal(res.body.data.status, "ready");
    assert.equal(res.body.data.is_primary, true);
    assert.match(operations.writtenPaths[0], /uploads[\\/]private-exercises[\\/]17[\\/]100\.jpg$/);
    assert.match(operations.writtenPaths[1], /uploads[\\/]private-exercises[\\/]17[\\/]101\.jpg$/);
  } finally {
    Exercise.findByPk = originals.findByPk;
    ExerciseMedia.findOne = originals.findOne;
    User.findByPk = originals.findUser;
    ExerciseMedia.count = originals.count;
    sequelize.transaction = originals.transaction;
    ExerciseMedia.create = originals.create;
    ExerciseMedia.update = originals.update;
    axios.post = originals.post;
    fs.mkdirSync = originals.mkdirSync;
    fs.writeFileSync = originals.writeFileSync;
    if (originals.accountId === undefined) delete process.env.CLOUDFLARE_ACCOUNT_ID;
    else process.env.CLOUDFLARE_ACCOUNT_ID = originals.accountId;
    if (originals.apiToken === undefined) delete process.env.CLOUDFLARE_API_TOKEN;
    else process.env.CLOUDFLARE_API_TOKEN = originals.apiToken;
  }
});
