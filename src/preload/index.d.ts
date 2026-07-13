import type { PromptAssistantApi } from '../shared/models'

declare global {
  interface Window {
    promptAssistant: PromptAssistantApi
  }
}

export {}
