// Injected into the open tab only when you press the button. Fills empty contact fields and nothing else:
// no work-permission or demographic questions, no file uploads, and it never submits.
(() => {
  // First match wins.
  const RULES = [
    ["firstName", /first[\s_-]*name|given[\s_-]*name|\bfname\b/],
    ["lastName", /last[\s_-]*name|family[\s_-]*name|surname|\blname\b/],
    ["email", /e-?mail/],
    ["phone", /phone|\btel\b|mobile/],
    ["linkedin", /linked[\s_-]*in/],
    ["github", /git[\s_-]*hub/],
    ["website", /portfolio|website|personal (site|url)/],
    ["location", /current location|location \(city\)|\bcity\b|^location\b/],
    ["fullName", /full[\s_-]*name|systemfield_name|^name\b|\byour name\b|\bautocomplete:name\b/],
  ];
  const NOT_YOURS = /company|employer|organi[sz]ation|school|university|reference|referr|referred|emergency|manager|recruiter|preferred|pronoun|password|sponsor|visa|authori[sz]|salary|gender|race|veteran|disabilit/;

  function describe(el) {
    const labels = [...(el.labels ?? [])].map((l) => l.textContent);
    const named = (el.getAttribute("aria-labelledby") ?? "").split(/\s+/).map((id) => id && el.ownerDocument.getElementById(id)?.textContent);
    const auto = el.getAttribute("autocomplete");
    return [...labels, ...named, el.getAttribute("aria-label"), el.name, el.id, el.placeholder, auto && `autocomplete:${auto}`]
      .filter(Boolean)
      .map((s) => s.replace(/\s+/g, " ").trim().toLowerCase());
  }

  function set(el, value) {
    // Through the native setter, so that frameworks which track the value notice the change.
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value").set.call(el, value);
    el.dispatchEvent(new el.ownerDocument.defaultView.Event("input", { bubbles: true }));
    el.dispatchEvent(new el.ownerDocument.defaultView.Event("change", { bubbles: true }));
  }

  globalThis.offerlaneFill = (doc, profile) => {
    const values = { ...profile, fullName: [profile.firstName, profile.lastName].filter(Boolean).join(" ") };
    const filled = [];
    for (const el of doc.querySelectorAll("input, textarea")) {
      if (el.tagName === "INPUT" && !["text", "email", "tel", "url", "search"].includes(el.type)) continue;
      if (el.disabled || el.readOnly || el.value || el.getAttribute("role") === "combobox") continue;
      const words = describe(el);
      if (words.some((w) => NOT_YOURS.test(w))) continue;
      const rule = RULES.find(([, pattern]) => words.some((w) => pattern.test(w)));
      if (!rule || !values[rule[0]]) continue;
      set(el, values[rule[0]]);
      filled.push(rule[0]);
    }
    return filled;
  };
})();
