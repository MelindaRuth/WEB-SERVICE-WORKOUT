/**
 * CONTROLLER EXERCISE — UTS SOA
 * =============================
 *
 * Master data gerakan olahraga. Filter & pencarian WAJIB pakai Op
 * Sequelize di level query — BUKAN menyaring JavaScript setelah findAll()
 * (butir 3 UTS).
 *
 * Aksi tulis: 404 -> aturan bisnis (409) -> simpan. Data ke DB selalu
 * dari `req.validated`, tidak pernah `req.body` mentah.
 */
const { Op, fn, col, where: rawWhere } = require("sequelize");
const fs = require("fs");
const path = require("path");
const { sequelize } = require("../config/database");
const { Exercise, ExerciseMedia, WorkoutDetail, User } = require("../models");
const { CloudflareImageError, DEFAULT_IMAGE_MODEL, generateCloudflareImage } = require("../services/cloudflareImage");

// Whitelist kolom sort (lihat alasan di userController).
const KOLOM_SORT_BOLEH = ["id", "nama_latihan", "kategori", "equipment", "body_part", "kalori_per_menit", "is_premium_only"];
const IMAGE_MONTHLY_LIMIT = 30;
const IMAGE_DAILY_LIMIT = 5;
const PENDING_IMAGE_RESERVATION_MS = Math.max(
  15 * 60 * 1000,
  (Number(process.env.CLOUDFLARE_IMAGE_TIMEOUT_MS) || 90000) + 60 * 1000,
);

const imageQuotaPeriod = (now = new Date()) => {
  const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  return {
    dayStart,
    dayEnd: new Date(dayStart.getTime() + 24 * 60 * 60 * 1000),
    monthStart,
    monthEnd: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)),
    pendingStart: new Date(now.getTime() - PENDING_IMAGE_RESERVATION_MS),
  };
};

const countImageGenerations = async (ownerUserId, start, end, now = new Date(), transaction) => {
  const { pendingStart } = imageQuotaPeriod(now);
  return ExerciseMedia.count({
    where: {
      owner_user_id: ownerUserId,
      source: "text_to_image",
      [Op.and]: [
        { createdAt: { [Op.gte]: start, [Op.lt]: end } },
        {
          [Op.or]: [
            { status: "ready" },
            { status: "pending", createdAt: { [Op.gte]: pendingStart } },
          ],
        },
      ],
    },
    transaction,
  });
};

const getPersonalImageQuota = async (req, res) => {
  return res.status(200).json({
    status: "success",
    data: await getPersonalImageQuotaAndUsage(req.auth.user_id),
  });
};

/* ================================================================== */
/* GET /api/v1/exercises                                               */
/* Query: ?kategori= &keyword= &sort= &order= &limit= &offset=         */
/* ================================================================== */
const getAllExercises = async (req, res) => {
  const { kategori, keyword, equipment, body_part, sort, order, limit, offset } = req.validated;

  // Bangun WHERE pakai Op — semua penyaringan terjadi di SQL, bukan JS.
  const kondisi = [];

  if (kategori) {
    kondisi.push({ kategori });
  }

  if (equipment) {
    kondisi.push({ equipment });
  }

  if (body_part) {
    kondisi.push({ body_part });
  }

  if (keyword) {
    const k = `%${keyword.toLowerCase()}%`;
    kondisi.push({
      [Op.and]: rawWhere(fn("LOWER", col("nama_latihan")), { [Op.like]: k }),
    });
  }

  const ownerUserId = req.auth?.user_id || null;
  const { count: total, rows } = await Exercise.findAndCountAll({
    where: kondisi.length ? { [Op.and]: kondisi } : undefined,
    order: [
      [
        KOLOM_SORT_BOLEH.includes(sort) ? sort : "id",
        order === "desc" ? "DESC" : "ASC",
      ],
    ],
    limit: Math.min(Number(limit) || 20, 100),
    offset: Number(offset) || 0,
    include: [{
      model: ExerciseMedia,
      as: "media",
      attributes: ["id", "url", "media_type", "thumbnail_url", "credit", "owner_user_id", "source", "is_primary"],
      where: {
        status: "ready",
        [Op.or]: ownerUserId
          ? [{ owner_user_id: null }, { owner_user_id: ownerUserId, is_primary: true }]
          : [{ owner_user_id: null }],
      },
      required: false,
      separate: true,
    }],
  });

  const data = rows.map((row) => {
    const exercise = typeof row.get === "function" ? row.get({ plain: true }) : row;
    exercise.media = (exercise.media || [])
      .filter((media) => media.owner_user_id == null || Number(media.owner_user_id) === Number(ownerUserId))
      .sort((a, b) =>
        Number(a.owner_user_id != null) - Number(b.owner_user_id != null) ||
        Number(b.is_primary) - Number(a.is_primary) ||
        Number(b.id) - Number(a.id))
      .map(({ owner_user_id, ...media }) => ({
        ...media,
        is_personal: owner_user_id != null,
        url: owner_user_id == null
          ? media.url
          : `/api/v1/exercises/${exercise.id}/media/${media.id}/content`,
      }));
    return exercise;
  });

  return res.status(200).json({
    status: "success",
    total,
    limit: Number(limit) || 20,
    offset: Number(offset) || 0,
    data,
  });
};

