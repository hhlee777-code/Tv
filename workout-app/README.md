# Workout Log

A phone web app for logging workouts. Every set you save goes into a Google Sheet you own. It's free, there's no server to run, and Meghan's programs live in the sheet, so you change a workout by editing rows.

- **Workouts are numbered and named for what they train**: 1 Squat & Press, 2 Deadlift & Bench (renamed once from Gym Day / Gym or Coop Day; rename them in the Programs tab any time). Each card says whether it's done this week (weeks start Monday) or which one is up next, and the top line counts this week's workouts. Past sessions count toward a workout by their exercises, so renaming a workout keeps its history.
- **Workout**: pick a program, and each exercise shows its target, your coach's notes and what you did last time. You enter weight, reps and RPE (or seconds), and it suggests going heavier once you hit the top of a rep range. Coop swaps take one tap, and you can add one-off exercises.
- **History**: every session, expandable, with PRs marked. You can delete a session you logged by mistake.
- **Stats**: workouts per week, weekly streak, PRs, a progress chart per exercise (estimated 1-rep max that accounts for RPE, best reps for bodyweight moves, longest set for timed ones), sets by movement pattern and your most-trained exercises.
- **Tap an empty weight box to use last time's weight for that set** (the faded number). It's selected, so typing replaces it. An accepted weight applies to that set only; a weight you type also fills the empty sets below it.
- **Reps and RPE are scroll wheels that need a tap first.** Swiping over an untapped wheel scrolls the page, so you can move through the workout without changing numbers by accident. Tap a wheel (it gets a blue outline), drag it, then tap anywhere else or wait 2.5 seconds and it locks again. Tapping an empty reps wheel jumps to last time's reps. Reps go up to 60.
- **RPE** unlocks only after a set's weight and reps are entered (reps alone for bodyweight moves). An RPE on an incomplete set is never saved.
- **Total volume**: weight × reps × the exercise's multiplier, for weighted sets. The multiplier lives in the `Volume ×` column of the Exercises tab: 2 for two dumbbells (weight is logged per dumbbell), 2 for each-side work (reps are logged per side), 4 for both, 4 for Single-Single-Double (R + L + both = 4 dumbbell lifts per rep). The app guesses it from the name and notes; correct any row in the sheet and the app uses your number. Shown per exercise and for the session while you train, per session in History, and as Volume lifted and Avg volume in Stats. Bodyweight and timed sets don't count toward volume.
- **Timed sets** have a ▶ stopwatch. It beeps at the goal (e.g. 30s) and keeps counting until you pause it. The seconds box stays editable: typing in it while the timer runs stops the timer and keeps what you typed, and ▶ resumes from whatever is in the box. To restart from zero, clear the box. The timer keeps correct time if the screen locks or the page reloads.
- **Workout clock**: a red timer band that starts when you open a workout and stays pinned at the top, with sets done and pounds lifted beside it. ❚❚ pauses and resumes it; ✎ corrects the minutes (e.g. if you forgot to save). The total is saved with the workout in a `Duration (min)` column, on the session's first row only, so summing the column gives real totals. It shows in History and as Time training and Avg workout in Stats.
- **Never lose a workout in progress**: every change saves on the phone right away and is backed up a few seconds later to a hidden `_Draft` tab in the sheet (immediately when you switch apps). If the phone's copy is gone after a refresh, cleared browser data or a different phone, the app restores the workout from the sheet. A line under the date shows the backup status. Finishing or discarding clears the backup.
- **Bad gym signal**: an unfinished workout autosaves on the phone. If saving fails, the workout stays queued on the phone and you can retry. Retried uploads are never double-logged.

- **Design**: a training-logbook look. Barlow and Barlow Condensed (loaded from Google Fonts; the phone's own font is used if they can't load), chalk-and-iron colors with plate-blue controls, light and dark mode. A one-time tip explains the wheels on your first workout.

## Setup (about 10 minutes, one time)

**Easiest:** open this folder in Claude Code on your computer and tell it *"Read SETUP-WITH-CLAUDE-CODE.md and follow it."* It installs and deploys the app with `clasp`. You only sign in and flip one switch. The manual steps are below.

1. Create a blank Google Sheet (sheets.new) and name it e.g. "Workout Log".
2. In the sheet, open **Extensions → Apps Script**.
3. Replace the contents of `Code.gs` with this folder's [`Code.gs`](Code.gs).
4. Click **+ → HTML**, name it `Index` (exactly), and paste in [`Index.html`](Index.html).
5. Save. Choose `setup` in the function dropdown and click **Run**. Approve the permission prompt. It's your own script asking to edit your own sheet. If you see "Google hasn't verified this app", choose Advanced → Go to (project). This creates the **Programs** tab (both workouts pre-loaded) and the **Log** tab.
6. **Deploy → New deployment → ⚙ Web app**. Set Execute as: **Me** and Who has access: **Only myself**. Click Deploy and copy the URL.
7. On your Android phone, open the URL in Chrome while signed in to the same Google account, then tap **⋮ → Add to Home screen**.

**After you change the code**, go to Deploy → Manage deployments → ✏️ → Version: **New version** → Deploy. Otherwise the URL keeps serving the old code. You don't need to redeploy after editing the *sheet*.

## Editing workouts (Programs tab)

One row per exercise. Rows that share a **Workout** name make up one workout, in row order.

| Column | Meaning |
|---|---|
| Workout | Name shown on the start screen |
| Group | Section heading, e.g. `Prep (superset OK)`, `Main`, `Superset` |
| Exercise | Name. Keep it identical across weeks or progress history splits |
| Category | Movement pattern used in stats: Squat, Hinge, Single Leg, Push, Pull, Shoulders, Arms, Core, Glutes, Power… |
| Type | `weight` (load × reps), `bodyweight` (reps) or `time` (seconds, optional load) |
| Sets | Number of set rows shown (you can add or remove sets in the app) |
| Target | Free text such as `6-8 @ RPE 8`. A range like `6-8` enables the "go heavier" hint |
| Per Side | `Yes` for single-side work (reps logged are per side) |
| Notes | Coaching cues shown under the exercise |
| Alternative For | Makes this row a swap option for the named exercise instead of a separate one (e.g. Dead Start Pushups ↔ Med Ball Slams for coop days) |

## Things to know

- **Dumbbell weights are per dumbbell.** Log what's printed on one bell, the same way every time.
- **Estimated 1RM is a trend line, not a test result.** It's most trustworthy for 3–10 rep sets with an honest RPE. Compare an exercise against itself; don't compare exercises.
- **The Log tab is plain data.** Pivot or chart it however you like. Don't rename the header row; the app finds columns by name.
- Units: change `var UNIT = 'lb'` at the top of `Code.gs` to `'kg'` if you use kilograms.

## Tests

`node test/server.test.js` runs `Code.gs` against an in-memory fake of Sheets. `node test/ui.test.js` runs the full app in a headless iPhone-sized browser on that fake. It logs a workout, checks autosave, the offline queue, retry and the stats charts, and writes screenshots to `test/out/`.
