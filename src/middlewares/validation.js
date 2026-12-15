/**
 * MIDDLEWARE VALIDASI (JOI) — UTS SOA
 * ===================================
 *
 * Ini LAPIS PERTAMA validasi (menghasilkan 400 + pesan per field),
 * persis seperti utils/validate.js Minggu 2-3 tapi kini pakai Joi.
 *
 * Dua aturan yang TIDAK boleh dilanggar (CONTEXT.md §2 & butir 4 UTS):
 *   1. `abortEarly: false`  -> SEMUA field yang salah dilaporkan sekaligus,
 *                              bukan berhenti di error pertama.
 *   2. `stripUnknown: true` -> field asing (mis. isAdmin) DIBUANG diam-diam.
 *
 * Hasil validasi yang bersih ditaruh di `req.validated`. Controller WAJIB
 * memakai `req.validated`, JANGAN `req.body` — inilah penangkal mass
 * assignment (lihat Catatan 2 di utils/validate.js Minggu 2).
 *
 * Semua pesan sengaja berbahasa Indonesia dan menyebut NAMA field-nya.
 */
const Joi = require("joi");
const { EQUIPMENT, BODY_PARTS } = require("../config/exerciseTaxonomy");

/* ================================================================== */
/* SKEMA USER                                                          */
/* ================================================================== */

// POST /api/v1/users — registrasi.
const userRegisterSchema = Joi.object({
  username: Joi.string()
    .trim()
    .min(3)
    .max(50)
    .optional()
    .messages({
      "string.empty": "Field username tidak boleh kosong",
      "string.min": "Field username minimal 3 karakter",
      "string.max": "Field username maksimal 50 karakter",
      "string.base": "Field username harus berupa teks",
    }),

  nama: Joi.string()
    .trim()
    .min(3)
    .max(100)
    .required()
    .messages({
      "any.required": "Field nama wajib diisi",
      "string.empty": "Field nama tidak boleh kosong",
      "string.min": "Field nama minimal 3 karakter",
      "string.max": "Field nama maksimal 100 karakter",
      "string.base": "Field nama harus berupa teks",
    }),

  email: Joi.string()
    .trim()
    .email({ tlds: { allow: false } })
    .required()
    .messages({
      "any.required": "Field email wajib diisi",
      "string.empty": "Field email tidak boleh kosong",
      "string.email": "Field email harus berupa alamat email yang valid",
      "string.base": "Field email harus berupa teks",
    }),

  password: Joi.string()
    .min(8)
    .max(72)
    .required()
    .messages({
      "any.required": "Field password wajib diisi",
      "string.empty": "Field password tidak boleh kosong",
      "string.min": "Field password minimal 8 karakter",
      "string.max": "Field password maksimal 72 karakter",
      "string.base": "Field password harus berupa teks",
    }),

  umur: Joi.number().integer().min(10).max(120).optional().allow(null).messages({
    "number.base": "Field umur harus berupa angka",
    "number.integer": "Field umur harus bilangan bulat",
    "number.min": "Field umur tidak masuk akal (minimal 10 tahun)",
    "number.max": "Field umur tidak masuk akal (maksimal 120 tahun)",
  }),

  gender: Joi.string().trim().valid("male", "female").optional().allow(null).messages({
    "any.only": "Field gender harus salah satu dari: male, female",
    "string.base": "Field gender harus berupa teks",
  }),

  berat_badan: Joi.number()
    .min(20)
    .max(300)
    .optional()
    .messages({
      "number.base": "Field berat_badan harus berupa angka",
      "number.min": "Field berat_badan tidak masuk akal (minimal 20 kg)",
      "number.max": "Field berat_badan tidak masuk akal (maksimal 300 kg)",
    }),

  tinggi_badan: Joi.number()
    .min(50)
    .max(250)
    .optional()
    .messages({
      "number.base": "Field tinggi_badan harus berupa angka",
      "number.min": "Field tinggi_badan tidak masuk akal (minimal 50 cm)",
      "number.max": "Field tinggi_badan tidak masuk akal (maksimal 250 cm)",
    }),

  // is_premium SENGAJA tidak ada di sini: registrasi tidak boleh memilih
  // statusnya sendiri. `stripUnknown:true` membuang field ini kalau klien
  // nyobanya, dan controller memaksa false. Upgrade hanya via Update User.
});

