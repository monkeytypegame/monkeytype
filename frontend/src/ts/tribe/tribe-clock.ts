import TribeSocket from "./tribe-socket";

const SAMPLES = 5;

/** server clock minus local clock, in ms */
let offset = 0;

/**
 * Estimates the server's clock from a few round trips, keeping the fastest:
 * its reply is the least skewed by network delay.
 */
export async function syncClock(): Promise<void> {
  let bestRoundTrip = Infinity;
  for (let i = 0; i < SAMPLES; i++) {
    const sent = Date.now();
    const { serverTime } = await TribeSocket.out.system.time();
    const received = Date.now();
    const roundTrip = received - sent;
    if (roundTrip < bestRoundTrip) {
      bestRoundTrip = roundTrip;
      offset = serverTime - (sent + received) / 2;
    }
  }
}

/** the server's Date.now(), estimated */
export function serverNow(): number {
  return Date.now() + offset;
}
