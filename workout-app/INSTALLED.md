# Current install

| | |
|---|---|
| Data sheet | "Workout Log", `1-rJL2hxu2mOZpw63XzVA-araXdf_RsLZuAnl6Fu3ozY` |
| Live script (bound to the data sheet) | `1UGTVyHBVBpjAOeZMMg-fN_L9TvF3jlFhdBluNYh1KPPFxJO3l_qIIDys` |
| Web app deployment | `AKfycbyZ8tTYRV1Ilhfj3BqXNqU6wqTdqOUXdkXjovC1pGNy8DJNe5UQtI7c8d67lddz6us` |
| App URL (on the phone's home screen) | https://script.google.com/macros/s/AKfycbyZ8tTYRV1Ilhfj3BqXNqU6wqTdqOUXdkXjovC1pGNy8DJNe5UQtI7c8d67lddz6us/exec |

Deployment history: v3 = Exercises tab / Same As / RPE wheel (built on the owner's computer); v4 (2026-12-07) = v3 plus
RPE locked until the set is entered, and a stopwatch for timed sets; v5 (2026-12-07) = v4 plus the workout clock and the
`Duration (min)` Log column; v6 = v5 plus the in-progress backup (hidden `_Draft` tab); v7 (2026-12-08) = v6 plus tap-to-scroll reps/RPE wheels and
total volume (adds a `Volume ×` column to the Exercises tab on first load); v8 = v7 with swipes that start on a wheel
scrolling the page again; v9 = v8 with the visual redesign (timer band, Barlow type, new copy). v10 = v9 plus rep-range targets that Sheets had turned into dates ("6-8" → June 8) shown and repaired as text.
v11 = v10 plus tapping an empty weight takes last time's weight for that set.
v12 = v11 plus numbered, renamed workouts (Programs tab renamed once: Gym Day → Squat & Press, Gym or Coop Day →
Deadlift & Bench; marker in _Draft!D1) with done-this-week status. Rolling back to v11 leaves the new names in the sheet.
This folder matches v12.
**To roll back:** point the deployment at the previous version (v11, v10, v9, v8, v7, v6, v4, or v3) (Deploy → Manage deployments → ✏️ → Version 3).

**To ship a change:** first pull the live code and check it still matches this folder (it may have been edited elsewhere). Then:
- clasp: `.clasp.json` = `{"scriptId":"1UGTVyHBVBpjAOeZMMg-fN_L9TvF3jlFhdBluNYh1KPPFxJO3l_qIIDys","rootDir":"."}`,
  then `clasp pull`, compare, then `clasp push --force` and `clasp deploy -i AKfycbyZ8tTYRV1Ilhfj3BqXNqU6wqTdqOUXdkXjovC1pGNy8DJNe5UQtI7c8d67lddz6us -d "..."`.
- REST: `GET/PUT /v1/projects/{scriptId}/content`, `POST .../versions`, then `PUT .../deployments/{deploymentId}`.
Always update that deployment. Never create a new one, or the home-screen link stops getting updates.

Leftovers that aren't used (safe to delete at script.google.com → My Projects):
- `1kcbaI76MYFgjoS3P2R2UYZ8asGMFX2zhdEKdw1t2E6xHXN35wkBuWx_6`: duplicate made 2026-12-07, bound to the data sheet, web app deleted.
- `1-vE5Cir3D4eSSnG_X_cHl-obZxMXE0islDuv7NsEN94RHB1iHourQ1Fg`: empty project bound to the empty "Workout Log App" sheet.
