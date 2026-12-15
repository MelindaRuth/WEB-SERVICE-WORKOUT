const test = require("node:test");
const assert = require("node:assert/strict");
const { Exercise, ExerciseMedia } = require("../src/models");
const { getAllExercises, getPersonalExerciseImage } = require("../src/controllers/exerciseController");
const { isiDemo, resolveDemoAsset } = require("../public/js/demo-assets");

test("exercise catalog includes ready shared GIF and video media without changing pagination", async () => {
  const originalFindAndCountAll = Exercise.findAndCountAll;
  let query;
  const media = [
    { id: 8, url: "/uploads/exercises/squat.gif", media_type: "gif", thumbnail_url: null, credit: "Admin", owner_user_id: null, source: "upload", is_primary: false },
    { id: 9, url: "/uploads/exercises/squat.mp4", media_type: "video", thumbnail_url: "/uploads/exercises/squat-poster.jpg", credit: "Admin", owner_user_id: null, source: "upload", is_primary: true },
  ];
  Exercise.findAndCountAll = async (options) => {
    query = options;
    return {
      count: 1,
      rows: [{ id: 4, nama_latihan: "Squat", media }],
    };
  };

  const res = {
    code: null,
    body: null,
    status(code) {
      this.code = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  try {
    await getAllExercises(
      { validated: { limit: 10, offset: 20, sort: "id", order: "asc" } },
      res,
    );
    assert.equal(query.limit, 10);
    assert.equal(query.offset, 20);
    assert.equal(query.include[0].model, ExerciseMedia);
    assert.equal(query.include[0].as, "media");
    assert.deepEqual(query.include[0].where, {
      status: "ready",
      [require("sequelize").Op.or]: [{ owner_user_id: null }],
    });
    assert.deepEqual(query.include[0].attributes, ["id", "url", "media_type", "thumbnail_url", "credit", "owner_user_id", "source", "is_primary"]);
    assert.equal(query.include[0].separate, true);
    assert.deepEqual(res.body.data[0].media.map((item) => item.media_type), ["video", "gif"]);
    assert.deepEqual(res.body.data[0].media.map((item) => item.is_personal), [false, false]);
  } finally {
    Exercise.findAndCountAll = originalFindAndCountAll;
  }
});

test("public catalog exposes global media only and keeps count and filters", async () => {
  const originalFindAndCountAll = Exercise.findAndCountAll;
  const globalMedia = { url: "/global.jpg", media_type: "image", owner_user_id: null };
  const anotherUsersMedia = { url: "/private.jpg", media_type: "image", owner_user_id: 29 };
  let query;
  Exercise.findAndCountAll = async (options) => {
    query = options;
    return {
      count: 6,
      rows: [{ id: 8, media: [globalMedia, anotherUsersMedia] }],
    };
  };
  const res = {
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; },
  };

  try {
    await getAllExercises(
      { validated: { limit: 5, offset: 10, sort: "id", order: "asc" } },
      res,
    );
    assert.equal(res.code, 200);
    assert.equal(res.body.total, 6);
    assert.equal(query.limit, 5);
    assert.equal(query.offset, 10);
    assert.deepEqual(query.include[0].where[require("sequelize").Op.or], [{ owner_user_id: null }]);
    assert.deepEqual(res.body.data[0].media, [{ url: "/global.jpg", media_type: "image", is_personal: false }]);
  } finally {
    Exercise.findAndCountAll = originalFindAndCountAll;
  }
});

test("authenticated catalog returns global and own media only, preferring shared catalog media", async () => {
  const originalFindAndCountAll = Exercise.findAndCountAll;
  let query;
  Exercise.findAndCountAll = async (options) => {
    query = options;
    return {
      count: 1,
      rows: [{
        id: 8,
        media: [
          { id: 1, url: "/global.jpg", media_type: "image", source: "upload", is_primary: true, owner_user_id: null },
          { url: "/other-user.jpg", media_type: "image", owner_user_id: 29 },
          { id: 3, url: "/mine.jpg", media_type: "image", source: "text_to_image", is_primary: true, owner_user_id: 12 },
        ],
      }],
    };
  };
  const res = {
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; },
  };

  try {
    await getAllExercises(
      { auth: { user_id: 12 }, validated: { limit: 10, offset: 0, sort: "id", order: "asc" } },
      res,
    );
    assert.deepEqual(query.include[0].where[require("sequelize").Op.or], [
      { owner_user_id: null },
      { owner_user_id: 12, is_primary: true },
    ]);
    assert.deepEqual(res.body.data[0].media.map((media) => media.url), [
      "/global.jpg",
      "/api/v1/exercises/8/media/3/content",
    ]);
    assert.equal(JSON.stringify(res.body).includes("other-user.jpg"), false);
    assert.equal(JSON.stringify(res.body).includes("owner_user_id"), false);
  } finally {
    Exercise.findAndCountAll = originalFindAndCountAll;
  }
});

test("GIFs and videos uploaded to the catalog keep their media types", () => {
  const gif = resolveDemoAsset("Squat", { media: [{ url: "/assets/shared/loop.gif", media_type: "gif" }] });
  const video = resolveDemoAsset("Squat", { media: [{ url: "/api/v1/catalog/video", media_type: "video" }] });
  assert.equal(gif.type, "gif");
  assert.equal(video.type, "video");
});

test("private image content lookup is scoped to the authenticated owner", async () => {
  const originalFindOne = ExerciseMedia.findOne;
  let lookup;
  ExerciseMedia.findOne = async (options) => {
    lookup = options;
    return null;
  };
  const res = {
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; },
    sendFile() { assert.fail("another user's private media must not be sent"); },
  };

  try {
    await getPersonalExerciseImage({
      params: { id: "8", mediaId: "44" },
      auth: { user_id: 12 },
    }, res, assert.fail);
    assert.equal(res.code, 404);
    assert.equal(lookup.where.owner_user_id, 12);
    assert.equal(lookup.where.exercise_id, "8");
    assert.equal(lookup.where.status, "ready");
  } finally {
    ExerciseMedia.findOne = originalFindOne;
  }
});

test("LOG demo uses the exercise's generated primary media before static fallbacks", async () => {
  const exercise = {
    nama_latihan: "Squat",
    media: [{
      url: "/uploads/exercises/generated.jpg",
      media_type: "image",
      is_primary: true,
      status: "ready",
      credit: "Cloudflare Workers AI",
    }],
  };
  const previousEsc = global.esc;
  const previousEmoji = global.exEmoji;
  global.esc = (value) => String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
  global.exEmoji = () => "🏋️";

  try {
    assert.equal(resolveDemoAsset("Squat", exercise).src, exercise.media[0].url);
    const markup = await isiDemo("Squat", { exercise, besar: true });
    assert.match(markup, /src="\/uploads\/exercises\/generated\.jpg"/);
    assert.match(markup, /Cloudflare Workers AI/);
    assert.doesNotMatch(markup, /_sample-squat\.svg/);
  } finally {
    if (previousEsc === undefined) delete global.esc;
    else global.esc = previousEsc;
    if (previousEmoji === undefined) delete global.exEmoji;
    else global.exEmoji = previousEmoji;
  }
});

test("LOG demo retains static assets when an exercise has no database media", () => {
  assert.equal(resolveDemoAsset("Squat", { media: [] }).src, "/assets/demo/_sample-squat.svg");
});
