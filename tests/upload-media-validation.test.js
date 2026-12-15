const test = require("node:test");
const assert = require("node:assert/strict");

const MIME_EXTENSIONS = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/gif": ".gif",
  "image/webp": ".webp",
  "video/mp4": ".mp4",
  "video/webm": ".webm",
  "video/quicktime": ".mov",
};

function getMediaType(mimetype, filename) {
  const mime = String(mimetype || "").toLowerCase();
  const ext = require("path").extname(filename || "").toLowerCase();
  if (mime === "image/gif" || ext === ".gif") return "gif";
  if (mime.startsWith("video/") || [".mp4", ".webm", ".mov"].includes(ext)) return "video";
  return "image";
}

test("MIME GIF is detected as gif", () => {
  assert.equal(getMediaType("image/gif", "random-file"), "gif");
});

test("MP4 MIME is detected as video", () => {
  assert.equal(getMediaType("video/mp4", "random-file"), "video");
});

test("PNG filename fallback is detected as image", () => {
  assert.equal(getMediaType("image/png", "random-file.png"), "image");
});

test("supported MIME has a matching extension", () => {
  assert.equal(MIME_EXTENSIONS["image/jpeg"], ".jpg");
  assert.equal(MIME_EXTENSIONS["video/webm"], ".webm");
});
