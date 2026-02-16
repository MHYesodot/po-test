# VS Code Git credentials — Codeza runbook

Note: this document lives under `git-hosting/docs/**` as a legacy/working planning artifact. Platform-wide standards and contracts are authoritative under `docs/**`.
See: `docs/architecture/docs_topology_migration_plan.md`.

מטרה: להסביר איך לעבוד עם Git over HTTPS ב־Codeza, ואיך לפתור בעיות של cached credentials (הגורם הכי נפוץ ל־403/401).

## איך עושים Clone/Push (כמו GitHub/GitLab)

- Clone URL (דוגמה):
  - `https://app.getcodeza.com/git/<owner>/<repo>.git`

- כש־Git/VS Code מבקשים credentials:
  - **Username**: כל טקסט (למשל `codeza` או האימייל). *לא משנה בפועל*.
  - **Password**: **Personal Access Token (PAT)** שהנפקת ב־Codeza.

הערה: זה לא סיסמת Codeza, זה token כמו GitHub/GitLab.

## איפה מייצרים PAT

- UI: `/settings/access-tokens`
- יוצרים token עם scope מתאים:
  - לקריאה בלבד: `REPO_READ`
  - ל־push: `REPO_WRITE`

## Troubleshooting מהיר

### איפה מוצאים את הערכים (ללא גישה לשרתים פנימיים)

כדי לעבוד **רק מול הדומיין האמיתי**, אין צורך ב־`userId` או `internal api key`.

- **Owner handle**: זה ה־username שלך ב‑Codeza (מה שמופיע ב־URL ובמסכים כ־`@handle`).
  - לדוגמה: אם הריפו שלך הוא `https://app.getcodeza.com/git/michael/my-repo.git` אז ה־handle הוא `michael`.
- **PAT token**: נוצר ב־`/settings/access-tokens` ומועתק פעם אחת.

## בדיקת E2E מול הדומיין האמיתי

1) צור repo דרך ה‑UI והעתק את ה‑Git URL.
2) צור PAT עם `REPO_WRITE` והעתק אותו.
3) הרץ (מומלץ, לא מכניס token ל־history):

`bash git-hosting/scripts/run-git-e2e-public.sh`

או לחלופין (env vars):

`GH_E2E_GIT_URL="https://app.getcodeza.com/git/<owner>/<repo>.git" GH_E2E_PAT_TOKEN="cz_pat_..." bash git-hosting/scripts/git-e2e.sh`

אופציונלי: כדי לבדוק revoke:

`GH_E2E_PROMPT_REVOKE=1 ...`

### 1) אני מקבל 403 ב־push
ב־99% מהמקרים זה אחד מהשניים:
1) VS Code שולח token ישן שנשמר ב־credential manager
2) ל־token אין scope/הרשאה (grants) לריפו

#### בדיקה
- צור token חדש עם `REPO_WRITE`.
- נסה push שוב, וודא ש־VS Code באמת משתמש בחדש.

### 2) איך מוחקים credentials שמורים (כדי ש־VS Code ישאל מחדש)

זה תלוי ב־credential helper שלך.

#### Linux (נפוץ)
בדוק מה ההגדרה:
- `git config --global credential.helper`

אופציות נפוצות:
- `manager-core` (Git Credential Manager)
- `libsecret`
- `store` (קובץ טקסט)

**אם זה `store`**:
- פתח את `~/.git-credentials` ומחק את השורה של `app.getcodeza.com`.

**אם זה `manager-core`**:
- רוץ: `git credential-manager-core erase`
  - Host: `app.getcodeza.com`
  - Protocol: `https`

**אם זה `libsecret`**:
- השתמש ב־Passwords/Secrets (GNOME Keyring) וחפש `app.getcodeza.com` ומחק.

#### macOS
- Keychain Access → חפש `app.getcodeza.com` / `git:https://app.getcodeza.com` ומחק את הפריט.
- אם אתה משתמש ב־`osxkeychain` helper:
  - `printf "protocol=https\nhost=app.getcodeza.com\n\n" | git credential-osxkeychain erase`

#### Windows
- אם Git Credential Manager פעיל, אפשר למחוק דרך Windows Credential Manager:
  - Control Panel → Credential Manager → Windows Credentials → חפש `app.getcodeza.com` ומחק.
- או דרך CLI (GCM):
  - `git credential-manager-core erase`
    - Host: `app.getcodeza.com`
    - Protocol: `https`

#### VS Code
- VS Code משתמש ב־git המקומי וב־credential helper של המערכת.
- אם VS Code ממשיך לשלוח token ישן — מחק credentials דרך המערכת (למעלה) ואז נסה שוב.

### 3) איך לוודא מה Git שולח בלי לחשוף token
- `GIT_CURL_VERBOSE=1 git push ...`
  - שים לב לא להדביק output לשום מקום ציבורי; הוא עלול לכלול headers.

### 4) בדיקות קונפורמנס (Regression) — מומלץ לפני פרודקשן
- סוויטת בדיקות Smart HTTP (כולל READ/WRITE + revoke) מול הדומיין האמיתי:
  - `bash git-hosting/scripts/run-smart-http-conformance-public.sh`

## איך לזהות 401 vs 403
- **401**: חסר token / token לא תקין / token פג תוקף → Git יבקש סיסמה או ייכשל עם unauthorized.
- **403**: token תקין אבל אין הרשאה (grants/role) או שהבקשה נדחתה ע"י כללי authorization.

## Runbook לפיתוח מקומי

אם מריצים locally stack:
- `bash scripts/dev.sh --git-hosting-only`
- הרץ בדיקת E2E:
  - `bash git-hosting/scripts/git-e2e.sh` (עם env vars מתאימים)

