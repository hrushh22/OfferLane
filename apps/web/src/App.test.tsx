import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { App } from "./App";
import { jackResumes } from "./demo/jack";
import { textLines } from "./lib/resume/extract";
import { Vault } from "./lib/vault/db";
import { ingest } from "./lib/vault/ingest";
import { Lanes } from "./pages/Lanes";

afterEach(cleanup);

it("shows the views, explains the backup and hides the API card without an address", () => {
  render(<App />);
  expect(screen.getByRole("heading", { level: 1, name: "OfferLane" })).toBeDefined();
  expect(screen.getAllByRole("button", { name: /^(resumes|jobs|tailor|tracker)$/ })).toHaveLength(4);
  expect(screen.getByText("What is this, and why would I use it?")).toBeDefined();
  expect(screen.queryByRole("heading", { name: "API" })).toBeNull();
});

it("starts with only the upload box, with no demo or resume list", async () => {
  render(<Lanes vault={new Vault(crypto.randomUUID())} />);
  expect(await screen.findByText(/Add resumes/)).toBeDefined();
  expect(screen.queryByRole("heading", { name: /Your resumes/ })).toBeNull();
  expect(screen.queryByRole("button", { name: /Jack|demo|sample/i })).toBeNull();
});

it("lists uploaded resumes and deletes one", async () => {
  const vault = new Vault(crypto.randomUUID());
  for (const r of jackResumes.slice(0, 2)) await ingest(vault, r.file, textLines(r.text), r.lane);
  vi.spyOn(window, "confirm").mockReturnValue(true);
  render(<Lanes vault={vault} />);
  expect(await screen.findByRole("heading", { name: "Your resumes (2)" })).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: `Delete ${jackResumes[0].lane}` }));
  await waitFor(() => expect(screen.getByRole("heading", { name: "Your resumes (1)" })).toBeDefined());
  expect(await vault.lanes.count()).toBe(1);
});
