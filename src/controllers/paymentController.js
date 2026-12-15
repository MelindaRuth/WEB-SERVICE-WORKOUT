/**
 * CONTROLLER PAYMENT — Integrasi Midtrans (Snap API) — UTS SOA
 * ============================================================
 *
 * Harga berasal dari paket di database. Aktivasi hanya melalui webhook
 * bertanda tangan atau Get Status dari server, tanpa membaca status redirect.
 */
const crypto = require("crypto");
const midtransClient = require("midtrans-client");
const { User, PricingPlan, PaymentTransaction, sequelize } = require("../models");

/* ------------------------------------------------------------------ */
/* Konfigurasi — SEMUA dari .env, tidak ada rahasia di kode.           */
/* ------------------------------------------------------------------ */
const MIDTRANS_SERVER_KEY = process.env.MIDTRANS_SERVER_KEY;
const IS_PRODUCTION =
  String(process.env.MIDTRANS_IS_PRODUCTION).toLowerCase() === "true";

// Satu instance Snap dibuat sekali, dipakai ulang (stateless & aman).
let _snap = null;
const getSnap = () => {
  if (!_snap) {
    _snap = new midtransClient.Snap({
      isProduction: IS_PRODUCTION,
      serverKey: MIDTRANS_SERVER_KEY,
    });
    _snap.httpClient.http_client.defaults.timeout = 10000;
  }
  return _snap;
};

// Pola order_id kita: PREM-<user_id>-<timestamp_ms>.
const ORDER_ID_RE = /^PREM-(\d+)-\d+$/;

// Status yang berarti "uang masuk" dan boleh menaikkan premium.
const STATUS_LUNAS = ["settlement", "capture"];
const STATUS_MENUNGGU = ["pending", "capture_pending", "settlement_pending"];

const premiumActive = (user) => Boolean(user.is_premium) &&
  (!user.premium_expires_at || new Date(user.premium_expires_at) > new Date());

// Pertahankan origin lokal agar sesi browser tetap sama setelah keluar dari Snap.
const finishUrl = (req) => {
  if (process.env.APP_URL) return new URL("/app", process.env.APP_URL).href;
  if (!IS_PRODUCTION && /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(req.get("host"))) {
    return `${req.protocol}://${req.get("host")}/app`;
  }
  return null; // Gunakan pengaturan Snap Dashboard.
};

const listActivePricingPlans = async (req, res) => {
  const plans = await PricingPlan.findAll({
    where: { is_active: true },
    attributes: ["id", "name", "price", "currency", "duration_days", "features"],
    order: [["sort_order", "ASC"], ["id", "ASC"]],
  });
  return res.status(200).json({ status: "success", data: plans });
};

/**
 * Hitung signature_key versi Midtrans dan bandingkan dengan yang dikirim,
 * memakai perbandingan waktu-konstan (anti timing attack).
 */
const signatureValid = ({ order_id, status_code, gross_amount, signature_key }) => {
  if (!MIDTRANS_SERVER_KEY || !order_id || !status_code || !gross_amount || !signature_key) return false;
  const expected = crypto
    .createHash("sha512")
    .update(`${order_id}${status_code}${gross_amount}${MIDTRANS_SERVER_KEY}`)
    .digest("hex");
  if (
    typeof signature_key !== "string" ||
    !/^[0-9a-f]{128}$/i.test(signature_key)
  ) {
    return false;
  }
  return crypto.timingSafeEqual(
    Buffer.from(expected, "hex"),
    Buffer.from(signature_key, "hex")
  );
};

