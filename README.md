# Jarvis

Morning screen for the home "Jarvis" project. Runs on any computer now,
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
| Today's workout | GymDogs app | `GYMDOGS_WORKOUT_URL` |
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

## GymDogs workout link

`GYMDOGS_WORKOUT_URL` should return today's workout as JSON:

```json
{ "name": "Push day", "minutes": 50,
  "exercises": [ { "name": "Bench press", "sets": "4 × 8" } ] }
```

## Files

- `index.html`, `css/`, `js/` – the screen
- `server.js` – small web server: serves the screen and `/api/*`
- `lib/` – news, Oura and workout data
- `test/` – run with `npm test`

Secrets go in `.env`, which is never committed and never served.
