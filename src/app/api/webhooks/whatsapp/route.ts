import { NextResponse } from "next/server";

import { parseWhatsAppWebhook, processWhatsAppIntake } from "@/lib/whatsapp/service";
import { signatureRequired, verifyMetaSignature } from "@/lib/whatsapp/verify";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  const expectedToken = process.env.WHATSAPP_VERIFY_TOKEN;

  if (expectedToken && mode === "subscribe" && token === expectedToken && challenge) {
    console.log("[WhatsApp Webhook] Verification handshake successful.");
    return new Response(challenge, {
      status: 200,
      headers: { "Content-Type": "text/plain" },
    });
  }

  return NextResponse.json({ error: "Forbidden: Token mismatch" }, { status: 403 });
}

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const appSecret = process.env.WHATSAPP_APP_SECRET;
    if (signatureRequired(appSecret)) {
      if (!appSecret || !verifyMetaSignature(rawBody, request.headers.get("x-hub-signature-256"), appSecret)) {
        return NextResponse.json({ error: "Invalid signature" }, { status: 403 });
      }
    }
    const body = JSON.parse(rawBody);
    const messages = parseWhatsAppWebhook(body);

    if (messages.length === 0) {
      return NextResponse.json({ status: "ignored_no_messages" }, { status: 200 });
    }

    const results = [];
    for (const msg of messages) {
      try {
        const result = await processWhatsAppIntake(msg);
        results.push(result);
      } catch (err) {
        console.error(`[WhatsApp Webhook] Failed processing msg ${msg.messageId}:`, err);
      }
    }

    return NextResponse.json({
      status: "processed",
      processedCount: results.length,
      results,
    });
  } catch (error) {
    console.error("[WhatsApp Webhook] Error:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Webhook error" }, { status: 500 });
  }
}