/* ================================================================== */
/* POST /api/v1/payments/transaction                                   */
/* ================================================================== */
const createTransaction = async (req, res) => {
  const { plan_id } = req.validated;
  const targetUserId = req.auth.role === "admin"
    ? (req.validated.user_id || req.auth.user_id)
    : req.auth.user_id;

  if (req.auth.role !== "admin" && req.validated.user_id && Number(req.validated.user_id) !== req.auth.user_id) {
    return res.status(403).json({
      status: "fail",
      message: "Tidak dapat membuat transaksi untuk user lain",
    });
  }

  if (!MIDTRANS_SERVER_KEY) {
    console.error("[MIDTRANS] MIDTRANS_SERVER_KEY belum diisi di .env");
    return res.status(503).json({
      status: "error",
      message: "Layanan pembayaran belum dikonfigurasi (server key kosong)",
    });
  }

  // 1) user harus ada.
  const user = await User.findByPk(targetUserId);
  if (!user) {
    return res
      .status(404)
      .json({ status: "fail", message: `User dengan id ${targetUserId} tidak ditemukan` });
  }

  // 2) aturan bisnis: user yang sudah premium tidak perlu bayar lagi.
  if (premiumActive(user)) {
    return res
      .status(409)
      .json({ status: "fail", message: "User ini sudah berstatus Premium" });
  }

  const plan = plan_id
    ? await PricingPlan.findOne({ where: { id: plan_id, is_active: true } })
    : await PricingPlan.findOne({ where: { is_active: true }, order: [["sort_order", "ASC"]] });
  if (!plan) {
    return res.status(404).json({
      status: "fail",
      message: "Paket premium aktif tidak ditemukan",
    });
  }
  const PREMIUM_AMOUNT = Number(plan.price);

  // 3) bangun order_id unik dari sisi server (user_id + waktu).
  const order_id = `PREM-${user.id}-${Date.now()}`;

  // 4) panggil Midtrans (SERVER KEY) untuk membuat transaksi Snap.
  try {
    const finish = finishUrl(req);
    const tx = await getSnap().createTransaction({
      ...(finish && { callbacks: { finish } }),
      transaction_details: {
        order_id,
        gross_amount: PREMIUM_AMOUNT,
      },
      item_details: [
        {
          id: "premium-subscription",
          price: PREMIUM_AMOUNT,
          quantity: 1,
          name: plan.name,
        },
      ],
      customer_details: {
        first_name: user.nama,
        email: user.email,
      },
    });

    await PaymentTransaction.create({
      order_id,
      user_id: user.id,
      plan_id: plan.id,
      plan_name_snapshot: plan.name,
      amount_snapshot: PREMIUM_AMOUNT,
      currency: plan.currency,
      status: "pending",
      signature_verified: false,
    });

    // 5) kembalikan hanya yang dibutuhkan klien. Response Midtrans TIDAK
    //    diteruskan apa adanya — field dipilih & dinormalisasi (pola butir 5).
    return res.status(201).json({
      status: "success",
      message: "Transaksi premium berhasil dibuat",
      data: {
        order_id,
        snap_token: tx.token,
        redirect_url: tx.redirect_url,
      },
    });
  } catch (err) {
    // Detail upstream hanya ke log; klien dapat pesan aman + status 502.
    console.error(
      "[MIDTRANS] createTransaction gagal:",
      err?.message,
      err?.statusCode || ""
    );
    return res.status(502).json({
      status: "error",
      message: "Layanan pembayaran sedang tidak dapat dihubungi",
    });
  }
};

const paymentError = (statusCode, message) =>
  Object.assign(new Error(message), { statusCode, expose: true });

// Kedua jalur mengunci baris yang sama. Panggilan jaringan dilakukan sebelum
// transaksi DB agar webhook dan cek manual tidak saling menunggu saat ke Midtrans.
const applyPaymentStatus = async (body, fromWebhook) => {
  const { order_id, gross_amount, transaction_status, fraud_status, status_code, currency } = body;
  const match = ORDER_ID_RE.exec(order_id);
  if (!match || !transaction_status) throw paymentError(400, "Data transaksi tidak valid");

  return sequelize.transaction(async (db) => {
    const options = { transaction: db, lock: db.LOCK.UPDATE };
    const payment = await PaymentTransaction.findOne({ where: { order_id }, ...options });
    if (!payment || payment.user_id !== Number(match[1])) {
      throw paymentError(404, "Transaksi tidak ditemukan");
    }
    if (Number(gross_amount) !== Number(payment.amount_snapshot) ||
        (currency && currency !== payment.currency)) {
      throw paymentError(400, "Nominal atau mata uang transaksi tidak sesuai paket premium");
    }

    const paidStatus = STATUS_LUNAS.includes(transaction_status);
    const accepted = paidStatus && String(status_code) === "200" &&
      (!fraud_status || fraud_status === "accept");
    const status = paidStatus && !accepted ? `${transaction_status}_pending` : transaction_status;
    const changes = { status, raw_status: body, signature_verified: fromWebhook };

    // Jangan ulangi aktivasi, termasuk setelah paket kedaluwarsa atau dicabut.
    if (payment.paid_at) {
      if (!STATUS_MENUNGGU.includes(status) && !(payment.status === "settlement" && status === "capture")) {
        await payment.update(changes, { transaction: db });
      }
      return;
    }
    if (!accepted) {
      await payment.update(changes, { transaction: db });
      return;
    }

    const user = await User.findByPk(payment.user_id, options);
    if (!user) throw paymentError(404, "User tidak ditemukan");
    const paidAt = new Date();
    changes.paid_at = paidAt;
    if (!premiumActive(user)) {
      const plan = await PricingPlan.findByPk(payment.plan_id, { transaction: db });
      const expiresAt = new Date(paidAt);
      expiresAt.setDate(expiresAt.getDate() + (plan?.duration_days ?? 30));
      changes.premium_starts_at = paidAt;
      changes.premium_expires_at = expiresAt;
      await user.update({ is_premium: true, premium_expires_at: expiresAt }, { transaction: db });
    }
    await payment.update(changes, { transaction: db });
    return { user_id: user.id, is_premium: true, order_id, transaction_status };
  });
};

