/** Tarayıcı yerel, ücretsiz konuşma tanıma (Web Speech API) ve sesli okuma yardımcıları. */

interface SpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}
interface SpeechRecognitionResult {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternative;
}
interface SpeechRecognitionResultList {
  length: number;
  [index: number]: SpeechRecognitionResult;
}
interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: SpeechRecognitionResultList;
}
interface SpeechRecognitionErrorEventLike {
  error: string;
  message?: string;
}
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function isVoiceSupported(): boolean {
  return getCtor() !== null;
}

export interface VoiceSessionOptions {
  lang?: string;
  onInterim: (text: string) => void;
  onFinal?: (text: string) => void;
  onError: (message: string) => void;
  onEnd: () => void;
  onStart?: () => void;
}

export interface VoiceSession {
  start: () => void;
  stop: () => void;
  abort: () => void;
}

export function createVoiceSession(opts: VoiceSessionOptions): VoiceSession | null {
  const Ctor = getCtor();
  if (!Ctor) return null;
  const rec = new Ctor();
  rec.lang = opts.lang || 'tr-TR';
  rec.continuous = true;
  rec.interimResults = true;
  rec.maxAlternatives = 1;

  let finalText = '';
  rec.onstart = () => opts.onStart?.();
  rec.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      const transcript = r[0]?.transcript ?? '';
      if (r.isFinal) finalText += transcript + ' ';
      else interim += transcript;
    }
    opts.onInterim((finalText + interim).trim());
    if (finalText.trim()) opts.onFinal?.(finalText.trim());
  };
  rec.onerror = (e) => {
    const messages: Record<string, string> = {
      'not-allowed': 'Mikrofon izni verilmedi. Tarayıcı ayarlarından izin açın.',
      'service-not-allowed': 'Ses tanıma servisi kullanılamıyor.',
      'no-speech': 'Ses algılanamadı. Mikrofona yakın konuşup tekrar deneyin.',
      network: 'Ses tanıma için internet bağlantısı gerekiyor.',
      aborted: '',
    };
    const msg = messages[e.error] ?? 'Ses tanıma sırasında bir sorun oluştu.';
    if (msg) opts.onError(msg);
  };
  rec.onend = () => opts.onEnd();

  return {
    start: () => {
      finalText = '';
      try {
        rec.start();
      } catch {
        opts.onError('Ses kaydı başlatılamadı. Tekrar deneyin.');
      }
    },
    stop: () => {
      try {
        rec.stop();
      } catch {
        // zaten durmuş
      }
    },
    abort: () => {
      try {
        rec.abort();
      } catch {
        // yoksay
      }
    },
  };
}

/** Yanıtı tarayıcıdan ücretsiz sesli okur. */
export function speakText(text: string, onEnd?: () => void): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
  try {
    window.speechSynthesis.cancel();
    // Markdown işaretlerini temizle, bağlantıları sadeleştir.
    const clean = text
      .replace(/```[\s\S]*?```/g, ' kod bloğu ')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/[#*_>`~|]/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
    const u = new SpeechSynthesisUtterance(clean.slice(0, 6000));
    const trVoice = window.speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith('tr'));
    if (trVoice) u.voice = trVoice;
    u.lang = trVoice?.lang || 'tr-TR';
    u.rate = 1;
    if (onEnd) u.onend = onEnd;
    window.speechSynthesis.speak(u);
    return true;
  } catch {
    return false;
  }
}

export function stopSpeaking(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}
