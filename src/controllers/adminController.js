const { Op } = require("sequelize");
const {
  User,
  Exercise,
  WorkoutLog,
  Equipment,
  PricingPlan,
  PaymentTransaction,
  AdminActionLog,
  ExerciseMedia,
  sequelize,
} = require("../models");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { CloudflareImageError, DEFAULT_IMAGE_MODEL, generateCloudflareImage } = require("../services/cloudflareImage");

const audit = async (req, action, entityType, entityId, beforeData, afterData) =>
  AdminActionLog.create({
    admin_id: req.auth.user_id,
    action,
    entity_type: entityType,
    entity_id: entityId,
    before_data: beforeData || null,
    after_data: afterData || null,
    ip_address: req.ip,
  });

const dashboard = async (req, res) => {
  const validDate = (value) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return false;
    const date = new Date(`${value}T00:00:00.000Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  };
  const formatDate = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  const today = new Date();
  const defaultEnd = formatDate(today);
  const defaultStartDate = new Date(today);
  defaultStartDate.setDate(defaultStartDate.getDate() - 29);
  const startDate = req.query.start_date || formatDate(defaultStartDate);
  const endDate = req.query.end_date || defaultEnd;
  const granularity = req.query.granularity || "day";

  if (!validDate(startDate) || !validDate(endDate) || startDate > endDate) {
    return res.status(400).json({
      status: "fail",
      message: "Rentang laporan harus memakai tanggal YYYY-MM-DD yang valid dan tanggal mulai tidak boleh melewati tanggal akhir.",
    });
  }
  if (!["day", "week", "month"].includes(granularity)) {
    return res.status(400).json({
      status: "fail",
      message: "Granularitas laporan harus salah satu dari: day, week, month.",
    });
  }

  const periodExpression = (column) => {
    if (granularity === "week") {
      return `DATE_FORMAT(DATE_SUB(DATE(${column}), INTERVAL WEEKDAY(${column}) DAY), '%Y-%m-%d')`;
    }
    if (granularity === "month") return `DATE_FORMAT(${column}, '%Y-%m-01')`;
    return `DATE_FORMAT(${column}, '%Y-%m-%d')`;
  };
  const dateWindow = {
    start_date: startDate,
    end_date: endDate,
    start_datetime: `${startDate} 00:00:00`,
    end_datetime: `${endDate} 00:00:00`,
  };
  const trendSql = `
    SELECT period_start,
      SUM(new_users) AS new_users,
      SUM(active_users) AS active_users,
      SUM(workout_sessions) AS workout_sessions,
      SUM(estimated_calories) AS estimated_calories
    FROM (
      SELECT ${periodExpression("created_at")} AS period_start,
        COUNT(*) AS new_users, 0 AS active_users, 0 AS workout_sessions, 0 AS estimated_calories
      FROM users
      WHERE deleted_at IS NULL AND created_at >= :start_datetime AND created_at < DATE_ADD(:end_datetime, INTERVAL 1 DAY)
      GROUP BY period_start
      UNION ALL
      SELECT ${periodExpression("tanggal")} AS period_start,
        0 AS new_users, COUNT(DISTINCT user_id) AS active_users, COUNT(*) AS workout_sessions,
        COALESCE(SUM(total_kalori), 0) AS estimated_calories
      FROM workout_logs
      WHERE tanggal >= :start_date AND tanggal <= :end_date
      GROUP BY period_start
    ) AS report_activity
    GROUP BY period_start
    ORDER BY period_start ASC`;
  const revenueSql = `
    SELECT ${periodExpression("paid_at")} AS period_start, currency,
      COUNT(*) AS paid_transactions, COALESCE(SUM(amount_snapshot), 0) AS gross_revenue
    FROM payment_transactions
    WHERE status IN ('settlement', 'capture') AND paid_at IS NOT NULL
      AND paid_at >= :start_datetime AND paid_at < DATE_ADD(:end_datetime, INTERVAL 1 DAY)
    GROUP BY period_start, currency
    ORDER BY period_start ASC, currency ASC`;
  const topExercisesSql = `
    SELECT e.id AS exercise_id, e.nama_latihan, COUNT(*) AS usage_count
    FROM workout_details AS wd
    INNER JOIN workout_logs AS wl ON wl.id = wd.workout_log_id
    INNER JOIN exercises AS e ON e.id = wd.exercise_id
    WHERE wl.tanggal >= :start_date AND wl.tanggal <= :end_date
    GROUP BY e.id, e.nama_latihan
    ORDER BY usage_count DESC, e.nama_latihan ASC
    LIMIT 5`;
  const paidStatus = { [Op.in]: ["settlement", "capture"] };
  const activePremiumWhere = {
    is_premium: true,
    [Op.or]: [{ premium_expires_at: null }, { premium_expires_at: { [Op.gt]: today } }],
  };

  const [
    totalUsers,
    freeUsers,
    premiumUsers,
    activePremiumUsers,
    adminUsers,
    totalExercises,
    totalEquipments,
    totalLogs,
    paidTransactions,
    periodActiveUsers,
    trendRows,
    revenueRows,
    topExercises,
  ] = await Promise.all([
    User.count(),
    User.count({ where: { is_premium: false } }),
    User.count({ where: { is_premium: true } }),
    User.count({ where: activePremiumWhere }),
    User.count({ where: { role: "admin" } }),
    Exercise.count(),
    Equipment.count(),
    WorkoutLog.count(),
    PaymentTransaction.count({ where: { status: paidStatus } }),
    WorkoutLog.count({
      distinct: true,
      col: "user_id",
      where: { tanggal: { [Op.between]: [startDate, endDate] } },
    }),
    sequelize.query(trendSql, { replacements: dateWindow, type: sequelize.Sequelize.QueryTypes.SELECT }),
    sequelize.query(revenueSql, { replacements: dateWindow, type: sequelize.Sequelize.QueryTypes.SELECT }),
    sequelize.query(topExercisesSql, { replacements: dateWindow, type: sequelize.Sequelize.QueryTypes.SELECT }),
  ]);

  const addDays = (dateString, days) => {
    const date = new Date(`${dateString}T00:00:00.000Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  };
  const periodUsers = trendRows.reduce((total, row) => total + (Number(row.new_users) || 0), 0);
  const periodWorkoutSessions = trendRows.reduce((total, row) => total + (Number(row.workout_sessions) || 0), 0);
  const periodCalories = trendRows.reduce((total, row) => total + (Number(row.estimated_calories) || 0), 0);
  const trend = new Map(trendRows.map((row) => [String(row.period_start).slice(0, 10), {
    period_start: String(row.period_start).slice(0, 10),
    new_users: Number(row.new_users) || 0,
    active_users: Number(row.active_users) || 0,
    workout_sessions: Number(row.workout_sessions) || 0,
    estimated_calories: Number(row.estimated_calories) || 0,
    paid_transactions: 0,
    revenue_by_currency: [],
  }]));
  const totalRevenueByCurrency = new Map();
  for (const row of revenueRows) {
    const period = String(row.period_start).slice(0, 10);
    const entry = trend.get(period) || {
      period_start: period,
      new_users: 0,
      active_users: 0,
      workout_sessions: 0,
      estimated_calories: 0,
      paid_transactions: 0,
      revenue_by_currency: [],
    };
    const transactionCount = Number(row.paid_transactions) || 0;
    const amount = Number(row.gross_revenue) || 0;
    entry.paid_transactions += transactionCount;
    entry.revenue_by_currency.push({ currency: row.currency, amount });
    trend.set(period, entry);
    totalRevenueByCurrency.set(row.currency, (totalRevenueByCurrency.get(row.currency) || 0) + amount);
  }

  const periodEndForBucket = (periodStart) => {
    let bucketEnd = periodStart;
    if (granularity === "week") bucketEnd = addDays(periodStart, 6);
    if (granularity === "month") {
      const monthStart = new Date(`${periodStart}T00:00:00.000Z`);
      bucketEnd = new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
    }
    return bucketEnd > endDate ? endDate : bucketEnd;
  };
  const firstBucketDate = new Date(`${startDate}T00:00:00.000Z`);
  if (granularity === "week") firstBucketDate.setUTCDate(firstBucketDate.getUTCDate() - ((firstBucketDate.getUTCDay() + 6) % 7));
  if (granularity === "month") firstBucketDate.setUTCDate(1);
  let bucketStart = firstBucketDate.toISOString().slice(0, 10);
  const trendData = [];
  while (bucketStart <= endDate) {
    const row = trend.get(bucketStart) || {
      period_start: bucketStart,
      new_users: 0,
      active_users: 0,
      workout_sessions: 0,
      estimated_calories: 0,
      paid_transactions: 0,
      revenue_by_currency: [],
    };
    const bucketEnd = periodEndForBucket(bucketStart);
    trendData.push({
      ...row,
      period_start: bucketStart < startDate ? startDate : bucketStart,
      period_end: bucketEnd,
      average_sessions_per_active_user: row.active_users
        ? Number((row.workout_sessions / row.active_users).toFixed(2))
        : 0,
    });

    if (granularity === "day") {
      bucketStart = addDays(bucketStart, 1);
    } else if (granularity === "week") {
      bucketStart = addDays(bucketStart, 7);
    } else {
      const nextMonth = new Date(`${bucketStart}T00:00:00.000Z`);
      nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
      bucketStart = nextMonth.toISOString().slice(0, 10);
    }
  }
  const summary = {
    new_users: Number(periodUsers) || 0,
    active_users: Number(periodActiveUsers) || 0,
    workout_sessions: Number(periodWorkoutSessions) || 0,
    average_sessions_per_active_user: periodActiveUsers
      ? Number((periodWorkoutSessions / periodActiveUsers).toFixed(2))
      : 0,
    estimated_calories_burned: Number(periodCalories) || 0,
    paid_transactions: revenueRows.reduce((total, row) => total + (Number(row.paid_transactions) || 0), 0),
    revenue_by_currency: [...totalRevenueByCurrency.entries()].map(([currency, amount]) => ({ currency, amount })),
  };

  return res.status(200).json({
    status: "success",
    data: {
      total_users: totalUsers,
      free_users: freeUsers,
      premium_users: premiumUsers,
      admin_users: adminUsers,
      total_exercises: totalExercises,
      total_equipments: totalEquipments,
      total_workout_logs: totalLogs,
      paid_transactions: paidTransactions,
      active_premium_users: activePremiumUsers,
      report: {
        schema_version: 1,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
        period: { start_date: startDate, end_date: endDate, granularity },
        summary,
        trend: trendData,
        top_exercises: topExercises.map((row) => ({
          exercise_id: Number(row.exercise_id),
          name: row.nama_latihan,
          usage_count: Number(row.usage_count) || 0,
        })),
      },
    },
  });
};

