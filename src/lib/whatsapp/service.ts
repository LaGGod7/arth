import { loanSchemes } from "../../../prisma/loan-schemes";
import { RemoteAiService } from "@/lib/ai-service/client";
import { MockAiService } from "@/lib/ai-service/mock";
import { evaluateEligibility, type Scheme } from "@/lib/matching";
import { transcribeAudio } from "@/lib/voice/whisper";
import type {
  WhatsAppBotReply,
  WhatsAppIncomingMessage,
  WhatsAppSimulationResponse,
  WhatsAppWebhookEntry,
} from "@/lib/whatsapp/types";

export function parseWhatsAppWebhook(body: unknown): WhatsAppIncomingMessage[] {
  const messages: WhatsAppIncomingMessage[] = [];
  const entries: WhatsAppWebhookEntry[] = (body as { entry?: WhatsAppWebhookEntry[] } | null | undefined)?.entry || [];

  for (const entry of entries) {
    for (const change of entry.changes || []) {
      const val = change.value;
      if (!val || val.messaging_product !== "whatsapp") continue;

      const contacts = val.contacts || [];
      const contactMap = new Map<string, string>();
      for (const c of contacts) {
        contactMap.set(c.wa_id, c.profile?.name || "Beneficiary");
      }

      for (const msg of val.messages || []) {
        const from = msg.from;
        const senderName = contactMap.get(from) || "Beneficiary";

        if (msg.type === "text" && msg.text?.body) {
          messages.push({
            from,
            senderName,
            messageId: msg.id,
            timestamp: msg.timestamp,
            type: "text",
            text: msg.text.body.trim(),
          });
        } else if (msg.type === "audio" || msg.type === "voice") {
          const audioObj = msg.audio || msg.voice;
          messages.push({
            from,
            senderName,
            messageId: msg.id,
            timestamp: msg.timestamp,
            type: "audio",
            mediaId: audioObj?.id,
            mimeType: audioObj?.mime_type || "audio/ogg",
            isVoice: true,
          });
        }
      }
    }
  }

  return messages;
}

