const test = require("node:test");
const assert = require("node:assert/strict");
const { Sequelize, DataTypes } = require("sequelize");
const defineExercise = require("../src/models/Exercise");

test("Exercise registers mode_latihan and fetches timed values through Sequelize", async () => {
  const sequelize = new Sequelize("workout_test", "test", "test", {
    dialect: "mysql",
    logging: false,
  });
  const Exercise = defineExercise(sequelize, DataTypes);
  const queryInterface = sequelize.getQueryInterface();
  const originalSelect = queryInterface.select;

  try {
    const modeAttribute = Exercise.rawAttributes.mode_latihan;
    assert.ok(modeAttribute, "mode_latihan is a registered Exercise attribute");
    assert.deepEqual(modeAttribute.type.values, ["repetition", "timed"]);
    assert.equal(modeAttribute.allowNull, false);
    assert.equal(modeAttribute.defaultValue, "repetition");
    assert.deepEqual(modeAttribute.validate.isIn.args, [["repetition", "timed"]]);

    queryInterface.select = async (model, tableName, options) => {
      assert.equal(model, Exercise);
      assert.ok(options.attributes.includes("mode_latihan"));
      return model.bulkBuild(
        [
          {
            id: 7,
            nama_latihan: "Plank",
            kategori: "core",
            mode_latihan: "timed",
            equipment: "bodyweight",
            body_part: "full body",
            kalori_per_menit: "1.00",
            is_premium_only: false,
          },
        ],
        { isNewRecord: false }
      )[0];
    };

    const exercise = await Exercise.findByPk(7);
    assert.ok(exercise instanceof Exercise);
    assert.equal(exercise.get("mode_latihan"), "timed");
  } finally {
    queryInterface.select = originalSelect;
    await sequelize.close();
  }
});
