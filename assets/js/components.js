(function () {
  "use strict";

  const currentPage =
    window.location.pathname.split("/").pop() || "index.html";
  const componentScriptUrl = document.currentScript ? document.currentScript.src : "";

  const isAuthenticatedPage =
    currentPage !== "index.html" &&
    currentPage !== "restablecer.html" &&
    currentPage !== "conversacion.html";

  function getNavHTML() {
    return `
      <nav class="em-bottom-nav" aria-label="Navegación principal">

        <a
          href="perfil.html"
          class="${currentPage === "perfil.html" ? "active" : ""}"
          aria-label="Inicio"
        >
          <span class="em-nav-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m3 10 9-7 9 7"/><path d="M5 9v12h14V9M9 21v-7h6v7"/></svg></span>
          <small>Inicio</small>
        </a>

        <a
          href="descubrir.html"
          class="${currentPage === "descubrir.html" ? "active" : ""}"
          aria-label="Descubrir"
        >
          <span class="em-nav-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 5 5"/></svg></span>
          <small>Descubrir</small>
        </a>

        <a
          href="matches.html"
          class="${currentPage === "matches.html" ? "active" : ""}"
          aria-label="Matches"
        >
          <span class="em-nav-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M20.8 8.8c0 5.1-8.8 11-8.8 11s-8.8-5.9-8.8-11A4.8 4.8 0 0 1 12 6.4a4.8 4.8 0 0 1 8.8 2.4Z"/></svg></span>
          <small>Matches</small>
        </a>

        <a
          href="chat.html"
          class="${currentPage === "chat.html" ? "active" : ""}"
          aria-label="Mensajes"
        >
          <span class="em-nav-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M21 11.5a8.4 8.4 0 0 1-8.8 8.4 9.4 9.4 0 0 1-4-.9L3 21l1.5-4.7a8.1 8.1 0 1 1 16.5-4.8Z"/><path d="M8 11h8M8 14h5"/></svg><span class="em-nav-badge" hidden></span></span>
          <small>Mensajes</small>
        </a>

        <a
          href="menu.html"
          class="${currentPage === "menu.html" ? "active" : ""}"
          aria-label="Menú"
        >
          <span class="em-nav-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16"/></svg></span>
          <small>Menú</small>
        </a>

      </nav>
    `;
  }


  function installMessageBadgeStyles() {
    if (document.getElementById("em-nav-badge-styles")) return;

    const style = document.createElement("style");
    style.id = "em-nav-badge-styles";
    style.textContent = `
      .em-bottom-nav a[href="chat.html"] .em-nav-icon { position:relative; }
      .em-nav-badge {
        position:absolute; top:-7px; right:-11px; min-width:18px; height:18px;
        padding:0 5px; display:flex; align-items:center; justify-content:center;
        box-sizing:border-box; border:2px solid #171020; border-radius:999px;
        background:#b65cff; color:#fff; font:700 10px/1 system-ui,sans-serif;
        box-shadow:0 2px 8px rgba(0,0,0,.3); white-space:nowrap;
      }
      .em-nav-badge[hidden] { display:none !important; }
    `;
    document.head.appendChild(style);
  }

  function setMessageBadge(count) {
    const badge = document.querySelector(".em-nav-badge");
    if (!badge) return;

    const unread = Math.max(0, Number(count) || 0);
    badge.hidden = unread === 0;
    badge.textContent = unread > 99 ? "99+" : String(unread);
    badge.setAttribute("aria-label", unread + " mensajes sin leer");
    const link = badge.closest("a");
    if (link) {
      link.setAttribute("aria-label", unread > 0
        ? "Mensajes, " + unread + " sin leer"
        : "Mensajes");
    }
  }

  async function initializeMessageBadge() {
    const config = window.EMIMATCH_CONFIG || {};
    const supabaseUrl = config.supabaseUrl || "";
    const supabaseKey = config.supabaseKey || config.supabaseAnonKey || "";

    if (!supabaseUrl || !supabaseKey || !window.supabase?.createClient) return;

    try {
      const client = window.supabase.createClient(supabaseUrl, supabaseKey);
      const { data, error } = await client.auth.getSession();
      if (error || !data?.session?.user?.id) return;

      const userId = data.session.user.id;
      let refreshInProgress = false;

      async function refreshMessageBadge() {
        if (refreshInProgress || document.visibilityState === "hidden") return;
        refreshInProgress = true;

        try {
          const { data: matches, error: matchesError } = await client
            .from("matches")
            .select("id")
            .or("user1_id.eq." + userId + ",user2_id.eq." + userId);

          if (matchesError) throw matchesError;

          const matchIds = (matches || []).map(match => match.id).filter(Boolean);
          if (!matchIds.length) {
            setMessageBadge(0);
            return;
          }

          const { count, error: messagesError } = await client
            .from("messages")
            .select("id", { count: "exact", head: true })
            .in("match_id", matchIds)
            .neq("sender_id", userId)
            .is("read_at", null);

          if (messagesError) throw messagesError;
          setMessageBadge(count || 0);
        } catch (error) {
          console.warn("EmiMatch: no se pudo actualizar el contador de mensajes.", error);
        } finally {
          refreshInProgress = false;
        }
      }

      await refreshMessageBadge();

      client
        .channel("em-nav-unread-" + userId)
        .on("postgres_changes", {
          event: "*",
          schema: "public",
          table: "messages",
          filter: "sender_id=neq." + userId
        }, refreshMessageBadge)
        .subscribe();

      window.addEventListener("focus", refreshMessageBadge);
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") refreshMessageBadge();
      });
    } catch (error) {
      console.warn("EmiMatch: no se pudo iniciar el contador de mensajes.", error);
    }
  }

  function getHeaderHTML() {
    return `
      <header class="em-global-header">

        <a
          href="perfil.html"
          class="em-brand"
          aria-label="EmiMatch"
        >
          <span class="em-brand-mark">🫰</span>
          <span>EmiMatch</span>
        </a>

        <a
          href="notificaciones.html"
          class="em-header-notifications"
          aria-label="Notificaciones"
        >
          <svg class="em-notification-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></svg>
        </a>

      </header>
    `;
  }


  function refreshResponsiveStylesheet() {
    if (!componentScriptUrl || !document.head) return;

    const stylesheetUrl = new URL(
      "../css/app.css?v=responsive20261201",
      componentScriptUrl
    ).href;

    let stylesheet =
      document.querySelector('link[data-em-responsive-css]') ||
      document.querySelector('link[rel="stylesheet"][href*="assets/css/app.css"]');

    if (!stylesheet) {
      stylesheet = document.createElement("link");
      stylesheet.rel = "stylesheet";
      document.head.appendChild(stylesheet);
    }

    stylesheet.href = stylesheetUrl;
    stylesheet.setAttribute("data-em-responsive-css", "true");
  }

  function injectNavigation() {
    refreshResponsiveStylesheet();

    if (!isAuthenticatedPage) {
      return;
    }

    const header =
      document.createElement("div");

    header.innerHTML =
      getHeaderHTML();

    document.body.prepend(
      header.firstElementChild
    );


    const navigation =
      document.createElement("div");

    navigation.innerHTML =
      getNavHTML();

    document.body.appendChild(
      navigation.firstElementChild
    );

    installMessageBadgeStyles();
    initializeMessageBadge();

    document.body.classList.add(
      "em-with-navigation"
    );
  }


  function init() {
    injectNavigation();
  }


  if (
    document.readyState === "loading"
  ) {

    document.addEventListener(
      "DOMContentLoaded",
      init
    );

  } else {

    init();

  }

})();
