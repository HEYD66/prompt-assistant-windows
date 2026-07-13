import type { PromptAssistantApi } from './models'

declare global {
  interface Window {
    promptAssistant: PromptAssistantApi
  }
}

export {}
