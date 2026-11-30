(function (root) {
  "use strict";

  function getHostRules() {
    if (typeof HostRules !== "undefined") return HostRules;
    if (root && root.HostRules) return root.HostRules;
    if (typeof globalThis !== "undefined" && globalThis.HostRules) return globalThis.HostRules;
    return null;
  }

  function isValidProxyHost(h) {
    var raw = String(h || "").trim();
    if (!raw) return false;
    var clean = raw.replace(/^https?:\/\//i, "").replace(/\/.*$/, "").replace(/^\[|\]$/g, "");
    if (!clean) return false;
    if (clean.toLowerCase() === "localhost") return true;
    var hr = getHostRules();
    if (hr) {
      return hr.isIpHost(clean) || hr.isAcceptableHost(clean);
    }
    // Fallback if HostRules is not loaded in current scope
    if (/^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/.test(clean)) return true;
    if (clean.indexOf(":") >= 0) {
      try {
        var u = new URL("http://[" + clean.replace(/^\[|\]$/g, "") + "]/");
        return !!(u.hostname && u.hostname.indexOf(":") >= 0);
      } catch (e) {
        return false;
      }
    }
    if (clean.length > 253 || clean.indexOf(".") < 0 || clean.indexOf("..") >= 0) return false;
    return clean.split(".").every(function (label) {
      return label.length > 0 && label.length <= 63 &&
        /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label);
    });
  }

  function isValidProxyPort(p) {
    var n = Number(p);
    return Number.isInteger(n) && n >= 1 && n <= 65535;
  }

  function emptyConfig() {
    return { type: "socks", host: "", port: 0, username: "", password: "" };
  }

  function configFromServers(list) {
    var on = (list || []).find(function (p) { return p.enabled && p.host && Number(p.port) > 0; });
    if (!on) return emptyConfig();
    var host = String(on.host).trim();
    return {
      type: on.type || "socks",
      host: host,
      port: Number(on.port),
      username: on.username || "",
      password: on.password || ""
    };
  }

  function proxyKey(p) {
    p = p || {};
    return [
      String(p.type || "socks").toLowerCase(),
      String(p.host || "").trim().toLowerCase(),
      Number(p.port) || 0,
      String(p.username || ""),
      String(p.password || "")
    ].join("|");
  }

  function uniqueId() {
    try {
      if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
    } catch (e) {}
    return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
  }

  function withActiveProxy(list, activeId) {
    var out = (list || []).map(function (p) { return Object.assign({}, p, { enabled: false }); });
    if (!out.length) return out;
    var has = activeId != null && out.some(function (p) { return p.id === activeId; });
    var id = has ? activeId : out[0].id;
    out.forEach(function (p) { p.enabled = p.id === id; });
    return out;
  }

  function migrateProxyServers(servers, fallback) {
    var list = Array.isArray(servers) ? servers.map(function (p) { return Object.assign({}, p); }) : [];
    if (!list.length && fallback && fallback.host) {
      list = [{
        id: Date.now(),
        type: fallback.type || "socks",
        host: fallback.host,
        port: Number(fallback.port) || 1080,
        username: fallback.username || "",
        password: fallback.password || "",
        enabled: true
      }];
    }
    var keep = (list.find(function (p) { return p.enabled; }) || list[0] || {}).id;
    return withActiveProxy(list, keep);
  }

  function isLocalAddr(h) {
    return h === "localhost" || h === "127.0.0.1" || h === "::1";
  }

  function matchAuthTarget(p, hostLower, portNum, isLocal) {
    var pH = String(p.host || "").trim().toLowerCase().replace(/^\[|\]$/g, "");
    var matchHost = pH === hostLower || (isLocal && isLocalAddr(pH));
    return matchHost && Number(p.port) === portNum;
  }

  function findAuthServer(servers, config, host, port) {
    var hostLower = String(host || "").trim().toLowerCase().replace(/^\[|\]$/g, "");
    var portNum = Number(port);
    var isLocal = isLocalAddr(hostLower);
    if (hostLower && portNum > 0) {
      var srv = (servers || []).find(function (p) {
        return p && matchAuthTarget(p, hostLower, portNum, isLocal);
      });
      if (srv) return (srv.username || srv.password) ? srv : null;
      if (config && (config.username || config.password) && matchAuthTarget(config, hostLower, portNum, isLocal)) {
        return config;
      }
      return null;
    }
    if (config && (config.username || config.password)) return config;
    return null;
  }

  function formatHostPort(host, port) {
    var h = String(host || "").trim();
    if (h.indexOf(":") >= 0 && h.charAt(0) !== "[") h = "[" + h + "]";
    return h + ":" + port;
  }

  function pacProxyString(cfg) {
    if (!cfg || !cfg.host || !cfg.port) return "DIRECT";
    var type = String(cfg.type || "socks").toLowerCase();
    var hp = formatHostPort(cfg.host, Number(cfg.port));
    if (type === "socks" || type === "socks5") return "SOCKS5 " + hp + "; SOCKS " + hp + "; DIRECT";
    if (type === "https") return "HTTPS " + hp + "; DIRECT";
    return "PROXY " + hp + "; DIRECT";
  }

  function pacProbeString(p) {
    if (!p || !p.host || !p.port) return "PROXY 0.0.0.0:0";
    var type = String(p.type || "socks").toLowerCase();
    var hp = formatHostPort(p.host, Number(p.port));
    if (type === "socks" || type === "socks5") return "SOCKS5 " + hp + "; SOCKS " + hp;
    if (type === "https") return "HTTPS " + hp;
    return "PROXY " + hp;
  }

  function buildProbeMap(servers) {
    var map = {};
    (servers || []).forEach(function (p) {
      if (p && p.id != null) map[p.id] = pacProbeString(p);
    });
    return map;
  }

  function iconPaths(on) {
    var prefix = on ? "icons/icon_" : "icons/icon_off_";
    return { 32: prefix + "32.png", 64: prefix + "64.png", 128: prefix + "128.png", 256: prefix + "256.png" };
  }

  function toolbarIconOn(enabled, config) {
    return !!(enabled && config && config.host);
  }

  function badgeText(count) {
    if (!(count > 0)) return "";
    return count > 99 ? "99+" : String(count);
  }

  // Конфликт только если прокси реально заблокирован политикой или другим
  // расширением. Собственный PAC (controlled_by_this_extension) и свободный
  // слот (controllable_by_this_extension) конфликтом не являются.
  function isProxyControlBlocked(level) {
    return level === "controlled_by_other_extensions" || level === "not_controllable";
  }

  // Совпадает с host_permissions в манифестах: маршрутизация, auth и списки
  // работают только если эти origin выданы. В Firefox MV3 они всё равно
  // снимаемые, поэтому отсутствие проверяем через permissions API.
  var HOST_ORIGINS = Object.freeze(["http://*/*", "https://*/*", "ws://*/*", "wss://*/*"]);

  function hostPermissionQuery() {
    return { origins: HOST_ORIGINS.slice() };
  }

  function hostOriginsGranted(granted) {
    var list = granted || [];
    if (list.indexOf("<all_urls>") >= 0 || list.indexOf("*://*/*") >= 0) return true;
    return HOST_ORIGINS.every(function (need) {
      return list.indexOf(need) >= 0;
    });
  }

  async function hasHostPermissions(api) {
    if (!api || !api.permissions) return true;
    var contained = null;
    try {
      if (typeof api.permissions.contains === "function") {
        contained = await api.permissions.contains(hostPermissionQuery());
        if (contained) return true;
      }
    } catch (_) {}
    if (typeof api.permissions.getAll === "function") {
      try {
        var all = await api.permissions.getAll();
        return hostOriginsGranted(all && all.origins);
      } catch (_) {}
    }
    return contained !== false;
  }

  async function requestHostPermissions(api) {
    if (!api || !api.permissions || typeof api.permissions.request !== "function") return true;
    try {
      // request() должен быть первым await: иначе браузер теряет user gesture.
      return !!(await api.permissions.request(hostPermissionQuery()));
    } catch (_) {
      return false;
    }
  }

  var api = {
    emptyConfig: emptyConfig,
    configFromServers: configFromServers,
    isValidProxyHost: isValidProxyHost,
    isValidProxyPort: isValidProxyPort,
    proxyKey: proxyKey,
    uniqueId: uniqueId,
    withActiveProxy: withActiveProxy,
    migrateProxyServers: migrateProxyServers,
    findAuthServer: findAuthServer,
    pacProxyString: pacProxyString,
    buildProbeMap: buildProbeMap,
    iconPaths: iconPaths,
    toolbarIconOn: toolbarIconOn,
    badgeText: badgeText,
    isProxyControlBlocked: isProxyControlBlocked,
    HOST_ORIGINS: HOST_ORIGINS,
    hostPermissionQuery: hostPermissionQuery,
    hostOriginsGranted: hostOriginsGranted,
    hasHostPermissions: hasHostPermissions,
    requestHostPermissions: requestHostPermissions
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.ProxyConfig = api;
})(typeof self !== "undefined" ? self : this);
