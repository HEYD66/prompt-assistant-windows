import type { ModelCatalog, PromptTranslationField, Settings } from '../shared/models'

type Fetcher = (input: string, init?: RequestInit) => Promise<Response>

const FIELD_NAMES: Record<PromptTranslationField, string> = {
  positivePrompt: 'positive image or video generation prompt',
  negativePrompt: 'negative generation prompt',
  startFramePrompt: 'video start-frame description',
  endFramePrompt: 'video end-frame description'
}

export function resolveChatCompletionsUrl(baseUrl: string): string {
  const normalized = baseUrl.trim().replace(/\/+$/, '')
  if (!normalized) throw new Error('请先配置翻译接口地址')
  return normalized.endsWith('/chat/completions') ? normalized : `${normalized}/chat/completions`
}

export function resolveModelsUrl(baseUrl: string): string {
  const normalized = baseUrl.trim().replace(/\/+$/, '')
  if (!normalized) throw new Error('请先配置翻译接口地址')
  if (normalized.endsWith('/models')) return normalized
  if (normalized.endsWith('/chat/completions')) return `${normalized.slice(0, -'/chat/completions'.length)}/models`
  return `${normalized}/models`
}

function authorizationHeaders(apiKey: string): Record<string, string> {
  const key = apiKey.trim()
  return key ? { Authorization: `Bearer ${key}` } : {}
}

function readApiMessage(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null
  const record = payload as Record<string, unknown>
  if (typeof record.message === 'string' && record.message.trim()) return record.message.trim()
  if (typeof record.detail === 'string' && record.detail.trim()) return record.detail.trim()
  if (typeof record.error === 'string' && record.error.trim()) return record.error.trim()
  if (record.error && typeof record.error === 'object') {
    const message = (record.error as Record<string, unknown>).message
    if (typeof message === 'string' && message.trim()) return message.trim()
  }
  return null
}

export async function listTranslationModels(
  input: { apiBaseUrl: string; apiKey: string },
  fetcher: Fetcher = fetch
): Promise<ModelCatalog> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 30_000)
  try {
    const response = await fetcher(resolveModelsUrl(input.apiBaseUrl), {
      method: 'GET',
      headers: authorizationHeaders(input.apiKey),
      signal: controller.signal
    })
    const payload = await response.json().catch(() => null) as unknown
    if (!response.ok) {
      const apiMessage = readApiMessage(payload)
      throw new Error(apiMessage
        ? `获取模型失败：${apiMessage}`
        : `获取模型失败（HTTP ${response.status}）`)
    }
    if (!payload || typeof payload !== 'object') throw new Error('模型接口返回了无法识别的数据')
    const candidates = Array.isArray((payload as { data?: unknown }).data)
      ? (payload as { data: unknown[] }).data
      : Array.isArray((payload as { models?: unknown }).models)
        ? (payload as { models: unknown[] }).models
        : []
    const normalized = candidates.flatMap((item) => {
      if (typeof item === 'string') return [{ id: item.trim(), modalities: [] as string[] }]
      if (!item || typeof item !== 'object') return []
      const record = item as Record<string, unknown>
      const id = typeof record.id === 'string' ? record.id.trim() : typeof record.name === 'string' ? record.name.trim() : ''
      if (!id) return []
      const architecture = record.architecture && typeof record.architecture === 'object'
        ? record.architecture as Record<string, unknown>
        : {}
      const modalitySources = [record.input_modalities, record.modalities, architecture.input_modalities]
      const modalities = modalitySources.flatMap((value) => Array.isArray(value) ? value : [])
        .filter((value): value is string => typeof value === 'string')
        .map((value) => value.toLocaleLowerCase())
      return [{ id, modalities }]
    })
    const byId = new Map(normalized.map((model) => [model.id, model]))
    const all = [...byId.keys()]
    if (all.length === 0) throw new Error('接口没有返回可用模型，请检查服务端的 /models 响应')
    const nonChatPattern = /(embedding|embed|rerank|moderation|whisper|transcri|tts|speech|realtime|dall-e|image[-_.\/]?(?:gen|edit)|gpt[-_.\/]?image|qwen[-_.\/]?image)/i
    const visionPattern = /(vision|[-_.\/]vl(?:[-_.\/]|$)|omni|llava|pixtral|internvl|minicpm.?v|glm.*v(?:[-_.\/]|$)|qwen.*vl|qvq|gemini|claude|gpt.?4o|gpt.?4\.1|gpt.?5|o[134](?:[-_.\/]|$))/i
    const text = all.filter((id) => {
      const model = byId.get(id)
      return !nonChatPattern.test(id) && (!model?.modalities.length || model.modalities.includes('text'))
    })
    const vision = text.filter((id) => {
      const model = byId.get(id)
      return model?.modalities.includes('image') || visionPattern.test(id)
    })
    return { all, text, vision }
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw new Error('获取模型超时，请检查接口地址或网络')
    throw error
  } finally {
    clearTimeout(timeout)
  }
}

