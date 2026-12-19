"use client";

import { useActionState } from "react";

import { T, useTranslate } from "@/components/language/LanguageProvider";
import { createBusinessAction, type BusinessFormState } from "@/app/(applicant)/business/actions";

const input = "mt-1 w-full rounded-md border border-[#191917]/20 bg-white px-3 py-2 text-sm focus:border-[#1E3A2B] focus:outline-none focus:ring-2 focus:ring-[#1E3A2B]/20";

export function CreateBusinessForm() {
  const [state, action, pending] = useActionState<BusinessFormState, FormData>(createBusinessAction, {});
  const t = useTranslate();
  return (
    <form data-whatsapp="" action={action} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-medium">
          <T>Shop or business name</T>
          <input name="name" required minLength={2} maxLength={80} className={input} autoComplete="off" />
        </label>
        <label className="text-sm font-medium">
          <T>What do you sell or do?</T>
          <input name="tradeType" required minLength={2} maxLength={60} placeholder="Groceries, tailoring, tea stall" className={input} autoComplete="off" />
        </label>
        <label className="text-sm font-medium">
          <T>City or town (optional)</T>
          <input name="city" maxLength={60} className={input} autoComplete="off" />
        </label>
        <label className="text-sm font-medium">
          <T>State (optional)</T>
          <input name="state" maxLength={60} className={input} autoComplete="off" />
        </label>
      </div>
      {state.error ? <p role="alert" className="text-sm text-[#9B2C1F]">{t(state.error)}</p> : null}
      <button type="submit" disabled={pending} className="rounded-md bg-[#1E3A2B] px-4 py-2 text-sm font-semibold text-white hover:bg-[#16301f] disabled:opacity-60">
        {pending ? <T>Creating…</T> : <T>Create business</T>}
      </button>
    </form>
  );
}
