import type { CSSProperties } from "react";

export type SidebarSectionProps = { collapsed: boolean };

export function projectButtonStyle({
  active,
  collapsed,
}: SidebarSectionProps & { active: boolean }): CSSProperties {
  return {
    display: "flex",
    alignItems: "center",
    justifyContent: collapsed ? "center" : "flex-start",
    gap: collapsed ? 0 : 10,
    width: "100%",
    padding: collapsed ? "9px 0" : "7px 12px",
    borderRadius: 9,
    border: "none",
    cursor: "pointer",
    background: active ? "var(--accent-soft)" : "transparent",
    color: active ? "var(--text)" : "var(--text-2)",
    fontWeight: active ? 700 : 500,
    fontSize: 13.5,
    fontFamily: "inherit",
    position: "relative",
  };
}

export function engineChipStyle({
  collapsed,
}: SidebarSectionProps): CSSProperties {
  return {
    margin: collapsed ? "0 10px 10px" : "0 12px 10px",
    padding: collapsed ? "8px 0" : "8px 12px",
    borderRadius: 9,
    background: "var(--surface-2)",
    border: "1px solid var(--border)",
    display: "flex",
    alignItems: "center",
    justifyContent: collapsed ? "center" : "flex-start",
    gap: 9,
    fontSize: 12,
    color: "var(--text-2)",
  };
}

export function settingsButtonStyle({
  collapsed,
}: SidebarSectionProps): CSSProperties {
  return {
    display: "flex",
    alignItems: "center",
    justifyContent: collapsed ? "center" : "flex-start",
    gap: collapsed ? 0 : 10,
    flex: collapsed ? undefined : 1,
    width: collapsed ? 30 : undefined,
    padding: collapsed ? "6px 0" : "8px 10px",
    borderRadius: 9,
    border: "none",
    background: "transparent",
    color: "var(--text-2)",
    fontWeight: 500,
    fontSize: 13.5,
    fontFamily: "inherit",
    cursor: "pointer",
  };
}

export function projectsListStyle({
  collapsed,
}: SidebarSectionProps): CSSProperties {
  return {
    flex: "1 1 auto",
    minHeight: 0,
    overflowY: "auto",
    overflowX: "hidden",
    padding: collapsed ? "0 10px 16px" : "0 12px 12px",
    display: "flex",
    flexDirection: "column",
    gap: 2,
  };
}