// POST /api/v1/users/login — hanya kredensial, tidak ada field profil.
// Password TIDAK diberi min(): panjang minimal hanya aturan saat registrasi,
// supaya akun lama tetap bisa masuk kalau policy panjang berubah nanti.
const userLoginSchema = Joi.object({
  email: Joi.string()
    .trim()
    .email({ tlds: { allow: false } })
    .required()
    .messages({
      "any.required": "Field email wajib diisi",
      "string.empty": "Field email tidak boleh kosong",
      "string.email": "Field email harus berupa alamat email yang valid",
      "string.base": "Field email harus berupa teks",
    }),

  password: Joi.string().max(72).required().messages({
    "any.required": "Field password wajib diisi",
    "string.empty": "Field password tidak boleh kosong",
    "string.max": "Field password maksimal 72 karakter",
    "string.base": "Field password harus berupa teks",
  }),
});

const authRefreshSchema = Joi.object({
  refresh_token: Joi.string().trim().optional(),
});

// PUT /api/v1/users/:id — update profil. Email & password TIDAK diubah
// lewat endpoint ini (jalur riêng / tidak di sini).
const userUpdateSchema = Joi.object({
  username: Joi.string()
    .trim()
    .min(3)
    .max(50)
    .optional()
    .messages({
      "string.empty": "Field username tidak boleh kosong",
      "string.min": "Field username minimal 3 karakter",
      "string.max": "Field username maksimal 50 karakter",
      "string.base": "Field username harus berupa teks",
    }),

  nama: Joi.string()
    .trim()
    .min(3)
    .max(100)
    .optional()
    .messages({
      "string.empty": "Field nama tidak boleh kosong",
      "string.min": "Field nama minimal 3 karakter",
      "string.max": "Field nama maksimal 100 karakter",
      "string.base": "Field nama harus berupa teks",
    }),

  umur: Joi.number()
    .integer()
    .min(10)
    .max(120)
    .optional()
    .allow(null)
    .messages({
      "number.base": "Field umur harus berupa angka",
      "number.integer": "Field umur harus bilangan bulat",
      "number.min": "Field umur tidak masuk akal (minimal 10 tahun)",
      "number.max": "Field umur tidak masuk akal (maksimal 120 tahun)",
    }),

  gender: Joi.string()
    .trim()
    .valid("male", "female")
    .optional()
    .allow(null)
    .messages({
      "any.only": "Field gender harus salah satu dari: male, female",
      "string.base": "Field gender harus berupa teks",
    }),

  berat_badan: Joi.number()
    .min(20)
    .max(300)
    .optional()
    .allow(null)
    .messages({
      "number.base": "Field berat_badan harus berupa angka",
      "number.min": "Field berat_badan tidak masuk akal (minimal 20 kg)",
      "number.max": "Field berat_badan tidak masuk akal (maksimal 300 kg)",
    }),

  tinggi_badan: Joi.number()
    .min(50)
    .max(250)
    .optional()
    .allow(null)
    .messages({
      "number.base": "Field tinggi_badan harus berupa angka",
      "number.min": "Field tinggi_badan tidak masuk akal (minimal 50 cm)",
      "number.max": "Field tinggi_badan tidak masuk akal (maksimal 250 cm)",
    }),

  is_premium: Joi.boolean().optional().messages({
    "boolean.base": "Field is_premium harus berupa true/false",
  }),
  role: Joi.string().valid("user", "admin").optional().messages({
    "any.only": "Field role harus salah satu dari: user, admin",
  }),
});

