# Project Rail

**A project manager for VS Code, with git worktrees built in.** Every project you work on, in one
list — grouped, searchable, and one click away. Each project's worktrees fold out under its card, so
a branch can be opened without pinning it as a separate project first.

Repository and issue tracker: [github.com/OneFanki/project-rail](https://github.com/OneFanki/project-rail)

![Project Rail sidebar](docs/screenshots/sidebar.png)

<details>
<summary><b>中文说明 · Chinese</b></summary>

<p><strong>VS Code 项目管理器。</strong> 所有项目集中一处，分组归类，一键切换。</p>

<p>仓库与问题反馈：<a href="https://github.com/OneFanki/project-rail">github.com/OneFanki/project-rail</a></p>

<h3>解决什么问题</h3>

<p>VS Code 自带文件树、最近打开列表、命令面板——但它们都不认识「项目」这个概念。你一周要在七八个仓库之间来回切，每次都要走「文件 → 打开文件夹 → 翻目录」或者在一个越滚越长的最近列表里找。</p>

<p>Project Rail 补上这一层：一份<strong>你自己维护的项目清单</strong>，不是被动记录你打开过什么。</p>

<h3>特性</h3>

<ul>
  <li><strong>集中管理</strong> —— 所有项目一个列表，而不是散落在最近打开记录里</li>
  <li><strong>分组归类</strong> —— 工作、个人分开；折叠收纳，项目和分组都能拖拽调整顺序</li>
  <li><strong>不用右键也能安全切换</strong> —— 空窗口直接加载项目，已有工作区自动开新窗口，单击永远不会覆盖你正在做的事情</li>
  <li><strong>工作树一览</strong> —— 每个项目的 git worktree 折叠在卡片下方，点一下就能打开，不必再单独添加</li>
  <li><strong>卡片而非列表</strong> —— 每个项目有从路径生成的配色徽章，四个名字相近的仓库也能一眼分清</li>
  <li><strong>搜索过滤</strong> —— 按名称、路径或分支名实时筛选</li>
  <li><strong>路径丢失提示</strong> —— 文件夹被移走或删除时标记出来，可直接移出清单</li>
</ul>

<h3>使用</h3>

<p>点击活动栏的 Project Rail 图标打开侧边栏。</p>

<h4>添加项目</h4>

<table>
  <tr><th>方式</th><th>入口</th></tr>
  <tr><td>添加一个或多个文件夹</td><td><strong>添加</strong> → <em>添加已有文件夹...</em></td></tr>
  <tr><td>把当前打开的文件夹存为项目</td><td><strong>添加</strong> → <em>将当前文件夹保存为项目</em></td></tr>
  <tr><td>选一个文件夹并在这里打开</td><td><strong>添加</strong> → <em>打开文件夹作为项目...</em></td></tr>
  <tr><td>选一个文件夹并在新窗口打开</td><td><strong>添加</strong> → <em>在新建窗口打开文件夹...</em></td></tr>
  <tr><td>新建分组</td><td><strong>添加</strong> → <em>新建分组...</em></td></tr>
</table>

<h4>操作项目</h4>

<table>
  <tr><th>操作</th><th>方法</th></tr>
  <tr><td>在当前窗口打开</td><td>单击卡片，或右键 → <em>在当前窗口打开</em></td></tr>
  <tr><td>在新窗口打开</td><td>右键 → <em>在新窗口打开</em>，或中键单击</td></tr>
  <tr><td>移动到分组</td><td>拖动卡片到目标分组，或右键 → <em>移动到分组...</em></td></tr>
  <tr><td>调整项目顺序</td><td>拖动卡片，插入线显示落点，松开即定位</td></tr>
  <tr><td>调整分组顺序</td><td>拖动分组标题到另一个分组的上方或下方</td></tr>
  <tr><td>在文件资源管理器中显示</td><td>右键 → <em>在文件资源管理器中显示</em></td></tr>
  <tr><td>从清单移除</td><td>右键 → <em>从列表移除</em>（文件夹本身不会删除）</td></tr>
  <tr><td>折叠分组</td><td>单击分组标题</td></tr>
  <tr><td>重命名 / 删除分组</td><td>右键分组标题</td></tr>
</table>

<p>拖动会先经过几像素的判定才开始，所以点击时手抖一下不会误触发排序；排序结束后也不会顺带打开项目。拖到边缘会自动滚动，落到分组标题上则追加到该分组末尾。</p>

<p>新添加的项目追加在列表末尾，不会把已有卡片往下挤。</p>

<p>单击卡片会替换当前窗口的工作区。如果希望单击总是开新窗口，把 <code>projectRail.openInNewWindow</code> 设为 <code>true</code>。无论怎么设置，右键菜单始终提供两种方式。</p>

<p>项目名固定取文件夹自身的名字，所以不会和磁盘上的实际情况脱节。</p>

<h3>工作树</h3>

<p>项目如果是 git 仓库，把鼠标移到它的徽章上，首字母会变成一个箭头，点一下就在卡片下方展开 worktree 列表。徽章本身就是按钮，点击范围整个 30px 方块，不用去瞄一个小箭头。</p>

<ul>
  <li>点分支名直接打开，不必先把 worktree 添加成独立项目</li>
  <li>分支名作标签，游离 HEAD 显示短提交号</li>
  <li>中键在新窗口打开，右键菜单提供两种打开方式和「在文件资源管理器中显示」</li>
  <li>搜索框输入分支名会自动展开并只列出匹配项</li>
  <li>目录已被删除但 git 还记着的 worktree 会标为路径丢失</li>
</ul>

<p><strong>单击的默认行为</strong>：当前窗口<strong>没有</strong>打开文件夹时，直接加载项目；已经有文件夹时，在新窗口打开。这样随手一点就不会覆盖正在进行的工作，不需要每次去右键菜单里挑。</p>

<p>worktree 列表每次都是现读 git，不写进配置，所以在终端里新建的 worktree 刷新一下就会出现。如果一个文件夹自己是链接 worktree（<code>.git</code> 是文件而不是目录），它只显示「工作树」标记，不展开兄弟节点——它们属于同一个主仓库，挂在它下面会造成错误的层级暗示。</p>

<h3>设置</h3>

<table>
  <tr><th>设置项</th><th>默认值</th><th>说明</th></tr>
  <tr><td><code>projectRail.openInNewWindow</code></td><td><code>false</code></td><td>总是用新窗口打开项目，即使当前窗口是空的。关闭时见上方「单击的默认行为」</td></tr>
</table>

<h3>环境要求</h3>

<p>VS Code 1.90 或更新版本。无运行时依赖、无遥测、不联网。项目清单保存在 VS Code 的全局状态里，所有窗口共享。</p>

<h3>许可证</h3>

<p>MIT</p>

</details>

VS Code gives you a file tree, a recent-folders list, and a command palette that knows nothing about
the projects you actually work on. Project Rail adds the missing layer: an explicit, curated list of
projects that you control.

## Features

- **One list for all your projects.** Not a history of what you happened to open, but a list you
  build deliberately.
- **Groups.** Separate work from side projects in collapsible sections; both projects and groups
  reorder by dragging.
- **Safe switching by default.** An empty window loads the project; a window that already has a
  folder opens it in a new one, so a plain click never discards what you are working on.
- **Git worktrees.** Each project's worktrees fold out under its card and open in one click — no
  need to pin them as separate projects first.
- **Cards, not rows.** Each project gets a colour badge derived from its path, its name, and its
  full path — enough to tell four similar-sounding repos apart at a glance.
- **Search.** Type to filter across names, paths and branch names.

A project is a folder on disk. That is the implementation; the feature is having your projects
organised and reachable.

## Usage

Click the Project Rail icon in the activity bar.

### Adding projects

| Action                                    | Where                                     |
| ----------------------------------------- | ----------------------------------------- |
| Add one or more folders                   | **Add** → _Add folder..._                 |
| Save the folder open in this window       | **Add** → _Save this folder as a project_ |
| Pick a folder and open it here            | **Add** → _Open folder as project..._     |
| Pick a folder and open it in a new window | **Add** → _Open folder in new window..._  |
| Create a group                            | **Add** → _New group..._                  |

### Working with projects

| Action                     | How                                                                |
| -------------------------- | ------------------------------------------------------------------ |
| Open in the current window | Click the card, or right-click → _Open in current window_          |
| Open in a new window       | Right-click → _Open in new window_, or middle-click                |
| Move to a group            | Drag it onto the target group, or right-click → _Move to group..._ |
| Reorder projects           | Drag a card; the insertion line shows where it will land           |
| Reorder groups             | Drag a group header above or below another group                   |
| Reveal the folder          | Right-click → _Reveal in file explorer_                            |
| Remove from the list       | Right-click → _Remove from list_ (the folder is not deleted)       |
| Collapse a group           | Click its header                                                   |
| Rename or delete a group   | Right-click the group header                                       |

A drag only starts once the pointer has travelled a few pixels, so a click with a shaky hand is
still a click; and a finished reorder no longer opens the project it moved. Dragging near an edge
scrolls the list, and dropping onto a group header appends to that group.

Newly added projects go to the end of the list, so existing cards never shift down.

Clicking a card replaces the workspace of the current window. Set `projectRail.openInNewWindow` to
`true` if you would rather a plain click always opened a new window; the context menu offers both
actions regardless.

A project's name is always the folder's own name, so it cannot drift from what is on disk. Entries
whose folder has been moved or deleted are dimmed and marked **MISSING**; opening one offers to
remove it from the list.

### Worktrees

When a project is a git repository, hovering its badge swaps the initials for a chevron; click it to
fold the worktrees out under the card. The badge is the button, so the target is the whole 30px tile
rather than a small arrow beside it.

- Click a branch to open it — no need to pin each worktree separately
- The branch is the label; a detached HEAD shows the short commit instead
- Middle-click opens in a new window; the context menu offers both window modes plus Reveal
- Typing a branch name in the search box expands the list and shows only the matches
- A worktree whose directory is gone but which git still records is marked as missing

**What a plain click does:** with no folder open, the project loads into the current window; with a
folder already open, it opens in a new window. A stray click therefore never replaces work in
progress, without going through the context menu every time.

The worktree list is read from git on every render and never written to the settings, so one created
in a terminal shows up after a refresh. A folder that is itself a linked worktree (`.git` is a file,
not a directory) is only marked as one and never expanded: its siblings belong to the same
repository root, and listing them under it would imply the wrong hierarchy.

## Settings

| Setting                       | Default | Description                                                                               |
| ----------------------------- | ------- | ----------------------------------------------------------------------------------------- |
| `projectRail.openInNewWindow` | `false` | Always open in a new window, even from an empty one. See "What a plain click does" above. |

## Requirements

VS Code 1.90 or newer. No runtime dependencies, no telemetry, no network access. The project list
lives in VS Code's global state and is shared by every window.

## Development

```bash
npm install
npm run watch        # bundle on change
npm run typecheck
npm test
npm run icon         # regenerate media/icon.png from media/icon.svg
npm run preview      # render the sidebar UI to PNG files
```

Press `F5` to launch an Extension Development Host.

`npm run preview` loads the webview markup in headless Chromium with fake project data and writes
`.p-*.png` files, so layout changes can be checked without clicking through VS Code. It is a
development aid only and is excluded from the published package.

## License

MIT

## Links

- Repository: [github.com/OneFanki/project-rail](https://github.com/OneFanki/project-rail)
- Issues: [github.com/OneFanki/project-rail/issues](https://github.com/OneFanki/project-rail/issues)
- Changelog: [CHANGELOG.md](https://github.com/OneFanki/project-rail/blob/main/CHANGELOG.md)
