/* Mick Cairn tool shell (hq#1730): the behavior every Mick page shares.
   Today that is the "One useful thing a week" newsletter form. Each page used to carry its own
   inline copy; this is the one copy, loaded with <script src>. It wires every form.mc-form on
   the page. Pure helpers are exported for node --test; nothing here runs on load in node. */
(function (root) {
  "use strict";

  var ENDPOINT = "https://join.micksfairdinkumai.com/subscribe";
  var MSG = {
    invalid: "Please enter a valid email.",
    sending: "Adding you…",
    done: "Thanks, you’re on the list.",
    failed: "Something went wrong. Try again.",
    offline: "Could not reach the server. Try again shortly."
  };

  function isEmail(v) {
    return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(v || "").trim());
  }

  // Decide what one submit does, without touching the page or the network.
  // Returns {action: "reject"|"pretend"|"send", message, body?}.
  function planSubmit(email, honeypot, source) {
    var e = String(email || "").trim();
    if (!isEmail(e)) return { action: "reject", message: MSG.invalid };
    if (honeypot) return { action: "pretend", message: MSG.done };
    return { action: "send", message: MSG.sending, body: { email: e, source: source } };
  }

  // Turn the server's answer into the line the reader sees.
  function resultMessage(data) {
    if (data && data.ok) return { ok: true, message: MSG.done };
    return { ok: false, message: data && data.error ? String(data.error) : MSG.failed };
  }

  function wire(f, fetchImpl) {
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var msg = f.querySelector(".mc-msg"), btn = f.querySelector("button");
      var plan = planSubmit(f.email.value, f.website && f.website.value, f.dataset.source);
      msg.textContent = plan.message;
      if (plan.action !== "send") return;
      btn.disabled = true;
      fetchImpl(ENDPOINT, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(plan.body) })
        .then(function (r) { return r.json().catch(function () { return { ok: r.ok }; }); })
        .then(function (d) {
          var res = resultMessage(d);
          msg.textContent = res.message;
          if (res.ok) f.email.value = ""; else btn.disabled = false;
        })
        .catch(function () { msg.textContent = MSG.offline; btn.disabled = false; });
    });
  }

  var api = { ENDPOINT: ENDPOINT, MSG: MSG, isEmail: isEmail, planSubmit: planSubmit, resultMessage: resultMessage, wire: wire };

  if (typeof module !== "undefined" && module.exports) { module.exports = api; return; }
  root.MC_SHELL = api;
  var forms = root.document ? root.document.querySelectorAll("form.mc-form") : [];
  for (var i = 0; i < forms.length; i++) wire(forms[i], root.fetch.bind(root));
})(typeof window !== "undefined" ? window : this);