/* ================================================================== */
/* SKEMA EXERCISE                                                      */
/* ================================================================== */

// Satu daftar kategori — sumber kebenaran tunggal, dipakai pesan error juga.
const KATEGORI = ["upper body", "lower body", "core", "cardio", "full body"];
const MODE_LATIHAN = ["repetition", "timed"];

// Aturan per field ditulis SEKALI, dipakai ulang oleh schema create & update.
// Joi schema itu immutable, jadi menambah .required()/.optional() di tiap
// objek tidak saling memengaruhi.
const aturNamaLatihan = Joi.string()
  .trim()
  .min(3)
  .max(100)
  .messages({
    "string.empty": "Field nama_latihan tidak boleh kosong",
    "string.min": "Field nama_latihan minimal 3 karakter",
    "string.max": "Field nama_latihan maksimal 100 karakter",
    "string.base": "Field nama_latihan harus berupa teks",
    "any.required": "Field nama_latihan wajib diisi",
  });

const aturKategori = Joi.string()
  .trim()
  .valid(...KATEGORI)
  .messages({
    "any.only": `Field kategori harus salah satu dari: ${KATEGORI.join(", ")}`,
    "string.base": "Field kategori harus berupa teks",
    "any.required": "Field kategori wajib diisi",
  });

const aturKalori = Joi.number()
  .positive()
  .max(50)
  .messages({
    "number.base": "Field kalori_per_menit harus berupa angka",
    "number.positive": "Field kalori_per_menit harus lebih besar dari 0",
    "number.max": "Field kalori_per_menit tidak masuk akal (maksimal 50)",
    "any.required": "Field kalori_per_menit wajib diisi",
  });

const aturPremiumOnly = Joi.boolean().messages({
  "boolean.base": "Field is_premium_only harus berupa true/false",
});

// POST /api/v1/exercises — semua field wajib; is_premium_only default false.
const exerciseCreateSchema = Joi.object({
  nama_latihan: aturNamaLatihan.required(),
  kategori: aturKategori.required(),
  equipment: Joi.string().valid(...EQUIPMENT).optional().default("bodyweight").messages({
    "any.only": `Field equipment harus salah satu dari: ${EQUIPMENT.join(", ")}`,
    "string.base": "Field equipment harus berupa teks",
  }),
  body_part: Joi.string().valid(...BODY_PARTS).optional().default("full body").messages({
    "any.only": `Field body_part harus salah satu dari: ${BODY_PARTS.join(", ")}`,
    "string.base": "Field body_part harus berupa teks",
  }),
  kalori_per_menit: aturKalori.required(),
  mode_latihan: Joi.string().valid(...MODE_LATIHAN).optional().default("repetition"),
  is_premium_only: aturPremiumOnly.optional().default(false),
});

// PATCH /api/v1/exercises/:id — semua field opsional, TANPA default.
// Sengaja dibangun ulang (bukan .fork dari create): default create
// (is_premium_only:false) TIDAK boleh ikut menyelinap ke PATCH, kalau tidak
// field yang tidak dikirim akan diam-diam ditimpa menjadi false.
const exerciseUpdateSchema = Joi.object({
  nama_latihan: aturNamaLatihan.optional(),
  kategori: aturKategori.optional(),
  equipment: Joi.string().valid(...EQUIPMENT).optional().messages({
    "any.only": `Field equipment harus salah satu dari: ${EQUIPMENT.join(", ")}`,
    "string.base": "Field equipment harus berupa teks",
  }),
  body_part: Joi.string().valid(...BODY_PARTS).optional().messages({
    "any.only": `Field body_part harus salah satu dari: ${BODY_PARTS.join(", ")}`,
    "string.base": "Field body_part harus berupa teks",
  }),
  kalori_per_menit: aturKalori.optional(),
  mode_latihan: Joi.string().valid(...MODE_LATIHAN).optional(),
  is_premium_only: aturPremiumOnly.optional(),
}).min(1);