const listEquipments = async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 10, 1), 10);
  const offset = Math.max(Number(req.query.offset) || 0, 0);
  const { count, rows } = await Equipment.findAndCountAll({
    limit,
    offset,
    order: [["sort_order", "ASC"], ["name", "ASC"]],
  });
  return res.status(200).json({ status: "success", total: count, limit, offset, data: rows });
};

const createEquipment = async (req, res) => {
  const data = req.validated;
  if (!data.slug) {
    data.slug = data.name;
  }
  const duplicate = await Equipment.findOne({
    where: { [Op.or]: [{ name: data.name }, { slug: data.slug }] },
  });
  if (duplicate) {
    return res.status(409).json({ status: "fail", message: "Nama atau slug equipment sudah digunakan" });
  }
  const equipment = await Equipment.create(data);
  await audit(req, "create", "equipment", equipment.id, null, equipment.get({ plain: true }));
  return res.status(201).location(`/api/v1/admin/equipments/${equipment.id}`).json({
    status: "success",
    message: "Equipment berhasil ditambahkan",
    data: equipment,
  });
};

const updateEquipment = async (req, res) => {
  const equipment = await Equipment.findByPk(req.params.id);
  if (!equipment) {
    return res.status(404).json({ status: "fail", message: "Equipment tidak ditemukan" });
  }
  const before = equipment.get({ plain: true });
  await equipment.update(req.validated);
  await audit(req, "update", "equipment", equipment.id, before, equipment.get({ plain: true }));
  return res.status(200).json({ status: "success", message: "Equipment berhasil diperbarui", data: equipment });
};

