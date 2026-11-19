# The "Save to Linko" iOS Shortcut

Owner: Amanda. The Shortcut sends the shared post to Linko and shows Linko's answer.

## Endpoint

`POST https://<your-vercel-domain>/api/capture` with a JSON body:

```json
{ "link": "<what was shared>", "code": "<your capture code>", "note": "<optional>" }
```

- `link`: may contain extra text around the URL (Linko takes the first http(s) URL).
- `code`: the member's private code from `/setup` (dashes and spaces are ignored; letters are case-sensitive).
- `note`: optional.

Answers (always JSON):

| HTTP | Body | Meaning |
| --- | --- | --- |
| 200 | `{"ok": true, "id": "...", "message": "Saved to Linko"}` | Saved. The post is read in the background. |
| 200 | `{"ok": true, "id": "...", "duplicate": true, "message": "Already in Linko"}` | This member already saved this post. |
| 400 | `{"ok": false, "error": "Missing link"}` (or similar) | Bad request. |
| 401 | `{"ok": false, "error": "Unknown code. ..."}` | Wrong or reset code. |
| 429 | `{"ok": false, "error": "Too many saves this hour. ..."}` | More than 60 saves in an hour. |

## Actions (in order)

1. **Receive** `URLs` and `Text` **from** `Share Sheet`.
   - In the Shortcut's details, turn on **Show in Share Sheet**.
   - "If there's no input": **Stop and Respond**.
2. **Ask for Input** (optional note): Prompt `Note (optional)`, Input type `Text`, allow empty. Skip this action if you don't want notes.
3. **Get Contents of URL**
   - URL: `https://<your-vercel-domain>/api/capture`
   - Method: `POST`
   - Headers: none needed (Shortcuts sets `Content-Type: application/json` for a JSON body)
   - Request Body: `JSON`, three Text fields:
     - `link` = **Shortcut Input**
     - `code` = your code, pasted as text (from `/setup`, step 1)
     - `note` = **Provided Input** from step 2 (or leave empty)
4. **Get Dictionary Value**: `message` from **Contents of URL**.
   - If it is empty (an error), use **Get Dictionary Value** `error` instead (optional: an **If** action on `ok`).
5. **Show Notification**: **Dictionary Value**. Title: `Linko`.

Sharing a link from Instagram or TikTok: **Share → More (…) → Save to Linko**.

## Making the installable link (for `/setup` step 2)

1. In the Shortcut, replace your own code with an **Import Question** ("Paste your Linko code") so each member enters their own code when adding it.
2. Share → **Copy iCloud Link**.
3. Put that link in the `NEXT_PUBLIC_SHORTCUT_URL` environment variable on Vercel and redeploy.

## Test from a terminal

```bash
curl -sS -X POST https://<your-vercel-domain>/api/capture -H 'content-type: application/json' -d '{"link":"https://www.instagram.com/p/Dfcu8gjEj1p/","code":"YOUR-CODE-HERE","note":"test"}'
```

Check what Linko can read from a link without saving it: `npm run smoke:capture -- <url>`.