const exerciseQuerySchema = Joi.object({
  kategori: Joi.string().valid(...KATEGORI).optional().messages({
    "any.only": `Field kategori harus salah satu dari: ${KATEGORI.join(", ")}`,
  }),
  equipment: Joi.string().valid(...EQUIPMENT).optional().messages({
    "any.only": `Field equipment harus salah satu dari: ${EQUIPMENT.join(", ")}`,
  }),
  body_part: Joi.string().valid(...BODY_PARTS).optional().messages({
    "any.only": `Field body_part harus salah satu dari: ${BODY_PARTS.join(", ")}`,
  }),
  keyword: Joi.string().trim().min(1).max(100).optional().messages({
    "string.min": "Field keyword minimal 1 karakter",
    "string.max": "Field keyword maksimal 100 karakter",
  }),
  sort: Joi.string().valid("id", "nama_latihan", "kategori", "equipment", "body_part", "kalori_per_menit", "is_premium_only").optional(),
  order: Joi.string().lowercase().valid("asc", "desc").optional(),
  limit: Joi.number().integer().min(1).max(100).optional(),
  offset: Joi.number().integer().min(0).optional(),
}).messages({ "object.unknown": "Parameter filter tidak dikenal" });

const userWorkoutLogsQuerySchema = Joi.object({
  sort: Joi.string().valid("id", "tanggal", "total_kalori", "durasi_menit", "createdAt").optional(),
  order: Joi.string().lowercase().valid("asc", "desc").optional(),
  limit: Joi.number().integer().min(1).max(100).optional(),
  offset: Joi.number().integer().min(0).optional(),
  mulai: Joi.string().isoDate().optional().messages({
    "string.isoDate": "Field mulai harus berupa tanggal ISO (YYYY-MM-DD)",
  }),
  sampai: Joi.string().isoDate().optional().messages({
    "string.isoDate": "Field sampai harus berupa tanggal ISO (YYYY-MM-DD)",
  }),
  keyword: Joi.string().trim().min(1).max(100).optional().messages({
    "string.min": "Field keyword minimal 1 karakter",
    "string.max": "Field keyword maksimal 100 karakter",
  }),
  equipment: Joi.string().valid(...EQUIPMENT).optional().messages({
    "any.only": `Field equipment harus salah satu dari: ${EQUIPMENT.join(", ")}`,
  }),
  body_part: Joi.string().valid(...BODY_PARTS).optional().messages({
    "any.only": `Field body_part harus salah satu dari: ${BODY_PARTS.join(", ")}`,
  }),
}).messages({ "object.unknown": "Parameter filter tidak dikenal" });

/* ================================================================== */
/* SKEMA WORKOUT LOG                                                   */
/* ================================================================== */

