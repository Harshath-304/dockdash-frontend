const API_BASE = "https://dockdash-backend.onrender.com";

const users = [
  { label: "Admin", username: "admin", password: "admin123" },
  { label: "Manager", username: "manager", password: "manager123" },
  { label: "Operative", username: "operative", password: "operative123" },
  { label: "Carrier", username: "SKA LOGISTICS", password: "ska123" }
];

const state = {
  session: JSON.parse(localStorage.getItem("dockdashSession") || "null"),
  activeTab: "dashboard",
  stats: null,
  bays: [],
  shipments: [],
  appointments: [],
  carriers: [],
  logs: [],
  selectedAppointmentId: "",
  notice: null,
  loading: false
};

const app = document.getElementById("app");

function saveSession(session) {
  state.session = session;
  if (session) {
    localStorage.setItem("dockdashSession", JSON.stringify(session));
  } else {
    localStorage.removeItem("dockdashSession");
  }
}

async function api(path, options = {}) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (state.session?.token) {
    headers.Authorization = `Bearer ${state.session.token}`;
  }

  const response = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const contentType = response.headers.get("content-type") || "";
  const body = contentType.includes("application/json") ? await response.json() : await response.text();

  if (!response.ok) {
    const message = typeof body === "string" ? body : body.message || body.error || "Request failed";
    throw new Error(message);
  }
  return body;
}

function setNotice(type, message) {
  state.notice = { type, message };
  render();
}

function hasRole(...roles) {
  return roles.includes(state.session?.role);
}

function formatDate(value) {
  if (!value) return "-";
  return new Date(value).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

function moneyWeight(value) {
  return value === null || value === undefined ? "-" : `${Number(value).toLocaleString()} kg`;
}

function pill(text, extra = "") {
  return `<span class="pill ${text} ${extra}">${String(text).replaceAll("_", " ")}</span>`;
}

function viewLogin() {
  app.innerHTML = `
    <div class="login">
      <section class="login-panel card">
        <div class="login-visual">
          <h1>DockDash</h1>
          <p>Coordinate shipments, loading bays, appointments, and dock activity from one connected operations screen.</p>
        </div>
        <form class="login-form" id="loginForm">
          <div>
            <h2>Sign in</h2>
            <p class="helper">Backend: ${API_BASE}</p>
          </div>
          ${state.notice ? `<div class="notice ${state.notice.type}">${state.notice.message}</div>` : ""}
          <label>Username
            <input name="username" autocomplete="username" required value="admin" />
          </label>
          <label>Password
            <input name="password" type="password" autocomplete="current-password" required value="admin123" />
          </label>
          <button class="btn primary" type="submit">Sign in</button>
          <div class="quick-users">
            ${users.map((user) => `<button class="btn" type="button" data-user="${user.username}">${user.label}</button>`).join("")}
          </div>
        </form>
      </section>
    </div>
  `;

  document.getElementById("loginForm").addEventListener("submit", login);
  document.querySelectorAll("[data-user]").forEach((button) => {
    button.addEventListener("click", () => {
      const user = users.find((item) => item.username === button.dataset.user);
      document.querySelector("[name='username']").value = user.username;
      document.querySelector("[name='password']").value = user.password;
    });
  });
}

async function login(event) {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  try {
    const session = await api("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        username: form.get("username"),
        password: form.get("password")
      })
    });
    saveSession(session);
    state.notice = null;
    await loadData();
  } catch (error) {
    setNotice("error", `Login failed: ${error.message}`);
  }
}

async function loadData() {
  if (!state.session) {
    render();
    return;
  }
  state.loading = true;
  render();
  try {
    const [bays, shipments, appointments, carriers, stats] = await Promise.all([
      api("/api/bays"),
      api("/api/shipments"),
      api("/api/appointments"),
      api("/api/users/carriers"),
      hasRole("LOGISTICS_COORDINATOR", "DOCK_MANAGER", "WAREHOUSE_OPERATIVE")
        ? api("/api/analytics/dashboard")
        : Promise.resolve(null)
    ]);
    Object.assign(state, { bays, shipments, appointments, carriers, stats, loading: false });
    if (!state.selectedAppointmentId && appointments[0]) {
      state.selectedAppointmentId = String(appointments[0].id);
    }
    render();
  } catch (error) {
    state.loading = false;
    if (error.message.includes("403") || error.message.includes("401")) {
      saveSession(null);
      state.notice = { type: "error", message: "Your session expired. Please sign in again." };
    } else {
      state.notice = { type: "error", message: error.message };
    }
    render();
  }
}

