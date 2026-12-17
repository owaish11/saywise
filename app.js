const scenarios = [
  { title: "Meet someone new", category: "MAKING CONNECTIONS", icon: "☀", level: "EASY", key: "meeting_new", prompt: "You’re at a get-together and have just met someone. Start with a warm hello and see where the conversation goes.", line: "Hey, I’m Maya. How do you know the host?" },
  { title: "A little attraction", category: "DATING & CONNECTION", icon: "♡", level: "EASY", key: "attraction", prompt: "You’re chatting with someone you find interesting. Keep it warm, natural and a little playful.", line: "Hi! I was just about to get another coffee. What’s been the best part of your evening?" },
  { title: "Make a first impression", category: "WORK & STUDY", icon: "✎", level: "GROWING", key: "first_impression", prompt: "You’re meeting someone professionally or socially for the first time. Find a shared point without making it feel like an interview.", line: "Hi, I’m Maya. Nice to meet you. What’s brought you here today?" },
  { title: "Go a little deeper", category: "FRIENDS & LIFE", icon: "☾", level: "GROWING", key: "deep_conversation", prompt: "You’re talking with a friend about life, ambitions or relationships. Share openly and listen for what matters to them.", line: "I’ve been thinking about what makes a day feel meaningful. What’s been on your mind lately?" },
  { title: "Handle an awkward moment", category: "THINK ON YOUR FEET", icon: "↝", level: "GROWING", key: "awkward", prompt: "The conversation has gone a little quiet. Stay relaxed and help it find a new direction.", line: "Well… I’ve completely forgotten what I was about to say. Has that ever happened to you?" },
  { title: "Disagree with warmth", category: "SPEAK WITH CARE", icon: "☯", level: "CHALLENGE", key: "disagreement", prompt: "Your conversation partner has a different opinion. Share your point of view clearly and keep the exchange respectful.", line: "I see it a bit differently, actually. Do you think moving to a new city always makes life better?" }
];
let scenarioIndex = 0;
let activeWidget = null;
let widgetScriptPromise = null;
const $ = (id) => document.getElementById(id);
const progressStorageKey = "saywise-practice-days-v1";

function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function practicedDates() {
  try {
    const saved = JSON.parse(localStorage.getItem(progressStorageKey) || "[]");
    return new Set(Array.isArray(saved) ? saved.filter((value) => /^\d{4}-\d{2}-\d{2}$/.test(value)) : []);
  } catch {
    return new Set();
  }
}

function renderProgress() {
  const practiced = practicedDates();
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  const todayKey = dateKey(today);
  const monday = new Date(today);
  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  const week = $("week-days");
  const labels = ["M", "T", "W", "T", "F", "S", "S"];
  let weekCount = 0;
  week.innerHTML = "";
  for (let index = 0; index < 7; index++) {
    const day = new Date(monday);
    day.setDate(monday.getDate() + index);
    const key = dateKey(day);
    const done = practiced.has(key);
    const isToday = key === todayKey;
    if (done) weekCount++;
    const item = document.createElement("div");
    item.className = `day${done ? " done" : ""}${isToday ? " today" : ""}`;
    item.setAttribute("aria-label", `${day.toLocaleDateString(undefined, { weekday: "long" })}${done ? ", practiced" : ""}${isToday ? ", today" : ""}`);
    item.innerHTML = `<span>${labels[index]}</span><i>${done ? "✓" : isToday ? "•" : ""}</i>`;
    week.append(item);
  }
  $("week-count").textContent = `${weekCount} of 5 days`;

  let streak = 0;
  const cursor = new Date(today);
  if (!practiced.has(todayKey)) cursor.setDate(cursor.getDate() - 1);
  while (practiced.has(dateKey(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  $("streak-count").textContent = `${streak} day streak`;
}

function recordPracticeDay() {
  const dates = practicedDates();
  dates.add(dateKey(new Date()));
  const recent = [...dates].sort().slice(-90);
  localStorage.setItem(progressStorageKey, JSON.stringify(recent));
  renderProgress();
}

function showScenario() {
  const item = scenarios[scenarioIndex];
  $("scenario-title").textContent = item.title;
  $("scenario-prompt").textContent = item.prompt;
  document.querySelector(".scenario-meta").innerHTML = `<span class="scenario-icon">${item.icon}</span><span>${item.category}</span><span class="level">${item.level}</span>`;
  $("coach-line").textContent = "Your voice coach will greet you when you start.";
  $("transcript").textContent = "Start a roleplay to speak with Maya. ElevenLabs will show the live conversation and transcript.";
  $("status-text").textContent = "Ready when you are";
  $("mic-label").textContent = "Start voice roleplay";
  $("mic-button").disabled = false;
  if (activeWidget) {
    activeWidget.remove();
    activeWidget = null;
  }
}

function loadWidgetScript() {
  if (customElements.get("elevenlabs-convai")) return Promise.resolve();
  if (widgetScriptPromise) return widgetScriptPromise;
  widgetScriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://unpkg.com/@elevenlabs/convai-widget-embed";
    script.async = true;
    script.onload = resolve;
    script.onerror = () => reject(new Error("Could not load the ElevenLabs voice widget."));
    document.head.append(script);
  });
  return widgetScriptPromise;
}

async function startConversation() {
  const button = $("mic-button");
  button.disabled = true;
  button.classList.add("connecting");
  $("mic-label").textContent = "Connecting to Maya…";
  $("status-text").textContent = "Preparing a secure voice session";
  try {
    const response = await fetch("/api/signed-url", { cache: "no-store" });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Could not prepare a voice session.");
    await loadWidgetScript();
    if (activeWidget) activeWidget.remove();
    activeWidget = document.createElement("elevenlabs-convai");
    activeWidget.setAttribute("signed-url", result.signedUrl);
    activeWidget.setAttribute("dynamic-variables", JSON.stringify({ scenario: scenarios[scenarioIndex].key }));
    activeWidget.setAttribute("variant", "expanded");
    activeWidget.setAttribute("dismissible", "true");
    activeWidget.setAttribute("avatar-orb-color-1", "#496d51");
    activeWidget.setAttribute("avatar-orb-color-2", "#b6d2ad");
    let practiceRecorded = false;
    activeWidget.addEventListener("elevenlabs-convai:call", () => {
      if (practiceRecorded) return;
      practiceRecorded = true;
      recordPracticeDay();
      $("status-text").textContent = "Session started · today's practice saved";
      $("transcript").textContent = "Your practice day is now counted in this browser.";
    });
    document.body.append(activeWidget);
    $("status-text").textContent = "Voice coach is ready";
    $("transcript").textContent = "Maya is ready. Use the voice panel to begin; your browser will ask for microphone access.";
    $("mic-label").textContent = "Voice panel opened";
    button.disabled = false;
  } catch (error) {
    $("status-text").textContent = "Setup needed";
    $("transcript").textContent = error.message;
    $("mic-label").textContent = "Try again";
    button.disabled = false;
  } finally {
    button.classList.remove("connecting");
  }
}

$("mic-button").addEventListener("click", startConversation);
$("next-scenario").addEventListener("click", () => { scenarioIndex = (scenarioIndex + 1) % scenarios.length; showScenario(); });
renderProgress();
showScenario();
