"use client";

import { useEffect, useLayoutEffect, useRef, useState, type AnchorHTMLAttributes, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import {
  decideHeaderNavigationLayout,
  type HeaderNavigationLayout,
  type HeaderNavigationTier,
  type HeaderTierMeasurement,
  isNavigationPathActive,
  isOffersNavigationTarget,
} from "./header-navigation";

type HeaderNavLinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string;
  children: ReactNode;
};

export function HeaderNavLink({ href, children, className, ...props }: HeaderNavLinkProps) {
  const pathname = usePathname();
  const active = isNavigationPathActive(pathname, href);
  const resolvedClassName = [className, isOffersNavigationTarget(href) ? "header-offers-link" : null].filter(Boolean).join(" ") || undefined;
  return <a {...props} href={href} className={resolvedClassName} aria-current={active ? "page" : undefined}>{children}</a>;
}

export type DesktopNavigationItem = {
  id: string;
  href: string;
  label: ReactNode;
  dropdownChildren?: ReactNode;
  moreContent: ReactNode;
  external?: boolean;
  protectsTracking?: boolean;
};

type RenderedHeaderLayout = HeaderNavigationLayout & { itemCount: number };

function mostCompactLayout(itemCount: number): RenderedHeaderLayout {
  return {
    tier: 3,
    moreCount: itemCount,
    movedIndices: Array.from({ length: itemCount }, (_, index) => index),
    requiredWidth: 0,
    itemCount,
  };
}

function sameLayout(first: RenderedHeaderLayout, second: RenderedHeaderLayout): boolean {
  return first.tier === second.tier
    && first.moreCount === second.moreCount
    && first.itemCount === second.itemCount
    && first.movedIndices.length === second.movedIndices.length
    && first.movedIndices.every((index, position) => index === second.movedIndices[position]);
}

function measuredWidth(element: HTMLElement | null): number {
  return element ? Math.max(element.scrollWidth, element.getBoundingClientRect().width) : 0;
}

export function AdaptiveSiteHeader({ children }: { children: ReactNode }) {
  return (
    <header className="site-header" data-navigation-tier="3" data-navigation-measured="false">
      {children}
    </header>
  );
}

