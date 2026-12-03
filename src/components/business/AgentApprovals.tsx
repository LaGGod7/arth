import type { StoredAction } from "@/lib/agent/service";

const card = "rounded-lg border border-[#191917]/15 bg-white/80 p-4";

const kindTitle = {
  STATEMENT_STALE: "Your statement is out of date",
  STATEMENT_SHORT: "More months would help",
  CONSENT_EXPIRING: "A permission is about to end",
} as const;

const failureText: Record<string, string> = {
  "no-phone": "There is no phone number on your profile, so nothing could be sent.",
  "whatsapp-not-configured": "WhatsApp is not set up on this server yet, so nothing was sent.",
  "whatsapp-rejected": "WhatsApp did not accept the message. You can try again later.",
};

const when = (d: Date) => d.toISOString().slice(0, 16).replace("T", " ") + " UTC";

/** Reminders the agent suggests. Nothing is sent until the owner presses the approve button. */
export function AgentApprovals({
  businessId,
  actions,
  hasPhone,
  decide,
}: {
  businessId: string;
  actions: StoredAction[];
  hasPhone: boolean;
  decide: (formData: FormData) => Promise<void>;
}) {
  const waiting = actions.filter((a) => a.status === "PROPOSED");
  const done = actions.filter((a) => a.status !== "PROPOSED").slice(0, 6);

  return (
    <section aria-labelledby="reminders" className={card}>
      <h2 id="reminders" className="text-lg font-semibold">Reminders waiting for you</h2>
      <p className="mt-1 text-sm text-[#191917]/80">
        Arth notices what is missing and suggests a reminder. It is sent to your own WhatsApp number only after you approve it, and the message is exactly what you see here.
      </p>
      {!hasPhone ? <p className="mt-2 text-sm text-[#9B2C1F]">Add a phone number to your profile to receive reminders on WhatsApp.</p> : null}

      {waiting.length ? (
        <ul className="mt-3 space-y-3">
          {waiting.map((a) => (
            <li key={a.id} className="rounded-md border border-[#191917]/15 p-3">
              <p className="font-medium">{kindTitle[a.kind]}</p>
              <p className="text-sm text-[#191917]/70">Why: {a.reason}</p>
              <blockquote lang={a.language} className="mt-2 border-l-4 border-[#1E3A2B]/40 pl-3 text-sm">{a.message}</blockquote>
              <form action={decide} className="mt-3 flex flex-wrap gap-3">
                <input type="hidden" name="businessId" value={businessId} />
                <input type="hidden" name="actionId" value={a.id} />
                <button type="submit" name="decision" value="approve" className="rounded-md bg-[#1E3A2B] px-4 py-2 text-sm font-medium text-white">Approve and send</button>
                <button type="submit" name="decision" value="reject" className="rounded-md border border-[#191917]/30 px-4 py-2 text-sm">Do not send</button>
              </form>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-[#191917]/70">Nothing needs your attention right now.</p>
      )}

      {done.length ? (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer font-medium">Recent reminders</summary>
          <ul className="mt-2 space-y-1">
            {done.map((a) => (
              <li key={a.id}>
                {kindTitle[a.kind]} · {a.status === "SENT" ? `sent${a.channel === "simulated" ? " (demo, not a real message)" : ""} ${a.sentAt ? when(a.sentAt) : ""}` : a.status === "REJECTED" ? "you chose not to send" : `not sent. ${failureText[a.lastError ?? ""] ?? "Please try again later."}`}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
