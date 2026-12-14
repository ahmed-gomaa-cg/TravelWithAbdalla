export const ADMIN_IMAGE_SOURCE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif"] as const;
export const ADMIN_IMAGE_MAX_ORIGINAL_BYTES = 25 * 1024 * 1024;
export const ADMIN_IMAGE_MAX_EDGE = 2400;
export const ADMIN_IMAGE_TARGET_BYTES = 900 * 1024;
export const ADMIN_IMAGE_QUALITY_STEPS = [0.86, 0.74, 0.62, 0.5, 0.4] as const;
export const ADMIN_IMAGE_DIMENSION_REDUCTIONS = 4;
export const ADMIN_IMAGE_DIMENSION_SCALE = 0.8;

const WEBP_TYPE = "image/webp";
const JPEG_TYPE = "image/jpeg";

type SourceType = (typeof ADMIN_IMAGE_SOURCE_TYPES)[number];

export type ImageDimensions = { width: number; height: number };
export type AdminImageEncodeRequest = ImageDimensions & { type: typeof WEBP_TYPE | typeof JPEG_TYPE; quality: number };
export type AdminImageEncoder = (request: AdminImageEncodeRequest) => Promise<Blob | null>;
export type DecodedAdminImage = ImageDimensions & { source?: CanvasImageSource; close?: () => void };
export type AdminImagePreparationMessages = { invalid: string; failed: string };
export type AdminImagePreparationResult =
  | { ok: true; file: File }
  | { ok: false; error: string };

type EncodeOptions = {
  maxEdge?: number;
  targetBytes?: number;
  qualitySteps?: readonly number[];
  dimensionReductions?: number;
  dimensionScale?: number;
};

type PrepareDependencies = EncodeOptions & {
  decode?: (file: File) => Promise<DecodedAdminImage>;
  encode?: AdminImageEncoder;
};

function validDimension(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

export function fitImageWithinEdge(width: number, height: number, maxEdge = ADMIN_IMAGE_MAX_EDGE): ImageDimensions {
  if (!validDimension(width) || !validDimension(height) || !validDimension(maxEdge)) {
    throw new RangeError("Invalid image dimensions");
  }
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export function reduceImageDimensions({ width, height }: ImageDimensions, scale = ADMIN_IMAGE_DIMENSION_SCALE): ImageDimensions {
  if (!validDimension(width) || !validDimension(height) || !Number.isFinite(scale) || scale <= 0 || scale >= 1) {
    throw new RangeError("Invalid image reduction");
  }
  return {
    width: Math.max(1, Math.min(width, Math.floor(width * scale))),
    height: Math.max(1, Math.min(height, Math.floor(height * scale))),
  };
}

export function isValidAdminImageSource(file: File): boolean {
  return ADMIN_IMAGE_SOURCE_TYPES.includes(file.type as SourceType)
    && file.size > 0
    && file.size <= ADMIN_IMAGE_MAX_ORIGINAL_BYTES;
}

export async function encodeAdminImageWithinLimit(
  sourceWidth: number,
  sourceHeight: number,
  encode: AdminImageEncoder,
  options: EncodeOptions = {},
): Promise<{ blob: Blob; width: number; height: number; attempts: number } | null> {
  const maxEdge = options.maxEdge ?? ADMIN_IMAGE_MAX_EDGE;
  const targetBytes = options.targetBytes ?? ADMIN_IMAGE_TARGET_BYTES;
  const qualitySteps = options.qualitySteps ?? ADMIN_IMAGE_QUALITY_STEPS;
  const dimensionReductions = options.dimensionReductions ?? ADMIN_IMAGE_DIMENSION_REDUCTIONS;
  const dimensionScale = options.dimensionScale ?? ADMIN_IMAGE_DIMENSION_SCALE;
  if (!Number.isFinite(targetBytes) || targetBytes < 1 || !Number.isInteger(dimensionReductions) || dimensionReductions < 0
    || qualitySteps.length < 1 || qualitySteps.some((quality) => !Number.isFinite(quality) || quality <= 0 || quality > 1)) {
    throw new RangeError("Invalid image encoding options");
  }

  let dimensions = fitImageWithinEdge(sourceWidth, sourceHeight, maxEdge);
  let jpegFallback = false;
  let attempts = 0;

  for (let dimensionAttempt = 0; dimensionAttempt <= dimensionReductions; dimensionAttempt += 1) {
    for (const quality of qualitySteps) {
      let type: AdminImageEncodeRequest["type"] = jpegFallback ? JPEG_TYPE : WEBP_TYPE;
      let blob = await encode({ ...dimensions, type, quality });
      attempts += 1;

      if (!jpegFallback && (!blob || blob.type !== WEBP_TYPE)) {
        jpegFallback = true;
        type = JPEG_TYPE;
        blob = await encode({ ...dimensions, type, quality });
        attempts += 1;
      }

      if (!blob || blob.type !== type) return null;
      if (blob.size > 0 && blob.size <= targetBytes) return { blob, ...dimensions, attempts };
    }
    if (dimensionAttempt < dimensionReductions) dimensions = reduceImageDimensions(dimensions, dimensionScale);
  }

  return null;
}

async function decodeInBrowser(file: File): Promise<DecodedAdminImage> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  return { width: bitmap.width, height: bitmap.height, source: bitmap, close: () => bitmap.close() };
}

function browserEncoder(decoded: DecodedAdminImage): AdminImageEncoder {
  const source = decoded.source;
  if (!source) throw new Error("Missing decoded image source");
  return async ({ width, height, type, quality }) => {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return null;
    if (type === JPEG_TYPE) {
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, width, height);
    }
    context.drawImage(source, 0, 0, width, height);
    return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
  };
}

function preparedName(originalName: string, type: string): string {
  const stem = originalName.replace(/\.[^.]*$/, "").trim() || "image";
  return `${stem}.${type === WEBP_TYPE ? "webp" : "jpg"}`;
}

export async function prepareAdminImage(
  file: File,
  messages: AdminImagePreparationMessages,
  dependencies: PrepareDependencies = {},
): Promise<AdminImagePreparationResult> {
  if (!isValidAdminImageSource(file)) return { ok: false, error: messages.invalid };

  let decoded: DecodedAdminImage | undefined;
  try {
    decoded = await (dependencies.decode ?? decodeInBrowser)(file);
    const encode = dependencies.encode ?? browserEncoder(decoded);
    const result = await encodeAdminImageWithinLimit(decoded.width, decoded.height, encode, dependencies);
    if (!result) return { ok: false, error: messages.failed };
    const prepared = new File([result.blob], preparedName(file.name, result.blob.type), {
      type: result.blob.type,
      lastModified: file.lastModified,
    });
    return prepared.size > 0 && prepared.size <= (dependencies.targetBytes ?? ADMIN_IMAGE_TARGET_BYTES)
      ? { ok: true, file: prepared }
      : { ok: false, error: messages.failed };
  } catch {
    return { ok: false, error: messages.failed };
  } finally {
    decoded?.close?.();
  }
}
