# Kiln

Describe a web app in plain words. Claude writes it, runs it in a live preview beside the chat, and keeps every version so you can step back.

- Chat on the left, live preview on the right, with Preview / Code tabs and desktop, tablet and phone widths
- Each change creates a new version; pick any version from the menu or the chat
- Three suggested next changes after every build
- Copy the code or download the app as a single `.html` file
- Projects are saved in your browser (local storage)

## How it works

Kiln is a static site with no build step and no server. It calls the Claude API straight from the browser through the official TypeScript SDK (`@anthropic-ai/sdk@1.9.0`, loaded from jsDelivr), using **your own Anthropic API key**:

- Model: `claude-opus-5-5`, streamed, effort `medium`
- Server-side refusal fallbacks are on (`fallbacks: "default"`), so a declined request is retried on a fallback model in the same call
- The system prompt is cached (`cache_control`) to cut cost on follow-up edits

Your key is stored only in that browser's local storage and sent only to `api.anthropic.com`. Anyone who opens a deployed copy of Kiln must bring their own key; nothing is shared.

Generated apps run in a sandboxed iframe (`allow-scripts allow-forms allow-modals`, no same-origin access).

## Run locally

```bash
python3 -m http.server 5173
```

Then open http://localhost:5173 and click **API key** to add your key from the [Claude Console](https://console.anthropic.com/settings/keys).

## Files

- `index.html` – page markup and the API key dialog
- `app.css` – styles, light and dark themes
- `app.js` – project storage, the Claude call, streaming and parsing of the generated app
