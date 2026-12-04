import { Suspense } from "react";
import { connection } from "next/server";
import { discountCodeRepository } from "@/infrastructure/repositories/discountCodeRepository";
import { DiscountCodesTable } from "@/components/admin/DiscountCodesTable";

export default function AdminDiscountCodesPage() {
  return (
    <div>
      <h1 className="text-2xl font-semibold text-ink-900">Промо кодове</h1>
      <p className="mt-2 text-sm text-ink-700">
        Код, който клиент въвежда на чекаута за процентна отстъпка от междинната сума (преди доставка и наложен
        платеж). Всеки код може да бъде ползван най-много зададения брой пъти — общо за всички клиенти.
      </p>

      <Suspense fallback={<p className="mt-8 text-ink-700">Зареждане…</p>}>
        <DiscountCodesSection />
      </Suspense>
    </div>
  );
}

async function DiscountCodesSection() {
  // In-memory repo read has no request-time signal of its own — opt out of
  // the static shell so this never serves a frozen build-time snapshot.
  await connection();
  const discountCodes = await discountCodeRepository.findAll();
  return <DiscountCodesTable initialDiscountCodes={discountCodes} />;
}