const deleteEquipment = async (req, res) => {
  const equipment = await Equipment.findByPk(req.params.id);
  if (!equipment) {
    return res.status(404).json({ status: "fail", message: "Equipment tidak ditemukan" });
  }
  const exerciseCount = await Exercise.count({ where: { equipment: equipment.slug } });
  if (exerciseCount > 0) {
    return res.status(409).json({
      status: "fail",
      message: `Equipment masih dipakai oleh ${exerciseCount} exercise dan tidak dapat dihapus permanen`,
    });
  }
  await equipment.destroy();
  await audit(req, "delete", "equipment", equipment.id, equipment.get({ plain: true }), null);
  return res.status(200).json({ status: "success", message: "Equipment berhasil dinonaktifkan" });
};

const listPricingPlans = async (req, res) => {
  const plans = await PricingPlan.findAll({ order: [["sort_order", "ASC"], ["id", "ASC"]] });
  return res.status(200).json({ status: "success", data: plans });
};

const createPricingPlan = async (req, res) => {
  const duplicate = await PricingPlan.findOne({ where: { code: req.validated.code } });
  if (duplicate) {
    return res.status(409).json({ status: "fail", message: "Kode paket sudah digunakan" });
  }
  const plan = await PricingPlan.create(req.validated);
  await audit(req, "create", "pricing_plan", plan.id, null, plan.get({ plain: true }));
  return res.status(201).json({ status: "success", message: "Paket berhasil ditambahkan", data: plan });
};

