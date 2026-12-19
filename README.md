# Anywhere Workout

A lightweight, installable workout log for short bodyweight sets throughout the day.

## Features

- Daily score with reps and hold seconds shown separately
- Summary above all tabs with today’s score, daily streak and links to the current workout windows
- Score and exercise charts for 10, 30 or 90 days, 6 or 12 months, or all time
- Dashed averages always cover the last 30 calendar days including today, with missed days counted as zero
- Custom exercises, warm-up checkoff, and date picker
- Daily Anywhere Workout streak, with best streak shown in Trends
- Five-minute warm-up timer with three countdown boops and three quick dings at both ends
- Independent Strength and Cardio session cycles, notes, recovery windows, three-day workout windows, and four-level progression
- Quarter rings for levels and countdown bars for recovery and workout windows, using local calendar days
- Bright set confirmation ding and optional haptic feedback
- JSON backup/restore and CSV export for daily logs and dedicated sessions
- Offline support after the first visit

## Privacy

Workout entries are stored in the browser on the device where they are entered. They are not sent to this repository or to GitHub. The app source itself is public if this repository is public.

The daily streak counts baseline exercises only, including the warm-up checkbox. Strength and Cardio sessions use separate levels. Cycle status is calculated locally from session dates whenever the app is opened; the app does not send phone notifications.

## GitHub Pages

Publish from the `main` branch and the repository root. The app uses relative paths so it can run from a project URL such as `https://OWNER.github.io/REPOSITORY/`.
