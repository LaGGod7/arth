import { NextResponse } from "next/server";

import { requireApplicant } from "@/lib/auth/guards";
import { spokenCoverage } from "@/lib/voice/coverage";
import { transcribeAudio } from "@/lib/voice/whisper";

// While someone is still speaking, the page sends the audio so far every few seconds and shows which facts
// are covered. Fixed rules do the checking (no AI model decides anything here). Each call costs one speech
// request, so each person is limited to a steady trickle. In memory per server instance.
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 14;
const MAX_BYTES = 4 * 1024 * 1024;
const recent = new Map<string, number[]>();

function allowed(userId: string, now = Date.now()): boolean {
  const hits = (recent.get(userId) ?? []).filter((t) => now - t < WINDOW_MS);
  if (hits.length >= MAX_PER_WINDOW) {
    recent.set(userId, hits);
    return false;
  }
  hits.push(now);
  recent.set(userId, hits);
  if (recent.size > 5000) for (const key of recent.keys()) { recent.delete(key); break; }
  return true;
}

export async function POST(request: Request) {
  let userId: string;
  try {
    userId = (await requireApplicant()).id;
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!allowed(userId)) {
    return NextResponse.json({ error: "Too many live checks. Keep speaking; the full result still works." }, { status: 429 });
  }

  try {
    const form = await request.formData();
    const audio = form.get("audio");
    const language = form.get("language")?.toString().trim() || "auto";
    if (!(audio instanceof Blob) || audio.size === 0) {
      return NextResponse.json({ error: "Audio is required." }, { status: 400 });
    }
    if (audio.size > MAX_BYTES) {
      return NextResponse.json({ error: "Recording is too long for a live check." }, { status: 413 });
    }

    const result = await transcribeAudio({
      audio: Buffer.from(await audio.arrayBuffer()),
      mimeType: audio.type || "audio/webm",
      language,
    });
    const transcript = result.transcript.trim();
    return NextResponse.json({ transcript, language: result.language, coverage: spokenCoverage(transcript) });
  } catch {
    // A live check that fails is not an error for the person; the full result at the end still runs.
    return NextResponse.json({ error: "Live check unavailable." }, { status: 502 });
  }
}