const getPersonalExerciseImage = async (req, res, next) => {
  const media = await ExerciseMedia.findOne({
    where: {
      id: req.params.mediaId,
      exercise_id: req.params.id,
      owner_user_id: req.auth.user_id,
      source: "text_to_image",
      media_type: "image",
      status: "ready",
    },
  });
  if (!media) {
    return res.status(404).json({ status: "fail", message: "Media pribadi tidak ditemukan" });
  }

  const imagePath = path.join(
    process.cwd(),
    "uploads",
    "private-exercises",
    String(req.auth.user_id),
    `${media.id}.jpg`,
  );
  return res.sendFile(imagePath, {
    headers: { "Cache-Control": "private, no-store" },
  }, (err) => {
    if (err && !res.headersSent) next(err);
  });
};

const getPersonalImageQuotaAndUsage = async (ownerUserId, now = new Date(), transaction) => {
  const period = imageQuotaPeriod(now);
  const [monthlyUsed, dailyUsed] = await Promise.all([
    countImageGenerations(ownerUserId, period.monthStart, period.monthEnd, now, transaction),
    countImageGenerations(ownerUserId, period.dayStart, period.dayEnd, now, transaction),
  ]);
  return {
    monthlyLimit: IMAGE_MONTHLY_LIMIT,
    dailyLimit: IMAGE_DAILY_LIMIT,
    monthlyUsed,
    dailyUsed,
    monthlyRemaining: Math.max(0, IMAGE_MONTHLY_LIMIT - monthlyUsed),
    dailyRemaining: Math.max(0, IMAGE_DAILY_LIMIT - dailyUsed),
  };
};

