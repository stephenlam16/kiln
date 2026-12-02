# Kiln

Describe a web app in plain words. Gemini or Claude writes it, runs it in a live preview beside the chat, and keeps every version so you can step back.

- Chat on the left, live preview on the right, with Preview / Code tabs and desktop, tablet and phone widths
- Each change creates a new version; pick any version from the menu or the chat
- Three suggested next changes after every build
- Copy the code or download the app as a single `.html` file
- Projects are saved in your browser (local storage)

## How it works

Kiln is a static site with no build step and no server. It calls the AI straight from the browser using **your own API key**, stored only in that browser's local storage. Pick the provider under **API key**:

**Google Gemini (default)**
- Official Google Gen AI SDK (`@google/genai@3.4.0`, loaded from jsDelivr), streamed
- Default model `gemini-3.8-flash`; **Load list** fetches every Gemini model your key can use
- Get a key from [Google AI Studio](https://aistudio.google.com/apikey); it has a free tier

**Anthropic Claude**
- Official TypeScript SDK (`@anthropic-ai/sdk@1.9.0`), model `claude-opus-5-5`, streamed, effort `medium`
- Server-side refusal fallbacks on (`fallbacks: "default"`) and the system prompt cached
- Get a key from the [Claude Console](https://console.anthropic.com/settings/keys)

Keys are sent only to the provider you picked. Anyone who opens a deployed copy of Kiln must bring their own key; nothing is shared.

Generated apps run in a sandboxed iframe (`allow-scripts allow-forms allow-modals`, no same-origin access).

## Run locally

```bash
python3 -m http.server 5173
```

Then open http://localhost:5173 and click **API key** to pick a provider and add your key.

## Files

- `index.html` – page markup and the API key dialog
- `app.css` – styles, light and dark themes
- `app.js` – project storage, the Gemini and Claude calls, streaming and parsing of the generated app
