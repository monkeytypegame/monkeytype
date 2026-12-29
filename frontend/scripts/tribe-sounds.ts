/**
 * Writes Tribe's sounds (static/sound/tribe-sounds/*.wav), synthesized from
 * the notes below. Change a sound here, then:
 *
 *   npx tsx scripts/tribe-sounds.ts
 */
import fs from "node:fs";
import path from "node:path";

const OUT = path.resolve(import.meta.dirname, "../static/sound/tribe-sounds");
const SAMPLE_RATE = 44100;
// of every note's decay: lower is drier
const LENGTH = 0.3;

type Note = {
  /** seconds from the sound's start */
  at: number;
  note: string;
  gain: number;
  /** seconds until it's down to about a third, before LENGTH */
  decay: number;
  /** -1 (left) to 1 (right) */
  pan?: number;
  /** glides to this note */
  to?: string;
  /** seconds to fade in, instead of a short tap */
  attack?: number;
};

type Sound = {
  /** loudest 50 ms, 0 to 1 */
  level: number;
  notes: Note[];
};

function n(
  at: number,
  note: string,
  gain: number,
  decay: number,
  options: { pan?: number; to?: string; attack?: number } = {},
): Note {
  return { at, note, gain, decay, ...options };
}

const SOUNDS: Record<string, Sound> = {
  // big moments
  // starts like finish_win, just as loud
  match_win: {
    level: 0.14,
    notes: [
      n(0, "C4", 0.9, 0.15),
      n(0.1, "E4", 0.8, 0.3),
      n(0.2, "G4", 0.8, 0.35),
      n(0.3, "B4", 0.7, 0.4),
      n(0.4, "C4", 0.498, 0.8),
      n(0.4, "G4", 0.436, 0.8),
      n(0.4, "C5", 0.28, 0.75, { pan: -0.3 }),
      n(0.4, "E5", 0.28, 0.75, { pan: 0.3 }),
      n(0.4, "G5", 0.28, 0.75, { pan: -0.1 }),
      n(0.4, "B5", 0.28, 0.75, { pan: 0.2 }),
    ],
  },
  eliminated: {
    level: 0.127,
    notes: [
      n(0, "G4", 0.9, 0.2),
      n(0.17, "D#4", 0.9, 0.22),
      n(0.34, "C4", 1, 0.5),
      n(0.34, "G3", 0.6, 0.5),
    ],
  },

  // race
  start: {
    level: 0.14,
    notes: [
      n(0, "E4", 0.9, 0.2),
      n(0.12, "C4", 0.7, 0.2),
      n(0.12, "E4", 0.6, 0.2),
      n(0.24, "G4", 1, 0.35),
      n(0.24, "E4", 0.5, 0.35),
    ],
  },
  cd2: { level: 0.092, notes: [n(0, "C4", 1, 0.14)] },
  cd_go2: {
    level: 0.092,
    notes: [n(0, "G4", 1, 0.22), n(0, "C5", 0.4, 0.2)],
  },
  finish_timer: {
    level: 0.042,
    notes: [n(0, "D4", 1, 0.16), n(0.14, "G4", 0.7, 0.2)],
  },
  // finish_win, downwards
  finish: {
    level: 0.106,
    notes: [
      n(0, "B4", 0.7, 0.15),
      n(0.1, "G4", 0.8, 0.3),
      n(0.2, "E4", 0.8, 0.35),
      n(0.3, "C4", 0.9, 0.4),
    ],
  },
  finish_win: {
    level: 0.12,
    notes: [
      n(0, "C4", 0.9, 0.15),
      n(0.1, "E4", 0.8, 0.3),
      n(0.2, "G4", 0.8, 0.35),
      n(0.3, "B4", 0.7, 0.4),
    ],
  },

  // with the results
  health_loss: {
    level: 0.1,
    notes: [n(0, "C4", 1, 0.12, { to: "G3" }), n(0, "F#4", 0.3, 0.05)],
  },
  match_point: {
    level: 0.1,
    notes: [n(0, "E4", 0.9, 0.2), n(0.22, "F4", 1, 0.5)],
  },

  // room
  join: { level: 0.1, notes: [n(0, "C4", 0.9, 0.14), n(0.11, "E4", 1, 0.24)] },
  leave: { level: 0.1, notes: [n(0, "E4", 0.9, 0.14), n(0.11, "C4", 1, 0.24)] },
  ready: { level: 0.042, notes: [n(0, "G4", 1, 0.05, { to: "C5" })] },
  // every second of the room's countdowns: barely there
  timer_tick: { level: 0.006, notes: [n(0, "C4", 1, 0.03, { attack: 0.02 })] },
  chat: { level: 0.035, notes: [n(0, "A3", 1, 0.018, { to: "F4" })] },
  // two pops, softer than the chat
  quick_chat: {
    level: 0.018,
    notes: [
      n(0, "E4", 1, 0.013, { to: "A4" }),
      n(0.05, "G4", 0.9, 0.013, { to: "C5" }),
    ],
  },
  // the chat pop, then a ringing note
  chat_mention: {
    level: 0.055,
    notes: [n(0, "A3", 1, 0.018, { to: "F4" }), n(0.08, "C5", 0.8, 0.25)],
  },
  matchmaking_lost: {
    level: 0.09,
    notes: [n(0, "A3", 1, 0.4), n(0, "E3", 0.5, 0.4)],
  },
  // a chord closing down
  disconnected: {
    level: 0.11,
    notes: [
      n(0, "A4", 0.6, 0.4),
      n(0.05, "E4", 0.7, 0.4),
      n(0.1, "A3", 0.8, 0.4),
    ],
  },
  // the same chord, opening up
  connected: {
    level: 0.09,
    notes: [
      n(0, "A3", 0.8, 0.4),
      n(0.05, "E4", 0.7, 0.4),
      n(0.1, "A4", 0.6, 0.4),
    ],
  },
};