const generatePersonalExerciseImage = async (req, res) => {
  const exercise = await Exercise.findByPk(req.params.id);
  if (!exercise) return res.status(404).json({ status: "fail", message: "Exercise tidak ditemukan" });

  const ownerUserId = req.auth.user_id;
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const apiToken = process.env.CLOUDFLARE_API_TOKEN;
  const model = process.env.CLOUDFLARE_IMAGE_MODEL || DEFAULT_IMAGE_MODEL;
  const timeout = Number(process.env.CLOUDFLARE_IMAGE_TIMEOUT_MS) || 90000;
  const prompt = `${req.validated.prompt}. Buat ilustrasi olahraga profesional untuk gerakan '${exercise.nama_latihan}', kategori ${exercise.kategori}, equipment ${exercise.equipment}, ${exercise.body_part}. Gunakan latar bersih, tubuh proporsional, gerakan jelas, tanpa teks atau watermark.`;
  let imagePath = null;
  let claim;
  let transaction;
  let quota;
  let generationCommitted = false;

  try {
    transaction = await sequelize.transaction();
    const user = await User.findByPk(ownerUserId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!user) {
      await transaction.rollback();
      return res.status(401).json({ status: "fail", message: "Sesi tidak valid" });
    }

    quota = await getPersonalImageQuotaAndUsage(ownerUserId, new Date(), transaction);
    if (!quota.monthlyRemaining || !quota.dailyRemaining) {
      await transaction.rollback();
      return res.status(429).json({
        status: "fail",
        message: !quota.dailyRemaining
          ? "Kuota harian pembuatan gambar AI sudah habis"
          : "Kuota bulanan pembuatan gambar AI sudah habis",
        data: quota,
      });
    }
    if (!accountId || !apiToken) {
      await transaction.rollback();
      return res.status(503).json({ status: "error", message: "Cloudflare Workers AI belum dikonfigurasi" });
    }

    claim = await ExerciseMedia.create({
      exercise_id: exercise.id,
      owner_user_id: ownerUserId,
      media_type: "image",
      url: "private",
      source: "text_to_image",
      prompt: req.validated.prompt,
      status: "pending",
      is_primary: false,
      credit: `Cloudflare Workers AI ${model}`,
    }, { transaction });
    await transaction.commit();

    const image = await generateCloudflareImage({ accountId, apiToken, model, timeout, prompt });
    imagePath = path.join(process.cwd(), "uploads", "private-exercises", String(ownerUserId), `${claim.id}.jpg`);
    const uploadDir = path.dirname(imagePath);
    fs.mkdirSync(uploadDir, { recursive: true });
    fs.writeFileSync(imagePath, image);

    transaction = await sequelize.transaction();
    await User.findByPk(ownerUserId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (req.validated.is_primary) {
      await ExerciseMedia.update(
        { is_primary: false },
        {
          where: {
            exercise_id: exercise.id,
            owner_user_id: ownerUserId,
            source: "text_to_image",
            is_primary: true,
          },
          transaction,
        },
      );
    }
    await claim.update({
      url: `/api/v1/exercises/${exercise.id}/media/${claim.id}/content`,
      status: "ready",
      is_primary: Boolean(req.validated.is_primary),
    }, { transaction });
    await transaction.commit();
    generationCommitted = true;
    return res.status(201).json({
      status: "success",
      message: "Contoh gambar pribadi berhasil dibuat",
      data: claim,
    });
  } catch (err) {
    if (transaction && !transaction.finished) await transaction.rollback();
    if (claim && !generationCommitted) {
      try {
        await claim.destroy();
      } catch (cleanupError) {
        console.error("[CLOUDFLARE IMAGE] Gagal membersihkan reservasi kuota:", cleanupError.message);
      }
    }
    if (imagePath && fs.existsSync(imagePath)) {
      try {
        fs.unlinkSync(imagePath);
      } catch (cleanupError) {
        console.error("[CLOUDFLARE IMAGE] Gagal membersihkan file sementara:", cleanupError.message);
      }
    }
    const status = err.code === "ECONNABORTED" || err.code === "ETIMEDOUT"
      ? 504
      : err.response || err instanceof CloudflareImageError && ["INVALID_RESPONSE", "INVALID_IMAGE"].includes(err.code)
        ? 502
        : err instanceof CloudflareImageError && err.code === "CONFIG_MISSING"
          ? 503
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

/* ================================================================== */
/* POST /api/v1/exercises                                              */
/* ================================================================== */
const createExercise = async (req, res) => {
  const data = req.validated;

  // Aturan bisnis 409 (lapis pertama): nama_latihan tidak boleh kembar.
  const kembar = await Exercise.findOne({
    where: rawWhere(fn("LOWER", col("nama_latihan")), data.nama_latihan.toLowerCase()),
  });
  if (kembar) {
    return res
      .status(409)
      .json({ status: "fail", message: `Latihan "${data.nama_latihan}" sudah terdaftar` });
  }

  const exerciseBaru = await Exercise.create(data);

  return res
    .status(201)
    .location(`/api/v1/exercises/${exerciseBaru.id}`)
    .json({
      status: "success",
      message: "Exercise berhasil ditambahkan",
      data: exerciseBaru,
    });
};

/* ================================================================== */
/* PATCH /api/v1/exercises/:id                                         */
/* ================================================================== */
const updateExercise = async (req, res) => {
  const exercise = await Exercise.findByPk(req.params.id);
  if (!exercise) {
    return res
      .status(404)
      .json({ status: "fail", message: `Exercise dengan id ${req.params.id} tidak ditemukan` });
  }

  // PATCH = ubah sebagian. Middleware sudah menegakkan tipe/rentang hanya
  // untuk field yang dikirim; di sini pastikan ada minimal satu perubahan.
  if (Object.keys(req.validated).length === 0) {
    return res
      .status(400)
      .json({ status: "fail", message: "Tidak ada field yang bisa diubah pada request ini" });
  }

  await exercise.update(req.validated);

  const terbaru = await Exercise.findByPk(req.params.id);
  return res
    .status(200)
    .json({ status: "success", message: "Exercise berhasil diperbarui", data: terbaru });
};

/* ================================================================== */
/* DELETE /api/v1/exercises/:id                                        */
/* ================================================================== */
const deleteExercise = async (req, res) => {
  const exercise = await Exercise.findByPk(req.params.id);
  if (!exercise) {
    return res
      .status(404)
      .json({ status: "fail", message: `Exercise dengan id ${req.params.id} tidak ditemukan` });
  }

  // Aturan bisnis 409: gerakan yang masih dirujuk workout_details (pernah
  // dicatat seseorang) tidak boleh dihapus — master data transaksi utuh.
  const jumlahRujukan = await WorkoutDetail.count({
    where: { exercise_id: exercise.id },
  });
  if (jumlahRujukan > 0) {
    return res.status(409).json({
      status: "fail",
      message: `Exercise masih dipakai pada ${jumlahRujukan} rincian latihan dan tidak dapat dihapus`,
    });
  }

  await exercise.destroy();

  return res
    .status(200)
    .json({ status: "success", message: `Exercise "${exercise.nama_latihan}" telah dihapus` });
};

module.exports = {
  getAllExercises,
  generatePersonalExerciseImage,
  getPersonalImageQuota,
  getPersonalExerciseImage,
  createExercise,
  updateExercise,
  deleteExercise,
};
