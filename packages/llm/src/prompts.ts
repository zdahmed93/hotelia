import { readFileSync } from 'node:fs';

/**
 * Versioned prompt files of the LLM layer itself (reranking, health check). Business prompts
 * live in packages/agents/src/prompts/; these are infrastructure prompts that packages/llm
 * needs without depending on packages/agents.
 */

export type PromptName =
  'rerank.system.v1' | 'rerank.user.v1' | 'llm-check.v1' | 'structured-json.v1';

const cache = new Map<PromptName, string>();

export function loadPrompt(name: PromptName): string {
  let text = cache.get(name);
  if (text === undefined) {
    text = readFileSync(new URL(`./prompts/${name}.md`, import.meta.url), 'utf8').trim();
    cache.set(name, text);
  }
  return text;
}

/** Replaces `{{key}}` placeholders; an unknown placeholder is an error. */
export function renderPrompt(name: PromptName, values: Record<string, string>): string {
  return loadPrompt(name).replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
    const value = values[key];
    if (value === undefined) throw new Error(`Prompt ${name}: missing value for {{${key}}}`);
    return value;
  });
}
