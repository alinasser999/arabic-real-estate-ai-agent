# Local QA observability

Langfuse is optional and disabled by default. The application only permits a loopback URL and refuses to enable tracing in production.

## Start a self-hosted development instance

Use the official [Langfuse Docker Compose guide](https://langfuse.com/self-hosting/deployment/docker-compose) and its current Compose file. Change every value marked `CHANGEME`, keep the web port bound to `127.0.0.1`, and do not publish the instance to the public internet. Local Compose is for development and QA, not a high-availability production deployment.

After Langfuse is ready, create a local account, organization, project, and project API keys in its UI. Put those keys only in the local `.env` file:

```dotenv
LANGFUSE_ENABLED=true
LANGFUSE_BASE_URL=http://127.0.0.1:3000
LANGFUSE_PUBLIC_KEY=pk-lf-...
LANGFUSE_SECRET_KEY=sk-lf-...
```

Restart the agent. Set `LANGFUSE_ENABLED=false` to stop exporting traces.

## Data sent to Langfuse

The allowlist contains only a pseudonymous employee alias, channel, fixed model label, processing stage, duration, safe error/fallback category, tool name, and result count. The exporter is configured to accept only `leader_*` spans. Application code does not set span input/output and drops transcript text, prompts, raw tool arguments, owner names, and phone numbers before export. Telemetry errors are fail-silent and do not change agent behavior.

The alias uses a per-process random salt by default, so it is not a cross-restart employee identifier. Do not add transcript, prompt, tool-argument, property, or contact fields to the telemetry types or exporter.
