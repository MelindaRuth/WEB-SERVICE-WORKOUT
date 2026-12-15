const test = require("node:test");
const assert = require("node:assert/strict");
const { AdminActionLog } = require("../src/models");
const { listAuditLogs } = require("../src/controllers/adminController");

test("admin audit logs select the mapped timestamp attribute and return created_at", async () => {
  const originalFindAndCountAll = AdminActionLog.findAndCountAll;
  let queryOptions;
  const timestamp = new Date("2026-12-14T15:00:00.000Z");
  AdminActionLog.findAndCountAll = async (options) => {
    queryOptions = options;
    return {
      count: 1,
      rows: [{
        get: () => ({
          id: 8,
          admin_id: 4,
          action: "update",
          entity_type: "exercise",
          entity_id: 12,
          ip_address: "127.0.0.1",
          createdAt: timestamp,
        }),
      }],
    };
  };
  const res = {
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
  };

  try {
    await listAuditLogs({ query: {} }, res);
    assert.ok(queryOptions.attributes.includes("createdAt"));
    assert.equal(queryOptions.attributes.some(Array.isArray), false);
    assert.deepEqual(queryOptions.order, [["createdAt", "DESC"]]);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data[0].created_at, timestamp);
    assert.equal("createdAt" in res.body.data[0], false);
  } finally {
    AdminActionLog.findAndCountAll = originalFindAndCountAll;
  }
});
