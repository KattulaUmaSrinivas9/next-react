const SESSION_EVENT = "chat-session-change";
const SESSION_STORAGE_KEY = "chat-session-change";

type SessionChange = { authenticated: boolean };

export function announceChatSessionChange(authenticated: boolean) {
  if (typeof window === "undefined") return;
  const detail: SessionChange = { authenticated };
  window.dispatchEvent(new CustomEvent<SessionChange>(SESSION_EVENT, { detail }));
  try {
    window.localStorage.setItem(SESSION_STORAGE_KEY, `${Date.now()}:${authenticated ? "1" : "0"}`);
  } catch {
    // Same-tab listeners still receive the custom event if storage is unavailable.
  }
}

export function listenForChatSessionChange(listener: (authenticated: boolean) => void) {
  if (typeof window === "undefined") return () => undefined;

  const onSessionChange = (event: Event) => {
    const detail = (event as CustomEvent<SessionChange>).detail;
    if (typeof detail?.authenticated === "boolean") listener(detail.authenticated);
  };
  const onStorageChange = (event: StorageEvent) => {
    if (event.key !== SESSION_STORAGE_KEY || !event.newValue) return;
    listener(event.newValue.endsWith(":1"));
  };

  window.addEventListener(SESSION_EVENT, onSessionChange);
  window.addEventListener("storage", onStorageChange);
  return () => {
    window.removeEventListener(SESSION_EVENT, onSessionChange);
    window.removeEventListener("storage", onStorageChange);
  };
}
