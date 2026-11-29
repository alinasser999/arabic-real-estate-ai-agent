# Free Arabic TTS options for Acme Realty

Research checked: 2026-11-16. Scope: generating spoken replies, not speech recognition. Primary sources only. No packages installed, weights downloaded, synthesis performed, or application source changed for this research.

## Recommendation

Two candidates deserve a bounded listening/latency test: **Edge TTS for a fictional-data Egyptian-voice demonstration**, and **Chatterbox Multilingual for private, locally generated Arabic speech**. Neither has been demonstrated on this machine. “Free” here means no metered model API fee for the self-hosted route; hardware, electricity and hosting still cost money.

Edge is an unofficial client of a remote Microsoft service. Treat it as an optional demo dependency, not an established commercial service agreement. Chatterbox is the stronger local licensing candidate from the reviewed options, but Egyptian pronunciation and the actual hardware capacity need measurement. This is an engineering shortlist, not a legal assurance.

| Candidate | Arabic/Egyptian fit | Where synthesis happens | Main limit | Decision |
| --- | --- | --- | --- | --- |
| `rany2/edge-tts` | Egyptian voice IDs exist; actual colloquial delivery untested | Microsoft online endpoint | Unofficial client; remote service rights, retention and reliability not established by its software license | Optional fictional-data demo |
| Resemble Chatterbox Multilingual | Arabic supported; no Egyptian quality guarantee | Local after model acquisition | 500M model; local latency/VRAM unmeasured | First local quality candidate |
| Piper `ar_JO-kareem-medium` | Jordanian voice, not Egyptian | Local | Exact reviewed model inherits a Lessac training chain with commercial restrictions identified by Piper | Do not choose as business default |
| Moonshine TTS `ar-msa` | Standard Arabic, not Egyptian | Local after assets are cached | Must inspect the actual selected voice and G2P asset licenses | Further provenance review needed |
| Kokoro-82M / Qwen3-TTS standard releases | Arabic absent from documented supported language lists | Local | Wrong current language fit | Exclude for Arabic MVP |
| Coqui XTTS-v2 | Arabic supported | Local | CPML model/output license is noncommercial | Exclude from company deployment without separate rights |

The table is an assessment based on the sources below; it is not a measured comparison.

## Edge TTS: fastest Egyptian demonstration, with cloud caveats

