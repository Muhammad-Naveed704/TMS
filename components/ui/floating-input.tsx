"use client";

import {
  forwardRef,
  useId,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
} from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/components/i18n/language-provider";
import { SingleDatePicker } from "./single-date-picker";

export interface FloatingInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "placeholder"> {
  label: string;
  placeholder?: string;
  hint?: string;
  error?: string;
  leftIcon?: ReactNode;
  rightSlot?: ReactNode;
  containerClassName?: string;
  labelBgClassName?: string;
}

/**
 * Reusable sharp, animated floating-label input.
 * Label sits inside the field and smoothly animates into the top border on focus or when populated.
 */
export const FloatingInput = forwardRef<HTMLInputElement, FloatingInputProps>(
  function FloatingInput(
    {
      label,
      id,
      type = "text",
      value,
      defaultValue,
      className,
      containerClassName,
      labelBgClassName = "bg-surface",
      leftIcon,
      rightSlot,
      hint,
      error,
      disabled,
      onFocus,
      onBlur,
      onWheel,
      placeholder,
      ...props
    },
    ref,
  ) {
    const generatedId = useId();
    const inputId = id ?? generatedId;
    const [focused, setFocused] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const t = useT();
    if (type === "date" || type === "datetime-local") {
      return <SingleDatePicker ref={ref} label={label} id={id} type={type} value={value} defaultValue={defaultValue}
        className={className} containerClassName={containerClassName} labelBgClassName={labelBgClassName}
        hint={hint} error={error} disabled={disabled} onFocus={onFocus} onBlur={onBlur}
        placeholder={placeholder} rightSlot={rightSlot} leftIcon={leftIcon} {...props} />;
    }
    // Every field shows a light-grey hint; fall back to one built from the label.
    const hintText = placeholder ?? t("Enter {field}", { field: label.replace(/\s*\(.*\)$/, "").toLowerCase() });

    const isPassword = type === "password";
    const resolvedType = isPassword && showPassword ? "text" : type;

    // Time and color inputs render native browser text, so keep their label floated.
    const alwaysFloat =
      type === "time" ||
      type === "month" ||
      type === "color";

    const hasValue =
      value !== undefined
        ? String(value).length > 0
        : defaultValue !== undefined
          ? String(defaultValue).length > 0
          : false;

    const floated = focused || hasValue || alwaysFloat || Boolean(hintText);

    return (
      <div className={cn("w-full", containerClassName)}>
        <div className="relative">
          {leftIcon && (
            <span
              className={cn(
                "pointer-events-none absolute start-3.5 top-1/2 z-10 -translate-y-1/2 transition-colors duration-200",
                focused ? "text-(--fp-tx-0f5448)" : "text-(--fp-tx-7d978f)",
              )}
            >
              {leftIcon}
            </span>
          )}

          <input
            ref={ref}
            id={inputId}
            type={resolvedType}
            value={value}
            defaultValue={defaultValue}
            disabled={disabled}
            placeholder={hintText}
            onFocus={(e) => {
              setFocused(true);
              onFocus?.(e);
            }}
            onBlur={(e) => {
              setFocused(false);
              onBlur?.(e);
            }}
            onWheel={(e) => {
              if (type === "number" && document.activeElement === e.currentTarget) e.currentTarget.blur();
              onWheel?.(e);
            }}
            className={cn(
              "placeholder:font-medium placeholder:text-(--fp-tx-a9bbb5)",
              "peer h-12 w-full rounded-[10px] border-[1.5px] bg-surface px-3.5 text-sm font-semibold text-(--fp-tx-102d27) outline-none transition-all duration-200 ease-out",
              "border-(--fp-ln-d3e2dc) hover:border-(--fp-ln-9ebdb2)",
              "focus:border-(--fp-ln-0f5448) focus:ring-4 focus:ring-(--fp-ln-0f5448)/10",
              "disabled:cursor-not-allowed disabled:bg-(--fp-bg-f4f8f6) disabled:text-(--fp-tx-789088) disabled:opacity-75",
              error &&
                "border-rose-400 focus:border-rose-500 focus:ring-rose-500/15",
              leftIcon && "ps-10",
              (isPassword || rightSlot) && "pe-11",
              type === "color" && "cursor-pointer p-1.5",
              className,
            )}
            {...props}
          />

          <label
            htmlFor={inputId}
            className={cn(
              "pointer-events-none absolute origin-left select-none transition-all duration-200 ease-out rtl:origin-right",
              leftIcon && !floated ? "start-10" : "start-3",
              floated
                ? cn(
                    "top-0 -translate-y-1/2 rounded px-1.5 text-[11px] font-semibold tracking-[0.02em]",
                    labelBgClassName,
                    error
                      ? "text-rose-600"
                      : focused
                        ? "text-(--fp-tx-0f5448)"
                        : "text-(--fp-tx-4a6d64)",
                  )
                : "top-1/2 -translate-y-1/2 bg-transparent px-0.5 text-[13.5px] font-semibold text-(--fp-tx-6f8a82)",
              // CSS peer fallback for uncontrolled inputs
              "peer-focus:start-3 peer-focus:top-0 peer-focus:-translate-y-1/2 peer-focus:rounded peer-focus:px-1.5 peer-focus:text-[11px] peer-focus:font-semibold peer-focus:text-(--fp-tx-0f5448)",
              "peer-[:not(:placeholder-shown)]:start-3 peer-[:not(:placeholder-shown)]:top-0 peer-[:not(:placeholder-shown)]:-translate-y-1/2 peer-[:not(:placeholder-shown)]:rounded peer-[:not(:placeholder-shown)]:px-1.5 peer-[:not(:placeholder-shown)]:text-[11px] peer-[:not(:placeholder-shown)]:font-semibold",
              floated || "peer-focus:bg-surface peer-[:not(:placeholder-shown)]:bg-surface",
            )}
          >
            {label}
            {props.required && (
              <span className="ms-0.5 text-(--fp-tx-ef6c3b)" aria-hidden="true">
                *
              </span>
            )}
          </label>

          {isPassword && (
            <button
              type="button"
              tabIndex={-1}
              aria-label={showPassword ? t("Hide password") : t("Show password")}
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute end-3 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-(--fp-tx-789088) transition hover:bg-(--fp-bg-edf7f4) hover:text-(--fp-tx-0f5448)"
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          )}

          {!isPassword && rightSlot && (
            <div className="absolute end-3 top-1/2 -translate-y-1/2">
              {rightSlot}
            </div>
          )}
        </div>

        {(error || hint) && (
          <p
            className={cn(
              "mt-1.5 px-1 text-[11.5px] font-semibold",
              error ? "text-rose-600" : "text-(--fp-tx-789088)",
            )}
          >
            {error ?? hint}
          </p>
        )}
      </div>
    );
  },
);

