// Short chat sounds made with Web Audio, so no sound files are needed.
// Each tone: [wave, start volume, end time, [[time, frequency, glide?], …]]
const TONES = {
  sent: [['triangle', 0.03, 0.05, [[0, 400], [0.05, 80, true]]]],
  chime: [['sine', 0.05, 0.22, [[0, 523.25], [0.12, 783.99, true]]], ['sine', 0.05, 0.22, [[0, 659.25], [0.12, 1046.5, true]]]],
  bubble: [['sine', 0.04, 0.08, [[0, 600], [0.08, 1200, true]]]],
  retro: [['square', 0.02, 0.2, [[0, 300], [0.06, 600], [0.12, 900]]]],
};
let audio;

export function playChatSound(kind) {
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    const now = audio.currentTime;
    for (const [wave, volume, end, notes] of TONES[kind] || TONES.chime) {
      const tone = audio.createOscillator();
      const gain = audio.createGain();
      tone.type = wave;
      for (const [at, hz, glide] of notes) tone.frequency[glide ? 'exponentialRampToValueAtTime' : 'setValueAtTime'](hz, now + at);
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + end);
      tone.connect(gain).connect(audio.destination);
      tone.start();
      tone.stop(now + end);
    }
  } catch (e) {
    console.warn('The chat sound could not be played', e);
  }
}
