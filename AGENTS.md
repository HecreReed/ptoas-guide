# ptoas-guide 网站协作

这里维护公开站点 `https://hecrereed.github.io/ptoas-guide/`。用 Node.js 18+ 即可定位和检查内容，无需安装依赖或编译 PTOAS。

## 从网址开始

在仓库根目录运行 `node tools/guide.mjs find '<网址或关键词>'`。网址用引号包住，保留查询参数和锚点。命令输出 JSON，`file` 和 `line` 指向正文，`key` 是条目名，`viz` 指向动图分派分支，`code` 列出相关脚本。

```bash
node tools/guide.mjs find 'https://hecrereed.github.io/ptoas-guide/ascend/?arch=a3#op-tload'
node tools/guide.mjs find 'pto.comm.tput_async_gather'
node tools/guide.mjs find 'glossary/ub/'
node tools/guide.mjs find 'ascend/comm/#sec-sdma'
node tools/guide.mjs find 'docs/#doc=docs%2Fzh%2Ftileop%2F00-index.md'
```

## 修改位置

| 目标 | 位置 |
| --- | --- |
| Op 正文、规则和代码示例 | `content/ops/*.json`。按完整键名取条目，例如 `data["comm.tput"]`。同名字段优先用 `a3` 或 `a5` 覆盖值。架构专属修改只改相应子对象。两端都要改时检查已有覆盖值。 |
| Op 动图与交互 | `js/ops-ascend.js` 配置顺序、分类和 `viz.kind`。`js/viz-ascend-vpto.js` 的 `getAvVizParamDefs` 和 `drawAscendVptoOpViz` 负责参数与绘制。相同 kind 可能被多个 Op 复用。工作台交互在 `js/page-common.js`，架构默认值在 `js/ascend-arch-profiles.js`。 |
| 术语 | `content/terms/*.json` 按 slug 组织。详情页、目录、搜索、别名和悬浮提示共用该数据。保留已有 slug 和链接。 |
| 文档阅读器 | `docs/content/` 下的 Markdown 或 PTO 文件。若改了标题、摘要、文件大小或路径，同步 `docs/manifest.json` 中相应条目。这里是上游资料快照，注明本地修订，保留来源。 |
| 专题与实验室 | 对应目录的 `index.html`、`js/page-*.js`。双向代码实验室在 `js/labs.js`。全站样式在 `styles.css`。 |

只修改相关条目，保留顺序和两空格 JSON 格式。数据由浏览器直接读取，不需要生成副本。技术结论依据公开规范、源码或可复现实验，区分示意和已验证结果。私有 WSE 资料留在原有私有站。

## 检查与发布

1. 查看 `git status -sb`，保留其他人的工作。编辑前同步最新的 `origin/main`。多人同时修改时只合并自己的改动。
2. 运行 `node tools/guide.mjs check` 和 `git diff --check`。用 `python3 -m http.server 8080 --bind 127.0.0.1` 预览原网址对应的路径。改动动图或交互后在浏览器验证实际操作、窄屏布局和控制台。改共享绘制逻辑时也检查另一个共用该逻辑的 Op。结构检查不能替代硬件或编译验证。
3. 用户要求发布时，文字、动图和交互均可用贡献者自己的 GitHub 写权限直接推送，无需 PR。只提交本次修改。检查 `git log --oneline origin/main..HEAD`，再运行下列命令。发布工具会检查工作区和目标仓库，推送当前已提交的 HEAD 到 main，由 GitHub Pages 自动部署。

   ```bash
   node tools/guide.mjs publish --dry-run
   node tools/guide.mjs publish
   ```

4. 若远端有新提交，先 fetch，在自己的本地分支整合并复测，禁止强推。没有写权限时保留本地修改或提供 `git format-patch -1 --stdout` 生成的补丁。不要借用其他账号或在网页中写入凭据。发布后核对远端提交和线上页面。
