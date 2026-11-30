# Google Play Store Publishing Guide — FocusFlow

## 1. Customize Your Unique Package Name
Google Play requires a globally unique `android.package` identifier.
Before building your release bundle, update `android.package` in `app.json` from `com.focusflow.pomodoro` to your own domain, e.g.:
`com.yourname.focusflow`

Also update the contact email in `PRIVACY_POLICY.md` and host it at a public HTTPS URL (e.g. GitHub Pages or Vercel) for the Play Console **Privacy Policy** field.

## 2. Build the Production Android App Bundle (`.aab`)
Google Play requires `.aab` format (configured in `eas.json` under `production`):

```bash
npm install -g eas-cli
eas login
eas build --platform android --profile production
```

EAS will automatically generate and securely manage your Android App Signing keystore (or let you upload your own) and give you a `.aab` download link.

## 3. Google Play Console Checklist
- **App Name:** FocusFlow: Pomodoro & Sounds
- **Category:** Productivity
- **Short Description (max 80 chars):**
  Calm Pomodoro focus timer with offline ambient sounds and daily streak stats.
- **Data Safety Form:**
  - Does your app collect or share any user data? **No** (all stats & settings stay on-device).
- **Graphics Required by Play Console:**
  - App Icon: `512 × 512` PNG
  - Feature Graphic: `1024 × 500` PNG
  - Phone Screenshots: at least 2 screenshots (`1080 × 1920` or `9:16`)
- **App Content:**
  - Target audience: General (or 13+ if preferred)
  - Ads: No, does not contain ads
  - Privacy Policy URL: link to your hosted `PRIVACY_POLICY.md`
