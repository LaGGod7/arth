"use client";

import { useEffect, useRef, useState } from "react";

import { useTranslate } from "@/components/language/LanguageProvider";
import { voiceMessages } from "@/lib/i18n-voice";
import { EMPTY_COVERAGE, SPOKEN_FIELDS, type FieldCoverage } from "@/lib/voice/field-list";

export interface ExtractedVoiceIntent {
  transcript: string;
  language: string;
  confidence: number;
  projectCategory: "manufacturing" | "services" | "trading" | null;
  trade: string | null;
  requestedAmount: number | null;
  annualIncome: number | null;
  suggestedGender: string | null;
  requiresGenderConfirmation: boolean;
  age: number | null;
  isNewVenture: boolean | null;
  coverage: FieldCoverage;
  warnings: string[];
}

const GENDER_LABELS: Record<string, string> = {
  FEMALE: "Female", MALE: "Male", TRANSGENDER: "Transgender", NON_BINARY: "Non-binary", OTHER: "Other", PREFER_NOT_TO_SAY: "Prefer not to say",
};

/** One tick-list of the facts the form needs. Ticks fill in as they are heard, so nothing is forgotten. */
function FieldChecklist({ coverage, values = {}, live = false }: { coverage: FieldCoverage; values?: Partial<Record<string, string>>; live?: boolean }) {
  const t = useTranslate();
  const done = SPOKEN_FIELDS.filter((field) => coverage[field.key]).length;
  return (
    <div className="rounded-xl border border-[#1E3A2B]/15 bg-white p-3.5 text-left">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-[#1E3A2B]">
          {t(live ? "Heard so far" : "What was covered")}
        </span>
        <span className="text-[11px] font-semibold text-slate-600">{done} / {SPOKEN_FIELDS.length}</span>
      </div>
      <ul className="mt-2 space-y-1.5" aria-live="polite">
        {SPOKEN_FIELDS.map((field) => {
          const ticked = coverage[field.key];
          return (
            <li key={field.key} className="flex items-start gap-2 text-xs">
              <span
                aria-hidden="true"
                className={`mt-px flex size-4 shrink-0 items-center justify-center rounded border text-[10px] font-bold ${ticked ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-300 bg-white text-transparent"}`}
              >
                ✓
              </span>
              <span className={ticked ? "font-semibold text-emerald-800" : "text-slate-700"}>
                <span className="sr-only">{t(ticked ? "Covered" : "Not yet")} </span>
                {t(field.label)}
                {ticked && values[field.key] && <span className="ml-1.5 font-bold text-emerald-900">· {values[field.key]}</span>}
                {field.required && <span className="ml-1 text-[10px] font-bold text-[#B85228]">{t("needed")}</span>}
                {!ticked && <span className="block text-[11px] font-normal text-slate-500">{t("Not heard.")} {t(field.say)}</span>}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

interface VoiceAutoFillProps {
  onApply: (intent: ExtractedVoiceIntent) => void;
  disabled?: boolean;
}

const SUPPORTED_LANGUAGES = [
  { code: "auto", label: "Auto Detect", native: "" },
  { code: "hi", label: "Hindi", native: "हिंदी" },
  { code: "en", label: "English", native: "English" },
  { code: "kn", label: "Kannada", native: "ಕನ್ನಡ" },
  { code: "mr", label: "Marathi", native: "मराठी" },
  { code: "ta", label: "Tamil", native: "தமிழ்" },
  { code: "te", label: "Telugu", native: "తెలుగు" },
  { code: "bn", label: "Bengali", native: "বাংলা" },
  { code: "gu", label: "Gujarati", native: "ગુજરાતી" },
] as const;

type RecordingState = "idle" | "recording" | "processing" | "review";

export function VoiceAutoFill({ onApply, disabled = false }: VoiceAutoFillProps) {
  const t = useTranslate();
  const [state, setState] = useState<RecordingState>("idle");
  const [selectedLanguage, setSelectedLanguage] = useState<string>("auto");
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [audioLevels, setAudioLevels] = useState<number[]>([15, 25, 40, 60, 45, 25, 15]);
  const [error, setError] = useState<string | null>(null);

  const [transcript, setTranscript] = useState("");
  const [detectedLanguage, setDetectedLanguage] = useState("en");
  const [confidence, setConfidence] = useState<number>(0.95);
  const [extractedIntent, setExtractedIntent] = useState<ExtractedVoiceIntent | null>(null);
  // The last recording, kept so the person can listen to what the microphone actually captured.
  const [recordingUrl, setRecordingUrl] = useState<string | null>(null);
  const [recordingInfo, setRecordingInfo] = useState<{ kb: number; seconds: number; quiet: boolean } | null>(null);
  const peakRef = useRef(0);
  const secondsRef = useRef(0);
  const recordingUrlRef = useRef<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animationFrameRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      cleanupAudio();
      if (recordingUrlRef.current) URL.revokeObjectURL(recordingUrlRef.current);
    };
  }, []);

  function cleanupAudio() {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    if (audioContextRef.current && audioContextRef.current.state !== "closed") {
      audioContextRef.current.close().catch(() => { });
      audioContextRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
      mediaRecorderRef.current.stream.getTracks().forEach((track) => track.stop());
    }
  }

  async function startRecording() {
    setError(null);
    audioChunksRef.current = [];
    setRecordingSeconds(0);
    peakRef.current = 0;
    secondsRef.current = 0;
    if (recordingUrlRef.current) {
      URL.revokeObjectURL(recordingUrlRef.current);
      recordingUrlRef.current = null;
    }
    setRecordingUrl(null);
    setRecordingInfo(null);

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error("Microphone access is not supported by your browser.");
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: false,
          autoGainControl: true,
        },
      });

      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const audioContext = new AudioCtx();
        const analyser = audioContext.createAnalyser();
        analyser.fftSize = 32;
        const source = audioContext.createMediaStreamSource(stream);
        source.connect(analyser);
        audioContextRef.current = audioContext;
        analyserRef.current = analyser;

        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        const waveArray = new Uint8Array(analyser.fftSize);
        const updateVisualizer = () => {
          if (analyserRef.current) {
            analyserRef.current.getByteTimeDomainData(waveArray);
            for (const sample of waveArray) peakRef.current = Math.max(peakRef.current, Math.abs(sample - 128));
            analyserRef.current.getByteFrequencyData(dataArray);
            const levels = [
              Math.max(12, (dataArray[1] || 0) / 2.5),
              Math.max(16, (dataArray[3] || 0) / 2.2),
              Math.max(22, (dataArray[5] || 0) / 2.0),
              Math.max(30, (dataArray[7] || 0) / 1.8),
              Math.max(22, (dataArray[9] || 0) / 2.0),
              Math.max(16, (dataArray[11] || 0) / 2.2),
              Math.max(12, (dataArray[13] || 0) / 2.5),
            ];
            setAudioLevels(levels);
          }
          animationFrameRef.current = requestAnimationFrame(updateVisualizer);
        };
        updateVisualizer();
      } catch {
      }

      const mimeType = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/ogg;codecs=opus",
        "audio/wav",
      ].find((type) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(type)) || "";

      const options: MediaRecorderOptions = {};
      if (mimeType) options.mimeType = mimeType;
      options.audioBitsPerSecond = 128000;

      const mediaRecorder = new MediaRecorder(stream, options);
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, {
          type: mimeType || "audio/webm",
        });
        stream.getTracks().forEach((track) => track.stop());
        if (audioBlob.size > 0) {
          const url = URL.createObjectURL(audioBlob);
          recordingUrlRef.current = url;
          setRecordingUrl(url);
          // Peak is 0 to 128. Under about 4 means the microphone gave almost no sound.
          setRecordingInfo({ kb: Math.round(audioBlob.size / 1024), seconds: secondsRef.current, quiet: peakRef.current < 4 });
          await processRecordedAudio(audioBlob);
        } else {
          setState("idle");
          setError("No audio was recorded. Please try again.");
        }
      };

      mediaRecorder.start(250);
      setState("recording");

      timerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => {
          secondsRef.current = prev + 1;
          if (prev >= 45) {
            stopRecording();
            return prev;
          }
          return prev + 1;
        });
      }, 1000);
    } catch (err) {
      cleanupAudio();
      setState("idle");
      if (err instanceof DOMException && err.name === "NotAllowedError") {
        setError("Microphone permission was denied. Please allow microphone access in your browser settings.");
      } else if (err instanceof DOMException && err.name === "NotFoundError") {
        setError("No microphone found on your device. Please connect a microphone.");
      } else {
        setError(err instanceof Error && Object.hasOwn(voiceMessages, err.message) ? err.message : "Failed to access microphone.");
      }
    }
  }

  function stopRecording() {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
      try {
        mediaRecorderRef.current.requestData();
      } catch {}
      mediaRecorderRef.current.stop();
      setState("processing");
    }
  }

  function cancelRecording() {
    cleanupAudio();
    audioChunksRef.current = [];
    setState("idle");
    setError(null);
  }

  async function processRecordedAudio(audioBlob: Blob) {
    setState("processing");
    setError(null);

    try {
      const formData = new FormData();
      formData.set("audio", audioBlob, "recording.webm");
      formData.set("language", selectedLanguage);

      const response = await fetch("/api/voice/auto-fill", {
        method: "POST",
        body: formData,
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to process voice recording.");
      }

      const rawIntent = data.intent || {};
      const intentResult: ExtractedVoiceIntent = {
        transcript: data.transcript || "",
        language: data.language || selectedLanguage,
        confidence: data.confidence || 0.95,
        projectCategory: rawIntent.projectCategory || null,
        trade: rawIntent.trade || null,
        requestedAmount: rawIntent.requestedAmount || null,
        annualIncome: rawIntent.annualIncome || null,
        suggestedGender: rawIntent.suggestedGender || null,
        requiresGenderConfirmation: rawIntent.requiresGenderConfirmation ?? true,
        age: typeof rawIntent.age === "number" ? rawIntent.age : null,
        isNewVenture: typeof rawIntent.isNewVenture === "boolean" ? rawIntent.isNewVenture : null,
        coverage: {
          ...EMPTY_COVERAGE,
          trade: Boolean(rawIntent.trade),
          category: Boolean(rawIntent.projectCategory),
          age: typeof rawIntent.age === "number",
          gender: Boolean(rawIntent.suggestedGender),
          amount: Number(rawIntent.requestedAmount) >= 1000,
          income: Number(rawIntent.annualIncome) >= 1000,
          newVenture: typeof rawIntent.isNewVenture === "boolean",
        },
        warnings: rawIntent.warnings || [],
      };

      setTranscript(data.transcript || "");
      setDetectedLanguage(data.language || selectedLanguage);
      setConfidence(data.confidence || 0.95);
      setExtractedIntent(intentResult);
      setState("review");
    } catch (err) {
      setState("idle");
      setError(err instanceof Error && Object.hasOwn(voiceMessages, err.message) ? err.message : "Failed to transcribe audio.");
    }
  }

  function handleApply() {
    if (extractedIntent) {
      onApply(extractedIntent);
      setState("idle");
      setExtractedIntent(null);
    }
  }

  const category = extractedIntent?.projectCategory;
  const categoryLabel = category ? t(category[0].toUpperCase() + category.slice(1)) : "";
  const gender = extractedIntent?.suggestedGender;
  const genderLabel = gender ? t(GENDER_LABELS[gender] ?? gender) : "";

  function formatTime(seconds: number) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  }

  return (
    <div className="rounded-2xl border border-[#1E3A2B]/15 bg-[#FAF6EE] p-5 shadow-sm sm:p-6">
      <div className="flex flex-col gap-4 border-b border-[#1E3A2B]/10 pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3.5">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#1E3A2B] text-[#F7F3E9] shadow-md shadow-[#1E3A2B]/15">
            <svg className="size-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z"
              />
            </svg>
          </div>
          <div>
            <div>
              <h3 className="text-base font-extrabold text-[#191917]">{t("Voice-to-Form Auto-Fill")}</h3>
            </div>
            <p className="mt-0.5 text-xs font-medium text-[#1E3A2B]/75">
              {t("Speak in Hindi, English, Kannada, Marathi or your regional language to automatically fill this form.")}
            </p>
          </div>
        </div>

        {state === "idle" && (
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="voice-language-select" className="whitespace-nowrap text-xs font-bold text-[#1E3A2B]/80">
              {t("Spoken language")}
            </label>
            <select
              id="voice-language-select"
              className="max-w-full rounded-lg border border-[#1E3A2B]/20 bg-white px-3 py-1.5 text-xs font-bold text-[#191917] shadow-xs focus:border-[#1E3A2B] focus:outline-none focus:ring-2 focus:ring-[#1E3A2B]/20"
              value={selectedLanguage}
              onChange={(e) => setSelectedLanguage(e.target.value)}
              disabled={disabled || state !== "idle"}
            >
              {SUPPORTED_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {t(lang.label)}{lang.code !== "auto" && t(lang.label) !== lang.native ? ` (${lang.native})` : ""}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {error && (
        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs font-medium text-red-800">
          <svg className="mt-0.5 size-4 shrink-0 text-red-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <div className="flex-1">{t(error)}</div>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-red-500 hover:text-red-700"
            aria-label={t("Close error")}
          >
            ✕
          </button>
        </div>
      )}


      {recordingUrl && state !== "recording" && (
        <div className="mt-4 rounded-xl border border-[#1E3A2B]/15 bg-white p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-[#1E3A2B]">{t("Your recording")}</span>
            {recordingInfo && (
              <span className="text-[11px] font-medium text-slate-600">
                {recordingInfo.seconds} {t("seconds")} · {recordingInfo.kb} KB
              </span>
            )}
          </div>
          <audio className="mt-2 w-full" controls src={recordingUrl} aria-label={t("Play back your recording")} />
          {recordingInfo?.quiet && (
            <p className="mt-2 rounded-lg bg-amber-50 p-2.5 text-xs font-medium text-amber-800" role="alert">
              {t("The microphone picked up almost no sound. Play the recording: if you cannot hear yourself, choose the right microphone in your browser or system sound settings, move closer, and try again.")}
            </p>
          )}
        </div>
      )}

      {state === "idle" && (
        <div className="mt-4 flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 flex-1 space-y-3">
            <div>
              <p className="text-xs font-extrabold text-[#1E3A2B]">{t("What to say (about 20 to 30 seconds, in any language)")}</p>
              <p className="mt-0.5 text-xs text-[#191917]/70">
                {t("Mention these seven things in any order. When you finish, a checklist shows what was heard and what is missing.")}
              </p>
            </div>
            <ol className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
              {SPOKEN_FIELDS.map((field, index) => (
                <li key={field.key} className="flex gap-2 text-xs text-[#191917]/85">
                  <span className="font-bold text-[#1E3A2B]">{index + 1}.</span>
                  <span>
                    <span className="font-semibold">{t(field.label)}</span>
                    {field.required && <span className="ml-1 text-[10px] font-bold text-[#B85228]">{t("needed")}</span>}
                    <span className="block text-[11px] italic text-[#191917]/60">{t(field.say)}</span>
                  </span>
                </li>
              ))}
            </ol>
            <div className="rounded-lg bg-[#1E3A2B]/5 p-2.5 text-xs text-[#191917]/80">
              <p className="font-bold text-[#1E3A2B]">{t("Example, all in one go:")}</p>
              <p className="mt-0.5 italic">
                &ldquo;{t("I am a 35 year old woman. I run a tailoring shop, it is already running. I need a loan of 1.5 lakh rupees for new machines, and my family income is 2.4 lakh a year.")}&rdquo;
              </p>
            </div>
            <p className="text-[11px] text-[#191917]/60">
              {t("Your gender is only filled in when you say it about yourself, and you confirm it before sending. Nothing is submitted until you press the button.")}
            </p>
          </div>

          <button
            type="button"
            onClick={startRecording}
            disabled={disabled}
            className="group relative inline-flex max-w-full shrink-0 items-center gap-2.5 rounded-xl bg-[#1E3A2B] px-5 py-3 text-sm font-extrabold text-[#F7F3E9] shadow-md shadow-[#1E3A2B]/20 transition-all duration-200 hover:bg-[#162E21] hover:shadow-lg hover:shadow-[#1E3A2B]/30 disabled:opacity-50 cursor-pointer"
          >
            <svg className="size-4 shrink-0 text-[#D99B26]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
            </svg>
            <span>{t("Fill the form by voice")}</span>
          </button>
        </div>
      )}

      {state === "recording" && (
        <div className="mt-4 flex flex-col items-center justify-center gap-4 rounded-xl border border-red-200 bg-red-50/40 p-5 text-center">
          <div role="status" className="flex items-center gap-2 rounded-md bg-red-100 px-3 py-1 text-xs font-bold text-red-700">
            {t("Recording — speak now")} ({formatTime(recordingSeconds)})
          </div>
          <div className="flex h-12 items-center justify-center gap-1.5">
            {audioLevels.map((lvl, index) => (
              <span
                key={index}
                className="w-1.5 rounded-full bg-gradient-to-t from-red-500 to-rose-400 transition-all duration-75"
                style={{ height: `${Math.min(48, Math.max(8, lvl))}px` }}
              />
            ))}
          </div>
          <p className="max-w-md text-xs text-slate-600">
            {t("Speak all seven things from the list. When you press Finish, you will see exactly what was heard and what is still missing.")}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={stopRecording}
              className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-5 py-2 text-sm font-bold text-white shadow-md shadow-red-200 hover:bg-red-700 cursor-pointer"
            >
              <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24">
                <rect x="6" y="6" width="12" height="12" rx="2" />
              </svg>
              {t("Click to Finish Speaking")}
            </button>
            <button
              type="button"
              onClick={cancelRecording}
              className="rounded-xl border border-[#1E3A2B]/20 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              {t("Cancel")}
            </button>
          </div>
        </div>
      )}

      {state === "processing" && (
        <div className="mt-4 flex flex-col items-center justify-center gap-3 rounded-xl border border-[#1E3A2B]/20 bg-[#1E3A2B]/5 p-6 text-center">
          <div className="relative flex h-10 w-10 items-center justify-center">
            <div className="absolute h-10 w-10 animate-spin rounded-full border-3 border-[#1E3A2B]/20 border-t-[#1E3A2B]" />
            <svg className="h-5 w-5 text-[#1E3A2B]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
          </div>
          <div>
            <p className="text-sm font-bold text-[#1E3A2B]">{t("Transcribing Speech with Groq Whisper...")}</p>
            <p className="mt-0.5 text-xs text-[#1E3A2B]/75">
              {t("Detecting language and extracting structured applicant parameters with AI/ML microservice...")}
            </p>
          </div>
        </div>
      )}

      {state === "review" && extractedIntent && (
        <div className="mt-4 space-y-4">
          <div className="rounded-xl border border-[#1E3A2B]/15 bg-white p-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#1E3A2B]">
                {t("Captured Voice Transcript")}
              </span>
              <div className="flex items-center gap-2">
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 uppercase">
                  🌐 {detectedLanguage}
                </span>
                <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                  ✓ {Math.round(confidence * 100)}% {t("Confidence")}
                </span>
              </div>
            </div>
            <p className="mt-2 text-sm italic text-slate-800">&ldquo;{transcript}&rdquo;</p>
          </div>

          <FieldChecklist
            coverage={extractedIntent.coverage}
            values={{
              trade: extractedIntent.trade ?? "",
              category: categoryLabel,
              age: extractedIntent.age ? `${extractedIntent.age} ${t("years")}` : "",
              gender: genderLabel,
              amount: extractedIntent.requestedAmount ? `₹${extractedIntent.requestedAmount.toLocaleString("en-IN")}` : "",
              income: extractedIntent.annualIncome ? `₹${extractedIntent.annualIncome.toLocaleString("en-IN")} ${t("a year")}` : "",
              newVenture: extractedIntent.isNewVenture === null ? "" : t(extractedIntent.isNewVenture ? "New business" : "Already running"),
            }}
          />
          {SPOKEN_FIELDS.some((f) => f.required && !extractedIntent.coverage[f.key]) && (
            <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs font-semibold text-amber-900">
              {t("Some needed items were not heard. You can record again, or apply and type them on the form.")}
            </p>
          )}
          {extractedIntent.annualIncome && /month|महीन|माह|ತಿಂಗಳ/i.test(extractedIntent.transcript) && (
            <p className="rounded-lg bg-[#1E3A2B]/5 p-2.5 text-[11px] text-[#191917]/75">
              {t("You gave a monthly income, so it was multiplied by 12 to get the yearly figure the form needs. Please check it.")}
            </p>
          )}

          <div className="rounded-xl border border-[#1E3A2B]/15 bg-white p-4 shadow-xs">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#1E3A2B]">
              {t("AI Extracted Form Parameters")}
            </h4>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-lg bg-[#FAF6EE] p-2.5">
                <span className="text-[11px] font-semibold text-[#1E3A2B]/60">{t("Project Category")}</span>
                <p className="text-sm font-bold capitalize text-slate-900">
                  {extractedIntent.projectCategory ? (
                    <span className="inline-flex items-center gap-1 text-emerald-700">
                      ✓ {categoryLabel}
                    </span>
                  ) : (
                    <span className="text-amber-600">{t("Not detected")}</span>
                  )}
                </p>
              </div>

              <div className="rounded-lg bg-[#FAF6EE] p-2.5">
                <span className="text-[11px] font-semibold text-[#1E3A2B]/60">{t("Trade / Activity")}</span>
                <p className="text-sm font-bold capitalize text-slate-900">
                  {extractedIntent.trade ? (
                    <span className="inline-flex items-center gap-1 text-emerald-700">
                      ✓ {extractedIntent.trade}
                    </span>
                  ) : (
                    <span className="text-amber-600">{t("Not detected")}</span>
                  )}
                </p>
              </div>

              <div className="rounded-lg bg-[#FAF6EE] p-2.5">
                <span className="text-[11px] font-semibold text-[#1E3A2B]/60">{t("Requested Loan Amount")}</span>
                <p className="text-sm font-bold text-slate-900">
                  {extractedIntent.requestedAmount ? (
                    <span className="inline-flex items-center gap-1 text-emerald-700">
                      ✓ ₹{extractedIntent.requestedAmount.toLocaleString("en-IN")}
                    </span>
                  ) : (
                    <span className="text-amber-600">{t("Not detected")}</span>
                  )}
                </p>
              </div>

              <div className="rounded-lg bg-[#FAF6EE] p-2.5">
                <span className="text-[11px] font-semibold text-[#1E3A2B]/60">{t("Annual Family Income")}</span>
                <p className="text-sm font-bold text-slate-900">
                  {extractedIntent.annualIncome ? (
                    <span className="inline-flex items-center gap-1 text-emerald-700">
                      ✓ ₹{extractedIntent.annualIncome.toLocaleString("en-IN")}
                    </span>
                  ) : (
                    <span className="text-slate-400">{t("Not specified")}</span>
                  )}
                </p>
              </div>
              <div className="rounded-lg bg-[#FAF6EE] p-2.5">
                <span className="text-[11px] font-semibold text-[#1E3A2B]/60">{t("Age")}</span>
                <p className="text-sm font-bold text-slate-900">
                  {extractedIntent.age ? (
                    <span className="inline-flex items-center gap-1 text-emerald-700">✓ {extractedIntent.age} {t("years")}</span>
                  ) : (
                    <span className="text-amber-600">{t("Not heard. Enter it on the form.")}</span>
                  )}
                </p>
              </div>

              <div className="rounded-lg bg-[#FAF6EE] p-2.5">
                <span className="text-[11px] font-semibold text-[#1E3A2B]/60">{t("Gender (you confirm before sending)")}</span>
                <p className="text-sm font-bold text-slate-900">
                  {extractedIntent.suggestedGender ? (
                    <span className="inline-flex items-center gap-1 text-emerald-700">
                      ✓ {genderLabel}
                    </span>
                  ) : (
                    <span className="text-amber-600">{t("Not heard. Choose it on the form.")}</span>
                  )}
                </p>
              </div>

              <div className="rounded-lg bg-[#FAF6EE] p-2.5 sm:col-span-2">
                <span className="text-[11px] font-semibold text-[#1E3A2B]/60">{t("New or already running")}</span>
                <p className="text-sm font-bold text-slate-900">
                  {extractedIntent.isNewVenture === null ? (
                    <span className="text-slate-400">{t("Not specified")}</span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-emerald-700">
                      ✓ {t(extractedIntent.isNewVenture ? "Starting a new business" : "Already running")}
                    </span>
                  )}
                </p>
              </div>
            </div>

            {extractedIntent.warnings && extractedIntent.warnings.length > 0 && (
              <div className="mt-3 space-y-1 rounded-lg bg-amber-50 p-2.5 text-xs text-amber-800">
                {extractedIntent.warnings.map((warn, i) => (
                  <p key={i}>⚠️ {t(warn)}</p>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                setState("idle");
                setExtractedIntent(null);
              }}
              className="rounded-xl border border-[#1E3A2B]/20 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              {t("Discard & Speak Again")}
            </button>
            <button
              type="button"
              onClick={handleApply}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2 text-xs font-bold text-white shadow-md shadow-emerald-200 hover:bg-emerald-800 cursor-pointer"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
              {t("Apply to Application Form")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
