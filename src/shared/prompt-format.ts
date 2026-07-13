import type { Entry } from './models'

function addSection(sections: string[], title: string, value: string): void {
  const content = value.trim()
  if (content) sections.push(`${title}：\r\n${content}`)
}

function addParameter(parameters: string[], label: string, value: string | number | null, suffix = ''): void {
  if (value === null || value === '') return
  parameters.push(`${label} ${value}${suffix}`)
}

export function formatCompletePrompt(entry: Entry): string {
  const sections: string[] = []
  addSection(sections, '正向提示词', entry.positivePrompt)
  addSection(sections, '负向提示词', entry.negativePrompt)

  if (entry.model.trim()) sections.push(`模型：${entry.model.trim()}`)

  if (entry.kind === 'image') {
    const parameters: string[] = []
    const image = entry.imageParameters
    addParameter(parameters, '比例', image.aspectRatio)
    if (image.width !== null || image.height !== null) {
      const width = image.width ?? '自动'
      const height = image.height ?? '自动'
      parameters.push(`尺寸 ${width}×${height}`)
    }
    addParameter(parameters, '风格', image.style.trim())
    addParameter(parameters, '采样器', image.sampler.trim())
    addParameter(parameters, '步数', image.steps)
    addParameter(parameters, 'CFG', image.cfgScale)
    addParameter(parameters, '种子', image.seed.trim())
    if (parameters.length) sections.push(`生图参数：\r\n${parameters.join('；')}`)
  } else {
    const parameters: string[] = []
    const video = entry.videoParameters
    addParameter(parameters, '比例', video.aspectRatio)
    addParameter(parameters, '时长', video.duration, ' 秒')
    addParameter(parameters, '帧率', video.fps, ' fps')
    addParameter(parameters, '镜头运动', video.cameraMotion.trim())
    addParameter(parameters, '运动强度', video.motionStrength)
    if (parameters.length) sections.push(`视频参数：\r\n${parameters.join('；')}`)
    addSection(sections, '首帧说明', video.startFramePrompt)
    addSection(sections, '尾帧说明', video.endFramePrompt)
  }

  return sections.join('\r\n\r\n')
}
