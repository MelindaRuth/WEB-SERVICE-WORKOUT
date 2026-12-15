/**
 * ROUTES PAYMENT — /api/v1/payments (integrasi Midtrans)
 * ======================================================
 * Hanya "URL mana memanggil fungsi mana" (CONTEXT.md §1). Tidak ada if/logika.
 */
const express = require("express");
const router = express.Router();

const methodNotAllowed = require("../middlewares/methodNotAllowed");
const { validate, schemas } = require("../middlewares/validation");
const { requireAuth } = require("../middlewares/auth");

const {
  listActivePricingPlans,
  createTransaction,
  syncPayment,
  midtransNotification,
} = require("../controllers/paymentController");

router
  .route("/plans")
  .get(listActivePricingPlans)
  .all(methodNotAllowed("GET"));

// "/transaction" -> klien minta token Snap untuk mulai membayar.
router
  .route("/transaction")
  .post(requireAuth, validate(schemas.paymentCreateSchema), createTransaction)
  .all(methodNotAllowed("POST"));

router
  .route("/sync")
  .post(requireAuth, syncPayment)
  .all(methodNotAllowed("POST"));

// "/notification" -> webhook server-to-server dari Midtrans (TANPA validasi Joi;
// keasliannya dijaga lewat verifikasi signature_key di controller).
router
  .route("/notification")
  .post(midtransNotification)
  .all(methodNotAllowed("POST"));

module.exports = router;
