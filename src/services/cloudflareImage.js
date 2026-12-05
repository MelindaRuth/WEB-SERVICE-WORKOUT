const axios = require("axios");

const DEFAULT_IMAGE_MODEL = "@cf/black-forest-labs/flux-1-schnell";

class CloudflareImageError extends Error {
  constructor(message, code) {
    super(message);
    this.name = "CloudflareImageError";
    this.code = code;
  }
}

const decodeJpeg = (image) => {
  if (typeof image !== "string" || !image.trim()) {
    throw new CloudflareImageError("Cloudflare tidak mengembalikan gambar", "INVALID_IMAGE");
  }

  const base64 = image.trim();
  if (
    base64.length % 4 !== 0 ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(base64)
  ) {
    throw new CloudflareImageError("Cloudflare mengembalikan data gambar yang tidak valid", "INVALID_IMAGE");
  }

  const buffer = Buffer.from(base64, "base64");
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8 || buffer[buffer.length - 2] !== 0xff || buffer[buffer.length - 1] !== 0xd9) {
    throw new CloudflareImageError("Cloudflare mengembalikan gambar JPEG yang tidak valid", "INVALID_IMAGE");
  }
  return buffer;
};

async function generateCloudflareImage({
  accountId = process.env.CLOUDFLARE_ACCOUNT_ID,
  apiToken = process.env.CLOUDFLARE_API_TOKEN,
  model = process.env.CLOUDFLARE_IMAGE_MODEL || DEFAULT_IMAGE_MODEL,
  timeout = Number(process.env.CLOUDFLARE_IMAGE_TIMEOUT_MS) || 90000,
  prompt,
  httpClient = axios,
}) {
  if (!accountId || !apiToken) {
    throw new CloudflareImageError("Cloudflare Workers AI belum dikonfigurasi", "CONFIG_MISSING");
  }

  const modelPath = String(model).trim();
  if (!/^@[a-z0-9-]+(?:\/[a-z0-9._-]+)+$/i.test(modelPath)) {
    throw new CloudflareImageError("Model Cloudflare Workers AI tidak valid", "CONFIG_INVALID");
  }
  const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/${modelPath}`;
  const response = await httpClient.post(
    url,
    { prompt },
    {
      headers: {
        Authorization: `Bearer ${apiToken}`,
        "Content-Type": "application/json",
      },
      timeout,
    },
  );
  const image = response.data?.result?.image;
  if (!response.data?.success || !image) {
    throw new CloudflareImageError("Cloudflare tidak mengembalikan data gambar", "INVALID_RESPONSE");
  }

  return decodeJpeg(image);
}

module.exports = {
  DEFAULT_IMAGE_MODEL,
  CloudflareImageError,
  decodeJpeg,
  generateCloudflareImage,
};
