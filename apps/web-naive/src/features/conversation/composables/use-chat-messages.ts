import type { ChatApi } from '#/features/conversation/api/chat';

import { reactive, ref } from 'vue';

import { editMessage } from '#/features/conversation';

export interface ChatMessage {
  appId?: string;
  content: string;
  id: string;
  persisted: boolean;
  progress?: string;
  role: 'assistant' | 'system' | 'tool' | 'user';
  reasoning?: string;
  status?: 'error' | 'streaming';
  usage?: ChatApi.GenerationUsage;
}

/** The backend caps message listing at 1000 rows and has no offset. */
export const MESSAGE_LIST_LIMIT = 1000;

function toChatMessage(item: ChatApi.ConversationMessage): ChatMessage {
  return {
    id: item.id,
    persisted: true,
    role: item.role.toLowerCase() as ChatMessage['role'],
    content: (item.contentParts ?? [])
      .map((part) => part.text ?? '')
      .join(''),
    appId:
      typeof item.toolCall?.appId === 'string'
        ? item.toolCall.appId
        : undefined,
    status:
      item.toolCall?.status === 'FAILED' ||
      item.toolCall?.status === 'CANCELLED'
        ? 'error'
        : undefined,
  };
}

/** Owns the message list, the composer input, and message editing. */
export function useChatMessages() {
  const messages = ref<ChatMessage[]>([]);
  const input = ref('');
  const editingMessageId = ref<string>();
  const editingText = ref('');
  const messageListTruncated = ref(false);
  const lastUsage = ref<ChatApi.GenerationUsage>();
  let messageId = 0;

  function nextLocalId() {
    return `local-${++messageId}`;
  }

  function createLocalMessage(
    role: ChatMessage['role'],
    content = '',
  ): ChatMessage {
    return reactive<ChatMessage>({
      content,
      id: nextLocalId(),
      persisted: false,
      role,
    });
  }

  function setMessagesFromRemote(remote: ChatApi.ConversationMessage[]) {
    messages.value = (remote ?? []).map(toChatMessage);
    // The list is newest-first capped at the limit, so a full page means
    // older messages were dropped server-side.
    messageListTruncated.value = (remote ?? []).length >= MESSAGE_LIST_LIMIT;
  }

  function lastAgentAppId() {
    return messages.value
      .toReversed()
      .find((item) => item.appId)?.appId;
  }

  function resetMessages() {
    messages.value = [];
    editingMessageId.value = undefined;
    editingText.value = '';
    messageListTruncated.value = false;
    lastUsage.value = undefined;
  }

  function beginEdit(message: ChatMessage) {
    if (!message.persisted) return;
    editingMessageId.value = message.id;
    editingText.value = message.content;
  }

  /**
   * Saves an edit by updating the edited message in place from the returned
   * message instead of reloading the whole conversation. Returns true when
   * saved, false when the save failed, and undefined when there was nothing
   * to save.
   */
  async function saveEdit(): Promise<boolean | undefined> {
    if (!editingMessageId.value || !editingText.value.trim())
      return undefined;
    const message = messages.value.find(
      (item) => item.id === editingMessageId.value && item.role === 'user',
    );
    if (!message?.persisted) return undefined;
    try {
      const edited = await editMessage(
        message.id,
        editingText.value.trim(),
      );
      if (edited) {
        message.content =
          (edited.contentParts ?? [])
            .map((part) => part.text ?? '')
            .join('') || editingText.value.trim();
        if (edited.id) message.id = edited.id;
        message.persisted = true;
      }
      editingMessageId.value = undefined;
      editingText.value = '';
      return true;
    } catch {
      return false;
    }
  }

  return {
    beginEdit,
    createLocalMessage,
    editingMessageId,
    editingText,
    input,
    lastAgentAppId,
    lastUsage,
    messageListTruncated,
    messages,
    resetMessages,
    saveEdit,
    setMessagesFromRemote,
  };
}