The [repository](https://github.com/rany2/edge-tts) uses Microsoft Edge's **online** speech service, documents MP3 output, and directly demonstrates `ar-EG-SalmaNeural`. Its [constructor](https://github.com/rany2/edge-tts/blob/master/src/edge_tts/communicate.py) accepts text/voice/settings without a customer API-key argument. This supports a no-user-key integration; it does not make synthesis offline.

[Microsoft's voice listing](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/language-support) names Egyptian female `ar-EG-SalmaNeural` and male `ar-EG-ShakirNeural`. That Azure listing does not guarantee availability or identical service terms through the Edge endpoint. Query the installed client's voice list before relying on either voice; test colloquial Egyptian words, mixed English project names and numbers.

The [actual code license](https://github.com/rany2/edge-tts/blob/master/LICENSE) is LGPLv3 for the project, with an MIT exception for the subtitle composer. These are software permissions, not a Microsoft business API contract or a grant concerning the remote service. No commercial-use/data-processing/SLA guarantee was established by the reviewed documentation. Text leaves our server, so protected business details cannot be approved for this route solely because the client is open source.

Reliability concern is concrete: the README documents removal of custom SSML after Microsoft restricted it. This is evidence that endpoint behavior changes independently of our release. Keep text replies working when voice fails; do not depend on undocumented endpoint behavior for required business functionality. [Source](https://github.com/rany2/edge-tts)

## Chatterbox Multilingual: local Arabic candidate

The [official repository](https://github.com/resemble-ai/chatterbox) lists Arabic (`ar`) for the 500M multilingual model. Turbo and Nano are English models in its current model table; their smaller sizes and performance claims should not be attributed to Arabic. Examples allow `cuda`, `cpu`, or `mps`, save WAV, and use `ChatterboxMultilingualTTS`. The project reports development/testing with Python 3.11 on Debian 11. Windows integration is therefore an additional validation step, not proven by that statement.

Both the repository and the [publisher's model card](https://huggingface.co/ResembleAI/chatterbox/blob/main/README.md) identify MIT licensing. This is materially clearer than inferring voice rights from a generic repository banner. It does not establish consent for arbitrary cloned voices; use a stock voice or a reference recording supplied with explicit speaker permission.

No authoritative minimum VRAM requirement for the multilingual model was established in the reviewed sources. A 500M parameter count is not a GPU memory guarantee: runtime weights, intermediate state, decoder and concurrency also matter. Do not promise eight simultaneous jobs or real-time output on the MX230 merely from its 4GB capacity. Start with one bounded TTS worker, queue requests, and measure cold/warm memory and p50/p95 latency.

Arabic language support does not establish Egyptian dialect accuracy. Listening tests must cover prices, unit IDs, Madinaty/New Cairo project names and ordinary Egyptian phrasing before selection.

## Piper: lightweight runtime, exact voice rights matter

The reviewed [Kareem medium model card](https://huggingface.co/rhasspy/piper-voices/blob/main/ar/ar_JO/kareem/medium/MODEL_CARD) states Jordanian Arabic, one speaker, 22,050Hz, dataset license “See URL”, and fine-tuning from the US English Lessac medium voice. The dataset reference is [arabicttstrain](https://github.com/AliMokhammad/arabicttstrain/); that link is not itself an explicit permissive grant in the model card.

Piper's [licensing guidance](https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/LICENSING.md) separates its GPL-3.0-or-later engine from voice rights, requires walking the entire training ancestry, and identifies Lessac corpus limitations excluding commercial synthesis. It notes retrained voices may keep their names, so the exact downloaded version's card matters. Consequently, the current Kareem card does **not** justify advertising this voice as cleared for Acme Realty's business use. This is a provenance gate, not a claim that GPL prohibits commercial activity. A future permissively sourced Arabic replacement can be reconsidered with its whole chain documented.

## Moonshine TTS: avoid confusing STT licensing with voice licensing

The [TTS guide](https://github.com/moonshine-ai/moonshine/blob/main/docs/using/text-to-speech.md) lists `ar-msa`, supports retrieving samples for headless synthesis, and describes cached local voices. Its published Arabic evaluation is MSA; it is not an Egyptian conversational benchmark. [Asset provenance](https://github.com/moonshine-ai/moonshine/blob/main/core/moonshine-tts/data/ar_msa/README.md) identifies an Arabic diacritization model and optional lexicon, which are additional dependencies to review.

The [license page](https://github.com/moonshine-ai/moonshine/blob/main/docs/license.md) explicitly says TTS/G2P model and data rights follow their own readmes and upstream sources. Therefore the MIT status of an Arabic **streaming STT** release is not a blanket TTS license. If a selected Arabic voice is Piper Kareem, its exact card and training chain still need the review above; this research did not establish a different fully cleared Egyptian Moonshine voice.

## Attractive alternatives that do not solve this exact requirement

- **Kokoro-82M:** Apache-2.0 model, but the publisher's [supported language codes](https://github.com/hexgrad/kokoro/blob/main/README.md) cover English variants, Spanish, French, Hindi, Italian, Japanese, Brazilian Portuguese and Mandarin, with no Arabic entry. Adding an Arabic phonemizer alone does not establish an Arabic-trained voice.
- **Qwen3-TTS:** the [official model table](https://github.com/QwenLM/Qwen3-TTS) lists ten languages without Arabic. Do not confuse this with Qwen speech recognition support or promise Arabic through an `Auto` setting.
- **XTTS-v2:** [Coqui documentation](https://docs.coqui.ai/en/dev/models/xtts.html) includes Arabic, but the model's [actual LICENSE.txt](https://huggingface.co/coqui/XTTS-v2/raw/main/LICENSE.txt) restricts model and outputs to noncommercial use. Free download and a permissive inference-library license do not override the model license. Internal company operation should not be assumed noncommercial.

## Integration with the existing Node/Telegram application

Local source inspected: `src/speech.ts`. The `Speech.synthesize(text)` contract returns a `Buffer`; `validVoice` currently expects OGG/Opus magic bytes and a maximum 5MB output. It also rejects empty input or input longer than 2,000 characters in the existing OpenAI implementation. These are current application constraints, not general engine limits.

Proposed integration, not implemented:

1. Keep the current authorization and text response path. Synthesize only the reply already approved for that employee; recheck access before delivery. A separate voice job must never fetch a fuller property record.
2. Separate STT and TTS provider selection rather than forcing both behind one paid provider. A composite `Speech` implementation can retain the current interface.
3. Run local models in a warm Python sidecar/worker or bounded subprocess. Use fixed executable/argument arrays, no shell interpolation of employee/model text, and send text through stdin or a private request body. Bind a sidecar to loopback with authentication; never expose an arbitrary synthesis/file API publicly.
4. Edge commonly yields MP3 and Chatterbox WAV. Convert to OGG/Opus using FFmpeg, e.g. equivalent fixed arguments `-i input.wav -vn -ac 1 -ar 48000 -c:a libopus -b:a 32k output.ogg`. Check exit status, actual codec/container, duration and output limit; a renamed MP3 will fail our validator. Telegram's [sendVoice API](https://core.telegram.org/bots/api#sendvoice) permits additional formats today, but keeping OGG/Opus preserves our stricter existing contract.
5. Cap text length/audio duration, enforce a timeout and queue limit, use random private temp paths, and clean files on success/failure. Avoid logging text/audio or provider URLs containing credentials. Do not cache confidential speech across employees.
6. Send the written answer first; if synthesis fails, preserve that answer and report that the voice could not be produced. Keep mutation confirmation as an authenticated tool workflow rather than treating generated speech as evidence of approval.

## Acceptance experiment before implementation selection

Use fictional data and approximately 20 short/long Egyptian samples. Include `M-05`, prices such as 5,900,000 EGP, 200 square metres, installment schedules, project names, Arabic/English mixing and negation. Native listening should check meaning and naturalness separately; a pleasant voice reading a wrong price is a failure.

Measure download footprint separately from loaded RAM/VRAM; record cold start, warm latency, failures and several queued employee jobs. Test text fallback and cancellation after employee revocation. Record exact code version, checkpoint revision, voice source and licenses. No runtime, listening, commercial-rights or production-readiness claim is made by this research alone.