function readAssistantText(payload: unknown, taskName: string): string {
  if (!payload || typeof payload !== 'object') throw new Error(`${taskName}接口返回了无法识别的数据`)
  const choices = (payload as { choices?: unknown }).choices
  if (!Array.isArray(choices) || choices.length === 0) throw new Error(`${taskName}接口没有返回内容`)
  const message = (choices[0] as { message?: unknown } | undefined)?.message
  const content = message && typeof message === 'object' ? (message as { content?: unknown }).content : undefined
  const text = typeof content === 'string'
    ? content
    : Array.isArray(content)
      ? content.map((part) => part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string'
        ? (part as { text: string }).text
        : '').join('\n')
      : ''
  if (!text.trim()) throw new Error(`${taskName}接口没有返回文本`)
  return text.trim().replace(/^```(?:text)?\s*/i, '').replace(/\s*```$/, '').trim()
}

export async function translatePrompt(
  settings: Settings,
  text: string,
  field: PromptTranslationField,
  fetcher: Fetcher = fetch
): Promise<string> {
  const source = text.trim()
  if (!source) throw new Error('当前提示词为空')
  if (!settings.translationModel.trim()) throw new Error('请先配置翻译模型名称')
  const translationMode = settings.translationTargetLanguage.trim() || 'auto-zh-en'
  const targetInstruction = translationMode === 'auto-zh-en'
    ? 'Detect the primary language of the input. If it contains Chinese, translate it into natural English. Otherwise, translate it into Simplified Chinese.'
    : `Translate it into ${translationMode}.`
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 60_000)
  try {
    const response = await fetcher(resolveChatCompletionsUrl(settings.translationApiBaseUrl), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authorizationHeaders(settings.translationApiKey)
      },
      body: JSON.stringify({
        model: settings.translationModel.trim(),
        temperature: 0.1,
        messages: [
          {
            role: 'system',
            content: `You are a professional translator for AI image and video generation prompts. The user provides a ${FIELD_NAMES[field]}. ${targetInstruction} Preserve meaning, prompt structure, line breaks, camera terms, model syntax, weights, parameters, names, and punctuation where appropriate. Return only the translated prompt without explanations, labels, or quotation marks.`
          },
          { role: 'user', content: source }
        ]
      }),
      signal: controller.signal
    })
    const payload = await response.json().catch(() => null) as unknown
    if (!response.ok) {
      const apiMessage = readApiMessage(payload)
      throw new Error(apiMessage
        ? `翻译接口错误：${apiMessage}`
        : `翻译接口请求失败（HTTP ${response.status}）`)
    }
    return readAssistantText(payload, '翻译')
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw new Error('翻译请求超时，请检查接口地址或网络')
    throw error
  } finally {
    clearTimeout(timeout)
  }
}

export async function recognizeImagePrompt(
  settings: Settings,
  bytes: Uint8Array,
  mimeType: string,
  fetcher: Fetcher = fetch
): Promise<string> {
  const model = settings.imageRecognitionModel.trim()
  if (!model) throw new Error('请先配置识图模型')
  if (/(rerank|embedding|embed|image[-_.\/]?(?:gen|edit))/i.test(model)) {
    throw new Error(`“${model}”不是可对话的识图模型，请在设置中选择 VL、Vision 或多模态 Instruct 模型`)
  }
  if (!mimeType.startsWith('image/')) throw new Error('当前媒体不是图片')
  if (bytes.byteLength > 24 * 1024 * 1024) throw new Error('图片过大，请先压缩到 24 MB 以内')
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 90_000)
  try {
    const dataUrl = `data:${mimeType};base64,${Buffer.from(bytes).toString('base64')}`
    const response = await fetcher(resolveChatCompletionsUrl(settings.translationApiBaseUrl), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authorizationHeaders(settings.translationApiKey)
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        messages: [
          {
            role: 'system',
            content: 'You reverse-engineer reference images into production-ready AI image generation prompts. Describe the visible subject, appearance, pose, environment, composition, camera, lighting, color, materials and style accurately. Do not invent hidden facts. Return one detailed Simplified Chinese positive prompt only, without headings, explanations, markdown or quotation marks.'
          },
          {
            role: 'user',
            content: [
              { type: 'text', text: '请根据这张参考图反推可用于 AI 生图的详细正向提示词。' },
              { type: 'image_url', image_url: { url: dataUrl, detail: 'high' } }
            ]
          }
        ]
      }),
      signal: controller.signal
    })
    const payload = await response.json().catch(() => null) as unknown
    if (!response.ok) {
      const apiMessage = readApiMessage(payload)
      throw new Error(apiMessage
        ? `识图接口错误：${apiMessage}`
        : `识图接口请求失败（HTTP ${response.status}）`)
    }
    return readAssistantText(payload, '识图')
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw new Error('识图请求超时，请检查接口或图片大小')
    throw error
  } finally {
    clearTimeout(timeout)
  }
}
