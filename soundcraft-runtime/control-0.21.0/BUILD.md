# SoundCraft 0.21.0 for GazeDeck

This Windows x64 control build includes the GazeDeck commands for independent deck transport and seeking, track rates, material waveforms, track levels, EQ, effects and tone presets. The versioned base is SoundCraft v0.21.0, commit `8e700934fd37f74377b21d8625329ac517012e54`. [Official source and release](https://github.com/storytold/soundcraft/releases/tag/v0.21.0)

Start `soundcraft.exe --control 7979 "path\to\project.scraft"` to open a project for GazeDeck. On this path SoundCraft skips the automatic update check. GazeDeck supplies each matching control build. To check the running engine, the native `ui.inspect` method reports its package version, startup-check setting and update dialog state in `soundcraft_updates`.

## Build the native program

The Windows control server posts a dedicated event to the UI thread. It can dispatch audio commands and read their acknowledgements while the main window is minimized, without changing the idle repaint timer. The eframe patch uses the same egui revision as the SoundCraft workspace. Keep the two checkouts side by side.

On a Windows x64 developer workstation with Rust (MSVC toolchain), Visual C++ Build Tools and a Windows SDK, run the following from a short writable directory. The source and dependency revisions are pinned. The URL below retrieves the upstream project.

```powershell
$patches = "<path-to-GazeDeck>\soundcraft-runtime\control-0.21.0"
git clone --no-checkout https://github.com/storytold/egui.git egui-gazedeck
git -C egui-gazedeck checkout --detach b9770908e0f304896f9658d239a7b29cf8af1564
git -C egui-gazedeck apply --check "$patches\gazedeck-eframe.patch"
git -C egui-gazedeck apply "$patches\gazedeck-eframe.patch"
git clone --depth 1 --branch v0.21.0 https://github.com/storytold/soundcraft.git
cd soundcraft
git rev-parse HEAD
git apply --check "$patches\gazedeck-control.patch"
git apply "$patches\gazedeck-control.patch"
$env:SOUNDCRAFT_REQUIRE_WINRES = "1"
$env:CARGO_PROFILE_RELEASE_LTO = "false"
cargo build --release --locked -p soundcraft --bin soundcraft
```

The program is written to `target\release\soundcraft.exe`. The adjacent `soundcraft-cli.exe` comes from the upstream Windows 0.21.0 distribution and is used to generate and check GazeDeck's two-track example at package build time. The desktop application ships the GUI control program and upstream notices. GazeDeck changes are recorded in the patch. See `LICENSE-MIT`, `LICENSE-APACHE`, `NOTICE` and `ATTRIBUTION.md`.
