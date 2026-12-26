/** Qwen4 recommended sampling (vLLM recipe). */
export type ChatSampling = {
  temperature: number;
  topP: number;
  presencePenalty?: number;
  topK: number;
};

export function getQwenChatSampling(enableThinking: boolean): ChatSampling {
  if (enableThinking) {
    return { temperature: 1, topP: 0.95, topK: 20 };
  }
  return { temperature: 0.7, topP: 0.8, presencePenalty: 1.5, topK: 20 };
}
