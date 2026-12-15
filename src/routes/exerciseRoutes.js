/**
 * ROUTES EXERCISE — /api/v1/exercises
 * ===================================
 * Master data gerakan (dikelola Admin). List punya filter+sort+pagination
 * lewat query string (diproses controller dengan Op, bukan di sini).
 */
const express = require("express");
const router = express.Router();

const methodNotAllowed = require("../middlewares/methodNotAllowed");
const { validate, schemas } = require("../middlewares/validation");
const { requireAuth, optionalAuth, requirePremium, requireAdmin } = require("../middlewares/auth");

const {
  getAllExercises,
  generatePersonalExerciseImage,
  getPersonalImageQuota,
  getPersonalExerciseImage,
  createExercise,
  updateExercise,
  deleteExercise,
} = require("../controllers/exerciseController");

router
  .route("/")
  .get(optionalAuth, validate(schemas.exerciseQuerySchema, "query"), getAllExercises)
  .post(requireAuth, requireAdmin, validate(schemas.exerciseCreateSchema), createExercise)
  .all(methodNotAllowed("GET", "POST"));

router
  .route("/image-quota")
  .get(requireAuth, requirePremium, getPersonalImageQuota)
  .all(methodNotAllowed("GET"));

router
  .route("/:id/media/:mediaId/content")
  .get(requireAuth, getPersonalExerciseImage)
  .all(methodNotAllowed("GET"));

router
  .route("/:id/generate-image")
  .post(
    requireAuth,
    requirePremium,
    validate(schemas.exerciseImageGenerateSchema),
    generatePersonalExerciseImage,
  )
  .all(methodNotAllowed("POST"));

router
  .route("/:id")
  .patch(requireAuth, requireAdmin, validate(schemas.exerciseUpdateSchema), updateExercise)
  .delete(requireAuth, requireAdmin, deleteExercise)
  .all(methodNotAllowed("PATCH", "DELETE"));

module.exports = router;
