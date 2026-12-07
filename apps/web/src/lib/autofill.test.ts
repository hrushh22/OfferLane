import { describe, expect, it } from "vitest";
import "../../../extension/fill.js";

const fill = (globalThis as unknown as { offerlaneFill: (doc: Document, profile: Record<string, string>) => string[] }).offerlaneFill;
const profile = { firstName: "Jack", lastName: "Rivera", email: "jack@example.com", phone: "555-010-4477", linkedin: "linkedin.com/in/jack", location: "Austin" };

describe("autofill", () => {
  it("fills contact fields by their labels, and leaves everything else alone", () => {
    document.body.innerHTML = `<form>
      <label for="a">First Name *</label><input id="a">
      <label for="b">Last Name *</label><input id="b">
      <label>Email<input name="x" type="email"></label>
      <input aria-label="Phone" type="tel" value="already here">
      <input name="urls[LinkedIn]" type="url">
      <label>Full name<input name="name"></label>
      <label>Company name<input name="org"></label>
      <label>Are you authorized to work in the city of the role?<input name="q1"></label>
      <label>Name of the employee who referred you<input name="q2"></label>
      <label>Resume<input type="file" name="resume"></label>
      <button type="submit">Send</button></form>`;
    let sent = false;
    document.querySelector("form")!.addEventListener("submit", () => (sent = true));
    expect(fill(document, profile)).toEqual(["firstName", "lastName", "email", "linkedin", "fullName"]);
    const value = (selector: string) => document.querySelector<HTMLInputElement>(selector)!.value;
    expect([value("#a"), value("#b"), value("[name=name]"), value("[type=tel]")]).toEqual(["Jack", "Rivera", "Jack Rivera", "already here"]);
    expect([value("[name=org]"), value("[name=q1]"), value("[name=q2]")]).toEqual(["", "", ""]);
    expect(sent).toBe(false);
  });
});