const updatePricingPlan = async (req, res) => {
  const plan = await PricingPlan.findByPk(req.params.id);
  if (!plan) {
    return res.status(404).json({ status: "fail", message: "Paket tidak ditemukan" });
  }
  const before = plan.get({ plain: true });
  await plan.update(req.validated);
  await audit(req, "update", "pricing_plan", plan.id, before, plan.get({ plain: true }));
  return res.status(200).json({ status: "success", message: "Paket berhasil diperbarui", data: plan });
};

const deletePricingPlan = async (req, res) => {
  const plan = await PricingPlan.findByPk(req.params.id);
  if (!plan) {
    return res.status(404).json({ status: "fail", message: "Paket tidak ditemukan" });
  }
  const activeCount = await PaymentTransaction.count({ where: { plan_id: plan.id } });
  if (activeCount > 0) {
    await plan.update({ is_active: false });
    await audit(req, "deactivate", "pricing_plan", plan.id, null, { is_active: false });
    return res.status(200).json({ status: "success", message: "Paket dinonaktifkan karena sudah memiliki transaksi" });
  }
  await plan.destroy();
  await audit(req, "delete", "pricing_plan", plan.id, plan.get({ plain: true }), null);
  return res.status(200).json({ status: "success", message: "Paket berhasil dihapus" });
};

const listUsers = async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 20, 100);
  const offset = Number(req.query.offset) || 0;
  const where = {};
  if (req.query.role) where.role = req.query.role;
  if (req.query.is_premium !== undefined) where.is_premium = req.query.is_premium === "true";
  if (req.query.keyword) {
    const k = `%${String(req.query.keyword).trim().toLowerCase()}%`;
    where[Op.or] = [
      { nama: { [Op.like]: k } },
      { username: { [Op.like]: k } },
      { email: { [Op.like]: k } },
    ];
  }
  const includeDeleted = req.query.include_deleted === "true";
  const includeDeletedOnly = req.query.deleted_only === "true";
  if (includeDeletedOnly) where.deleted_at = { [Op.ne]: null };
  const { count, rows } = await User.findAndCountAll({
    where,
    limit,
    offset,
    order: [["id", "ASC"]],
    paranoid: includeDeleted || includeDeletedOnly,
  });
  return res.status(200).json({ status: "success", total: count, limit, offset, data: rows });
};