function shell(content) {
  const tabs = [
    ["dashboard", "Dashboard"],
    ["bays", "Bays"],
    ["shipments", "Shipments"],
    ["appointments", "Appointments"],
    ["activity", "Activity"]
  ];

  app.innerHTML = `
    <div class="shell">
      <header class="topbar">
        <div class="brand">
          <div class="brand-mark">DD</div>
          <div><h1>DockDash</h1><span>Loading dock operations</span></div>
        </div>
        <nav class="tabs">
          ${tabs.map(([id, label]) => `<button class="tab ${state.activeTab === id ? "active" : ""}" data-tab="${id}">${label}</button>`).join("")}
        </nav>
        <div class="userbar">
          <div><strong>${state.session.username}</strong><span>${state.session.role.replaceAll("_", " ")}</span></div>
          <button class="btn danger" id="logoutBtn">Logout</button>
        </div>
      </header>
      <section class="content">
        ${state.notice ? `<div class="notice ${state.notice.type}">${state.notice.message}</div>` : ""}
        ${state.loading ? `<div class="notice success">Refreshing dock data...</div>` : ""}
        ${content}
      </section>
    </div>
  `;

  document.querySelectorAll("[data-tab]").forEach((button) => {
    button.addEventListener("click", () => {
      state.activeTab = button.dataset.tab;
      state.notice = null;
      render();
    });
  });
  document.getElementById("logoutBtn").addEventListener("click", () => {
    saveSession(null);
    state.notice = null;
    render();
  });
}

function dashboardView() {
  const stats = state.stats || {
    totalAppointments: state.appointments.length,
    activeLoadings: state.appointments.filter((item) => ["CHECKED_IN", "LOADING"].includes(item.status)).length,
    pendingLogs: state.logs.filter((item) => !item.approved).length,
    availableBays: state.bays.filter((item) => item.status === "AVAILABLE").length
  };

  return `
    <div class="page-head">
      <div>
        <h2>Operations dashboard</h2>
        <p>Live view of appointments, bay availability, and freight readiness.</p>
      </div>
      <button class="btn" id="refreshBtn">Refresh</button>
    </div>
    <div class="grid stats">
      ${stat("Total appointments", stats.totalAppointments)}
      ${stat("Active loadings", stats.activeLoadings)}
      ${stat("Pending logs", stats.pendingLogs)}
      ${stat("Available bays", stats.availableBays)}
    </div>
    <div class="grid two" style="margin-top:16px">
      <section class="card section">
        <div class="section-head"><h3>Today and upcoming</h3></div>
        ${appointmentsTable(state.appointments.slice(0, 6), true)}
      </section>
      <section class="card section">
        <div class="section-head"><h3>Bay status</h3></div>
        ${baysTable(state.bays.slice(0, 6), false)}
      </section>
    </div>
  `;
}

function stat(label, value) {
  return `<section class="card stat"><span>${label}</span><strong>${value ?? 0}</strong></section>`;
}

function baysView() {
  return `
    <div class="page-head">
      <div><h2>Loading bays</h2><p>Manage capacity, bay state, and maintenance.</p></div>
      <button class="btn" id="refreshBtn">Refresh</button>
    </div>
    <div class="grid two">
      <section class="card section">${baysTable(state.bays, true)}</section>
      <section class="card section">
        <div class="section-head"><h3>Create bay</h3></div>
        ${hasRole("LOGISTICS_COORDINATOR") ? bayForm() : `<p class="muted">Only logistics coordinators can create bays.</p>`}
      </section>
    </div>
  `;
}

