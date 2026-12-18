const SCENARIOS = [
  {
    id: "monolith-vs-micro",
    title: "Should early-stage AI startups default to a modular monolith over microservices?",
    personaA: { name: "Systems Pragmatist", stance: "Pro Modular Monolith · Analytical" },
    personaB: { name: "Distributed Architect", stance: "Pro Microservices · Scale-First" },
    turns: [
      {
        side: "a",
        round: 1,
        votes: 7,
        text: "A modular monolith keeps transactions ACID, latency sub-millisecond, and deployment atomic while the domain boundaries are still moving every week. Splitting too early trades product velocity for distributed failure modes."
      },
      {
        side: "b",
        round: 1,
        votes: 5,
        text: "AI workloads are inherently heterogeneous: Python GPU inference, Node/Go API gateways, and asynchronous job workers have completely different scaling profiles. Service boundaries isolate GPU memory spikes from user-facing traffic."
      },
      {
        side: "a",
        round: 2,
        votes: 9,
        text: "Running a dedicated inference worker pool behind a durable queue does not require twenty microservices. One core control-plane monolith plus isolated async workers captures 90% of the isolation with 10% of the operational tax."
      },
      {
        side: "b",
        round: 2,
        votes: 6,
        text: "Clear network contracts force schema discipline from day one. When multiple teams own ingestion, evaluation, and serving, independent deployability prevents one broken dependency from stalling every release."
      }
    ],
    verdict: {
      winner: "Systems Pragmatist",
      reasoning:
        "Both sides identified the GPU-isolation boundary, but the Systems Pragmatist showed that combining a modular control plane with durable background workers achieves workload isolation without premature microservice overhead."
    }
  },
  {
    id: "sft-vs-rl",
    title: "Under tight GPU budgets, should teams invest first in SFT data quality or online RL?",
    personaA: { name: "Data-Centric Researcher", stance: "SFT & Curation First · Empirical" },
    personaB: { name: "RL Post-Training Advocate", stance: "Online RL First · Optimization-Driven" },
    turns: [
      {
        side: "a",
        round: 1,
        votes: 8,
        text: "Supervised fine-tuning on verified, clean trajectories establishes formatting, syntax, and domain priors at a fraction of rollout cost. Online RL cannot amplify behaviors the base policy rarely samples."
      },
      {
        side: "b",
        round: 1,
        votes: 6,
        text: "SFT memorizes reference paths and plateaus on hard edge cases. Verifier-guided online RL explores alternative reasoning trajectories and directly optimizes pass@1 against unit tests or symbolic graders."
      },
      {
        side: "a",
        round: 2,
        votes: 10,
        text: "Even on verifiable code, online RL wastes roughly half of its rollout groups on zero-variance prompts where all samples pass or fail. Investing compute in high-signal SFT first lifts the starting distribution so RL actually receives gradient signal."
      },
      {
        side: "b",
        round: 2,
        votes: 7,
        text: "Once a compact SFT checkpoint clears syntax errors, even modest RL rollout budgets yield consistent code pass@1 gains that offline preference datasets struggle to match under distribution shift."
      }
    ],
    verdict: {
      winner: "Data-Centric Researcher",
      reasoning:
        "The Data-Centric Researcher grounded the compute-allocation tradeoff in zero-variance rollout waste and demonstrated why clean SFT is a prerequisite for effective online RL."
    }
  }
];

const state = {
  scenarioIdx: 0,
  revealed: 0,
  judged: false,
  timer: null,
  votes: {},
  userVoted: new Set(),
  events: []
};

const els = {
  select: document.getElementById("topic-select"),
  status: document.getElementById("debate-status"),
  topic: document.getElementById("debate-topic"),
  personas: document.getElementById("personas-bar"),
  feed: document.getElementById("argument-feed"),
  verdict: document.getElementById("verdict-box"),
  voteSummary: document.getElementById("vote-summary"),
  eventLog: document.getElementById("event-log"),
  btnPlay: document.getElementById("btn-play"),
  btnStep: document.getElementById("btn-step"),
  btnJudge: document.getElementById("btn-judge"),
  btnReset: document.getElementById("btn-reset")
};

function currentScenario() {
  return SCENARIOS[state.scenarioIdx];
}

function logEvent(msg) {
  const ts = new Date().toISOString().slice(11, 19);
  state.events.unshift(`[${ts}] ${msg}`);
  state.events = state.events.slice(0, 18);
  renderEvents();
}

function stopTimer() {
  if (state.timer) {
    clearInterval(state.timer);
    state.timer = null;
  }
  els.btnPlay.textContent = "Play";
}

function initScenario(idx) {
  stopTimer();
  state.scenarioIdx = idx;
  state.revealed = 0;
  state.judged = false;
  state.votes = {};
  state.userVoted.clear();
  state.events = [];

  const sc = currentScenario();
  sc.turns.forEach((t, i) => {
    state.votes[i] = t.votes;
  });

  logEvent(`ws:subscribed debate=${sc.id}`);
  logEvent(`bullmq:ready queue=debate-turns backoff=exponential`);
  renderAll();
}

function revealNext() {
  const sc = currentScenario();
  if (state.revealed < sc.turns.length) {
    const idx = state.revealed;
    const turn = sc.turns[idx];
    const persona = turn.side === "a" ? sc.personaA.name : sc.personaB.name;
    state.revealed += 1;
    logEvent(`bullmq:completed job=${sc.id}-r${turn.round}-${turn.side}`);
    logEvent(`ws:argument_added round=${turn.round} persona="${persona}"`);
    renderAll();
  } else if (!state.judged) {
    finishVerdict();
  }
}

