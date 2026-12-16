import type { ButtonHTMLAttributes, ReactNode } from "react";

// --- Buttons ----------------------------------------------------------------

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  children?: ReactNode;
};

export const PrimaryButton = ({ style, children, ...rest }: ButtonProps) => (
  <button
    className="shell-primary-hover"
    style={{
      display: "inline-flex",
      alignItems: "center",
      gap: 8,
      padding: "9px 14px",
      borderRadius: "var(--radius)",
      border: "none",
      background: "var(--accent)",
      color: "var(--on-accent)",
      fontWeight: 700,
      fontSize: 13,
      cursor: rest.disabled ? "not-allowed" : "pointer",
      fontFamily: "inherit",
      opacity: rest.disabled ? 0.55 : 1,
      ...style,
    }}
    {...rest}
  >
    {children}
  </button>
);

export const GhostButton = ({ style, children, ...rest }: ButtonProps) => (
  <button
    className="shell-hoverable"
    style={{
      display: "inline-flex",
      alignItems: "center",
      gap: 7,
      padding: "9px 14px",
      borderRadius: "var(--radius)",
      border: "1px solid var(--border-strong)",
      background: "transparent",
      color: "var(--text)",
      fontWeight: 600,
      fontSize: 13,
      cursor: rest.disabled ? "not-allowed" : "pointer",
      fontFamily: "inherit",
      opacity: rest.disabled ? 0.55 : 1,
      ...style,
    }}
    {...rest}
  >
    {children}
  </button>
);

export const DangerButton = ({ style, children, ...rest }: ButtonProps) => (
  <button
    className="shell-danger-hover"
    style={{
      display: "inline-flex",
      alignItems: "center",
      gap: 7,
      padding: "9px 18px",
      borderRadius: "var(--radius)",
      border: "none",
      background: "var(--bad)",
      color: "var(--on-accent)",
      fontWeight: 700,
      fontSize: 13,
      cursor: "pointer",
      fontFamily: "inherit",
      ...style,
    }}
    {...rest}
  >
    {children}
  </button>
);

/** 28px square icon action used in table rows. */
export const RowIconButton = ({
  hover = "shell-icon-hover",
  style,
  children,
  ...rest
}: ButtonProps & { hover?: string }) => (
  <button
    className={hover}
    style={{
      width: 28,
      height: 28,
      borderRadius: 7,
      border: "none",
      background: "transparent",
      color: "var(--text-3)",
      cursor: "pointer",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      flexShrink: 0,
      ...style,
    }}
    {...rest}
  >
    {children}
  </button>
);
