/**
 * Spoken-word timing for the intro, in seconds of audio time.
 *
 * These were estimated from an acoustic analysis of
 * public/audio/intro-hell-answers.mp3 (hard silent gaps at ~13.88s, 14.38s,
 * 14.72s and 15.58s, voiced onsets at ~12.45s, 14.10s, 14.9s, 15.8s and 21.75s).
 * To lock every word exactly, open tools/sync-tuner.html in a browser, tap along
 * once, and paste the JSON it produces over SPEECH_TIMES below.
 */
export const SPEECH_TIMES = {
  hell: 12.45,
  answers: 12.95,
  to: 13.5,
  me: 13.68,
  meEnd: 13.88, // the hard cut after "ME,"
  for: 14.1,
  i: 14.5,
  iEnd: 15.58, // the hard cut after "I"
  am: 15.8,
  amEnd: 16.95,
  doom: 21.76, // the final hit
};