export function DesktopHeaderNavigation({
  items,
  label,
  moreLabel,
}: {
  items: DesktopNavigationItem[];
  label: string;
  moreLabel: ReactNode;
}) {
  const navigation = useRef<HTMLElement>(null);
  const [layout, setLayout] = useState<RenderedHeaderLayout>(() => mostCompactLayout(items.length));
  const layoutRef = useRef(layout);
  useLayoutEffect(() => {
    layoutRef.current = layout;
  }, [layout]);
  const effectiveLayout = layout.itemCount === items.length ? layout : mostCompactLayout(items.length);
  const moved = new Set(effectiveLayout.movedIndices);

  useLayoutEffect(() => {
    const nav = navigation.current;
    const header = nav?.closest<HTMLElement>(".site-header");
    const wrap = nav?.closest<HTMLElement>(".nav-wrap");
    const logo = wrap?.querySelector<HTMLElement>(":scope > .logo");
    const actions = wrap?.querySelector<HTMLElement>(":scope > .nav-actions");
    const moreShell = nav?.querySelector<HTMLElement>(":scope > .header-more-shell");
    const moreDetails = moreShell?.querySelector<HTMLDetailsElement>(":scope > .header-more-dropdown");
    const moreTrigger = moreDetails?.querySelector<HTMLElement>(":scope > .nav-trigger");
    if (!nav || !header || !wrap || !logo || !actions || !moreShell || !moreDetails || !moreTrigger) return;

    let frame = 0;
    let disposed = false;
    const mobileViewport = window.matchMedia("(max-width: 899px)");
    const protectedIndex = items.findIndex((item) => item.protectsTracking);

    const measure = (ignoreHysteresis = false) => {
      frame = 0;
      if (disposed) return;
      if (mobileViewport.matches) {
        const compact = mostCompactLayout(items.length);
        header.dataset.navigationTier = "3";
        header.dataset.navigationMoreCount = String(compact.moreCount);
        header.dataset.navigationMeasured = "true";
        if (!sameLayout(layoutRef.current, compact)) {
          layoutRef.current = compact;
          setLayout(compact);
        }
        return;
      }

      const wasHidden = moreShell.hidden;
      moreShell.hidden = false;
      header.dataset.navigationMeasuring = "true";
      const tiers: HeaderTierMeasurement[] = [];

      for (const tier of [0, 1, 2, 3] as const satisfies readonly HeaderNavigationTier[]) {
        header.dataset.navigationTier = String(tier);
        const style = getComputedStyle(nav);
        const wrapStyle = getComputedStyle(wrap);
        const navigationGapValue = Number.parseFloat(style.columnGap);
        const wrapGapValue = Number.parseFloat(wrapStyle.columnGap);
        const itemWidths = items.map((_, index) => {
          // Closed <details> content can retain stale text metrics after a font change.
          // Measure identical, non-interactive controls outside that content in every tier.
          return measuredWidth(nav.querySelector<HTMLElement>(`[data-header-size-index="${index}"]`));
        });
        tiers.push({
          tier,
          logoWidth: measuredWidth(logo),
          itemWidths,
          navigationGap: Number.isFinite(navigationGapValue) ? navigationGapValue : 0,
          actionsWidth: measuredWidth(actions),
          wrapGap: Number.isFinite(wrapGapValue) ? wrapGapValue : 0,
          moreWidth: measuredWidth(moreTrigger),
        });
      }

      const current = layoutRef.current.itemCount === items.length ? layoutRef.current : undefined;
      const decision = decideHeaderNavigationLayout({
        containerWidth: wrap.getBoundingClientRect().width,
        tiers,
        currentLayout: !ignoreHysteresis && header.dataset.navigationMeasured === "true" && current
          ? { tier: current.tier, moreCount: current.moreCount }
          : undefined,
        protectedIndex: protectedIndex >= 0 ? protectedIndex : undefined,
      });
      const next: RenderedHeaderLayout = { ...decision, itemCount: items.length };
      moreShell.hidden = wasHidden;
      delete header.dataset.navigationMeasuring;
      header.dataset.navigationTier = String(next.tier);
      header.dataset.navigationMoreCount = String(next.moreCount);
      header.dataset.navigationFit = tiers.map((tier) => `${tier.tier}:${tier.logoWidth},${tier.actionsWidth},${tier.navigationGap},${tier.wrapGap}`).join(";");
      header.dataset.navigationMeasured = "true";
      if (!sameLayout(layoutRef.current, next)) {
        layoutRef.current = next;
        setLayout(next);
      }
    };

    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(() => measure());
    };
    const resizeObserver = new ResizeObserver(schedule);
    const observeMeasuredContent = () => {
      for (const target of [wrap, logo, nav, actions, ...nav.querySelectorAll<HTMLElement>("[data-header-nav-index], .header-overflow-size")]) {
        resizeObserver.observe(target);
      }
    };
    observeMeasuredContent();
    const mutationObserver = new MutationObserver(() => {
      observeMeasuredContent();
      schedule();
    });
    mutationObserver.observe(nav, { childList: true, subtree: true, characterData: true });
    mutationObserver.observe(actions, { childList: true, subtree: true, characterData: true });
    mobileViewport.addEventListener("change", schedule);
    window.addEventListener("site-header:measure", schedule);
    void document.fonts?.ready.then(schedule);
    measure(true);

    return () => {
      disposed = true;
      if (frame) window.cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      mutationObserver.disconnect();
      mobileViewport.removeEventListener("change", schedule);
      window.removeEventListener("site-header:measure", schedule);
    };
  }, [items]);

  return (
    <nav ref={navigation} className="desktop-nav" data-booking-navigation="desktop" aria-label={label}>
      {items.map((item, index) => !moved.has(index) && (
        <div className="header-nav-entry" data-header-nav-index={index} data-header-href={item.href} key={item.id}>
          {item.dropdownChildren ? (
            <NavDropdown activeHref={item.href} label={item.label}>{item.dropdownChildren}</NavDropdown>
          ) : (
            <HeaderNavLink
              href={item.href}
              className="header-nav-link"
              {...(item.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
            >
              {item.label}
            </HeaderNavLink>
          )}
        </div>
      ))}
      <div className="header-more-shell" hidden={effectiveLayout.moreCount === 0}>
        <NavDropdown className="header-more-dropdown" activeHref={null} label={moreLabel}>
          {items.map((item, index) => (
            <div data-header-more-index={index} data-header-href={item.href} className="header-more-entry" hidden={!moved.has(index)} key={item.id}>
              <div className="header-more-content">{moved.has(index) ? item.moreContent : null}</div>
            </div>
          ))}
        </NavDropdown>
      </div>
      <div className="header-navigation-sizes" aria-hidden="true" inert>
        {items.map((item, index) => (
          <span className="header-overflow-size" data-header-size-index={index} key={item.id}>
            {item.label}
            {item.dropdownChildren ? <NavChevron /> : null}
          </span>
        ))}
      </div>
    </nav>
  );
}

function NavChevron() {
  return (
    <svg className="nav-chevron" viewBox="0 0 20 20" aria-hidden="true">
      <path d="m5.5 7.5 4.5 4.5 4.5-4.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function NavDropdown({
  label,
  activeHref,
  children,
  className,
}: {
  label: ReactNode;
  activeHref: string | null;
  children: ReactNode;
  className?: string;
}) {
  const details = useRef<HTMLDetailsElement>(null);
  const pathname = usePathname();
  const active = activeHref ? isNavigationPathActive(pathname, activeHref) : false;
  useEffect(() => {
    const element = details.current;
    const trigger = element?.querySelector<HTMLElement>(":scope > summary");
    const panel = element?.querySelector<HTMLElement>(":scope > .dropdown-panel");
    if (!element || !trigger || !panel) return;

    const clearPosition = () => {
      panel.style.removeProperty("--dropdown-inline-start");
      panel.style.removeProperty("--dropdown-block-start");
      panel.style.removeProperty("max-block-size");
    };
    const positionPanel = () => {
      if (!element.open || window.matchMedia("(max-width: 899px)").matches) {
        clearPosition();
        return;
      }
      const margin = 16;
      const triggerRect = trigger.getBoundingClientRect();
      const dropdownRect = element.getBoundingClientRect();
      const panelWidth = Math.min(Math.max(panel.scrollWidth, panel.getBoundingClientRect().width), window.innerWidth - margin * 2);
      const direction = getComputedStyle(element).direction;
      const preferredStart = direction === "rtl" ? triggerRect.right - panelWidth + 12 : triggerRect.left - 12;
      const physicalStart = Math.min(Math.max(preferredStart, margin), window.innerWidth - panelWidth - margin);
      const logicalStart = direction === "rtl" ? dropdownRect.right - physicalStart - panelWidth : physicalStart - dropdownRect.left;
      const viewportBlockStart = triggerRect.bottom + 7;
      const blockStart = viewportBlockStart - dropdownRect.top;
      panel.style.setProperty("--dropdown-inline-start", `${logicalStart}px`);
      panel.style.setProperty("--dropdown-block-start", `${blockStart}px`);
      panel.style.setProperty("max-block-size", `${Math.max(96, window.innerHeight - viewportBlockStart - margin)}px`);
    };
    const handleToggle = () => {
      if (!element.open) {
        clearPosition();
        return;
      }
      document.querySelectorAll<HTMLDetailsElement>(".nav-dropdown[open]").forEach((item) => {
        if (item !== element) item.open = false;
      });
      positionPanel();
    };
    const closeOutside = (event: PointerEvent) => {
      if (element.open && event.target instanceof Node && !element.contains(event.target)) element.open = false;
    };
    const closeWithEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !element.open || element.closest(".mobile-menu-wrap")) return;
      element.open = false;
      trigger.focus();
    };

    element.addEventListener("toggle", handleToggle);
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeWithEscape, true);
    window.addEventListener("resize", positionPanel);
    window.addEventListener("scroll", positionPanel, true);
    return () => {
      element.removeEventListener("toggle", handleToggle);
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeWithEscape, true);
      window.removeEventListener("resize", positionPanel);
      window.removeEventListener("scroll", positionPanel, true);
    };
  }, []);

  return (
    <details
      ref={details}
      className={`nav-dropdown${className ? ` ${className}` : ""}`}
      data-active={active || undefined}
    >
      <summary className="nav-trigger" tabIndex={0}>
        {label}
        <NavChevron />
      </summary>
      <div className="dropdown-panel">{children}</div>
    </details>
  );
}
