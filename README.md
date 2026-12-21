# Vision

Morning screen for the home assistant project, Vision. Runs on any computer now,
and moves onto the home server (NUC) later. Shown on a wall-mounted tablet,
tested on iPhone first.

**Status:** proof of concept (private repo).

## What's on the screen

| Card | Source | Needs setup? |
|---|---|---|
| Clock, date, greeting | Device clock (Auckland time) | No |
| Weather | [Open-Meteo](https://open-meteo.com) | No |
| News | RNZ and NZ Herald RSS feeds | No |
| Oura sleep and readiness | Oura API v2 (OAuth) | See **Oura** below |
| Today's workout | GymDogs API (`workoutPlans`) | `GYMDOGS_API_KEY`, `GYMDOGS_USER_ID` |
| Home status and buttons | Home Assistant | Later, once the NUC is set up |

Anything not set up yet shows sample data with an orange **Sample** tag.

## Run it

Needs [Node.js](https://nodejs.org) 18 or newer. Nothing to install.

```bash
cp .env.example .env   # then fill in what you have
npm start
```

Open `http://localhost:8080` on the same computer, or
`http://<computer's IP>:8080` on your iPhone or tablet (same Wi-Fi).

## Publish on GitHub Pages

The workflow in `.github/workflows/pages.yml` runs `npm test`, fetches the
data, and publishes the site. It runs on every push and at 6am, 12pm and 9pm Auckland time (summer and winter handled).

One-time setup: **Settings → Pages → Source: GitHub Actions**.

The site is public, so Oura and GymDogs data stay **off** it by default.
To turn them on anyway, add the secrets (`OURA_TOKEN`, `GYMDOGS_API_KEY`,
`GYMDOGS_USER_ID`)
and set the repository variable `PUBLISH_PERSONAL_DATA` to `true`.

## GymDogs

Reads the same `workoutPlans` endpoint the GymDogs app uses.

- `GYMDOGS_API_KEY`: the GymDogs app's `NEXT_PUBLIC_PLANS_API_KEY` value
- `GYMDOGS_USER_ID`: your GymDogs user id

Like the GymDogs home screen, a session only shows if it's dated today;
otherwise the card says **Rest day**.

## Files

- `index.html`, `css/`, `js/` – the screen
- `server.js` – small web server: serves the screen and `/api/*`
- `lib/` – news, Oura and workout data
- `test/` – run with `npm test`

Secrets go in `.env`, which is never committed and never served.

## Oura

Oura retired personal tokens in Dec 2025, so Vision logs in with OAuth once
and then renews itself.

1. Create an app in Oura's developer portal (scopes: **daily**, **heartrate**;
   redirect URI `http://localhost:8080/oura/callback`).
2. Add repository secrets `OURA_CLIENT_ID`, `OURA_CLIENT_SECRET`, and
   `SECRETS_TOKEN` (a fine-grained GitHub token for this repo with
   **Secrets: read and write**, so the workflow can save renewed logins).
3. Open the authorise link, tap **Allow**, and copy the address you land on
   (the page itself won't load; that's fine).
4. **Actions → Connect Oura → Run workflow**, paste the address.

The login is stored in the `OURA_TOKENS` secret. Each publish renews it when
it's close to expiring and saves the new one straight away.

## Ask Vision (Claude)

Tap **Ask Vision** on the screen, then talk or type. The question, plus the
weather, news and today's workout (never Oura), goes to a small Azure
Function that holds the Claude key and answers. Quick questions use
Claude Haiku; bigger ones ("should I…", "explain…") use Claude Sonnet.
The answer is shown and read aloud.

- Code: `functions/` (Azure Functions, Node 22). Logic in `functions/src/ask-core.js`.
- Azure app settings: `ANTHROPIC_API_KEY`, `VISION_PASSCODE`, optional
  `ALLOWED_ORIGINS`, `MAX_PER_DAY`.
- GitHub: variable `AZURE_FUNCTIONAPP_NAME`, secret
  `AZURE_FUNCTIONAPP_PUBLISH_PROFILE` (deploys on push), and variable
  `VISION_ASK_URL` (the function's `/api/ask` address, so the page can find it).
- The page asks for the passcode once per device. The real spending cap is
  prepaid Claude credit with auto-reload off.
