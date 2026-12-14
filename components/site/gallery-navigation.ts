export type GalleryDirection = "ltr" | "rtl";
export type GalleryStep = -1 | 1;

export function moveGalleryIndex(index: number, count: number, step: GalleryStep): number {
  if (count <= 0) return 0;
  return ((index + step) % count + count) % count;
}

export function galleryKeyStep(key: string, direction: GalleryDirection): GalleryStep | null {
  if (key !== "ArrowLeft" && key !== "ArrowRight") return null;
  const towardNext = direction === "rtl" ? key === "ArrowLeft" : key === "ArrowRight";
  return towardNext ? 1 : -1;
}

export function gallerySwipeStep(deltaX: number, deltaY: number, direction: GalleryDirection, threshold = 36): GalleryStep | null {
  if (Math.abs(deltaX) < threshold || Math.abs(deltaX) <= Math.abs(deltaY)) return null;
  const towardNext = direction === "rtl" ? deltaX > 0 : deltaX < 0;
  return towardNext ? 1 : -1;
}