function bayForm() {
  return `
    <form class="form-grid" id="bayForm">
      <label>Bay number<input name="bayNumber" required placeholder="BAY-102" /></label>
      <label>Bay type
        <select name="bayType"><option>INBOUND</option><option>OUTBOUND</option><option>COLD_STORAGE</option></select>
      </label>
      <label>Status
        <select name="status"><option>AVAILABLE</option><option>RESERVED</option><option>OCCUPIED</option><option>MAINTENANCE</option></select>
      </label>
      <label>Max weight capacity<input name="maxWeightCapacity" type="number" min="0" step="1" required placeholder="10000" /></label>
      <button class="btn primary" type="submit">Create bay</button>
    </form>
  `;
}

function baysTable(rows, editable) {
  if (!rows.length) return `<div class="empty">No bays found.</div>`;
  return `
    <div class="table-wrap">
      <table>
        <thead><tr><th>Bay</th><th>Type</th><th>Status</th><th>Weight</th>${editable ? "<th>Actions</th>" : ""}</tr></thead>
        <tbody>
          ${rows.map((bay) => `
            <tr>
              <td><strong>${bay.bayNumber}</strong></td>
              <td>${bay.bayType.replaceAll("_", " ")}</td>
              <td>${pill(bay.status)}</td>
              <td>${moneyWeight(bay.currentWeight)} / ${moneyWeight(bay.maxWeightCapacity)}</td>
              ${editable ? `<td><div class="actions">
                <button class="btn" data-maintenance="${bay.id}" data-status="AVAILABLE">Open</button>
                <button class="btn" data-maintenance="${bay.id}" data-status="MAINTENANCE">Maintenance</button>
              </div></td>` : ""}
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function shipmentsView() {
  return `
    <div class="page-head">
      <div><h2>Shipments</h2><p>Register and review freight waiting for appointments.</p></div>
      <button class="btn" id="refreshBtn">Refresh</button>
    </div>
    <div class="grid two">
      <section class="card section">${shipmentsTable(state.shipments)}</section>
      <section class="card section">
        <div class="section-head"><h3>Create shipment</h3></div>
        ${hasRole("LOGISTICS_COORDINATOR") ? shipmentForm() : `<p class="muted">Only logistics coordinators can create shipments.</p>`}
      </section>
    </div>
  `;
}

function shipmentForm() {
  return `
    <form class="form-grid" id="shipmentForm">
      <label>Shipment number<input name="shipmentNumber" required placeholder="SHIP-1002" /></label>
      <label>Carrier
        <input name="carrierName" list="carrierList" required placeholder="SKA LOGISTICS" />
        <datalist id="carrierList">${state.carriers.map((carrier) => `<option value="${carrier}"></option>`).join("")}</datalist>
      </label>
      <label>Total units<input name="totalUnits" type="number" min="1" required placeholder="25" /></label>
      <label>Estimated weight<input name="estimatedWeight" type="number" min="0" step="1" required placeholder="2500" /></label>
      <label>Priority
        <select name="priority"><option>STANDARD</option><option>EXPEDITED</option><option>CRITICAL</option></select>
      </label>
      <label><span>Hazardous material</span><select name="hazardousMaterial"><option value="false">No</option><option value="true">Yes</option></select></label>
      <button class="btn primary" type="submit">Create shipment</button>
    </form>
  `;
}

function shipmentsTable(rows) {
  if (!rows.length) return `<div class="empty">No shipments found.</div>`;
  return `
    <div class="table-wrap">
      <table>
        <thead><tr><th>Shipment</th><th>Carrier</th><th>Units</th><th>Weight</th><th>Priority</th><th>Hazmat</th></tr></thead>
        <tbody>
          ${rows.map((shipment) => `
            <tr>
              <td><strong>${shipment.shipmentNumber}</strong></td>
              <td>${shipment.carrierName}</td>
              <td>${shipment.totalUnits}</td>
              <td>${moneyWeight(shipment.estimatedWeight)}</td>
              <td>${pill(shipment.priority)}</td>
              <td>${shipment.hazardousMaterial ? "Yes" : "No"}</td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function appointmentsView() {
  return `
    <div class="page-head">
      <div><h2>Appointments</h2><p>Schedule arrivals and move trucks through the dock.</p></div>
      <button class="btn" id="refreshBtn">Refresh</button>
    </div>
    <div class="grid two">
      <section class="card section">${appointmentsTable(state.appointments, true)}</section>
      <section class="card section">
        <div class="section-head"><h3>Book appointment</h3></div>
        ${hasRole("LOGISTICS_COORDINATOR") ? appointmentForm() : `<p class="muted">Only logistics coordinators can book appointments.</p>`}
      </section>
    </div>
  `;
}

function appointmentForm() {
  return `
    <form class="form-grid" id="appointmentForm">
      <label>Shipment
        <select name="shipmentId" required>${state.shipments.map((item) => `<option value="${item.id}">${item.shipmentNumber} - ${item.carrierName}</option>`).join("")}</select>
      </label>
      <label>Bay
        <select name="bayId" required>${state.bays.map((item) => `<option value="${item.id}">${item.bayNumber} - ${item.status}</option>`).join("")}</select>
      </label>
      <label>Start<input name="scheduledStart" type="datetime-local" required /></label>
      <label>End<input name="scheduledEnd" type="datetime-local" required /></label>
      <button class="btn primary" type="submit">Book appointment</button>
    </form>
  `;
}

function appointmentsTable(rows, actions) {
  if (!rows.length) return `<div class="empty">No appointments found.</div>`;
  return `
    <div class="table-wrap">
      <table>
        <thead><tr><th>ID</th><th>Shipment</th><th>Bay</th><th>Window</th><th>Status</th>${actions ? "<th>Actions</th>" : ""}</tr></thead>
        <tbody>
          ${rows.map((appointment) => `
            <tr>
              <td>#${appointment.id}</td>
              <td><strong>${appointment.shipment?.shipmentNumber || "-"}</strong><br><span class="muted">${appointment.shipment?.carrierName || ""}</span></td>
              <td>${appointment.bay?.bayNumber || "-"}</td>
              <td>${formatDate(appointment.scheduledStart)}<br><span class="muted">${formatDate(appointment.scheduledEnd)}</span></td>
              <td>${pill(appointment.status)}</td>
              ${actions ? `<td><div class="actions">
                <button class="btn" data-checkin="${appointment.id}" ${hasRole("DOCK_MANAGER", "CARRIER_PARTNER") ? "" : "disabled"}>Check in</button>
                <button class="btn" data-complete="${appointment.id}" ${hasRole("DOCK_MANAGER", "WAREHOUSE_OPERATIVE") ? "" : "disabled"}>Complete</button>
              </div></td>` : ""}
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function activityView() {
  const appointmentOptions = state.appointments.map((item) => `<option value="${item.id}" ${String(item.id) === state.selectedAppointmentId ? "selected" : ""}>#${item.id} ${item.shipment?.shipmentNumber || ""}</option>`).join("");
  return `
    <div class="page-head">
      <div><h2>Dock activity</h2><p>Record activity notes and approve loading records.</p></div>
      <button class="btn" id="refreshBtn">Refresh</button>
    </div>
    <div class="grid two">
      <section class="card section">
        <div class="section-head">
          <h3>Activity logs</h3>
          <select id="activityAppointment">${appointmentOptions}</select>
        </div>
        ${logsTable(state.logs)}
      </section>
      <section class="card section">
        <div class="section-head"><h3>New activity</h3></div>
        ${hasRole("DOCK_MANAGER", "WAREHOUSE_OPERATIVE") ? activityForm() : `<p class="muted">Only managers and warehouse operatives can log activity.</p>`}
      </section>
    </div>
  `;
}

function activityForm() {
  return `
    <form class="form-grid" id="activityForm">
      <label>Appointment
        <select name="appointmentId" required>${state.appointments.map((item) => `<option value="${item.id}" ${String(item.id) === state.selectedAppointmentId ? "selected" : ""}>#${item.id} ${item.shipment?.shipmentNumber || ""}</option>`).join("")}</select>
      </label>
      <label>Activity type<input name="activityType" required placeholder="LOADING_STARTED" /></label>
      <label>Notes<textarea name="notes" required placeholder="Pallet count, dock condition, exception notes"></textarea></label>
      <button class="btn primary" type="submit">Log activity</button>
    </form>
  `;
}

function logsTable(rows) {
  if (!rows.length) return `<div class="empty">No logs for the selected appointment.</div>`;
  return `
    <div class="table-wrap">
      <table>
        <thead><tr><th>Type</th><th>By</th><th>Time</th><th>Status</th><th>Notes</th><th>Actions</th></tr></thead>
        <tbody>
          ${rows.map((log) => `
            <tr>
              <td><strong>${log.activityType}</strong></td>
              <td>${log.performedBy?.username || "-"}</td>
              <td>${formatDate(log.timestamp)}</td>
              <td>${pill(log.approved ? "APPROVED" : "PENDING", log.approved ? "approved" : "pending")}</td>
              <td>${log.notes || "-"}</td>
              <td><button class="btn" data-approve="${log.id}" ${hasRole("DOCK_MANAGER", "LOGISTICS_COORDINATOR") && !log.approved ? "" : "disabled"}>Approve</button></td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function bindPageEvents() {
  document.getElementById("refreshBtn")?.addEventListener("click", loadData);
  document.getElementById("bayForm")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    data.maxWeightCapacity = Number(data.maxWeightCapacity);
    await submitAction(() => api("/api/bays", { method: "POST", body: JSON.stringify(data) }), "Bay created.");
  });
  document.getElementById("shipmentForm")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    data.totalUnits = Number(data.totalUnits);
    data.estimatedWeight = Number(data.estimatedWeight);
    data.hazardousMaterial = data.hazardousMaterial === "true";
    await submitAction(() => api("/api/shipments", { method: "POST", body: JSON.stringify(data) }), "Shipment created.");
  });
  document.getElementById("appointmentForm")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    data.shipmentId = Number(data.shipmentId);
    data.bayId = Number(data.bayId);
    await submitAction(() => api("/api/appointments/book", { method: "POST", body: JSON.stringify(data) }), "Appointment booked.");
  });
  document.getElementById("activityForm")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    data.appointmentId = Number(data.appointmentId);
    state.selectedAppointmentId = String(data.appointmentId);
    await submitAction(() => api("/api/activities", { method: "POST", body: JSON.stringify(data) }), "Activity logged.");
    await loadLogs();
  });
  document.getElementById("activityAppointment")?.addEventListener("change", async (event) => {
    state.selectedAppointmentId = event.target.value;
    await loadLogs();
  });
  document.querySelectorAll("[data-maintenance]").forEach((button) => {
    button.addEventListener("click", () => submitAction(
      () => api(`/api/bays/${button.dataset.maintenance}/maintenance?status=${button.dataset.status}`, { method: "PUT" }),
      "Bay status updated."
    ));
  });
  document.querySelectorAll("[data-checkin]").forEach((button) => {
    button.addEventListener("click", () => submitAction(
      () => api(`/api/appointments/${button.dataset.checkin}/check-in`, { method: "PUT" }),
      "Appointment checked in."
    ));
  });
  document.querySelectorAll("[data-complete]").forEach((button) => {
    button.addEventListener("click", () => submitAction(
      () => api(`/api/appointments/${button.dataset.complete}/complete`, { method: "PUT" }),
      "Appointment completed."
    ));
  });
  document.querySelectorAll("[data-approve]").forEach((button) => {
    button.addEventListener("click", () => submitAction(
      () => api(`/api/activities/${button.dataset.approve}/approve`, { method: "PUT" }),
      "Activity approved.",
      loadLogs
    ));
  });
}

async function submitAction(action, success, after = loadData) {
  try {
    await action();
    state.notice = { type: "success", message: success };
    await after();
  } catch (error) {
    setNotice("error", error.message);
  }
}

async function loadLogs() {
  if (!state.selectedAppointmentId) {
    state.logs = [];
    render();
    return;
  }
  try {
    state.logs = await api(`/api/activities/appointment/${state.selectedAppointmentId}`);
    render();
  } catch (error) {
    setNotice("error", error.message);
  }
}

function render() {
  if (!state.session) {
    viewLogin();
    return;
  }

  const views = {
    dashboard: dashboardView,
    bays: baysView,
    shipments: shipmentsView,
    appointments: appointmentsView,
    activity: activityView
  };
  shell(views[state.activeTab]());
  bindPageEvents();
}

render();
if (state.session) {
  loadData().then(() => {
    if (state.selectedAppointmentId) loadLogs();
  });
}