const NOTE_NAMES = "C C# D D# E F F# G G# A A# B".split(" ");

function getFrequency(note: string): number {
  const [, name, octave] = /^(\D+)(\d)$/.exec(note) ?? [];
  const index = NOTE_NAMES.indexOf(name ?? "");
  if (index === -1) throw new Error(`Unknown note: ${note}`);
  return 440 * 2 ** ((index + (Number(octave) + 1) * 12 - 69) / 12);
}

/** Shortened, but the shortest notes stay whole. */
function getDecay(note: Note): number {
  return Math.max(Math.min(note.decay, 0.05), note.decay * LENGTH);
}

/** Seconds until the quiet tail is down to about a third. */
function getTail(decay: number): number {
  return Math.max(decay * 2.5, 0.03);
}

/**
 * A note's loudness over time: eases in, rounds over into its decay and ends
 * in a quiet tail, so short notes don't sound cut off.
 */
function getEnvelope(
  t: number,
  decay: number,
  attack = Math.min(0.006, decay * 0.13),
): number {
  const easeIn = t < attack ? 0.5 - 0.5 * Math.cos((Math.PI * t) / attack) : 1;
  return (
    easeIn *
    (0.85 / Math.cosh(t / decay) + 0.15 * Math.exp(-t / getTail(decay)))
  );
}

/** A soft sine with a little of its harmonics at the start. */
function addNote(channels: Float64Array[], note: Note): void {
  const from = getFrequency(note.note);
  const to = note.to === undefined ? from : getFrequency(note.to);
  const angle = (((note.pan ?? 0) + 1) * Math.PI) / 4;
  const gains = [Math.cos(angle), Math.sin(angle)];
  const decay = getDecay(note);
  let phase = 0;
  const start = Math.floor(note.at * SAMPLE_RATE);
  for (let i = start; i < (channels[0]?.length ?? 0); i++) {
    const t = i / SAMPLE_RATE - note.at;
    const glide = Math.min(1, t / (decay * 1.2));
    phase += (2 * Math.PI * from * (to / from) ** glide) / SAMPLE_RATE;
    const envelope = getEnvelope(t, decay, note.attack);
    const harmonics = Math.exp(-t / (decay * 0.27));
    const value =
      Math.sin(phase) +
      harmonics *
        (0.12 * Math.sin(2 * phase) +
          0.07 * Math.sin(3 * phase) +
          0.25 * Math.sin(phase / 2));
    channels.forEach((channel, c) => {
      channel[i] =
        (channel[i] ?? 0) + note.gain * envelope * value * (gains[c] ?? 0);
    });
  }
}

function render(sound: Sound): Float64Array[] {
  const longest = Math.max(
    ...sound.notes.map((note) => note.at + getTail(getDecay(note)) * 5),
  );
  const length = Math.ceil((longest + 0.15) * SAMPLE_RATE);
  const channels = [new Float64Array(length), new Float64Array(length)];
  for (const note of sound.notes) addNote(channels, note);

  const mono = (i: number): number =>
    ((channels[0]?.[i] ?? 0) + (channels[1]?.[i] ?? 0)) / 2;
  const window = Math.floor(SAMPLE_RATE / 20);
  let loudest = 0;
  for (let i = 0; i + window < length; i += window) {
    let sum = 0;
    for (let j = i; j < i + window; j++) sum += mono(j) ** 2;
    loudest = Math.max(loudest, Math.sqrt(sum / window));
  }
  // ends once it's too quiet to hear
  let end = length;
  while (end > 1 && Math.abs(mono(end - 1)) < loudest * 0.01) {
    end--;
  }
  // to silence over most of the last note, whatever its length
  const lastNoteAt = Math.max(...sound.notes.map((note) => note.at));
  const fade = 0.7 * (end - lastNoteAt * SAMPLE_RATE);
  return channels.map((channel) =>
    channel
      .slice(0, end)
      .map(
        (value, i) =>
          ((value * sound.level) / loudest) *
          (0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, (end - i) / fade))),
      ),
  );
}

/** 16 bit wav, mono if both sides are the same. */
function toWav([left, right]: Float64Array[]): Buffer {
  if (left === undefined || right === undefined) throw new Error("No sound");
  const channels = left.every(
    (value, i) => Math.abs(value - (right[i] ?? 0)) < 1e-6,
  )
    ? [left]
    : [left, right];
  const frame = channels.length * 2;
  const size = left.length * frame;
  const buffer = Buffer.alloc(44 + size);
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + size, 4);
  buffer.write("WAVEfmt ", 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(channels.length, 22);
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(SAMPLE_RATE * frame, 28);
  buffer.writeUInt16LE(frame, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(size, 40);
  channels.forEach((channel, c) => {
    channel.forEach((value, i) => {
      const clamped = Math.max(-1, Math.min(1, value));
      buffer.writeInt16LE(Math.round(clamped * 32767), 44 + i * frame + c * 2);
    });
  });
  return buffer;
}

for (const [name, sound] of Object.entries(SOUNDS)) {
  fs.writeFileSync(path.join(OUT, `${name}.wav`), toWav(render(sound)));
}
console.log(`Wrote ${Object.keys(SOUNDS).length} sounds to ${OUT}`);
