import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { App } from "./App";

it("shows the product areas and the API status", () => {
  render(<App />);
  expect(screen.getByRole("heading", { level: 1, name: "OfferLane" })).toBeDefined();
  expect(screen.getByRole("heading", { name: "Interview" })).toBeDefined();
  expect(screen.getByRole("status")).toBeDefined();
});
