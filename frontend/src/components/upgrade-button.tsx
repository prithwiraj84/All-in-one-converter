"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Button, type ButtonProps } from "@/components/ui/button";
import { useUser } from "@/hooks/use-user";
import { CheckoutDialog } from "@/components/checkout/checkout-dialog";

interface UpgradeButtonProps extends Omit<ButtonProps, "onClick" | "asChild"> {
  /** Plan to buy or renew (a key from Admin Panel → Plans). */
  plan: string;
}

/** Opens the checkout summary (price, coupon, total) for `plan`; signed-out
 *  visitors are sent to sign in first. */
export function UpgradeButton({ plan, children, disabled, ...props }: UpgradeButtonProps) {
  const { user, loading } = useUser();
  const router = useRouter();
  const [open, setOpen] = React.useState(false);

  function onClick() {
    if (!user) {
      router.push(`/login?redirectedFrom=${encodeURIComponent(window.location.pathname)}`);
      return;
    }
    setOpen(true);
  }

  return (
    <>
      <Button type="button" onClick={onClick} disabled={disabled || loading} {...props}>
        {children}
      </Button>
      {user && <CheckoutDialog plan={plan} open={open} onOpenChange={setOpen} />}
    </>
  );
}
