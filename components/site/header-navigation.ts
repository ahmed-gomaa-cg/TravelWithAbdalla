export type HeaderNavigationTier = 0 | 1 | 2 | 3;

export type HeaderTierMeasurement = {
  tier: HeaderNavigationTier;
  logoWidth: number;
  itemWidths: number[];
  navigationGap: number;
  actionsWidth: number;
  wrapGap: number;
  moreWidth: number;
};

export type HeaderNavigationLayout = {
  tier: HeaderNavigationTier;
  moreCount: number;
  movedIndices: number[];
  requiredWidth: number;
};

export type HeaderLayoutDecision = {
  containerWidth: number;
  tiers: HeaderTierMeasurement[];
  currentLayout?: Pick<HeaderNavigationLayout, "tier" | "moreCount">;
  protectedIndex?: number;
  hysteresis?: number;
};

function removalOrder(itemCount: number, protectedIndex?: number): number[] {
  const trailing = Array.from({ length: itemCount }, (_, index) => itemCount - index - 1);
  if (protectedIndex === undefined || protectedIndex < 0 || protectedIndex >= itemCount) return trailing;
  return [...trailing.filter((index) => index !== protectedIndex), protectedIndex];
}

function layoutFor(measurement: HeaderTierMeasurement, moreCount: number, protectedIndex?: number): HeaderNavigationLayout {
  const movedIndices = removalOrder(measurement.itemWidths.length, protectedIndex).slice(0, moreCount).sort((a, b) => a - b);
  const moved = new Set(movedIndices);
  const visibleWidths = measurement.itemWidths.filter((_, index) => !moved.has(index));
  const navigationControls = visibleWidths.length + (moreCount > 0 ? 1 : 0);
  const navigationWidth = visibleWidths.reduce((sum, width) => sum + width, 0)
    + (moreCount > 0 ? measurement.moreWidth : 0)
    + Math.max(0, navigationControls - 1) * measurement.navigationGap;
  return {
    tier: measurement.tier,
    moreCount,
    movedIndices,
    requiredWidth: measurement.logoWidth + navigationWidth + measurement.actionsWidth + measurement.wrapGap * 2,
  };
}

function rank(layout: Pick<HeaderNavigationLayout, "tier" | "moreCount">): number {
  return layout.tier + layout.moreCount;
}

/** Chooses the least compact one-row layout that fits, with hysteresis when expanding. */
export function decideHeaderNavigationLayout({
  containerWidth,
  tiers,
  currentLayout,
  protectedIndex,
  hysteresis = 24,
}: HeaderLayoutDecision): HeaderNavigationLayout {
  const ordered = [...tiers].sort((first, second) => first.tier - second.tier);
  if (ordered.length !== 4 || ordered.some((measurement, index) => measurement.tier !== index)) {
    throw new Error("Header tiers 0 through 3 are required");
  }
  const mostCompact = ordered[3];
  const candidates = [
    ...ordered.map((measurement) => layoutFor(measurement, 0, protectedIndex)),
    ...Array.from(
      { length: mostCompact.itemWidths.length },
      (_, index) => layoutFor(mostCompact, index + 1, protectedIndex),
    ),
  ];
  const target = candidates.find((candidate) => candidate.requiredWidth <= containerWidth) ?? candidates.at(-1)!;
  if (!currentLayout || rank(target) >= rank(currentLayout)) return target;

  const currentMeasurement = ordered[currentLayout.tier];
  const current = layoutFor(currentMeasurement, currentLayout.moreCount, protectedIndex);
  if (current.requiredWidth > containerWidth) return target;
  return target.requiredWidth + hysteresis <= containerWidth ? target : current;
}

const localePrefix = /^\/(?:ar|en)(?=\/|$)/;

function pathOnly(value: string): string | null {
  if (!value.startsWith("/")) return null;
  const pathname = value.split(/[?#]/, 1)[0].replace(localePrefix, "") || "/";
  return pathname === "/" ? pathname : pathname.replace(/\/+$/, "");
}

export function isOffersNavigationTarget(targetHref: string): boolean {
  return pathOnly(targetHref) === "/offers";
}

/** Matches a navigation section for both localized roots and nested public pages. */
export function isNavigationPathActive(currentPath: string, targetHref: string): boolean {
  const current = pathOnly(currentPath);
  const target = pathOnly(targetHref);
  if (!current || !target) return false;
  if (target === "/") return current === "/";
  return current === target || current.startsWith(`${target}/`);
}
