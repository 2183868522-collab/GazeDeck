GazeDeck Web 0.4.5  |  Windows x64
==================================

1. 完整解压 ZIP 到可写文件夹。双击 Start-GazeDeck-Web.cmd，保持启动窗口开启。
   网页在 http://localhost:8917/index.html 打开。建议使用 Chrome 或 Edge。
   无需安装 Python、SoundCraft 或下载模型。不要直接打开 public/index.html。
2. 进入「快捷体验」并启动摄像头，允许权限，自然注视屏幕中央。
   收集 60 帧有效画面后，即可使用内置的 168 份识别模板，无需导入档案或录制动作。
   内置模型 v3 来自 15 组去标识来源、846 条有效样本，不含人脸图像。
   要用视线连续调节滑块，请在个人模式完成静息校准、动作录制和滑块校准。
   个人模式下，可在「校准与录制」顶部切换训练环境。「03 动作样本录制」显示当前环境中各动作的样本数。
   录完可撤销最近一个样本，或切换到下一动作。展开「动作与样本管理」可查看当前及历史环境的样本统计并批量管理样本。
3. 进入眼动控制面板，点击「连接 SoundCraft」，等待双轨就绪。
   在「曲目与播放管理」选择 Deck A 或 B，点「播放 / 暂停」。连接本身不会开始播放。
   已有兼容会话时将复用它。请先保存并关闭占用端口 7979 的旧版 SoundCraft。
   选择自己的 .scraft 工程请用「连接诊断」。打开其他工程前先保存并关闭当前工程。
4. 关闭服务请在启动窗口按 Ctrl+C。SoundCraft 独立运行，退出前请保存工程。
   个性化档案保存在当前浏览器及端口的存储空间。若要跨版本使用个人档案，
   请通过「设置」导出和导入。不会上传你录制的动作或视频。
   如果 8917 端口已占用，请先关闭旧服务，或从终端运行 Start-GazeDeck-Web.cmd 9000。

1. Extract the entire ZIP. Run Start-GazeDeck-Web.cmd and keep its console open.
   Use Chrome or Edge at http://localhost:8917/index.html. No separate Python or SoundCraft install is needed.
2. Open Quick Experience, start the camera and allow access. Face the screen naturally for 60 valid frames.
   The bundled v3 model includes 168 templates from 846 de-identified samples across 15 source sets.
   No personal recordings are needed to try gestures. Continuous gaze sliders require personal calibration.
   In personal mode, switch environments at the top of Calibration & recording. Step 03 shows sample
   counts for each gesture in that environment. After recording, undo the latest sample or move on
   to the next gesture.
   Expand Gestures & samples to compare counts across environments and manage samples in batches.
3. Enter Gaze Control Panel and select Connect SoundCraft. When both decks are ready, use Tracks & playback
   to select Deck A or B and press Play/Pause. Connecting alone will not start playback.
   An existing compatible session on port 7979 will be reused. Save and exit other versions before connecting.
   Choose your own .scraft file under connection diagnostics. Save and close the previous project first.
4. Press Ctrl+C in the launcher to stop the server. Save and close SoundCraft separately.
   Keep the same browser and port to reuse local profiles. Profiles can be exported and imported via Settings.
   If 8917 is busy, close the previous server or run Start-GazeDeck-Web.cmd 9000 from a terminal.

Project and notices    https://github.com/2183868522-collab/GazeDeck
Local demo copy        %LOCALAPPDATA%\GazeDeck\Web\Demo
Bundled components     python, soundcraft, public/vendor/mediapipe, public/assets/gazemix/fonts
The CLI under tools is for rebuilding the release. It is not needed to launch the app.
