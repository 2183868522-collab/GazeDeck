# SoundCraft integration for GazeDeck 0.4.4

Webcam recognition and browser demo playback work independently of SoundCraft. For native audio, use the **SoundCraft 0.21.0 control build** included with GazeDeck. It adds independent deck playback, seeking, waveform readback, speed, EQ, effects and preset controls. It also processes control requests while the SoundCraft window is minimized.

## Connect on Windows x64

Download either package from [GazeDeck Releases](https://github.com/2183868522-collab/GazeDeck/releases).

- **Desktop** — Install the MSI and open GazeDeck from the Start menu.
- **Full web edition** — Extract the entire ZIP, run `Start-GazeDeck-Web.cmd` and keep the terminal open. The workbench opens at [localhost:8917](http://localhost:8917/). The ZIP includes Python, the control build and a two-track demo.

In the gaze control panel, choose **Connect SoundCraft**. GazeDeck reuses a compatible running session or opens the selected project. The default project is a local copy of the demo. Open Tracks & playback, select Deck A or B and press Play.

To switch projects, choose a `.scraft` file in connection diagnostics. Keep its audio files with the project. Save and close any running SoundCraft session before reconnecting. If an incompatible build is using port 7979, save and close that instance first.

## Run from the source checkout

The checkout contains patches and notices. To use the release binaries, copy these two files from the extracted **full web ZIP** into [`soundcraft-runtime/control-0.21.0/`](../soundcraft-runtime/control-0.21.0/).

| ZIP path | Purpose |
| --- | --- |
| `soundcraft/soundcraft.exe` | GazeDeck control build for native audio |
| `tools/soundcraft-cli.exe` | Upstream CLI for creating and checking the demo during packaging |

The MSI builder checks both file hashes. To build the control program yourself, follow the [pinned Rust build instructions](../soundcraft-runtime/control-0.21.0/BUILD.md). The patches target SoundCraft v0.21.0 and its matching eframe revision. The earlier 0.17.1 source archive remains in Git history.

When using plain `serve.py`, start the native program yourself. From the repository root, run the following in separate PowerShell windows, replacing the example path with your project or the demo from the extracted web ZIP.

```powershell
.\soundcraft-runtime\control-0.21.0\soundcraft.exe --control 7979 "C:\path\to\demo\GazeDeck Demo.scraft"
```

```powershell
python serve.py
```

## Connection boundaries

The browser sends same-origin requests to `/api/soundcraft` and its subpaths. The Python bridge forwards allowed operations to SoundCraft over a local TCP JSON-lines connection. Keep both services on loopback. Port 7979 speaks the native control protocol. To change it, pass the same port to SoundCraft's `--control` and the server's `--soundcraft-port`. A positional port such as `python serve.py 9000` changes only the browser address and gives the browser a separate profile store.

Imported audio stays on the local machine outside the repository. Import only material you have rights to use. See [third-party notices and reuse terms](THIRD_PARTY.md) for licensing and attribution.
