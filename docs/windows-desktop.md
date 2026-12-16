# GazeDeck for Windows

## 安装和首次使用

1. 在 64 位 Windows 电脑上打开 `GazeDeck-0.4.5-Windows-x64.msi`，安装到当前用户。桌面版自带浏览器引擎、Python、MediaPipe 和识别模板，可离线使用。桌面版与完整网页版共享内置快捷模型 v3，包含 15 组去标识来源的 846 条有效样本及 168 份识别模板。无需导入档案或自行录制动作。
2. 从 Windows 开始菜单打开 **GazeDeck**。点击「快捷体验」，启动摄像头，在权限框中选择「允许」，面向屏幕自然注视，等待会话基线就绪。若系统阻止摄像头，在 Windows 的摄像头隐私设置中允许桌面应用访问摄像头。
3. 进入眼动控制面板，点击顶部的真实控制连接按钮。首次使用会创建包含两条合成音轨的可编辑示例，打开随应用提供的 SoundCraft，并配对 A、B 轨道。在「曲目与播放管理」中可用播放／暂停检查输出。
4. 使用自己的工程时，在「连接诊断」点击「选择工程…」，选择 `.scraft` 文件，并让配套音频跟随原工程目录。GazeDeck 会记住位置。若 SoundCraft 已经在控制端口上运行，继续使用当前工程。保存并关闭它后，下次连接会打开所选工程。「使用双轨示例」可恢复默认选择。
5. 关闭 GazeDeck 窗口会结束它启动的网页桥接服务。SoundCraft 是独立编辑器，可以先保存工程，再关闭其窗口。

本版随附 SoundCraft 0.21.0 的 GazeDeck 控制版，通过控制端口启动时关闭自动更新检查。若旧版 SoundCraft 正在占用控制端口，请先保存工程并关闭旧版，再点击「重试连接」。

桌面桥接服务自行分配本机空闲端口。SoundCraft 控制端口默认为 7979。如需另一控制端口，可用 `GazeDeck.exe --soundcraft-port=7980` 启动。

## 录制个人动作

1. 打开「校准与录制」。首次使用个人模式时，先完成静息校准。已有校准记录时，可在页面顶部切换训练环境。
2. 打开「03 动作样本录制」，从动作列表查看当前环境中每个动作的样本数。录完后，核对本轮新增和该动作累计的样本数。录错时可点「撤销最近一个样本」。准备好后，点「下一动作」继续。
3. 展开「动作与样本管理」，查看当前环境与历史环境的样本统计。用每行的「···」批量管理样本。清空当前环境的样本只影响所选动作，删除动作则会移除所有环境中该动作的样本和绑定。

## 档案和升级

桌面版有固定的本机数据空间。关闭、重新启动或更新 GazeDeck 后，个人档案和快捷模型继续从同一位置读取。

新装应用的个人校准和滑块校准时长均为 1.5 倍。起始和结束阈值分别为 3.3 和 1.5，静息确认 350 ms，最长动作 2000 ms，冷却 400 ms，拒识严格度 3.1。

新档案默认开启「控制面板执行」和「测试评分」中的最像动作选项。个人模式下，识别结果为「未知」时，控制面板可执行最相似动作的指令。测试时，最相似动作与目标一致就计为成功。需要严格识别时，可在「设置 → 识别与评分」分别关闭这两项。

「恢复系统默认」会还原识别与评分、校准与滑块、摄像头辅助参数，并将计算设备恢复为 GPU。切换计算设备后需重启应用。个人样本和校准结果会保留。共享默认只保存调节参数，保留每位用户的最像动作选项和本机计算设备选择。

- 从旧网页版迁移个人档案时，在原来的浏览器和端口打开「设置」，选中用户，点击「导出此用户档案」。在桌面版的「设置」中点「导入为新用户」，核对名称、样本数和训练环境。每个要迁移的用户各导入一次。
- 对于自行调整过的快捷模型，在原版「快捷体验」的模型管理区导出模型包，在桌面版同一位置导入。首次使用自带模型可直接开始体验。
- 桌面档案和工程选择位于 `%LOCALAPPDATA%\GazeDeck\Desktop`。首次打开示例会在其 `Demo` 子目录生成个人副本。声音曲库与循环设置位于 `%LOCALAPPDATA%\GazeDeck`，可与本机网页版共用。在原工程目录启动一次新版网页服务即可迁移该目录的旧循环配置。
- Windows「已安装的应用」可卸载 GazeDeck。卸载保留用户数据和用户工程。更换电脑前，请导出需要的档案和模型，并另行备份音频工程。

## Build on Windows x64

From the source root, run `python -B desktop/windows/build.py` with Python 3.11 or later. The builder verifies pinned distributions of Electron, embedded CPython, rcedit and WiX before staging the application. Its cache is `%LOCALAPPDATA%\GazeDeckBuildCache`. A subsequent build can use `--offline`; the MSI is written to `dist`. Only the build computer needs Python.

The package includes the bundled Quick Experience model, the compatible SoundCraft control build and two locally synthesized audio tracks. Browser profiles, personal audio projects and development backups are excluded. Third-party notices are included with their respective components. This local build is unsigned.
