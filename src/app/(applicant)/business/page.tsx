import Link from "next/link";

import { createSampleBusinessAction } from "@/app/(applicant)/business/actions";
import { T } from "@/components/language/LanguageProvider";
import { CreateBusinessForm } from "@/components/business/CreateBusinessForm";
import { requireApplicant } from "@/lib/auth/guards";
import { SYNTHETIC_SHOPS } from "@/lib/cashflow/synthetic";
import { prisma } from "@/lib/prisma";

const notices: Record<string, string> = {
  deleted: "The business and all its data were deleted.",
  "sample-unavailable": "Sample shops are limited. Wait a while, or delete a business and try again.",
};

export default async function BusinessListPage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const user = await requireApplicant();
  const { notice } = await searchParams;
  const businesses = await prisma.business.findMany({
    where: { ownerId: user.id },
    orderBy: { createdAt: "desc" },
    select: { id: true, name: true, tradeType: true, _count: { select: { transactions: true } } },
  });

  return (
    <div className="relative z-10 mx-auto max-w-4xl space-y-10 px-4 py-8">
      <header>
        <h1 className="font-serif text-3xl font-semibold"><T>Cash flow</T></h1>
        <p className="mt-2 max-w-2xl text-sm text-[#191917]/80">
          <T>Add your shop&apos;s bank or UPI statement. Arth works out what your shop can comfortably repay and prepares a clear file for your lender. You decide what to share, and with whom.</T>
        </p>
      </header>

      {notice && notices[notice] ? <p role="status" className="rounded-md bg-[#1E3A2B]/10 px-3 py-2 text-sm"><T>{notices[notice]}</T></p> : null}

      <section aria-labelledby="mine">
        <h2 id="mine" className="text-lg font-semibold"><T>Your businesses</T></h2>
        {businesses.length ? (
          <ul className="mt-3 divide-y divide-[#191917]/10 rounded-lg border border-[#191917]/15 bg-white/80">
            {businesses.map((b) => (
              <li key={b.id}>
                <Link href={`/business/${b.id}`} className="flex items-center justify-between px-4 py-3 hover:bg-[#F7F3E9]">
                  <span><span className="font-medium">{b.name}</span> <span className="text-sm text-[#191917]/70">· {b.tradeType}</span></span>
                  <span className="text-xs text-[#191917]/70"><T>{`${b._count.transactions} transactions`}</T></span>
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className="mt-2 text-sm text-[#191917]/70"><T>None yet.</T></p>}
      </section>

      <section aria-labelledby="new">
        <h2 id="new" className="text-lg font-semibold"><T>Add a business</T></h2>
        <div className="mt-3 rounded-lg border border-[#191917]/15 bg-white/80 p-4"><CreateBusinessForm /></div>
      </section>

      <section aria-labelledby="sample">
        <h2 id="sample" className="text-lg font-semibold"><T>Try a sample shop</T></h2>
        <p className="mt-1 text-sm text-[#191917]/80"><T>Made-up shops with six months of invented statements. No real person or account. Good for a first look.</T></p>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {SYNTHETIC_SHOPS.map((shop) => (
            <form key={shop.id} action={createSampleBusinessAction} className="rounded-lg border border-[#191917]/15 bg-white/80 p-4">
              <input type="hidden" name="shopId" value={shop.id} />
              <p className="font-medium">{shop.name}</p>
              <p className="text-xs text-[#191917]/70">{shop.trade}</p>
              <button type="submit" className="mt-3 rounded-md border border-[#1E3A2B] px-3 py-1.5 text-sm font-semibold text-[#1E3A2B] hover:bg-[#1E3A2B]/5"><T>Load sample</T></button>
            </form>
          ))}
        </div>
      </section>
    </div>
  );
}
