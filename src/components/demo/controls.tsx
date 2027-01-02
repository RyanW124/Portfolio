"use client";
import { useId } from "react";
import { Icon, type IconName } from "../Icon";

type ButtonProps = {
  children: React.ReactNode;
  onClick: () => void;
  icon?: IconName;
  /** "go" is the kit's one action color; use it once per demo. */
  variant?: "go" | "plain";
  pressed?: boolean;
  disabled?: boolean;
  label?: string;
};

export function KitButton({ children, onClick, icon, variant = "plain", pressed, disabled, label }: ButtonProps) {
  const go = variant === "go";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      aria-label={label}
      className={[
        "inline-flex h-10 items-center gap-2 rounded-full border-[2.5px] border-ink px-4 text-[0.95rem] font-bold whitespace-nowrap",
        "transition-[background-color,transform] duration-150 ease-out active:translate-y-px",
        "disabled:cursor-not-allowed disabled:border-ink-faint disabled:text-ink-soft disabled:active:translate-y-0",
        go ? "bg-tomato text-ink hover:bg-[#ff7363]" : "bg-paper hover:bg-sun-tint",
      ].join(" ")}
    >
      {icon && <Icon name={icon} size={16} />}
      {children}
    </button>
  );
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  // A long list (the cube sizes) breaks into rows where it does not fit, instead of running off a phone's screen.
  const many = options.length > 7;
  return (
    <div role="radiogroup" aria-label={label} className={`inline-flex items-center border-[2.5px] border-ink bg-paper p-[3px] ${many ? "flex-wrap rounded-[20px]" : "h-10 rounded-full"}`}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={[
              "rounded-full text-[0.9rem] font-bold whitespace-nowrap transition-colors",
              many ? "h-[29px]" : "h-full",
              options.length > 5 ? "px-2 sm:px-3" : "px-3",
              on ? "bg-ink text-paper" : "hover:bg-sun-tint",
            ].join(" ")}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
  format = (v) => String(v),
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
}) {
  const id = useId();
  return (
    <div className="flex min-w-[150px] flex-1 flex-col">
      <div className="flex items-baseline justify-between gap-3 text-[0.88rem]">
        <label htmlFor={id} className="font-bold">{label}</label>
        <output htmlFor={id} className="num text-[0.85rem] text-ink-soft">{format(value)}</output>
      </div>
      <input
        id={id}
        type="range"
        className="kit-range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

export function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="inline-flex h-10 items-center gap-2 rounded-full px-1 text-[0.92rem] font-bold whitespace-nowrap"
    >
      <span
        aria-hidden="true"
        className={[
          "relative h-6 w-10 rounded-full border-[2.5px] border-ink transition-colors",
          checked ? "bg-mint" : "bg-paper",
        ].join(" ")}
      >
        <span
          className={[
            "absolute top-1/2 size-3.5 -translate-y-1/2 rounded-full bg-ink transition-[left] duration-200 ease-out",
            checked ? "left-[18px]" : "left-[3px]",
          ].join(" ")}
        />
      </span>
      {label}
    </button>
  );
}

/** A live number with its trend. Digits are tabular so they never jitter. */
export function Readout({
  label,
  value,
  trend,
  goodWhen = "down",
}: {
  label: string;
  value: string;
  trend?: number;
  goodWhen?: "up" | "down";
}) {
  const dir = trend === undefined || Math.abs(trend) < 1e-9 ? "flat" : trend > 0 ? "up" : "down";
  const good = dir === "flat" ? null : dir === goodWhen;
  return (
    <div className="flex flex-col leading-tight">
      <span className="text-[0.78rem] font-bold text-ink-soft">{label}</span>
      <span className="num flex items-center gap-1 text-[1.02rem] font-medium">
        {value}
        {trend !== undefined && (
          <span
            className={good === null ? "text-ink-soft" : good ? "text-[#167a52]" : "text-[#c2321f]"}
            title={dir === "flat" ? "steady" : dir === "up" ? "rising" : "falling"}
          >
            <Icon name={dir} size={14} />
            <span className="sr-only">{dir === "flat" ? "steady" : dir === "up" ? "rising" : "falling"}</span>
          </span>
        )}
      </span>
    </div>
  );
}

/** Short state word ("Learning", "Converged", "Diverged") shown as a pill and announced. */
export function StatePill({ state, tone }: { state: string; tone: "idle" | "busy" | "good" | "bad" }) {
  const bg = { idle: "bg-paper", busy: "bg-sun", good: "bg-mint", bad: "bg-tomato" }[tone];
  return (
    <span className={`inline-flex h-7 items-center rounded-full border-[2.5px] border-ink px-2.5 text-[0.82rem] font-bold ${bg}`}>
      {state}
    </span>
  );
}
