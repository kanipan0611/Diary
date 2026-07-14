"use strict";

/* ================= データ ================= */

const STORAGE_KEY = "kate-diary-v1";

let state = loadState();

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const data = JSON.parse(raw);
      return { entries: data.entries || {}, capsules: data.capsules || [] };
    }
  } catch (e) {
    console.error("保存データの読み込みに失敗:", e);
  }
  return { entries: {}, capsules: [] };
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

/* ================= 日付ユーティリティ ================= */

function fmtDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function todayStr() {
  return fmtDate(new Date());
}

function addDays(dateStr, n) {
  const d = new Date(dateStr + "T00:00:00");
  d.setDate(d.getDate() + n);
  return fmtDate(d);
}

function addMonths(dateStr, n) {
  const d = new Date(dateStr + "T00:00:00");
  const day = d.getDate();
  d.setMonth(d.getMonth() + n);
  // 月末はみ出し補正(1/31 の1ヶ月前が 1/3 になるのを防ぐ)
  if (d.getDate() !== day) d.setDate(0);
  return fmtDate(d);
}

function jpDate(dateStr) {
  const d = new Date(dateStr + "T00:00:00");
  const w = ["日", "月", "火", "水", "木", "金", "土"][d.getDay()];
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日(${w})`;
}

/* ================= 今日の質問 ================= */

const PROMPTS = [
  "今日いちばん心が動いた瞬間は?",
  "今日の自分を一言でいうと?",
  "1年後の自分に伝えたいことは?",
  "今日「ありがとう」と思ったことは?",
  "今日学んだこと、気づいたことは?",
  "もし今日をやり直せるなら何を変える?",
  "最近ハマっているものは?なぜハマってる?",
  "今日食べたもので一番おいしかったのは?",
  "今、一番楽しみにしていることは?",
  "今日の自分を褒めるとしたら?",
  "最近悩んでいることを言葉にしてみると?",
  "今日話した人の中で印象に残ったのは誰?",
  "5年後の自分はどこで何をしていそう?",
  "今日のBGMにするなら何の曲?",
  "最近手放したいと思っている習慣は?",
  "今週中にやりたいことを1つ挙げるなら?",
  "今日、時間を忘れて没頭したことは?",
  "昔の自分が今の自分を見たら何て言うと思う?",
  "今日の空はどんな色だった?",
  "最近始めたいと思っていることは?",
  "今日いちばん笑ったのはどんな場面?",
  "自分の好きなところを1つ挙げるなら?",
  "今日、誰かに言えなかった本音は?",
  "明日の自分に一言かけるなら?",
  "最近読んだ・観た・聴いたもので良かったのは?",
];

// 日付から決まる質問(その日は同じ質問が出る)+ ずらしオフセット
let promptOffset = 0;

function currentPrompt() {
  const seed = Number(todayStr().replaceAll("-", ""));
  return PROMPTS[(seed + promptOffset) % PROMPTS.length];
}

/* ================= 画面切り替え ================= */

const tabs = document.querySelectorAll(".tab");
tabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    tabs.forEach((t) => t.classList.remove("active"));
    tab.classList.add("active");
    document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
    document.getElementById("view-" + tab.dataset.view).classList.add("active");
    renderAll();
  });
});

function switchTo(viewName) {
  document.querySelector(`.tab[data-view="${viewName}"]`).click();
}

/* ================= エディタ ================= */

const entryDateEl = document.getElementById("entryDate");
const entryTextEl = document.getElementById("entryText");
const entryTagsEl = document.getElementById("entryTags");
const charCountEl = document.getElementById("charCount");
const saveStatusEl = document.getElementById("saveStatus");

let currentDate = todayStr();
let saveTimer = null;

function getEntry(dateStr) {
  return state.entries[dateStr] || null;
}

function loadEditor(dateStr) {
  currentDate = dateStr;
  entryDateEl.value = dateStr;
  const e = getEntry(dateStr);
  entryTextEl.value = e ? e.text : "";
  entryTagsEl.value = e && e.tags.length ? e.tags.join(", ") : "";
  updateMoodButtons(e ? e.mood : null);
  updateWeatherButtons(e ? e.weather : null);
  charCountEl.textContent = entryTextEl.value.length;
  saveStatusEl.textContent = "";
}

function collectEditor() {
  const text = entryTextEl.value;
  const tags = entryTagsEl.value
    .split(/[,、]/)
    .map((t) => t.trim())
    .filter(Boolean);
  const selMood = document.querySelector("#moodButtons button.selected");
  const selWeather = document.querySelector("#weatherButtons button.selected");
  return {
    text,
    tags,
    mood: selMood ? Number(selMood.dataset.mood) : null,
    weather: selWeather ? selWeather.dataset.weather : null,
  };
}

function scheduleSave() {
  saveStatusEl.textContent = "…";
  clearTimeout(saveTimer);
  saveTimer = setTimeout(commitSave, 500);
}

function commitSave() {
  const data = collectEditor();
  const isEmpty = !data.text.trim() && data.mood === null && data.weather === null && data.tags.length === 0;
  if (isEmpty) {
    delete state.entries[currentDate];
  } else {
    state.entries[currentDate] = { ...data, updatedAt: new Date().toISOString() };
  }
  saveState();
  saveStatusEl.textContent = "✓ 保存済み";
  renderStreak();
}

entryTextEl.addEventListener("input", () => {
  charCountEl.textContent = entryTextEl.value.length;
  scheduleSave();
});
entryTagsEl.addEventListener("input", scheduleSave);

entryDateEl.addEventListener("change", () => {
  if (!entryDateEl.value) return;
  commitSaveNow();
  loadEditor(entryDateEl.value);
  renderFlashback();
});

function commitSaveNow() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
    commitSave();
  }
}

/* --- 気分・天気ボタン --- */

function setupToggleButtons(containerId, onChange) {
  const container = document.getElementById(containerId);
  container.querySelectorAll("button").forEach((btn) => {
    btn.addEventListener("click", () => {
      const wasSelected = btn.classList.contains("selected");
      container.querySelectorAll("button").forEach((b) => b.classList.remove("selected"));
      if (!wasSelected) btn.classList.add("selected");
      onChange();
    });
  });
}

function updateMoodButtons(mood) {
  document.querySelectorAll("#moodButtons button").forEach((b) => {
    b.classList.toggle("selected", Number(b.dataset.mood) === mood);
  });
}

function updateWeatherButtons(weather) {
  document.querySelectorAll("#weatherButtons button").forEach((b) => {
    b.classList.toggle("selected", b.dataset.weather === weather);
  });
}

setupToggleButtons("moodButtons", commitSave);
setupToggleButtons("weatherButtons", commitSave);

/* --- 今日の質問 --- */

document.getElementById("anotherPrompt").addEventListener("click", () => {
  promptOffset++;
  document.getElementById("promptText").textContent = currentPrompt();
});

/* ================= あの日の自分 ================= */

function renderFlashback() {
  const list = document.getElementById("flashbackList");
  list.innerHTML = "";
  const base = currentDate;
  const lookups = [
    ["1週間前", addDays(base, -7)],
    ["1ヶ月前", addMonths(base, -1)],
    ["半年前", addMonths(base, -6)],
    ["1年前", addMonths(base, -12)],
    ["3年前", addMonths(base, -36)],
  ];
  let found = 0;
  for (const [label, dateStr] of lookups) {
    const e = getEntry(dateStr);
    if (!e || !e.text.trim()) continue;
    found++;
    const div = document.createElement("div");
    div.className = "flashback-item";
    const preview = e.text.length > 120 ? e.text.slice(0, 120) + "…" : e.text;
    div.innerHTML = `
      <div class="flashback-when">${label} — ${jpDate(dateStr)} ${moodEmoji(e.mood)}${e.weather || ""}</div>
      <div class="flashback-body"></div>`;
    div.querySelector(".flashback-body").textContent = preview;
    div.addEventListener("click", () => openDate(dateStr));
    list.appendChild(div);
  }
  if (found === 0) {
    list.innerHTML = `<div class="flashback-empty">まだ過去の日記がありません。書き続けるほど、ここが面白くなっていきます。</div>`;
  }
}

function moodEmoji(mood) {
  return { 1: "😞", 2: "😕", 3: "😐", 4: "🙂", 5: "😄" }[mood] || "";
}

function openDate(dateStr) {
  commitSaveNow();
  loadEditor(dateStr);
  switchTo("write");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

/* ================= ストリーク ================= */

function hasEntry(dateStr) {
  const e = getEntry(dateStr);
  return !!(e && (e.text.trim() || e.mood !== null));
}

function calcStreak() {
  // 今日書いていればそこから、まだなら昨日から遡って数える
  let d = hasEntry(todayStr()) ? todayStr() : addDays(todayStr(), -1);
  let streak = 0;
  while (hasEntry(d)) {
    streak++;
    d = addDays(d, -1);
  }
  return streak;
}

function calcLongestStreak() {
  const dates = Object.keys(state.entries).filter(hasEntry).sort();
  let longest = 0;
  let run = 0;
  let prev = null;
  for (const d of dates) {
    run = prev !== null && addDays(prev, 1) === d ? run + 1 : 1;
    if (run > longest) longest = run;
    prev = d;
  }
  return longest;
}

function renderStreak() {
  document.getElementById("streakCount").textContent = calcStreak();
}

/* ================= 草ヒートマップ ================= */

function renderHeatmap() {
  const heatmap = document.getElementById("heatmap");
  heatmap.innerHTML = "";

  const today = todayStr();
  // 今日を含む週の土曜まで進め、そこから53週分さかのぼる(1年前の同日を含める)
  const end = new Date(today + "T00:00:00");
  const daysToSat = 6 - end.getDay();
  const totalDays = 53 * 7;

  let col = null;
  for (let i = totalDays - 1; i >= -daysToSat; i--) {
    const d = new Date(end);
    d.setDate(d.getDate() - i);
    const ds = fmtDate(d);
    if (d.getDay() === 0 || col === null) {
      col = document.createElement("div");
      col.className = "heatmap-col";
      heatmap.appendChild(col);
    }
    const cell = document.createElement("span");
    cell.className = "cell";
    if (ds > today) {
      cell.style.visibility = "hidden";
    } else if (hasEntry(ds)) {
      const e = getEntry(ds);
      cell.classList.add("filled", "mood-" + (e.mood || 0));
      cell.title = `${jpDate(ds)} ${moodEmoji(e.mood)}\n${e.text.slice(0, 40)}`;
      cell.addEventListener("click", () => openDate(ds));
    } else {
      cell.title = jpDate(ds);
    }
    col.appendChild(cell);
  }
  // 最新の列が右端に来るようスクロール
  const wrap = document.querySelector(".heatmap-wrap");
  requestAnimationFrame(() => (wrap.scrollLeft = wrap.scrollWidth));
}

/* ================= 検索・一覧 ================= */

const searchInput = document.getElementById("searchInput");
searchInput.addEventListener("input", renderEntryList);

function renderEntryList() {
  const listEl = document.getElementById("entryList");
  listEl.innerHTML = "";
  const q = searchInput.value.trim().toLowerCase();

  const dates = Object.keys(state.entries)
    .filter((d) => {
      const e = state.entries[d];
      if (!q) return true;
      return (
        e.text.toLowerCase().includes(q) ||
        e.tags.some((t) => t.toLowerCase().includes(q)) ||
        d.includes(q)
      );
    })
    .sort()
    .reverse();

  if (dates.length === 0) {
    listEl.innerHTML = `<div class="list-empty">${q ? "見つかりませんでした。" : "まだ日記がありません。「書く」から始めましょう。"}</div>`;
    return;
  }

  for (const d of dates.slice(0, 100)) {
    const e = state.entries[d];
    const item = document.createElement("div");
    item.className = "entry-item";
    const tags = e.tags.map((t) => `<span class="tag">#${escapeHtml(t)}</span>`).join(" ");
    item.innerHTML = `
      <div class="entry-item-head">
        <span class="entry-item-date">${jpDate(d)}</span>
        <span>${moodEmoji(e.mood)}${e.weather || ""}</span>
        ${tags}
      </div>
      <div class="entry-item-preview"></div>`;
    item.querySelector(".entry-item-preview").textContent = e.text.slice(0, 80) || "(本文なし)";
    item.addEventListener("click", () => openDate(d));
    listEl.appendChild(item);
  }
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/* ================= タイムカプセル ================= */

