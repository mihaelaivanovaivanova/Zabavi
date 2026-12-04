"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { DiscountCode, DiscountCodeDraft } from "@/domain/discountCode/types";
import { isDiscountCodeRedeemable } from "@/domain/discountCode/types";
import { Button } from "@/components/ui/Button";
import { InputField } from "@/components/ui/Field";

const EMPTY_FORM: DiscountCodeDraft = {
  code: "",
  discountPercent: 10,
  maxUses: 100,
  startsAt: null,
  expiresAt: null,
  isActive: true,
};

function toDraft(discountCode: DiscountCode): DiscountCodeDraft {
  return {
    code: discountCode.code,
    discountPercent: discountCode.discountPercent,
    maxUses: discountCode.maxUses,
    startsAt: discountCode.startsAt,
    expiresAt: discountCode.expiresAt,
    isActive: discountCode.isActive,
  };
}

export function DiscountCodesTable({ initialDiscountCodes }: { initialDiscountCodes: DiscountCode[] }) {
  const router = useRouter();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<DiscountCodeDraft>(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  function openCreate() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFieldErrors({});
    setFormError(null);
    setShowForm(true);
  }

  function openEdit(discountCode: DiscountCode) {
    setEditingId(discountCode.id);
    setForm(toDraft(discountCode));
    setFieldErrors({});
    setFormError(null);
    setShowForm(true);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setIsSubmitting(true);
    setFieldErrors({});
    setFormError(null);

    const url = editingId ? `/api/admin/discount-codes/${editingId}` : "/api/admin/discount-codes";
    const response = await fetch(url, {
      method: editingId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const data = await response.json();

    if (!response.ok) {
      setFieldErrors(data.issues?.fieldErrors ?? {});
      setFormError(data.error ?? "Записът се провали.");
      setIsSubmitting(false);
      return;
    }

    setIsSubmitting(false);
    setShowForm(false);
    router.refresh();
  }

  async function handleDelete(id: string) {
    if (!window.confirm("Да изтрия ли този промо код? Поръчките, които вече са го ползвали, пазят собствен запис за него.")) {
      return;
    }
    setPendingDeleteId(id);
    await fetch(`/api/admin/discount-codes/${id}`, { method: "DELETE" });
    setPendingDeleteId(null);
    router.refresh();
  }

  return (
    <div className="mt-6">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-ink-900">Промо кодове</h2>
        <Button type="button" onClick={openCreate}>
          Нов код
        </Button>
      </div>

      {showForm ? (
        <form
          onSubmit={handleSubmit}
          className="mt-4 space-y-4 rounded-2xl border border-lavender-200 bg-paper-50 p-6"
        >
          <h3 className="font-semibold text-ink-900">{editingId ? "Редакция на код" : "Нов код"}</h3>

          <InputField
            label="Код"
            value={form.code}
            onChange={(e) => setForm({ ...form, code: e.target.value })}
            error={fieldErrors.code?.[0]}
            required
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <InputField
              label="Отстъпка (%)"
              type="number"
              min={0.01}
              max={100}
              step="0.01"
              value={form.discountPercent}
              onChange={(e) => setForm({ ...form, discountPercent: Number(e.target.value) })}
              error={fieldErrors.discountPercent?.[0]}
              required
            />
            <InputField
              label="Макс. брой използвания"
              type="number"
              min={1}
              step="1"
              value={form.maxUses}
              onChange={(e) => setForm({ ...form, maxUses: Number(e.target.value) })}
              error={fieldErrors.maxUses?.[0]}
              required
            />
          </div>
          <p className="-mt-2 text-xs text-ink-700">Максималният брой използвания е общо за всички клиенти, не на клиент.</p>

          <div className="grid gap-4 sm:grid-cols-2">
            <InputField
              label="Начална дата (по избор)"
              type="date"
              value={form.startsAt ?? ""}
              onChange={(e) => setForm({ ...form, startsAt: e.target.value || null })}
              error={fieldErrors.startsAt?.[0]}
            />
            <InputField
              label="Крайна дата (по избор)"
              type="date"
              value={form.expiresAt ?? ""}
              onChange={(e) => setForm({ ...form, expiresAt: e.target.value || null })}
              error={fieldErrors.expiresAt?.[0]}
            />
          </div>

          <label className="flex items-center gap-2 text-sm text-ink-800">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
            />
            Активен
          </label>

          {formError ? (
            <p role="alert" className="text-sm text-burgundy-600">
              {formError}
            </p>
          ) : null}

          <div className="flex gap-2">
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Запазване…" : "Запази"}
            </Button>
            <Button type="button" variant="secondary" onClick={() => setShowForm(false)}>
              Отказ
            </Button>
          </div>
        </form>
      ) : null}

      <div className="mt-4 overflow-x-auto rounded-2xl border border-lavender-200 bg-paper-50">
        <table className="w-full text-left text-sm">
          <thead className="bg-lavender-50 text-ink-800">
            <tr>
              <th className="px-4 py-3">Код</th>
              <th className="px-4 py-3">Отстъпка</th>
              <th className="px-4 py-3">Период</th>
              <th className="px-4 py-3">Използвания</th>
              <th className="px-4 py-3">Статус</th>
              <th className="px-4 py-3">Действия</th>
            </tr>
          </thead>
          <tbody>
            {initialDiscountCodes.map((discountCode) => {
              const redeemable = isDiscountCodeRedeemable(discountCode);
              return (
                <tr key={discountCode.id} className="border-t border-lavender-200 align-top">
                  <td className="px-4 py-3 font-mono font-medium text-ink-900">{discountCode.code}</td>
                  <td className="px-4 py-3 text-ink-700">{discountCode.discountPercent}%</td>
                  <td className="px-4 py-3 text-ink-700">
                    {discountCode.startsAt ?? "Без начало"} – {discountCode.expiresAt ?? "Без край"}
                  </td>
                  <td className="px-4 py-3 text-ink-700">
                    {discountCode.usedCount} / {discountCode.maxUses}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2 py-1 text-xs font-semibold ${
                        redeemable ? "bg-sage-100 text-sage-700" : "bg-lavender-100 text-ink-700"
                      }`}
                    >
                      {redeemable ? "Активен сега" : discountCode.isActive ? "Извън период/изчерпан" : "Изключен"}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" variant="secondary" onClick={() => openEdit(discountCode)}>
                        Редактирай
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={pendingDeleteId === discountCode.id}
                        onClick={() => handleDelete(discountCode.id)}
                      >
                        Изтрий
                      </Button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {initialDiscountCodes.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-ink-700">
                  Няма създадени промо кодове.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
