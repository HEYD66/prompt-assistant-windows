# 提示词小助手

面向 Windows 10/11 x64 的离线提示词资料库，用于整理 AI 生图与生视频提示词、参考图片和参考视频。

## 主要功能

- 生图、生视频两套结构化参数
- 图片与视频预览，多媒体排序和封面设置
- 标题、提示词、分类、标签、平台和收藏检索
- 总览顶部标签页筛选，创建素材时选择或新增标签
- 素材库默认总览，点击封面进入可编辑详情并一键返回
- 深色、浅色和跟随系统主题
- 自动保存、条目导出、完整 ZIP 备份与恢复
- 复制提示词并打开所选 AI 平台

## 便携使用

最终程序位于 `release/提示词小助手-1.2.0-win-x64.exe`。程序免安装，首次运行会在 EXE 同级创建：

```text
提示词小助手数据/
  library.sqlite
  media/
  thumbnails/
  backups/
  runtime/
```

移动到 U 盘或另一台电脑时，请同时移动 EXE 和 `提示词小助手数据` 文件夹。应用不使用云同步，也不会上传提示词或媒体。

当前本地构建未使用商业代码签名证书。Windows SmartScreen 首次运行时可能显示未知发布者提示，这是便携版未签名造成的，并不表示应用需要安装或联网。

## 支持格式

- 图片：JPG、JPEG、PNG、WebP、GIF、AVIF
- 视频：MP4（建议 H.264/AAC）、WebM

应用不包含媒体转码器。无法由 Chromium 解码的视频会显示加载错误，但不会影响提示词内容。

## 开发命令

```powershell
pnpm install
pnpm dev
pnpm typecheck
pnpm test
pnpm build
pnpm test:e2e
pnpm package
```

工程由 Electron、React、TypeScript、Vite 和 Node 内置 SQLite 从零构建，所有项目文件均位于当前目录。
