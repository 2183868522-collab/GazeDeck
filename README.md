# GazeDeck

**Hands-free music control with a webcam.**

GazeDeck lets you mix two audio tracks using eye movements and blinks. You can choose a track, start playback, adjust volume and shape the sound with EQ and effects. For example, looking right in the Sound & FX menu opens the volume slider. Looking right again raises the volume, and returning your gaze to the centre holds it steady.

Designed for people who have difficulty using hand-operated controls, GazeDeck offers two ways to start. **Quick Experience** uses a built-in recognition model. **Personalized mode** learns your gestures and calibrates the sliders to your gaze range.

GazeDeck is an interaction design prototype. It has not been clinically validated for medical use.

## Download GazeDeck 0.4.5 · Windows x64

| Edition | Download | Launch |
| --- | --- | --- |
| Desktop · 桌面版 | [Windows installer · MSI](https://github.com/2183868522-collab/GazeDeck/releases/download/v0.4.5/GazeDeck-0.4.5-Windows-x64.msi) | Install, then open **GazeDeck** from Start. |
| Full web edition · 完整网页版 | [Browser package · ZIP](https://github.com/2183868522-collab/GazeDeck/releases/download/v0.4.5/GazeDeck-0.4.5-Web-Windows-x64.zip) | Extract everything and run `Start-GazeDeck-Web.cmd`. Keep the console open. Use Chrome or Edge at [localhost:8917](http://localhost:8917/). |

Both downloads include the recognition model, MediaPipe, embedded Python, the **SoundCraft 0.21.0** control build and two synthesized demo tracks. The web edition runs in your browser using a local service for audio control and access to projects. No additional runtime downloads are required. The installer is unsigned. [Release notes and SHA-256 checksums](https://github.com/2183868522-collab/GazeDeck/releases/tag/v0.4.5)

**中文快速开始** · 桌面版安装后从开始菜单打开。网页版请下载上表中的完整 ZIP，解压后双击 `Start-GazeDeck-Web.cmd` 并保持窗口开启。两版均可离线使用。进入「快捷体验」，启动摄像头并授权，自然注视屏幕，采集到 60 帧有效画面即可使用内置模型，无需自己录制或导入样本。视线连续滑块需先在个人模式下校准。要听到示例音频，请进入眼动控制面板，点击「连接 SoundCraft」，选择「曲目与播放管理」和目标音轨，再点击播放。

### What changed in 0.4.5

- Switch training environments at the top of **Calibration & recording**. In **03 · Gesture recording**, the gesture list shows how many samples you have for each gesture in the selected environment.
- After recording, check how many samples you added, undo the latest sample for that gesture or move straight to the next gesture.
- Expand **Gestures & samples** to compare counts across environments and manage samples in batches.

### Shared features

- Both editions share the silver control panel, calibration workbench, gesture list including Look Down, and updated factory settings.
- Directional gestures can be recognized earlier when confidence and eye-open checks pass. The paired SoundCraft build handles commands even when minimized.
- Deck A and Deck B show independent playback markers in light blue and light purple. The project playhead remains available in connection diagnostics.
- Quick Experience v3 includes 846 usable samples from 15 de-identified source sets. First use installs the model automatically. An active custom model stays selected.

### Run from source

The green **Code** button provides source files. To use the bundled native engine and launch it automatically, use the Web ZIP above. For the browser workbench alone, run `python serve.py` in the repository root with Python 3.10+ on Windows, macOS or Linux. Open [localhost:8917](http://localhost:8917/index.html) in Chrome or Edge. Keep the terminal open and press Ctrl+C to stop the service. Opening the HTML file directly bypasses the local server.

See [SoundCraft setup](docs/SOUNDCRAFT.md) to enable real audio from source and [desktop instructions](docs/windows-desktop.md) for camera access, project selection and migration. Browser and desktop profiles have separate local storage. Changing the browser or port also changes the storage origin.

## Quick Experience: try gestures without personal recording

1. Click **Quick Experience** at the top, or open the **Quick Experience** tab.
2. Start the webcam if it is not already running. The camera preview appears in the center of this page.
3. Face the screen naturally and remain relaxed while the temporary **session baseline** is collected. This uses 60 valid face-feature frames, not a fixed number of seconds. A gap in capture can restart collection.
4. Check that the bundled model has loaded and the session baseline is ready. A fresh installation automatically installs **168 templates**; no personal action recording or model training is required.
5. Try **Look Left, Look Right, Look Up, Look Down, Long Blink, and Double Blink**, one at a time, returning to rest between gestures. The page displays recognition results; it does **not** execute music commands on this page. Natural movement and Unknown results are not commands.
6. Once ready, use the button to **enter advanced control with the Quick Experience model**. Follow the current on-screen direction labels to navigate GazeDeck.

Quick Experience is a convenience entry path, not a claim of calibration-free or universally accurate recognition. It uses cross-source templates and a new temporary baseline. It does **not** replace your existing personal samples or calibration. In the current implementation, its advanced-control environment does **not** carry an independent gaze-slider calibration. Use manual slider controls, or switch to the personalized workflow below for calibrated continuous gaze adjustment.

The model manager can import/export a Quick Experience package, synchronize local users' latest samples, build/evaluate a candidate, enable it, and restore saved or initial versions. These actions manage the browser's local Quick Experience state; they do not update the public repository. The bundled model has not been evaluated in the same user-study conditions as the personalized mode.

## Personalized mode: calibrate, record, then control

1. Create or select a local user profile. Stop Quick Experience control and return to the regular training workflow when using your personal model.
2. Open **Calibration & recording**. For a new setup, start **Rest calibration** and look naturally at the centre of the screen. For a familiar setup, select the matching training environment at the top of the page.
3. Optionally complete **five-direction calibration**: center, left, right, up and down. This estimates personal eye-motion ranges. Default sensitivity parameters remain available if this calibration is skipped.
4. Record several examples of each intentional gesture: **Look Left, Look Right, Look Up, Look Down, Long Blink and Double Blink**. Also record **Natural** examples of ordinary, unintended movements. Natural examples help distinguish commands from routine motion.
5. For continuous sliders, complete the separate **left–center–right gaze-slider calibration**. It is distinct from the five-direction gesture calibration. Calibration pacing can be adjusted in Settings.
6. Use the recognition/testing controls to check your samples. The **Test & Improve** workflow can generate a candidate from reviewed errors and compare it on independent confirmation trials; it changes training samples only when you explicitly apply the improvement.
7. Open the **Gaze Control Panel**. Choose a function first, then a target (**A, B or AB**) using the current labels. Manual simulation buttons let you inspect the same interface workflow without relying on recognition.

Each edition keeps personal profiles, samples and settings on your device. Export a profile before switching editions, changing browsers or clearing site data. Calibration and model selection stay local.

## Music interaction tutorial

### First use: browser demonstration

Enter GazeDeck and use the displayed direction labels to select functions and target decks. The default demonstration tracks are **silent placeholders**. Import your own local audio through the library/settings panel to hear browser playback.

For imported browser audio, play/pause, volume, seeking and playback-rate changes affect the HTML audio player. Demonstration EQ, effect and tone-preset controls illustrate the interaction workflow; they do **not** perform the SoundCraft DSP processing in the browser.

### Continuous parameter adjustment

With a personal gaze-slider calibration, open a parameter popup:

| Input | Behavior |
|---|---|
| Look left / right | Decrease / increase the value |
| Larger horizontal offset | Faster adjustment |
| Return to the central region | Stop adjustment |
| Look up | Restore the value from when the popup opened, keeping it open |
| Look down | Keep the current value and close |
| Long Blink | Enter/leave observation mode; gaze commands are suspended while observing |
| Double Blink | Cancel or undo where that operation supports it |

Parameter values stay within their supported ranges. The value label follows the slider thumb. The exact effect of discrete directions outside a popup depends on the current page; use its labels instead of assuming a fixed global direction-to-command mapping.

### Real audio control with SoundCraft

1. In either packaged edition, select **Connect SoundCraft** in the Gaze Control Panel. If a compatible session is running, it is reused. Otherwise the launcher opens the selected project or creates a local copy of the two-track demo.
2. Check the A/B bindings. Select **Tracks & playback**, choose Deck A or Deck B and press **Play/Pause**. A connection alone does not start playback.
3. To select a different project, open connection diagnostics and choose a `.scraft` file. Save and close the current SoundCraft session before reconnecting. Keep the project and its audio files together.

The implemented real-control path supports A/B independent play/pause and bounded seeking; AB project transport and positioning; track replacement from project material or the imported library; volume, three-band EQ, reverb/delay/chorus, playback-rate adjustment, tone presets and audio reset. Live replacement does not require manually pausing A first; the other deck can keep playing. Undo is available only for supported operations. Track BPM/Key metadata may be unavailable and is not automatically inferred from arbitrary audio.

Transient status-read failures trigger read-only recovery checks. Controls must be retriggered after recovery; stale commands are not replayed. A changed project/session or sustained failure requires reconnecting. Returning to training retains an existing real-control connection for up to one minute before disconnecting it.

See [verification status](docs/VERIFICATION.md) for the difference between code coverage, recorded native command/readback checks, and unverified end-to-end audio/eye-control behavior.

## Technical architecture

```text
Webcam → MediaPipe Face Landmarker → 25-D features
        ├─ Personal baseline + recorded personal samples
        └─ Temporary session baseline + bundled Quick Experience templates
             ↓ normalization → temporal segmentation → resampling
             ↓ DTW similarity + distance-weighted kNN → rejection / command gating
             ↓ GazeDeck navigation and parameter controls
             ├─ Browser demonstration (HTML audio for imported files)
             └─ same-origin HTTP → serve.py → local TCP → SoundCraft

Continuous slider: relative iris signal → left/center/right calibration
                   → central dead zone + rate mapping → bounded parameter value
```

- Features: **17 eye/brow blendshape values, 2 eye-aperture values, 4 relative iris-position values and 2 coarse head-motion values**.
- The bundled classifier uses 20 resampled frames, a three-frame DTW band, distance-weighted kNN with k = 3, duration weight 1 and rejection factor 2. New personal profiles use rejection factor 3.1.
- New personal profiles enable closest-guess execution and test scoring. You can disable these independently in Settings. Quick Experience uses its own rejection rules.
- Personal segmentation defaults are onset 3.3, offset 1.5, a 350 ms rest interval, 60–2000 ms gesture duration and 400 ms command cooldown. Personal and slider calibration duration multipliers both default to 1.5×. In the control panel, sufficiently distinct open-eye directions can finish after 110 ms at rest.
- Continuous sliders use averaged horizontal iris displacement with coarse head-yaw compensation. Their calibrated rate controller is separate from temporal gesture classification; discrete recognized gestures provide popup restore/close and observation/cancel operations.

Key implementation files are `src/features.js`, `baseline.js`, `personal-calibration.js`, `segmenter.js`, `classifier.js`, `engine.js`, `gaze-slider.js`, `quick-model.js`, `quick-experience.js`, `gazedeck-flow.js`, `gazedeck-ui.js`, `soundcraft-client.js`, `soundcraft-panel.js`, and `serve.py`.

## Data, privacy and licenses

The bundled Quick Experience package contains **168 templates (24 per class across six gestures plus Natural)** and **846 de-identified numerical source samples across 15 source sets**, with model configuration and offline evaluation records. Source sets are not asserted to be 15 independent study participants. The package does not include participant names, user-profile identifiers, camera videos, raw face/eye images, personal device descriptions, or private local paths. See [data documentation](docs/DATA_AND_PRIVACY.md).

The project owner authorized public distribution of these de-identified features/templates. De-identification does not guarantee that derived biometric features cannot be linked back to individuals. No unrestricted data reuse license is implied. Raw participant recordings and full personal browser profiles are excluded.

**GazeDeck code and research-data reuse licenses are pending author specification.** This public repository does not add an MIT, Apache or Creative Commons grant to those materials. Bundled third-party components retain their own licenses and notices; see [third-party notices](docs/THIRD_PARTY.md). The native source changes are distributed as patches.

## Evaluation and limitations

In a user study with **10 participants**, GazeDeck correctly recognized **224 of 296** intentional gestures (**75.7%**). These figures come from the project team's study. The release checks did not reproduce that analysis, and the results do not establish the accuracy of Quick Experience.

Important current limits include sensitivity to camera placement, head motion and lighting; dependence on representative personal samples; a Quick Experience population/domain mismatch risk; missing independent slider calibration in the Quick Experience entry path; no separately matched Quick Experience user study; and no validated end-to-end latency or listening-quality benchmark. Communication Board, Rhythm Accompaniment and other exploratory modules remain in the source but are not presented as core validated outcomes.

## Repository contents and developer checks

| Path | Contents |
|---|---|
| `index.html`, `*.css`, `src/`, `assets/` | Browser application, SVG-based interface blocks and recognition/control logic |
| `data/quick-model-default.v1.json` | Built-in model package; format v1, active model v3 |
| `models/`, `vendor/` | Face Landmarker model and local MediaPipe runtime |
| `serve.py`, `start.sh` | Local web service and SoundCraft bridge; optional uv launcher |
| `soundcraft-runtime/control-0.21.0/` | Native setup, patches and third-party notices |
| `desktop/windows/`, `desktop/web/` | Desktop and full browser package launchers and builders |
| `tests/`, `scripts/` | Existing automated tests and supporting developer scripts |
| `docs/`, `third-party-licenses/` | Setup, data scope, verification and third-party license records |

For developer tests, use Node.js 22 or newer. See [verification scope](docs/VERIFICATION.md) for release checks and earlier limitations. To build on Windows x64, first follow [SoundCraft setup](docs/SOUNDCRAFT.md) to place both pinned executables in `soundcraft-runtime/control-0.21.0/`. Then use Python 3.11+ from the repository root. Each builder writes its output to `dist/`.

```powershell
python -B desktop/windows/build.py
python -B desktop/web/build_web.py
```

## Troubleshooting

| Problem | What to check |
|---|---|
| Page cannot load | Extract the full Web ZIP, run `Start-GazeDeck-Web.cmd` and check its reported port |
| Camera unavailable | Use localhost, allow permission, choose the correct device, and close another application holding it |
| Baseline keeps restarting | Keep a visible face and a steady capture stream during collection |
| Quick model missing | Confirm `data/quick-model-default.v1.json` was extracted; inspect the local server error |
| No sound in demonstration | Default tracks are silent; import your own audio and check the output volume |
| SoundCraft cannot connect | Save and close incompatible instances on port 7979. In a packaged edition, click Connect SoundCraft again. |
| Gaze slider does not move | Complete independent slider calibration in personalized mode; Quick Experience currently has no such calibration |
| Stale interface after updating files | Reload with **Ctrl+F5**; do not delete personal browser data just to refresh code |

## Project credits

- **Yuxuan YANG** — Lead author
- **Zhan CHEN** — Early development support
