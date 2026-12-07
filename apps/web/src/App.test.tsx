import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { App } from "./App";

afterEach(cleanup);

it("shows the views and the API status", () => {
  render(<App />);
  expect(screen.getByRole("heading", { level: 1, name: "OfferLane" })).toBeDefined();
  expect(screen.getAllByRole("button", { name: /^(resumes|jobs|tailor|tracker)$/ })).toHaveLength(4);
  expect(screen.getByRole("heading", { name: "API" })).toBeDefined();
});

it("loads the nine demo lanes", async () => {
  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: /Jack's 9 resumes/ }));
  expect(await screen.findByText(/Loaded Jack/, {}, { timeout: 5000 })).toBeDefined();
  expect(screen.getAllByRole("tab")).toHaveLength(9);
});
