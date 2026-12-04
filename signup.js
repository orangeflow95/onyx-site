// The beta sign-up form: posts JSON to the sign-up server. No cookies, no trackers.
(() => {
  const form = document.getElementById("signup-form");
  if (!form) return;
  // The site is served from Cloudflare (same origin) and from GitHub Pages (which can't run code).
  const ENDPOINT = location.hostname.endsWith("github.io") ? "https://onyxpodcast.pages.dev/api/signup" : "api/signup";
  const $ = (id) => document.getElementById(id);
  const msg = $("msg");

  function say(text, good) {
    msg.textContent = text;
    msg.className = "msg " + (good ? "good" : "bad");
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = $("email").value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return say("Please check your email address.");
    if (!$("agree").checked) return say("Please tick the box to agree to the privacy policy.");

    const body = { email, agree: true };
    const name = $("name").value.trim(); if (name) body.name = name;
    const iphone = $("iphone").value.trim(); if (iphone) body.iphone = iphone;
    const note = $("note").value.trim(); if (note) body.note = note;
    const hp = $("website").value; if (hp) body.website = hp;

    const send = $("send");
    send.disabled = true; send.textContent = "Sending…";
    try {
      const res = await fetch(ENDPOINT, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        form.querySelectorAll("input, textarea, button").forEach((el) => { el.disabled = true; });
        send.textContent = "Signed up";
        say(data.already
          ? "You're already signed up with that email. We'll be in touch."
          : "Thanks, you're on the list. Apple will email you a TestFlight invite when you're in.", true);
        return;
      }
      send.disabled = false; send.textContent = "Sign up";
      if (res.status === 429) say("Too many sign-ups from here today. Please try again tomorrow.");
      else if (res.status === 400) say("Something in the form isn't right. Check your email and try again.");
      else say("That didn't work on our side. Please try again in a few minutes.");
    } catch {
      send.disabled = false; send.textContent = "Sign up";
      say("Couldn't reach the server. Check your connection and try again.");
    }
  });
})();
