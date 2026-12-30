/** One thing to do. `open` names the page its button leads to, and `copy` is what goes into the fields there. */
export interface Do { text: string; url?: string; open?: string; copy?: { name: string; value: string }[] }
export interface Guide {
  /** How long it takes, and what it costs. */
  time: string
  steps: Do[]
  /** What usually went wrong, when it does not work. */
  wrong?: string[]
}
const NAME = { name: 'Name', value: 'Pharos' }

/** How to get what has to be pasted, step by step. Checked against the pages of each service on December 30, 2026, except for Discord and Finnhub, whose help could not be read. */
export function guideFor(source: string, desktop: boolean, redirect = ''): Guide | undefined {
  switch (source) {
    case 'gmailweb': return {
      time: 'Pharos is still in testing. Only Google accounts added as test users can sign in.',
      steps: [
        { text: 'Click Sign in with Google and choose the account you want to connect to Pharos.' },
        { text: 'Google may warn that the app is not verified. To continue, click Advanced, then Go to cardin-ia.github.io.' },
        { text: 'Review the request to read your mail. If you agree, allow access and return to Pharos.' },
      ],
    }
    case 'spotify': return {
      time: 'About 5 minutes, once. It is free, but Spotify only allows it with a Premium account.',
      steps: [
        { text: 'Open the Spotify dashboard and log in with your usual Spotify account.', url: 'https://developer.spotify.com/dashboard', open: 'Open the dashboard' },
        { text: 'Click Create app. A form opens.' },
        { text: 'Fill in App name and App description. Any words will do, for example these.', copy: [{ name: 'App name', value: 'Pharos' }, { name: 'App description', value: 'My own dashboard' }] },
        { text: 'Copy this address into Redirect URIs, exactly as it is, and add it to the list.', copy: [{ name: 'Redirect URI', value: redirect }] },
        { text: 'Accept the Developer Terms of Service and Design Guidelines, then click Save.' },
        { text: 'The page of your new app opens and shows the Client ID: 32 letters and numbers in a row. Copy it. Leave the client secret where it is, Pharos never needs it.' },
        { text: 'Paste it into Client ID below, then press Sign in. Spotify asks whether you agree, and that is all.' },
      ],
      wrong: [
        'It says the redirect URI is invalid: open your app in the dashboard, click Edit next to App details, and compare the address letter by letter. Even a missing slash counts.',
        'You sign in with another account than the one that made the app: open User Management in your app there and add that person first. Up to five can use it.',
        'Spotify refuses everything: the account that made the app needs Premium.',
      ],
    }
    case 'outlook': return {
      time: 'About 10 minutes, once. The registration is free, but Microsoft wants an Azure account for it.',
      steps: [
        { text: 'Open App registrations at Microsoft and sign in.', url: 'https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade', open: 'Open App registrations' },
        { text: 'If it says you have no directory or no access, make an Azure account first, then come back to step 1.', url: 'https://azure.microsoft.com/pricing/purchase-options/azure-account', open: 'Make an Azure account' },
        { text: 'Select New registration and type a name.', copy: [NAME] },
        { text: 'Under Supported account types, choose Any Entra ID Tenant + Personal Microsoft accounts. Then select Register.' },
        { text: 'In the menu of the app, under Manage, select Authentication. On the Redirect URI configuration tab, select Add Redirect URI.' },
        desktop
          ? { text: 'Select the tile Mobile and desktop applications. Copy this into Custom redirect URIs, then select Configure.', copy: [{ name: 'Redirect URI', value: redirect }] }
          : { text: 'Select the tile Single-page application, not Web. Copy this into Redirect URI, then select Configure.', copy: [{ name: 'Redirect URI', value: redirect }] },
        { text: 'Go to Overview and copy the Application (client) ID. It looks like 1a2b3c4d-5e6f-7a8b-9c0d-1e2f3a4b5c6d. Not the tenant ID, which stands close to it.' },
        { text: 'Paste it into Client ID below, then press Sign in.' },
      ],
      wrong: [
        'It says the redirect URI does not match: the address has to be exactly the one above, and under the right tile.',
        'It says your account does not exist or may not use this: the account types in step 4 were something else.',
        'It says it needs an admin: your school or work does not let you add apps. Ask them, or use a personal account.',
        ...(desktop ? [] : ['It asks you to sign in again every day: Microsoft allows a website no longer than 24 hours. The desktop app stays signed in.']),
        'It is too much: in Outlook on the web, open Settings, Calendar, Shared calendars, and choose Publish under Publish a calendar. The ICS link from there goes into Calendar link, in the desktop app.',
      ],
    }
    case 'ghnotices': return {
      time: 'About 2 minutes. It is free.',
      steps: [
        { text: 'Open the page for a new token at GitHub and sign in. It has to be a classic token, the other kind cannot read notifications.', url: 'https://github.com/settings/tokens/new', open: 'Open the page' },
        { text: 'Type a name into Note, so that you know later what it is for.', copy: [{ name: 'Note', value: 'Pharos' }] },
        { text: 'Under Expiration, choose how long it lasts. After that you do this once more.' },
        { text: 'Under Select scopes, tick notifications and nothing else.' },
        { text: 'Click Generate token at the bottom. Copy what appears. It starts with ghp_, and GitHub shows it only this once.' },
        { text: 'Paste it into GitHub token below, then press Test and connect.' },
      ],
      wrong: ['It is refused: the token ran out, or it was copied without its last letters. Make a new one.', 'Something is missing: a company can keep classic tokens out of its repositories.'],
    }
    case 'builds': return {
      time: 'Only for private repositories, or when GitHub says it had enough questions. About 3 minutes, free.',
      steps: [
        { text: 'Open the page for a fine-grained token at GitHub and sign in.', url: 'https://github.com/settings/personal-access-tokens/new', open: 'Open the page' },
        { text: 'Type a name for it and choose an Expiration.', copy: [{ name: 'Token name', value: 'Pharos' }] },
        { text: 'Under Repository access, choose Only select repositories, and pick yours.' },
        { text: 'Under Permissions, add the repository permission Actions and leave it at read-only.' },
        { text: 'Click Generate token and copy what appears. It starts with github_pat_.' },
        { text: 'Paste it into GitHub token below, then press Test and connect.' },
      ],
    }
    case 'canvas': return desktop ? {
      time: 'About 2 minutes. Only needed where signing in at your school does not work.',
      steps: [
        { text: 'Open Canvas in your browser and sign in.' },
        { text: 'Click Account on the left, then Settings.' },
        { text: 'Go down to Approved Integrations and click Add New Access Token.' },
        { text: 'Type a name into Purpose and choose an Expiration date. Students have to choose one.', copy: [{ name: 'Purpose', value: 'Pharos' }] },
        { text: 'Click Generate Token and copy the long line of letters and numbers. Canvas shows it only this once.' },
        { text: 'Paste it into Access token below, then press Test and connect.' },
      ],
      wrong: ['The button is missing or grey: your school does not let you make tokens. Sign in at your school instead, or bring the calendar in as a file.', 'It worked and then stopped: the token ran out. Make a new one.'],
    } : {
      time: 'About 2 minutes. This brings in your assignments and events with their dates.',
      steps: [
        { text: 'Open Canvas in your browser and sign in.' },
        { text: 'Click Calendar on the left, then Calendar Feed.' },
        { text: 'Click "Click to view Calendar Feed". An .ics file is saved, usually in your Downloads.' },
        { text: 'Press the button below and choose that file. It stays as it is, so do this again when there is something new.' },
      ],
    }
    case 'ics': return {
      time: 'About 2 minutes. It is free.',
      steps: [
        ...(desktop ? [
          { text: 'Google: open the settings of Google Calendar on a computer. On the left, click your calendar, then Integrate calendar. Copy the link under Secret address in iCal format. It ends in basic.ics.', url: 'https://calendar.google.com/calendar/r/settings', open: 'Open Google Calendar' },
          { text: 'iPhone: open Calendar, tap Calendars, then the info button next to an iCloud calendar. Turn on Public Calendar, tap Share Link and choose Copy. It starts with webcal://.' },
          { text: 'iCloud on a computer: point at your calendar in the list and select the button next to it. Turn on Public Calendar and select Copy.', url: 'https://www.icloud.com/calendar', open: 'Open iCloud' },
          { text: 'Canvas: open Calendar, then Calendar Feed, and copy the link.' },
        ] : [
          { text: 'Find the subscription link of your calendar. It starts with webcal:// or https:// and often ends in .ics.' },
          { text: 'Google, iCloud and Canvas do not let a website read theirs. For those, add a file above, sign in under Google Calendar, or use the desktop app.' },
        ]),
        { text: 'Paste one link into Calendar URL below, then press Test and connect. For another calendar, connect once more.' },
      ],
      wrong: ['It is a link for people: a page that opens in your browser with a calendar on it is the wrong one.', 'There is no secret address at Google: a school or work account may not allow it.', 'Keep the link to yourself. Whoever has it can read your calendar.'],
    }
    case 'discord': return {
      time: 'About 1 minute. Only somebody who manages the server can do it.',
      steps: [
        { text: 'In Discord on a computer, click the name of your server at the top left, then Server Settings.' },
        { text: 'Open Widget. In newer versions it is a part of Engagement.' },
        { text: 'Turn on Enable Server Widget.' },
        { text: 'Copy the Server ID from the same page. It is a number with 17 to 20 digits.' },
        { text: 'Paste it into Server ID below, then press Test and connect.' },
      ],
      wrong: ['It says the widget is off: the switch in step 3 was not saved, or it is the ID of another server.', 'You see no Server Settings: you do not manage that server, so ask somebody who does.'],
    }
    case 'markets': return {
      time: desktop ? 'Not needed here. With a key, prices come from Finnhub, which is an official source.' : 'Coins need nothing. For stocks in a browser it takes about 2 minutes, and it is free.',
      steps: [
        { text: 'Open Finnhub and make a free account.', url: 'https://finnhub.io/register', open: 'Open Finnhub' },
        { text: 'Once you are signed in, find your API key on your dashboard there. It is about 20 to 40 letters and numbers. Copy it.', url: 'https://finnhub.io/dashboard', open: 'Open your dashboard' },
        { text: 'Paste it into Finnhub key below, then press Test and connect.' },
      ],
      wrong: ['It says too many questions: the free account has a limit per minute. Follow fewer stocks.'],
    }
    case 'feed': return {
      time: 'For any other site with a feed.',
      steps: [
        { text: 'Open the site and look for RSS, often at the bottom of the page. Copy the address of that link.' },
        { text: 'If there is none, try the address of the site with /feed or /rss behind it.' },
        { text: 'Paste it into Address of the feed below, then press Test and connect.' },
      ],
      ...(!desktop && { wrong: ['It cannot be reached: many sites do not let a browser read their feed. The desktop app can.'] }),
    }
    case 'service': return {
      time: 'For anything that answers with JSON. How long it takes depends on the service.',
      steps: [
        { text: 'Open the documentation of the service and look for its API. Find an address that starts with https:// and gives what you want to see. Paste it into the address below.' },
        { text: 'If it asks for a key, look there under API keys, tokens or developer settings, and make one that may only read.' },
        { text: 'See how the key is sent. Most take the header Authorization with Bearer and the key. Put the name of the header and the key into the boxes below.' },
        { text: 'Press Test and connect. Then add the widget My data and pick what to show.' },
      ],
      wrong: ['401 or 403: the key is wrong, or it goes into another header.', ...(desktop ? [] : ['It cannot be reached: the service does not let a browser read it. The desktop app can.'])],
    }
  }
}
