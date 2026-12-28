import type { AiLlmConfig } from '@inmo3d/shared';
import type { IAiAdapter } from './types';

export class OpenAICompatibleAiAdapter implements IAiAdapter {
  public readonly providerId: string;
  public readonly providerName: string;

  private readonly config: AiLlmConfig;
  private readonly apiToken: string;

  constructor(providerId: string, providerName: string, config: AiLlmConfig, apiToken: string) {
    this.providerId = providerId;
    this.providerName = providerName;
    this.config = config;
    this.apiToken = apiToken;
  }

  async verifyJsonCompletion(): Promise<{
    ok: boolean;
    status: number;
    parsedJson: Record<string, unknown> | null;
    latencyMs: number;
  }> {
    const startedAt = Date.now();
    const res = await fetch(this.config.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiToken}`,
      },
      body: JSON.stringify({
        model: this.config.model_name,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content: 'Respond strictly with a valid JSON object: {"status":"ok","provider_check":true}',
          },
          {
            role: 'user',
            content: 'Run connectivity check and return JSON.',
          },
        ],
      }),
      signal: AbortSignal.timeout(this.config.timeout_ms ?? 15000),
    });

    let parsedJson: Record<string, unknown> | null = null;
    if (res.ok) {
      const payload = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = payload.choices?.[0]?.message?.content;
      if (typeof content === 'string') {
        try {
          const parsed = JSON.parse(content);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            parsedJson = parsed as Record<string, unknown>;
          }
        } catch {
          parsedJson = null;
        }
      }
    }

    return {
      ok: res.ok && parsedJson !== null,
      status: res.status,
      parsedJson,
      latencyMs: Date.now() - startedAt,
    };
  }
}
