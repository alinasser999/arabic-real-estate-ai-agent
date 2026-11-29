# NVIDIA NIM primary, Groq fallback — fictional-data setup

The local free chain is NVIDIA NIM → Groq → OpenRouter free-only. The configured NVIDIA model is nvidia/nemotron-3.5-super-vl-120b-a12b; NVIDIA currently lists it as a Free Endpoint and its API supports OpenAI-style chat completions and tool calls. Free endpoint capacity and access can change.

## Configure keys

1. Sign in at [NVIDIA Build](https://build.nvidia.com/), open the Nemotron model page, and use **Get API Key**. NVIDIA documents hosted NIM at https://integrate.api.nvidia.com/v1/chat/completions with bearer authentication in its [API quickstart](https://docs.api.nvidia.com/nim/docs/api-quickstart).
2. Open the local .env and paste the key only after NVIDIA_NIM_API_KEY=. Do not paste it into chat, screenshots, logs, or tracked files.
3. Keep these settings:

~~~dotenv
MODEL_PROVIDER=nvidia_groq
NVIDIA_NIM_API_KEY=YOUR_NVIDIA_API_KEY
GROQ_API_KEY=YOUR_GROQ_API_KEY
MODEL_FREE_TIER_CONFIRMED=true
INVENTORY_PROVIDER=fictional
~~~

OPENROUTER_API_KEY enables the last fallback. In the Nanobot pilot, OpenRouter is required by the pilot's startup guard. GEMINI_API_KEY is no longer used.

MODEL_FREE_TIER_CONFIRMED=true is an operator confirmation: use NVIDIA's Free Endpoint and keep the Groq account on its free plan. It does not inspect account billing. OpenRouter requests are separately pinned to the existing :free model allowlist with a zero-price ceiling. The app never selects a paid model for this chain. NVIDIA's NIM Developer Program documents free hosted API access for prototyping; this is quota-limited, not an availability promise.

## Routing and safety

- NVIDIA NIM is tried first, then Groq, then OpenRouter if its key is configured. Quota, credit, transient server, and connection failures advance to the next configured provider.
- The NIM request pins a single Free Endpoint model, disables streaming for the JSON chat parser, and uses supported low reasoning effort. Tool execution and authorization remain in the trusted Node backend.
- A tool loop continues on the selected provider first. NIM reasoning content is preserved only when continuing through NIM; cross-provider fallback omits provider-specific reasoning fields.
- A provider switch never replays a completed business action. Malformed responses execute no tools. If every configured provider is unavailable, the bot returns a safe unavailable message.
- Keep this chain on fictional property data. The free hosted APIs are for development/prototyping and are not approved for confidential owner, client, or company information.

## Validate locally

Run npm run model:check. This checks local configuration only; it does not send a request, validate the API key, verify NVIDIA/Groq account status, or measure remaining quotas. Then stop the existing worker cleanly and restart with npm run dev. Do not run two workers against the same database.

The API/model identifier and free endpoint listing can change. Confirm the model remains labeled **Free Endpoint** in the [NVIDIA model catalog](https://build.nvidia.com/models) before using it. The [NVIDIA API reference](https://docs.api.nvidia.com/nim/reference/nvidia-nemotron-3_5-super-vl-120b-a12b-infer) documents this model's chat endpoint and tool-call format.