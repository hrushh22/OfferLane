# 0007: Which job sources are read, and how

## Context

The aim is that a person finds every open role they could apply for here, and applies on the employer's own page.

## Decision

- **Employer applicant systems, read directly.** Greenhouse, Lever, Ashby, SmartRecruiters, Workable and Recruitee have
  public job board APIs. Workday careers sites have a public job list that their own pages read. Boards are chosen by
  hand (`companies.json`) or found through public job lists (`discovered.json`, decision 0006).
- **Workday is read gently.** Its sites throttle by caller across all companies, so they are read one request at a
  time, two seconds apart, at most 150 sites a run, the sites checked longest ago first. Each visit reads a site's
  newest 20 roles. A site that answers "too many requests" is skipped; three in a row end Workday reading for that run. Roles past the newest 20 are kept
  for 30 days rather than marked closed. At two runs an hour, each of about 1,700 sites is read every six hours.
- **No LinkedIn, Indeed or Glassdoor.** LinkedIn's robots.txt disallows all crawlers without written permission and its
  user agreement forbids scraping; Indeed and Glassdoor have similar terms and no free API for reading jobs. Most of
  their listings copy an employer's own posting, which is read at the source here.
- **Public APIs with terms that allow it** (for example USAJOBS, with a free key) can be added as connectors.

## Consequences

Workday's job list has no description, so those roles are matched on their titles until descriptions are read for new
roles. Workday roles listed under "N Locations" are left out, because the place cannot be checked.