const workoutLogDetailSchema = Joi.object({
  exercise_id: Joi.number().integer().positive().required().messages({
    "any.required": "Field exercise_id pada details wajib diisi",
    "number.base": "Field exercise_id pada details harus berupa angka",
    "number.integer": "Field exercise_id pada details harus bilangan bulat",
    "number.positive": "Field exercise_id pada details harus lebih dari 0",
  }),

  // Kolom pivot `set` — namanya wajar bentrok dgn method Sequelize, tapi
  // untuk validasi masuk (body) tidak ada masalah.
  set: Joi.number().integer().min(1).max(20).optional().default(1).messages({
    "number.base": "Field set pada details harus berupa angka",
    "number.integer": "Field set pada details harus bilangan bulat",
    "number.min": "Field set pada details minimal 1",
    "number.max": "Field set pada details tidak masuk akal (maksimal 20)",
  }),

  repetition: Joi.number().integer().min(1).optional().allow(null).messages({
    "number.base": "Field repetition pada details harus berupa angka",
    "number.integer": "Field repetition pada details harus bilangan bulat",
    "number.min": "Field repetition pada details minimal 1",
  }),

  durasi_menit: Joi.number().integer().min(1).optional().allow(null).messages({
    "number.base": "Field durasi_menit pada details harus berupa angka",
    "number.integer": "Field durasi_menit pada details harus bilangan bulat",
    "number.min": "Field durasi_menit pada details minimal 1",
  }),
  durasi_detik: Joi.number().integer().min(1).max(86400).optional().allow(null).messages({
    "number.base": "Field durasi_detik pada details harus berupa angka",
    "number.integer": "Field durasi_detik pada details harus bilangan bulat",
    "number.min": "Field durasi_detik pada details minimal 1",
    "number.max": "Field durasi_detik pada details maksimal 86400",
  }),
})
  // Aturan bisnis ringan: tiap gerakan harus punya repetisi ATAU durasi,
  // tidak boleh keduanya sekaligus, tidak boleh keduanya kosong.
  .nand("repetition", "durasi_menit")
  .nand("repetition", "durasi_detik")
  .nand("durasi_menit", "durasi_detik")
  .or("repetition", "durasi_menit", "durasi_detik")
  .messages({
    "object.nand":
      "Field repetition, durasi_menit, dan durasi_detik pada details hanya boleh diisi salah satu",
    "object.missing":
      "Field repetition atau durasi_menit pada details wajib diisi salah satu",
  });

const workoutLogCreateSchema = Joi.object({
  user_id: Joi.number().integer().positive().required().messages({
    "any.required": "Field user_id wajib diisi",
    "number.base": "Field user_id harus berupa angka",
    "number.integer": "Field user_id harus bilangan bulat",
    "number.positive": "Field user_id harus lebih dari 0",
  }),

  tanggal: Joi.string().isoDate().required().messages({
    "any.required": "Field tanggal wajib diisi",
    "string.isoDate": "Field tanggal harus berupa tanggal ISO (YYYY-MM-DD)",
    "string.base": "Field tanggal harus berupa teks",
  }),

  catatan: Joi.string().trim().max(500).optional().allow("", null).messages({
    "string.max": "Field catatan maksimal 500 karakter",
    "string.base": "Field catatan harus berupa teks",
  }),

  details: Joi.array().items(workoutLogDetailSchema).min(1).required().messages({
    "any.required": "Field details wajib diisi",
    "array.base": "Field details harus berupa array",
    "array.min": "Field details minimal berisi 1 gerakan",
  }),
});

/* ================================================================== */
/* SKEMA REKOMENDASI (integrasi Gemini)                                */
/* ================================================================== */

// POST /api/v1/recommendations/generate
const recommendationSchema = Joi.object({
  user_id: Joi.number().integer().positive().required().messages({
    "any.required": "Field user_id wajib diisi",
    "number.base": "Field user_id harus berupa angka",
    "number.integer": "Field user_id harus bilangan bulat",
    "number.positive": "Field user_id harus lebih dari 0",
  }),

  kondisi: Joi.string()
    .trim()
    .min(5)
    .max(500)
    .required()
    .messages({
      "any.required": "Field kondisi wajib diisi (ceritakan kondisi harianmu)",
      "string.empty": "Field kondisi tidak boleh kosong",
      "string.min": "Field kondisi minimal 5 karakter agar cukup jelas",
      "string.max": "Field kondisi maksimal 500 karakter",
      "string.base": "Field kondisi harus berupa teks",
    }),

  kategori: Joi.string().trim().valid(...KATEGORI).optional().messages({
    "any.only": `Field kategori harus salah satu dari: ${KATEGORI.join(", ")}`,
    "string.base": "Field kategori harus berupa teks",
  }),

  durasi_menit: Joi.number().integer().min(5).max(120).optional().messages({
    "number.base": "Field durasi_menit harus berupa angka",
    "number.integer": "Field durasi_menit harus bilangan bulat",
    "number.min": "Field durasi_menit minimal 5 menit",
    "number.max": "Field durasi_menit maksimal 120 menit",
  }),

  jumlah_hari: Joi.number().integer().valid(4, 5).optional().messages({
    "number.base": "Field jumlah_hari harus berupa angka",
    "number.integer": "Field jumlah_hari harus bilangan bulat",
    "any.only": "Field jumlah_hari hanya boleh 4 atau 5 hari",
  }),

  peralatan: Joi.string().trim().max(120).optional().messages({
    "string.max": "Field peralatan maksimal 120 karakter",
    "string.base": "Field peralatan harus berupa teks",
  }),
});

