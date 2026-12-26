# Gather

Gather is a static team-events app built with HTML, CSS, and JavaScript. GitHub Pages serves the website, and Supabase provides shared event storage and email/password accounts. No Python, server, build step, or package install is needed.

## Features

- Browse, search, and filter shared upcoming events
- Create events and RSVP with an account
- See attendance counts and your own events
- Responsive layout for desktop and mobile
- Row Level Security protects writes and attendee records

## Set up Supabase

1. Create a project at [supabase.com](https://supabase.com/).
2. In the Supabase **SQL Editor**, run all of `supabase/schema.sql`.
3. In **Project Settings → API**, copy the Project URL and publishable key (or legacy `anon` key).
4. Paste those values into `static/js/config.js`.
5. In **Authentication → URL Configuration**, add your GitHub Pages URL to the allowed redirect URLs, for example `https://YOUR-USERNAME.github.io/gather-team-events/`.

The browser key is meant to be public. Never put a Supabase `service_role` key in this repository. The supplied SQL enables Row Level Security; public visitors can read event listings, but users must sign in to create events or RSVP.

## Deploy with GitHub Pages

1. Push this project to the `main` branch of a GitHub repository.
2. Open the repository's **Settings → Pages**.
3. Set **Build and deployment → Source** to **GitHub Actions**.
4. The included workflow deploys the site when you push to `main`.
5. Find the live link in **Settings → Pages** or the workflow run.

The workflow publishes the repository root, where `index.html` is located. There is no Python server to start.

## Project structure

```text
index.html                       Static website
static/css/style.css             Responsive theme
static/js/app.js                 Supabase integration and UI behavior
static/js/config.js              Supabase URL and public browser key
supabase/schema.sql              Tables, secure policies, and database functions
.github/workflows/pages.yml      Automatic GitHub Pages deployment
```
