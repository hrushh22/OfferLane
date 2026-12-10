/** The browser's own speech voice and speech recognition. Both are optional. */
export function speak(text: string, muted: boolean, onSpeaking: (speaking: boolean) => void, onWord: (end: number) => void = () => {}): () => void {
  const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    window.clearTimeout(timer);
    onWord(text.length);
    onSpeaking(false);
  };
  const words = text.split(/\s+/).length;
  onSpeaking(true);
  onWord(muted || !synth ? text.length : 0);
  // Some browsers never report the end, and a muted question still needs the mouth to stop.
  const timer = window.setTimeout(finish, muted || !synth ? Math.min(words * 280, 8000) : words * 600 + 3000);
  if (synth && !muted) {
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-US";
    utterance.rate = 0.98;
    utterance.onend = utterance.onerror = finish;
    utterance.onboundary = (event) => {
      const space = text.indexOf(" ", event.charIndex);
      onWord(space < 0 ? text.length : space);
    };
    synth.speak(utterance);
  }
  return () => {
    finish();
    synth?.cancel();
  };
}

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: (event: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
  start(): void;
  stop(): void;
}

const recognitionClass = () => {
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

export const canListen = () => typeof window !== "undefined" && Boolean(recognitionClass());

export function listen(onText: (text: string) => void, onStop: (error?: string) => void, onPartial: (text: string) => void = () => {}): () => void {
  const Class = recognitionClass();
  if (!Class) {
    onStop("This browser has no speech recognition.");
    return () => {};
  }
  const recognition = new Class();
  recognition.lang = "en-US";
  recognition.continuous = true;
  recognition.interimResults = true;
  let error: string | undefined;
  recognition.onresult = (event) => {
    let partial = "";
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i]!;
      if (result.isFinal) onText(result[0]!.transcript.trim());
      else partial += result[0]!.transcript;
    }
    onPartial(partial.trim());
  };
  recognition.onerror = (event) => {
    error = event.error === "not-allowed" ? "The microphone was not allowed." : "The microphone stopped. You can type instead.";
  };
  recognition.onend = () => {
    onPartial("");
    onStop(error);
  };
  recognition.start();
  return () => recognition.stop();
}