const updateUserAdmin = async (req, res) => {
  const user = await User.findByPk(req.params.id);
  if (!user) return res.status(404).json({ status: "fail", message: "User tidak ditemukan" });
  if (user.role === "admin" && req.validated.role === "user") {
    const adminCount = await User.count({ where: { role: "admin" } });
    if (adminCount <= 1) {
      return res.status(409).json({ status: "fail", message: "Tidak boleh mencabut role admin terakhir" });
    }
  }
  const before = user.get({ plain: true });
  await user.update(req.validated);
  await audit(req, "update", "user", user.id, before, user.get({ plain: true }));
  return res.status(200).json({ status: "success", message: "User berhasil diperbarui", data: user });
};

const deleteUserAdmin = async (req, res) => {
  const user = await User.findByPk(req.params.id);
  if (!user) return res.status(404).json({ status: "fail", message: "User tidak ditemukan" });
  if (user.role === "admin") {
    const adminCount = await User.count({ where: { role: "admin" } });
    if (adminCount <= 1) return res.status(409).json({ status: "fail", message: "Tidak boleh menghapus administrator terakhir" });
  }
  const logCount = await WorkoutLog.count({ where: { user_id: user.id } });
  if (logCount > 0) return res.status(409).json({ status: "fail", message: `User masih memiliki ${logCount} workout log aktif` });
  const before = user.get({ plain: true });
  await user.destroy();
  await audit(req, "soft_delete", "user", user.id, before, { deleted_at: new Date() });
  return res.status(200).json({ status: "success", message: "User berhasil di-soft delete" });
};

const restoreUserAdmin = async (req, res) => {
  const user = await User.scope(null).findByPk(req.params.id, {
    paranoid: false,
    attributes: { exclude: ["password"] },
  });
  if (!user) return res.status(404).json({ status: "fail", message: "User tidak ditemukan" });
  if (!user.deletedAt) return res.status(409).json({ status: "fail", message: "User tidak dalam status terhapus" });
  const deletedAt = user.deletedAt;
  await user.restore();
  await audit(req, "restore", "user", user.id, { deleted_at: deletedAt }, null);
  return res.status(200).json({ status: "success", message: "User berhasil dipulihkan", data: user });
};

const listExercisesAdmin = async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 10, 1), 10);
  const offset = Math.max(Number(req.query.offset) || 0, 0);
  const where = {};
  if (req.query.keyword) where.nama_latihan = { [Op.like]: `%${String(req.query.keyword).trim()}%` };
  if (req.query.category) where.kategori = req.query.category;
  if (req.query.equipment) where.equipment = req.query.equipment;
  const { count, rows } = await Exercise.findAndCountAll({
    where,
    limit,
    offset,
    order: [["id", "ASC"]],
  });
  return res.status(200).json({ status: "success", total: count, limit, offset, data: rows });
};

const createExerciseAdmin = async (req, res) => {
  const existing = await Exercise.findOne({ where: { nama_latihan: req.validated.nama_latihan } });
  if (existing) return res.status(409).json({ status: "fail", message: "Nama latihan sudah digunakan" });
  const exercise = await Exercise.create(req.validated);
  await audit(req, "create", "exercise", exercise.id, null, exercise.get({ plain: true }));
  return res.status(201).json({ status: "success", message: "Exercise berhasil ditambahkan", data: exercise });
};

const updateExerciseAdmin = async (req, res) => {
  const exercise = await Exercise.findByPk(req.params.id);
  if (!exercise) return res.status(404).json({ status: "fail", message: "Exercise tidak ditemukan" });
  const before = exercise.get({ plain: true });
  await exercise.update(req.validated);
  await audit(req, "update", "exercise", exercise.id, before, exercise.get({ plain: true }));
  return res.status(200).json({ status: "success", message: "Exercise berhasil diperbarui", data: exercise });
};

