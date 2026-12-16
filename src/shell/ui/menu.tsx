import { useEffect, useRef, type ReactNode } from "react";

// --- Popover menu -----------------------------------------------------------

export const Popover = ({
  open,
  onClose,
  children,
  minWidth = 216,
  testId,
  align = "right",
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  minWidth?: number;
  testId?: string;
  /** Which edge of the anchor the popover lines up with. */
  align?: "left" | "right";
}) => {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) {
      return;
    }
    const onDown = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) {
        onClose();
      }
    };
    // Defer so the opening click doesn't immediately close it.
    const id = setTimeout(() => document.addEventListener("mousedown", onDown));
    return () => {
      clearTimeout(id);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open, onClose]);
  if (!open) {
    return null;
  }
  return (
    <div
      ref={ref}
      data-testid={testId}
      style={{
        position: "absolute",
        top: "calc(100% + 6px)",
        [align]: 0,
        zIndex: 100,
        minWidth,
        background: "var(--surface)",
        border: "1px solid var(--border-strong)",
        borderRadius: 12,
        boxShadow: "var(--shadow)",
        padding: 6,
        display: "flex",
        flexDirection: "column",
        gap: 1,
      }}
    >
      {children}
    </div>
  );
};

export const MenuItem = ({
  label,
  hint,
  danger = false,
  onClick,
  testId,
}: {
  label: string;
  hint?: string;
  danger?: boolean;
  onClick: () => void;
  testId?: string;
}) => (
  <button
    onClick={onClick}
    data-testid={testId}
    className="shell-hoverable"
    style={{
      display: "flex",
      flexDirection: "column",
      alignItems: "flex-start",
      gap: 1,
      padding: "8px 11px",
      borderRadius: 8,
      border: "none",
      background: "transparent",
      color: danger ? "var(--bad)" : "var(--text)",
      fontWeight: 600,
      fontSize: 13,
      cursor: "pointer",
      fontFamily: "inherit",
      textAlign: "left",
      width: "100%",
    }}
  >
    {label}
    {hint && (
      <span style={{ fontSize: 11, fontWeight: 500, color: "var(--text-3)" }}>
        {hint}
      </span>
    )}
  </button>
);

export const MenuDivider = () => (
  <div style={{ height: 1, background: "var(--border)", margin: "4px 6px" }} />
);