export async function downloadWhatsAppMedia(mediaId: string, apiToken?: string): Promise<Buffer | null> {
  const token = apiToken || process.env.WHATSAPP_API_TOKEN;
  if (!token || !mediaId) return null;

  try {
    const metaUrlRes = await fetch(`https://graph.facebook.com/v19.0/${mediaId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!metaUrlRes.ok) return null;

    const metaData = await metaUrlRes.json();
    if (!metaData.url) return null;

    const fileRes = await fetch(metaData.url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!fileRes.ok) return null;

    const arrayBuf = await fileRes.arrayBuffer();
    return Buffer.from(arrayBuf);
  } catch (err) {
    console.error("[WhatsApp Media] Failed to download media:", err);
    return null;
  }
}

type Lang = "kn" | "hi" | "mr" | "en";

function toLang(value: string): Lang {
  const v = (value || "en").toLowerCase();
  if (v === "kn" || v.includes("kannada")) return "kn";
  if (v === "hi" || v.includes("hindi")) return "hi";
  if (v === "mr" || v.includes("marathi")) return "mr";
  return "en";
}

const RETRY_TEXT: Record<Lang, string> = {
  en: "Sorry, we could not understand your message. Please send it again as text, or as a clearer voice note.",
  hi: "क्षमा करें, हम आपका संदेश समझ नहीं पाए। कृपया इसे टेक्स्ट में या साफ़ वॉइस नोट में दोबारा भेजें।",
  kn: "ಕ್ಷಮಿಸಿ, ನಿಮ್ಮ ಸಂದೇಶ ಅರ್ಥವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಪಠ್ಯವಾಗಿ ಅಥವಾ ಸ್ಪಷ್ಟವಾದ ಧ್ವನಿ ಸಂದೇಶವಾಗಿ ಮತ್ತೆ ಕಳುಹಿಸಿ.",
  mr: "क्षमस्व, तुमचा संदेश समजला नाही. कृपया तो मजकूर किंवा स्पष्ट व्हॉइस नोट म्हणून पुन्हा पाठवा.",
};

const UNAVAILABLE_TEXT: Record<Lang, string> = {
  en: "Our assistant is not available right now. Please try again in a few minutes.",
  hi: "हमारा सहायक अभी उपलब्ध नहीं है। कृपया कुछ मिनट बाद फिर कोशिश करें।",
  kn: "ನಮ್ಮ ಸಹಾಯಕ ಈಗ ಲಭ್ಯವಿಲ್ಲ. ದಯವಿಟ್ಟು ಕೆಲವು ನಿಮಿಷಗಳ ನಂತರ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
  mr: "आमचा सहाय्यक सध्या उपलब्ध नाही. कृपया काही मिनिटांनी पुन्हा प्रयत्न करा.",
};

function buildReply(lang: Lang, name: string, transcript: string, scheme: string | null, url: string): string {
  if (!scheme) {
    const none: Record<Lang, string> = {
      en: `🙏 Hello ${name}!\n\nWe received: "${transcript}"\n\nWe could not find an open scheme for this amount and business yet. Answer a few questions here and we will check again: ${url}`,
      hi: `🙏 नमस्ते ${name}!\n\nआपका संदेश मिला: "${transcript}"\n\nइस राशि और व्यवसाय के लिए अभी कोई खुली योजना नहीं मिली। कुछ सवालों के जवाब यहाँ दें, हम फिर जाँचेंगे: ${url}`,
      kn: `🙏 ನಮಸ್ಕಾರ ${name}!\n\nನಿಮ್ಮ ಸಂದೇಶ ಸಿಕ್ಕಿದೆ: "${transcript}"\n\nಈ ಮೊತ್ತ ಮತ್ತು ವ್ಯವಹಾರಕ್ಕೆ ಈಗ ಯಾವುದೇ ಮುಕ್ತ ಯೋಜನೆ ಸಿಕ್ಕಿಲ್ಲ. ಇಲ್ಲಿ ಕೆಲವು ಪ್ರಶ್ನೆಗಳಿಗೆ ಉತ್ತರಿಸಿ, ನಾವು ಮತ್ತೆ ಪರಿಶೀಲಿಸುತ್ತೇವೆ: ${url}`,
      mr: `🙏 नमस्कार ${name}!\n\nतुमचा संदेश मिळाला: "${transcript}"\n\nया रकमेसाठी आणि व्यवसायासाठी सध्या खुली योजना सापडली नाही. येथे काही प्रश्नांची उत्तरे द्या, आम्ही पुन्हा तपासू: ${url}`,
    };
    return none[lang];
  }
  const found: Record<Lang, string> = {
    en: `🙏 Hello ${name}!\n\nWe received: "${transcript}"\n\nA scheme that may fit what you described: ${scheme}\nThis is not an approval. We still need to confirm your age, income and documents.\n\nContinue here: ${url}`,
    hi: `🙏 नमस्ते ${name}!\n\nआपका संदेश मिला: "${transcript}"\n\nआपकी जानकारी के आधार पर यह योजना उपयुक्त हो सकती है: ${scheme}\nयह मंज़ूरी नहीं है। उम्र, आय और दस्तावेज़ों की पुष्टि ज़रूरी है।\n\nआगे बढ़ने के लिए लिंक खोलें: ${url}`,
    kn: `🙏 ನಮಸ್ಕಾರ ${name}!\n\nನಿಮ್ಮ ಸಂದೇಶ ಸಿಕ್ಕಿದೆ: "${transcript}"\n\nನಿಮ್ಮ ವಿವರಗಳಿಗೆ ಹೊಂದಬಹುದಾದ ಯೋಜನೆ: ${scheme}\nಇದು ಅನುಮೋದನೆ ಅಲ್ಲ. ವಯಸ್ಸು, ಆದಾಯ ಮತ್ತು ದಾಖಲೆಗಳನ್ನು ದೃಢೀಕರಿಸಬೇಕು.\n\nಇಲ್ಲಿ ಮುಂದುವರಿಸಿ: ${url}`,
    mr: `🙏 नमस्कार ${name}!\n\nतुमचा संदेश मिळाला: "${transcript}"\n\nतुमच्या माहितीनुसार ही योजना योग्य असू शकते: ${scheme}\nही मंजुरी नाही. वय, उत्पन्न आणि कागदपत्रांची खात्री करणे आवश्यक आहे.\n\nपुढे जाण्यासाठी लिंक उघडा: ${url}`,
  };
  return found[lang];
}

/**
 * Chat can only suggest schemes that are open to every applicant. It never
 * guesses age, gender, caste or income: restricted schemes are shown on the web
 * form, after the owner confirms those facts.
 */
export function suggestOpenScheme(profile: {
  projectCategory?: string | null;
  requestedAmount?: number | null;
  trade?: string | null;
}) {
  const candidates = (loanSchemes as unknown as Scheme[])
    .filter((scheme) => scheme.isActive && !scheme.eligibleApplicantTags.length && !scheme.eligibleGenders.length)
    .map((scheme) => ({ scheme, assessment: evaluateEligibility(profile, scheme) }))
    .filter(({ assessment }) => assessment.status !== "INELIGIBLE")
    .sort(
      (a, b) =>
        Number(a.assessment.status !== "ELIGIBLE") - Number(b.assessment.status !== "ELIGIBLE") ||
        Number(a.scheme.maxAmount) - Number(b.scheme.maxAmount),
    );
  return candidates[0]?.scheme ?? null;
}

export async function processWhatsAppIntake(
  message: WhatsAppIncomingMessage,
  options?: {
    customAudioBuffer?: Buffer;
    fallbackLanguage?: string;
    baseUrl?: string;
  },
): Promise<WhatsAppSimulationResponse> {
  let transcript = message.text || "";
  let detectedLanguage = options?.fallbackLanguage || "auto";
  const appBaseUrl = options?.baseUrl || process.env.APP_BASE_URL || process.env.NEXTAUTH_URL || "http://localhost:3000";
  const retry = (lang: string, text: Record<Lang, string>): WhatsAppSimulationResponse => ({
    success: false,
    transcript,
    language: lang,
    replyMessage: text[toLang(lang)],
    confirmationUrl: `${appBaseUrl}/register?source=whatsapp`,
  });

  // 1. Voice note: download, then transcribe. Nothing is invented if this fails.
  if (message.type === "audio") {
    let audioBuffer = options?.customAudioBuffer;
    if (!audioBuffer && message.mediaId) {
      audioBuffer = (await downloadWhatsAppMedia(message.mediaId)) || undefined;
    }
    if (!audioBuffer || audioBuffer.length === 0) return retry(detectedLanguage, RETRY_TEXT);
    try {
      const stt = await transcribeAudio({ audio: audioBuffer, mimeType: message.mimeType || "audio/ogg", language: detectedLanguage });
      transcript = stt.transcript || "";
      detectedLanguage = stt.language || "en";
    } catch {
      return retry(detectedLanguage, UNAVAILABLE_TEXT);
    }
  }
  if (!transcript.trim()) return retry(detectedLanguage, RETRY_TEXT);

  // 2. Extract intent. If the real service fails we say so; we do not fall back to sample data.
  let intent;
  try {
    const aiUrl = process.env.AI_SERVICE_URL || process.env.AIML_SERVICE_URL;
    const service =
      process.env.AI_SERVICE_MODE === "remote" && aiUrl
        ? new RemoteAiService({ baseUrl: aiUrl, timeoutMs: 15000 })
        : new MockAiService();
    intent = await service.extractApplicantIntent({ transcript, language: detectedLanguage });
  } catch {
    return retry(detectedLanguage, UNAVAILABLE_TEXT);
  }

  // 3. Suggest an open scheme from stated facts only.
  const scheme = suggestOpenScheme({
    projectCategory: intent.project_category,
    requestedAmount: intent.requested_amount,
    trade: intent.trade,
  });

  // 4. Reply. Gender stays unconfirmed and is never used here.
  const confirmationUrl =
    `${appBaseUrl}/register?source=whatsapp&trade=${encodeURIComponent(intent.trade || "")}` +
    `&amount=${intent.requested_amount ?? ""}&category=${encodeURIComponent(intent.project_category || "")}`;
  const replyMessage = buildReply(toLang(detectedLanguage), message.senderName, transcript, scheme?.name ?? null, confirmationUrl);

  if (process.env.WHATSAPP_API_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID && message.from) {
    await sendWhatsAppMessage({ to: message.from, type: "text", body: replyMessage }).catch(() =>
      console.warn("[WhatsApp Bot] Outbound message failed"),
    );
  }

  return {
    success: true,
    transcript,
    language: detectedLanguage,
    trade: intent.trade || null,
    projectCategory: intent.project_category || null,
    requestedAmount: intent.requested_amount,
    topScheme: scheme?.name ?? null,
    replyMessage,
    confirmationUrl,
  };
}

export async function sendWhatsAppMessage(reply: WhatsAppBotReply): Promise<boolean> {
  const token = process.env.WHATSAPP_API_TOKEN;
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneId) return false;

  try {
    const res = await fetch(`https://graph.facebook.com/v19.0/${phoneId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: reply.to.replace(/\D/g, ""),
        type: "text",
        text: { body: reply.body },
      }),
    });

    return res.ok;
  } catch (err) {
    console.error("[WhatsApp Send] Error sending WhatsApp message:", err);
    return false;
  }
}
