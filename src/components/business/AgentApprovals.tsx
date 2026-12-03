import { T } from "@/components/language/LanguageProvider";
import type { CheckStep } from "@/lib/agent/plan";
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
  steps = [],
}: {
  businessId: string;
  actions: StoredAction[];
  hasPhone: boolean;
  decide: (formData: FormData) => Promise<void>;
  steps?: CheckStep[];
}) {
  const waiting = actions.filter((a) => a.status === "PROPOSED");
  const done = actions.filter((a) => a.status !== "PROPOSED").slice(0, 6);

  return (
    <section aria-labelledby="reminders" className={card}>
      <h2 id="reminders" className="text-lg font-semibold"><T>Reminders waiting for you</T></h2>
      <p className="mt-1 text-sm text-[#191917]/80">
        <T>Arth notices what is missing and suggests a reminder. It is sent to your own WhatsApp number only after you approve it, and the message is exactly what you see here.</T>
      </p>
      {!hasPhone ? <p className="mt-2 text-sm text-[#9B2C1F]"><T>Add a phone number to your profile to receive reminders on WhatsApp.</T></p> : null}

      {waiting.length ? (
        <ul className="mt-3 space-y-3">
          {waiting.map((a) => (
            <li key={a.id} className="rounded-md border border-[#191917]/15 p-3">
              <p className="font-medium"><T>{kindTitle[a.kind]}</T></p>
              <p className="text-sm text-[#191917]/70"><T>Why</T>: <T>{a.reason}</T></p>
              <blockquote lang={a.language} className="mt-2 border-l-4 border-[#1E3A2B]/40 pl-3 text-sm">{a.message}</blockquote>
              <form action={decide} className="mt-3 flex flex-wrap gap-3">
                <input type="hidden" name="businessId" value={businessId} />
                <input type="hidden" name="actionId" value={a.id} />
                <button type="submit" name="decision" value="approve" className="rounded-md bg-[#1E3A2B] px-4 py-2 text-sm font-medium text-white"><T>Approve and send</T></button>
                <button type="submit" name="decision" value="reject" className="rounded-md border border-[#191917]/30 px-4 py-2 text-sm"><T>Do not send</T></button>
              </form>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-[#191917]/70"><T>Nothing needs your attention right now.</T></p>
      )}

      {steps.length ? (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer font-medium"><T>What Arth checked</T></summary>
          <ol className="mt-2 space-y-2">
            {steps.map((s) => (
              <li key={s.rule} className="rounded-md border border-[#191917]/10 p-2">
                <p><T>{s.looks}</T></p>
                <p className="text-[#191917]/70"><T>{s.found}</T></p>
                <p className="font-medium">
                  {s.outcome === "suggested" ? <T>Reminder suggested above</T> : s.outcome === "held-back" ? <><T>Not suggested</T>: <T>{s.heldBack ?? "held back"}</T></> : <T>Nothing to do</T>}
                </p>
              </li>
            ))}
          </ol>
          <p className="mt-2 text-[#191917]/70"><T>These checks are fixed rules. They never use AI and they only suggest; you decide.</T></p>
        </details>
      ) : null}

      {done.length ? (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer font-medium"><T>Recent reminders</T></summary>
          <ul className="mt-2 space-y-1">
            {done.map((a) => (
              <li key={a.id}>
                <T>{kindTitle[a.kind]}</T> ·{" "}
                {a.status === "SENT" ? (
                  <><T>{a.channel === "simulated" ? "sent (demo, not a real message)" : "sent"}</T> {a.sentAt ? when(a.sentAt) : ""}</>
                ) : a.status === "REJECTED" ? (
                  <T>you chose not to send</T>
                ) : (
                  <><T>not sent</T>. <T>{failureText[a.lastError ?? ""] ?? "Please try again later."}</T></>
                )}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
