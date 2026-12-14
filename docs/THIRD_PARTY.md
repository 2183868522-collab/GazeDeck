# GazeDeck 0.4.4 third-party components and reuse status

## GazeDeck code and research features

Code and data licenses are separately pending author specification. No repository-wide permissive license is added. The project owner's authorization to make this release public is not represented as an unrestricted downstream reuse license.

## MediaPipe

Local `vendor/` files package `@mediapipe/tasks-vision` 0.10.35. Its upstream license is Apache-2.0. Original vendor notices are retained and the full text is included in `third-party-licenses/Apache-2.0.txt`.

`models/face_landmarker.task` is Google's Face Landmarker float16/1 bundle. The included file SHA-256 is `64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff`.

The following sources document the model bundle and its components.

- [Face Landmarker overview](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker)
- [Model bundle](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task)
- [Face Mesh V2 model card](https://storage.googleapis.com/mediapipe-assets/Model%20Card%20MediaPipe%20Face%20Mesh%20V2.pdf)
- [Blendshape V2 model card](https://storage.googleapis.com/mediapipe-assets/Model%20Card%20Blendshape%20V2.pdf)
- [BlazeFace short-range model card](https://storage.googleapis.com/mediapipe-assets/MediaPipe%20BlazeFace%20Model%20Card%20(Short%20Range).pdf)

The component model cards declare Apache-2.0. MediaPipe is a third-party feature extractor, distinct from the GazeDeck research templates and their pending data reuse terms.

## SoundCraft control build

The Windows desktop and full web packages include a modified build of [SoundCraft 0.21.0](https://github.com/storytold/soundcraft/releases/tag/v0.21.0), copyright 2026 ArtCraft Team and the SoundCraft contributors. The full web ZIP also includes the upstream Windows CLI for generating and verifying the demo project.

Upstream SoundCraft is available under the [MIT License](../soundcraft-runtime/control-0.21.0/LICENSE-MIT) or [Apache License 2.0](../soundcraft-runtime/control-0.21.0/LICENSE-APACHE). The [NOTICE](../soundcraft-runtime/control-0.21.0/NOTICE) and [asset attribution](../soundcraft-runtime/control-0.21.0/ATTRIBUTION.md) document separate terms for dependency fonts and other assets. ArtCraft names, marks and logos remain subject to the upstream brand terms. This integration implies no upstream endorsement.

The [build instructions and patches](../soundcraft-runtime/control-0.21.0/BUILD.md) identify the local changes to SoundCraft and eframe. No new license for GazeDeck additions is asserted. The earlier 0.17.1 source archive remains in Git history.

## Other bundled components

The workbench uses Barlow Semi Condensed, copyright 2017 The Barlow Project Authors, under the [SIL Open Font License 1.1](../assets/gazemix/fonts/OFL.txt). Both Windows packages include embedded CPython. The desktop MSI also includes Electron and Chromium. The bundled runtimes retain their respective license notices.
