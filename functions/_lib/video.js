// Helpers for the staff-uploaded video files stored in the VIDEO_BUCKET R2 binding.

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";
const VIDEO_FILENAME = new RegExp(`^[a-z0-9]+(?:-[a-z0-9]+)*-${UUID}\\.(mp4|webm)$`, "i");
const VIDEO_URL = new RegExp(`^/media/videos/([a-z0-9]+(?:-[a-z0-9]+)*-${UUID}\\.(?:mp4|webm))$`, "i");

export function videoFilenameFromUrl(value) {
  if (typeof value !== "string") return "";
  const match = value.match(VIDEO_URL);
  return match ? match[1] : "";
}

export function isValidVideoFilename(value) {
  return typeof value === "string" && VIDEO_FILENAME.test(value);
}

export function videoKeyFromUrl(value) {
  const filename = videoFilenameFromUrl(value);
  return filename ? `videos/${filename}` : "";
}

export function sniffVideoExt(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 12) return "";
  // ISO Base Media files (MP4) begin with a box size followed by `ftyp`.
  if (String.fromCharCode(...bytes.slice(4, 8)) === "ftyp") return "mp4";
  // WebM uses the EBML document header.
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return "webm";
  return "";
}

export function videoContentType(ext) {
  return ext === "mp4" ? "video/mp4" : ext === "webm" ? "video/webm" : "";
}

