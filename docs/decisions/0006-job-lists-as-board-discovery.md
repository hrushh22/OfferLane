# 0006: Public new-grad job lists are used to find boards, not copied

## Context

Several public GitHub repositories list new-grad and internship roles: SimplifyJobs (New-Grad-Positions and
Summer2026-Internships), vanshb03/New-Grad-2027 and jobright-ai/2026-Software-Engineer-New-Grad. Each keeps a
`listings.json` or a generated README. Simplify's entries come almost entirely from its own crawler, vanshb03's are
added by hand through issue forms, and Jobright's README is written by its own service, with most links pointing to
its site rather than the employer. Only vanshb03's repository has a licence (MIT).

## Decision

`crawler/tools/discover.py` reads those lists only for the employer links in them, keeps the links that point to a
job board this crawler can read (Greenhouse, Lever, Ashby, SmartRecruiters, Workable), checks that each board answers
with open jobs, and writes the boards to `crawler/discovered.json`. The crawler then reads each board directly from
the employer's own API, like the hand-picked boards in `companies.json`.

- The feed holds no text from the lists, so the lists' licences, or lack of one, do not carry into it.
- Every open role at those companies is found, not only the ones someone listed, and with the full text for matching.
- Boards found this way keep only tech roles (`enrich.family`), because the lists are about tech roles.
- Workday sites, a large share of the lists, are not read yet.

## Result (2026-12-07)

2,172 boards found (776 Greenhouse, 689 Ashby, 281 Lever, 220 Workable, 208 SmartRecruiters), on top of 103 chosen by
hand. A full crawl from scratch took about 5 minutes and tracked 37,778 open US roles. Unchanged boards answer with
304 Not Modified on later runs.
