import { AccessibilityConfigs, Note, Reminder, ActivityLog } from "./types";

// ==========================================
// LOCAL PERSISTENCE HELPERS
// ==========================================

export function loadAccessibilityConfigs(): AccessibilityConfigs {
  const data = localStorage.getItem("learning_platform_accessibility");
  if (data) {
    try {
      return JSON.parse(data);
    } catch {
      // Return defaults below
    }
  }
  return {
    highContrast: false,
    fontSizeMultiplier: 1.0,
    screenReaderInteractive: true,
  };
}

export function saveAccessibilityConfigs(config: AccessibilityConfigs) {
  localStorage.setItem("learning_platform_accessibility", JSON.stringify(config));
}

export function loadNotes(): Note[] {
  const data = localStorage.getItem("learning_platform_notes");
  if (data) {
    try {
      return JSON.parse(data);
    } catch {
      return [];
    }
  }
  return [];
}

export function saveNotes(notes: Note[]) {
  localStorage.setItem("learning_platform_notes", JSON.stringify(notes));
}

export function loadReminders(): Reminder[] {
  const data = localStorage.getItem("learning_platform_reminders");
  if (data) {
    try {
      return JSON.parse(data);
    } catch {
      return [];
    }
  }
  return [];
}

export function saveReminders(reminders: Reminder[]) {
  localStorage.setItem("learning_platform_reminders", JSON.stringify(reminders));
}

export function loadActivityLogs(): ActivityLog[] {
  const data = localStorage.getItem("learning_platform_logs");
  if (data) {
    try {
      return JSON.parse(data);
    } catch {
      return [];
    }
  }
  return [];
}

export function saveActivityLogs(logs: ActivityLog[]) {
  localStorage.setItem("learning_platform_logs", JSON.stringify(logs));
}

// ==========================================
// BROWSER SPEECH SYNTHESIS ENGINE
// ==========================================

export class TTSController {
  private static synth: SpeechSynthesis | null = typeof window !== "undefined" ? window.speechSynthesis : null;
  private static utterance: SpeechSynthesisUtterance | null = null;

  public static getVoices(): SpeechSynthesisVoice[] {
    if (!this.synth) return [];
    // Only fetch English/localized voices for study notes
    return this.synth.getVoices().filter(v => v.lang.startsWith("en") || v.lang.startsWith("es"));
  }

  public static speak(
    text: string,
    voice: SpeechSynthesisVoice | null,
    rate: number = 1.0,
    onBoundary?: (charIndex: number, charLength: number) => void,
    onEnd?: () => void
  ) {
    if (!this.synth) return;
    this.synth.cancel(); // Stop any pending speech

    // Clean markdown notation from text to read gracefully
    const plainText = text
      .replace(/[#*`_~-]/g, " ")
      .replace(/\[.*?\]\(.*?\)/g, " ")
      .trim();

    this.utterance = new SpeechSynthesisUtterance(plainText);
    
    if (voice) {
      this.utterance.voice = voice;
    }
    
    this.utterance.rate = rate; // Speed control from slider
    this.utterance.pitch = 1.0;

    if (onBoundary) {
      this.utterance.onboundary = (event) => {
        if (event.name === "word") {
          onBoundary(event.charIndex, event.charLength || 5);
        }
      };
    }

    if (onEnd) {
      this.utterance.onend = onEnd;
      this.utterance.onerror = onEnd;
    }

    this.synth.speak(this.utterance);
  }

  public static pause() {
    if (this.synth) this.synth.pause();
  }

  public static resume() {
    if (this.synth) this.synth.resume();
  }

  public static stop() {
    if (this.synth) this.synth.cancel();
  }
}

// Clean file end without mock data fallback

