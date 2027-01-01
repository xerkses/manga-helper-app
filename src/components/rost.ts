// Uppläsning med enhetens egen röst. Röster som skickar texten till en server används inte.
import { el, icon } from "../utils/dom.ts";

const synth: SpeechSynthesis | undefined = window.speechSynthesis;   // saknas i en del webbläsare
synth?.getVoices();   // en del webbläsare hämtar listan först när någon frågar

export function stopSpeaking() { synth?.cancel(); }

function speak(text: string) {
  if (!synth) return false;
  const voices = synth.getVoices(), voice = voices.find(v => /^ja\b/i.test(v.lang) && v.localService);
  // iPhone kan ge en tom lista första gången, men dess röster finns alltid på enheten
  const appleVoice = !voices.length && /Apple/.test(navigator.vendor);
  if (!voice && !appleVoice) return false;
  const speech = new SpeechSynthesisUtterance(text);
  speech.lang = "ja-JP";
  speech.rate = .8;
  if (voice) speech.voice = voice;
  synth.cancel();
  synth.speak(speech);
  return true;
}

export function listenButton(text: string, label: string) {
  const button = el("button", { className: "listen", ariaLabel: label }, icon("sound"));
  button.onclick = () => {
    if (!speak(text)) button.replaceWith(el("small", { textContent: "Enheten saknar en egen japansk röst." }));
  };
  return button;
}
