"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { formatMoney } from "@/domain/money";
import type { ShopProfile } from "@/domain/shop";
import { formatDay, formatTime, formatWhen } from "@/domain/time";

const ShopContext = createContext<ShopProfile | null>(null);

export function ShopProvider({ shop, children }: { shop: ShopProfile; children: ReactNode }) {
  return <ShopContext value={shop}>{children}</ShopContext>;
}

/** The shop's profile, and its way of writing money and time. A colleague in another country sees the shop's clock too. */
export function useShop() {
  const shop = useContext(ShopContext);
  if (!shop) throw new Error("useShop needs a ShopProvider");
  return useMemo(() => {
    const { currency, timeZone } = shop;
    return {
      shop,
      money: (amount: number) => formatMoney(amount, currency),
      time: (at: string) => formatTime(new Date(at), timeZone),
      day: (at: string) => formatDay(new Date(at), timeZone),
      when: (at: string, now: string) => formatWhen(new Date(at), new Date(now), timeZone),
    };
  }, [shop]);
}
