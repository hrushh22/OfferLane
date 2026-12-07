# OfferLane

A free, open-source job-hunt portal. Find fresh openings, see which ones fit your resume, tailor your resume for a
role and keep track of where you applied, all in one place. **[Try it](https://hrushh22.github.io/OfferLane/)**

**Status:** early and changing quickly. More is on the way.

## What you can do today
- **Profile:** upload your resumes (PDF, Word or text) and add your links and details once.
- **Jobs:** browse openings from public company job boards, refreshed through the day. Filter by how recent, kind of
  role, level, remote and visa sponsorship. See every job, or the best matches for one of your resumes.
- **Tailor:** start from one of your resumes and a job description, and get a one-page version built from your own
  lines. Download it as PDF, Word or LaTeX.
- **Tracker:** keep each application, its stage and the resume you sent in one list.

## Your data stays with you
- **We don't store any of your personal details.** OfferLane has no server or database that holds user data, so there
  is nothing about you on our side to leak, sell or share.
- There are no accounts, no cookies and no analytics.
- Your resumes, profile and tracker are stored only in your own browser, on your device. They are never uploaded to us.
- Matching runs in your browser too.
- The app contacts GitHub or ORCID only when you ask it to import your projects or papers.
- Your data is protected the way the rest of your browser is: other websites can't read it, and locking your device
  keeps it private.
- Clearing your browser data removes everything. To keep a copy, or to move to another computer, download an encrypted
  backup (AES-256, locked with your passphrase).

## Run it locally
Needs Node 24 and [uv](https://docs.astral.sh/uv/).

```bash
npm ci
npm run dev        # web app on :5173
```

`bash scripts/check.sh` lints, typechecks, tests and builds everything.

## Licence
[MIT](LICENSE). Third-party items are listed in [THIRD_PARTY.md](THIRD_PARTY.md).
