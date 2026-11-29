# Free voice options for Acme Realty

Researched: 2026-11-16. Scope: incoming Telegram voice transcription (STT) and outgoing Arabic speech (TTS). Research only; no providers enabled, models downloaded, packages installed, or credentials changed. See also [detailed TTS investigation](free-arabic-tts.md).

## Decision

Recommended first local STT trial: **faster-whisper, multilingual small, CPU int8**, compared against **Moonshine Arabic Tiny Streaming**. Recommended Egyptian-voice demonstration candidate: **edge-tts Salma/Shakir**, conditional on acceptable service terms and fictional data only. For an official hosted alternative with a free allowance, evaluate **Groq STT + Saudi Arabic Orpheus TTS**; it is not Egyptian. For wholly local speech processing, evaluate **Chatterbox Multilingual** for TTS, accepting uncertain speed on this laptop. These are engineering recommendations, not measured quality rankings.

Free local inference means no per-request API bill, not free hardware, electricity, operations, or hosting. Telegram delivery and the existing OpenRouter text model remain separate parts of the system. Local speech processing does not make the entire bot offline or keep the resulting transcript away from its configured text model.

## Current machine and application evidence

Read-only inspection found Intel i7-1065G7, approximately 16GB system RAM, and NVIDIA GeForce MX230. `nvidia-smi --query-gpu=name,memory.total --format=csv,noheader` reports 4096MiB GPU memory. Python and FFmpeg executables exist. This does not establish CUDA/cuDNN compatibility or model throughput; start CPU-first and benchmark before attempting GPU acceleration. Do not reuse another application's Python environment.

The existing `src/speech.ts` separates `transcribe(Buffer)` and `synthesize(string)` behind `Speech`; its implemented remote adapter is OpenAI-specific. Incoming and outgoing buffers are validated as OGG/Opus. Adding free alternatives requires implementation; changing a model name alone cannot provide a new speech backend.

## Incoming speech shortlist

