(function (root) {
  "use strict";

  var TAB_HOST_LIMIT = 200;
  var IPV4_RE = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/;
  var MULTI_SUFFIX = {
    "ac.uk":1,"co.uk":1,"gov.uk":1,"ltd.uk":1,"me.uk":1,"net.uk":1,"org.uk":1,"plc.uk":1,"sch.uk":1,
    "com.au":1,"net.au":1,"org.au":1,"edu.au":1,"gov.au":1,"asn.au":1,"id.au":1,
    "co.nz":1,"net.nz":1,"org.nz":1,"co.jp":1,"ne.jp":1,"or.jp":1,"ac.jp":1,"go.jp":1,
    "com.br":1,"net.br":1,"org.br":1,"com.tr":1,"com.ua":1,"co.ua":1,"org.ua":1,
    "com.cn":1,"net.cn":1,"org.cn":1,"com.tw":1,"com.hk":1,"co.kr":1,"com.mx":1,
    "co.za":1,"co.in":1,"net.in":1,"org.in":1,"co.il":1,"com.sg":1
  };

  function getPacParse() {
    if (typeof PacParse !== "undefined") return PacParse;
    if (root && root.PacParse) return root.PacParse;
    if (typeof globalThis !== "undefined" && globalThis.PacParse) return globalThis.PacParse;
    return null;
  }

  function fastUrlHost(url) {
    if (typeof url !== "string" || !url) return "";
    var schemeEnd = url.indexOf("://");
    if (schemeEnd < 2 || schemeEnd > 5) return "";
    var scheme = url.slice(0, schemeEnd).toLowerCase();
    if (scheme !== "http" && scheme !== "https" && scheme !== "ws" && scheme !== "wss") return "";
    var start = schemeEnd + 3;
    var len = url.length;
    if (start >= len) return "";
    var hasUpper = false;
    var i = start;
    for (; i < len; i++) {
      var code = url.charCodeAt(i);
      if (code === 47 || code === 63 || code === 35) break; // / ? #
      if (code === 58) { // :
        var p = i + 1;
        for (; p < len; p++) {
          var pc = url.charCodeAt(p);
          if (pc === 47 || pc === 63 || pc === 35) break;
          if (pc < 48 || pc > 57) {
            try { return new URL(url).hostname.toLowerCase(); } catch (e) { return ""; }
          }
        }
        break;
      }
      if (code === 64 || code === 91 || code === 92 || code > 127) { // @ [ \ non-ASCII
        try { return new URL(url).hostname.toLowerCase(); } catch (e) { return ""; }
      }
      if (code >= 65 && code <= 90) hasUpper = true;
    }
    if (i <= start) return "";
    var host = url.slice(start, i);
    return hasUpper ? host.toLowerCase() : host;
  }

  function normalizeIpv6(value) {
    if (typeof value !== "string" || value.indexOf(":") < 0) return "";
    var raw = value.charCodeAt(0) === 91 && value.charCodeAt(value.length - 1) === 93
      ? value.slice(1, -1)
      : value.replace(/^\[|\]$/g, "");
    if (raw.indexOf(":") < 0 || /[^0-9a-f:.]/i.test(raw)) return "";
    try {
      var host = new URL("http://[" + raw + "]/").hostname;
      return host && host.indexOf(":") >= 0 ? host.toLowerCase().replace(/^\[|\]$/g, "") : "";
    } catch (e) {
      return "";
    }
  }

  function isIpHost(h) {
    if (typeof h !== "string") h = String(h || "");
    if (h.charCodeAt(0) === 42 && h.charCodeAt(1) === 46) h = h.slice(2);
    return IPV4_RE.test(h) || !!normalizeIpv6(h);
  }

  function isIgnoredHost(h) {
    if (!h) return true;
    if (typeof h !== "string") h = String(h);
    var first = h.charCodeAt(0);
    var last = h.charCodeAt(h.length - 1);
    if (first <= 32 || last <= 32 || first === 42 || first === 91) {
      h = h.trim().toLowerCase().replace(/^\*\./, "").replace(/^\[|\]$/g, "");
      if (!h) return true;
    } else {
      h = h.toLowerCase();
    }
    if (h === "localhost" || h === "0.0.0.0" || h === "::1" || h === "0:0:0:0:0:0:0:1") return true;
    if (h.charCodeAt(0) === 49 && h.indexOf("127.") === 0) {
      return h === "127.0.0.1" || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h);
    }
    return false;
  }

  function getTldData() {
    if (typeof TldData !== "undefined" && TldData) return TldData;
    if (root && root.TldData) return root.TldData;
    if (typeof globalThis !== "undefined" && globalThis.TldData) return globalThis.TldData;
    return null;
  }

  function hasValidTld(h) {
    h = String(h || "").trim().toLowerCase().replace(/^\*\./, "").replace(/\.$/, "");
    if (!h) return false;
    if (isIpHost(h)) return true;
    var parts = h.split(".");
    if (parts.length < 2) return false;
    var tld = parts[parts.length - 1];
    var td = getTldData();
    if (td && typeof td.hasTld === "function") {
      return td.hasTld(tld);
    }
    return true;
  }

  function isAcceptableHost(h) {
    h = String(h || "").trim();
    if (h.indexOf("*.") === 0) h = h.slice(2);
    if (!h || /\s/.test(h) || /[^\x00-\x7F]/.test(h)) return false;
    if (IPV4_RE.test(h) || normalizeIpv6(h)) return true;
    if (/^\d+(?:\.\d+){3}$/.test(h)) return false;
    if (!/^[a-z0-9.-]+$/i.test(h)) return false;
    if (h.length > 253 || h.indexOf(".") < 0 || h.indexOf("..") >= 0) return false;
    var parts = h.split(".");
    if (parts.length < 2) return false;
    for (var i = 0; i < parts.length; i++) {
      var label = parts[i];
      if (!label || label.length > 63 || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label)) return false;
    }
    var td = getTldData();
    if (td && typeof td.hasTld === "function") {
      return td.hasTld(parts[parts.length - 1].toLowerCase());
    }
    return true;
  }

  // Нормализация вызывается миллионы раз при пересборке карт и отрисовке
  // попапа, поэтому результат запоминается до предела NORMALIZE_CACHE_LIMIT.
  var NORMALIZE_CACHE_LIMIT = 20000;
  var normalizeCache = new Map();

  function normalizeRule(rule) {
    var raw = typeof rule === "string" ? rule : String(rule || "");
    var cached = normalizeCache.get(raw);
    if (cached !== undefined) return cached;
    var result = computeNormalizedRule(raw);
    if (normalizeCache.size >= NORMALIZE_CACHE_LIMIT) normalizeCache.clear();
    normalizeCache.set(raw, result);
    return result;
  }

  function computeNormalizedRule(rule) {
    var trimmed = String(rule || "").trim();
    if (!trimmed || /\s/.test(trimmed)) return "";
    var s = trimmed.toLowerCase();
    if (/^https?:\/\//.test(s)) {
      try { s = new URL(s).hostname; }
      catch (e) { return ""; }
    } else {
      s = s.replace(/\/.*$/, "");
      var hostPort = s.match(/^([^:]+):(\d+)$/);
      if (hostPort) s = hostPort[1];
    }
    if (/\s/.test(s)) return "";
    var wild = s.indexOf("*.") === 0;
    if (wild) s = s.slice(2);
    s = s.replace(/^\.+|\.+$/g, "");
    if (!s) return "";
    if (s.indexOf(":") >= 0) {
      var ipv6 = normalizeIpv6(s);
      if (ipv6) return ipv6;
    }
    if (IPV4_RE.test(s)) return s;
    if (!isAcceptableHost(s)) return "";
    return wild ? "*." + s : s;
  }

  function canonHost(host) {
    if (!host) return "";
    host = String(host).toLowerCase();
    if (host.indexOf(":") >= 0) {
      var ipv6 = normalizeIpv6(host);
      if (ipv6) return ipv6;
    }
    if (host.charCodeAt(host.length - 1) === 46) host = host.slice(0, -1);
    if (host.charCodeAt(0) === 46) host = host.slice(1);
    return host;
  }

  function addHostRules(rules, exact, suffix, ipMap) {
    var arr = rules || [];
    for (var i = 0; i < arr.length; i++) {
      var r = normalizeRule(arr[i]);
      if (!r) continue;
      var wild = r.indexOf("*.") === 0;
      var host = wild ? r.slice(2) : r;
      if (!host) continue;
      if (isIpHost(host)) {
        exact[host] = 1;
        if (ipMap && IPV4_RE.test(host)) ipMap[host] = 1;
        continue;
      }
      if (wild) suffix["." + host] = 1;
      else exact[host] = 1;
    }
  }

  function addListTargets(list, exact, suffix, ipMap, cidrs) {
    var domains = list.domains || [];
    for (var i = 0; i < domains.length; i++) {
      // Домены списка уникальны и встречаются один раз, поэтому кэш обходится:
      // иначе сотни тысяч записей вытеснят правила пользователя.
      var d = computeNormalizedRule(domains[i]);
      if (!d) continue;
      if (d.indexOf("*.") === 0) {
        suffix["." + d.slice(2)] = 1;
      } else if (isIpHost(d)) {
        exact[d] = 1;
        if (ipMap && IPV4_RE.test(d)) ipMap[d] = 1;
      } else {
        suffix["." + d] = 1;
      }
    }
    var ips = list.ips || [];
    for (var j = 0; j < ips.length; j++) {
      var ip = String(ips[j] || "").trim();
      if (IPV4_RE.test(ip)) ipMap[ip] = 1;
    }
    var PP = getPacParse();
    var compiled = PP ? PP.compileCidrs(list.cidrs) : [];
    for (var k = 0; k < compiled.length; k++) cidrs.push(compiled[k]);
  }

  function assignMap(dst, src) {
    for (var k in src) dst[k] = src[k];
  }

  function hasKeys(obj) {
    for (var k in obj) return true;
    return false;
  }

  function matchMaps(host, exact, suffix) {
    if (!host) return false;
    host = host.toLowerCase();
    if (exact[host]) return true;
    if (suffix["." + host]) return true;
    var dot = host.indexOf(".");
    while (dot !== -1) {
      if (suffix[host.slice(dot)]) return true;
      dot = host.indexOf(".", dot + 1);
    }
    return false;
  }

  function matchNormalizedRule(host, normalized) {
    if (!host || !normalized) return false;
    if (normalized.indexOf("*.") === 0) {
      var base = normalized.slice(2);
      return host === base || (host.length > base.length && host.slice(-base.length - 1) === "." + base);
    }
    return host === normalized;
  }

  function ruleMatchesHost(host, rule) {
    return matchNormalizedRule(canonHost(host), normalizeRule(rule));
  }

  function coveringRule(host, proxyRules, directRules) {
    host = canonHost(host);
    var best = { action: "", rule: "" };
    if (!host) return best;
    var bestLen = -1;
    function consider(list, action) {
      var arr = list || [];
      for (var i = 0; i < arr.length; i++) {
        var normalized = normalizeRule(arr[i]);
        if (!normalized || !matchNormalizedRule(host, normalized)) continue;
        var base = normalized.indexOf("*.") === 0 ? normalized.slice(2) : normalized;
        if (base === host) continue;
        if (base.length > bestLen || (base.length === bestLen && action === "direct")) {
          bestLen = base.length;
          best = { action: action, rule: normalized };
        }
      }
    }
    consider(proxyRules, "proxy");
    consider(directRules, "direct");
    return best;
  }

  function apexDomain(host) {
    var h = normalizeRule(host).replace(/^\*\./, "");
    if (!h || isIpHost(h)) return h;
    var parts = h.split(".").filter(Boolean);
    if (parts.length <= 2) return h;
    var last2 = parts.slice(-2).join(".");
    return MULTI_SUFFIX[last2] && parts.length >= 3 ? parts.slice(-3).join(".") : last2;
  }

  function hasIpRules(maps) {
    var k;
    for (k in maps.pIp) return true;
    for (k in maps.dIp) return true;
    for (k in maps.pE) if (k.indexOf(":") >= 0) return true;
    for (k in maps.dE) if (k.indexOf(":") >= 0) return true;
    return !!(maps.pCidr && maps.pCidr.length);
  }

  // Пересборка карт запускается на любое изменение правил, а домены списков
  // могут исчисляться сотнями тысяч, поэтому разбор каждого списка кэшируется
  // до следующего его обновления.
  var listCompileCache = new Map();

  function listCacheKey(list) {
    return [
      list.id,
      Number(list.updatedAt) || 0,
      list.format || "txt",
      (list.domains && list.domains.length) || 0,
      (list.extra && list.extra.length) || 0,
      (list.ips && list.ips.length) || 0,
      (list.cidrs && list.cidrs.length) || 0,
      list.packed ? 1 : 0
    ].join("|");
  }

  function compileList(list, usedKeys) {
    var key = listCacheKey(list);
    usedKeys.push(key);
    var hit = listCompileCache.get(key);
    if (hit) return hit;
    var exact = Object.create(null);
    var suffix = Object.create(null);
    var ip = Object.create(null);
    var cidr = [];
    var pac = null;
    var targets = list;
    var PP = getPacParse();
    if (list.format === "pac" && list.packed && PP) {
      pac = PP.compilePacList(list);
      targets = { ips: list.ips, cidrs: list.cidrs, domains: list.extra || [] };
    }
    addListTargets(targets, exact, suffix, ip, cidr);
    var compiled = { pac: pac, exact: exact, suffix: suffix, ip: ip, cidr: cidr };
    listCompileCache.set(key, compiled);
    return compiled;
  }

  // Домены списков занимают много памяти, поэтому устаревшие версии карт
  // выбрасываются сразу после пересборки.
  function pruneListCache(usedKeys) {
    if (listCompileCache.size <= usedKeys.length) return;
    var usedSet = new Set(usedKeys);
    listCompileCache.forEach(function (value, key) {
      if (!usedSet.has(key)) listCompileCache.delete(key);
    });
  }

  // Подпись входных данных: по ней пересборка понимает, что карты уже готовы,
  // а Chrome — что PAC-текст можно не собирать заново.
  function rulesPart(rules) {
    var arr = rules || [];
    return arr.length + ":" + arr.join("\n");
  }

  function mapsSignature(proxyRules, directRules, proxyLists) {
    var parts = [rulesPart(proxyRules), rulesPart(directRules)];
    (proxyLists || []).forEach(function (list) {
      if (!list || list.enabled === false) return;
      parts.push(listCacheKey(list) + "|" + (list.viaProxy ? list.url || "" : ""));
    });
    return parts.join("\n@\n");
  }

  var lastMaps = null;

  function rebuildMaps(proxyRules, directRules, proxyLists) {
    var signature = mapsSignature(proxyRules, directRules, proxyLists);
    if (lastMaps && lastMaps.signature === signature) {
      var enabledIdx = 0;
      var allLists = proxyLists || [];
      for (var li = 0; li < allLists.length; li++) {
        var curList = allLists[li];
        if (!curList || curList.enabled === false) continue;
        if (lastMaps.compiledLists[enabledIdx]) {
          lastMaps.compiledLists[enabledIdx].list = curList;
        }
        enabledIdx++;
      }
      return lastMaps;
    }

    var pE = Object.create(null), pS = Object.create(null), dE = Object.create(null), dS = Object.create(null);
    var pIp = Object.create(null), dIp = Object.create(null), pCidr = [];
    var pPac = [];
    var compiledLists = [];
    var viaProxyHosts = Object.create(null);
    var usedKeys = [];

    addHostRules(proxyRules, pE, pS, pIp);
    addHostRules(directRules, dE, dS, dIp);

    (proxyLists || []).forEach(function (list) {
      if (!list || list.enabled === false) return;
      if (list.viaProxy && list.url) {
        var vHost = fastUrlHost(list.url);
        if (vHost) viaProxyHosts[vHost] = 1;
      }
      var compiled = compileList(list, usedKeys);
      if (compiled.pac) pPac.push(compiled.pac);
      assignMap(pE, compiled.exact);
      assignMap(pS, compiled.suffix);
      assignMap(pIp, compiled.ip);
      for (var i = 0; i < compiled.cidr.length; i++) pCidr.push(compiled.cidr[i]);
      compiledLists.push({
        list: list,
        pac: compiled.pac,
        exact: compiled.exact,
        suffix: compiled.suffix,
        ip: compiled.ip,
        cidr: compiled.cidr
      });
    });

    pruneListCache(usedKeys);

    lastMaps = {
      signature: signature,
      pE: pE, pS: pS, dE: dE, dS: dS,
      pIp: pIp, dIp: dIp, pCidr: pCidr, pPac: pPac,
      hasDS: hasKeys(dS),
      hasPS: hasKeys(pS),
      hasDIp: hasKeys(dIp),
      hasPIp: hasKeys(pIp) || pCidr.length > 0,
      compiledLists: compiledLists,
      viaProxyHosts: viaProxyHosts
    };
    return lastMaps;
  }

  function isDirectHost(host, maps) {
    if (maps.hasDS === false) {
      if (maps.dE[host.toLowerCase()]) return true;
    } else if (matchMaps(host, maps.dE, maps.dS)) {
      return true;
    }
    if (maps.hasDIp === false) return false;
    var PP = getPacParse();
    return !!(PP && PP.matchIpLiteral(host, maps.dIp, []));
  }

  function isProxiedHost(host, maps) {
    if (maps.hasPS === false) {
      if (maps.pE[host.toLowerCase()]) return true;
    } else if (matchMaps(host, maps.pE, maps.pS)) {
      return true;
    }
    var PP = getPacParse();
    if (maps.hasPIp !== false && PP && PP.matchIpLiteral(host, maps.pIp, maps.pCidr)) return true;
    var pacs = maps.pPac || [];
    for (var i = 0; i < pacs.length; i++) {
      if (PP && PP.matchPacHost(host, pacs[i])) return true;
    }
    return false;
  }

  function hostIsProxied(host, enabled, maps) {
    if (!enabled || !host) return false;
    host = canonHost(host);
    if (!host) return false;
    if (isDirectHost(host, maps)) return false;
    return isProxiedHost(host, maps);
  }

  function listLabel(list) {
    var name = String((list && list.name) || "").trim();
    if (name) return name;
    try { return new URL(list.url).hostname; } catch (e) {}
    return String((list && list.url) || "список");
  }

  function findCoveringList(host, compiledLists) {
    if (!host) return null;
    host = String(host).toLowerCase();
    var PP = getPacParse();
    for (var i = 0; i < (compiledLists || []).length; i++) {
      var entry = compiledLists[i];
      if (entry.pac && PP && PP.matchPacHost(host, entry.pac)) return entry.list;
      if (matchMaps(host, entry.exact, entry.suffix) || (PP && PP.matchIpLiteral(host, entry.ip, entry.cidr))) return entry.list;
    }
    return null;
  }

  function listedParentHost(host, compiledLists) {
    var parts = String(host || "").toLowerCase().split(".").filter(Boolean);
    for (var i = 1; i <= parts.length - 2; i++) {
      var parent = parts.slice(i).join(".");
      if (findCoveringList(parent, compiledLists)) return parent;
    }
    return "";
  }

  function coverPayload(host, compiledLists) {
    host = canonHost(normalizeRule(host).replace(/^\*\./, ""));
    var parent = listedParentHost(host, compiledLists);
    var list = findCoveringList(host, compiledLists) || (parent ? findCoveringList(parent, compiledLists) : null);
    var parentRule = "";
    if (parent) parentRule = isIpHost(parent) ? parent : "*." + parent;
    return {
      listed: !!list,
      listedParent: !!parent,
      listedParentRule: parentRule,
      listName: list ? listLabel(list) : ""
    };
  }

  function coverMany(hosts, compiledLists) {
    var covers = {};
    (hosts || []).forEach(function (h) {
      var host = canonHost(normalizeRule(h).replace(/^\*\./, ""));
      if (!host || covers[host]) return;
      covers[host] = coverPayload(host, compiledLists);
    });
    return covers;
  }

  function ruleHost(rule) {
    return String(rule || "").trim().toLowerCase().replace(/^\*\./, "");
  }

  // Домены сортируются слева направо, IP-адреса идут после них, а для одного
  // хоста правило с поддоменами стоит перед точным.
  function compareRules(a, b) {
    var hostA = ruleHost(a);
    var hostB = ruleHost(b);
    var isIpA = isIpHost(hostA);
    var isIpB = isIpHost(hostB);
    if (isIpA !== isIpB) return isIpA ? 1 : -1;
    if (isIpA && isIpB) return hostA.localeCompare(hostB, undefined, { numeric: true });
    var cmp = hostA.localeCompare(hostB);
    if (cmp !== 0) return cmp;
    var wildA = String(a).indexOf("*.") === 0;
    var wildB = String(b).indexOf("*.") === 0;
    if (wildA !== wildB) return wildA ? -1 : 1;
    return String(a).localeCompare(String(b));
  }

  function sortRules(rules) {
    return (rules || []).slice().sort(compareRules);
  }

  // Точное правило не нужно, если тот же хост уже покрыт правилом с поддоменами.
  function pruneRedundant(rules) {
    var wildHosts = Object.create(null);
    (rules || []).forEach(function (r) {
      if (String(r).indexOf("*.") === 0) wildHosts[ruleHost(r)] = 1;
    });
    return sortRules((rules || []).filter(function (r) {
      return String(r).indexOf("*.") === 0 || !wildHosts[ruleHost(r)];
    }));
  }

  function isOwnPage(url, base) {
    var s = String(url || "");
    if (!s) return false;
    return !!(base && s.indexOf(base) === 0);
  }

  function rememberHost(bucket, tabId, host, limit) {
    if (tabId == null || tabId < 0 || !host) return null;
    host = canonHost(host);
    if (!host || isIgnoredHost(host)) return null;
    var set = bucket[tabId];
    if (!set) {
      set = new Set();
      bucket[tabId] = set;
    }
    if (!set.has(host) && set.size >= (limit || TAB_HOST_LIMIT)) return null;
    set.add(host);
    return host;
  }

  function buildDomainTree(hosts, apex) {
    apex = String(apex || "").toLowerCase();
    var rawHosts = (hosts || []).map(function (h) {
      return String(h || "").trim().toLowerCase();
    }).filter(function (h) {
      return h && h !== apex;
    });

    var subHostsSet = new Set();
    rawHosts.forEach(function (h) {
      subHostsSet.add(h);
      if (apex && h.length > apex.length && h.endsWith("." + apex)) {
        var prefix = h.slice(0, -(apex.length + 1));
        var parts = prefix.split(".");
        var curr = apex;
        for (var i = parts.length - 1; i > 0; i--) {
          curr = parts[i] + "." + curr;
          subHostsSet.add(curr);
        }
      }
    });

    var uniqueSubs = Array.from(subHostsSet);
    var nodeMap = Object.create(null);
    uniqueSubs.forEach(function (h) {
      nodeMap[h] = { host: h, children: [] };
    });
    var roots = [];
    uniqueSubs.forEach(function (h) {
      var parentNode = null;
      var dot = h.indexOf(".");
      while (dot !== -1) {
        var suffix = h.slice(dot + 1);
        if (suffix === apex) break;
        if (nodeMap[suffix]) {
          parentNode = nodeMap[suffix];
          break;
        }
        dot = h.indexOf(".", dot + 1);
      }
      if (parentNode) parentNode.children.push(nodeMap[h]);
      else roots.push(nodeMap[h]);
    });
    function isWww(h) {
      return typeof h === "string" && (h.indexOf("www.") === 0 || h === "www");
    }
    function compareHosts(a, b) {
      var aWww = isWww(a.host);
      var bWww = isWww(b.host);
      if (aWww !== bWww) return aWww ? -1 : 1;
      return a.host.localeCompare(b.host);
    }
    function sortNode(n) {
      n.children.sort(compareHosts);
      n.children.forEach(sortNode);
    }
    roots.sort(compareHosts);
    roots.forEach(sortNode);
    return roots;
  }

  var api = {
    TAB_HOST_LIMIT: TAB_HOST_LIMIT,
    fastUrlHost: fastUrlHost,
    isIpHost: isIpHost,
    isIgnoredHost: isIgnoredHost,
    hasValidTld: hasValidTld,
    isAcceptableHost: isAcceptableHost,
    normalizeRule: normalizeRule,
    canonHost: canonHost,
    ruleHost: ruleHost,
    compareRules: compareRules,
    sortRules: sortRules,
    pruneRedundant: pruneRedundant,
    addHostRules: addHostRules,
    addListTargets: addListTargets,
    matchMaps: matchMaps,
    ruleMatchesHost: ruleMatchesHost,
    coveringRule: coveringRule,
    apexDomain: apexDomain,
    hasIpRules: hasIpRules,
    rebuildMaps: rebuildMaps,
    isDirectHost: isDirectHost,
    isProxiedHost: isProxiedHost,
    hostIsProxied: hostIsProxied,
    listLabel: listLabel,
    findCoveringList: findCoveringList,
    coverPayload: coverPayload,
    coverMany: coverMany,
    isOwnPage: isOwnPage,
    rememberHost: rememberHost,
    buildDomainTree: buildDomainTree
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.HostRules = api;
})(typeof self !== "undefined" ? self : this);
