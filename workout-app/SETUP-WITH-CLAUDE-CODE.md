# Setup instructions for Claude Code

> **Already installed.** See `INSTALLED.md` before doing anything here: a fresh install would create a second, separate app.

> **For the person:** unzip this folder, open it in Claude Code on your computer, and send:
> *"Read SETUP-WITH-CLAUDE-CODE.md and follow it."*
> You'll be asked to click through a Google sign-in and one settings toggle. Claude Code does the rest.

---

## For Claude Code: what you're setting up

This folder is a finished, tested phone web app called **Workout Log**. It runs as a Google Apps Script web app backed by a Google Sheet:

| File | Role |
|---|---|
| `Code.gs` | Apps Script backend: reads workouts from the sheet's `Programs` tab and appends sets to its `Log` tab. Creates and seeds both tabs on first use. |
| `Index.html` | The whole phone UI (logging, history, stats), served by `doGet()`. |
| `appsscript.json` | Manifest. The web app runs as the owner and only the owner can open it. |
| `.claspignore` | Makes `clasp push` upload only the three files above, never `test/` or the docs. |
| `test/` | Node tests that use a fake Sheets backend. They are for checking changes and never get uploaded. |
| `README.md` | What the app does, plus how to edit workouts in the sheet. |

**Your job:** install the app into the person's Google account with `clasp`, deploy it as a web app, and get the URL onto their Android phone. **Don't rewrite the app.** It's already built and tested. Only change code if a step below fails because of it, and explain the change.

**Target spreadsheet:** the person already has a sheet named **Workout Log** in a Drive folder of the same name:
`https://docs.google.com/spreadsheets/d/1-rJL2hxu2mOZpw63XzVA-araXdf_RsLZuAnl6Fu3ozY/edit`
Bind the script to this sheet (ID `1-rJL2hxu2mOZpw63XzVA-araXdf_RsLZuAnl6Fu3ozY`). If they say it's gone or they want a fresh one, let `clasp` create a new sheet (see step 4).

## Steps

### 1. Prerequisites
- Check `node --version` (need 18+) and `npm --version`. If either is missing, ask before installing Node LTS (macOS: `brew install node`; Windows: `winget install OpenJS.NodeJS.LTS`).
- Optional sanity check: `node test/server.test.js` should print `server tests passed`.

### 2. Install clasp
```
npm install -g @google/clasp
clasp --version
```
clasp 3.x renamed some commands (`create` → `create-script`, `deploy` → `create-deployment`, `deployments` → `list-deployments`). Most old names still work as aliases. Check `clasp --help` and use whatever this version accepts.

### 3. The person's two clicks
Tell the person to do both, then wait for them to confirm:
1. **Turn on the Apps Script API:** open https://script.google.com/home/usersettings and switch "Google Apps Script API" **On**. clasp can't work until this is on, and you can't switch it yourself.
2. **Sign in:** run `clasp login`. A browser opens. They pick the Google account that owns the Workout Log sheet and click Allow.

### 4. Create the script, bound to the sheet
Run this from this folder:
```
clasp create --type sheets --title "Workout Log App" --parentId 1-rJL2hxu2mOZpw63XzVA-araXdf_RsLZuAnl6Fu3ozY --rootDir .
```
(clasp 3: `clasp create-script` with the same flags.) This writes `.clasp.json`.
- If clasp says a `.clasp.json` already exists, an earlier run already did this step. Reuse it.
- If `--parentId` is rejected or the sheet can't be found, ask the person. Either they confirm the sheet link or you drop `--parentId` and clasp creates a new sheet. `Code.gs` always uses the sheet the script is bound to.
- clasp sometimes overwrites `appsscript.json` on create. If `git diff`/a look at the file shows it changed, restore the content below.

Set the manifest's `timeZone` to the computer's time zone, as an IANA name like `America/Chicago` (macOS: `sudo systemsetup -gettimezone` or `readlink /etc/localtime`; Windows: `tzutil /g`, then map it to IANA). Leave the rest as is:
```json
{ "timeZone": "<IANA zone>", "exceptionLogging": "STACKDRIVER", "runtimeVersion": "V8",
  "webapp": { "executeAs": "USER_DEPLOYING", "access": "MYSELF" } }
```

### 5. Push and deploy
```
clasp push --force
clasp deploy --description "Workout Log v1"
```
`clasp push` must list exactly `appsscript.json`, `Code.gs` and `Index.html`. If anything from `test/` shows up, fix `.claspignore` and push again.
Take the deployment ID from the deploy output. The app URL is:
`https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec`
Save the deployment ID in a file `DEPLOYMENT.txt` in this folder, because updates must reuse it (see "Updating later").

Don't use the `@HEAD` deployment's `/dev` URL. It only works while signed in to the script editor and doesn't suit a phone.

### 6. First run (on the computer)
Tell the person to open the `/exec` URL in their desktop browser:
- Google asks them to authorize the app. If they see "Google hasn't verified this app", they click **Advanced → Go to Workout Log App (unsafe)**, then **Allow**. That warning appears for any personal script. It's their own script reading their own sheet.
- The app loads with **Gym Day** and **Gym or Coop Day**. The sheet now has `Programs` (17 rows) and `Log` tabs. The leftover empty `Sheet1` tab can be deleted.

If the page shows an error, run `clasp logs` (or ask the person for the error text), fix the cause and push again. Then redeploy the **same** deployment ID (see below).

### 7. Put it on the Android phone
Give the person these steps, with the URL:
1. Send the URL to the phone (email or message it to themselves, or open it on the computer in Chrome and use "Send to your devices").
2. Open it in **Chrome** on the phone, signed in to the **same Google account** that owns the sheet. If the phone has several Google accounts and the page says it can't open the file, the wrong account is active. Switch accounts in Chrome or open the link in an Incognito tab and sign in.
3. Chrome menu **⋮ → Add to Home screen** (or **Install app** if shown) → Add. Now it opens like an app.

### 8. Report back
Finish with: the app URL, the deployment ID (also in `DEPLOYMENT.txt`), the link to the sheet, and one line on how to edit workouts (the `Programs` tab of the sheet, details in `README.md`).

## Updating later
After any code change:
```
node test/server.test.js        # must pass
clasp push --force
clasp deploy -i <DEPLOYMENT_ID> --description "what changed"
```
`-i` updates the existing deployment so the URL on the phone's home screen keeps working. A plain `clasp deploy` would create a *new* URL. Editing workouts in the sheet needs no redeploy.

`test/ui.test.js` runs the full app in a headless phone browser. It needs Playwright (`npm i -D playwright && npx playwright install chromium`). Use it for UI changes.

## Ground rules
- Keep the person's data safe: never clear or rewrite the `Log` tab. `deleteSession` is the only code that deletes rows, and only when the person taps Delete in History.
- Keep `access: MYSELF`. Making it "Anyone" would expose the person's training log to anyone with the link.
- Don't commit `.clasp.json` or `~/.clasprc.json` anywhere public. The second one holds their Google login token.
