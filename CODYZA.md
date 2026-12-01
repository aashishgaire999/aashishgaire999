# Codyza: case study

**[codyza.com](https://codyza.com)** is a live, volunteer developer community. People apply, join teams, build real projects for bounties, get their work reviewed and earn a public, verifiable record of what they shipped. I co-founded it and lead engineering as CTO. The code is private, so this page shows how it works.

![Codyza homepage](assets/codyza/home.jpg)

## Results so far
Live since May 2026. Figures from the public [numbers page](https://codyza.com/numbers), Dec 1, 2026.

| Members | Projects shipped | Builders | Hours logged | Teams | Certificates |
|---|---|---|---|---|---|
| 39 | 47 | 14 | 390 | 3 | 17 |

## How it's built
```mermaid
flowchart LR
  V([Visitor]) --> W
  M([Member]) --> W
  A([Admin]) --> W
  subgraph Vercel
    W[Next.js site] --> S[Server routes<br/>check who you are<br/>and what you may do]
  end
  S --> DB[(Supabase Postgres)]
  S --> E[Resend email]
  S --> AI[Gemini first-pass review]
  GH[GitHub Actions] -->|PR checks, daily health check| Vercel
```

- **Stack:** Next.js 16, TypeScript, Tailwind, Supabase (Postgres), Gemini, Resend, Vercel
- **Scale of the codebase:** about 450 TypeScript files, 40 tables, 40 migrations
- **Testing:** 89 Vitest unit test files and 10 Playwright end-to-end suites, run on every pull request

## Engineering decisions I'd talk about in an interview

**1. The server is the only door to the database.** The site first read some tables straight from the browser, so safety depended on dozens of row rules being perfect. A review showed private columns could be reached with browser dev tools. We moved every read to server routes that check identity, then removed browser access to all 40 tables and made that the default for new ones, with no downtime. I then attacked it as a member and as a visitor, and a daily GitHub Actions job repeats those attacks.

**2. AI review that degrades gracefully.** Every project submission gets a Gemini code review grounded in the repo's real files. The free model often answers "high demand", so the reviewer tries the main model twice, then falls back to lighter models inside a fixed time budget. Repo fetches go through [safe-url](https://github.com/aashishgaire999/safe-url), my open-source SSRF guard. A human admin still approves before any XP is awarded.

**3. Accountable admin access.** Admins used to share one access code. Now each signs in with their own account plus an authenticator code, and every admin action goes to an audit log that can't be edited or deleted.

**4. Removing a member without destroying a team's work.** A "broken button" turned out to be a person linked in five places. The removal flow now releases bounties, hands team projects to a teammate and keeps the team's credit. Admins see a preview of exactly what will change before confirming.

![Codyza in numbers](assets/codyza/numbers.jpg)

![Projects shipped by Codyza members](assets/codyza/projects.jpg)

## What's next
Stricter rate limiting and a tighter script policy for pages are planned, and I'm rebuilding parts of the API in FastAPI.

[Back to profile](README.md)