function finishVerdict() {
  const sc = currentScenario();
  stopTimer();
  state.revealed = sc.turns.length;
  state.judged = true;
  logEvent(`bullmq:completed job=${sc.id}-verdict`);
  logEvent(`ws:debate_judged winner="${sc.verdict.winner}"`);
  renderAll();
}

function togglePlay() {
  if (state.timer) {
    stopTimer();
    logEvent("ws:debate_paused");
    renderStatus();
    return;
  }
  if (state.judged) {
    initScenario(state.scenarioIdx);
  }
  els.btnPlay.textContent = "Pause";
  logEvent("ws:debate_active");
  revealNext();
  state.timer = setInterval(() => {
    if (state.judged) {
      stopTimer();
      return;
    }
    revealNext();
  }, 1500);
  renderStatus();
}

function renderStatus() {
  els.status.classList.remove("done");
  if (state.judged) {
    els.status.textContent = "COMPLETED";
    els.status.classList.add("done");
  } else if (state.timer) {
    els.status.textContent = "ACTIVE · STREAMING";
  } else if (state.revealed > 0) {
    els.status.textContent = "PAUSED";
  } else {
    els.status.textContent = "READY";
  }
}

function renderVotes() {
  const sc = currentScenario();
  let sumA = 0;
  let sumB = 0;
  for (let i = 0; i < state.revealed; i += 1) {
    if (sc.turns[i].side === "a") sumA += state.votes[i];
    else sumB += state.votes[i];
  }
  const total = Math.max(1, sumA + sumB);
  const pctA = Math.round((sumA / total) * 100);
  const pctB = sumA + sumB === 0 ? 0 : 100 - pctA;

  els.voteSummary.innerHTML = `
    <div class="bar-row">
      <div class="bar-label"><strong>${sc.personaA.name}</strong><span>${sumA} votes (${pctA}%)</span></div>
      <div class="bar-track"><div class="bar-fill-a" style="width:${pctA}%"></div></div>
    </div>
    <div class="bar-row">
      <div class="bar-label"><strong>${sc.personaB.name}</strong><span>${sumB} votes (${pctB}%)</span></div>
      <div class="bar-track"><div class="bar-fill-b" style="width:${pctB}%"></div></div>
    </div>
  `;
}

function renderEvents() {
  els.eventLog.innerHTML = state.events.map((e) => `<li>${e}</li>`).join("");
}

function renderAll() {
  const sc = currentScenario();
  renderStatus();
  els.topic.textContent = sc.title;
  els.personas.innerHTML = `
    <div class="persona-chip side-a"><strong>${sc.personaA.name}</strong><span>${sc.personaA.stance}</span></div>
    <div class="persona-chip side-b"><strong>${sc.personaB.name}</strong><span>${sc.personaB.stance}</span></div>
  `;

  if (state.revealed === 0) {
    els.feed.innerHTML = `<div class="feed-empty">Click <strong>Play</strong> or <strong>Next Turn</strong> to stream arguments and inspect live BullMQ/WebSocket events.</div>`;
  } else {
    els.feed.innerHTML = sc.turns
      .slice(0, state.revealed)
      .map((turn, idx) => {
        const persona = turn.side === "a" ? sc.personaA.name : sc.personaB.name;
        const voted = state.userVoted.has(idx);
        return `
          <article class="arg-card side-${turn.side}">
            <div class="arg-meta">
              <span class="arg-author">${persona}</span>
              <span class="arg-round">Round ${turn.round}</span>
            </div>
            <p class="arg-body">${turn.text}</p>
            <button type="button" class="vote-btn ${voted ? "voted" : ""}" data-vote-idx="${idx}">
              ▲ ${state.votes[idx]} ${voted ? "Upvoted" : "Upvote"}
            </button>
          </article>
        `;
      })
      .join("");
  }

  if (state.judged) {
    els.verdict.classList.remove("hidden");
    els.verdict.innerHTML = `
      <h4>AI Judge Verdict — Winner: ${sc.verdict.winner}</h4>
      <p>${sc.verdict.reasoning}</p>
    `;
  } else {
    els.verdict.classList.add("hidden");
  }

  els.btnStep.disabled = state.judged;
  els.btnJudge.disabled = state.judged;
  renderVotes();
  renderEvents();
}

// Wire controls
SCENARIOS.forEach((sc, idx) => {
  const opt = document.createElement("option");
  opt.value = String(idx);
  opt.textContent = sc.title;
  els.select.appendChild(opt);
});

els.select.addEventListener("change", (e) => initScenario(Number(e.target.value)));
els.btnPlay.addEventListener("click", togglePlay);
els.btnStep.addEventListener("click", () => {
  stopTimer();
  revealNext();
});
els.btnJudge.addEventListener("click", finishVerdict);
els.btnReset.addEventListener("click", () => initScenario(state.scenarioIdx));

els.feed.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-vote-idx]");
  if (!btn) return;
  const idx = Number(btn.dataset.voteIdx);
  if (state.userVoted.has(idx)) {
    state.userVoted.delete(idx);
    state.votes[idx] -= 1;
  } else {
    state.userVoted.add(idx);
    state.votes[idx] += 1;
    logEvent(`ws:vote_updated argumentId=arg_${idx + 1} votes=${state.votes[idx]}`);
  }
  renderAll();
});

// Wire API tabs
document.querySelectorAll(".tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    const target = tab.dataset.tab;
    document.querySelectorAll(".tab").forEach((t) => {
      const active = t === tab;
      t.classList.toggle("active", active);
      t.setAttribute("aria-selected", String(active));
    });
    document.querySelectorAll(".tab-panel").forEach((panel) => {
      panel.classList.toggle("hidden", panel.id !== `tab-${target}`);
    });
  });
});

// Start with 2 turns visible so visitors immediately see the debate room in action
initScenario(0);
revealNext();
revealNext();
