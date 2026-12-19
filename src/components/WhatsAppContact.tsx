"use client";

import { contactMessage, defaultGreeting } from "@/lib/whatsapp/contact";

export function WhatsAppContact({ phone }: { phone: string }) {
  const digits = phone.replace(/[\s()+-]/g, "");
  const destination = "https://wa.me/" + (/^[1-9]\d{6,14}$/.test(digits) ? digits : "918109797367");
  const href = destination + "?text=" + encodeURIComponent(defaultGreeting);

  return (
    <a href={href} aria-label="Contact on WhatsApp" referrerPolicy="no-referrer"
      onClick={event => {
        // Keep native navigation and avoid leaving personal details in the link.
        const link = event.currentTarget;
        link.href = destination + "?text=" + encodeURIComponent(contactMessage(document));
        window.setTimeout(() => { link.href = href; }, 0);
      }}
      className="group fixed right-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-40 grid size-12 cursor-pointer place-items-center rounded-full bg-[#087c50] text-white shadow-lg ring-1 ring-white/40 hover:bg-[#06653f] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-800 sm:right-6 sm:bottom-6 sm:size-14 print:hidden">
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-7 shrink-0" fill="currentColor">
            <path fillRule="evenodd" d="M12 1a10.9 10.9 0 0 0-9.5 16.25L1 23l5.9-1.53A10.9 10.9 0 1 0 12 1Zm0 1.9a9 9 0 1 1-4.55 16.77l-.33-.19-3.46.9.9-3.36-.22-.36A9 9 0 0 1 12 2.9Z" />
            <path d="M8.4 6.85c.35 0 .55.08.7.45l1.06 2.5c.13.3.07.52-.12.77l-.8.98c-.15.18-.16.34-.04.56a8.5 8.5 0 0 0 3.98 3.42c.26.1.42.07.58-.13l1.07-1.3c.2-.26.4-.28.68-.17l2.33 1.12c.27.13.4.22.38.5-.06 1.7-1.5 2.73-3.12 2.57-3.69-.4-8.76-5.04-8.76-8.33 0-1.25.81-2.94 2.06-2.94Z" />
          </svg>
      <span aria-hidden="true" className="pointer-events-none invisible absolute right-full mr-3 w-max rounded-lg bg-[#173c2c] px-3 py-2 text-sm font-semibold text-white shadow-lg group-hover:visible group-focus-visible:visible">
        Contact on WhatsApp
      </span>
    </a>
  );
}
