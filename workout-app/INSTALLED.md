# Install notes

**The live app is NOT the code in this folder.** The owner's real app, the one at their home-screen link
(`.../macros/s/AKfycbyZ8tTYRV1Ilhfj3BqXNqU6wqTdqOUXdkXjovC1pGNy8DJNe5UQtI7c8d67lddz6us/exec`), was installed and
extended by Claude Code on their computer. It has features this folder lacks: an `Exercises` tab with a
"Same As" alias column, and Hevy history import. That script is bound to the "Workout Log App" sheet
(`1JePMCpbf_kt-hZrPK_R6dxK5SfCcNXMKGYhagRIQjbc`) and writes to the "Workout Log" sheet
(`1-rJL2hxu2mOZpw63XzVA-araXdf_RsLZuAnl6Fu3ozY`). Never push this folder's code over it, because that would delete those features.
Pull its current code first (`clasp pull`, or the Apps Script API `getContent`) and change that.

On 2026-12-07 a duplicate install of this folder's code was made by mistake: script
`1kcbaI76MYFgjoS3P2R2UYZ8asGMFX2zhdEKdw1t2E6xHXN35wkBuWx_6`, bound to the Workout Log sheet. Its web-app
deployment was deleted the same day, so it's unreachable. The project itself can be deleted from
script.google.com → My Projects.
