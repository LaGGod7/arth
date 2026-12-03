import "server-only";

import { sendWhatsAppMessage } from "@/lib/whatsapp/service";
import type { ReminderSender } from "./service";

/**
 * Sends over WhatsApp when the API is configured. With ENABLE_WHATSAPP_SIMULATOR="true" and no live
 * credentials it records the message as "simulated" so the flow can be shown without a real number.
 * Otherwise it fails with a short, safe reason.
 */
export const whatsappReminderSender: ReminderSender = {
  async send(toPhone, body) {
    const live = Boolean(process.env.WHATSAPP_API_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
    if (live) {
      if (await sendWhatsAppMessage({ to: toPhone, type: "text", body })) return { channel: "whatsapp" };
      throw new Error("whatsapp-rejected");
    }
    if (process.env.ENABLE_WHATSAPP_SIMULATOR === "true") return { channel: "simulated" };
    throw new Error("whatsapp-not-configured");
  },
};
