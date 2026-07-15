import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '../src/shared/models'
import { listTranslationModels, recognizeImagePrompt, resolveChatCompletionsUrl, resolveModelsUrl, translatePrompt } from '../src/main/translation-service'

describe('translation service', () => {
  it('normalizes compatible chat completion endpoints', () => {
    expect(resolveChatCompletionsUrl('https://api.openai.com/v1/')).toBe('https://api.openai.com/v1/chat/completions')
    expect(resolveChatCompletionsUrl('https://example.test/chat/completions')).toBe('https://example.test/chat/completions')
    expect(resolveModelsUrl('https://api.openai.com/v1')).toBe('https://api.openai.com/v1/models')
    expect(resolveModelsUrl('https://example.test/v1/chat/completions')).toBe('https://example.test/v1/models')
  })

  it('loads and normalizes model names from the compatible models endpoint', async () => {
    const fetcher = vi.fn(async (_input: string, _init?: RequestInit) => new Response(JSON.stringify({
      data: [
        { id: 'text-model', architecture: { input_modalities: ['text'] } },
        { id: 'vision-model', architecture: { input_modalities: ['text', 'image'] } },
        { id: 'Qwen/Qwen3-VL-Reranker-8B' },
        { id: 'embedding-model' }
      ]
    }), { status: 200 }))
    await expect(listTranslationModels({ apiBaseUrl: 'https://translator.test/v1', apiKey: 'key' }, fetcher))
      .resolves.toEqual({
        all: ['text-model', 'vision-model', 'Qwen/Qwen3-VL-Reranker-8B', 'embedding-model'],
        text: ['text-model', 'vision-model'],
        vision: ['vision-model']
      })
    expect(fetcher.mock.calls[0]?.[0]).toBe('https://translator.test/v1/models')
    expect((fetcher.mock.calls[0]?.[1]?.headers as Record<string, string>).Authorization).toBe('Bearer key')
  })

  it('sends a scoped prompt and returns only translated text', async () => {
    const fetcher = vi.fn(async (_input: string, _init?: RequestInit) => new Response(JSON.stringify({
      choices: [{ message: { content: '```text\na cinematic rainy street\n```' } }]
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    const settings = {
      ...DEFAULT_SETTINGS,
      translationApiBaseUrl: 'https://translator.test/v1',
      translationApiKey: 'secret-key',
      translationModel: 'translation-model'
    }

    await expect(translatePrompt(settings, '电影感雨夜街道', 'positivePrompt', fetcher)).resolves.toBe('a cinematic rainy street')
    expect(fetcher).toHaveBeenCalledOnce()
    const [url, init] = fetcher.mock.calls[0]!
    expect(url).toBe('https://translator.test/v1/chat/completions')
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer secret-key')
    const body = JSON.parse(String(init?.body)) as { model: string; messages: Array<{ content: string }> }
    expect(body.model).toBe('translation-model')
    expect(body.messages[0]!.content).toContain('positive image or video generation prompt')
    expect(body.messages[0]!.content).toContain('If it contains Chinese')
    expect(body.messages[1]!.content).toBe('电影感雨夜街道')
  })

  it('surfaces compatible API errors', async () => {
    const settings = { ...DEFAULT_SETTINGS, translationApiKey: 'bad-key' }
    const fetcher = async (): Promise<Response> => new Response(JSON.stringify({ error: { message: 'invalid key' } }), { status: 401 })
    await expect(translatePrompt(settings, '测试', 'negativePrompt', fetcher)).rejects.toThrow('翻译接口错误：invalid key')
  })

  it('sends image data to the separately configured vision model', async () => {
    const fetcher = vi.fn(async (_input: string, _init?: RequestInit) => new Response(JSON.stringify({
      choices: [{ message: { content: '电影感雨夜街道，霓虹灯反射' } }]
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    const settings = { ...DEFAULT_SETTINGS, imageRecognitionModel: 'vision-model' }
    await expect(recognizeImagePrompt(settings, new Uint8Array([1, 2, 3]), 'image/png', fetcher))
      .resolves.toBe('电影感雨夜街道，霓虹灯反射')
    const body = JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body)) as {
      model: string
      messages: Array<{ content: unknown }>
    }
    expect(body.model).toBe('vision-model')
    expect(JSON.stringify(body.messages[1]?.content)).toContain('data:image/png;base64,AQID')
  })
})
