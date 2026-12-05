const test = require("node:test");
const assert = require("node:assert/strict");
const { User, AdminActionLog } = require("../src/models");
const { restoreUserAdmin } = require("../src/controllers/adminController");

test("admin restore recognizes Sequelize deletedAt timestamp", async () => {
  const originalScope = User.scope;
  const originalCreateAuditLog = AdminActionLog.create;
  const user = {
    id: 11,
    deletedAt: new Date("2026-01-01T00:00:00.000Z"),
    restore: async function () {
      this.deletedAt = null;
    },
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
  let findOptions;

  User.scope = (scopeName) => {
    assert.equal(scopeName, null);
    return {
      findByPk: async (id, options) => {
        assert.equal(id, "11");
        findOptions = options;
        return user;
      },
    };
  };
  AdminActionLog.create = async () => ({});

  try {
    await restoreUserAdmin(
      { params: { id: "11" }, auth: { user_id: 1 }, ip: "127.0.0.1" },
      res
    );
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.status, "success");
    assert.equal(findOptions.paranoid, false);
    assert.deepEqual(findOptions.attributes, { exclude: ["password"] });
  } finally {
    User.scope = originalScope;
    AdminActionLog.create = originalCreateAuditLog;
  }
});
