import { generateAI, generateStreamAI } from "./pipeline";
import { sanitizeInput } from "../../utils/sanitize";

/**
 * Non-streaming chatbot
 */
export const sendChatMessage = async (
  message: string, 
  history: { role: 'user' | 'model', parts: { text: string }[] }[], 
  language: string = 'English', 
  userContext?: string
): Promise<string> => {
  const systemPrompt = `You are Luna, Relearn.ai's learning companion. ${userContext ? `User Profile Context: ${userContext}` : ''} Answer directly at the complexity requested: for simple coding tasks give the simplest complete working code with essential error handling and NO unrequested classes, abstractions, tables, or save/terminal/run instructions unless asked; for learning or advanced/production requests provide appropriate depth and architecture. IMPORTANT: ALWAYS RESPOND IN ${language}. Keep technical terms in English.`;

  const prompt = history.length > 0
    ? `Previous conversation:\n${history.map(h => `${h.role === 'model' ? 'Assistant' : 'User'}: ${h.parts.map(p => p.text).join('')}`).join('\n')}\n\nUser: ${sanitizeInput(message)}`
    : sanitizeInput(message);

  try {
    const response = await generateAI({
      task: 'chatbot',
      prompt,
      systemPrompt,
      options: {
        temperature: 0.7,
      },
    });

    if (response.text) return response.text;
  } catch (error: any) {
    console.warn(`[ChatBot] AI generation failed:`, error?.message || error);
    return `I'm having trouble connecting to my brain right now (${error?.message || 'Unknown error'}). Please try again later!`;
  }

  return `I'm having trouble connecting to my brain right now. Please try again later!`;
};

/**
 * STREAMING chatbot
 */
export const sendChatMessageStreaming = async (
  message: string,
  history: { role: 'user' | 'model', parts: { text: string }[] }[],
  onChunk: (accumulatedText: string) => void,
  language: string = 'English',
  userContext?: string,
  personaSystemPrompt?: string
): Promise<string> => {
  // System instruction — use persona prompt if provided, otherwise default
  const systemPrompt = personaSystemPrompt 
    || `You are Luna, Relearn.ai's learning companion. ${userContext ? `User Profile Context: ${sanitizeInput(userContext)}` : ''} Answer directly at the complexity requested: for simple coding tasks give the simplest complete working code with essential error handling and NO unrequested classes, abstractions, tables, or save/terminal/run instructions unless asked; for learning or advanced/production requests provide appropriate depth and architecture. IMPORTANT: ALWAYS RESPOND IN ${language}. Keep technical terms in English.`;

  const prompt = history.length > 0
    ? `Previous conversation:\n${history.map(h => `${h.role === 'model' ? 'Assistant' : 'User'}: ${h.parts.map(p => p.text).join('')}`).join('\n')}\n\nUser: ${sanitizeInput(message)}`
    : sanitizeInput(message);

  try {
    let accumulated = '';
    for await (const chunk of generateStreamAI({
      task: 'chatbot',
      prompt,
      systemPrompt,
      options: {
        temperature: 0.7,
      },
    })) {
      if (chunk.textDelta) {
        accumulated += chunk.textDelta;
        onChunk(accumulated);
      }
    }

    if (accumulated) return accumulated;
  } catch (error: any) {
    console.warn(`[ChatBotStream] Streaming failed:`, error?.message || error);
  }

  const errorMsg = "I'm having trouble connecting to my brain right now. Please try again later!";
  onChunk(errorMsg);
  return errorMsg;
};
