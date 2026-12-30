import recordedClips from './announcementClips.json';
import { announcementText, clipNames } from './announcementFormat';

// Add filenames here only after reviewing the corresponding recordings.
const availableClips = new Set(recordedClips);
let pending = Promise.resolve();

function playClip(name) {
  return new Promise((resolve, reject) => {
    const audio = new Audio(`${import.meta.env.BASE_URL}audio/hi/${name}`);
    audio.onended = resolve;
    audio.onerror = reject;
    audio.play().catch(reject);
  });
}

function speak(text) {
  return new Promise(resolve => {
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) { resolve(); return; }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'hi-IN';
    utterance.rate = 0.9;
    utterance.onend = resolve;
    utterance.onerror = resolve;
    window.speechSynthesis.speak(utterance);
  });
}

export function queueAnnouncement(order) {
  pending = pending.catch(() => {}).then(async () => {
    const clips = clipNames(order, availableClips);
    if (clips.length && clips.every(name => availableClips.has(name))) {
      try {
        for (const name of clips) await playClip(name);
        return;
      } catch {
        // Use a complete spoken announcement if a recording cannot play.
      }
    }
    await speak(announcementText(order));
  });
  return pending;
}

export function enableSound() {
  // Called from the user's tap so mobile browsers can start speech.
  pending = pending.catch(() => {}).then(() => speak('आवाज़ चालू है।'));
  return pending;
}