const deleteExerciseAdmin = async (req, res) => {
  const exercise = await Exercise.findByPk(req.params.id);
  if (!exercise) return res.status(404).json({ status: "fail", message: "Exercise tidak ditemukan" });
  const usageCount = await WorkoutLog.count({
    include: [{ model: Exercise, as: "exercises", where: { id: exercise.id }, attributes: [] }],
  });
  if (usageCount > 0) return res.status(409).json({
    status: "fail",
    message: `Exercise masih dipakai pada ${usageCount} workout log dan tidak dapat dihapus`,
  });
  await exercise.destroy();
  await audit(req, "delete", "exercise", exercise.id, exercise.get({ plain: true }), null);
  return res.status(200).json({ status: "success", message: "Exercise berhasil dihapus" });
};

const listExerciseMedia = async (req, res) => {
  const exercise = await Exercise.findByPk(req.params.id);
  if (!exercise) return res.status(404).json({ status: "fail", message: "Exercise tidak ditemukan" });
  const media = await ExerciseMedia.findAll({
    where: { exercise_id: exercise.id, owner_user_id: null },
    order: [["is_primary", "DESC"], ["id", "DESC"]],
  });
  return res.status(200).json({ status: "success", data: media });
};

const createExerciseMedia = async (req, res) => {
  const exercise = await Exercise.findByPk(req.params.id);
  if (!exercise) return res.status(404).json({ status: "fail", message: "Exercise tidak ditemukan" });
  if (!req.file) return res.status(400).json({ status: "fail", message: "Field file media wajib dipilih" });

  const ext = path.extname(req.file.filename).toLowerCase();
  const mime = String(req.file.mimetype || "").toLowerCase();
  const mediaType = mime === "image/gif" || ext === ".gif"
    ? "gif"
    : mime.startsWith("video/") || [".mp4", ".webm", ".mov"].includes(ext)
      ? "video"
      : "image";
  if (req.validated.is_primary) {
    await ExerciseMedia.update(
      { is_primary: false },
      { where: { exercise_id: exercise.id, owner_user_id: null } },
    );
  }
  const media = await ExerciseMedia.create({
    exercise_id: exercise.id,
    owner_user_id: null,
    media_type: mediaType,
    url: `/uploads/exercises/${req.file.filename}`,
    source: req.validated.source || "upload",
    prompt: req.validated.prompt || null,
    status: "ready",
    is_primary: Boolean(req.validated.is_primary),
    credit: req.validated.credit || null,
  });
  await audit(req, "upload", "exercise_media", media.id, null, media.get({ plain: true }));
  return res.status(201).json({ status: "success", message: "Media exercise berhasil ditambahkan", data: media });
};

