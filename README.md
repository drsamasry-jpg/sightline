[![Made with pollinations.ai](https://raw.githubusercontent.com/pollinations/pollinations/main/packages/ui/src/brand/badge-made-with.svg)](https://pollinations.ai/?ref=badge)

# Sightline

**Point your camera. Learn what you see.**

Sightline is a mobile-first field guide for the ordinary world. Point your phone at a plant, a rock face, a building, a machine, or a piece of art. A Pollinations vision model explains what is visible, what it might mean, and one detail worth noticing.

Built for [Pollinations Quest #20023 — Point your camera and learn what you see](https://github.com/pollinations/pollinations/issues/20023).

## What it does

- Opens the rear camera directly on mobile.
- Captures a frame or accepts a photo upload.
- Sends the image to `openai/gpt-5.4-nano` through the Pollinations API.
- Explains the scene in 2–4 short paragraphs.
- Supports follow-up questions about the same image.
- Reads the answer aloud with the browser speech engine.
- Keeps a small local trail of recent sightings using `localStorage`.
- Lets each visitor pay from their own Pollinations balance through **Pollinations Pay**.

## Run locally

It is a static site. Any static server works:

```bash
python3 -m http.server 8080
# open http://localhost:8080
```

Camera access requires `https://` or `localhost`.

## Pollinations Pay

The page uses the official drop-in widget:

```html
<script defer src="https://cdn.jsdelivr.net/npm/@pollinations/ui@0.1.0-alpha.20/dist/connect.js"></script>
<polli-connect budget="5" expiry="7" models="text" permissions="profile usage"></polli-connect>
```

After a visitor connects, `polli-connect` exposes a short-lived, scoped `sk_` key. Sightline sends that key only to `gen.pollinations.ai`. It is held in the widget's `sessionStorage` and is never sent to a Sightline server.

To show your app name and earn from usage, create an App Key at [enter.pollinations.ai/keys](https://enter.pollinations.ai/keys?tab=app), add this page URL as a redirect URI, and add `app-key="pk_..."` to the widget.

## Privacy

- Photos are sent to Pollinations only when the visitor taps **Explain**.
- Sightline has no backend and does not receive or retain the photo.
- History lives in the visitor's browser and can be cleared from the page.
- API keys stay in the browser session managed by the official Pollinations widget.

## Tech

- Vanilla HTML, CSS and JavaScript.
- No build step, no framework, no backend.
- Pollinations vision model: `openai/gpt-5.4-nano`.
- Browser speech synthesis for audio.

## License

MIT
