/**
 * Writes Tribe's sounds (static/sound/tribe-sounds/*.wav), synthesized from
 * the notes below. Change a sound here, then:
 *
 *   npx tsx scripts/tribe-sounds.ts
 */
import fs from "node:fs";
import path from "node:path";

const OUT = path.resolve(import.meta.dirname, "../static/sound/tribe-sounds");
// the highest harmonic is under 5 kHz
const SAMPLE_RATE = 22050;
// of every note's decay: lower is drier
const LENGTH = 0.4;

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
  options: { pan?: number; to?: string } = {},
): Note {
  return { at, note, gain, decay, ...options };
}

const SOUNDS: Record<string, Sound> = {
  // big moments
  match_found: {
    level: 0.14,
    notes: [
      n(0, "C4", 0.9, 0.16),
      n(0.09, "G4", 0.9, 0.18, { pan: -0.2 }),
      n(0.18, "C5", 0.9, 0.2, { pan: 0.2 }),
      n(0.27, "E5", 1, 0.42),
      n(0.27, "C5", 0.5, 0.42),
    ],
  },
  match_win: {
    level: 0.14,
    notes: [
      n(0, "C4", 0.8, 0.2, { pan: -0.3 }),
      n(0.1, "E4", 0.8, 0.2, { pan: 0.3 }),
      n(0.2, "G4", 0.8, 0.2, { pan: -0.2 }),
      n(0.3, "B4", 0.8, 0.22, { pan: 0.2 }),
      n(0.44, "C4", 0.8, 0.8),
      n(0.44, "G4", 0.7, 0.8),
      n(0.44, "C5", 0.45, 0.75, { pan: -0.3 }),
      n(0.452, "E5", 0.45, 0.75, { pan: 0.3 }),
      n(0.464, "G5", 0.45, 0.75, { pan: -0.1 }),
      n(0.476, "B5", 0.45, 0.75, { pan: 0.2 }),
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
  own_finish: {
    level: 0.08,
    notes: [n(0, "G4", 0.9, 0.07), n(0.07, "C5", 1, 0.16)],
  },
  player_finish: {
    level: 0.035,
    notes: [n(0, "E4", 1, 0.05, { to: "G4" })],
  },
  finish: {
    level: 0.106,
    notes: [
      n(0, "G4", 0.9, 0.16),
      n(0.13, "E4", 0.9, 0.3),
      n(0.13, "C4", 0.7, 0.3),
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
  crown: {
    level: 0.065,
    notes: [
      n(0, "G5", 0.7, 0.08, { pan: -0.3 }),
      n(0.06, "B5", 0.7, 0.08, { pan: 0.3 }),
      n(0.12, "D6", 0.7, 0.1, { pan: -0.2 }),
      n(0.18, "G6", 0.6, 0.3, { pan: 0.2 }),
    ],
  },

  // room
  join: { level: 0.1, notes: [n(0, "C4", 0.9, 0.14), n(0.11, "E4", 1, 0.24)] },
  leave: { level: 0.1, notes: [n(0, "E4", 0.9, 0.14), n(0.11, "C4", 1, 0.24)] },
  ready: { level: 0.042, notes: [n(0, "G4", 1, 0.05, { to: "C5" })] },
  ready_timer: { level: 0.05, notes: [n(0, "A4", 1, 0.06)] },
  room_settings: {
    level: 0.042,
    notes: [n(0, "D5", 0.8, 0.035), n(0.06, "A4", 0.8, 0.05)],
  },
  chat: { level: 0.035, notes: [n(0, "E4", 1, 0.045, { to: "C5" })] },
  quick_chat: { level: 0.021, notes: [n(0, "C4", 1, 0.045, { to: "G4" })] },
  chat_mention: {
    level: 0.078,
    notes: [n(0, "C5", 0.9, 0.09), n(0.09, "G5", 1, 0.18)],
  },
  matchmaking_lost: {
    level: 0.09,
    notes: [n(0, "A3", 1, 0.4), n(0, "E3", 0.5, 0.4)],
  },
  disconnected: {
    level: 0.11,
    notes: [n(0, "E4", 0.9, 0.2), n(0.2, "A3", 1, 0.4)],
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
    const envelope = (1 - Math.exp(-t / 0.005)) * Math.exp(-t / decay);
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
    ...sound.notes.map((note) => note.at + getDecay(note) * 5),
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
  while (end > 1 && Math.abs(mono(end - 1)) < loudest * 0.02) {
    end--;
  }
  const fade = Math.min(0.03 * SAMPLE_RATE, end / 3);
  return channels.map((channel) =>
    channel
      .slice(0, end)
      .map(
        (value, i) =>
          ((value * sound.level) / loudest) * Math.min(1, (end - i) / fade),
      ),
  );
}

/** 16 bit stereo wav. */
function toWav(channels: Float64Array[]): Buffer {
  const length = channels[0]?.length ?? 0;
  const buffer = Buffer.alloc(44 + length * 4);
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + length * 4, 4);
  buffer.write("WAVEfmt ", 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(2, 22);
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(SAMPLE_RATE * 4, 28);
  buffer.writeUInt16LE(4, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(length * 4, 40);
  channels.forEach((channel, c) => {
    channel.forEach((value, i) => {
      const clamped = Math.max(-1, Math.min(1, value));
      buffer.writeInt16LE(Math.round(clamped * 32767), 44 + i * 4 + c * 2);
    });
  });
  return buffer;
}

for (const [name, sound] of Object.entries(SOUNDS)) {
  fs.writeFileSync(path.join(OUT, `${name}.wav`), toWav(render(sound)));
}
console.log(`Wrote ${Object.keys(SOUNDS).length} sounds to ${OUT}`);
