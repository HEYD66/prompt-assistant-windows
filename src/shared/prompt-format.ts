import type { Entry } from './models'

function addSection(sections: string[], title: string, value: string): void {
  const content = value.trim()
  if (content) sections.push(`${title}:\r\n${content}`)
}

export function formatCompletePrompt(entry: Entry): string {
  const sections: string[] = []
  addSection(sections, 'Positive Prompt', entry.positivePrompt)
  addSection(sections, 'Negative Prompt', entry.negativePrompt)

  return sections.join('\r\n\r\n')
}
