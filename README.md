# Jarvis

Morning screen for the home "Jarvis" project. Built to run on a wall-mounted
Android tablet, and tested on iPhone first.

**Status:** proof of concept (private repo).

## What's live

- Clock, date and greeting (Auckland time)
- Auckland weather from [Open-Meteo](https://open-meteo.com) (free, no key)

## What's sample data for now

- Oura sleep and readiness
- News headlines
- Today's workout (GymDogs)

These are marked **Sample** on screen and live in `SAMPLE` in `js/app.js`.

## Run it

Open `index.html` in a browser. No build step.

## Files

- `index.html` – page layout
- `css/style.css` – styles (phone layout by default, tablet layout at 1000px+ landscape)
- `js/app.js` – clock, weather and card rendering
