import type { FilePayload, TranslatorConfig } from '../types.ts'

type TranslateFn = (text: string) => Promise<string>

/**
 * Walk a JSON tree and translate every string leaf. Keys are preserved,
 * non-string leaves (numbers, booleans, null) pass through unchanged.
 */
async function translateTree(
  value: unknown,
  translate: TranslateFn,
): Promise<unknown> {
  if (typeof value === 'string') return translate(value)
  if (Array.isArray(value)) {
    return Promise.all(value.map((v) => translateTree(v, translate)))
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = await translateTree(v, translate)
    }
    return out
  }
  return value
}

// -----------------------------------------------------------------------------
// Engine factories
// -----------------------------------------------------------------------------

function makeMockEngine(targetLang: string): TranslateFn {
  // Recognizable, deterministic, offline-friendly. Lets users see at a glance
  // that the engine ran without any external API calls.
  return (text) => Promise.resolve(`[${targetLang}] ${text}`)
}

function makeDeeplEngine(
  sourceLang: string,
  targetLang: string,
): TranslateFn {
  const apiKey = Deno.env.get('DEEPL_API_KEY')
  if (!apiKey) {
    throw new Error(
      'translator/deepl: DEEPL_API_KEY is not set on the Edge Function',
    )
  }
  // Free-tier endpoint. Paid keys end in `:fx` (not enforced here).
  const endpoint = apiKey.endsWith(':fx')
    ? 'https://api-free.deepl.com/v2/translate'
    : 'https://api.deepl.com/v2/translate'

  return async (text) => {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `DeepL-Auth-Key ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        text: [text],
        source_lang: sourceLang.toUpperCase(),
        target_lang: targetLang.toUpperCase(),
      }),
    })
    if (!res.ok) {
      const body = await res.text()
      throw new Error(`deepl: ${res.status} ${body}`)
    }
    const json = (await res.json()) as {
      translations?: { text: string }[]
    }
    return json.translations?.[0]?.text ?? text
  }
}

function makeOpenAIEngine(
  sourceLang: string,
  targetLang: string,
): TranslateFn {
  const apiKey = Deno.env.get('OPENAI_API_KEY')
  if (!apiKey) {
    throw new Error(
      'translator/openai: OPENAI_API_KEY is not set on the Edge Function',
    )
  }
  const model = Deno.env.get('OPENAI_MODEL') ?? 'gpt-4o-mini'

  return async (text) => {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        messages: [
          {
            role: 'system',
            content: `You are a professional localization translator. Translate the user message from ${sourceLang} to ${targetLang}. Return only the translated string. Preserve placeholders like {name}, %s, %d, %(name)s.`,
          },
          { role: 'user', content: text },
        ],
      }),
    })
    if (!res.ok) {
      const body = await res.text()
      throw new Error(`openai: ${res.status} ${body}`)
    }
    const json = (await res.json()) as {
      choices?: { message?: { content?: string } }[]
    }
    return json.choices?.[0]?.message?.content?.trim() ?? text
  }
}

// -----------------------------------------------------------------------------
// Public entry
// -----------------------------------------------------------------------------

export async function translatePayloads(
  config: TranslatorConfig,
  payloads: FilePayload[],
): Promise<FilePayload[]> {
  const sourceLang = config.sourceLanguage ?? 'en'
  const targetLang = config.targetLanguage ?? 'uk'
  const engineKey = config.engine ?? 'mock'

  const translate: TranslateFn =
    engineKey === 'deepl'
      ? makeDeeplEngine(sourceLang, targetLang)
      : engineKey === 'openai'
        ? makeOpenAIEngine(sourceLang, targetLang)
        : makeMockEngine(targetLang)

  const out: FilePayload[] = []
  for (const payload of payloads) {
    const translatedContent = await translateTree(payload.content, translate)
    out.push({ path: payload.path, content: translatedContent })
  }
  return out
}
