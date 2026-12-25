import {
  generateAI,
  generateStreamAI,
  AIAbortError,
  AI_MODEL_IDS,
  type AIChatMessage,
  type AIContentPart,
} from "./pipeline";
import { sanitizeInput } from "../../utils/sanitize";
import { buildLunaSystemPrompt } from "./lunaPolicy";
import {
  classifyLunaIntent,
  type HistorySummaryInput,
} from "./lunaIntentRouter";
import {
  validateLunaResponse,
  buildValidationRetryPrompt,
} from "./lunaCodeValidator";

export interface LunaAttachment {
  readonly id: string;
  readonly name: string;
  readonly kind: 'image' | 'text';
  readonly mimeType: string;
  /** Data URL for images, or UTF-8 text content for code/text files. */
  readonly content: string;
  readonly size: number;
}

const MAX_VALIDATION_RETRIES = 1;

type ChatHistoryEntry = { role: 'user' | 'model'; parts: { text: string }[] };

function toStructuredMessages(
  history: ChatHistoryEntry[],
  currentMessage: string,
  attachments?: readonly LunaAttachment[]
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
  const textFiles = (attachments || []).filter((a) => a.kind === 'text');
  const images = (attachments || []).filter((a) => a.kind === 'image');

  let combinedText = sanitizedCurrent;
  if (textFiles.length > 0) {
    const fileBlocks = textFiles
      .map((f) => `\n\n--- Attached file: ${f.name} ---\n\`\`\`\n${f.content.slice(0, 24000)}\n\`\`\``)
      .join('');
    combinedText = (combinedText || 'Please review the attached file(s).') + fileBlocks;
  }

  if (images.length > 0) {
    const parts: AIContentPart[] = [
      { type: 'text', text: combinedText || 'Please analyze the attached image(s).' },
      ...images.map((img) => ({
        type: 'image_url' as const,
        image_url: { url: img.content },
      })),
    ];
    messages.push({ role: 'user', content: parts });
  } else if (combinedText.trim()) {
    messages.push({ role: 'user', content: combinedText });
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

function toHistorySummary(messages: readonly AIChatMessage[]): HistorySummaryInput[] {
  const summary: HistorySummaryInput[] = [];
  for (const msg of messages) {
    const text =
      typeof msg.content === 'string'
        ? msg.content
        : msg.content
            .filter((part): part is { readonly type: 'text'; readonly text: string } => part.type === 'text')
            .map((part) => part.text)
            .join('\n');
    if (text.trim()) {
      summary.push({ role: msg.role, content: text });
    }
  }
  return summary;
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
  const sanitizedMessage = sanitizeInput(message);
  const messages = toStructuredMessages(history, message);
  const priorHistory = toHistorySummary(messages.slice(0, -1));
  const classification = classifyLunaIntent(sanitizedMessage, priorHistory);
  const systemPrompt = buildLunaSystemPrompt(language, sanitizedUserContext, {
    classification,
  });
  const temperature = classification.recommendedTemperature;

  try {
    const response = await generateAI({
      task: 'chatbot',
      prompt: sanitizedMessage,
      systemPrompt,
      messages,
      options: {
        temperature,
      },
    });

    if (response.text) {
      let finalText = response.text;
      const shouldValidate =
        classification.shouldValidateCode &&
        (!response.finishReason || response.finishReason === 'stop');

      const learningValidationMode = !classification.behaviours.includes('coding');
      if (shouldValidate) {
        const validation = validateLunaResponse(sanitizedMessage, finalText, {
          learningMode: learningValidationMode,
        });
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
              temperature,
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
  overrideSystemPrompt?: string,
  signal?: AbortSignal,
  attachments?: readonly LunaAttachment[]
): Promise<string> => {
  const sanitizedUserContext = userContext ? sanitizeInput(userContext) : undefined;
  const sanitizedMessage = sanitizeInput(message);
  const hasImages = Boolean(attachments?.some((a) => a.kind === 'image'));
  const hasTextFiles = Boolean(attachments?.some((a) => a.kind === 'text'));
  const overrideModel = hasImages ? AI_MODEL_IDS.QWEN_VISION : undefined;
  const promptText =
    sanitizedMessage.trim() ||
    (hasImages ? 'Please analyze the attached image(s).' : 'Please review the attached file(s).');
  const messages = toStructuredMessages(history, message, attachments);
  const priorHistory = toHistorySummary(messages.slice(0, -1));
  const classification = classifyLunaIntent(promptText, priorHistory, hasTextFiles);
  const systemPrompt =
    overrideSystemPrompt?.trim() ||
    buildLunaSystemPrompt(language, sanitizedUserContext, { classification });
  const temperature = classification.recommendedTemperature;

  let accumulated = '';
  let retryAccumulated = '';

  try {
    let finalFinishReason: string | undefined;
    let noticeAppended = false;

    for await (const chunk of generateStreamAI({
      task: 'chatbot',
      prompt: promptText,
      systemPrompt,
      messages,
      options: {
        temperature,
        signal,
        overrideModel,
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

    if (signal?.aborted) {
      return accumulated;
    }

    if (accumulated) {
      const completedCleanly = !finalFinishReason || finalFinishReason === 'stop';
      const learningValidationMode = !classification.behaviours.includes('coding');
      if (classification.shouldValidateCode && completedCleanly && !noticeAppended) {
        const validation = validateLunaResponse(sanitizedMessage, accumulated, {
          learningMode: learningValidationMode,
        });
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

          retryAccumulated = '';
          let retryFinishReason: string | undefined;
          let retryNoticeAppended = false;

          try {
            for await (const chunk of generateStreamAI({
              task: 'chatbot',
              prompt: promptText,
              systemPrompt,
              messages: retryMessages,
              options: {
                temperature,
                signal,
                overrideModel,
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

            if (signal?.aborted) {
              return retryAccumulated || accumulated;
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
                const retryCheck = validateLunaResponse(sanitizedMessage, retryAccumulated, {
                  learningMode: learningValidationMode,
                });
                if (!retryCheck.valid) {
                  retryAccumulated += VALIDATION_FAILURE_NOTICE;
                  onChunk(retryAccumulated);
                }
              }
              return retryAccumulated;
            }
          } catch (retryErr: any) {
            if (retryErr instanceof AIAbortError || signal?.aborted) {
              return retryAccumulated || accumulated;
            }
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
    if (error instanceof AIAbortError || signal?.aborted) {
      return retryAccumulated || accumulated;
    }
    console.warn(`[ChatBotStream] Streaming failed:`, error?.message || error);
  }

  const errorMsg = "I'm having trouble connecting right now. Please try again in a moment.";
  onChunk(errorMsg);
  return errorMsg;
};