const midtransNotification = async (req, res) => {
  const body = req.body || {};
  if (!signatureValid(body)) {
    return res.status(403).json({ status: "fail", message: "Verifikasi signature notifikasi gagal" });
  }

  const data = await applyPaymentStatus(body, true);
  return res.status(200).json({
    status: "success",
    message: data ? "Pembayaran diterima, akun Premium diaktifkan" : "Status transaksi diterima",
    data,
  });
};

// Snap dapat mengembalikan 404 sebelum pelanggan memilih metode pembayaran.
const fetchStatus = async (orderId) => {
  try {
    const result = await getSnap().transaction.status(orderId);
    if (result.order_id === orderId && result.transaction_status) return result;
  } catch (err) {
    if (Number(err.httpStatusCode) === 404) return null;
    console.warn("[MIDTRANS] Get Status gagal", orderId, err.httpStatusCode);
  }
  throw paymentError(502, "Status pembayaran belum dapat diverifikasi ke Midtrans. Coba cek lagi.");
};

// POST /payments/sync — cek juga order sebelumnya bila checkout terakhir ditinggalkan.
const syncPayment = async (req, res) => {
  const { user_id, user } = req.auth;
  const respond = (message, hasPendingPayment = false) => res.status(200).json({
    status: "success",
    message,
    data: {
      user_id,
      is_premium: premiumActive(user),
      premium_expires_at: user.premium_expires_at,
      has_pending_payment: hasPendingPayment,
    },
  });
  if (premiumActive(user)) return respond("Premium aktif");

  const orders = await PaymentTransaction.findAll({
    attributes: ["order_id"],
    where: { user_id, paid_at: null, status: STATUS_MENUNGGU },
    order: [["id", "DESC"]],
    limit: 5,
  });
  const pending = orders.filter(({ order_id }) => Number(ORDER_ID_RE.exec(order_id)?.[1]) === user_id);
  if (!pending.length) {
    await user.reload(); // Webhook bisa selesai setelah requireAuth membaca user.
    return respond(premiumActive(user) ? "Premium aktif" : "Tidak ada pembayaran yang menunggu konfirmasi");
  }
  if (!MIDTRANS_SERVER_KEY) throw paymentError(503, "Layanan pembayaran belum dikonfigurasi");

  const results = await Promise.allSettled(pending.map(({ order_id }) => fetchStatus(order_id)));
  let failure;
  for (const result of results) {
    if (result.status === "rejected") {
      failure = result.reason;
    } else if (result.value && await applyPaymentStatus(result.value, false)) {
      break;
    }
  }
  await user.reload();
  if (premiumActive(user)) return respond("Pembayaran terkonfirmasi. Premium aktif!");
  if (failure) throw failure;
  return respond("Pembayaran belum terkonfirmasi. Jika sudah membayar, cek lagi beberapa saat kemudian.", true);
};

module.exports = { listActivePricingPlans, createTransaction, midtransNotification, syncPayment };
