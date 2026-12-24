import { generateAI, generateStreamAI, type AIChatMessage } from "./pipeline";
import { sanitizeInput } from "../../utils/sanitize";
import { buildLunaSystemPrompt, LUNA_TEMPERATURE } from "./lunaPolicy";

type ChatHistoryEntry = { role: 'user' | 'model'; parts: { text: string }[] };

function toStructuredMessages(
  history: ChatHistoryEntry[],
  currentMessage: string
): AIChatMessage[] {
  const messages: AIChatMessage[] = [];

  for (const entry of history) {
    const raw = entry.parts.map((p) => p.text).join('').trim();
    if (!raw) continue;
    const role: 'user' | 'assistant' = entry.role === 'model' ? 'assistant' : 'user';
    const content = role === 'user' ? sanitizeInput(raw) : raw;
    if (content.trim()) {
      messages.push({ role, content });
    }
  }

  const sanitizedCurrent = sanitizeInput(currentMessage).trim();
  if (sanitizedCurrent) {
    messages.push({ role: 'user', content: sanitizedCurrent });
  }

  return messages;
}

function getIncompleteNotice(finishReason?: string): string | null {
  if (finishReason === 'length') {
    return '\n\n*[Response was cut short by the output limit — ask me to continue if you want the rest.]*';
  }
  if (finishReason === 'content_filter') {
    return '\n\n*[Response was stopped by the content safety filter.]*';
  }
  if (finishReason === 'unknown') {
    return '\n\n*[Response ended unexpectedly before completing. Please try again.]*';
  }
  return null;
}

/**
 * Non-streaming chatbot (Luna)
 */
export const sendChatMessage = async (
  message: string,
  history: ChatHistoryEntry[],
  language: string = 'English',
  userContext?: string
): Promise<string> => {
  const sanitizedUserContext = userContext ? sanitizeInput(userContext) : undefined;
  const systemPrompt = buildLunaSystemPrompt(language, sanitizedUserContext);
  const sanitizedMessage = sanitizeInput(message);
  const messages = toStructuredMessages(history, message);

  try {
    const response = await generateAI({
      task: 'chatbot',
      prompt: sanitizedMessage,
      systemPrompt,
      messages,
      options: {
        temperature: LUNA_TEMPERATURE,
      },
    });

    if (response.text) {
      const notice = getIncompleteNotice(response.finishReason);
      return notice ? response.text + notice : response.text;
    }
  } catch (error: any) {
    console.warn(`[ChatBot] AI generation failed:`, error?.message || error);
    return `I'm having trouble connecting right now (${error?.message || 'Unknown error'}). Please try again in a moment.`;
  }

  return `I'm having trouble connecting right now. Please try again in a moment.`;
};

/**
 * STREAMING chatbot (Luna)
 */
export const sendChatMessageStreaming = async (
  message: string,
  history: ChatHistoryEntry[],
  onChunk: (accumulatedText: string) => void,
  language: string = 'English',
  userContext?: string,
  overrideSystemPrompt?: string
): Promise<string> => {
  const sanitizedUserContext = userContext ? sanitizeInput(userContext) : undefined;
  const systemPrompt = overrideSystemPrompt?.trim() || buildLunaSystemPrompt(language, sanitizedUserContext);
  const sanitizedMessage = sanitizeInput(message);
  const messages = toStructuredMessages(history, message);

  try {
    let accumulated = '';
    let finalFinishReason: string | undefined;
    let noticeAppended = false;

    for await (const chunk of generateStreamAI({
      task: 'chatbot',
      prompt: sanitizedMessage,
      systemPrompt,
      messages,
      options: {
        temperature: LUNA_TEMPERATURE,
      },
    })) {
      if (chunk.textDelta) {
        accumulated += chunk.textDelta;
        onChunk(accumulated);
      }

      if (chunk.isComplete) {
        finalFinishReason = chunk.finishReason;
        const notice = !noticeAppended ? getIncompleteNotice(chunk.finishReason) : null;
        if (notice && accumulated) {
          noticeAppended = true;
          accumulated += notice;
          onChunk(accumulated);
        }
      }
    }

    if (accumulated) {
      if (!noticeAppended && !finalFinishReason) {
        const notice = getIncompleteNotice('unknown');
        if (notice) {
          noticeAppended = true;
          accumulated += notice;
          onChunk(accumulated);
        }
      }
      return accumulated;
    }
  } catch (error: any) {
    console.warn(`[ChatBotStream] Streaming failed:`, error?.message || error);
  }

  const errorMsg = "I'm having trouble connecting right now. Please try again in a moment.";
  onChunk(errorMsg);
  return errorMsg;
};
