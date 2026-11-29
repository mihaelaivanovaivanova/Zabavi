import { NextResponse, connection } from "next/server";
import { getShippingPrices } from "@/infrastructure/settings/shippingPricesService";
import { getCodFeeEur } from "@/infrastructure/settings/checkoutSettingsService";
import { checkoutFeatureFlags } from "@/config/site";

/** Public, read-only: admin-set shipping prices + COD fee, for the checkout summary sidebar. */
export async function GET() {
  await connection();
  const [shippingPrices, codFeeEur] = await Promise.all([
    getShippingPrices(),
    checkoutFeatureFlags.codFeeEnabled ? getCodFeeEur() : Promise.resolve(0),
  ]);
  return NextResponse.json({ shippingPrices, codFeeEur });
}
