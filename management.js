document.addEventListener("DOMContentLoaded", () => {
  const token = sessionStorage.getItem("fitcsToken");
  const role = (sessionStorage.getItem("fitcsRole") || "").trim().toLowerCase();
  if (!token) { location.replace("index.html"); return; }
  if (!(role === "hod" || role === "hoi" || role.includes("hod") || role.includes("hoi"))) { location.replace("index.html"); return; }

  const page = document.body.dataset.page;
  const content = document.getElementById("pageContent");
  const monthInput = document.getElementById("monthFilter");
  const today = localDateString(new Date());
  const now = new Date();
  monthInput.value = now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0");
  document.getElementById("managerName").textContent = sessionStorage.getItem("fitcsName") || "";
  document.getElementById("logoutButton").addEventListener("click", logout);
  document.querySelectorAll("[data-nav]").forEach(a => { if (a.dataset.nav === page) a.classList.add("active"); });

  let dataset = null;
  let performanceMode = "month";
  let fromDate = today.slice(0, 8) + "01";
  let toDate = today;

  async function api(action, extra = {}) {
    const params = new URLSearchParams({ action, token, ...extra });
    const response = await fetch(CONFIG.API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
      body: params.toString()
    });
    return response.json();
  }

  async function load() {
    content.innerHTML = '<div class="dashboard-loading">Loading...</div>';
    try {
      const extras = { month: monthInput.value };
      if (page === "performance") {
        extras.filterMode = performanceMode;
        if (performanceMode === "custom") { extras.fromDate = fromDate; extras.toDate = toDate; }
      }
      const data = await api("adminAnalytics", extras);
      if (data.status === "unauthorized") { logout(); return; }
      if (data.status !== "success") throw new Error(data.message || "Unable to load data.");
      dataset = data;
      render();
    } catch (error) {
      content.innerHTML = '<div class="message error-message">' + esc(error.message) + '</div>';
    }
  }

  function render() {
    const summary = dataset.summary;
    const faculty = dataset.faculty || [];
    const avgText = n => n == null ? "—" : Number(n).toFixed(2);
    const kpis = '<div class="analytics-grid">' + [
      ["Total Faculty", summary.totalFaculty], ["Feedback This Month", summary.monthFeedback],
      ["Completed Faculty", summary.completed], ["Pending Faculty", summary.pending],
      ["Monthly Completion", summary.completionPercent + "%"], ["Average Rating", avgText(summary.overallAverage) + "/5"]
    ].map(x => '<div class="analytics-card"><span>' + esc(x[0]) + '</span><strong>' + esc(x[1]) + '</strong></div>').join("") + '</div>';

    if (page === "overview") {
      const positive = dataset.mostPositive, attention = dataset.needsAttention;
      content.innerHTML = kpis +
        '<div class="analytics-grid two"><section class="panel"><h2>Most Positive Faculty</h2>' + person(positive, avgText) + '</section>' +
        '<section class="panel"><h2>Needs Attention</h2>' + person(attention, avgText) + '</section></div>' +
        '<section class="panel"><h2>Monthly Completion</h2><div class="progress-track"><div style="width:' + Number(summary.completionPercent || 0) + '%"></div></div>' +
        '<p>' + summary.completed + ' of ' + summary.totalFaculty + ' faculty members have received at least one feedback in ' + esc(dataset.month) + '.</p></section>' +
        '<section class="panel"><h2>Observer-wise Feedback Submissions</h2><p class="muted">Every submitted feedback is counted, including repeated feedback for the same faculty member.</p>' +
        table(["Observer", "MIS ID", "Feedback Submissions"], (dataset.observerStats || []).map(x => [x.name, x.misid, x.feedbackCount])) + '</section>' +
        '<section class="panel"><div class="panel-heading-row"><div><h2>Daily Feedback Dashboard</h2><p class="muted">Today is selected by default. Choose any date to view that day’s observer-wise submissions.</p></div>' +
        '<label class="month-filter">Select Date <input type="date" id="dailyDate" value="' + today + '"></label></div><div id="dailyReport"><div class="dashboard-loading">Loading today’s report...</div></div></section>';
      document.getElementById("dailyDate").addEventListener("change", event => loadDaily(event.target.value));
      loadDaily(today);
    }

    if (page === "faculty") {
      content.innerHTML = kpis + table(["Faculty", "MIS ID", "Total Feedback", "This Month", "Average Rating", "Status"],
        faculty.map(x => [x.name, x.misid, x.totalFeedback, x.monthFeedback, avgText(x.averageRating), x.monthlyStatus]));
    }

    if (page === "monthly") {
      const pending = faculty.filter(x => !x.monthFeedback);
      content.innerHTML = kpis + '<section class="panel"><h2>Monthly Faculty Status</h2>' +
        table(["Faculty", "MIS ID", "Feedback Count", "Status"], faculty.map(x => [x.name, x.misid, x.monthFeedback, x.monthlyStatus])) +
        '</section><p class="muted">' + pending.length + ' faculty member(s) have not yet received feedback for ' + esc(dataset.month) + '.</p>';
    }

    if (page === "performance") {
      const ranked = faculty.filter(x => x.averageRating !== null).sort((a, b) => a.averageRating - b.averageRating);
      content.innerHTML = '<section class="panel"><div class="panel-heading-row"><div><h2>Performance Analytics</h2><p class="muted">Rating scale: 1 = Most Positive; 5 = Most Negative. Average uses Q1–Q12 and Q17 only.</p></div>' +
        '<label class="month-filter">Period <select id="performanceMode"><option value="month">Selected Month</option><option value="custom">Custom From–To</option><option value="all">All Time</option></select></label></div>' +
        '<div id="customRange" class="date-range-controls" style="display:' + (performanceMode === "custom" ? "flex" : "none") + '">' +
        '<label>From <input type="date" id="fromDate" value="' + fromDate + '"></label><label>To <input type="date" id="toDate" value="' + toDate + '"></label><button class="primary-button" id="applyRange">Apply Date Range</button></div>' +
        '<p class="muted">Showing: ' + esc(dataset.filterLabel || dataset.month) + '</p>' +
        table(["Rank", "Faculty", "MIS ID", "Average Rating", "Scored Feedback Count", "Total Feedback in Period"],
          ranked.map((x, i) => [i + 1, x.name, x.misid, avgText(x.averageRating), x.scoredFeedbackCount, x.selectedFeedback])) + '</section>';
      const modeSelect = document.getElementById("performanceMode");
      modeSelect.value = performanceMode;
      modeSelect.addEventListener("change", () => {
        performanceMode = modeSelect.value;
        if (performanceMode === "custom") {
          document.getElementById("customRange").style.display = "flex";
        } else load();
      });
      const apply = document.getElementById("applyRange");
      if (apply) apply.addEventListener("click", () => {
        fromDate = document.getElementById("fromDate").value;
        toDate = document.getElementById("toDate").value;
        if (!fromDate || !toDate || fromDate > toDate) { alert("Please select a valid From and To date."); return; }
        load();
      });
    }

    if (page === "reports") {
      content.innerHTML = kpis + '<section class="panel"><h2>Export Reports</h2><p>Download faculty summary and feedback register for ' + esc(dataset.month) + '.</p>' +
        '<button class="primary-button" id="exportFaculty">Export Faculty Summary CSV</button> <button class="primary-button secondary" id="exportFeedback">Export Feedback Register CSV</button></section>';
      document.getElementById("exportFaculty").onclick = () => csv("faculty-summary-" + dataset.month + ".csv", ["MIS ID", "Faculty", "Total Feedback", "Month Feedback", "Average Rating", "Monthly Status"], faculty.map(x => [x.misid, x.name, x.totalFeedback, x.monthFeedback, x.averageRating, x.monthlyStatus]));
      document.getElementById("exportFeedback").onclick = () => csv("feedback-register-" + dataset.month + ".csv", ["Feedback ID", "Faculty", "MIS ID", "Observer", "Observer MIS ID", "Date", "Average Rating"], (dataset.feedback || []).filter(x => x.month === dataset.month).map(x => [x.feedbackId, x.facultyName, x.facultyMisId, x.observerName, x.observerMisId, x.date, x.averageRating]));
    }

    if (page === "reminders") {
      const observers = dataset.observerStats || [];
      content.innerHTML = '<section class="panel"><h2>Observer Reminders</h2><p class="muted">Reminders are sent only to accounts whose role is exactly “Faculty + Observer”. Regular faculty accounts will not receive these reminders. The count includes every feedback submission.</p>' +
        table(["Observer", "MIS ID", "Feedback Submitted This Month", "Email", "Action"], observers.map(x => '<tr><td>' + esc(x.name) + '</td><td>' + esc(x.misid) + '</td><td>' + esc(x.feedbackCount) + '</td><td>' + esc(x.email || "Email not available") + '</td><td><button class="small-button" data-remind="' + esc(x.misid) + '" ' + (x.email ? "" : "disabled") + '>Send Reminder</button></td></tr>'), true) +
        '<button class="primary-button" id="sendAllReminders">Send Reminder to All Faculty + Observer</button><p id="reminderMessage" class="muted" aria-live="polite"></p></section>';
      content.querySelectorAll("[data-remind]").forEach(button => button.addEventListener("click", () => sendReminder(button.dataset.remind, button)));
      document.getElementById("sendAllReminders").addEventListener("click", () => sendReminder("", document.getElementById("sendAllReminders")));
    }
  }

  async function loadDaily(date) {
    const target = document.getElementById("dailyReport");
    if (!target) return;
    target.innerHTML = '<div class="dashboard-loading">Loading selected date...</div>';
    try {
      const result = await api("dailyFeedback", { date });
      if (result.status === "unauthorized") { logout(); return; }
      if (result.status !== "success") throw new Error(result.message || "Unable to load daily feedback.");
      target.innerHTML = '<div class="analytics-grid two"><div class="analytics-card"><span>Total Feedback Submissions</span><strong>' + result.totalFeedback + '</strong></div><div class="analytics-card"><span>Observers with Submissions</span><strong>' + result.activeObservers + '</strong></div></div>' +
        table(["Observer Name", "MIS ID", "Feedback Submissions"], (result.observers || []).map(x => [x.name, x.misid, x.feedbackCount]));
    } catch (error) {
      target.innerHTML = '<div class="message error-message">' + esc(error.message) + '</div>';
    }
  }

  async function sendReminder(observerMisid, button) {
    const bulk = !observerMisid;
    const prompt = bulk ? "Send reminders to all Faculty + Observer accounts?" : "Send a reminder to this observer?";
    if (!confirm(prompt)) return;
    const oldText = button.textContent;
    button.disabled = true; button.textContent = "Sending...";
    const message = document.getElementById("reminderMessage");
    try {
      const result = await api("sendObserverReminders", { month: monthInput.value, observerMisid });
      if (result.status !== "success") throw new Error(result.message || "Reminder could not be sent.");
      message.textContent = result.message;
    } catch (error) { message.textContent = error.message; }
    finally { button.disabled = false; button.textContent = oldText; }
  }

  function person(item, formatter) {
    return item ? '<div class="person-card"><strong>' + esc(item.name) + '</strong><span>' + esc(item.misid) + '</span><b>' + formatter(item.averageRating) + ' / 5</b><small>' + item.scoredFeedbackCount + ' scored feedback(s)</small></div>' : '<p class="muted">No rating data available for this period.</p>';
  }

  function table(headers, rows, rawRows = false) {
    let body;
    if (rawRows) body = rows.length ? rows.join("") : '<tr><td colspan="' + headers.length + '">No observer accounts found.</td></tr>';
    else body = rows.length ? rows.map(row => '<tr>' + row.map(value => '<td>' + esc(value == null ? "—" : String(value)) + '</td>').join("") + '</tr>').join("") : '<tr><td colspan="' + headers.length + '">No records found.</td></tr>';
    return '<div class="table-wrap"><table><thead><tr>' + headers.map(x => '<th>' + esc(x) + '</th>').join("") + '</tr></thead><tbody>' + body + '</tbody></table></div>';
  }

  function csv(name, headers, rows) {
    const data = [headers, ...rows].map(row => row.map(value => '"' + String(value ?? "").replace(/"/g, '""') + '"').join(",")).join("\r\n");
    const anchor = document.createElement("a");
    anchor.href = URL.createObjectURL(new Blob(["\uFEFF" + data], { type: "text/csv;charset=utf-8" }));
    anchor.download = name; anchor.click(); URL.revokeObjectURL(anchor.href);
  }
  function localDateString(date) { const y = date.getFullYear(), m = String(date.getMonth() + 1).padStart(2, "0"), d = String(date.getDate()).padStart(2, "0"); return y + "-" + m + "-" + d; }
  function esc(value) { return String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
  function logout() { sessionStorage.clear(); location.replace("index.html"); }

  monthInput.addEventListener("change", load);
  load();
});
