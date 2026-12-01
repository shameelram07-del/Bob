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
| Oura sleep and readiness | Oura API v2 | `OURA_TOKEN` |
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
data, and publishes the site. It runs on every push and every 30 minutes.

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
