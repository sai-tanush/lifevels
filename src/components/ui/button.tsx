import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex min-w-11 items-center justify-center gap-2 whitespace-nowrap rounded-md text-[13px] font-medium transition-colors duration-150 ease-out disabled:pointer-events-none disabled:opacity-50 [&_svg]:shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:min-w-0",
  {
    variants: {
      variant: {
        default: "bg-accent-solid text-on-accent hover:bg-accent-solid-hover",
        secondary: "bg-bg-muted text-text hover:bg-border",
        outline: "border border-border bg-bg text-text hover:bg-bg-subtle",
        ghost: "text-text hover:bg-bg-muted",
        destructive: "bg-danger text-on-danger hover:brightness-95",
        link: "h-auto p-0 text-accent-text underline-offset-4 hover:underline",
      },
      size: {
        sm: "h-11 px-3 lg:h-8",
        default: "h-11 px-3.5 lg:h-9",
        lg: "h-11 px-4",
        icon: "h-11 w-11 lg:h-8 lg:w-8",
        iconSm: "h-11 w-11 lg:h-7 lg:w-7",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export type ButtonProps = React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  };

function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}

export { Button, buttonVariants };
