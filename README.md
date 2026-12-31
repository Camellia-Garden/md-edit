# 汐笺

Windows 上的中文 Markdown 编辑器。左侧写源码，右侧看排版。文档和文章目录放在海岸插画下方，也能切换到左侧。支持多文档、查找替换、表格、数学公式、图表和可交互的小页面。

![汐笺的分栏编辑窗口](docs/workspace.png)

## 打开文档

- **安装版**　运行 `release/Shiojian-Setup-1.0.0-x64.exe`。安装后在「偏好设置 → 设置默认打开方式」中搜索 `.md`，选择汐笺。也可以右键 Markdown 文件，在「打开方式」中选择汐笺并设为始终使用。安装程序只注册候选应用，保留原有默认选择。
- **免安装版**　双击 `release/win-unpacked/Shiojian.exe`，移动时保留整个 `win-unpacked` 目录。也可以将一个或多个文档拖到窗口内。
- **源码版**　下载仓库后安装 Node.js 24，双击根目录的「启动汐笺.bat」。首次启动会联网安装依赖并构建应用。如果本地已有打包版，启动脚本优先打开打包版。

支持 `.md`、`.markdown`、`.mdown`、`.mkd`、`.mkdn`、`.mdtxt` 和 `.mdwn`。文档以 UTF-8 读写，保存时保留 BOM 和第一种换行格式。若文件已被其他程序修改，汐笺会先询问是否覆盖。打开的文档不会自动上传或自动保存，关闭有修改的文档时会提醒保存。

## 写作与预览

把光标放在一行文字中，点击工具栏的标题级别，选择正文或 H1–H6。文章目录随内容更新，点击目录项即可跳转。还可以选中多行再设置列表或引用。拖动分栏中线调整宽度，双击复位。

| 操作 | 快捷键 |
| --- | --- |
| 新建、打开、保存、另存为 | Ctrl + N、O、S、Shift + S |
| 关闭当前文档 | Ctrl + W |
| 撤销、重做 | Ctrl + Z、Ctrl + Y |
| 查找和替换 | Ctrl + F 或 Ctrl + H |
| 正文、标题 | Ctrl + Alt + 0 至 6 |
| 粗体、斜体、删除线 | Ctrl + B、Ctrl + I、Ctrl + Shift + X |
| 插入链接、代码块 | Ctrl + K、Ctrl + Shift + K |
| 编辑当前块、应用块修改 | Ctrl + Enter |
| 编辑、分栏、预览 | Ctrl + 1、2、3 |
| 收起或展开侧栏 | Ctrl + `\` |
| 偏好设置、使用指南 | Ctrl + 逗号、F1 |

工具栏还提供无序列表、有序列表、任务列表、引用、表格、图片、行内代码和公式。选中制表符分隔的文字再点「表格」即可转换。勾选预览中的任务会更新源码。

图片支持 HTTPS 链接、文档目录及其子目录中的相对路径，以及直接粘贴或拖进编辑区的 PNG、JPEG、GIF 和 WebP。每次嵌入最多 16 张、合计 5 MiB。嵌入图片使用标准 Markdown 数据地址，编辑区折叠长地址以便阅读。

## 编辑特殊块

在「插入块」中选择类型，粘贴或编写内容，看过预览后点击「应用到正文」。再用 Ctrl + S 保存文件。可从预览中的铅笔按钮或源码区的「编辑当前块」重新打开。

| Markdown 写法 | 预览效果 |
| --- | --- |
| 普通围栏，包括 `html`、`javascript` | 只显示源码，可复制 |
| `$…$`、`\(…\)` | 行内公式 |
| `$$…$$`、`\[…\]` | 独立公式 |
| `mermaid` | Mermaid 图表 |
| `svg` | 以图片方式显示 SVG |
| `interactive` 或 `interactive-html` | 在隔离框内运行自包含 HTML，可停止或重新运行 |

下面的例子可以直接复制到正文。新建交互块默认使用 `interactive`，兼容已有的 `interactive-html`。省略高度时自动测量，也可指定 120–1200 像素的固定高度。

````markdown
```interactive height=180
<!doctype html>
<button id="counter">收到 0 封信</button>
<script>
  let n = 0
  document.querySelector('#counter').onclick = e => {
    e.target.textContent = '收到 ' + (++n) + ' 封信'
  }
</script>
```
````

正文中的原始 HTML 不执行。交互块使用缺少同源权限的沙箱 iframe，桌面端限制外部请求、弹窗和导航。请将样式、脚本和资源放在页面内。交互运行状态不随文档保存，脚本仍可能消耗大量资源。打开来源不明的文件前，可在偏好设置中关闭交互 HTML。文档中的 HTTPS 图片会向图片服务器请求资源。

在「壁纸与外观」中可以选择本地壁纸、纯色、面板不透明度、字号和侧栏位置。自选壁纸和最近打开记录保存在本机，可以分别移除和清空。

## 开发与打包

仓库包含源码、插画、图标、测试及 NSIS 安装配置。构建产物保留在本地 `release` 目录。推荐 Windows x64、Node.js 24 和 npm 11。

```powershell
npm ci
npm test
npm run build
npm run test:app
npm run desktop
```

- `npm run dev` 启动浏览器预览，保存时下载副本。完整的文件读写和系统集成使用桌面版。
- `npm start` 重新构建并启动开发版桌面程序。
- `npm run pack` 创建免安装目录，`npm run dist` 同时生成 Windows 安装程序。未配置代码签名证书时，安装程序没有数字签名。
- `npm run test:app` 使用隔离的临时配置和文档运行 Electron 桌面测试，需要先构建。

桌面端使用 Electron，编辑区使用 CodeMirror 6，预览使用 Markdown-it、KaTeX、Mermaid 与 Highlight.js。默认海岸壁纸为 AI 生成的插画。