/* ================================================================== */
/* SKEMA PAYMENT (integrasi Midtrans)                                  */
/* ================================================================== */

// POST /api/v1/payments/transaction — klien hanya mengirim user_id target.
// order_id, nominal, dan item dibangun sendiri oleh controller (tidak
// pernah diambil dari body) supaya tidak bisa dimanipulasi dari luar.
const paymentCreateSchema = Joi.object({
  user_id: Joi.number().integer().positive().optional().messages({
    "number.base": "Field user_id harus berupa angka",
    "number.integer": "Field user_id harus bilangan bulat",
    "number.positive": "Field user_id harus lebih dari 0",
  }),
  plan_id: Joi.number().integer().positive().optional(),
});

const equipmentCreateSchema = Joi.object({
  name: Joi.string().trim().min(2).max(100).required(),
  slug: Joi.string().trim().min(2).max(60).optional(),
  description: Joi.string().trim().max(500).optional().allow(null, ""),
  icon: Joi.string().trim().max(20).optional().default("🏋️"),
  aliases: Joi.array().items(Joi.string().trim().min(1).max(60)).optional().default([]),
  category: Joi.string().trim().min(2).max(40).optional().default("other"),
  is_active: Joi.boolean().optional().default(true),
  sort_order: Joi.number().integer().min(0).optional().default(0),
});

const equipmentUpdateSchema = Joi.object({
  name: Joi.string().trim().min(2).max(100).optional(),
  slug: Joi.string().trim().min(2).max(60).optional(),
  description: Joi.string().trim().max(500).optional().allow(null, ""),
  icon: Joi.string().trim().max(20).optional(),
  aliases: Joi.array().items(Joi.string().trim().min(1).max(60)).optional(),
  category: Joi.string().trim().min(2).max(40).optional(),
  is_active: Joi.boolean().optional(),
  sort_order: Joi.number().integer().min(0).optional(),
});

const pricingPlanCreateSchema = Joi.object({
  code: Joi.string().trim().min(2).max(40).required(),
  name: Joi.string().trim().min(2).max(100).required(),
  description: Joi.string().trim().max(500).optional().allow(null, ""),
  price: Joi.number().positive().max(100000000).required(),
  currency: Joi.string().trim().length(3).uppercase().optional().default("IDR"),
  duration_days: Joi.number().integer().min(1).max(3650).required(),
  features: Joi.array().items(Joi.string().trim().min(1).max(200)).optional().default([]),
  is_active: Joi.boolean().optional().default(true),
  sort_order: Joi.number().integer().min(0).optional().default(0),
});

const pricingPlanUpdateSchema = pricingPlanCreateSchema.fork(
  ["code", "name", "price", "duration_days"],
  (schema) => schema.optional()
);

const adminUserUpdateSchema = Joi.object({
  role: Joi.string().valid("user", "admin").optional(),
  is_premium: Joi.boolean().optional(),
  nama: Joi.string().trim().min(3).max(100).optional(),
  username: Joi.string().trim().min(3).max(50).optional(),
  umur: Joi.number().integer().min(10).max(120).optional().allow(null),
  gender: Joi.string().valid("male", "female").optional().allow(null),
  berat_badan: Joi.number().min(20).max(300).optional().allow(null),
  tinggi_badan: Joi.number().min(50).max(250).optional().allow(null),
}).min(1);

