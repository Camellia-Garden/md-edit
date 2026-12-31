<p align="center">
  <img src="public/seabreeze.png" width="58" alt="">
</p>

<h1 align="center">汐笺 · Shiojian</h1>

<p align="center">
  Windows 上的 Markdown 阅读器与编辑器<br>
  打开就能读，双击那一行，接着写。
</p>

<p align="center">
  <a href="#如何开始">如何开始</a> ·
  <a href="#阅读与写作">阅读与写作</a> ·
  <a href="#批注与摘录">批注与摘录</a> ·
  <a href="#交互示例">交互示例</a> ·
  <a href="#使用手册">使用手册</a> ·
  <a href="#开发与打包">开发与打包</a>
</p>

## 如何开始

**[下载汐笺 v1.3.2 · Windows x64 安装包](https://github.com/Camellia-Garden/md-edit/releases/download/v1.3.2/Shiojian-Setup-1.3.2-x64.exe)**　[版本说明与校验值](https://github.com/Camellia-Garden/md-edit/releases/tag/v1.3.2)

1. **安装**　运行 `Shiojian-Setup-1.3.2-x64.exe`，按向导完成安装。无需安装 Node.js，日常读写本地文档可以离线进行。
2. **打开第一份文档**　先读随附的[《写给夏天的信》](src/sample.md)，或把自己的 `.md` 文件拖进窗口。双击想改的那一行就能编辑。想从空白页开始，按 <kbd>Ctrl</kbd> + <kbd>N</kbd>。
3. **设为默认应用（可选）**　从「偏好设置 → 设置默认打开方式」进入 Windows 设置，搜索 `.md`，选择汐笺。以后双击 Markdown 文件就能打开。

> 本版安装包未签名，Windows 可能会显示「未知发布者」。可在[版本说明](https://github.com/Camellia-Garden/md-edit/releases/tag/v1.3.2)中核对 SHA-256。想从源码启动，请看[开发与打包](#开发与打包)。

## 阅读与写作

### 打开一封信

汐笺默认以阅读模式打开文档，收起格式工具栏和侧栏。你可以选字复制、点击链接、按 <kbd>Ctrl</kbd> + <kbd>F</kbd> 查找。即使误按粘贴，也不会改动原文。

![《写给夏天的信》的阅读页，楷体正文铺在海岸插画上，右侧缩略图标出当前可见区域](docs/workspace.png)

读长文时，点左上角的 **目录** 跳到某一节，点标题旁的箭头折叠章节，或拖动右侧缩略图上的蓝框翻阅。窗口底部的细线显示进度，下次打开同一路径的文件会接着读。按住 <kbd>Ctrl</kbd> 滚动滚轮，只有正文会缩放，菜单和工具栏保持原来的大小。

遇到细节很多的电路图或流程图，单击图片放大，滚动鼠标滚轮缩放，按住拖动查看细节。按 `Esc` 回到正文。

### 双击想改的那一行

双击正文，光标会定位到对应的 Markdown 段落。左边写源码，右边看排版。试着把「旅行清单」从次级标题改成小标题，它在文章目录里也会往左挪一级。

![汐笺的分栏编辑页，左边是 Markdown 源码，中间是实时预览，右边是文档和文章目录](docs/editing.png)

- **快速插入**　在行首输入 `/` 选择标题、表格、公式或代码块。用「文件 → 打开笔记文件夹」浏览本地资料，按 `Ctrl + Tab` 在文档之间切换。
- **整理文章**　把光标放在一行文字中，从工具栏选择正文或 H1–H6。选中多行，还能一键改成列表、任务清单或引用。
- **边写边看**　拖动分隔线调整两栏宽度，双击分隔线复位。在分栏预览中勾选任务，源码也会更新。
- **写完继续读**　按 <kbd>Ctrl</kbd> + <kbd>S</kbd> 保存，再点工具栏里的 **阅读**。默认会备份本地草稿。想自动写回已有文件，可在「偏好设置 → 常规」中开启。

## 批注与摘录

拖选一段值得记下的文字，选一种荧光笔颜色，或点 **批注** 写下自己的理解。点击右上角的笔记图标，打开 **批注与摘录**，就能查看、复制和修改标记，点击引文可回到原段落。

![月下狐火主题的阅读页，选中文字后出现四色荧光笔、批注和摘录工具](docs/notes.png)

批注保存在本机，按文件路径区分，不会写入 Markdown。原文改动后，会尝试根据引文和上下文重新定位。无法匹配的引文仍会保留在列表里。重命名或移动文件后，标记不会自动迁移。

## 交互示例

在笔记里放一个能点的按钮，试试汐笺自带的 **「寄一封信」**。

1. 新建文档，点 **插入块 → 交互 HTML**，面板会自动填入示例。
2. 在右侧预览里点三次 **寄一封信**，数字就从 0 变成 3。这个示例只在本地计数，不会发送邮件。
3. 点 **应用到正文**，再按 <kbd>Ctrl</kbd> + <kbd>S</kbd> 保存。下次打开文档，按钮仍然可以点击，计数会重新开始。

![交互 HTML 面板，左侧是自包含的 HTML 源码，右侧按钮已被点击三次，显示收到了 3 封来信](docs/interactive.png)

**普通代码块只展示源码。** 即使标注为 `html` 或 `javascript`，其中的脚本也不会执行。要运行自己的小页面，选择「交互 HTML」，把样式、脚本和资源都放在一份 HTML 里，粘贴到左侧源码区，在右侧试用后再应用。

> 打开陌生文档前，可以在「偏好设置」中关闭交互 HTML。交互脚本在隔离框内运行，仍可能占用较多系统资源。文档里的 HTTPS 图片会向图片服务器发起请求。

## 使用手册

<details>
<summary><strong>常用快捷键</strong></summary>

| 操作 | 快捷键 |
| :--- | :--- |
| 新建 / 打开 / 关闭文档 | `Ctrl + N` / `Ctrl + O` / `Ctrl + W` |
| 保存 / 另存为 | `Ctrl + S` / `Ctrl + Shift + S` |
| 查找，编辑时可替换 | `Ctrl + F` 或 `Ctrl + H` |
| 阅读时查找下一处 / 上一处 | `Enter` / `Shift + Enter` |
| 撤销 / 重做 | `Ctrl + Z` / `Ctrl + Y` |
| 正文 / 一至六级标题 | `Ctrl + Alt + 0` / `Ctrl + Alt + 1…6` |
| 粗体 / 斜体 / 删除线 | `Ctrl + B` / `Ctrl + I` / `Ctrl + Shift + X` |
| 插入链接 / 代码块 | `Ctrl + K` / `Ctrl + Shift + K` |
| 编辑当前块 / 在面板中应用修改 | `Ctrl + Enter` |
| 编辑时切换源码 / 分栏 / 返回阅读 | `Ctrl + 1` / `Ctrl + 2` / `Ctrl + 3` |
| 展开或收起侧栏 | `Ctrl + \` |
| 缩放正文 / 恢复 100% | `Ctrl + 滚轮` / `Ctrl + 0` |
| 切换全屏 / 退出全屏 | `F11` / `Esc` |
| 偏好设置 / 使用指南 | `Ctrl + ,` / `F1` |

</details>

<details>
<summary><strong>表格、公式、图表与交互块</strong></summary>

选中用制表符分隔的文字，点击工具栏的「表格」即可转换。要修改已有的代码、公式或图表块，把光标放进块内，按 `Ctrl + Enter` 打开编辑面板。

| 内容 | Markdown 写法 |
| :--- | :--- |
| 行内公式 | `$…$` 或 `\(…\)` |
| 独立公式 | `$$…$$` 或 `\[…\]` |
| 流程图、时序图等 | 围栏语言写 `mermaid` |
| 静态 SVG 图片 | 围栏语言写 `svg` |
| 可运行的自包含 HTML | 围栏语言写 `interactive` 或 `interactive-html` |

下面的例子可以直接粘贴进 Markdown 源码区。省略 `height` 时自动测量高度，也可以指定 120–1200 像素。

````markdown
```interactive height=180
<!doctype html>
<button id="counter">收到 0 封信</button>
<script>
  let n = 0
  document.querySelector('#counter').onclick = event => {
    event.target.textContent = '收到 ' + (++n) + ' 封信'
  }
</script>
```
````

正文里的原始 HTML 不会执行。桌面版限制交互块的外部请求、弹窗和导航。可以随时停止或重新运行交互块，文档只保存源码。

</details>

<details>
<summary><strong>草稿恢复、历史版本与导出</strong></summary>

- **草稿**　编辑期间约每 0.6 秒备份一次修改。异常退出后，在「文件 → 草稿与历史」打开恢复副本。最后一次备份之后的改动可能丢失。主动选择「不保存」会清除对应草稿。
- **自动保存**　默认关闭。开启后，停笔 3 秒会尝试写回已命名的文件。其他程序修改过原文件时会跳过自动保存，请手动确认版本。
- **历史**　保存已有文件时，在本机保留修改前的内容，最多 15 份，大文档会减少保留数量。打开历史副本后可以另存为。可在同一面板清空本文档历史。
- **导出**　从「文件 → 导出文档」选择 PDF、静态 HTML 或 PNG 长图。导出含折叠章节的完整正文，采用白底排版，不带壁纸和个人批注，交互 HTML 以源码展示。长图上限约 20,000 像素高，超长文档建议导出 PDF。

</details>

<details>
<summary><strong>文件保存、图片与本地数据</strong></summary>

- 支持 `.md`、`.markdown`、`.mdown`、`.mkd`、`.mkdn`、`.mdtxt` 和 `.mdwn`，可一次拖入多份文档。
- 文档以 UTF-8 读写，保留原文件的 BOM 和首种换行格式。不会自动上传文档。外部程序改过文件时，保存前会询问是否覆盖。关闭有修改的文档时会提醒保存。
- 图片可以使用 HTTPS 地址，也可以引用文档所在目录及其子目录中的相对路径。
- 直接把 PNG、JPEG、GIF 或 WebP 粘贴或拖进编辑区，图片会以数据地址嵌入 Markdown。每次最多 16 张，合计不超过 5 MiB。编辑区会折叠长地址。
- 自选壁纸和最近打开记录保存在本机，可以分别移除和清空。

</details>

<details>
<summary><strong>壁纸、字体与阅读空间</strong></summary>

「偏好设置 → 主题与壁纸」提供晴日海岸、樱雨来信、秋日书简、雪落无声、月下狐火和星海入梦。可以收藏本地壁纸，调节亮度、模糊度和面板不透明度。选择自动切换后，白天显示海岸，晚上 7 点到次日早上 7 点显示星海。随机模式在启动时优先使用收藏。

![主题选择与壁纸调节面板](docs/themes.png)

「阅读排版」提供楷体、宋体、仿宋和微软雅黑，支持调整字号、行距、字距，以及铺满窗口、舒适阅读和书页三种宽度。在「常规」中可以调整侧栏位置、关闭边缘悬浮目录，或开启静读时淡出标题栏。

正文缩放范围为 60%–250%，比例保存在本机。点击底部的百分比即可恢复 100%。

</details>

## 开发与打包

推荐使用 Windows x64、[Node.js 24](https://nodejs.org/zh-cn/download) 和 npm 11。[下载源码 ZIP](https://github.com/Camellia-Garden/md-edit/archive/refs/heads/main.zip) 并解压后，双击 `启动汐笺.bat`，首次启动会联网下载依赖并构建。也可以在仓库根目录执行以下命令启动桌面版。

```powershell
npm ci
npm start
```

| 命令 | 用途 |
| :--- | :--- |
| `npm run dev` | 在浏览器中预览，保存时下载副本 |
| `npm run icons` | 分别生成汐笺应用图标和 Markdown 文件图标，构建时自动执行 |
| `npm run build` | 检查 TypeScript 类型并构建前端 |
| `npm run desktop` | 使用已有构建启动 Electron |
| `npm test` | 运行单元测试 |
| `npm run test:app` | 运行桌面测试，需先构建，测试使用独立的临时配置和文档 |
| `npm run test:features` | 构建后测试阅读记忆、批注、主题、草稿、文件夹、导出与保存冲突 |
| `npm run pack` | 生成免安装目录，移动时请保留整个 `release/win-unpacked/` |
| `npm run dist` | 在 `release/` 下生成 Windows x64 安装程序 |

若已生成免安装版，`启动汐笺.bat` 会优先打开它。修改源码后请用 `npm start` 重新构建并启动。未配置签名证书时，安装程序没有数字签名。

---

汐笺使用 Electron、React 和 CodeMirror 6 构建，文档预览由 Markdown-it、KaTeX、Mermaid 和 Highlight.js 提供。六张内置主题插画均由 AI 生成。
