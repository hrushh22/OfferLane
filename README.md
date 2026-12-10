# OfferLane

A free, open-source job-hunt portal. Find fresh openings, see which ones fit your resume, tailor your resume for a
role and keep track of where you applied, all in one place. **[Try it](https://hrushh22.github.io/OfferLane/)**

**Status:** early and changing quickly. More is on the way.

## What you can do today
- **Profile:** upload your resumes (PDF, Word or text) and add your links and details once.
- **Jobs:** browse openings from public company job boards, refreshed through the day. Filter by how recent, kind of
  role, level, remote and visa sponsorship. See every job, or the best matches for one of your resumes.
- **Tailor:** paste a job description and say what you want changed. See which keywords you cover, review each
  suggested rewrite, and download a one-page resume as PDF, Word or LaTeX.
- **Tracker:** keep each application, its stage and the resume you sent in one list.
- **Interview:** a full-screen mock interview with a 3D interviewer and live captions. Answer out loud or by typing,
  finish with a coding round, and get feedback, with optional eye contact and posture hints from your camera.
- **Insights:** see what the current openings ask for.

AI rewriting and interview wording can optionally use a small model that runs inside your browser.

## Your data stays with you
- **We don't store any of your personal details.** OfferLane has no server or database that holds user data, so there
  is nothing about you on our side to leak, sell or share.
- There are no accounts, no cookies and no analytics.
- Your resumes, profile, tracker and past interviews are stored only in your own browser, on your device. They are never uploaded to us.
- Matching runs in your browser too.
- The app contacts GitHub or ORCID only when you ask it to import your projects or papers.
- Camera video is analysed on your device. It is never recorded or uploaded.
- Code you write in the coding round runs only on your device.
- Optional models are downloaded to your browser and run on your device. If you answer interview questions by voice,
  your browser's speech service may send the audio to the browser's maker.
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
