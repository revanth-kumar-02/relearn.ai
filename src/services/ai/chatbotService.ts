import { generateAI, generateStreamAI, type AIChatMessage } from "./pipeline";
import { sanitizeInput } from "../../utils/sanitize";
import { buildLunaSystemPrompt, LUNA_TEMPERATURE } from "./lunaPolicy";
import {
  validateLunaResponse,
  buildValidationRetryPrompt,
} from "./lunaCodeValidator";

const MAX_VALIDATION_RETRIES = 1;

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
    // Skip previously flagged incomplete/broken assistant messages so they don't poison follow-ups.
    if (role === 'assistant' && raw.includes(VALIDATION_FAILURE_NOTICE.trim())) {
      continue;
    }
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

const VALIDATION_FAILURE_NOTICE =
  '\n\n*[This code looks incomplete or has a syntax issue. Please try asking again.]*';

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
      let finalText = response.text;
      const shouldValidate = !response.finishReason || response.finishReason === 'stop';

      if (shouldValidate) {
        const validation = validateLunaResponse(sanitizedMessage, finalText);
        if (!validation.valid && MAX_VALIDATION_RETRIES > 0) {
          console.info(
            `[ChatBot] Code validation failed (${validation.issues.map((i) => i.code).join(', ')}); retrying once.`
          );
          const retryMessages: AIChatMessage[] = [
            ...messages,
            { role: 'assistant', content: finalText },
            {
              role: 'user',
              content: buildValidationRetryPrompt(sanitizedMessage, validation.issues),
            },
          ];
          const retryResponse = await generateAI({
            task: 'chatbot',
            prompt: sanitizedMessage,
            systemPrompt,
            messages: retryMessages,
            options: {
              temperature: LUNA_TEMPERATURE,
            },
          });
          if (retryResponse.text) {
            finalText = retryResponse.text;
            const retryNotice = getIncompleteNotice(retryResponse.finishReason);
            return retryNotice ? finalText + retryNotice : finalText;
          }
        }
      }

      const notice = getIncompleteNotice(response.finishReason);
      return notice ? finalText + notice : finalText;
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
      const completedCleanly = !finalFinishReason || finalFinishReason === 'stop';
      if (completedCleanly && !noticeAppended) {
        const validation = validateLunaResponse(sanitizedMessage, accumulated);
        if (!validation.valid && MAX_VALIDATION_RETRIES > 0) {
          console.info(
            `[ChatBotStream] Code validation failed (${validation.issues.map((i) => i.code).join(', ')}); retrying once.`
          );
          const retryMessages: AIChatMessage[] = [
            ...messages,
            { role: 'assistant', content: accumulated },
            {
              role: 'user',
              content: buildValidationRetryPrompt(sanitizedMessage, validation.issues),
            },
          ];

          let retryAccumulated = '';
          let retryFinishReason: string | undefined;
          let retryNoticeAppended = false;

          try {
            for await (const chunk of generateStreamAI({
              task: 'chatbot',
              prompt: sanitizedMessage,
              systemPrompt,
              messages: retryMessages,
              options: {
                temperature: LUNA_TEMPERATURE,
              },
            })) {
              if (chunk.textDelta) {
                retryAccumulated += chunk.textDelta;
                // Replace (never append) so UI shows one clean corrected response.
                onChunk(retryAccumulated);
              }
              if (chunk.isComplete) {
                retryFinishReason = chunk.finishReason;
                const retryNotice = !retryNoticeAppended
                  ? getIncompleteNotice(chunk.finishReason)
                  : null;
                if (retryNotice && retryAccumulated) {
                  retryNoticeAppended = true;
                  retryAccumulated += retryNotice;
                  onChunk(retryAccumulated);
                }
              }
            }

            if (retryAccumulated) {
              if (!retryNoticeAppended && !retryFinishReason) {
                const retryNotice = getIncompleteNotice('unknown');
                if (retryNotice) {
                  retryNoticeAppended = true;
                  retryAccumulated += retryNotice;
                  onChunk(retryAccumulated);
                }
              }
              if (!retryNoticeAppended) {
                const retryCheck = validateLunaResponse(sanitizedMessage, retryAccumulated);
                if (!retryCheck.valid) {
                  retryAccumulated += VALIDATION_FAILURE_NOTICE;
                  onChunk(retryAccumulated);
                }
              }
              return retryAccumulated;
            }
          } catch (retryErr: any) {
            console.warn('[ChatBotStream] Validation retry failed:', retryErr?.message || retryErr);
            const fallbackText = accumulated + VALIDATION_FAILURE_NOTICE;
            onChunk(fallbackText);
            return fallbackText;
          }

          const warned = accumulated + VALIDATION_FAILURE_NOTICE;
          onChunk(warned);
          return warned;
        }
      }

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
