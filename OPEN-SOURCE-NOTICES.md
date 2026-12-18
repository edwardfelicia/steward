# Natural voice dependency notices

Steward's optional natural narration uses the following third-party components. These notices describe the components, not a new license for unrelated Steward code or any user's books. Existing upstream license notices are retained under `vendor/kokoro`, including linked license comments in the generated runtime. Exact dependency versions and integrity values are recorded in `tools/reader-neural/package-lock.json`; the build entry point and reproducible build script are included in the repository.

| Component | License information | Upstream source |
| --- | --- | --- |
| Kokoro-82M v1.0 model weights and English voices | Apache-2.0 | https://huggingface.co/hexgrad/Kokoro-82M |
| Kokoro ONNX conversion | Apache-2.0, pinned revision `468588286ebb2dd77c25b9771e5d165896538cce` | https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX |
| kokoro-js 1.2.1 | Apache-2.0 | https://github.com/hexgrad/kokoro/tree/main/kokoro.js |
| Transformers.js 3.5.1 | Apache-2.0 | https://github.com/huggingface/transformers.js/tree/3.5.1 |
| phonemizer 1.2.1 wrapper | Apache-2.0; its embedded eSpeak NG component has separate GPL terms | https://github.com/xenova/phonemizer.js |
| Embedded eSpeak NG | GPL-3.0-or-later; do not treat the entire phonemizer binary as Apache-only | https://github.com/espeak-ng/espeak-ng |
| ONNX Runtime Web / Common | MIT | https://github.com/microsoft/onnxruntime |

The eSpeak NG source, build instructions and GPL text are available in its upstream repository, including `emscripten/README.md` and `COPYING`. Upstream phonemizer source includes its JavaScript wrapper and embedded engine assets. Preserve those component terms and source access when redistributing the generated voice runtime. The optional pack is not a license grant for imported EPUBs, PDFs or Bible translations; those remain subject to their own permissions.

`vendor/kokoro/THIRD-PARTY.json` records package-level metadata as declared by the npm packages. It is not a complete statement of embedded-component licenses; the eSpeak NG notice above is intentionally additional.
