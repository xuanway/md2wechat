<h1 align="center">
  <img src="assets/logo.svg" alt="" width="42">
  md2wechat
</h1>

<p align="center">
  <strong>用 Markdown 写作，让公众号排版更轻松。</strong><br>
  <em>写作 · 预览 · 排版 · 复制</em>
</p>

<p align="center">
  <img src="docs/example.png" alt="md2wechat 编辑器：左侧编辑 Markdown，中间预览文章，右侧调整排版" width="600">
</p>

## 🌐 在线使用

<span style="color: #28a745; font-weight: bold;">在线地址：</span>**[md2wechat 在线编辑器](https://xuanway.github.io/md2wechat/)**。


## 🚀 本地运行

<span style="color: #1677ff; font-weight: bold;">运行：</span>

```sh
cd md2wechat  # 进入项目目录
npm ci        # 安装项目依赖
npm run dev   # 启动本地开发服务器
```

打开 [http://127.0.0.1:5173](http://127.0.0.1:5173)。服务仅监听本机，按 `Ctrl+C` 停止；可通过环境变量 `PORT` 修改端口。

运行 `npm run build` 可生成 `dist/index.html`，用浏览器打开即可**离线使用**。


<span style="color: #1677ff; font-weight: bold;">验证：</span>

```sh
npm test              # 运行单元测试
npm run test:browser  # 运行浏览器测试
npm run notices       # 检查第三方许可证声明
```

## 📝 开始写作

1. **导入或新建**：新建草稿，或拖入 Markdown 文件和文中引用的图片。
2. **编辑与排版**：实时预览文章，调整主题、字体、间距和图片大小。
3. **复制到公众号**：粘贴到公众号后台，发布前检查图片、链接和样式；还可以**导出 Markdown 或 HTML**。
4. **封面图片设置**：使用「封面截图」制作公众号文章封面。

> [!TIP]
> 1）调整图片大小时，先完整选中编辑区中的图片命令，再使用图片大小滑块；设为 `0` 可恢复原始大小。
> 2）草稿、排版设置和本地图片保存在当前浏览器的 IndexedDB 中，更换浏览器或访问地址、清理浏览数据后可能无法访问。请定期导出 Markdown 备份。不同标签页同时修改同一草稿时，较晚保存的版本会另存为副本。
> 3）有序和无序列表可分别调整缩进、项目间距以及列表前后的间距。
> 4）首次打开的示例文章末尾有分类图标表，可直接复制图标。

## ✨ 编译规则

- **Markdown**：支持常用格式、表格、脚注和代码高亮；原始 HTML 按文本显示。
- **链接**：非微信网页链接默认转为文末脚注，可在排版设置中关闭。
- **图片**：支持粘贴或拖入 PNG、JPEG、GIF、WebP；本地图片按文件名匹配。导出 Markdown 时，已匹配图片会嵌入正文；如需保留排版，请同时导出 HTML。
- **复制**：提供富文本和纯文本。
