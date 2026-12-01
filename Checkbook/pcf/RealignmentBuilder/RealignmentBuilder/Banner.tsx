import * as React from "react";
import { makeStyles, mergeClasses } from "@fluentui/react-components";
import { CB } from "./designSystem";

/**
 * Feedback banner — `cb-banner cb-banner-error|warn|success` from
 * Design/checkbook-design-system.html (Design Documentation.md §12 "Feedback").
 * Replaces Fluent MessageBar in this control. `info` is not in the spec yet; it uses
 * the brand tag tint (labelBg / brandPressed / brand) so it reads as neutral guidance.
 */
export type BannerKind = "error" | "warn" | "success" | "info";

const useBannerStyles = makeStyles({
  base: {
    padding: "8px 12px",
    borderRadius: "4px",
    fontSize: "14px",
    lineHeight: "20px",
    borderLeftWidth: "3px",
    borderLeftStyle: "solid",
    boxSizing: "border-box",
    width: "100%",
  },
  error: { backgroundColor: "#fdf3f4", color: "#bc2f32", borderLeftColor: CB.error },
  warn: { backgroundColor: "#fff9e6", color: "#8a5c00", borderLeftColor: "#e9a100" },
  success: { backgroundColor: "#f1faf1", color: "#0e700e", borderLeftColor: "#107c10" },
  info: { backgroundColor: CB.labelBg, color: CB.brandPressed, borderLeftColor: CB.brand },
});

export const Banner: React.FC<{ kind: BannerKind; className?: string; children: React.ReactNode }> = ({
  kind,
  className,
  children,
}) => {
  const s = useBannerStyles();
  return (
    <div role={kind === "error" ? "alert" : "status"} className={mergeClasses(s.base, s[kind], className)}>
      {children}
    </div>
  );
};
