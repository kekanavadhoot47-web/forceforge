// dashboard.js
import { supabase, getCurrentUser } from "./supabase.js";

(async function () {
  "use strict";

  /* ---------- Helpers ---------- */

  async function getUser() {
    const { data, error } = await supabase.auth.getUser();
    if (error) {
      console.error("auth.getUser error:", error);
      return null;
    }
    return data?.user ?? null;
  }

  function fmtTime(mins) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  }

  /* ---------- Auth guard ---------- */

  const currentUser = await getUser();
  if (!currentUser) {
    window.location.href = "index.html";
    return;
  }

  // Bind logout
  document.getElementById("logoutBtn").addEventListener("click", async () => {
    await supabase.auth.signOut();
    window.location.href = "index.html";
  });

  /* ---------- SUBJECTS & CHAPTERS ---------- */

  const subjectsContainer = document.getElementById("subjectsContainer");
  const chaptersArea = document.getElementById("chaptersArea");

  async function loadSubjects() {
    subjectsContainer.innerHTML = "Loading subjects...";
    const { data: subjects, error } = await supabase
      .from("subjects")
      .select("*")
      .eq("user_id", currentUser.id)
      .order("created_at", { ascending: true });

    if (error) {
      console.error("loadSubjects error:", error);
      subjectsContainer.innerHTML = "<div class='muted'>Failed to load</div>";
      return;
    }
    subjectsContainer.innerHTML = "";
    if (!subjects || subjects.length === 0) {
      subjectsContainer.innerHTML = "<div class='muted'>No subjects yet.</div>";
      return;
    }
    subjects.forEach((s) => {
      const el = document.createElement("div");
      el.className = "subject-card-row";
      el.innerHTML = `
        <div class="subject-name">${escapeHtml(s.name)}</div>
        <div class="subject-actions">
          <button data-id="${s.id}" class="open-chapters">Open</button>
          <button data-id="${s.id}" class="del-subj">Delete</button>
        </div>
      `;
      subjectsContainer.appendChild(el);
    });
    // attach handlers
    document.querySelectorAll(".open-chapters").forEach(btn =>
      btn.addEventListener("click", (e) => showChapters(e.target.dataset.id))
    );
    document.querySelectorAll(".del-subj").forEach(btn =>
      btn.addEventListener("click", async (e) => {
        const id = e.target.dataset.id;
        if (!confirm("Delete subject and its chapters?")) return;
        await deleteSubject(id);
      })
    );
  }

  async function addSubject() {
    const input = document.getElementById("subjectInput");
    const name = (input?.value || "").trim();
    if (!name) return alert("Enter subject name");
    const { error } = await supabase.from("subjects").insert([{
      name,
      user_id: currentUser.id,
      created_at: new Date().toISOString()
    }]);
    if (error) {
      console.error("addSubject error:", error);
      return alert("Failed to add subject");
    }
    input.value = "";
    await loadSubjects();
  }
  // expose to global (used by onclick in HTML)
  window.addSubject = addSubject;

  async function deleteSubject(subjectId) {
    await supabase.from("chapters").delete().eq("subject_id", subjectId);
    await supabase.from("subjects").delete().eq("id", subjectId);
    await loadSubjects();
    chaptersArea.innerHTML = "";
    await loadFocusScore();
  }

  async function showChapters(subjectId) {
    chaptersArea.innerHTML = "Loading chapters...";
    // load subject details for header
    const { data: subj } = await supabase.from("subjects").select("*").eq("id", subjectId).single();
    if (!subj) {
      chaptersArea.innerHTML = "<div class='muted'>Subject not found</div>";
      return;
    }
    const { data: chapters, error } = await supabase
      .from("chapters")
      .select("*")
      .eq("subject_id", subjectId)
      .order("created_at", { ascending: true });

    if (error) {
      console.error("showChapters error:", error);
      chaptersArea.innerHTML = "<div class='muted'>Failed loading chapters</div>";
      return;
    }

    const header = document.createElement("div");
    header.className = "subject-header";
    header.innerHTML = `<h4>${escapeHtml(subj.name)}</h4>
      <div class="add-chapter-row">
        <input id="chap-${subjectId}" placeholder="Chapter name" />
        <select id="diff-${subjectId}">
          <option value="1">Easy</option>
          <option value="2" selected>Medium</option>
          <option value="3">Hard</option>
        </select>
        <select id="prio-${subjectId}">
          <option value="1">Low</option>
          <option value="2" selected>Medium</option>
          <option value="3">High</option>
        </select>
        <button id="add-chap-btn">Add</button>
      </div>
      <div id="chap-list-${subjectId}" class="chap-list"></div>
    `;
    chaptersArea.innerHTML = "";
    chaptersArea.appendChild(header);

    document.getElementById("add-chap-btn").addEventListener("click", async () => {
      await addChapter(subjectId);
    });

    const list = document.getElementById(`chap-list-${subjectId}`);
    if (!chapters || chapters.length === 0) {
      list.innerHTML = "<div class='muted'>No chapters</div>";
    } else {
      list.innerHTML = "";
      chapters.forEach((c) => {
        const row = document.createElement("div");
        row.className = "chapter-row";
        row.innerHTML = `
          <div class="chapter-left">
            <input type="checkbox" id="chk-${c.id}" ${c.completed ? "checked" : ""} />
            <label for="chk-${c.id}">${escapeHtml(c.name)}</label>
            <small class="meta">(P${c.priority || 1} | D${c.difficulty || 2})</small>
          </div>
          <div class="chapter-actions">
            <button data-id="${c.id}" class="del-chapter">Delete</button>
          </div>
        `;
        list.appendChild(row);

        // checkbox handler
        row.querySelector(`#chk-${c.id}`).addEventListener("change", async (ev) => {
          await toggleChapter(c.id, ev.target.checked);
        });

        // delete handler
        row.querySelector(".del-chapter").addEventListener("click", async () => {
          if (!confirm("Delete chapter?")) return;
          await deleteChapter(c.id);
        });
      });
    }
  }

  async function addChapter(subjectId) {
    const nameInput = document.getElementById(`chap-${subjectId}`);
    const diffInput = document.getElementById(`diff-${subjectId}`);
    const prioInput = document.getElementById(`prio-${subjectId}`);
    const name = (nameInput?.value || "").trim();
    if (!name) return alert("Enter chapter name");

    const { error } = await supabase.from("chapters").insert([{
      name,
      subject_id: subjectId,
      user_id: currentUser.id,
      difficulty: parseInt(diffInput?.value || "2"),
      priority: parseInt(prioInput?.value || "1"),
      completed: false,
      created_at: new Date().toISOString()
    }]);

    if (error) {
      console.error("addChapter error:", error);
      return alert("Failed to add chapter");
    }
    nameInput.value = "";
    await showChapters(subjectId);
    await loadSubjects();
  }
  window.addChapter = addChapter; // optional global

  async function toggleChapter(chapterId, checked) {
    const update = {
      completed: !!checked,
      completed_at: checked ? new Date().toISOString() : null
    };
    const { error } = await supabase.from("chapters").update(update).eq("id", chapterId);
    if (error) {
      console.error("toggleChapter error:", error);
      return alert("Failed to update chapter");
    }
    await loadFocusScore();
  }

  async function deleteChapter(id) {
    const { error } = await supabase.from("chapters").delete().eq("id", id);
    if (error) {
      console.error("deleteChapter error:", error);
      return alert("Failed to delete");
    }
    await loadSubjects();
    chaptersArea.innerHTML = "";
    await loadFocusScore();
  }

  /* ---------- FOCUS SCORE & STREAK ---------- */

  const focusScoreEl = document.getElementById("focusScore");
  const streakEl = document.getElementById("streak");
  const dailyTargetEl = document.getElementById("dailyTarget");

  async function loadFocusScore() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const { data: sessions } = await supabase
      .from("study_sessions")
      .select("*")
      .eq("user_id", currentUser.id)
      .gte("created_at", today.toISOString());

    const { data: chapters } = await supabase
      .from("chapters")
      .select("*")
      .eq("user_id", currentUser.id)
      .eq("completed", true)
      .gte("completed_at", today.toISOString());

    const sessionScore = (sessions?.length || 0) * 10;
    const chapterScore = (chapters?.length || 0) * 15;
    const total = sessionScore + chapterScore;

    focusScoreEl.innerText = total;
    // update streak if needed
    await updateStreakIfNeeded(total);
  }

  async function updateStreakIfNeeded(todayScore) {
    try {
      const { data: profile } = await supabase.from("profiles").select("*").eq("id", currentUser.id).single();
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      yesterday.setHours(0, 0, 0, 0);
      let newStreak = profile?.streak || 0;
      const lastActive = profile?.last_active_date ? new Date(profile.last_active_date) : null;

      if (todayScore >= 50) {
        // if last_active_date is yesterday, increment, else reset to 1
        if (lastActive) {
          const last = new Date(lastActive);
          last.setHours(0,0,0,0);
          const isYesterday = last.getTime() === yesterday.getTime();
          newStreak = isYesterday ? (newStreak + 1) : 1;
        } else {
          newStreak = 1;
        }
        await supabase.from("profiles").update({
          streak: newStreak,
          last_active_date: new Date().toISOString()
        }).eq("id", currentUser.id);
      } else {
        // do not bump streak, but if last_active_date is older than yesterday and todayScore < 50, streak stays
      }
      streakEl.innerText = newStreak;
    } catch (e) {
      console.error("updateStreak error:", e);
    }
  }

  /* ---------- TIMETABLE (Smart priority/difficulty allocation) ---------- */

  document.getElementById("generatePlanBtn").addEventListener("click", generateTimetable);

  async function generateTimetable() {
    const { data: subjects } = await supabase.from("subjects").select("*").eq("user_id", currentUser.id);
    const remaining = [];
    for (const s of subjects || []) {
      const { data: chapters } = await supabase.from("chapters").select("*").eq("subject_id", s.id).eq("completed", false);
      for (const c of (chapters || [])) {
        remaining.push({
          subject: s.name,
          chapter: c.name,
          priority: c.priority ?? 1,
          difficulty: c.difficulty ?? 2
        });
      }
    }
    const timetableDiv = document.getElementById("timetableContainer");
    timetableDiv.innerHTML = "";
    if (remaining.length === 0) {
      timetableDiv.innerHTML = "<div class='muted'>🎉 All chapters completed!</div>";
      return;
    }
    // sort by priority desc then difficulty desc
    remaining.sort((a,b) => (b.priority - a.priority) || (b.difficulty - a.difficulty));
    let cur = 9 * 60; // minutes
    const max = 360;
    let used = 0;
    for (const item of remaining) {
      const duration = item.difficulty === 1 ? 45 : item.difficulty === 2 ? 60 : 90;
      if (used + duration > max) break;
      const sh = Math.floor(cur / 60), sm = cur % 60;
      const end = cur + duration;
      const eh = Math.floor(end / 60), em = end % 60;
      const row = document.createElement("div");
      row.className = "chapter-row";
      row.innerHTML = `<span>${String(sh).padStart(2,"0")}:${String(sm).padStart(2,"0")} - ${String(eh).padStart(2,"0")}:${String(em).padStart(2,"0")}</span>
                       <span>${escapeHtml(item.subject)} – ${escapeHtml(item.chapter)} (P${item.priority}|D${item.difficulty})</span>`;
      timetableDiv.appendChild(row);
      cur = end;
      used += duration;
    }
  }

  /* ---------- POMODORO ---------- */

  const timerDisplay = document.getElementById("timerDisplay");
  const modeText = document.getElementById("pomMessage");
  const sessionCountEl = document.getElementById("sessionCount");
  let timer = null;
  let timeLeft = 25 * 60;
  let isRunning = false;
  let mode = "focus";
  let sessionsCompleted = 0;

  function updateTimerDisplay() {
    const m = Math.floor(timeLeft / 60);
    const s = timeLeft % 60;
    timerDisplay.innerText = `${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")}`;
  }

  async function onSessionComplete() {
    // only record on focus sessions
    if (mode === "focus") {
      sessionsCompleted++;
      sessionCountEl.innerText = sessionsCompleted;
      // record to DB
      const { error } = await supabase.from("study_sessions").insert([{
        user_id: currentUser.id,
        chapter_id: null,
        duration_minutes: 25,
        completed: true,
        created_at: new Date().toISOString()
      }]);
      if (error) console.error("record session error:", error);
      await loadFocusScore();
      modeText.innerText = "Focus session complete!";
    }
    // switch mode
    if (mode === "focus") {
      if (sessionsCompleted % 4 === 0) {
        mode = "longBreak";
        timeLeft = 15 * 60;
      } else {
        mode = "shortBreak";
        timeLeft = 5 * 60;
      }
    } else {
      mode = "focus";
      timeLeft = 25 * 60;
    }
    updateTimerDisplay();
  }

  function startPomodoro() {
    if (isRunning) return;
    isRunning = true;
    timer = setInterval(async () => {
      if (timeLeft > 0) {
        timeLeft--;
        updateTimerDisplay();
      } else {
        clearInterval(timer);
        isRunning = false;
        await onSessionComplete();
      }
    }, 1000);
  }
  function pausePomodoro() {
    clearInterval(timer);
    isRunning = false;
  }
  function resetPomodoro() {
    clearInterval(timer);
    isRunning = false;
    mode = "focus";
    timeLeft = 25 * 60;
    sessionsCompleted = 0;
    sessionCountEl.innerText = sessionsCompleted;
    updateTimerDisplay();
    modeText.innerText = "";
  }

  document.getElementById("startPom").addEventListener("click", startPomodoro);
  document.getElementById("pausePom").addEventListener("click", pausePomodoro);
  document.getElementById("resetPom").addEventListener("click", resetPomodoro);

  // initial load
  await loadSubjects();
  await loadFocusScore();

  /* ---------- SMALL UTILITIES ---------- */

  function escapeHtml(str) {
    if (str == null) return "";
    return String(str)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

})();