const capsuleTextEl = document.getElementById("capsuleText");
const capsuleDateEl = document.getElementById("capsuleDate");

document.getElementById("buryCapsule").addEventListener("click", () => {
  const text = capsuleTextEl.value.trim();
  const openDate = capsuleDateEl.value;
  if (!text) return alert("手紙の本文を書いてください。");
  if (!openDate) return alert("開封日を選んでください。");
  if (openDate <= todayStr()) return alert("開封日は明日以降にしてください。");

  state.capsules.push({
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    createdDate: todayStr(),
    openDate,
    text,
    opened: false,
  });
  saveState();
  capsuleTextEl.value = "";
  capsuleDateEl.value = "";
  renderCapsules();
});

function renderCapsules() {
  const listEl = document.getElementById("capsuleList");
  listEl.innerHTML = "";

  if (state.capsules.length === 0) {
    listEl.innerHTML = `<div class="list-empty">まだカプセルはありません。未来の自分に手紙を書いてみましょう。</div>`;
    return;
  }

  const today = todayStr();
  const sorted = [...state.capsules].sort((a, b) => a.openDate.localeCompare(b.openDate));

  for (const c of sorted) {
    const div = document.createElement("div");
    const canOpen = c.openDate <= today;

    if (c.opened) {
      div.className = "capsule-item";
      div.innerHTML = `
        <div class="capsule-head">
          <span class="capsule-meta">📖 ${jpDate(c.createdDate)} の自分より(${jpDate(c.openDate)} 開封)</span>
          <button class="btn-delete">削除</button>
        </div>
        <div class="capsule-body"></div>`;
      div.querySelector(".capsule-body").textContent = c.text;
      div.querySelector(".btn-delete").addEventListener("click", () => {
        if (confirm("このカプセルを削除しますか?")) {
          state.capsules = state.capsules.filter((x) => x.id !== c.id);
          saveState();
          renderCapsules();
        }
      });
    } else if (canOpen) {
      div.className = "capsule-item ready";
      div.innerHTML = `
        <div class="capsule-head">
          <span class="capsule-meta">🎁 開封日が来ました! ${jpDate(c.createdDate)} の自分からの手紙</span>
          <button class="btn-primary">開封する</button>
        </div>`;
      div.querySelector("button").addEventListener("click", () => {
        c.opened = true;
        saveState();
        renderCapsules();
      });
    } else {
      const daysLeft = Math.ceil(
        (new Date(c.openDate + "T00:00:00") - new Date(today + "T00:00:00")) / 86400000
      );
      div.className = "capsule-item locked";
      div.innerHTML = `
        <div class="capsule-head">
          <span class="capsule-meta">🔒 ${jpDate(c.createdDate)} に埋めた手紙 — 開封まで <span class="capsule-countdown">あと${daysLeft}日</span>(${jpDate(c.openDate)})</span>
        </div>`;
    }
    listEl.appendChild(div);
  }
}

