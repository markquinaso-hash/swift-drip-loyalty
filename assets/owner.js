(() => {
  const cfg = window.SWIFT_DRIP_CONFIG || {};
  const ready = cfg.supabaseUrl && !cfg.supabaseUrl.includes("YOUR-PROJECT") && cfg.supabaseAnonKey && !cfg.supabaseAnonKey.includes("YOUR_");
  const db = ready ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey) : null;
  const $ = id => document.getElementById(id);
  function status(msg, error=false) { $("owner-status").textContent = msg; $("owner-status").className = "status " + (error ? "error" : ""); }

  $("owner-login-form").addEventListener("submit", async e => {
    e.preventDefault();
    if (!db) return status("Configure Supabase in assets/config.js first.", true);
    const { error } = await db.auth.signInWithPassword({ email: $("owner-email").value, password: $("owner-password").value });
    if (error) return status(error.message, true);
    await loadDashboard();
  });
  $("owner-logout").addEventListener("click", async () => { await db.auth.signOut(); location.reload(); });
  $("refresh").addEventListener("click", loadDashboard);

  async function loadDashboard() {
    const { data, error } = await db.rpc("owner_loyalty_overview");
    if (error) return status(error.message, true);
    $("owner-login").classList.add("hidden");
    $("dashboard").classList.remove("hidden");
    $("customers-total").textContent = data.customers;
    $("stamps-total").textContent = data.stamps;
    $("rewards-total").textContent = data.redemptions;
    $("branches-total").textContent = data.branches;
    $("activity").innerHTML = data.recent.length ? data.recent.map(item =>
      `<div class="activity-item"><div><strong>${escapeHtml(item.action)}</strong><div class="tiny muted">${escapeHtml(item.customer_code)} · ${escapeHtml(item.branch_name || "Branch")}</div></div><time>${new Date(item.created_at).toLocaleString()}</time></div>`
    ).join("") : '<p class="muted">No loyalty activity yet.</p>';
    status("Dashboard updated.");
  }
  function escapeHtml(s) { return String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
  async function check() {
    if (!db) return status("Configure Supabase in assets/config.js first.", true);
    const { data: { session } } = await db.auth.getSession();
    if (session) await loadDashboard();
  }
  check();
})();
