const test = require("node:test");
const assert = require("node:assert/strict");
const { Exercise, ExerciseMedia } = require("../src/models");
const { listExerciseMedia, deleteExerciseMedia } = require("../src/controllers/adminController");

test("admin catalog management does not expose or delete personal AI media", async () => {
  const originals = {
    findExercise: Exercise.findByPk,
    findMedia: ExerciseMedia.findAll,
    findOne: ExerciseMedia.findOne,
  };
  let listQuery;
  let deleteQuery;
  Exercise.findByPk = async () => ({ id: 8 });
  ExerciseMedia.findAll = async (options) => {
    listQuery = options;
    return [];
  };
  ExerciseMedia.findOne = async (options) => {
    deleteQuery = options;
    return null;
  };
  const response = () => ({
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; },
  });

  try {
    const listRes = response();
    await listExerciseMedia({ params: { id: "8" } }, listRes);
    assert.equal(listQuery.where.owner_user_id, null);
    assert.deepEqual(listRes.body.data, []);

    const deleteRes = response();
    await deleteExerciseMedia({ params: { mediaId: "44" } }, deleteRes);
    assert.deepEqual(deleteQuery.where, { id: "44", owner_user_id: null });
    assert.equal(deleteRes.code, 404);
  } finally {
    Exercise.findByPk = originals.findExercise;
    ExerciseMedia.findAll = originals.findMedia;
    ExerciseMedia.findOne = originals.findOne;
  }
});
