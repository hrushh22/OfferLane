/* global chrome */
const form = document.getElementById("profile");
const status = document.getElementById("status");

chrome.storage.local.get("profile").then(({ profile = {} }) => {
  for (const [name, value] of Object.entries(profile)) if (form.elements[name]) form.elements[name].value = value;
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const profile = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, v.trim()]));
  await chrome.storage.local.set({ profile });
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const target = { tabId: tab.id, allFrames: true };
    await chrome.scripting.executeScript({ target, files: ["fill.js"] });
    const frames = await chrome.scripting.executeScript({ target, func: (p) => globalThis.offerlaneFill(document, p), args: [profile] });
    const count = frames.reduce((n, f) => n + (f.result?.length ?? 0), 0);
    status.textContent = `Filled ${count} field${count === 1 ? "" : "s"}. Attach your resume, check everything, then send it yourself.`;
  } catch {
    status.textContent = "This page can't be filled. Open the application form and try again.";
  }
});