export interface FloatingTextareaProps
  extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "placeholder"> {
  label: string;
  placeholder?: string;
  hint?: string;
  error?: string;
  containerClassName?: string;
  labelBgClassName?: string;
}

export const FloatingTextarea = forwardRef<
  HTMLTextAreaElement,
  FloatingTextareaProps
>(function FloatingTextarea(
  {
    label,
    id,
    value,
    defaultValue,
    className,
    containerClassName,
    labelBgClassName = "bg-surface",
    hint,
    error,
    disabled,
    onFocus,
    onBlur,
    placeholder,
    ...props
  },
  ref,
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const [focused, setFocused] = useState(false);
  const t = useT();
  const hintText = placeholder ?? t("Enter {field}", { field: label.toLowerCase() });

  const hasValue =
    value !== undefined
      ? String(value).length > 0
      : defaultValue !== undefined
        ? String(defaultValue).length > 0
        : false;

  const floated = focused || hasValue || Boolean(hintText);

  return (
    <div className={cn("w-full", containerClassName)}>
      <div className="relative">
        <textarea
          ref={ref}
          id={inputId}
          value={value}
          defaultValue={defaultValue}
          disabled={disabled}
          placeholder={hintText}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          className={cn(
            "placeholder:font-medium placeholder:text-(--fp-tx-a9bbb5)",
            "peer min-h-[96px] w-full resize-y rounded-[10px] border-[1.5px] bg-surface px-3.5 py-3 text-sm font-semibold text-(--fp-tx-102d27) outline-none transition-all duration-200 ease-out",
            "border-(--fp-ln-d3e2dc) hover:border-(--fp-ln-9ebdb2)",
            "focus:border-(--fp-ln-0f5448) focus:ring-4 focus:ring-(--fp-ln-0f5448)/10",
            "disabled:cursor-not-allowed disabled:bg-(--fp-bg-f4f8f6) disabled:text-(--fp-tx-789088) disabled:opacity-75",
            error &&
              "border-rose-400 focus:border-rose-500 focus:ring-rose-500/15",
            className,
          )}
          {...props}
        />

        <label
          htmlFor={inputId}
          className={cn(
            "pointer-events-none absolute start-3 origin-left select-none transition-all duration-200 ease-out rtl:origin-right",
            floated
              ? cn(
                  "top-0 -translate-y-1/2 rounded px-1.5 text-[11px] font-semibold tracking-[0.02em]",
                  labelBgClassName,
                  error
                    ? "text-rose-600"
                    : focused
                      ? "text-(--fp-tx-0f5448)"
                      : "text-(--fp-tx-4a6d64)",
                )
              : "top-3.5 bg-transparent px-0.5 text-[13.5px] font-semibold text-(--fp-tx-6f8a82)",
            "peer-focus:top-0 peer-focus:-translate-y-1/2 peer-focus:rounded peer-focus:bg-surface peer-focus:px-1.5 peer-focus:text-[11px] peer-focus:font-semibold peer-focus:text-(--fp-tx-0f5448)",
            "peer-[:not(:placeholder-shown)]:top-0 peer-[:not(:placeholder-shown)]:-translate-y-1/2 peer-[:not(:placeholder-shown)]:rounded peer-[:not(:placeholder-shown)]:bg-surface peer-[:not(:placeholder-shown)]:px-1.5 peer-[:not(:placeholder-shown)]:text-[11px] peer-[:not(:placeholder-shown)]:font-semibold",
          )}
        >
          {label}
          {props.required && (
            <span className="ms-0.5 text-(--fp-tx-ef6c3b)" aria-hidden="true">
              *
            </span>
          )}
        </label>
      </div>

      {(error || hint) && (
        <p
          className={cn(
            "mt-1.5 px-1 text-[11.5px] font-semibold",
            error ? "text-rose-600" : "text-(--fp-tx-789088)",
          )}
        >
          {error ?? hint}
        </p>
      )}
    </div>
  );
});
