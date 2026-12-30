# 会话轨迹

在桌面会话的「轨迹」标签中浏览用户消息、助手回复和工具调用。顶部按记录顺序定位，列表以用户消息分组。搜索当前已加载的记录，选择工具可查看状态、公开参数和结果，也可定位到对话中的原消息。

## 安装

可以从[插件市场](https://bbnomi.github.io/nomi-plugins/)安装「会话轨迹」，也可以构建下面的离线 ZIP。

在 BobanNomi 宿主仓库根目录执行下面的命令，重新生成离线页面 `ui/trajectory.html` 和可导入的 `.plugin-dist/session-trajectory.zip`。1.1.0 需要支持插件清单 v3 的工作台。页面通过宿主注入的 `window.nomi.connect()` 连接，打包时只引用桌面 SDK 的类型。

```sh
node plugins/session-trajectory/build.mjs
```

在桌面打开「插件 → 添加扩展 → 导入插件包」，选择 ZIP 并批准桌面显示、阅读会话内容和定位原消息。打开一个会话后，点击「对话」旁的「轨迹」。

## 数据从哪里来

页面可见后订阅会话。隐藏期间暂停读取，再次显示时恢复分页和未完成的详情。会话失效或页面连接关闭时，清空已显示的消息、搜索和详情，忽略迟到的结果。

宿主按授权分页返回当前会话可读的记录。插件收到会话更新后重新读取，选择工具时才请求详情。宿主过滤内部字段，并为截断的内容提供标记。顶部轨道表示记录顺序，插件接口目前没有真实调用耗时、历史工具 Schema、子调用关系或内部上下文。

[根清单](.bobannomi-plugin/plugin.json)中的 `views.trajectory` 声明会话槽位和页面文件。页面布局和样式在 [trajectory.template.html](trajectory.template.html)，交互与读取逻辑在 [trajectory.ts](trajectory.ts)。修改后重新构建离线页面和 ZIP。
