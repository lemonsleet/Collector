import { Slot } from "@rn-primitives/slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, Text, type PressableProps } from "react-native";

import { cn } from "../../lib/utils";
import { useColors } from "../../useColors";

/**
 * reusables/shadcn-style button: `cva` owns the variant/size class matrix,
 * `Slot` provides `asChild`, `className` stays a NativeWind string.
 *
 * Every class below is taken from the SPEC §11.1 table, so this component is a
 * visual drop-in for the legacy `components/Button` (which stays in place for
 * the pages that were not part of the POC):
 *   primary   -> bg-accent / active:bg-accent-pressed / text-ink-inverse
 *   secondary -> border-line-strong / bg-surface / active:bg-sunken
 *   disabled  -> bg-sunken + text-ink-disabled (SPEC §2.3-4 triple encoding)
 *   size      -> min-h-touch (44) / lg min-h-12 (48, sheet-height buttons)
 */
const buttonVariants = cva("flex-row items-center justify-center rounded-md active:opacity-70", {
  variants: {
    variant: {
      primary: "bg-accent active:bg-accent-pressed",
      secondary: "border border-line-strong bg-surface active:bg-sunken",
      destructive: "bg-transparent active:bg-sunken",
      ghost: "bg-transparent active:bg-sunken",
      link: "bg-transparent",
    },
    size: {
      /** Inline text action: no box, no padding, 44 hit area via hitSlop. */
      none: "",
      sm: "min-h-touch px-3",
      md: "min-h-touch px-4",
      lg: "min-h-12 px-4",
    },
  },
  defaultVariants: { variant: "primary", size: "md" },
});

const buttonTextVariants = cva("text-label", {
  variants: {
    variant: {
      primary: "text-ink-inverse",
      secondary: "text-ink",
      destructive: "text-danger",
      ghost: "text-ink",
      link: "text-accent",
    },
  },
  defaultVariants: { variant: "primary" },
});

/** Disabled container per variant (SPEC §2.3-4: sunken + disabled ink + a11y state). */
const disabledContainer: Record<ButtonVariant, string> = {
  primary: "bg-sunken",
  secondary: "border-line bg-surface",
  destructive: "bg-transparent",
  ghost: "bg-transparent",
  link: "bg-transparent",
};

type ButtonVariant = NonNullable<VariantProps<typeof buttonVariants>["variant"]>;
type ButtonSize = NonNullable<VariantProps<typeof buttonVariants>["size"]>;

interface ButtonProps extends Omit<PressableProps, "children" | "disabled" | "style"> {
  readonly variant?: ButtonVariant;
  readonly size?: ButtonSize;
  /** Render the single child instead of a Pressable (shadcn `asChild`). */
  readonly asChild?: boolean;
  readonly loading?: boolean;
  readonly disabled?: boolean;
  readonly className?: string;
  readonly textClassName?: string;
  readonly leftIcon?: ReactNode;
  readonly children?: ReactNode;
}

export function Button({
  variant = "primary",
  size = "md",
  asChild = false,
  loading = false,
  disabled = false,
  className,
  textClassName,
  leftIcon,
  children,
  accessibilityState,
  ...rest
}: ButtonProps) {
  const colors = useColors();
  const isDisabled = disabled || loading;
  const containerClass = cn(
    buttonVariants({ variant, size }),
    isDisabled ? disabledContainer[variant] : undefined,
    className,
  );

  if (asChild) {
    return (
      <Slot {...rest} className={containerClass}>
        {children}
      </Slot>
    );
  }

  return (
    <Pressable
      {...rest}
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading, ...accessibilityState }}
      disabled={isDisabled}
      className={containerClass}
    >
      {loading ? (
        <ActivityIndicator size="small" color={variant === "primary" ? colors.inkInverse : colors.ink} />
      ) : (
        leftIcon
      )}
      <Text
        className={cn(
          buttonTextVariants({ variant }),
          isDisabled && "text-ink-disabled",
          loading && "ml-2",
          textClassName,
        )}
      >
        {children}
      </Text>
    </Pressable>
  );
}

export { buttonTextVariants, buttonVariants };
export type { ButtonProps };
