(() => {
  const cfg = window.SWIFT_DRIP_CONFIG || {};
  const status = document.getElementById("status");
  const setStatus = (msg, error=false) => { status.textContent = msg; status.className = "status " + (error ? "error" : ""); };
  const configured = cfg.supabaseUrl && !cfg.supabaseUrl.includes("YOUR-PROJECT") && cfg.supabaseAnonKey && !cfg.supabaseAnonKey.includes("YOUR_");
  const client = configured ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey) : null;
  let token = location.hash.slice(1) || localStorage.getItem("swift_drip_card_token");
  let card = null;

  async function initialize() {
    if (!client) { setStatus("Setup required: add your Supabase URL and anon key in assets/config.js.", true); return; }
    try {
      if (token) {
        const { data, error } = await client.rpc("get_loyalty_card", { p_token: token });
        if (error) throw error;
        card = data;
        localStorage.setItem("swift_drip_card_token", token);
      } else {
        const { data, error } = await client.rpc("create_loyalty_card");
        if (error) throw error;
        token = data.card_token;
        card = data.card;
        localStorage.setItem("swift_drip_card_token", token);
        history.replaceState(null, "", location.pathname + location.search + "#" + token);
      }
      render();
    } catch (e) { setStatus(e.message || "Unable to load your loyalty card.", true); }
  }

  function render() {
    const count = Number(card.stamp_count || 0);
    const target = Number(card.stamps_required || 10);
    document.getElementById("stamp-grid").innerHTML = Array.from({length:target}, (_,i) =>
      `<div class="stamp ${i<count ? "earned" : ""}">${i<count ? "☕" : "·"}</div>`).join("");
    document.getElementById("stamp-count").textContent = `${count} / ${target} stamps`;
    document.getElementById("stamp-message").textContent = count >= target ? "Reward available!" : `${target-count} more to go`;
    document.getElementById("progress").style.width = `${Math.min(100, count/target*100)}%`;
    document.getElementById("reward-note").textContent = count >= target
      ? "You have a free medium drink ready. Ask a barista to redeem it."
      : `Collect ${target} stamps to earn one free medium drink.`;
    document.getElementById("customer-id").textContent = card.customer_code;
    const qrBox = document.getElementById("customer-qr");
    qrBox.innerHTML = "";
    const cardUrl = location.origin + location.pathname + location.search + "#" + token;
    new QRCode(qrBox, { text: cardUrl, width: 210, height: 210, correctLevel: QRCode.CorrectLevel.M });
    setStatus("Your card is ready. Show your QR code to staff after a qualifying purchase.");
  }

  document.getElementById("save-link").addEventListener("click", async () => {
    const url = location.origin + location.pathname + location.search + "#" + token;
    try { await navigator.clipboard.writeText(url); setStatus("Your private card link was copied."); }
    catch (_) { setStatus("Copy isn't available in this browser. Save this page to your bookmarks.", true); }
  });
  initialize();
})();
