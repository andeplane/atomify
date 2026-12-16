/**
 * Shell controls (ADR-003 §6): buttons, pills, chips, dots, the toggle
 * switch, popover menus and section labels.
 */

import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from "react";
import type { RunStatus } from "../../storage";

/** Monospace font stack for inline styles (the --font-mono token). */
export const MONO = "var(--font-mono)";

export { Popover, MenuItem, MenuDivider } from "./menu";
export {
  PrimaryButton,
  GhostButton,
  DangerButton,
  RowIconButton,
} from "./buttons";

export const RunningPill = ({ label = "Running" }: { label?: string }) => (
  <span
    data-testid="running-pill"
    style={{
      display: "inline-flex",
      alignItems: "center",
      gap: 6,
      padding: "3px 10px",
      borderRadius: "var(--radius-pill)",
      background: "var(--good-soft)",
      color: "var(--good)",
      fontSize: 11.5,
      fontWeight: 700,
      flexShrink: 0,
    }}
  >
    <span
      className="shell-pulse"
      style={{
        width: 6,
        height: 6,
        borderRadius: "50%",
        background: "var(--good)",
      }}
    />
    {label}
  </span>
);

export function statusPillColors(status: RunStatus | "queued" | "external"): {
  bg: string;
  color: string;
  label: string;
} {
  switch (status) {
    case "running":
      return { bg: "var(--good-soft)", color: "var(--good)", label: "Running" };
    case "completed":
      return { bg: "var(--chip)", color: "var(--text-2)", label: "Completed" };
    case "failed":
      return { bg: "var(--bad-soft)", color: "var(--bad)", label: "Failed" };
    case "canceled":
      return { bg: "var(--chip)", color: "var(--text-3)", label: "Canceled" };
    case "interrupted":
      return {
        bg: "var(--bad-soft)",
        color: "var(--warn)",
        label: "Interrupted",
      };
    case "queued":
      return { bg: "var(--chip)", color: "var(--text-3)", label: "Queued" };
    case "external":
      return {
        bg: "var(--chip)",
        color: "var(--text-3)",
        label: "External run",
      };
  }
}

export const StatusPill = ({
  status,
}: {
  status: RunStatus | "queued" | "external";
}) => {
  const { bg, color, label } = statusPillColors(status);
  return (
    <span
      data-testid={`status-pill-${status}`}
      style={{
        display: "inline-flex",
        alignItems: "center",
        padding: "3px 10px",
        borderRadius: "var(--radius-pill)",
        background: bg,
        color,
        fontSize: 11.5,
        fontWeight: 700,
      }}
    >
      {label}
    </span>
  );
};

export const Chip = ({
  children,
  accent = false,
  mono = false,
  style,
}: {
  children: ReactNode;
  accent?: boolean;
  mono?: boolean;
  style?: CSSProperties;
}) => (
  <span
    style={{
      padding: "2px 8px",
      borderRadius: 6,
      background: accent ? "var(--accent-soft)" : "var(--chip)",
      color: accent ? "var(--accent)" : "var(--text-2)",
      fontSize: 11,
      fontWeight: accent ? 700 : 600,
      flexShrink: 0,
      fontFamily: mono ? MONO : undefined,
      ...style,
    }}
  >
    {children}
  </span>
);

export const ColorDot = ({
  color,
  size = 9,
}: {
  color?: string;
  size?: number;
}) => (
  <span
    style={{
      width: size,
      height: size,
      borderRadius: 3,
      background: color ?? "var(--accent)",
      flexShrink: 0,
    }}
  />
);

export const PulseDot = ({ size = 7 }: { size?: number }) => (
  <span
    className="shell-pulse"
    style={{
      width: size,
      height: size,
      borderRadius: "50%",
      background: "var(--good)",
      flexShrink: 0,
    }}
  />
);

// --- Toggle switch ----------------------------------------------------------

export const ToggleSwitch = ({
  on,
  onToggle,
  ...rest
}: {
  on: boolean;
  onToggle: () => void;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick">) => (
  <button
    onClick={onToggle}
    role="switch"
    aria-checked={on}
    style={{
      width: 38,
      height: 22,
      borderRadius: "var(--radius-pill)",
      border: "none",
      cursor: "pointer",
      position: "relative",
      flexShrink: 0,
      padding: 0,
      transition: "background .15s",
      background: on ? "var(--accent)" : "var(--border-strong)",
    }}
    {...rest}
  >
    <span
      style={{
        position: "absolute",
        top: 3,
        left: on ? 19 : 3,
        width: 16,
        height: 16,
        borderRadius: "50%",
        background: "var(--knob)",
        transition: "left .15s",
        boxShadow: "var(--knob-shadow)",
      }}
    />
  </button>
);

// --- Section label ----------------------------------------------------------

export const SectionLabel = ({
  children,
  style,
}: {
  children: ReactNode;
  style?: CSSProperties;
}) => (
  <span
    style={{
      fontSize: 11.5,
      fontWeight: 700,
      textTransform: "uppercase",
      letterSpacing: "0.06em",
      color: "var(--text-3)",
      ...style,
    }}
  >
    {children}
  </span>
);
