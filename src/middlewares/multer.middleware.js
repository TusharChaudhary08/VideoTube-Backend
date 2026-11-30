import multer from "multer";
import fs from "fs";
import { randomUUID } from "crypto";
import { ApiError } from "../utils/ApiError.js";

// outside the public folder, so nobody can open these files by URL
const TEMP_DIR = "./tmp";
fs.mkdirSync(TEMP_DIR, { recursive: true });

// allowed types, and the extension we save each one with
const IMAGE_TYPES = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
};

const VIDEO_TYPES = {
  "video/mp4": ".mp4",
  "video/webm": ".webm",
  "video/quicktime": ".mov",
};

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, TEMP_DIR);
  },
  filename: function (req, file, cb) {
    // random name, and the extension comes from the mimetype, not from the user's file name
    const ext = IMAGE_TYPES[file.mimetype] || VIDEO_TYPES[file.mimetype];
    cb(null, randomUUID() + ext);
  },
});

// the videoFile field must be a video, every other upload field must be an image
const fileFilter = (req, file, cb) => {
  const allowed = file.fieldname === "videoFile" ? VIDEO_TYPES : IMAGE_TYPES;

  if (allowed[file.mimetype]) {
    cb(null, true);
  } else {
    cb(new ApiError(400, `invalid file type for ${file.fieldname}`));
  }
};

export const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 100 * 1024 * 1024, // 100 MB per file
    fieldSize: 64 * 1024, // 64 KB per text field
  },
});