"use client";

import { useState, type ReactNode } from "react";
import * as Select from "@radix-ui/react-select";
import { Check, ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/components/i18n/language-provider";

export interface SelectOption {
  value: string;
  label: string;
  description?: string;
  dotColor?: string;
  icon?: ReactNode;
  disabled?: boolean;
}

export interface CustomSelectProps {
  label?: string;
  value: string;
  onValueChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  error?: string;
  hint?: string;
  variant?: "floating" | "compact";
  className?: string;
  containerClassName?: string;
  labelBgClassName?: string;
  "aria-label"?: string;
}

const EMPTY_SENTINEL = "__fleetpulse_empty__";

/**
 * Reusable Radix UI Select with sharp styling, smooth popover animation,
 * and floating-in-border label support.
 */
export function CustomSelect({
  label,
  value,
  onValueChange,
  options,
  placeholder,
  required,
  disabled,
  error,
  hint,
  variant = "floating",
  className,
  containerClassName,
  labelBgClassName = "bg-surface",
  "aria-label": ariaLabel,
}: CustomSelectProps) {
  const [open, setOpen] = useState(false);
  const t = useT();

  const normalizedValue = value === "" ? EMPTY_SENTINEL : value;
  const hasEmptyOption = options.some((opt) => opt.value === "");
  const selectedOption = options.find((opt) => opt.value === value);
  const hasSelectedValue =
    variant === "floating"
      ? value !== "" || Boolean(selectedOption && hasEmptyOption)
      : Boolean(selectedOption);

  // Label always sits on the border so the light-grey "Select …" hint stays visible until a choice is made.
  const hintText = placeholder ?? (label ? t("Select {field}", { field: label.replace(/\s*\(.*\)$/, "").toLowerCase() }) : t("Select an option"));
  const floated = open || hasSelectedValue || Boolean(label);

  return (
    <div className={cn("w-full", containerClassName)}>
      <div className="relative">
        <Select.Root
          value={
            value === "" && !hasEmptyOption ? undefined : normalizedValue
          }
          onValueChange={(next) =>
            onValueChange(next === EMPTY_SENTINEL ? "" : next)
          }
          open={open}
          onOpenChange={setOpen}
          disabled={disabled}
          required={required}
        >
          <Select.Trigger
            aria-label={ariaLabel ?? label}
            className={cn(
              "group flex w-full items-center justify-between gap-2 text-start outline-none transition-all duration-200 ease-out",
              variant === "floating"
                ? cn(
                    "h-12 rounded-[10px] border-[1.5px] bg-surface px-3.5 text-sm font-semibold text-(--fp-tx-102d27)",
                    "border-(--fp-ln-d3e2dc) hover:border-(--fp-ln-9ebdb2)",
                    "data-[state=open]:border-(--fp-ln-0f5448) data-[state=open]:ring-4 data-[state=open]:ring-(--fp-ln-0f5448)/10",
                    "focus-visible:border-(--fp-ln-0f5448) focus-visible:ring-4 focus-visible:ring-(--fp-ln-0f5448)/10",
                    error &&
                      "border-rose-400 data-[state=open]:border-rose-500 data-[state=open]:ring-rose-500/15",
                  )
                : cn(
                    "h-10 rounded-xl border border-(--fp-ln-dce8e3) bg-surface px-3 text-xs font-semibold text-(--fp-tx-45665d)",
                    "hover:border-(--fp-ln-9ebdb2) hover:bg-(--fp-bg-f8fbfa)",
                    "data-[state=open]:border-(--fp-ln-0f5448) data-[state=open]:ring-4 data-[state=open]:ring-(--fp-ln-0f5448)/10",
                  ),
              "disabled:cursor-not-allowed disabled:bg-(--fp-bg-f4f8f6) disabled:opacity-65",
              className,
            )}
          >
            <span className="flex min-w-0 flex-1 items-center gap-2 truncate">
              {selectedOption?.dotColor && (
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{ backgroundColor: selectedOption.dotColor }}
                />
              )}
              {selectedOption?.icon && (
                <span className="shrink-0 text-(--fp-tx-0f5448)">
                  {selectedOption.icon}
                </span>
              )}
              <span
                className={cn(
                  "truncate",
                  !selectedOption && variant === "floating" && !floated
                    ? "text-transparent"
                    : !selectedOption
                      ? "font-medium text-(--fp-tx-a9bbb5)"
                      : "text-(--fp-tx-102d27)",
                )}
              >
                <Select.Value placeholder={hintText} />
              </span>
            </span>

            <Select.Icon asChild>
              <ChevronDown
                size={variant === "compact" ? 14 : 16}
                className={cn(
                  "shrink-0 text-(--fp-tx-6f8a82) transition-transform duration-200 ease-out",
                  "group-data-[state=open]:rotate-180 group-data-[state=open]:text-(--fp-tx-0f5448)",
                )}
              />
            </Select.Icon>
          </Select.Trigger>

          {variant === "floating" && label && (
            <span
              className={cn(
                "pointer-events-none absolute start-3 origin-left select-none transition-all duration-200 ease-out rtl:origin-right",
                floated
                  ? cn(
                      "top-0 -translate-y-1/2 rounded px-1.5 text-[11px] font-semibold tracking-[0.02em]",
                      labelBgClassName,
                      error
                        ? "text-rose-600"
                        : open
                          ? "text-(--fp-tx-0f5448)"
                          : "text-(--fp-tx-4a6d64)",
                    )
                  : "top-1/2 -translate-y-1/2 bg-transparent px-0.5 text-[13.5px] font-semibold text-(--fp-tx-6f8a82)",
              )}
            >
              {label}
              {required && (
                <span className="ms-0.5 text-(--fp-tx-ef6c3b)" aria-hidden="true">
                  *
                </span>
              )}
            </span>
          )}

          <Select.Portal>
            <Select.Content
              position="popper"
              sideOffset={6}
              align="start"
              className={cn(
                "radix-select-content z-[1200] max-h-72 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-xl border border-(--fp-ln-d3e2dc) bg-surface p-1.5",
                "shadow-[0_18px_48px_rgba(9,63,54,0.16),0_4px_12px_rgba(9,63,54,0.06)]",
              )}
            >
              <Select.ScrollUpButton className="flex h-6 cursor-default items-center justify-center text-(--fp-tx-6f8a82)">
                <ChevronUp size={14} />
              </Select.ScrollUpButton>

              <Select.Viewport className="space-y-0.5">
                {options.map((option) => {
                  const itemValue =
                    option.value === "" ? EMPTY_SENTINEL : option.value;
                  return (
                    <Select.Item
                      key={itemValue}
                      value={itemValue}
                      disabled={option.disabled}
                      className={cn(
                        "relative flex cursor-pointer select-none items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold text-(--fp-tx-23483f) outline-none transition-colors duration-150",
                        "data-[highlighted]:bg-(--fp-bg-edf7f4) data-[highlighted]:text-(--fp-tx-0f5448)",
                        "data-[state=checked]:bg-(--fp-bg-e4f3ee) data-[state=checked]:font-bold data-[state=checked]:text-(--fp-tx-0f5448)",
                        "data-[disabled]:pointer-events-none data-[disabled]:opacity-45",
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        {option.dotColor && (
                          <span
                            className="size-2 shrink-0 rounded-full"
                            style={{ backgroundColor: option.dotColor }}
                          />
                        )}
                        {option.icon && (
                          <span className="shrink-0">{option.icon}</span>
                        )}
                        <span className="min-w-0">
                          <Select.ItemText>{option.label}</Select.ItemText>
                          {option.description && (
                            <span className="block text-[11px] font-medium text-(--fp-tx-789088)">
                              {option.description}
                            </span>
                          )}
                        </span>
                      </span>

                      <Select.ItemIndicator className="shrink-0 text-(--fp-tx-0f5448)">
                        <Check size={15} strokeWidth={2.75} />
                      </Select.ItemIndicator>
                    </Select.Item>
                  );
                })}
              </Select.Viewport>

              <Select.ScrollDownButton className="flex h-6 cursor-default items-center justify-center text-(--fp-tx-6f8a82)">
                <ChevronDown size={14} />
              </Select.ScrollDownButton>
            </Select.Content>
          </Select.Portal>
        </Select.Root>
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
}