| Candidate | Hosting / fees | Evidence and limitations | Assessment |
|---|---|---|---|
| [faster-whisper](https://github.com/SYSTRAN/faster-whisper) | Local; no API fee | CTranslate2 Whisper implementation, CPU int8, silence filtering. Current GPU dependencies include CUDA12/cuDNN9. Published benchmarks use different hardware. | Practical initial baseline: multilingual `small`, not `small.en`. |
| [whisper.cpp](https://github.com/ggml-org/whisper.cpp) | Local; no API fee | MIT, Windows/CPU support and integer quantization. CLI example requires 16-bit WAV; decode Telegram audio first. | Alternative local runtime, not an additional required component. |
| [Moonshine Arabic Tiny Streaming](https://github.com/moonshine-ai/moonshine/blob/main/docs/models/available-models.md) | Local; no API fee | Current Arabic streaming model is 34M parameters and MIT. Older Arabic Tiny/Base non-streaming checkpoints are noncommercial. | Promising lightweight alternative without Whisper ancestry; Egyptian business vocabulary needs testing. |
| [Meta Omnilingual ASR](https://github.com/facebookresearch/omnilingual-asr) | Local; no API fee | Multiple model sizes; fairseq2 dependency and extra Windows setup. Official results include `arz_Arab`. | Research alternative; not the first integration on this laptop. |
| [Groq transcription](https://console.groq.com/docs/speech-to-text) | Hosted; free tier with quotas | Official multilingual `whisper-large-v3` and `whisper-large-v3-turbo`; 25MB free-tier upload ceiling. | Low local compute; audio leaves the server. |

Whisper is an OpenAI-origin open model, but running it locally does **not** call OpenAI's paid API or require an OpenAI account. The upstream code and weights are MIT according to its [README/license](https://github.com/openai/whisper). If avoiding all OpenAI-origin technology is a requirement, choose the current Moonshine streaming model rather than Whisper or Groq Whisper.

License verification must name the exact checkpoint. Moonshine's [license documentation](https://github.com/moonshine-ai/moonshine/blob/main/docs/license.md) explicitly distinguishes current MIT streaming models from legacy noncommercial models. The older [moonshine-tiny-ar model card](https://huggingface.co/moonshine-ai/moonshine-tiny-ar) must not be assumed to identify the MIT streaming replacement.

The [Omnilingual results CSV](https://github.com/facebookresearch/omnilingual-asr/blob/main/per_language_results_table_7B_llm_asr.csv) lists Egyptian Arabic under `arz_Arab`. These are results for a particular 7B model and dataset, not proof of the smaller model's Egyptian Telegram accuracy. Its [repository license](https://github.com/facebookresearch/omnilingual-asr/blob/main/LICENSE) is Apache2; pin and inspect the selected weights before release.

## Hosted free allowance and privacy

The [Groq limits page](https://console.groq.com/docs/rate-limits) currently lists Whisper models at 20 requests/minute, 2,000/day, 7,200 audio seconds/hour and 28,800/day: two audio hours/hour and eight/day, shared by the organization. It lists Arabic Orpheus at 10 requests/minute, 100/day, 1,200 text tokens/minute and 3,600/day. Account limits may differ and change; verify the account Limits screen before relying on capacity. Stop/queue on quota exhaustion; do not enable paid fallback automatically.

[Groq TTS documentation](https://console.groq.com/docs/text-to-speech) identifies `canopylabs/orpheus-arabic-saudi` as Saudi Arabic, with WAV output by default. An OpenAI-compatible URL is an API format, not evidence of an OpenAI account or bill.

The [Groq data policy](https://console.groq.com/docs/your-data) says inference content is not retained by default, with reliability/abuse exceptions up to30 days; customers can enable ZDR in Data Controls. Remote processing still occurs. Production approval must include provider terms, controls and company data policy; free access alone is not approval.

## Outgoing speech shortlist

| Candidate | Egyptian Arabic / deployment | Main qualification |
|---|---|---|
| [edge-tts](https://github.com/rany2/edge-tts) | Online Microsoft Edge service; Egyptian Salma/Shakir voices | Useful demonstration candidate, no API key. Client license is separate from service permission, availability and commercial terms. |
| [Chatterbox Multilingual](https://github.com/resemble-ai/chatterbox) | Local Arabic synthesis; Egyptian quality unproven | MIT project/weights; benchmark CPU speed and memory. Do not assume 4GB GPU support. |
| [Piper](https://github.com/OHF-Voice/piper1-gpl) | Local; available Arabic voice is Jordanian | GPL engine and separate voice/data licenses. Do not adopt `ar_JO-kareem-medium` for company synthesis without resolving source-data restrictions. |
| [Groq Orpheus](https://console.groq.com/docs/text-to-speech) | Official hosted Saudi Arabic API | Free allowance, remote text processing, limited daily capacity; no Egyptian claim. |
| [Moonshine TTS](https://github.com/moonshine-ai/moonshine) | Local Arabic advertised | Code's MIT license does not grant all voice/data rights. Check per-language assets before selection. |

See the companion report for model-card links, exact license distinctions and why popular Kokoro/Qwen/XTTS recommendations cannot simply be assumed to meet Egyptian commercial requirements.

## Proposed integration, not executed

1. Split provider configuration into independent STT/TTS choices and compose them behind `Speech`; never route a voice to OpenRouter chat as though it were already text.
2. For local engines, keep models loaded in a dedicated Python worker bound to loopback, with authenticated requests and bounded execution. Use a project-specific virtual environment. Pin package versions, model artifact and license record.
3. Preserve private-chat employee authorization before downloading/processing audio. Recheck before sending results. Bound decoded duration, bytes, output length, processing timeout and temporary files. Exclude audio, tokens and private contacts from routine logs.
4. Use one bounded local speech queue initially, preserving employee context isolation. Eight conversations do not imply eight concurrent model inference jobs. Make cancellation and timeout explicit.
5. Transcribe incoming OGG/Opus, detect silence and reject unclear audio rather than fabricate a property request. Normalize numbers for display only after retaining the actual transcript; do not guess ambiguous prices or codes.
6. Run the existing authorized property tools on the transcript. Send text first; generate speech only from that employee's permitted response. Convert MP3/WAV TTS output using FFmpeg to an OGG container with Opus codec; retain current buffer validation.
7. Audio failure leaves the text response usable. No automatic switch to a paid provider. Spoken confirmations remain insufficient for a mutation; retain the typed/button confirmation workflow.
8. Define raw voice/temp-file deletion explicitly before production; the existing message-text retention policy is not automatically a policy for binary audio.

## Acceptance experiment

Use 20–30 consented, fictional-data recordings in Egyptian Arabic, including noise, silence, short clips and Arabic/English mixing. Compare the same inputs across the two local STT candidates, optionally Groq. Include:

- «عايز شقة في مدينتي لحد خمسة مليون وتسعمية ألف».
- «مقدم مليون ونص والباقي على سبع سنين».
- Palm Hills, Madinaty, installments, `PH-102` and `M-19`.
- Negation, corrections and ambiguous amounts: «مش خمسة، خمسة ونص».

Measure numeric/code exact matches, complete filter accuracy, transcription errors, p50/p95 latency, peak RAM, timeouts and behavior under eight queued users. Evaluate TTS intelligibility, prices, codes and project names with Egyptian listeners. Reject any path that silently executes an incorrect price/code. No real recordings were transcribed and no voices were listened to in this research, so no candidate is declared the best Egyptian model.

## Recommended sequence

1. Local STT comparison and text replies first; validate entity accuracy.
2. Egyptian Edge voice demonstration only after accepting its remote-service conditions, or use the official Groq Saudi voice if dialect is acceptable.
3. Benchmark local Chatterbox when eliminating third-party speech processing is the priority. A truly local acceptable Arabic TTS remains an evaluation gate, not a promise about this GPU.
4. Release only after privacy, licensing, queueing and audio-format tests pass. All operational bot changes remain pending.
