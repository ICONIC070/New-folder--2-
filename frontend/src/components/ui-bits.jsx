/** Common UI primitives for Director — light wrappers around tailwind classes */
import React, { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { cn } from "@/lib/utils";

export function PageHeader({ eyebrow, title, description, right, children }) {
  return (
    <div className="border-b border-border bg-card/40 px-6 py-5">
      <div className="flex items-start justify-between gap-6">
        <div className="min-w-0">
          {eyebrow ? <div className="eyebrow mb-1">{eyebrow}</div> : null}
          <h1 className="font-heading text-2xl font-bold tracking-tight">{title}</h1>
          {description ? (
            <p className="mt-1 max-w-xl text-sm text-muted-foreground">{description}</p>
          ) : null}
        </div>
        {right}
      </div>
      {children}
    </div>
  );
}

export function Panel({ className, children, ...rest }) {
  return (
    <div className={cn("panel", className)} {...rest}>
      {children}
    </div>
  );
}

export function Stat({ label, value, hint, accent, testid }) {
  return (
    <div className="panel relative overflow-hidden p-5" data-testid={testid}>
      <div className="eyebrow">{label}</div>
      <div
        className={cn(
          "mt-3 font-heading text-3xl font-black tracking-tight num",
          accent === "primary" ? "text-primary" : "text-foreground",
        )}
      >
        {value}
      </div>
      {hint ? <div className="mt-1 text-xs text-muted-foreground">{hint}</div> : null}
    </div>
  );
}

export function Button({ variant = "default", size = "md", className, children, ...props }) {
  const variants = {
    default:
      "border border-border bg-secondary text-foreground hover:bg-secondary/70",
    primary:
      "border border-primary/70 bg-primary text-primary-foreground hover:bg-primary/90",
    outline:
      "border border-border bg-transparent text-foreground hover:bg-secondary",
    ghost: "bg-transparent text-foreground hover:bg-secondary",
    danger:
      "border border-red-500/40 bg-red-500/10 text-red-300 hover:bg-red-500/20",
  };
  const sizes = {
    sm: "h-7 px-2 text-xs",
    md: "h-9 px-3 text-sm",
    lg: "h-10 px-4 text-sm",
  };
  return (
    <button
      type="button"
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function Input({ className, ...props }) {
  return <input className={cn("input-flat", className)} {...props} />;
}

export function Textarea({ className, ...props }) {
  return (
    <textarea
      className={cn(
        "w-full rounded-sm border border-border bg-transparent px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/60 focus:border-primary/60 focus:outline-none focus:ring-1 focus:ring-primary/40",
        className,
      )}
      {...props}
    />
  );
}

export function Label({ children, className, ...props }) {
  return (
    <label
      className={cn(
        "mb-1 block font-mono text-[10px] uppercase tracking-widest text-muted-foreground",
        className,
      )}
      {...props}
    >
      {children}
    </label>
  );
}

export function Pill({ tone = "zinc", children, className }) {
  const tones = {
    zinc: "pill pill-zinc",
    amber: "pill pill-amber",
    green: "pill pill-green",
    red: "pill pill-red",
    blue: "pill pill-blue",
  };
  return <span className={cn(tones[tone] || tones.zinc, className)}>{children}</span>;
}

export function EmptyState({ icon: Icon, title, body, action }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
      {Icon ? (
        <div className="flex h-12 w-12 items-center justify-center rounded-sm border border-border bg-secondary text-muted-foreground">
          <Icon size={22} weight="duotone" />
        </div>
      ) : null}
      <div className="font-heading text-base font-semibold">{title}</div>
      {body ? <div className="max-w-md text-sm text-muted-foreground">{body}</div> : null}
      {action}
    </div>
  );
}

export function Modal({ open, onClose, title, children, footer, size = "md" }) {
  const location = useLocation();
  // Auto-close on route change — prevents modal backdrop from intercepting
  // clicks on the sidebar / command palette after navigation.
  useEffect(() => {
    if (open) onClose?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  // Escape closes
  useEffect(() => {
    if (!open) return undefined;
    const handler = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, onClose]);

  if (!open) return null;
  const widths = { sm: "max-w-md", md: "max-w-xl", lg: "max-w-3xl", xl: "max-w-5xl" };
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className={cn(
          "panel w-full overflow-hidden",
          widths[size],
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-3">
          <div className="font-heading text-sm font-bold uppercase tracking-wider">{title}</div>
          <button
            className="text-muted-foreground transition-colors hover:text-foreground"
            onClick={onClose}
          >
            ×
          </button>
        </div>
        <div className="max-h-[70vh] overflow-y-auto p-5">{children}</div>
        {footer ? (
          <div className="flex items-center justify-end gap-2 border-t border-border bg-secondary/30 px-5 py-3">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function Select({ className, children, ...props }) {
  return (
    <select
      className={cn(
        "input-flat appearance-none pr-8",
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
}

export function TabBar({ value, onChange, options, className }) {
  return (
    <div className={cn("inline-flex items-center rounded-sm border border-border bg-card", className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            data-testid={o.testid}
            data-active={active}
            className={cn(
              "px-3 py-1.5 text-xs font-mono uppercase tracking-widest transition-colors",
              active
                ? "bg-secondary text-foreground"
                : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
            )}
          >
            {o.label}
            {o.count != null ? (
              <span className={cn("ml-2 rounded-sm px-1.5 text-[10px]", active ? "bg-primary/30 text-primary" : "bg-secondary text-muted-foreground")}>{o.count}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
