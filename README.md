# Qwen API egg for Pelican

Runs a small Qwen model on a CPU-only [Pelican](https://pelican.dev) server and serves an OpenAI-compatible API. Includes a starter Discord bot that uses it.

- **Server:** [llama.cpp](https://github.com/ggml-org/llama.cpp) (`llama-server`)
- **Default model:** [Qwen3.5-4B](https://huggingface.co/Qwen/Qwen3.5-4B), 4-bit (`Q4_K_M`)
- **No GPU needed**

## Which model?

| Model | Download | Peak memory | Reply speed | Prompt speed |
|---|---|---|---|---|
| Qwen3.5-4B (default) | 2.7 GB | 4.5 GB | 11 tokens/s | 65 tokens/s |
| Qwen3.5-2B | 1.3 GB | 2.1 GB | 25 tokens/s | 160 tokens/s |

Measured with 6 threads on an Intel i5-1135G7 laptop CPU, with a 1,840-token prompt and a 150-token reply. Your server will differ. The prompt cache can add up to 512 MB over time.

Start with the 4B for better answers. Use the 2B if replies feel slow.

## Install the egg

1. In the Pelican admin area, open **Eggs**, choose **Import**, and select `egg-qwen-llamacpp.yaml`.
2. Create a server with the egg:
   - **Memory:** 6 GB for the 4B, 4 GB for the 2B
   - **CPU:** 600% (match the `CPU Threads` variable: 600% is 6 threads)
   - **Disk:** 8 GB
   - **Allocation:** IP `127.0.0.1`, port `8080`
   - **API Key:** a long random value, for example from `openssl rand -hex 32`
3. Wait for the install to download the model, then start the server.

Wings maps a `127.0.0.1` allocation to its internal Docker address, `172.18.0.1` by default. Other servers on the node can reach it, but the internet can't. If your node uses another address, look for `docker.network.interface` in the Wings config, usually `/etc/pelican/config.yml`.

To call the API from another machine, use a public allocation instead and put an HTTPS reverse proxy in front of it. Plain HTTP sends the API key unencrypted.

## Use the API

Run this on the node:

```bash
curl http://172.18.0.1:8080/v1/chat/completions \
  -H "Authorization: Bearer YOUR_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model": "qwen", "messages": [{"role": "user", "content": "Hello!"}]}'
```

Any OpenAI-compatible client works with the base URL `http://172.18.0.1:8080/v1`.

## Discord bot

The bot answers @mentions and `/ask`. It remembers recent messages in each channel until it restarts, and handles one question at a time.

1. Create an application in the [Discord Developer Portal](https://discord.com/developers/applications) and copy its bot token. No privileged intents are needed.
2. Invite it with the `bot` and `applications.commands` scopes, and the View Channels, Send Messages and Read Message History permissions. Add Send Messages in Threads if you use threads.
3. In Pelican, create a server with the [Node.js generic egg](https://github.com/pelican-eggs/generic/tree/main/nodejs). Choose Node.js 22 or newer, set **User Uploaded Files** to `1`, and keep **Main file** as `index.js`.
4. Upload the contents of `bot/` to the server's root folder.
5. Copy `.env.example` to `.env`, fill it in, and start the server.

| Setting | Value |
|---|---|
| `DISCORD_TOKEN` | Bot token |
| `LLM_BASE_URL` | `http://172.18.0.1:8080/v1` |
| `LLM_API_KEY` | The egg's API key |
| `SYSTEM_PROMPT` | The bot's personality and rules |

## Switch to the 2B model

Change these variables, then reinstall the server:

| Variable | Value |
|---|---|
| Model Repository | `unsloth/Qwen3.5-2B-GGUF` |
| Model File | `Qwen3.5-2B-Q4_K_M.gguf` |
| Model SHA-256 | `aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223` |

Other GGUF models work the same way. Clear the SHA-256 if you don't have one. Old models stay in `models/` until you delete them.

## Troubleshooting

- **Server is killed or restarts:** it ran out of memory. Lower the context size or prompt cache, or use the 2B.
- **Slow replies:** check that `CPU Threads` isn't higher than the CPU limit or the number of physical cores.
- **Bot can't reach the model:** check the address and port, and that the node's firewall allows traffic from the Docker network to that port.
- **401 error:** the API keys don't match.

## License

[MIT](LICENSE). Models and llama.cpp have their own licenses.
