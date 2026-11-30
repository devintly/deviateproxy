(function (root) {
  "use strict";

  function serializePacLists(pacLists) {
    return (pacLists || []).map(function (p) {
      return {
        extra: p.extraMap || {},
        packed: p.packed || null,
        patterns: p.patterns || null,
        patKeys: p.patKeys || null,
        threePart: p.threePart || ""
      };
    });
  }

  function hasKeys(obj) {
    if (!obj) return false;
    for (var k in obj) return true;
    return false;
  }

  function generatePacScript(proxyStr, maps, probeMap) {
    maps = maps || {};
    var dE = maps.dE || {};
    var dS = maps.dS || {};
    var dIp = maps.dIp || {};
    var pE = maps.pE || {};
    var pS = maps.pS || {};
    var pIp = maps.pIp || {};
    var pCidr = maps.pCidr || [];
    var hasDIp = hasKeys(dIp);
    var hasPIp = hasKeys(pIp);
    var hasDS = hasKeys(dS);
    var hasPS = hasKeys(pS);
    var hasIpRules = !!(hasDIp || hasPIp || pCidr.length);
    return `function nullProto(o) {
  if (o && Object.setPrototypeOf) Object.setPrototypeOf(o, null);
  return o;
}
var PROXY = ${JSON.stringify(proxyStr)};
var dE = nullProto(${JSON.stringify(dE)});
var dS = nullProto(${JSON.stringify(dS)});
var dIp = nullProto(${JSON.stringify(dIp)});
var pE = nullProto(${JSON.stringify(pE)});
var pS = nullProto(${JSON.stringify(pS)});
var pIp = nullProto(${JSON.stringify(pIp)});
var pCidr = ${JSON.stringify(pCidr)};
var hasDS = ${hasDS};
var hasPS = ${hasPS};
var hasDIp = ${hasDIp};
var hasPIp = ${hasPIp};
var hasIpRules = ${hasIpRules};
var viaProxy = nullProto(${JSON.stringify(maps.viaProxyHosts || {})});
var rawPac = ${JSON.stringify(serializePacLists(maps.pPac))};
var probeProxies = nullProto(${JSON.stringify(probeMap || {})});

function indexPacked(packed) {
  var idx = Object.create ? Object.create(null) : {};
  if (!packed) return idx;
  var zones = Object.keys(packed);
  for (var z = 0; z < zones.length; z++) {
    var zone = zones[z];
    var byLen = packed[zone];
    if (!byLen) continue;
    var names = idx[zone] = Object.create ? Object.create(null) : {};
    var lens = Object.keys(byLen);
    for (var l = 0; l < lens.length; l++) {
      var len = +lens[l];
      var chunk = byLen[lens[l]];
      if (!len || typeof chunk !== "string") continue;
      for (var p = 0; p + len <= chunk.length; p += len) names[chunk.slice(p, p + len)] = 1;
    }
  }
  return idx;
}

var pacLists = rawPac.map(function(p) {
  var threeRe = null;
  if (p.threePart) {
    try { threeRe = new RegExp("\\\\.(" + p.threePart + ")\\\\.[^.]+$"); } catch (e) {}
  }
  return {
    extra: nullProto(p.extra || {}),
    extraList: p.extra ? Object.keys(p.extra) : [],
    patterns: p.patterns,
    patKeys: p.patKeys,
    threeRe: threeRe,
    idx: indexPacked(p.packed)
  };
});

function matchMaps(host, exact, suffix) {
  if (exact[host]) return true;
  if (suffix["." + host]) return true;
  var dot = host.indexOf(".");
  while (dot !== -1) {
    if (suffix[host.slice(dot)]) return true;
    dot = host.indexOf(".", dot + 1);
  }
  return false;
}

function ipToInt(ip) {
  var p = (ip || "").split(".");
  if (p.length !== 4) return 0;
  return ((Number(p[0]) << 24) >>> 0) + (Number(p[1]) << 16) + (Number(p[2]) << 8) + Number(p[3]);
}

function matchCidrs(ipInt, cidrs) {
  for (var i = 0; i < cidrs.length; i += 2) {
    if ((ipInt & cidrs[i + 1]) === cidrs[i]) return true;
  }
  return false;
}

function applyPatterns(s, patterns, keys) {
  if (!patterns) return s;
  s = String(s);
  keys = keys || [];
  for (var i = 0; i < keys.length; i++) {
    var token = keys[i];
    if (s.indexOf(patterns[token]) !== -1) s = s.split(patterns[token]).join(token);
  }
  return s;
}

function toShortHost(host, threeRe) {
  if (host.charAt(host.length - 1) === ".") host = host.slice(0, -1);
  if (threeRe && threeRe.test(host)) host = host.replace(/(.+)\\.([^.]+\\.[^.]+\\.[^.]+$)/, "$2");
  else host = host.replace(/(.+)\\.([^.]+\\.[^.]+$)/, "$2");
  if (host.indexOf("www.") === 0) host = host.slice(4);
  return host;
}

function matchPac(host, p) {
  if (p.extra && p.extra[host]) return true;
  if (p.extraList) {
    for (var e = 0; e < p.extraList.length; e++) {
      var d = p.extraList[e];
      if (d && host.length > d.length && host.charCodeAt(host.length - d.length - 1) === 46 && host.indexOf(d, host.length - d.length) === host.length - d.length) return true;
    }
  }
  if (p.idx) {
    var shost = toShortHost(host, p.threeRe);
    var dot = shost.lastIndexOf(".");
    if (dot >= 1) {
      var name = p.patterns ? applyPatterns(shost.slice(0, dot), p.patterns, p.patKeys) : shost.slice(0, dot);
      var names = p.idx[shost.slice(dot + 1)];
      if (names && names[name]) return true;
    }
  }
  return false;
}

function FindProxyForURL(url, host) {
  if (!host) return "DIRECT";
  host = host.toLowerCase();
  if (host.charAt(0) === "[" && host.charAt(host.length - 1) === "]") host = host.slice(1, -1);
  if (host.charCodeAt(host.length - 1) === 46) host = host.slice(0, -1);
  if (host.charCodeAt(0) === 46) host = host.slice(1);

  if (host === "cp.cloudflare.com") {
    var probeIdx = url.indexOf("__deviate_probe=");
    if (probeIdx !== -1) {
      var probeId = url.substring(probeIdx + 16).split("&")[0];
      return probeProxies[probeId] || "PROXY 0.0.0.0:0";
    }
  }

  if (viaProxy[host]) return PROXY;
  if ((hasDS ? matchMaps(host, dE, dS) : dE[host]) || (hasDIp && dIp[host])) return "DIRECT";
  if ((hasPS ? matchMaps(host, pE, pS) : pE[host]) || (hasPIp && pIp[host])) return PROXY;

  var isIpv4 = /^(?:\\d{1,3}\\.){3}\\d{1,3}$/.test(host);
  if (pCidr.length && isIpv4) {
    if (matchCidrs(ipToInt(host), pCidr)) return PROXY;
  }

  if (pacLists.length) {
    for (var i = 0; i < pacLists.length; i++) {
      if (matchPac(host, pacLists[i])) return PROXY;
    }
  }

  if (hasIpRules && !isIpv4 && host.indexOf(":") === -1 && typeof dnsResolve === "function") {
    try {
      var resolved = dnsResolve(host);
      if (resolved) {
        if (hasDIp && dIp[resolved]) return "DIRECT";
        if ((hasPIp && pIp[resolved]) || (pCidr.length && matchCidrs(ipToInt(resolved), pCidr))) return PROXY;
      }
    } catch (e) {}
  }

  return "DIRECT";
}`;
  }

  function generateProbePac(probeMap) {
    return `var probeProxies = ${JSON.stringify(probeMap || {})};
if (Object.setPrototypeOf) Object.setPrototypeOf(probeProxies, null);
function FindProxyForURL(url, host) {
  if (host && host.toLowerCase() === "cp.cloudflare.com") {
    var probeIdx = url.indexOf("__deviate_probe=");
    if (probeIdx !== -1) {
      var probeId = url.substring(probeIdx + 16).split("&")[0];
      return probeProxies[probeId] || "PROXY 0.0.0.0:0";
    }
  }
  return "DIRECT";
}`;
  }

  var api = { generatePacScript: generatePacScript, generateProbePac: generateProbePac };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.GeneratePac = api;
})(typeof self !== "undefined" ? self : this);
