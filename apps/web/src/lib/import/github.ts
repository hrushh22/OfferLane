import { z } from "zod";
import type { Draft } from "../resume/parse";
import { draft } from "./draft";

const repo = z.object({
  name: z.string(),
  description: z.string().nullable(),
  language: z.string().nullable(),
  fork: z.boolean(),
  archived: z.boolean(),
  stargazers_count: z.number(),
  created_at: z.string(),
  pushed_at: z.string(),
});

export const githubUser = (link: string) => link.trim().replace(/^(https?:\/\/)?(www\.)?github\.com\//i, "").replace(/^@/, "").split(/[/?#]/)[0];

/** Own, described, public repositories as project facts: most starred first. */
export async function fromGithub(link: string, fetcher: typeof fetch = fetch): Promise<Draft[]> {
  const user = githubUser(link);
  if (!/^[a-z\d](?:[a-z\d-]{0,38})$/i.test(user)) throw new Error("That doesn't look like a GitHub user name.");
  const res = await fetcher(`https://api.github.com/users/${user}/repos?per_page=100&sort=pushed`);
  if (res.status === 404) throw new Error("No GitHub user with that name.");
  if (!res.ok) throw new Error("GitHub did not answer. It limits anonymous requests, so try again later.");
  return z
    .array(repo)
    .parse(await res.json())
    .filter((r) => !r.fork && !r.archived && r.description)
    .sort((a, b) => b.stargazers_count - a.stargazers_count || b.pushed_at.localeCompare(a.pushed_at))
    .slice(0, 12)
    .map((r, i) =>
      draft(i, {
        kind: "project",
        title: r.name,
        start: r.created_at.slice(0, 7),
        end: r.pushed_at.slice(0, 7),
        text: [r.description, r.language && `Written mainly in ${r.language}.`].filter(Boolean).join(" "),
      }),
    );
}
