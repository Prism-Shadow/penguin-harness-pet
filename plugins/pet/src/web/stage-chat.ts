/** A turn owns the reply bubble independently of ambient speech and its timer. */
interface StageChat {
  draft: string;
  error: string | null;
  reply: string | null;
  pending: { submitted: string | null; partial: string } | null;
}

export const emptyChat: StageChat = { draft: "", error: null, reply: null, pending: null };

type ChatAction =
  | { type: "edit"; text: string }
  | { type: "start"; fromComposer: boolean }
  | { type: "delta" | "success" | "failure"; text: string }
  | { type: "expire" | "dismissError" | "reset" };

export function stageChat(state: StageChat, action: ChatAction): StageChat {
  switch (action.type) {
    case "edit":
      return { ...state, draft: action.text, error: null };
    case "start":
      return {
        ...state,
        draft: action.fromComposer ? "" : state.draft,
        error: null,
        pending: { submitted: action.fromComposer ? state.draft : null, partial: "" },
      };
    case "delta":
      return state.pending
        ? { ...state, pending: { ...state.pending, partial: action.text } }
        : state;
    case "success":
      return { ...state, pending: null, reply: action.text };
    case "failure":
      return {
        draft: state.draft || state.pending?.submitted || "",
        error: action.text,
        reply: state.pending?.partial || state.reply,
        pending: null,
      };
    case "expire":
      return state.pending ? state : { ...state, reply: null };
    case "dismissError":
      return { ...state, error: null };
    case "reset":
      return { ...emptyChat, draft: state.draft || state.pending?.submitted || "" };
  }
}

export function chatBubble(chat: StageChat): string | null {
  return chat.pending ? chat.pending.partial || "…" : chat.reply;
}