const adminExerciseCreateSchema = Joi.object({
  nama_latihan: Joi.string().trim().min(3).max(100).required(),
  kategori: Joi.string().valid(...KATEGORI).required(),
  equipment: Joi.string().valid(...EQUIPMENT).optional().default("bodyweight"),
  body_part: Joi.string().valid(...BODY_PARTS).optional().default("full body"),
  kalori_per_menit: Joi.number().positive().max(50).required(),
  is_premium_only: Joi.boolean().optional().default(false),
  mode_latihan: Joi.string().valid(...MODE_LATIHAN).optional().default("repetition"),
});

const adminExerciseUpdateSchema = Joi.object({
  nama_latihan: Joi.string().trim().min(3).max(100).optional(),
  kategori: Joi.string().valid(...KATEGORI).optional(),
  equipment: Joi.string().valid(...EQUIPMENT).optional(),
  body_part: Joi.string().valid(...BODY_PARTS).optional(),
  kalori_per_menit: Joi.number().positive().max(50).optional(),
  is_premium_only: Joi.boolean().optional(),
  mode_latihan: Joi.string().valid(...MODE_LATIHAN).optional(),
}).min(1);

/* ================================================================== */
/* FACTORY MIDDLEWARE                                                  */
/* ================================================================== */

/**
 * Bikin middleware yang memvalidasi satu sumber request (default body).
 * @param {Joi.Schema} schema
 * @param {'body'|'query'|'params'} source
 * @returns middleware (req, res, next)
 */
const validate = (schema, source = "body") => (req, res, next) => {
  const { error, value } = schema.validate(req[source], {
    abortEarly: false, // kumpulkan SEMUA error, jangan berhenti di yang pertama
    stripUnknown: true, // field asing dibuang -> anti mass assignment
  });

  if (error) {
    // Rapikan details menjadi { namaField: [pesan, ...] }.
    const errors = {};
    for (const detail of error.details) {
      const field = detail.path.join(".") || source;
      if (!errors[field]) errors[field] = [];
      errors[field].push(detail.message);
    }
    return res
      .status(400)
      .json({ status: "fail", message: "Validasi gagal", errors });
  }

  // value = objek BERSIH (hanya field yang lolos, sudah dikonversi & default).
  // Controller membaca dari sini, BUKAN dari req.body.
  req.validated = value;
  return next();
};

const exerciseImageGenerateSchema = Joi.object({
  prompt: Joi.string().trim().min(10).max(1000).required().messages({
    "any.required": "Field prompt wajib diisi",
    "string.empty": "Field prompt tidak boleh kosong",
    "string.min": "Field prompt minimal 10 karakter",
    "string.max": "Field prompt maksimal 1000 karakter",
  }),
  is_primary: Joi.boolean().optional().default(true),
});

const exerciseMediaCreateSchema = Joi.object({
  source: Joi.string().valid("upload", "text_to_image", "external").optional().default("upload"),
  prompt: Joi.string().trim().max(1000).optional().allow(null, ""),
  is_primary: Joi.boolean().optional().default(false),
  credit: Joi.string().trim().max(255).optional().allow(null, ""),
});

module.exports = {
  validate,
  KATEGORI,
  schemas: {
    userRegisterSchema,
    userLoginSchema,
    authRefreshSchema,
    userUpdateSchema,
    exerciseCreateSchema,
    exerciseUpdateSchema,
    exerciseQuerySchema,
    userWorkoutLogsQuerySchema,
    workoutLogCreateSchema,
    recommendationSchema,
    paymentCreateSchema,
    equipmentCreateSchema,
    equipmentUpdateSchema,
    pricingPlanCreateSchema,
    pricingPlanUpdateSchema,
    adminUserUpdateSchema,
    adminExerciseCreateSchema,
    adminExerciseUpdateSchema,
    exerciseMediaCreateSchema,
    exerciseImageGenerateSchema,
  },
};