const deleteExerciseMedia = async (req, res) => {
  const media = await ExerciseMedia.findOne({
    where: { id: req.params.mediaId, owner_user_id: null },
  });
  if (!media) return res.status(404).json({ status: "fail", message: "Media tidak ditemukan" });
  if (media.url.startsWith("/uploads/")) {
    const filePath = path.join(process.cwd(), "public", media.url.replace(/^\//, ""));
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  }
  await media.destroy();
  await audit(req, "delete", "exercise_media", media.id, media.get({ plain: true }), null);
  return res.status(200).json({ status: "success", message: "Media exercise berhasil dihapus" });
};

const listUserPaymentsAdmin = async (req, res) => {
  const user = await User.findByPk(req.params.id, { paranoid: false });
  if (!user) return res.status(404).json({ status: "fail", message: "User tidak ditemukan" });
  const payments = await PaymentTransaction.findAll({ where: { user_id: user.id }, order: [["created_at", "DESC"]] });
  return res.status(200).json({ status: "success", data: payments });
};

const listUserWorkoutLogsAdmin = async (req, res) => {
  const user = await User.findByPk(req.params.id, { paranoid: false });
  if (!user) return res.status(404).json({ status: "fail", message: "User tidak ditemukan" });
  const logs = await WorkoutLog.findAll({
    where: { user_id: user.id },
    include: [{ model: Exercise, as: "exercises", attributes: ["id", "nama_latihan", "kategori"], through: { attributes: ["set", "repetition", "durasi_menit", "kalori_terbakar"] } }],
    order: [["tanggal", "DESC"]],
  });
  return res.status(200).json({ status: "success", data: logs });
};

const listAuditLogs = async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
  const offset = Math.max(Number(req.query.offset) || 0, 0);
  const { count, rows } = await AdminActionLog.findAndCountAll({
    attributes: [
      "id",
      "admin_id",
      "action",
      "entity_type",
      "entity_id",
      "ip_address",
      "createdAt",
    ],
    limit,
    offset,
    order: [["createdAt", "DESC"]],
  });
  const data = rows.map((row) => {
    const { createdAt, ...entry } = row.get({ plain: true });
    return { ...entry, created_at: createdAt };
  });
  return res.status(200).json({ status: "success", total: count, limit, offset, data });
};

const generateExerciseImage = async (req, res) => {
  const exercise = await Exercise.findByPk(req.params.id);
  if (!exercise) return res.status(404).json({ status: "fail", message: "Exercise tidak ditemukan" });

  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const apiToken = process.env.CLOUDFLARE_API_TOKEN;
  if (!accountId || !apiToken) {
    return res.status(503).json({ status: "error", message: "Cloudflare Workers AI belum dikonfigurasi" });
  }

  const model = process.env.CLOUDFLARE_IMAGE_MODEL || DEFAULT_IMAGE_MODEL;
  const timeout = Number(process.env.CLOUDFLARE_IMAGE_TIMEOUT_MS) || 90000;
  const prompt = `${req.validated.prompt}. Buat ilustrasi olahraga profesional untuk gerakan '${exercise.nama_latihan}', kategori ${exercise.kategori}, equipment ${exercise.equipment}, ${exercise.body_part}. Gunakan latar bersih, tubuh proporsional, gerakan jelas, tanpa teks atau watermark.`;

  try {
    const image = await generateCloudflareImage({ accountId, apiToken, model, timeout, prompt });
    const filename = `${Date.now()}-${crypto.randomBytes(8).toString("hex")}.jpg`;
    const uploadDir = path.join(process.cwd(), "public", "uploads", "exercises");
    fs.mkdirSync(uploadDir, { recursive: true });
    fs.writeFileSync(path.join(uploadDir, filename), image);

    if (req.validated.is_primary) {
      await ExerciseMedia.update(
        { is_primary: false },
        { where: { exercise_id: exercise.id, owner_user_id: null } },
      );
    }
    const media = await ExerciseMedia.create({
      exercise_id: exercise.id,
      owner_user_id: null,
      media_type: "image",
      url: `/uploads/exercises/${filename}`,
      source: "text_to_image",
      prompt: req.validated.prompt,
      status: "ready",
      is_primary: Boolean(req.validated.is_primary),
      credit: `Cloudflare Workers AI ${model}`,
    });
    await audit(req, "generate", "exercise_media", media.id, null, media.get({ plain: true }));
    return res.status(201).json({ status: "success", message: "Gambar exercise berhasil dibuat", data: media });
  } catch (err) {
    const status = err.code === "ECONNABORTED" || err.code === "ETIMEDOUT"
      ? 504
      : err.response || err instanceof CloudflareImageError && err.code === "INVALID_RESPONSE" || err instanceof CloudflareImageError && err.code === "INVALID_IMAGE"
        ? 502
        : 503;
    const message = status === 504
      ? "Pembuatan gambar melewati batas waktu"
      : status === 502
        ? "Cloudflare Workers AI tidak mengembalikan gambar yang valid"
        : "Cloudflare Workers AI tidak dapat dihubungi";
    console.error("[CLOUDFLARE IMAGE]", err.response?.status || err.code || "request_failed");
    return res.status(status).json({ status: "fail", message });
  }
};

module.exports = {
  dashboard,
  listEquipments,
  createEquipment,
  updateEquipment,
  deleteEquipment,
  listPricingPlans,
  createPricingPlan,
  updatePricingPlan,
  deletePricingPlan,
  listUsers,
  updateUserAdmin,
  deleteUserAdmin,
  restoreUserAdmin,
  listExercisesAdmin,
  createExerciseAdmin,
  updateExerciseAdmin,
  deleteExerciseAdmin,
  listExerciseMedia,
  createExerciseMedia,
  deleteExerciseMedia,
  listUserPaymentsAdmin,
  listUserWorkoutLogsAdmin,
  listAuditLogs,
  generateExerciseImage,
};
