# 正式插件源码

这里存放官方市场当前分发的 6 个插件。桌面应用不再附带这些插件的归档，也不提供专门的内置安装入口；用户在“插件 → 浏览市场”选择安装。已有安装、授权和插件数据继续保留。`workbench-slots` 和 `sancun-dongtian` 已从市场下架，源码目录保留作历史记录，不进入索引或构建。

| 目录 | 用途 | 构建入口 |
| --- | --- | --- |
| [xerj-search](./xerj-search/README.md) | 可关闭的本机代码与文本资料检索，保留 Grep 回退 | `npm run build` |
| [github](./github/README.md) | GitHub 工作流技能 | `npm run build` |
| [excalidraw](./excalidraw/README.md) | 对话侧栏画板、自动保存、引用选区和导出 | `npm run build` |
| [knowledge-work](./knowledge-work/README.md) | 研究、资料整理和写作 | `npm run build` |
| [office-work](./office-work/README.md) | Word、Excel、PPT 文档操作 | `npm run build` |
| [session-trajectory](./session-trajectory/README.md) | 在会话中浏览消息和工具调用 | 打包已构建的离线页面 |

每个插件在 `.bobannomi-plugin/plugin.json` 声明身份、版本、入口和权限，许可证随插件分发。需要 npm 构建的插件也有依赖锁和检查命令。新增本仓官方插件放在这里，并在根 `marketplace.json` 写 `localPath: "plugins/<name>"`；插件 ID 保持稳定。插件后端、界面、Skill 和测试随对应插件维护，不放入桌面宿主代码。

会话轨迹的 v3 清单、源码和已构建离线页面随市场维护，市场打包已构建页面，不运行依赖宿主仓库工具的页面构建脚本。纸鹤任务助手和三寸洞天已停止市场分发，旧源码和许可证仍留在 `plugins/workbench-slots` 与 `plugins/sancun-dongtian`，不会被当前清单打包。

## 发布与状态

市场清单、用于分发的插件文件和构建工具在 [BbNomi/nomi-plugins](https://github.com/BbNomi/nomi-plugins) 维护。构建把 Git 已跟踪及未忽略的新文件复制到干净临时目录，执行插件构建与检查，再生成归档；忽略的旧 `dist`、依赖和下载缓存不进入快照。公开索引自动记录本仓地址、实际市场 checkout HEAD 和插件路径，不在收录清单预填尚未产生的提交号。

工作区存在未提交改动时，产物由 `dist/build-provenance.json` 标为 PREVIEW，可以本地验证但不能发布。main 分支 CI 核对实际提交和构建凭据后，先发布不可变 Release，再更新市场索引。第三方插件仍可在独立仓库维护并固定提交收录，详见根 [贡献流程](../CONTRIBUTING.md)。

安装仍经过原有权限确认和安装回执。工具权限、操作回执及应用草稿规则不随源码目录或分发方式改变；已有本地安装可从市场明确关联来源后更新，不自动替换。插件运行数据仍属于宿主分配的数据目录，不写回这里。

## 迁入记录

GitHub 工作流插件自下表记录的提交迁入，原有许可证随插件保留。后续代码修改、版本和发布均由本仓维护。

| 本仓目录 | 原始仓库 | 原始提交 | 原始目录 |
| --- | --- | --- | --- |
| `plugins/github` | `rzx007/vykor-plugin-github` | `49a3da416fa8bbbdb25e075ac9c6ac0045485e79` | `plugins/github` |
