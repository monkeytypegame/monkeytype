import { createSignal } from "solid-js";

const STORAGE_KEY = "adminSession";

type Session = { token: string; expiresAt: number };

function readStored(): Session | null {
  try {
    const stored = JSON.parse(
      localStorage.getItem(STORAGE_KEY) ?? "null",
    ) as Session | null;
    return stored !== null && stored.expiresAt > Date.now() ? stored : null;
  } catch {
    return null;
  }
}

const [getSession, setSession] = createSignal<Session | null>(readStored());
export { getSession };

export function startSession(session: Session): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  setSession(session);
}

/** Keeps another session that was started meanwhile, also in another tab. */
export function endSession(token: string): void {
  const stored = readStored();
  if (stored !== null && stored.token !== token) {
    // already there if it was started in this tab
    if (getSession()?.token !== stored.token) setSession(stored);
    return;
  }
  localStorage.removeItem(STORAGE_KEY);
  setSession(null);
}

// signing out in one tab signs out all of them
window.addEventListener("storage", (event) => {
  if (event.key === STORAGE_KEY) setSession(readStored());
});
