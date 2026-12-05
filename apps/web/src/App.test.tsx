import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { App } from "./App";

afterEach(cleanup);

it("shows the product areas and the API status", () => {
  render(<App />);
  expect(screen.getByRole("heading", { level: 1, name: "OfferLane" })).toBeDefined();
  expect(screen.getByRole("heading", { name: "Interview" })).toBeDefined();
  expect(screen.getByRole("heading", { name: "API" })).toBeDefined();
});

it("loads the nine demo lanes", async () => {
  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: /Jack's 9 resumes/ }));
  expect(await screen.findByText(/Loaded Jack/, {}, { timeout: 5000 })).toBeDefined();
  expect(screen.getAllByRole("tab")).toHaveLength(9);
});
