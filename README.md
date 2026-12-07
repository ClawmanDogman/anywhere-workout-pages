# Anywhere Workout

A lightweight, installable workout log for short bodyweight sets throughout the day.

## Features

- Daily score with reps and hold seconds shown separately
- Daily and per-exercise charts
- Custom exercises, warm-up checkoff, and date picker
- Daily Anywhere Workout streak, with best streak shown in Trends
- Five-minute warm-up timer with a five-second countdown and generated bell tones
- Independent Strength and Cardio session cycles, notes, recovery windows, three-day workout windows, and four-level progression
- Sound and haptic preferences
- JSON backup/restore and CSV export for daily logs and dedicated sessions
- Offline support after the first visit

## Privacy

Workout entries are stored in the browser on the device where they are entered. They are not sent to this repository or to GitHub. The app source itself is public if this repository is public.

The daily streak counts baseline exercises only, including the warm-up checkbox. Strength and Cardio sessions use separate levels. Cycle status is calculated locally from session dates whenever the app is opened; the app does not send phone notifications.

## GitHub Pages

Publish from the `main` branch and the repository root. The app uses relative paths so it can run from a project URL such as `https://OWNER.github.io/REPOSITORY/`.
