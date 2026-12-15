const test = require("node:test");
const assert = require("node:assert/strict");
const models = require("../src/models");
const { dashboard } = require("../src/controllers/adminController");

const makeResponse = () => ({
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

test("admin dashboard validates report dates and granularity before querying", async () => {
  const originalQuery = models.sequelize.query;
  let queryCount = 0;
  models.sequelize.query = async () => {
    queryCount += 1;
    return [];
  };
  try {
    const invalidDateResponse = makeResponse();
    await dashboard({ query: { start_date: "2026-02-30", end_date: "2026-03-01" } }, invalidDateResponse);
    assert.equal(invalidDateResponse.statusCode, 400);

    const invalidGranularityResponse = makeResponse();
    await dashboard({
      query: { start_date: "2026-02-01", end_date: "2026-02-02", granularity: "hour" },
    }, invalidGranularityResponse);
    assert.equal(invalidGranularityResponse.statusCode, 400);
    assert.equal(queryCount, 0);
  } finally {
    models.sequelize.query = originalQuery;
  }
});

test("admin dashboard returns period summary, trends, revenue, and popular exercises", async () => {
  const originalMethods = {
    userCount: models.User.count,
    exerciseCount: models.Exercise.count,
    equipmentCount: models.Equipment.count,
    workoutCount: models.WorkoutLog.count,
    paymentCount: models.PaymentTransaction.count,
    query: models.sequelize.query,
  };
  let userCountCalls = 0;
  let workoutCountCalls = 0;
  const queryReplacements = [];
  models.User.count = async () => [12, 8, 4, 3, 1][userCountCalls++];
  models.Exercise.count = async () => 20;
  models.Equipment.count = async () => 6;
  models.WorkoutLog.count = async () => [70, 2][workoutCountCalls++];
  models.PaymentTransaction.count = async () => 8;
  models.sequelize.query = async (sql, options) => {
    queryReplacements.push(options.replacements);
    if (sql.includes("report_activity")) {
      return [{
        period_start: "2026-02-02",
        new_users: "3",
        active_users: "2",
        workout_sessions: "5",
        estimated_calories: "450",
      }];
    }
    if (sql.includes("amount_snapshot")) {
      return [{ period_start: "2026-02-02", currency: "IDR", paid_transactions: "2", gross_revenue: "50000" }];
    }
    return [{ exercise_id: "9", nama_latihan: "Squat", usage_count: "6" }];
  };

  try {
    const res = makeResponse();
    await dashboard({
      query: { start_date: "2026-02-01", end_date: "2026-02-08", granularity: "week" },
    }, res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body.data.report.period, {
      start_date: "2026-02-01",
      end_date: "2026-02-08",
      granularity: "week",
    });
    assert.deepEqual(res.body.data.report.summary, {
      new_users: 3,
      active_users: 2,
      workout_sessions: 5,
      average_sessions_per_active_user: 2.5,
      estimated_calories_burned: 450,
      paid_transactions: 2,
      revenue_by_currency: [{ currency: "IDR", amount: 50000 }],
    });
    assert.equal(res.body.data.report.trend.length, 2);
    assert.deepEqual(res.body.data.report.trend[0], {
      period_start: "2026-02-01",
      new_users: 0,
      active_users: 0,
      workout_sessions: 0,
      estimated_calories: 0,
      paid_transactions: 0,
      revenue_by_currency: [],
      period_end: "2026-02-01",
      average_sessions_per_active_user: 0,
    });
    assert.deepEqual(res.body.data.report.trend[1], {
      period_start: "2026-02-02",
      new_users: 3,
      active_users: 2,
      workout_sessions: 5,
      estimated_calories: 450,
      paid_transactions: 2,
      revenue_by_currency: [{ currency: "IDR", amount: 50000 }],
      period_end: "2026-02-08",
      average_sessions_per_active_user: 2.5,
    });
    assert.deepEqual(res.body.data.report.top_exercises, [{ exercise_id: 9, name: "Squat", usage_count: 6 }]);
    assert.equal(queryReplacements.length, 3);
    assert.equal(queryReplacements[0].start_date, "2026-02-01");
  } finally {
    models.User.count = originalMethods.userCount;
    models.Exercise.count = originalMethods.exerciseCount;
    models.Equipment.count = originalMethods.equipmentCount;
    models.WorkoutLog.count = originalMethods.workoutCount;
    models.PaymentTransaction.count = originalMethods.paymentCount;
    models.sequelize.query = originalMethods.query;
  }
});
