(() => {
  const $ = id => document.getElementById(id);
  const cfg = window.SWIFT_DRIP_CONFIG;
  const key = "swift_drip_card_token";

  const say = message => {
    $("status").textContent = message;
  };

  let token;
  let url;
  let client;
  let loading = false;
  let last;

  // =====================================
  // QR CODE DARK MODE PROTECTION
  // =====================================

  const qrStyle = document.createElement("style");

  qrStyle.textContent = `
    #customer-qr {
      background: #ffffff !important;
      background-color: #ffffff !important;
      color: #000000 !important;
      color-scheme: only light !important;
      forced-color-adjust: none;
      padding: 26px !important;
      border-radius: 16px;
      width: fit-content;
      max-width: 100%;
      min-height: 0;
      margin: 20px auto !important;
      box-sizing: border-box;
      display: flex;
      justify-content: center;
      align-items: center;
      isolation: isolate;
      filter: none !important;
      border: 1px solid #eeeeee;
    }

    #customer-qr img,
    #customer-qr canvas {
      background: #ffffff !important;
      background-color: #ffffff !important;
      color-scheme: only light !important;
      forced-color-adjust: none;
      filter: none !important;
      mix-blend-mode: normal !important;
      max-width: 100%;
      height: auto !important;
      object-fit: contain;
    }

    @media (prefers-color-scheme: dark) {
      #customer-qr,
      #customer-qr img,
      #customer-qr canvas {
        background-color: #ffffff !important;
        color: #000000 !important;
        color-scheme: only light !important;
        filter: none !important;
      }
    }
  `;

  document.head.appendChild(qrStyle);

  // =====================================
  // INITIAL CUSTOMER CARD SETTINGS
  // =====================================

  $("save-link").disabled = true;
  $("reward-note").textContent = "Checking rewards…";

  // =====================================
  // REWARDS SUMMARY TILES
  // =====================================

  $("reward-note").insertAdjacentHTML(
    "beforebegin",
    `
    <section
      aria-label="Free medium drinks"
      aria-live="polite"
      style="
        display:grid;
        grid-template-columns:1fr 1fr;
        background:#343331;
        border:1px solid #504b43;
        border-radius:14px;
        padding:13px 0;
        margin-top:18px;
        text-align:center;
        font-size:12px;
        color:#eee9df;
        font-variant-numeric:tabular-nums;
      "
    >
      <div>
        <strong
          id="ready-count"
          style="
            display:block;
            color:#f0c68c;
            font-size:27px;
          "
        >
          —
        </strong>
        Drinks Available
      </div>

      <div style="border-left:1px solid #5a564f;">
        <strong
          id="used-count"
          style="
            display:block;
            color:#ffffff;
            font-size:27px;
          "
        >
          —
        </strong>
        Drinks Redeemed
      </div>
    </section>
    `
  );

  // =====================================
  // GENERATE CUSTOMER QR CODE
  // =====================================

  function generateQRCode(cardUrl) {
    const qrBox = $("customer-qr");

    qrBox.replaceChildren();

    new QRCode(qrBox, {
      text: cardUrl,
      width: 260,
      height: 260,
      colorDark: "#000000",
      colorLight: "#ffffff",
      correctLevel: QRCode.CorrectLevel.M
    });

    qrBox.style.setProperty(
      "background-color",
      "#ffffff",
      "important"
    );

    qrBox.style.setProperty(
      "color-scheme",
      "only light",
      "important"
    );
  }

  // =====================================
  // FETCH OR CREATE CUSTOMER CARD
  // =====================================

  async function fetchCard() {
    if (loading) return;

    loading = true;

    try {
      const { data, error } = token
        ? await client.rpc("get_loyalty_card", {
            p_token: token
          })
        : await client.rpc("create_loyalty_card");

      if (error) throw error;

      const card = token
        ? data
        : {
            ...data.card,
            drinks_redeemed: 0
          };

      if (!token) {
        token = data.card_token;
      }

      // Save the customer card and generate QR
      if (!url) {
        const cardUrl =
          location.origin +
          location.pathname +
          "#" +
          token;

        history.replaceState(null, "", cardUrl);

        try {
          localStorage.setItem(key, token);
        } catch (storageError) {
          say("Please save your private card link.");
        }

        $("customer-id").textContent =
          card.customer_code;

        generateQRCode(cardUrl);

        url = cardUrl;

        $("save-link").disabled = false;
      }

      // =====================================
      // STAMP AND REWARD CALCULATIONS
      // =====================================

      const n = Number(card.stamp_count);

      const t = Number(card.stamps_required);

      const r = Math.floor(n / t);

      const p = n % t;

      const used = card.drinks_redeemed;

      const state = [n, t, used].join("/");

      // Update only when values change
      if (last !== state) {
        $("ready-count").textContent =
          String(r);

        $("used-count").textContent =
          used == null ? "—" : String(used);

        // =====================================
        // DISPLAY LOYALTY STAMPS
        // =====================================

        $("stamp-grid").innerHTML = Array.from(
          { length: t },
          (_, i) =>
            i < p
              ? '<div class="stamp earned">☕</div>'
              : '<div class="stamp">·</div>'
        ).join("");

        // Total stamp balance
        $("stamp-count").textContent =
          n + (n === 1 ? " stamp" : " stamps");

        // Progress toward next reward
        $("stamp-message").textContent =
          p + " / " + t + " toward next drink";

        // Progress bar
        $("progress").style.width =
          (p / t) * 100 + "%";

        // Reward availability message
        $("reward-note").textContent =
          (r
            ? "Show your QR code to claim a free medium drink. "
            : "") +
          (t - p) +
          (t - p === 1
            ? " more stamp"
            : " more stamps") +
          " until your next free medium drink.";

        last = state;
      }

      // Clear previous connection errors
      if ($("status").classList.contains("error")) {
        say("Balance updated.");
      }

      $("status").classList.remove("error");

    } catch (e) {
      $("status").classList.add("error");

      say(
        "Check card or connection. " +
        (e.message || "Unable to load loyalty card.")
      );

    } finally {
      loading = false;
    }
  }

  // =====================================
  // INITIALIZE SUPABASE CONNECTION
  // =====================================

  try {
    client = supabase.createClient(
      cfg.supabaseUrl,
      cfg.supabaseAnonKey
    );

    // Retrieve card from URL
    token = location.hash.slice(1);

    // Retrieve saved customer card
    if (!token) {
      token = localStorage.getItem(key);
    }

    // =====================================
    // COPY PRIVATE CUSTOMER CARD LINK
    // =====================================

    $("save-link").onclick = async () => {
      if (!url) return;

      try {
        await navigator.clipboard.writeText(url);

        say("Your private card link was copied.");

      } catch {
        prompt("Copy your private card link", url);
      }
    };

    // Load customer loyalty card
    fetchCard();

    // =====================================
    // AUTOMATIC BALANCE REFRESH
    // =====================================

    const refresh = () => {
      if (token && !document.hidden) {
        fetchCard();
      }
    };

    // Reload if customer card link changes
    window.addEventListener("hashchange", () => {
      location.reload();
    });

    // Refresh when returning to the page
    document.addEventListener(
      "visibilitychange",
      refresh
    );

    // Refresh every 15 seconds
    setInterval(refresh, 15000);

  } catch (e) {
    $("status").classList.add("error");

    say(
      e.message ||
      "Unable to initialize your loyalty card."
    );
  }
})();