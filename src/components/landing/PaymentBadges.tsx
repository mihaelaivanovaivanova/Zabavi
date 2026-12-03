export function PaymentBadges() {
  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      {/* width/height below match each SVG's own aspect ratio at its rendered height — the "h-N w-auto" Tailwind classes still control the actual displayed size; these just reserve the right box before the file loads, instead of nothing. */}
      {/* eslint-disable-next-line @next/next/no-img-element -- static brand SVG, rendered as a crisp vector, not an optimized raster */}
      <img src="/icons/payments/apple-pay.svg" alt="Apple Pay" width={62} height={40} className="h-10 w-auto" />
      {/* eslint-disable-next-line @next/next/no-img-element -- static brand SVG, rendered as a crisp vector, not an optimized raster */}
      <img src="/icons/payments/google-pay.svg" alt="Google Pay" width={71} height={40} className="h-10 w-auto" />
      <div className="flex h-10 items-center justify-center rounded-lg border border-lavender-200 bg-paper-50 px-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- static brand SVG, rendered as a crisp vector, not an optimized raster */}
        <img src="/icons/payments/visa.svg" alt="Visa" width={42} height={16} className="h-4 w-auto" />
      </div>
      <div className="flex h-10 items-center justify-center rounded-lg border border-lavender-200 bg-paper-50 px-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- static brand SVG, rendered as a crisp vector, not an optimized raster */}
        <img src="/icons/payments/mastercard.svg" alt="Mastercard" width={31} height={24} className="h-6 w-auto" />
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element -- static brand SVG, rendered as a crisp vector, not an optimized raster */}
      <img src="/icons/payments/amex.svg" alt="American Express" width={40} height={40} className="h-10 w-auto rounded-lg" />
    </div>
  );
}
