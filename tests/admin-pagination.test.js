const test = require("node:test");
const assert = require("node:assert/strict");
const { Equipment, Exercise } = require("../src/models");
const { listEquipments, listExercisesAdmin } = require("../src/controllers/adminController");

const createResponse = () => ({
  statusCode: null,
  body: null,
  status(statusCode) {
    this.statusCode = statusCode;
    return this;
  },
  json(body) {
    this.body = body;
    return this;
  },
});

test("admin equipment list caps each page at ten and returns total count", async () => {
  const originalFindAndCountAll = Equipment.findAndCountAll;
  let queryOptions;
  Equipment.findAndCountAll = async (options) => {
    queryOptions = options;
    return { count: 25, rows: Array.from({ length: 10 }, (_, index) => ({ id: index + 11 })) };
  };
  const res = createResponse();

  try {
    await listEquipments({ query: { limit: "100", offset: "10" } }, res);
    assert.equal(queryOptions.limit, 10);
    assert.equal(queryOptions.offset, 10);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.total, 25);
    assert.equal(res.body.data.length, 10);
  } finally {
    Equipment.findAndCountAll = originalFindAndCountAll;
  }
});

test("admin exercise list defaults to ten and caps larger page sizes", async () => {
  const originalFindAndCountAll = Exercise.findAndCountAll;
  let queryOptions;
  Exercise.findAndCountAll = async (options) => {
    queryOptions = options;
    return { count: 125, rows: Array.from({ length: 10 }, (_, index) => ({ id: index + 1 })) };
  };
  const res = createResponse();

  try {
    await listExercisesAdmin({ query: { limit: "100", offset: "20" } }, res);
    assert.equal(queryOptions.limit, 10);
    assert.equal(queryOptions.offset, 20);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.total, 125);
    assert.equal(res.body.data.length, 10);
  } finally {
    Exercise.findAndCountAll = originalFindAndCountAll;
  }
});