function countReadyCapsules() {
  const today = todayStr();
  return state.capsules.filter((c) => !c.opened && c.openDate <= today).length;
}

/* ================= 統計 ================= */

function renderStats() {
  const entries = Object.entries(state.entries).filter(([d]) => hasEntry(d));
  const totalDays = entries.length;
  const totalChars = entries.reduce((sum, [, e]) => sum + e.text.length, 0);
  const avgChars = totalDays ? Math.round(totalChars / totalDays) : 0;

  document.getElementById("statTiles").innerHTML = [
    [totalDays, "記録した日数"],
    [calcStreak(), "現在のストリーク"],
    [calcLongestStreak(), "最長ストリーク"],
    [totalChars.toLocaleString(), "書いた文字数"],
    [avgChars.toLocaleString(), "1日平均の文字数"],
  ]
    .map(
      ([v, label]) =>
        `<div class="stat-tile"><div class="stat-value">${v}</div><div class="stat-label">${label}</div></div>`
    )
    .join("");

  /* 気分の分布 */
  const moodCounts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const [, e] of entries) if (e.mood) moodCounts[e.mood]++;
  const maxMood = Math.max(1, ...Object.values(moodCounts));
  const moodColors = { 1: "var(--mood-1)", 2: "var(--mood-2)", 3: "var(--mood-3)", 4: "var(--mood-4)", 5: "var(--mood-5)" };
  document.getElementById("moodChart").innerHTML = [5, 4, 3, 2, 1]
    .map(
      (m) => `
      <div class="bar-row">
        <span class="bar-label">${moodEmoji(m)}</span>
        <div class="bar-track"><div class="bar-fill" style="width:${(moodCounts[m] / maxMood) * 100}%;background:${moodColors[m]}"></div></div>
        <span class="bar-count">${moodCounts[m]}日</span>
      </div>`
    )
    .join("");

  /* 月ごとの記録数 */
  const months = [];
  const now = new Date();
  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  }
  const monthCounts = months.map((m) => entries.filter(([d]) => d.startsWith(m)).length);
  const maxMonth = Math.max(1, ...monthCounts);
  document.getElementById("monthChart").innerHTML = months
    .map(
      (m, i) => `
      <div class="month-col" title="${m}: ${monthCounts[i]}日">
        <div class="month-bar" style="height:${(monthCounts[i] / maxMonth) * 100}%"></div>
        <div class="month-label">${Number(m.slice(5))}月</div>
      </div>`
    )
    .join("");

  /* タグランキング */
  const tagCounts = {};
  for (const [, e] of entries) for (const t of e.tags) tagCounts[t] = (tagCounts[t] || 0) + 1;
  const topTags = Object.entries(tagCounts).sort((a, b) => b[1] - a[1]).slice(0, 15);
  document.getElementById("tagRanking").innerHTML = topTags.length
    ? topTags.map(([t, n]) => `<span class="tag-chip">#${escapeHtml(t)} × ${n}</span>`).join("")
    : `<div class="list-empty">タグはまだ使われていません。</div>`;
}

