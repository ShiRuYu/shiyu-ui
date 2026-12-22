import { computed, ref } from 'vue';

import { listConversations } from '#/features/conversation';

export interface ConversationListItem {
  id: string;
  model?: string;
  platform?: string;
  sceneType?: string;
  title?: string;
}

const CONVERSATION_PAGE_SIZE = 50;

/** Owns the conversation/branch list and the active conversation identity. */
export function useConversationSelection(options: {
  onListError?: () => void;
} = {}) {
  const conversations = ref<ConversationListItem[]>([]);
  const branches = ref<ConversationListItem[]>([]);
  const activeConversationId = ref<string>();
  const switchingConversation = ref(false);
  const loadingMoreConversations = ref(false);
  const conversationsExhausted = ref(false);
  const hasMoreConversations = computed(
    () => !conversationsExhausted.value && conversations.value.length > 0,
  );
  let disposed = false;

  function markDisposed() {
    disposed = true;
  }

  /** Keeps the first occurrence of each conversation id. */
  function uniqueById(items: ConversationListItem[]) {
    const seen = new Set<string>();
    return items.filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  }

  async function loadConversationList() {
    try {
      const result =
        (await listConversations(0, CONVERSATION_PAGE_SIZE)) ?? [];
      if (disposed) return;
      conversations.value = uniqueById(result);
      conversationsExhausted.value =
        result.length < CONVERSATION_PAGE_SIZE;
    } catch {
      options.onListError?.();
    }
  }

  async function loadMoreConversations() {
    if (loadingMoreConversations.value || conversationsExhausted.value)
      return;
    loadingMoreConversations.value = true;
    try {
      const result =
        (await listConversations(
          conversations.value.length,
          CONVERSATION_PAGE_SIZE,
        )) ?? [];
      if (disposed) return;
      // Prepending a just-created conversation shifts offsets, so a later
      // page can repeat an already-listed id; never show it twice.
      conversations.value = uniqueById([...conversations.value, ...result]);
      if (result.length < CONVERSATION_PAGE_SIZE)
        conversationsExhausted.value = true;
    } catch {
      options.onListError?.();
    } finally {
      if (!disposed) loadingMoreConversations.value = false;
    }
  }

  function prependConversation(conversation: ConversationListItem) {
    // An idempotent replay can return a conversation the list already
    // holds; move it to the top instead of listing it twice.
    conversations.value = uniqueById([conversation, ...conversations.value]);
  }

  function setActiveConversation(
    id: string,
    loadedBranches: ConversationListItem[],
  ) {
    activeConversationId.value = id;
    branches.value = loadedBranches;
  }

  /** Clears the selection for a brand-new conversation. */
  function resetSelection() {
    activeConversationId.value = undefined;
    branches.value = [];
  }

  function findConversation(id: string) {
    return (
      conversations.value.find((item) => item.id === id) ??
      branches.value.find((item) => item.id === id)
    );
  }

  return {
    activeConversationId,
    branches,
    conversations,
    conversationsExhausted,
    findConversation,
    hasMoreConversations,
    loadConversationList,
    loadMoreConversations,
    loadingMoreConversations,
    markDisposed,
    prependConversation,
    resetSelection,
    setActiveConversation,
    switchingConversation,
  };
}
