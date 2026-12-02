# Kiln

Describe a web app in plain words. Gemini or Claude writes it, runs it in a live preview beside the chat, keeps every version so you can step back, and publishes it to a public link.

- Chat on the left, live preview on the right, with Preview / Code tabs and desktop, tablet and phone widths
- Each change creates a new version; pick any version from the menu or the chat
- Three suggested next changes after every build
- Copy the code or download the app as a single `.html` file
- Projects are saved in your browser (local storage)
- **Fix it**: when the app throws a JavaScript error in the preview, Kiln shows it and can send it to the AI to fix
- **Publish**: give any version a public link (`app.html?id=…`); publish again to update it, or unpublish
- **Cloud data**: generated apps get `window.kiln.db` (`get`, `set`, `list`, `remove`), a key-value store shared by everyone using the app, for guestbooks, leaderboards, polls and shared lists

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

## Kiln Cloud (Publish and cloud data)

Publishing and cloud data use a Supabase project. Without one, Kiln still works and those two features say they aren't set up.

This copy is connected to the `miles-broker` Supabase project, shared to stay on the free plan. Every Kiln table and function starts with `kiln_`, so nothing touches that app's data. To use your own project instead:

1. Run [`supabase/schema.sql`](supabase/schema.sql) in its SQL editor.
2. Put the project URL and its publishable key in [`config.js`](config.js).

The browser key can only call the schema's functions. The tables have row level security on, no policies and no grants, so nothing reads or writes them directly. Each published app keeps a random secret in the browser that made it, and only that secret can update or unpublish it. Cloud data is public to anyone who has the app, with limits of 5,000 keys per app and 100 KB per value. There is no rate limiting, so don't use it for anything sensitive.

Kiln is hosted on Vercel at https://kiln-eight-bay.vercel.app (free Hobby plan). Pushing to `main` does not redeploy it on its own; a new deployment has to be started from Vercel. Links published from there work for anyone. Links published from `localhost` only open on your machine. `.vercelignore` keeps local and setup files off the live site.

## Run locally

```bash
python3 -m http.server 5173
```

Then open http://localhost:5173 and click **API key** to pick a provider and add your key.

## Files

- `index.html` – page markup and the API key dialog
- `app.css` – styles, light and dark themes
- `app.js` – project storage, the Gemini and Claude calls, streaming and parsing of the generated app, publishing
- `runtime.js` – Kiln Cloud calls and the small script placed in every generated app (`window.kiln.db`, error reports)
- `app.html` – the page a published link opens
- `config.js` – Supabase URL and publishable key
- `supabase/schema.sql` – tables and functions for Kiln Cloud
