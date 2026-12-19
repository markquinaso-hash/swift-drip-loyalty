(() => {
  const cfg = window.SWIFT_DRIP_CONFIG || {};
  const ready = cfg.supabaseUrl && !cfg.supabaseUrl.includes("YOUR-PROJECT") && cfg.supabaseAnonKey && !cfg.supabaseAnonKey.includes("YOUR_");
  const db = ready ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey) : null;
  const $ = id => document.getElementById(id);
  let scanner = null, scannedToken = null, profile = null;

  function message(id, msg, error=false) { $(id).textContent = msg; $(id).className = "status " + (error ? "error" : ""); }
  function tokenFromScan(value) {
    try {
      const u = new URL(value);
      return u.hash.slice(1) || null;
    } catch (_) { return value.trim().length > 20 ? value.trim() : null; }
  }

  async function checkSession() {
    if (!db) { message("global-status", "Configure Supabase in assets/config.js first.", true); return; }
    const { data: { session } } = await db.auth.getSession();
    if (!session) return;
    const { data, error } = await db.from("staff_profiles").select("display_name,role,branch_id,branches(name)").eq("user_id", session.user.id).single();
    if (error) { message("global-status", "Your account is not assigned to a branch. Ask the owner to configure your staff profile.", true); await db.auth.signOut(); return; }
    profile = data;
    $("login-panel").classList.add("hidden");
    $("staff-panel").classList.remove("hidden");
    message("scan-status", `Signed in as ${profile.display_name || session.user.email} · ${profile.branches?.name || "Assigned branch"}`);
  }

  $("login-form").addEventListener("submit", async e => {
    e.preventDefault();
    if (!db) return message("global-status", "Configure Supabase first.", true);
    const { error } = await db.auth.signInWithPassword({ email: $("email").value, password: $("password").value });
    if (error) return message("global-status", error.message, true);
    await checkSession();
  });

  $("logout").addEventListener("click", async () => { await stopScanner(); await db.auth.signOut(); location.reload(); });

  async function onScan(decodedText) {
    await stopScanner();
    scannedToken = tokenFromScan(decodedText);
    if (!scannedToken) return message("scan-status", "That QR code doesn't look like a Swift Drip loyalty card.", true);
    message("scan-status", "Verifying customer card…");
    const { data, error } = await db.rpc("staff_lookup_card", { p_token: scannedToken });
    if (error) return message("scan-status", error.message, true);
    $("customer-result").classList.remove("hidden");
    $("result-id").textContent = data.customer_code;
    $("result-stamps").textContent = `${data.stamp_count} / ${data.stamps_required}`;
    $("receipt-ref").value = "";
    $("issue-stamp").classList.toggle("hidden", data.stamp_count >= data.stamps_required);
    $("redeem-reward").classList.toggle("hidden", data.stamp_count < data.stamps_required);
    message("scan-status", "Customer verified. Check the purchase before issuing a stamp or redeeming a reward.");
  }

  $("start-scan").addEventListener("click", async () => {
    try {
      scanner = new Html5Qrcode("reader");
      await scanner.start({ facingMode: "environment" }, { fps: 10, qrbox: { width: 230, height: 230 } }, onScan, () => {});
      $("start-scan").disabled = true; $("stop-scan").disabled = false;
      message("scan-status", "Camera active. Point it at the customer's QR code.");
    } catch (e) { message("scan-status", "Camera could not start. Use HTTPS and allow camera access. " + e, true); }
  });
  async function stopScanner() {
    if (scanner && scanner.isScanning) { try { await scanner.stop(); } catch (_) {} }
    if (scanner) { try { scanner.clear(); } catch (_) {} }
    scanner = null; $("start-scan").disabled = false; $("stop-scan").disabled = true;
  }
  $("stop-scan").addEventListener("click", stopScanner);

  $("issue-stamp").addEventListener("click", async () => {
    const receipt = $("receipt-ref").value.trim();
    if (!scannedToken || !receipt) return message("scan-status", "Scan a customer and enter the receipt/order reference.", true);
    $("issue-stamp").disabled = true;
    const { data, error } = await db.rpc("staff_issue_stamp", { p_token: scannedToken, p_receipt_reference: receipt });
    $("issue-stamp").disabled = false;
    if (error) return message("scan-status", error.message, true);
    $("result-stamps").textContent = `${data.stamp_count} / ${data.stamps_required}`;
    message("scan-status", data.reward_available ? "Stamp added! Customer has a reward available." : "Stamp successfully added.");
    scannedToken = null;
    $("customer-result").classList.add("hidden");
  });

  $("redeem-reward").addEventListener("click", async () => {
    const receipt = $("receipt-ref").value.trim();
    if (!scannedToken || !receipt) return message("scan-status", "Scan a customer and enter the redemption receipt/order reference.", true);
    if (!confirm("Confirm that one free medium drink is being given to this customer?")) return;
    $("redeem-reward").disabled = true;
    const { data, error } = await db.rpc("staff_redeem_reward", { p_token: scannedToken, p_receipt_reference: receipt });
    $("redeem-reward").disabled = false;
    if (error) return message("scan-status", error.message, true);
    message("scan-status", `Reward redeemed. Remaining stamps: ${data.stamp_count} / ${data.stamps_required}.`);
    scannedToken = null;
    $("customer-result").classList.add("hidden");
  });

  checkSession();
})();
