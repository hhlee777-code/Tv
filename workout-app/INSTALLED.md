# Current install

The app is installed in the owner's Google account (installed 2026-12-07 via the Apps Script API).

| | |
|---|---|
| Spreadsheet | `1-rJL2hxu2mOZpw63XzVA-araXdf_RsLZuAnl6Fu3ozY` ("Workout Log") |
| Script (bound to the sheet) | `1kcbaI76MYFgjoS3P2R2UYZ8asGMFX2zhdEKdw1t2E6xHXN35wkBuWx_6` |
| Web app deployment | `AKfycbysT_4s0gpnzQLRUEyvJakjimok2ytmvfR_V88lNTQhwJEtu_gV26KNlYWYfrVa-N7j` |
| App URL | https://script.google.com/macros/s/AKfycbysT_4s0gpnzQLRUEyvJakjimok2ytmvfR_V88lNTQhwJEtu_gV26KNlYWYfrVa-N7j/exec |

**To ship a code change, update this deployment. Don't create a new one**, or the home-screen link breaks.

- With clasp: put `{"scriptId":"1kcbaI76MYFgjoS3P2R2UYZ8asGMFX2zhdEKdw1t2E6xHXN35wkBuWx_6","rootDir":"."}` in `.clasp.json`, then run `clasp push --force` and then `clasp deploy -i AKfycbysT_4s0gpnzQLRUEyvJakjimok2ytmvfR_V88lNTQhwJEtu_gV26KNlYWYfrVa-N7j -d "what changed"`.
- With the REST API: `PUT /v1/projects/{scriptId}/content`, then `POST .../versions`, then `PUT .../deployments/{deploymentId}` with `{"deploymentConfig":{"versionNumber":N,"manifestFileName":"appsscript","description":"..."}}`.

The app is only reachable by the owner (`access: MYSELF`), so these IDs aren't secrets.
