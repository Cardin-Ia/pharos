# One-press sign-in

Pharos has to be registered once with each service, by its owner. After that everybody gets a single Sign in button. The result is a client ID. It is public, so it goes into `src/connect/clients.ts`, or into the build as an environment variable. Never put a client secret in there. Where it is empty, Pharos shows people a guide for registering an app of their own.

| Service | In `clients.ts` | In the build |
| --- | --- | --- |
| Google | `CLIENTS.google` (there is one) | `VITE_GOOGLE_CLIENT` |
| Microsoft | `CLIENTS.microsoft` | `VITE_MICROSOFT_CLIENT` |
| Spotify | `CLIENTS.spotify` | `VITE_SPOTIFY_CLIENT` |
| GitHub | `GITHUB` | `VITE_GITHUB_CLIENT` |

The variables have to be set for the website build and for the desktop build.

## Google (Gmail and Calendar), already registered

1. Open https://console.cloud.google.com/auth/clients and pick the web client of Pharos.
2. Check that `https://cardin-ia.github.io` is under Authorized JavaScript origins and `https://cardin-ia.github.io/pharos/signin.html` under Authorized redirect URIs. The desktop app signs in through the same page.
3. Under Audience, add the people who may sign in as test users, or publish the app. Until Google has checked it, others see a warning, and there is a limit on how many can sign in.

## Microsoft (Outlook Calendar)

1. Open https://entra.microsoft.com, App registrations, New registration. Name it Pharos.
2. Under Supported account types, choose Any Entra ID Tenant + Personal Microsoft accounts. Microsoft wants an Azure account for all of this.
3. In Authentication, add Single-page application with `https://cardin-ia.github.io/pharos/signin.html`.
4. Add Mobile and desktop applications with `http://localhost`.
5. Copy the Application (client) ID.

## Spotify

1. Open https://developer.spotify.com/dashboard and click Create app.
2. Add these redirect URIs: `https://cardin-ia.github.io/pharos/signin.html` and `http://127.0.0.1:4273/signin` (Spotify wants a port here, and accepts any other one when signing in).
3. Copy the Client ID.
4. The owner needs Spotify Premium. A Personal app lets in up to five people, and only those added under User Management.

## GitHub (desktop app only)

1. Open https://github.com/settings/applications/new. Name it Pharos, with `https://cardin-ia.github.io/pharos/` as both the homepage and the callback.
2. Tick Enable Device Flow and register.
3. Copy the Client ID. No secret is needed.

GitHub does not let a website do this without a server, so there a username shows the public activity.
