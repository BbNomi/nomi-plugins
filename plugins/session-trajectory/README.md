# 会话轨迹

在聊天的「轨迹」标签中查看用户消息、助手回复和工具调用。记录按用户消息分组，可以搜索已加载的记录、查看工具的公开参数和结果，或定位到原消息。需要 Nomi Desktop 1.2.47 或更新版本。

从插件市场安装后，为插件启用读取会话内容的权限。若要使用「定位原消息」，还需批准定位消息的权限。插件通过 Nomi 的工作台接口读取当前会话的已获准内容。

## 更新离线页面

页面源文件在 BobanNomi 仓库的 `examples/plugins/session-trajectory`。在该仓库根目录运行 `node examples/plugins/session-trajectory/build.mjs`，会把页面与 `@bobannomi/plugin-view` 一起打进 `ui/trajectory.html`。更新分发时同步根清单、桌面声明、生成页面和许可证，并递增插件版本。

当前离线页面构建自 BobanNomi 提交 `0c03237cbc1b86b8ad75405708a680de41a7fa4e`。
