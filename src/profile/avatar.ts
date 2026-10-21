/** Resize a user-picked image to a small square data URL for localStorage. */

const MAX_EDGE = 192;
const MAX_BYTES = 2_500_000; // ~2.5 MB source file
const OUTPUT_TYPE = "image/jpeg";
const OUTPUT_QUALITY = 0.85;

export type AvatarError = "type" | "size" | "decode" | "encode";

export class AvatarPickError extends Error {
  code: AvatarError;
  constructor(code: AvatarError, message: string) {
    super(message);
    this.name = "AvatarPickError";
    this.code = code;
  }
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new AvatarPickError("decode", "Could not read that image."));
    img.src = url;
  });
}

/** Center-crop to square, scale to MAX_EDGE, return JPEG data URL. */
export async function resizeAvatarFile(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new AvatarPickError("type", "Choose a JPEG, PNG, or WebP image.");
  }
  if (file.size > MAX_BYTES) {
    throw new AvatarPickError("size", "Image is too large. Keep it under 2.5 MB.");
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImage(objectUrl);
    const side = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
    if (!side) throw new AvatarPickError("decode", "Could not read that image.");

    const sx = Math.floor(((img.naturalWidth || img.width) - side) / 2);
    const sy = Math.floor(((img.naturalHeight || img.height) - side) / 2);
    const edge = Math.min(MAX_EDGE, side);

    const canvas = document.createElement("canvas");
    canvas.width = edge;
    canvas.height = edge;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new AvatarPickError("encode", "Could not process that image.");

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, sx, sy, side, side, 0, 0, edge, edge);

    const dataUrl = canvas.toDataURL(OUTPUT_TYPE, OUTPUT_QUALITY);
    if (!dataUrl.startsWith("data:image/")) {
      throw new AvatarPickError("encode", "Could not process that image.");
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