/* ================= バックアップ ================= */

document.getElementById("exportBtn").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `kate-diary-backup-${todayStr()}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
});

document.getElementById("importFile").addEventListener("change", (ev) => {
  const file = ev.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      if (!data.entries) throw new Error("形式が違います");
      if (!confirm("現在のデータをインポート内容で置き換えます。よろしいですか?\n(不安な場合は先にエクスポートしてください)")) return;
      state = { entries: data.entries || {}, capsules: data.capsules || [] };
      saveState();
      loadEditor(todayStr());
      renderAll();
      alert("インポートしました。");
    } catch (e) {
      alert("インポートに失敗しました: " + e.message);
    }
  };
  reader.readAsText(file);
  ev.target.value = "";
});

/* ================= 全体描画 ================= */

function renderAll() {
  renderStreak();
  renderFlashback();
  renderHeatmap();
  renderEntryList();
  renderCapsules();
  renderStats();
  document.getElementById("promptText").textContent = currentPrompt();

  // 開封できるカプセルがあればタブで知らせる
  const ready = countReadyCapsules();
  const capsuleTab = document.querySelector('.tab[data-view="capsule"]');
  capsuleTab.textContent = ready > 0 ? `⏳ タイムカプセル (${ready}🎁)` : "⏳ タイムカプセル";
}

/* ================= 起動 ================= */

loadEditor(todayStr());
capsuleDateEl.min = addDays(todayStr(), 1);
renderAll();
