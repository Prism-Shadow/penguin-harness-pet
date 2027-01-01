/** Same-origin workbenches ask the outer stage to focus a single pet's composer. */
const CHAT_EVENT = "penguin:pet-open-chat";

export function requestPetChat(petId: string): boolean {
  try {
    const target = window.top ?? window;
    return !target.dispatchEvent(new CustomEvent(CHAT_EVENT, { detail: petId, cancelable: true }));
  } catch {
    return false;
  }
}

export function onPetChat(petId: string, open: () => void, close: () => void) {
  const handle = (event: Event) => {
    if ((event as CustomEvent).detail === petId) {
      event.preventDefault();
      open();
    } else {
      close();
    }
  };
  window.addEventListener(CHAT_EVENT, handle);
  return () => window.removeEventListener(CHAT_EVENT, handle);
}
