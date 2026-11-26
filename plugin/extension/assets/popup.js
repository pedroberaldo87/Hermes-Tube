// node_modules/preact/dist/preact.module.js
var n;
var l$1;
var u$2;
var i$2;
var r$1;
var o$1;
var e$1;
var f$2;
var c$1;
var a$1;
var s$1;
var h$1;
var p$2;
var v$1;
var d$1 = {};
var w$1 = [];
var _ = /acit|ex(?:s|g|n|p|$)|rph|grid|ows|mnc|ntw|ine[ch]|zoo|^ord|itera/i;
var g = Array.isArray;
function m$1(n, l) {
	for (var u in l) n[u] = l[u];
	return n;
}
function b(n) {
	n && n.parentNode && n.parentNode.removeChild(n);
}
function k$1(l, u, t) {
	var i, r, o, e = {};
	for (o in u) "key" == o ? i = u[o] : "ref" == o ? r = u[o] : e[o] = u[o];
	if (arguments.length > 2 && (e.children = arguments.length > 3 ? n.call(arguments, 2) : t), "function" == typeof l && null != l.defaultProps) for (o in l.defaultProps) void 0 === e[o] && (e[o] = l.defaultProps[o]);
	return x(l, e, i, r, null);
}
function x(n, t, i, r, o) {
	var e = {
		type: n,
		props: t,
		key: i,
		ref: r,
		__k: null,
		__: null,
		__b: 0,
		__e: null,
		__c: null,
		constructor: void 0,
		__v: null == o ? ++u$2 : o,
		__i: -1,
		__u: 0
	};
	return null == o && null != l$1.vnode && l$1.vnode(e), e;
}
function S(n) {
	return n.children;
}
function C$1(n, l) {
	this.props = n, this.context = l;
}
function $(n, l) {
	if (null == l) return n.__ ? $(n.__, n.__i + 1) : null;
	for (var u; l < n.__k.length; l++) if (null != (u = n.__k[l]) && null != u.__e) return u.__e;
	return "function" == typeof n.type ? $(n) : null;
}
function I(n) {
	if (n.__P && n.__d) {
		var u = n.__v, t = u.__e, i = [], r = [], o = m$1({}, u);
		o.__v = u.__v + 1, l$1.vnode && l$1.vnode(o), q$1(n.__P, o, u, n.__n, n.__P.namespaceURI, 32 & u.__u ? [t] : null, i, null == t ? $(u) : t, !!(32 & u.__u), r), o.__v = u.__v, o.__.__k[o.__i] = o, D$1(i, o, r), u.__e = u.__ = null, o.__e != t && P$1(o);
	}
}
function P$1(n) {
	if (null != (n = n.__) && null != n.__c) return n.__e = n.__c.base = null, n.__k.some(function(l) {
		if (null != l && null != l.__e) return n.__e = n.__c.base = l.__e;
	}), P$1(n);
}
function A$1(n) {
	(!n.__d && (n.__d = !0) && i$2.push(n) && !H.__r++ || r$1 != l$1.debounceRendering) && ((r$1 = l$1.debounceRendering) || o$1)(H);
}
function H() {
	try {
		for (var n, l = 1; i$2.length;) i$2.length > l && i$2.sort(e$1), n = i$2.shift(), l = i$2.length, I(n);
	} finally {
		i$2.length = H.__r = 0;
	}
}
function L(n, l, u, t, i, r, o, e, f, c, a) {
	var s, h, p, v, y, _, g = t && t.__k || w$1, m = l.length;
	for (f = T$1(u, l, g, f, m), s = 0; s < m; s++) null != (p = u.__k[s]) && (h = -1 != p.__i && g[p.__i] || d$1, p.__i = s, _ = q$1(n, p, h, i, r, o, e, f, c, a), v = p.__e, p.ref && h.ref != p.ref && (h.ref && J(h.ref, null, p), a.push(p.ref, p.__c || v, p)), null == y && null != v && (y = v), 4 & p.__u ? (f = j$1(p, f, n), h.__e && (h.__e = null)) : "function" == typeof p.type && void 0 !== _ ? f = _ : v && (f = v.nextSibling), p.__u &= -7);
	return u.__e = y, f;
}
function T$1(n, l, u, t, i) {
	var r, o, e, f, c, a = u.length, s = a, h = 0;
	for (n.__k = new Array(i), r = 0; r < i; r++) null != (o = l[r]) && "boolean" != typeof o && "function" != typeof o ? ("string" == typeof o || "number" == typeof o || "bigint" == typeof o || o.constructor == String ? o = n.__k[r] = x(null, o, null, null, null) : g(o) ? o = n.__k[r] = x(S, { children: o }, null, null, null) : void 0 === o.constructor && o.__b > 0 ? o = n.__k[r] = x(o.type, o.props, o.key, o.ref ? o.ref : null, o.__v) : n.__k[r] = o, f = r + h, o.__ = n, o.__b = n.__b + 1, e = null, -1 != (c = o.__i = O(o, u, f, s)) && (s--, (e = u[c]) && (e.__u |= 2)), null == e || null == e.__v ? (-1 == c && (i > a ? h-- : i < a && h++), "function" != typeof o.type && (o.__u |= 4)) : c != f && (c == f - 1 ? h-- : c == f + 1 ? h++ : (c > f ? h-- : h++, o.__u |= 4))) : n.__k[r] = null;
	if (s) for (r = 0; r < a; r++) null != (e = u[r]) && 0 == (2 & e.__u) && (e.__e == t && (t = $(e)), K(e, e));
	return t;
}
function j$1(n, l, u) {
	var t, i;
	if ("function" == typeof n.type) {
		for (t = n.__k, i = 0; t && i < t.length; i++) t[i] && (t[i].__ = n, l = j$1(t[i], l, u));
		return l;
	}
	n.__e != l && (l && n.type && !l.parentNode && (l = $(n)), l = u.insertBefore(n.__e, l || null));
	do
		l = l && l.nextSibling;
	while (null != l && 8 == l.nodeType);
	return l;
}
function O(n, l, u, t) {
	var i, r, o, e = n.key, f = n.type, c = l[u], a = null != c && 0 == (2 & c.__u);
	if (null === c && null == e || a && e == c.key && f == c.type) return u;
	if (t > (a ? 1 : 0)) {
		for (i = u - 1, r = u + 1; i >= 0 || r < l.length;) if (null != (c = l[o = i >= 0 ? i-- : r++]) && 0 == (2 & c.__u) && e == c.key && f == c.type) return o;
	}
	return -1;
}
function z$1(n, l, u) {
	"-" == l[0] ? n.setProperty(l, null == u ? "" : u) : n[l] = null == u ? "" : "number" != typeof u || _.test(l) ? u : u + "px";
}
function N(n, l, u, t, i) {
	var r, o;
	n: if ("style" == l) if ("string" == typeof u) n.style.cssText = u;
	else {
		if ("string" == typeof t && (n.style.cssText = t = ""), t) for (l in t) u && l in u || z$1(n.style, l, "");
		if (u) for (l in u) t && u[l] == t[l] || z$1(n.style, l, u[l]);
	}
	else if ("o" == l[0] && "n" == l[1]) r = l != (l = l.replace(s$1, "$1")), o = l.toLowerCase(), l = o in n || "onFocusOut" == l || "onFocusIn" == l ? o.slice(2) : l.slice(2), n.l || (n.l = {}), n.l[l + r] = u, u ? t ? u[a$1] = t[a$1] : (u[a$1] = h$1, n.addEventListener(l, r ? v$1 : p$2, r)) : n.removeEventListener(l, r ? v$1 : p$2, r);
	else {
		if ("http://www.w3.org/2000/svg" == i) l = l.replace(/xlink(H|:h)/, "h").replace(/sName$/, "s");
		else if ("width" != l && "height" != l && "href" != l && "list" != l && "form" != l && "tabIndex" != l && "download" != l && "rowSpan" != l && "colSpan" != l && "role" != l && "popover" != l && l in n) try {
			n[l] = null == u ? "" : u;
			break n;
		} catch (n) {}
		"function" == typeof u || (null == u || !1 === u && "-" != l[4] ? n.removeAttribute(l) : n.setAttribute(l, "popover" == l && 1 == u ? "" : u));
	}
}
function V(n) {
	return function(u) {
		if (this.l) {
			var t = this.l[u.type + n];
			if (null == u[c$1]) u[c$1] = h$1++;
			else if (u[c$1] < t[a$1]) return;
			return t(l$1.event ? l$1.event(u) : u);
		}
	};
}
function q$1(n, u, t, i, r, o, e, f, c, a) {
	var s, h, p, v, y, d, _, k, x, M, I, P, A, H, T, j, F = u.type;
	if (void 0 !== u.constructor) return null;
	128 & t.__u && (c = !!(32 & t.__u), o = [f = u.__e = t.__e]), (s = l$1.__b) && s(u);
	n: if ("function" == typeof F) {
		h = e.length;
		try {
			if (x = u.props, M = F.prototype && F.prototype.render, I = (s = F.contextType) && i[s.__c], P = s ? I ? I.props.value : s.__ : i, t.__c ? k = (p = u.__c = t.__c).__ = p.__E : (M ? u.__c = p = new F(x, P) : (u.__c = p = new C$1(x, P), p.constructor = F, p.render = Q$1), I && I.sub(p), p.state || (p.state = {}), p.__n = i, v = p.__d = !0, p.__h = [], p._sb = []), M && null == p.__s && (p.__s = p.state), M && null != F.getDerivedStateFromProps && (p.__s == p.state && (p.__s = m$1({}, p.__s)), m$1(p.__s, F.getDerivedStateFromProps(x, p.__s))), y = p.props, d = p.state, p.__v = u, v) M && null == F.getDerivedStateFromProps && null != p.componentWillMount && p.componentWillMount(), M && null != p.componentDidMount && p.__h.push(p.componentDidMount);
			else {
				if (M && null == F.getDerivedStateFromProps && x !== y && null != p.componentWillReceiveProps && p.componentWillReceiveProps(x, P), u.__v == t.__v || !p.__e && null != p.shouldComponentUpdate && !1 === p.shouldComponentUpdate(x, p.__s, P)) {
					u.__v != t.__v && (p.props = x, p.state = p.__s, p.__d = !1), u.__e = t.__e, u.__k = t.__k, u.__k.some(function(n) {
						n && (n.__ = u);
					}), w$1.push.apply(p.__h, p._sb), p._sb = [], p.__h.length && e.push(p), f = $(t);
					break n;
				}
				null != p.componentWillUpdate && p.componentWillUpdate(x, p.__s, P), M && null != p.componentDidUpdate && p.__h.push(function() {
					p.componentDidUpdate(y, d, _);
				});
			}
			if (p.context = P, p.props = x, p.__P = n, p.__e = !1, A = l$1.__r, H = 0, M) p.state = p.__s, p.__d = !1, A && A(u), s = p.render(p.props, p.state, p.context), w$1.push.apply(p.__h, p._sb), p._sb = [];
			else do
				p.__d = !1, A && A(u), s = p.render(p.props, p.state, p.context), p.state = p.__s;
			while (p.__d && ++H < 25);
			p.state = p.__s, null != p.getChildContext && (i = m$1(m$1({}, i), p.getChildContext())), M && !v && null != p.getSnapshotBeforeUpdate && (_ = p.getSnapshotBeforeUpdate(y, d)), T = null != s && s.type === S && null == s.key ? E(s.props.children) : s, f = L(n, g(T) ? T : [T], u, t, i, r, o, e, f, c, a), p.base = u.__e, u.__u &= -161, p.__h.length && e.push(p), k && (p.__E = p.__ = null);
		} catch (n) {
			if (e.length = h, u.__v = null, c || null != o) {
				if (n.then) {
					for (u.__u |= c ? 160 : 128; f && 8 == f.nodeType && f.nextSibling;) f = f.nextSibling;
					null != o && (o[o.indexOf(f)] = null), u.__e = f;
				} else if (null != o) for (j = o.length; j--;) b(o[j]);
			} else u.__e = t.__e;
			u.__k ??= t.__k || [], n.then || B$1(u), l$1.__e(n, u, t);
		}
	} else null == o && u.__v == t.__v ? (u.__k = t.__k, u.__e = t.__e) : f = u.__e = G(t.__e, u, t, i, r, o, e, c, a);
	return (s = l$1.diffed) && s(u), 128 & u.__u ? void 0 : f;
}
function B$1(n) {
	n && (n.__c && (n.__c.__e = !0), n.__k && n.__k.some(B$1));
}
function D$1(n, u, t) {
	for (var i = 0; i < t.length; i++) J(t[i], t[++i], t[++i]);
	l$1.__c && l$1.__c(u, n), n.some(function(u) {
		try {
			n = u.__h, u.__h = [], n.some(function(n) {
				n.call(u);
			});
		} catch (n) {
			l$1.__e(n, u.__v);
		}
	});
}
function E(n) {
	return "object" != typeof n || null == n || n.__b > 0 ? n : g(n) ? n.map(E) : void 0 !== n.constructor ? null : m$1({}, n);
}
function G(u, t, i, r, o, e, f, c, a) {
	var s, h, p, v, y, w, _, m = i.props || d$1, k = t.props, x = t.type;
	if ("svg" == x ? o = "http://www.w3.org/2000/svg" : "math" == x ? o = "http://www.w3.org/1998/Math/MathML" : o || (o = "http://www.w3.org/1999/xhtml"), null != e) {
		for (s = 0; s < e.length; s++) if ((y = e[s]) && "setAttribute" in y == !!x && (x ? y.localName == x : 3 == y.nodeType)) {
			u = y, e[s] = null;
			break;
		}
	}
	if (null == u) {
		if (null == x) return document.createTextNode(k);
		u = document.createElementNS(o, x, k.is && k), c && (l$1.__m && l$1.__m(t, e), c = !1), e = null;
	}
	if (null == x) m === k || c && u.data == k || (u.data = k);
	else {
		if (e = "textarea" == x && null != k.defaultValue ? null : e && n.call(u.childNodes), !c && null != e) for (m = {}, s = 0; s < u.attributes.length; s++) m[(y = u.attributes[s]).name] = y.value;
		for (s in m) y = m[s], "dangerouslySetInnerHTML" == s ? p = y : "children" == s || s in k || "value" == s && "defaultValue" in k || "checked" == s && "defaultChecked" in k || N(u, s, null, y, o);
		for (s in k) y = k[s], "children" == s ? v = y : "dangerouslySetInnerHTML" == s ? h = y : "value" == s ? w = y : "checked" == s ? _ = y : c && "function" != typeof y || m[s] === y || N(u, s, y, m[s], o);
		if (h) c || p && (h.__html == p.__html || h.__html == u.innerHTML) || (u.innerHTML = h.__html), t.__k = [];
		else if (p && (u.innerHTML = ""), L("template" == t.type ? u.content : u, g(v) ? v : [v], t, i, r, "foreignObject" == x ? "http://www.w3.org/1999/xhtml" : o, e, f, e ? e[0] : i.__k && $(i, 0), c, a), null != e) for (s = e.length; s--;) b(e[s]);
		c && "textarea" != x || (s = "value", "progress" == x && null == w ? u.removeAttribute("value") : null != w && (w !== u[s] || "progress" == x && !w || "option" == x && w != m[s]) && N(u, s, w, m[s], o), s = "checked", null != _ && _ != u[s] && N(u, s, _, m[s], o));
	}
	return u;
}
function J(n, u, t) {
	try {
		if ("function" == typeof n) {
			var i = "function" == typeof n.__u;
			i && n.__u(), i && null == u || (n.__u = n(u));
		} else n.current = u;
	} catch (n) {
		l$1.__e(n, t);
	}
}
function K(n, u, t) {
	var i, r;
	if (l$1.unmount && l$1.unmount(n), (i = n.ref) && (i.current && i.current != n.__e || J(i, null, u)), null != (i = n.__c)) {
		if (i.componentWillUnmount) try {
			i.componentWillUnmount();
		} catch (n) {
			l$1.__e(n, u);
		}
		i.base = i.__P = i.__n = null;
	}
	if (i = n.__k) for (r = 0; r < i.length; r++) i[r] && K(i[r], u, t || "function" != typeof n.type);
	t || b(n.__e), n.__c = n.__ = n.__e = void 0;
}
function Q$1(n, l, u) {
	return this.constructor(n, u);
}
function R(u, t, i) {
	var r, o, e, f;
	t == document && (t = document.documentElement), l$1.__ && l$1.__(u, t), o = (r = "function" == typeof i) ? null : i && i.__k || t.__k, e = [], f = [], q$1(t, u = (!r && i || t).__k = k$1(S, null, [u]), o || d$1, d$1, t.namespaceURI, !r && i ? [i] : o ? null : t.firstChild ? n.call(t.childNodes) : null, e, !r && i ? i : o ? o.__e : t.firstChild, r, f), D$1(e, u, f), u.props.children = null;
}
n = w$1.slice, l$1 = { __e: function(n, l, u, t) {
	for (var i, r, o; l = l.__;) if ((i = l.__c) && !i.__) try {
		if ((r = i.constructor) && null != r.getDerivedStateFromError && (i.setState(r.getDerivedStateFromError(n)), o = i.__d), null != i.componentDidCatch && (i.componentDidCatch(n, t || {}), o = i.__d), o) return i.__E = i;
	} catch (l) {
		n = l;
	}
	throw n;
} }, u$2 = 0, C$1.prototype.setState = function(n, l) {
	var u = null != this.__s && this.__s != this.state ? this.__s : this.__s = m$1({}, this.state);
	"function" == typeof n && (n = n(m$1({}, u), this.props)), n && m$1(u, n), null != n && this.__v && (l && this._sb.push(l), A$1(this));
}, C$1.prototype.forceUpdate = function(n) {
	this.__v && (this.__e = !0, n && this.__h.push(n), A$1(this));
}, C$1.prototype.render = S, i$2 = [], o$1 = "function" == typeof Promise ? Promise.prototype.then.bind(Promise.resolve()) : setTimeout, e$1 = function(n, l) {
	return n.__v.__b - l.__v.__b;
}, H.__r = 0, f$2 = Math.random().toString(8), c$1 = "__d" + f$2, a$1 = "__a" + f$2, s$1 = /(PointerCapture)$|Capture$/i, h$1 = 0, p$2 = V(!1), v$1 = V(!0);
// shared/api-types.ts
/** Every error code, in x-error-codes order. */
var ERROR_CODES = [
	"not_found",
	"conflict",
	"invalid",
	"unauthorized",
	"undo_refused",
	"approval_refused",
	"timeout",
	"busy",
	"llm_unavailable",
	"llm_invalid",
	"youtube_error",
	"http_error",
	"origin_forbidden",
	"origin_required",
	"origin_mismatch",
	"host_forbidden",
	"plugin_disabled",
	"no_active_code",
	"invalid_code",
	"expired",
	"used",
	"locked",
	"invite_refused",
	"ext_endpoint_down",
	"internal"
];
// extension/src/lib/envelope.ts
function fail(code, message, extra = {}) {
	const error = {
		code,
		message
	};
	if (extra.reason !== void 0) error.reason = extra.reason;
	if (extra.details !== void 0) error.details = extra.details;
	return {
		ok: false,
		error
	};
}
var CODES = new Set(ERROR_CODES);
/** Does the value have the shape of a contract envelope? (decided by the body, not the HTTP status) */
function isEnvelope(v) {
	if (!v || typeof v !== "object") return false;
	const e = v;
	if (e.ok === true) return "data" in e;
	if (e.ok !== false || !e.error || typeof e.error !== "object") return false;
	const err = e.error;
	return typeof err.code === "string" && CODES.has(err.code) && typeof err.message === "string";
}
/** Short message for any exception (no stack). */
function errorMessage(e) {
	if (e instanceof Error) return e.message || e.name;
	return String(e);
}
// extension/src/lib/routes.ts
var exhaustive = () => (list) => list;
exhaustive()([
	"GET /health",
	"POST /pair/complete",
	"POST /pair/invite",
	"GET /ext/package",
	"POST /ext/unpair",
	"POST /ext/uninstall-key",
	"GET /ext/uninstalled",
	"GET /ext/state",
	"POST /ext/sync/subscriptions",
	"POST /ext/sync/watch",
	"GET /ext/feed",
	"POST /ext/videos/state",
	"POST /ext/read",
	"GET /ext/queue",
	"POST /ext/queue/{id}/result",
	"GET /ext/search-jobs",
	"POST /ext/search-jobs/{id}/result",
	"GET /ext/library",
	"GET /ext/channels/{id}",
	"PATCH /ext/channels/{id}",
	"POST /ext/channels/follow",
	"POST /ext/folders",
	"PATCH /ext/folders/{id}",
	"POST /ext/folders/reorder",
	"POST /ext/changes/{id}/undo",
	"GET /ext/prefs",
	"PATCH /ext/prefs",
	"GET /ext/playlists",
	"POST /ext/playlists/{id}/items"
]);
exhaustive()([
	"pair.submit",
	"pair.invite",
	"pair.unpair",
	"update.open",
	"update.fetch",
	"conn.status",
	"state.get",
	"feed.get",
	"videos.state",
	"read.mark",
	"sync.subscriptions",
	"sync.watch",
	"sync.now",
	"queue.stop",
	"queue.resume",
	"library.get",
	"channel.get",
	"channel.update",
	"channel.follow",
	"folder.create",
	"folder.update",
	"folders.reorder",
	"change.undo",
	"prefs.get",
	"prefs.set",
	"playlists.get",
	"playlist.add"
]);
exhaustive()([
	"queue.execute",
	"search.extract",
	"scrape.subscriptions"
]);
// extension/src/background/update.ts
/** `true` when the popup page was opened as the update page (by its query string). */
function isUpdateSurface(search) {
	return new URLSearchParams(search).get("update") === "1";
}
// shared/ext-messages.ts
/**
* Keys in chrome.storage.local (Hermes is the source of truth; here only cache and the connection's non-secret
* fields). The pairing's token is not here: it lives in the extension's own IndexedDB (`extension/src/lib/token-store.ts`).
*/
var STORAGE_KEYS = {
	/**
	* `{ port, device_id, paired_at, auth?, cred, status? }` (`StoredRecord`, `extension/src/lib/client.ts`): the connection
	* without its token; `cred` is the non-secret id of the token kept in `lib/token-store`. Never log the token.
	*/
	connection: "conn",
	/** last `ExtState` + `fetched_at` (ms). */
	stateCache: "state_cache",
	/** local queue of `WatchEvent`s not sent yet. */
	watchOutbox: "watch_outbox",
	/** `SyncStatus` of the last subscriptions sync (the popup reads it; the service worker dies). */
	syncStatus: "sync_status",
	/** scraped batch not sent yet (resend; after 15 min it goes as `partial`). */
	syncPending: "sync_pending",
	/** sync in progress (tab, start) — to close an orphan tab when the service worker restarts. */
	syncRun: "sync_run",
	/** history events refused by the server (`invalid`): diagnostics, never resent. */
	watchRejected: "watch_rejected",
	/** `{ device_name, paired_at }` of the current pairing (pairing writes it, the popup shows it). */
	pairInfo: "pair_info",
	/** port chosen in the popup's "advanced" (absent = automatic discovery). */
	pairPort: "pair_port",
	/** `QueueProgress` of the unsubscribe queue (the executor writes it, the popup shows it) + item in progress. */
	queueRun: "queue_run",
	/** `{ stopped, by, at }` — "Stop" (popup/notice on the page). It only stops; never tells anything to run. */
	queueCtl: "queue_ctl",
	/** items already started: never run again. */
	queueLedger: "queue_ledger",
	/** folders open in the youtube.com sidebar (`{expanded: string[]}`). */
	sidebarTree: "sidebar_tree",
	/**
	* `BarUiState`: what only this browser remembers about the bar (block collapsed, dock open). The synced preferences
	* (position, only favorites) live in the plugin (`ExtState.prefs`), never here.
	*/
	barUi: "bar_ui",
	/**
	* `InviteRecord`: what became of the invitation in the extension package (a short hash of the ticket, never the
	* ticket), so a used or refused one is never sent again.
	*/
	invite: "invite_state"
};
// extension/src/background/welcome.ts
/** `true` when the popup page was opened as the first-load tab (by its query string). */
function isWelcomeSurface(search) {
	return new URLSearchParams(search).get("welcome") === "1";
}
// node_modules/preact/hooks/dist/hooks.module.js
var t$1;
var r;
var u$1;
var i$1;
var o = 0;
var f$1 = [];
var c = l$1;
var e = c.__b;
var a = c.__r;
var v = c.diffed;
var l = c.__c;
var m = c.unmount;
var p$1 = c.__;
function s(n, t) {
	c.__h && c.__h(r, n, o || t), o = 0;
	var u = r.__H || (r.__H = {
		__: [],
		__h: []
	});
	return n >= u.__.length && u.__.push({}), u.__[n];
}
function d(n) {
	return o = 1, y(D, n);
}
function y(n, u, i) {
	var o = s(t$1++, 2);
	if (o.t = n, !o.__c && (o.__ = [i ? i(u) : D(void 0, u), function(n) {
		var t = o.__N ? o.__N[0] : o.__[0], r = o.t(t, n);
		t !== r && (o.__N = [r, o.__[1]], o.__c.setState({}));
	}], o.__c = r, !r.__f)) {
		var f = function(n, t, r) {
			if (!o.__c.__H) return !0;
			var u = !1, i = o.__c.props !== n;
			if (o.__c.__H.__.some(function(n) {
				if (n.__N) {
					u = !0;
					var t = n.__[0];
					n.__ = n.__N, n.__N = void 0, t !== n.__[0] && (i = !0);
				}
			}), c) {
				var f = c.call(this, n, t, r);
				return u ? f || i : f;
			}
			return !u || i;
		};
		r.__f = !0;
		var c = r.shouldComponentUpdate, e = r.componentWillUpdate;
		r.componentWillUpdate = function(n, t, r) {
			if (this.__e) {
				var u = c;
				c = void 0, f(n, t, r), c = u;
			}
			e && e.call(this, n, t, r);
		}, r.shouldComponentUpdate = f;
	}
	return o.__N || o.__;
}
function h(n, u) {
	var i = s(t$1++, 3);
	!c.__s && C(i.__H, u) && (i.__ = n, i.u = u, r.__H.__h.push(i));
}
function A(n) {
	return o = 5, T(function() {
		return { current: n };
	}, []);
}
function T(n, r) {
	var u = s(t$1++, 7);
	return C(u.__H, r) && (u.__ = n(), u.__H = r, u.__h = n), u.__;
}
function q(n, t) {
	return o = 8, T(function() {
		return n;
	}, t);
}
function j() {
	for (var n; n = f$1.shift();) {
		var t = n.__H;
		if (n.__P && t) try {
			t.__h.some(z), t.__h.some(B), t.__h = [];
		} catch (r) {
			t.__h = [], c.__e(r, n.__v);
		}
	}
}
c.__b = function(n) {
	r = null, e && e(n);
}, c.__ = function(n, t) {
	n && t.__k && t.__k.__m && (n.__m = t.__k.__m), p$1 && p$1(n, t);
}, c.__r = function(n) {
	a && a(n), t$1 = 0;
	var i = (r = n.__c).__H;
	i && (u$1 === r ? (i.__h = [], r.__h = [], i.__.some(function(n) {
		n.__N && (n.__ = n.__N), n.u = n.__N = void 0;
	})) : (i.__h.some(z), i.__h.some(B), i.__h = [], t$1 = 0)), u$1 = r;
}, c.diffed = function(n) {
	v && v(n);
	var t = n.__c;
	t && t.__H && (t.__H.__h.length && (1 !== f$1.push(t) && i$1 === c.requestAnimationFrame || ((i$1 = c.requestAnimationFrame) || w)(j)), t.__H.__.some(function(n) {
		n.u && (n.__H = n.u, n.u = void 0);
	})), u$1 = r = null;
}, c.__c = function(n, t) {
	t.some(function(n) {
		try {
			n.__h.some(z), n.__h = n.__h.filter(function(n) {
				return !n.__ || B(n);
			});
		} catch (r) {
			t.some(function(n) {
				n.__h && (n.__h = []);
			}), t = [], c.__e(r, n.__v);
		}
	}), l && l(n, t);
}, c.unmount = function(n) {
	m && m(n);
	var t, r = n.__c;
	r && r.__H && (r.__H.__.some(function(n) {
		try {
			z(n);
		} catch (n) {
			t = n;
		}
	}), r.__H = void 0, t && c.__e(t, r.__v));
};
var k = "function" == typeof requestAnimationFrame;
function w(n) {
	var t, r = function() {
		clearTimeout(u), k && cancelAnimationFrame(t), setTimeout(n);
	}, u = setTimeout(r, 35);
	k && (t = requestAnimationFrame(r));
}
function z(n) {
	var t = r, u = n.__c;
	"function" == typeof u && (n.__c = void 0, u()), r = t;
}
function B(n) {
	var t = r;
	n.__c = n.__(), r = t;
}
function C(n, t) {
	return !n || n.length !== t.length || t.some(function(t, r) {
		return t !== n[r];
	});
}
function D(n, t) {
	return "function" == typeof t ? t(n) : t;
}
// shared/ids.ts
var PLUGIN_ID = "hermes-tube";
/** Owner of each page in contract/owners.yaml (desktop_routes). */
var DESKTOP_ROUTES = {
	home: `/${PLUGIN_ID}`,
	manage: `/${PLUGIN_ID}/manage`,
	cleanup: `/${PLUGIN_ID}/cleanup`,
	extras: `/${PLUGIN_ID}/extras`
};
var EXT_PORT_BASE = 47615;
/** The 10 ports the extension scans with `GET /health` (keeps `service === PLUGIN_ID`). */
var EXT_PORTS = Array.from({ length: 10 }, (_, i) => EXT_PORT_BASE + i);
/** This computer, as the extension names it (`127.0.0.1`, or `localhost` typed by the person). */
function isLoopback(host) {
	return host === "127.0.0.1" || host === "localhost";
}
/**
* A literal private IPv4 address (10/8, 172.16/12, 192.168/16) in plain dotted decimal: four parts of 0–255, no
* leading zero, nothing around it. Never a name, never a shortened or hex form (the browser would read those as
* another address).
*/
function isPrivateIPv4(host) {
	if (typeof host !== "string" || !/^(?:0|[1-9]\d{0,2})(?:\.(?:0|[1-9]\d{0,2})){3}$/.test(host)) return false;
	const [a, b, c, d] = host.split(".").map(Number);
	if ([
		a,
		b,
		c,
		d
	].some((n) => n > 255)) return false;
	return a === 10 || a === 172 && b >= 16 && b <= 31 || a === 192 && b === 168;
}
// extension/src/lib/i18n.ts
var CATALOGS = {
	en: {
		common: {
			reconnect_open_hermes: "Open Hermes to reconnect",
			unpaired: "Not connected to Hermes yet",
			unauthorized: "Hermes did not accept this browser. Pair again.",
			connected: "Connected to Hermes",
			connected_port: "Connected to Hermes (port {port})",
			timeout: "Hermes took too long to answer",
			error: "Something went wrong talking to Hermes",
			invalid_response: "Unexpected answer from Hermes",
			server_unverified: "The program answering on this port could not prove it is your Hermes, so the extension did not send anything. Open Hermes, or pair again.",
			server_outdated: "Hermes needs a newer version of the HermesTube plugin to pair with this extension.",
			code_mismatch: "The code did not match the one Hermes is showing.",
			plugin_absent: "HermesTube is not installed or is turned off in the Hermes this browser connects to."
		},
		popup: {
			app_name: "HermesTube",
			loading: "Loading…",
			pill_connected: "Connected",
			pill_checking: "Checking…",
			pill_unpaired: "Not connected",
			pill_reconnect_needed: "Hermes closed",
			pill_unauthorized: "Pairing refused",
			pill_error: "Needs attention",
			tagline: "Connect this browser to Hermes to organize your YouTube subscriptions.",
			code_label: "Pairing code",
			code_hint: "6 digits, shown in Hermes. Pasting works.",
			connect: "Connect",
			pairing: "Looking for Hermes…",
			where_code: "Where do I find the code?",
			where_step1: "Open the Hermes desktop app.",
			where_step2: "Open HermesTube in the Hermes sidebar.",
			where_step3: "Click “Pair now”. If you don't see it, open Manage, click “Connect a browser” and then “Connect”. A 6-digit code appears; it is valid for 5 minutes.",
			advanced: "Connect another way",
			another_computer: "Hermes on another computer: type the address and port that Hermes shows, then the code.",
			address_label: "Hermes address",
			address_placeholder: "automatic",
			address_hint: "Leave empty to find Hermes on this computer by itself.",
			address_invalid: "Use the address Hermes shows, like 192.168.1.20:47615, or one on this computer, like 127.0.0.1:47615.",
			err_invalid_code_one: "Wrong code. {count} attempt left.",
			err_invalid_code_other: "Wrong code. {count} attempts left.",
			err_invalid_code: "Wrong code. Check the digits in Hermes.",
			err_expired: "This code has expired (each code lasts 5 minutes). Get a new one in Hermes.",
			err_used: "This code was already used. Get a new one in Hermes.",
			err_locked: "Too many wrong tries, so the code was blocked. Get a new one in Hermes.",
			err_no_active_code: "Hermes is open but has no active code. Open HermesTube and click “Pair now”, or “Connect a browser” in Manage.",
			err_ext_endpoint_down: "Can't find Hermes. Open Hermes and the plugin page, then try again. If Hermes is on another computer, check the address and that Hermes is open to your network.",
			err_invalid: "The code has 6 digits.",
			err_timeout: "Hermes took too long to answer. Try again.",
			err_plugin_disabled: "The plugin is turned off in Hermes. Turn it on and try again.",
			err_refused: "Hermes refused this browser. Get a new code and try again.",
			err_other: "Couldn't connect. Try again.",
			err_server_unverified: "Something at that address answered instead of Hermes, so the code was not used. Open Hermes Desktop on the pairing screen and try again.",
			err_server_outdated: "Update the HermesTube plugin in Hermes, then pair again.",
			this_browser: "This browser",
			paired_on: "Paired {date}",
			seen: "Hermes answered {when}",
			details: "Details",
			details_address: "Address: {address}",
			details_device: "Device: {id}",
			just_now: "just now",
			last_sync: "Last sync",
			sync_never: "Not synced yet.",
			sync_channels_one: "{count} channel",
			sync_channels_other: "{count} channels",
			sync_complete: "full list",
			sync_partial: "partial",
			sync_partial_note: "Partial list: nothing was marked as unsubscribed.",
			sync_last_ok: "Last successful sync: {when}.",
			sync_never_ok: "No successful sync yet.",
			needs_visible: "Needs a visible sync: in the background, YouTube didn't load the whole list. Click “Sync now”.",
			reason_scroll_stalled: "YouTube stopped loading the list before the end.",
			reason_timeout: "Reading the list took too long.",
			reason_logged_out: "It looks like you're not signed in to YouTube.",
			reason_missing_ids: "Some channels could not be identified and were left out.",
			reason_too_many: "More than 5000 channels: only the first ones were sent.",
			reason_stale: "The list was sent late, so it counts as partial.",
			reason_cancelled: "Reading was cancelled.",
			reason_aborted: "Reading was interrupted.",
			reason_empty: "The subscriptions page was empty.",
			reason_server_partial: "Many channels were missing from the list at once, so Hermes did not mark them as unsubscribed. Nothing changed on YouTube.",
			reason_other: "YouTube's page looked different than expected.",
			sync_err_tab_closed: "The YouTube tab was closed before the end.",
			sync_err_tab_timeout: "YouTube took too long to load your subscriptions.",
			sync_err_scrape_failed: "Couldn't read your subscriptions on YouTube.",
			sync_err_nothing_to_send: "No subscriptions found on the page.",
			sync_err_logged_out: "Sign in to YouTube in this browser to sync.",
			sync_err_ext_endpoint_down: "Hermes was closed; the list goes out when it's back.",
			sync_err_timeout: "Hermes took too long to answer; the list will be sent again.",
			sync_err_invalid: "Hermes rejected the list (extension bug).",
			sync_err_cancelled: "Sync cancelled; nothing was sent.",
			sync_err_unauthorized: "Hermes did not accept this browser.",
			sync_err_not_started: "The sync didn't start. Try again.",
			sync_err_other: "The sync failed.",
			sync_now: "Sync now",
			syncing: "Reading your subscriptions on YouTube…",
			syncing_since: "Started {when}.",
			syncing_note: "A YouTube tab stays open meanwhile. Nothing changes in your account.",
			open_hermes: "Open in Hermes",
			disconnect: "Disconnect",
			disconnect_title: "Disconnect this browser?",
			disconnect_body: "Hermes stops getting your subscriptions from here, and what the extension saved in this browser is erased. Nothing changes on YouTube.",
			cancel: "Cancel",
			disconnect_yes: "Disconnect",
			disconnecting: "Disconnecting…",
			problem_closed_title: "Hermes is closed",
			problem_closed_body: "Open Hermes and the plugin page. The extension reconnects by itself.",
			problem_unauthorized_title: "Hermes no longer recognizes this browser",
			problem_unauthorized_body: "The pairing was removed in Hermes. Pair again with a new code.",
			problem_unverified_title: "Hermes couldn't be confirmed",
			problem_logged_out_title: "Sign in to YouTube",
			problem_logged_out_body: "To read your subscriptions, sign in to your YouTube account in this browser. Then sync again.",
			problem_error_title: "Something is off with Hermes",
			problem_error_body: "Hermes answered with an error. Try again in a moment.",
			retry: "Try again",
			checking: "Checking…",
			pair_again: "Pair again",
			open_youtube: "Open YouTube",
			seen_last: "Hermes last answered {when}",
			queue_label: "Subscription changes",
			queue_waiting_one: "{count} approved unsubscribe is waiting",
			queue_waiting_other: "{count} approved unsubscribes are waiting",
			queue_waiting_changes_one: "{count} approved change is waiting",
			queue_waiting_changes_other: "{count} approved changes are waiting",
			queue_waiting_note: "Nothing changes on YouTube until you click Run now. A YouTube tab then opens and stays in view.",
			queue_waiting_more: "and {count} more",
			queue_waiting_resubscribe_item: "Resubscribe: {channel}",
			queue_run_now: "Run now",
			queue_not_now: "Not now",
			queue_starting: "Starting the approved queue…",
			queue_running_unsubscribe: "Unsubscribing {index} of {total} · {channel}",
			queue_running_resubscribe: "Resubscribing {index} of {total} · {channel}",
			queue_running_note: "Only what you approved in Hermes. A YouTube tab stays in view and closes by itself.",
			queue_stop: "Stop",
			queue_stopping: "Stopping after the current channel…",
			queue_stopped: "Queue stopped",
			queue_stopped_one: "Queue stopped · {count} left",
			queue_stopped_other: "Queue stopped · {count} left",
			queue_stopped_note: "Nothing else changes until you resume.",
			queue_stopped_tab: "The queue tab was closed, so the queue stopped. Nothing else changes until you resume.",
			queue_resume: "Resume",
			queue_resuming: "Resuming the queue…",
			queue_resuming_note: "It continues only with what you approved in Hermes.",
			queue_held_logged_out_title: "Queue on hold: you're signed out of YouTube",
			queue_held_logged_out_body: "Sign in to your YouTube account in this browser, then click Try again.",
			queue_held_challenge_title: "Queue on hold: YouTube verification",
			queue_held_challenge_body: "YouTube asked to confirm it's you. Open YouTube, complete the check, then click Try again.",
			queue_held_failures_title: "Queue on hold: two failures in a row",
			queue_held_failures_body: "The queue stopped so it doesn't keep failing. Check the channel on YouTube, then click Try again.",
			queue_held_cap_title: "Paused after {count} channels",
			queue_held_cap_body: "A short break between batches, so YouTube isn't rushed.",
			queue_held_until: "It tries again by itself {when}.",
			queue_held_cap_until: "It continues by itself {when}.",
			queue_retry: "Try again",
			queue_continue_now: "Continue now",
			queue_done_unsubscribe_one: "{count} unsubscribed",
			queue_done_unsubscribe_other: "{count} unsubscribed",
			queue_done_resubscribe_one: "{count} resubscribed",
			queue_done_resubscribe_other: "{count} resubscribed",
			queue_failed_one: "{count} failed",
			queue_failed_other: "{count} failed",
			queue_finished: "Finished {when}.",
			queue_err: "The extension didn't respond. Try again.",
			queue_reason_button_not_found: "The subscribe button didn't show up on the channel page.",
			queue_reason_confirm_not_found: "YouTube's confirmation didn't show up.",
			queue_reason_state_unchanged: "The button didn't change after the click; the next sync will check.",
			queue_reason_wrong_channel: "The page that opened wasn't this channel; nothing was clicked.",
			queue_reason_logged_out: "Signed out of YouTube.",
			queue_reason_challenge: "YouTube asked for a verification.",
			queue_reason_timeout: "YouTube took too long to respond.",
			queue_reason_stopped: "Stopped by you before the click.",
			queue_reason_interrupted: "The extension was interrupted midway; nothing is retried on its own.",
			queue_reason_tab_closed: "The tab was closed before the end.",
			queue_reason_invalid_item: "Invalid item; nothing was done.",
			queue_reason_page_error: "The YouTube page looked different than expected.",
			queue_reason_other: "Something unexpected happened on the page.",
			bar_title: "On YouTube",
			bar_position: "Where the bar goes",
			bar_left: "In YouTube's menu",
			bar_right: "Dock on the right",
			bar_off: "Hidden",
			bar_only_favorites: "Only favorites",
			bar_only_favorites_hint: "Shows only your favorite folders and the Favorites tab.",
			bar_error: "Couldn't save.",
			bar_shortcut: "Shortcut to open and close the bar: {keys}",
			bar_shortcut_none: "No shortcut set for the bar.",
			bar_shortcut_change: "Change shortcut",
			bar_error_unreachable: "Couldn't save: Hermes isn't answering. Check that it's open.",
			bar_error_plugin_absent: "Couldn't save: HermesTube isn't installed or is off in Hermes.",
			bar_error_unpaired: "Couldn't save: this browser isn't connected to Hermes.",
			invite_connecting: "Connecting to Hermes…",
			invite_failed: "The automatic connection didn't work. Connect with the code shown in Hermes.",
			invite_unreachable: "Hermes isn't answering yet. Open it and try again, or connect with the code.",
			invite_retry: "Try again",
			update_available: "Version {version} is ready.",
			update_button: "Update",
			update_title: "Update the extension",
			update_intro: "The new version is written into this extension's folder. Chrome asks for permission to save changes there on every update.",
			update_pick: "Choose the folder in Downloads",
			update_pick_hint: "A window opens in Downloads. Click the HermesTube Extension folder once (the one you dragged into Chrome), then click Select. When Chrome asks to save changes, click Save changes. Your connection and settings stay.",
			update_pick_here: "Choose the folder",
			update_pick_hint_here: "A window opens. Go to the HermesTube Extension folder at {path}, click it once, then click Select. When Chrome asks to save changes, click Save changes. Your connection and settings stay.",
			update_drop: "Or drag the HermesTube Extension folder onto this page.",
			update_dropped: "That's the right folder. Click Update now, then Save changes.",
			update_not_a_folder: "That's a file. Drag the HermesTube Extension folder (the one that appears when you open the .zip), not the .zip.",
			update_go: "Update now",
			update_checking: "Downloading and checking…",
			update_writing: "Updating…",
			update_done: "Updated. Restarting the extension…",
			update_wrong_folder: "That isn't this extension's folder. Choose the HermesTube Extension folder you dragged into Chrome. Nothing was changed.",
			update_denied: "Chrome didn't get permission to save changes. Nothing was changed. Try again and click Save changes.",
			update_bad_package: "The download didn't match what Hermes sent. Nothing was changed. Try again.",
			update_not_newer: "This extension is already up to date.",
			update_download_failed: "Couldn't get the new version from Hermes. Nothing was changed. Check that Hermes is open and try again.",
			update_write_failed: "The update stopped halfway. In Hermes, click Update the extension, then click Reload in chrome://extensions.",
			update_permissions_grow: "This version asks for more access than the extension has now, so it was not installed. Nothing was changed. To accept it, click Set up the extension in Hermes and load its folder in Chrome, which shows what it asks for.",
			update_unsupported: "This browser can't update the folder. In Hermes, click Update the extension, then click Reload in chrome://extensions.",
			update_retry: "Try again"
		},
		sync: {
			running: "Syncing subscriptions…",
			done_complete: "Subscriptions synced ({count} channels)",
			done_partial: "Partly synced ({count} channels); nothing was marked as unsubscribed",
			error_invalid: "Hermes rejected the list (extension bug); it will not be resent",
			error_unauthorized: "Hermes did not accept this browser. Pair again.",
			error_ext_endpoint_down: "Open Hermes to sync; the list will be sent when it is back",
			error_timeout: "Hermes took too long; the list will be sent again",
			error_tab_closed: "The subscriptions tab was closed before the end",
			error_tab_timeout: "YouTube took too long to load your subscriptions",
			error_scrape_failed: "Could not read your subscriptions on YouTube",
			error_nothing_to_send: "No subscriptions found. Are you signed in to YouTube?",
			error_logged_out: "Sign in to YouTube in this browser to sync your subscriptions",
			error_other: "Sync failed",
			done_partial_needs_visible: "Partly synced ({count} channels): YouTube did not load the whole list in the background. Use \"Sync now\" to read it all",
			error_cancelled: "Sync cancelled; nothing was sent",
			overlay_title: "Hermes is reading your subscriptions",
			overlay_count: "Channels read: {count}",
			overlay_safe: "Read-only: nothing is changed in your YouTube account.",
			overlay_keep: "Keep this tab in view; it closes by itself when done.",
			overlay_cancel: "Cancel"
		},
		queue: {
			overlay_title_unsubscribe: "Hermes is cancelling subscriptions you approved",
			overlay_title_resubscribe: "Hermes is resubscribing to channels you approved",
			progress_unsubscribe: "Unsubscribing {index} of {total} · {channel}",
			progress_resubscribe: "Resubscribing {index} of {total} · {channel}",
			overlay_note: "Only items you approved in Hermes. Keep this tab in view; it closes by itself.",
			overlay_stop: "Stop",
			overlay_stopped: "Stopping. Nothing else will be changed.",
			overlay_result_done: "Done · {channel}",
			overlay_result_failed: "Skipped · {channel} ({reason})",
			status_starting: "Starting the approved queue…",
			status_idle: "Queue: {done} done, {failed} failed",
			status_stopped: "Queue stopped by you. Resume it in the extension popup.",
			status_paused_logged_out: "Sign in to YouTube in this browser to continue the queue",
			status_paused_challenge: "YouTube asked for a verification; the queue is paused for a few hours",
			status_paused_failures: "Paused after 2 failures in a row; it will try again later",
			status_paused_cap: "Paused after {count} items; it continues in a few minutes",
			reason_none: "",
			reason_not_subscribed: "already not subscribed",
			reason_already_subscribed: "already subscribed",
			reason_button_not_found: "subscribe button not found",
			reason_confirm_not_found: "confirmation did not appear",
			reason_state_unchanged: "the button did not change",
			reason_wrong_channel: "the page is not this channel",
			reason_logged_out: "signed out of YouTube",
			reason_challenge: "YouTube asked for a verification",
			reason_timeout: "took too long",
			reason_stopped: "stopped",
			reason_interrupted: "interrupted",
			reason_tab_closed: "tab closed",
			reason_invalid_item: "invalid item",
			reason_page_error: "unexpected page"
		},
		sidebar: {
			title: "HermesTube",
			tab_all_new: "All new",
			tab_favorites: "Favorites",
			tree_label: "HermesTube tabs and folders",
			refreshing: "Checking for new videos…",
			new_count_one: "{count} new",
			new_count_other: "{count} new",
			none_new: "Nothing new",
			empty_hint: "Organize your channels into folders in Hermes",
			disconnected: "Open Hermes to reconnect",
			unauthorized: "Hermes no longer accepts this browser. Pair again from the extension icon.",
			conn_error: "Hermes is not answering right now",
			expand: "Expand",
			collapse: "Collapse",
			back: "Back",
			close: "Close",
			mark_read: "Mark as read",
			marked_read: "Marked as read",
			undo: "Undo",
			mark_failed: "Couldn't mark as read. Try again in a moment.",
			load_more: "Load more",
			more_error: "Couldn't load more",
			feed_empty: "Nothing new here",
			feed_empty_hint: "New videos from these channels will show up here.",
			feed_error: "Couldn't load the videos",
			feed_error_hint: "Check that Hermes is open.",
			retry: "Try again",
			settings: "Bar settings",
			settings_title: "Where the bar goes",
			pos_left: "In YouTube's menu",
			pos_right: "Dock on the right",
			pos_off: "Hidden",
			only_favorites: "Only favorites",
			off_note: "Hidden turns the bar off. You can turn it back on from the extension icon or in Hermes.",
			saving: "Saving…",
			save_failed: "Couldn't save.",
			fav_empty: "No favorite folders yet",
			fav_empty_hint: "Star a folder with Edit in this bar, or in Hermes, and it shows up here.",
			show_all: "Show everything",
			open_bar: "Open HermesTube",
			close_bar: "Close HermesTube",
			card_label: "This channel",
			card_unknown: "Not in HermesTube yet",
			rel_subscribed: "Subscribed",
			rel_followed: "Followed in HermesTube",
			follow: "Follow in HermesTube",
			following: "Following…",
			follow_hint: "This does not subscribe you on YouTube.",
			star_label: "Favorite: {name}",
			folder_label: "Folder",
			no_folder: "No folder",
			new_folder: "New folder…",
			new_folder_name: "New folder name",
			create: "Create",
			cancel: "Cancel",
			watch_later: "Watch later",
			add_playlist: "Add to playlist",
			playlists_label: "Your playlists",
			playlists_loading: "Loading playlists…",
			playlists_empty: "No playlists yet. Create one in Hermes.",
			playlists_error: "Couldn't load the playlists. Check that Hermes is open.",
			card_offline: "Open Hermes to use these actions.",
			card_unauthorized: "Pair this browser again from the extension icon to use these actions.",
			card_error: "Hermes couldn't look up this channel.",
			edit: "Edit",
			edit_title: "Edit folders and channels",
			edit_hint: "Drag a folder to reorder it, or a channel to move it. Alt and the arrow keys move a folder too.",
			edit_loading: "Loading your folders…",
			edit_error: "Couldn't load your folders. Check that Hermes is open.",
			move_up: "Move {name} up",
			move_down: "Move {name} down",
			move_to: "Move to…",
			move_to_label: "Move {name} to a folder",
			channels_one: "{count} channel",
			channels_other: "{count} channels",
			n_followed: "Following {name} in HermesTube.",
			n_starred: "{name} is now a favorite.",
			n_unstarred: "{name} is no longer a favorite.",
			n_moved: "Moved {name} to {folder}.",
			n_unfiled: "Moved {name} out of its folder.",
			n_created: "Created {folder} with {name} in it.",
			n_reordered: "Folders reordered.",
			n_later: "Saved to Watch later.",
			n_later_already: "Already in Watch later.",
			n_playlist: "Added to {name}.",
			n_playlist_already: "Already in {name}.",
			n_undone: "Change undone.",
			err_offline: "Nothing changed because Hermes is closed or not answering.",
			err_unauthorized: "Nothing changed because Hermes no longer accepts this browser.",
			err_not_found: "Nothing changed because this item is no longer in Hermes.",
			err_busy: "Nothing changed because Hermes is busy. Try again in a moment.",
			err_refused: "Nothing changed because Hermes refused the change.",
			err_video_unknown: "This video is not in HermesTube yet, so it can't go in a playlist.",
			undo_refused: "This change can only be undone in Hermes.",
			undo_not_undoable: "This was changed again since. Undo it in Hermes.",
			undo_other_actor: "This change was made in another browser. Undo it in Hermes.",
			pos_enter_hint: "With the keyboard, pick a place with the arrow keys and press Enter.",
			playlist_member: "{name}, already has this video",
			save_failed_unreachable: "Couldn't save: Hermes isn't answering. Check that it's open.",
			save_failed_plugin_absent: "Couldn't save: HermesTube isn't installed or is off in Hermes.",
			save_failed_unpaired: "Couldn't save: this browser isn't connected to Hermes. Open the extension to connect.",
			update_available: "A new version of the extension is ready ({version}).",
			update_button: "Update"
		}
	},
	"pt-BR": {
		common: {
			reconnect_open_hermes: "Abra o Hermes para reconectar",
			unpaired: "Ainda não conectado ao Hermes",
			unauthorized: "O Hermes não aceitou este navegador. Pareie de novo.",
			connected: "Conectado ao Hermes",
			connected_port: "Conectado ao Hermes (porta {port})",
			timeout: "O Hermes demorou demais para responder",
			error: "Algo deu errado na conversa com o Hermes",
			invalid_response: "Resposta inesperada do Hermes",
			server_unverified: "O programa que respondeu nesta porta não provou que é o seu Hermes, então a extensão não enviou nada. Abra o Hermes ou pareie de novo.",
			server_outdated: "O Hermes precisa de uma versão mais nova do plugin HermesTube para parear com esta extensão.",
			code_mismatch: "O código não bateu com o que o Hermes está mostrando.",
			plugin_absent: "O HermesTube não está instalado ou está desligado no Hermes ao qual este navegador se conecta."
		},
		popup: {
			app_name: "HermesTube",
			loading: "Carregando…",
			pill_connected: "Conectado",
			pill_checking: "Verificando…",
			pill_unpaired: "Não conectado",
			pill_reconnect_needed: "Hermes fechado",
			pill_unauthorized: "Pareamento recusado",
			pill_error: "Com problema",
			tagline: "Conecte este navegador ao Hermes para organizar suas inscrições do YouTube.",
			code_label: "Código de pareamento",
			code_hint: "6 dígitos, mostrados no Hermes. Dá para colar.",
			connect: "Conectar",
			pairing: "Procurando o Hermes…",
			where_code: "Onde acho o código?",
			where_step1: "Abra o Hermes Desktop.",
			where_step2: "Abra o HermesTube na barra lateral do Hermes.",
			where_step3: "Clique em “Parear agora”. Se não aparecer, abra Gerenciar, clique em “Conectar um navegador” e depois em “Conectar”. Aparece um código de 6 dígitos, que vale por 5 minutos.",
			advanced: "Conectar de outro jeito",
			another_computer: "Hermes em outro computador: digite o endereço e a porta que o Hermes mostra e depois o código.",
			address_label: "Endereço do Hermes",
			address_placeholder: "automático",
			address_hint: "Deixe vazio para a extensão achar o Hermes sozinha neste computador.",
			address_invalid: "Use o endereço que o Hermes mostra, como 192.168.1.20:47615, ou um deste computador, como 127.0.0.1:47615.",
			err_invalid_code_one: "Código errado. Resta {count} tentativa.",
			err_invalid_code_other: "Código errado. Restam {count} tentativas.",
			err_invalid_code: "Código errado. Confira os dígitos no Hermes.",
			err_expired: "Esse código expirou (cada código vale 5 minutos). Gere um novo no Hermes.",
			err_used: "Esse código já foi usado. Gere um novo no Hermes.",
			err_locked: "Muitas tentativas erradas: o código foi bloqueado. Gere um novo no Hermes.",
			err_no_active_code: "O Hermes está aberto, mas sem código ativo. Abra o HermesTube e clique em “Parear agora”, ou em “Conectar um navegador” em Gerenciar.",
			err_ext_endpoint_down: "Não achei o Hermes. Abra o Hermes e a página do plugin, e tente de novo. Se o Hermes estiver em outro computador, confira o endereço e se o Hermes está aberto para a sua rede.",
			err_invalid: "O código tem 6 dígitos.",
			err_timeout: "O Hermes demorou para responder. Tente de novo.",
			err_plugin_disabled: "O plugin está desligado no Hermes. Ligue-o e tente de novo.",
			err_refused: "O Hermes recusou este navegador. Gere um código novo e tente de novo.",
			err_other: "Não deu para conectar. Tente de novo.",
			err_server_unverified: "Outro programa nesse endereço respondeu no lugar do Hermes, então o código não foi usado. Abra o Hermes Desktop na tela de pareamento e tente de novo.",
			err_server_outdated: "Atualize o plugin HermesTube no Hermes e pareie de novo.",
			this_browser: "Este navegador",
			paired_on: "Pareado em {date}",
			seen: "Hermes respondeu {when}",
			details: "Detalhes",
			details_address: "Endereço: {address}",
			details_device: "Aparelho: {id}",
			just_now: "agora mesmo",
			last_sync: "Última sincronização",
			sync_never: "Ainda não sincronizado.",
			sync_channels_one: "{count} canal",
			sync_channels_other: "{count} canais",
			sync_complete: "lista completa",
			sync_partial: "parcial",
			sync_partial_note: "Lista parcial: nenhuma inscrição foi marcada como cancelada.",
			sync_last_ok: "Última vez que deu certo: {when}.",
			sync_never_ok: "Ainda não deu certo nenhuma vez.",
			needs_visible: "Precisa de uma sincronização visível: em segundo plano o YouTube não carregou a lista inteira. Clique em “Sincronizar agora”.",
			reason_scroll_stalled: "O YouTube parou de carregar a lista antes do fim.",
			reason_timeout: "Ler a lista demorou demais.",
			reason_logged_out: "Parece que você não está logado no YouTube.",
			reason_missing_ids: "Alguns canais não foram identificados e ficaram de fora.",
			reason_too_many: "Mais de 5000 canais: só os primeiros foram enviados.",
			reason_stale: "A lista foi enviada com atraso, então vale como parcial.",
			reason_cancelled: "A leitura foi cancelada.",
			reason_aborted: "A leitura foi interrompida.",
			reason_empty: "A página de inscrições veio vazia.",
			reason_server_partial: "Muitos canais sumiram da lista de uma vez, então o Hermes não os marcou como cancelados. Nada mudou no YouTube.",
			reason_other: "A página do YouTube veio diferente do esperado.",
			sync_err_tab_closed: "A aba do YouTube foi fechada antes do fim.",
			sync_err_tab_timeout: "O YouTube demorou demais para carregar suas inscrições.",
			sync_err_scrape_failed: "Não deu para ler suas inscrições no YouTube.",
			sync_err_nothing_to_send: "Nenhuma inscrição encontrada na página.",
			sync_err_logged_out: "Entre no YouTube neste navegador para sincronizar.",
			sync_err_ext_endpoint_down: "O Hermes estava fechado; a lista vai quando ele voltar.",
			sync_err_timeout: "O Hermes demorou para responder; a lista será reenviada.",
			sync_err_invalid: "O Hermes recusou a lista (erro da extensão).",
			sync_err_cancelled: "Sincronização cancelada; nada foi enviado.",
			sync_err_unauthorized: "O Hermes não aceitou este navegador.",
			sync_err_not_started: "A sincronização não começou. Tente de novo.",
			sync_err_other: "A sincronização falhou.",
			sync_now: "Sincronizar agora",
			syncing: "Lendo suas inscrições no YouTube…",
			syncing_since: "Começou {when}.",
			syncing_note: "Uma aba do YouTube fica aberta enquanto isso. Nada muda na sua conta.",
			open_hermes: "Abrir no Hermes",
			disconnect: "Desconectar",
			disconnect_title: "Desconectar este navegador?",
			disconnect_body: "O Hermes para de receber suas inscrições daqui, e o que a extensão guardou neste navegador é apagado. Nada muda no YouTube.",
			cancel: "Cancelar",
			disconnect_yes: "Desconectar",
			disconnecting: "Desconectando…",
			problem_closed_title: "O Hermes está fechado",
			problem_closed_body: "Abra o Hermes e a página do plugin. A extensão reconecta sozinha.",
			problem_unauthorized_title: "O Hermes não reconhece mais este navegador",
			problem_unauthorized_body: "O pareamento foi desfeito no Hermes. Pareie de novo com um código novo.",
			problem_unverified_title: "Não deu para confirmar que é o seu Hermes",
			problem_logged_out_title: "Entre no YouTube",
			problem_logged_out_body: "Para ler suas inscrições, entre na sua conta do YouTube neste navegador. Depois, sincronize de novo.",
			problem_error_title: "Algo não vai bem com o Hermes",
			problem_error_body: "O Hermes respondeu com um erro. Tente de novo daqui a pouco.",
			retry: "Tentar de novo",
			checking: "Verificando…",
			pair_again: "Parear de novo",
			open_youtube: "Abrir o YouTube",
			seen_last: "Última resposta do Hermes {when}",
			queue_label: "Mudanças nas inscrições",
			queue_waiting_one: "{count} cancelamento aprovado está esperando",
			queue_waiting_other: "{count} cancelamentos aprovados estão esperando",
			queue_waiting_changes_one: "{count} alteração aprovada está esperando",
			queue_waiting_changes_other: "{count} alterações aprovadas estão esperando",
			queue_waiting_note: "Nada muda no YouTube até você clicar em Executar agora. Aí uma aba do YouTube abre e fica à vista.",
			queue_waiting_more: "e mais {count}",
			queue_waiting_resubscribe_item: "Reinscrever: {channel}",
			queue_run_now: "Executar agora",
			queue_not_now: "Agora não",
			queue_starting: "Começando a fila aprovada…",
			queue_running_unsubscribe: "Cancelando a inscrição {index} de {total} · {channel}",
			queue_running_resubscribe: "Reinscrevendo {index} de {total} · {channel}",
			queue_running_note: "Só o que você aprovou no Hermes. Uma aba do YouTube fica à vista e fecha sozinha.",
			queue_stop: "Parar",
			queue_stopping: "Parando depois do canal atual…",
			queue_stopped: "Fila parada",
			queue_stopped_one: "Fila parada · {count} restante",
			queue_stopped_other: "Fila parada · {count} restantes",
			queue_stopped_note: "Nada mais é alterado até você retomar.",
			queue_stopped_tab: "A aba da fila foi fechada, então a fila parou. Nada mais é alterado até você retomar.",
			queue_resume: "Retomar",
			queue_resuming: "Retomando a fila…",
			queue_resuming_note: "Continua só com o que você aprovou no Hermes.",
			queue_held_logged_out_title: "Fila em espera: você saiu da conta do YouTube",
			queue_held_logged_out_body: "Entre na sua conta do YouTube neste navegador e clique em Tentar de novo.",
			queue_held_challenge_title: "Fila em espera: verificação do YouTube",
			queue_held_challenge_body: "O YouTube pediu para confirmar que é você. Abra o YouTube, resolva a verificação e clique em Tentar de novo.",
			queue_held_failures_title: "Fila em espera: duas falhas seguidas",
			queue_held_failures_body: "A fila parou para não insistir no erro. Confira o canal no YouTube e clique em Tentar de novo.",
			queue_held_cap_title: "Pausa depois de {count} canais",
			queue_held_cap_body: "Um intervalo curto entre lotes, para não apressar o YouTube.",
			queue_held_until: "Tenta sozinha {when}.",
			queue_held_cap_until: "Continua sozinha {when}.",
			queue_retry: "Tentar de novo",
			queue_continue_now: "Continuar agora",
			queue_done_unsubscribe_one: "{count} cancelada",
			queue_done_unsubscribe_other: "{count} canceladas",
			queue_done_resubscribe_one: "{count} reinscrição",
			queue_done_resubscribe_other: "{count} reinscrições",
			queue_failed_one: "{count} falhou",
			queue_failed_other: "{count} falharam",
			queue_finished: "Terminou {when}.",
			queue_err: "A extensão não respondeu. Tente de novo.",
			queue_reason_button_not_found: "O botão de inscrição não apareceu na página do canal.",
			queue_reason_confirm_not_found: "A confirmação do YouTube não apareceu.",
			queue_reason_state_unchanged: "O botão não mudou depois do clique; a próxima sincronização confere.",
			queue_reason_wrong_channel: "A página aberta não era deste canal; nada foi clicado.",
			queue_reason_logged_out: "Fora da conta do YouTube.",
			queue_reason_challenge: "O YouTube pediu uma verificação.",
			queue_reason_timeout: "O YouTube demorou demais para responder.",
			queue_reason_stopped: "Parado por você antes do clique.",
			queue_reason_interrupted: "A extensão foi interrompida no meio; nada é repetido sozinho.",
			queue_reason_tab_closed: "A aba foi fechada antes do fim.",
			queue_reason_invalid_item: "Item inválido; nada foi feito.",
			queue_reason_page_error: "A página do YouTube estava diferente do esperado.",
			queue_reason_other: "Algo inesperado aconteceu na página.",
			bar_title: "No YouTube",
			bar_position: "Onde fica a barra",
			bar_left: "No menu do YouTube",
			bar_right: "Painel à direita",
			bar_off: "Escondida",
			bar_only_favorites: "Só favoritos",
			bar_only_favorites_hint: "Mostra só as suas pastas favoritas e a aba Favoritos.",
			bar_error: "Não deu para salvar.",
			bar_shortcut: "Atalho para abrir e fechar a barra: {keys}",
			bar_shortcut_none: "Nenhum atalho definido para a barra.",
			bar_shortcut_change: "Trocar atalho",
			bar_error_unreachable: "Não deu para salvar: o Hermes não responde. Confira se ele está aberto.",
			bar_error_plugin_absent: "Não deu para salvar: o HermesTube não está instalado ou está desligado no Hermes.",
			bar_error_unpaired: "Não deu para salvar: este navegador não está conectado ao Hermes.",
			invite_connecting: "Conectando ao Hermes…",
			invite_failed: "A conexão automática não funcionou. Conecte com o código que o Hermes mostra.",
			invite_unreachable: "O Hermes ainda não responde. Abra-o e tente de novo, ou conecte com o código.",
			invite_retry: "Tentar de novo",
			update_available: "A versão {version} está pronta.",
			update_button: "Atualizar",
			update_title: "Atualizar a extensão",
			update_intro: "A versão nova é gravada na pasta desta extensão. O Chrome pede permissão para salvar alterações nela a cada atualização.",
			update_pick: "Escolher a pasta em Downloads",
			update_pick_hint: "Abre uma janela em Downloads. Clique uma vez na pasta HermesTube Extension (a que você arrastou para o Chrome) e depois em Selecionar. Quando o Chrome pedir para salvar alterações, clique em Salvar alterações. A conexão e as preferências continuam.",
			update_pick_here: "Escolher a pasta",
			update_pick_hint_here: "Abre uma janela. Vá até a pasta HermesTube Extension em {path}, clique uma vez nela e depois em Selecionar. Quando o Chrome pedir para salvar alterações, clique em Salvar alterações. A conexão e as preferências continuam.",
			update_drop: "Ou arraste a pasta HermesTube Extension para esta página.",
			update_dropped: "É essa a pasta. Clique em Atualizar agora e depois em Salvar alterações.",
			update_not_a_folder: "Isso é um arquivo. Arraste a pasta HermesTube Extension (a que aparece ao abrir o .zip), não o .zip.",
			update_go: "Atualizar agora",
			update_checking: "Baixando e conferindo…",
			update_writing: "Atualizando…",
			update_done: "Atualizada. Reiniciando a extensão…",
			update_wrong_folder: "Essa não é a pasta desta extensão. Escolha a pasta HermesTube Extension que você arrastou para o Chrome. Nada foi alterado.",
			update_denied: "O Chrome não recebeu permissão para salvar alterações. Nada foi alterado. Tente de novo e clique em Salvar alterações.",
			update_bad_package: "O download não bateu com o que o Hermes mandou. Nada foi alterado. Tente de novo.",
			update_not_newer: "Esta extensão já está atualizada.",
			update_download_failed: "Não deu para pegar a versão nova no Hermes. Nada foi alterado. Confira se o Hermes está aberto e tente de novo.",
			update_write_failed: "A atualização parou no meio. No Hermes, clique em Atualizar a extensão e depois em Recarregar em chrome://extensions.",
			update_permissions_grow: "Esta versão pede mais acesso do que a extensão tem hoje, por isso não foi instalada. Nada foi alterado. Para aceitar, clique em Configurar a extensão no Hermes e carregue a pasta dela no Chrome, que mostra o que ela pede.",
			update_unsupported: "Este navegador não consegue atualizar a pasta. No Hermes, clique em Atualizar a extensão e depois em Recarregar em chrome://extensions.",
			update_retry: "Tentar de novo"
		},
		sync: {
			running: "Sincronizando inscrições…",
			done_complete: "Inscrições sincronizadas ({count} canais)",
			done_partial: "Sincronização parcial ({count} canais); nenhuma inscrição foi marcada como cancelada",
			error_invalid: "O Hermes recusou a lista (bug da extensão); ela não será reenviada",
			error_unauthorized: "O Hermes não aceitou este navegador. Pareie de novo.",
			error_ext_endpoint_down: "Abra o Hermes para sincronizar; a lista vai quando ele voltar",
			error_timeout: "O Hermes demorou demais; a lista será reenviada",
			error_tab_closed: "A aba de inscrições foi fechada antes do fim",
			error_tab_timeout: "O YouTube demorou demais para carregar suas inscrições",
			error_scrape_failed: "Não deu para ler suas inscrições no YouTube",
			error_nothing_to_send: "Nenhuma inscrição encontrada. Você está logado no YouTube?",
			error_logged_out: "Entre no YouTube neste navegador para sincronizar suas inscrições",
			error_other: "A sincronização falhou",
			done_partial_needs_visible: "Sincronização parcial ({count} canais): em segundo plano o YouTube não carregou a lista inteira. Use \"Sincronizar agora\" para ler tudo",
			error_cancelled: "Sincronização cancelada; nada foi enviado",
			overlay_title: "Hermes está lendo suas inscrições",
			overlay_count: "Canais lidos: {count}",
			overlay_safe: "Só leitura: nada é alterado na sua conta do YouTube.",
			overlay_keep: "Deixe esta aba à vista; ela fecha sozinha ao terminar.",
			overlay_cancel: "Cancelar"
		},
		queue: {
			overlay_title_unsubscribe: "Hermes está cancelando inscrições que você aprovou",
			overlay_title_resubscribe: "Hermes está reinscrevendo em canais que você aprovou",
			progress_unsubscribe: "Cancelando a inscrição {index} de {total} · {channel}",
			progress_resubscribe: "Reinscrevendo {index} de {total} · {channel}",
			overlay_note: "Só itens que você aprovou no Hermes. Deixe esta aba à vista; ela fecha sozinha.",
			overlay_stop: "Parar",
			overlay_stopped: "Parando. Nada mais será alterado.",
			overlay_result_done: "Feito · {channel}",
			overlay_result_failed: "Pulado · {channel} ({reason})",
			status_starting: "Começando a fila aprovada…",
			status_idle: "Fila: {done} feitos, {failed} com falha",
			status_stopped: "Fila parada por você. Retome pelo popup da extensão.",
			status_paused_logged_out: "Entre no YouTube neste navegador para continuar a fila",
			status_paused_challenge: "O YouTube pediu uma verificação; a fila fica pausada por algumas horas",
			status_paused_failures: "Pausada depois de 2 falhas seguidas; tenta de novo mais tarde",
			status_paused_cap: "Pausada depois de {count} itens; continua em alguns minutos",
			reason_none: "",
			reason_not_subscribed: "já não estava inscrito",
			reason_already_subscribed: "já estava inscrito",
			reason_button_not_found: "botão de inscrição não encontrado",
			reason_confirm_not_found: "a confirmação não apareceu",
			reason_state_unchanged: "o botão não mudou",
			reason_wrong_channel: "a página não é deste canal",
			reason_logged_out: "fora da conta do YouTube",
			reason_challenge: "o YouTube pediu uma verificação",
			reason_timeout: "demorou demais",
			reason_stopped: "parado",
			reason_interrupted: "interrompido",
			reason_tab_closed: "aba fechada",
			reason_invalid_item: "item inválido",
			reason_page_error: "página inesperada"
		},
		sidebar: {
			title: "HermesTube",
			tab_all_new: "Tudo novo",
			tab_favorites: "Favoritos",
			tree_label: "Abas e pastas do HermesTube",
			refreshing: "Procurando vídeos novos…",
			new_count_one: "{count} novo",
			new_count_other: "{count} novos",
			none_new: "Nada novo",
			empty_hint: "Organize seus canais em pastas no Hermes",
			disconnected: "Abra o Hermes para reconectar",
			unauthorized: "O Hermes não aceita mais este navegador. Pareie de novo pelo ícone da extensão.",
			conn_error: "O Hermes não está respondendo agora",
			expand: "Abrir",
			collapse: "Fechar",
			back: "Voltar",
			close: "Fechar",
			mark_read: "Marcar como lido",
			marked_read: "Marcado como lido",
			undo: "Desfazer",
			mark_failed: "Não deu para marcar como lido. Tente de novo daqui a pouco.",
			load_more: "Carregar mais",
			more_error: "Não deu para carregar mais",
			feed_empty: "Nada novo aqui",
			feed_empty_hint: "Os vídeos novos destes canais aparecem aqui.",
			feed_error: "Não deu para carregar os vídeos",
			feed_error_hint: "Confira se o Hermes está aberto.",
			retry: "Tentar de novo",
			settings: "Ajustes da barra",
			settings_title: "Onde fica a barra",
			pos_left: "No menu do YouTube",
			pos_right: "Painel à direita",
			pos_off: "Escondida",
			only_favorites: "Só favoritos",
			off_note: "Escondida desliga a barra. Dá para ligar de novo pelo ícone da extensão ou no Hermes.",
			saving: "Salvando…",
			save_failed: "Não deu para salvar.",
			fav_empty: "Nenhuma pasta favorita ainda",
			fav_empty_hint: "Marque uma pasta com estrela em Editar, nesta barra, ou no Hermes, e ela aparece aqui.",
			show_all: "Mostrar tudo",
			open_bar: "Abrir o HermesTube",
			close_bar: "Fechar o HermesTube",
			card_label: "Este canal",
			card_unknown: "Ainda não está no HermesTube",
			rel_subscribed: "Inscrito",
			rel_followed: "Seguido no HermesTube",
			follow: "Seguir no HermesTube",
			following: "Seguindo…",
			follow_hint: "Isso não faz inscrição no YouTube.",
			star_label: "Favorito: {name}",
			folder_label: "Pasta",
			no_folder: "Sem pasta",
			new_folder: "Nova pasta…",
			new_folder_name: "Nome da nova pasta",
			create: "Criar",
			cancel: "Cancelar",
			watch_later: "Ver depois",
			add_playlist: "Adicionar à playlist",
			playlists_label: "Suas playlists",
			playlists_loading: "Carregando playlists…",
			playlists_empty: "Nenhuma playlist ainda. Crie uma no Hermes.",
			playlists_error: "Não deu para carregar as playlists. Confira se o Hermes está aberto.",
			card_offline: "Abra o Hermes para usar estas ações.",
			card_unauthorized: "Pareie este navegador de novo pelo ícone da extensão para usar estas ações.",
			card_error: "O Hermes não conseguiu achar este canal.",
			edit: "Editar",
			edit_title: "Editar pastas e canais",
			edit_hint: "Arraste uma pasta para mudar a ordem, ou um canal para mudar de pasta. Alt e as setas também movem uma pasta.",
			edit_loading: "Carregando suas pastas…",
			edit_error: "Não deu para carregar suas pastas. Confira se o Hermes está aberto.",
			move_up: "Subir {name}",
			move_down: "Descer {name}",
			move_to: "Mover para…",
			move_to_label: "Mover {name} para uma pasta",
			channels_one: "{count} canal",
			channels_other: "{count} canais",
			n_followed: "Seguindo {name} no HermesTube.",
			n_starred: "{name} agora é favorito.",
			n_unstarred: "{name} não é mais favorito.",
			n_moved: "{name} foi para {folder}.",
			n_unfiled: "{name} saiu da pasta.",
			n_created: "Pasta {folder} criada com {name} dentro.",
			n_reordered: "Ordem das pastas mudada.",
			n_later: "Salvo em Ver depois.",
			n_later_already: "Já está em Ver depois.",
			n_playlist: "Adicionado a {name}.",
			n_playlist_already: "Já está em {name}.",
			n_undone: "Mudança desfeita.",
			err_offline: "Nada mudou porque o Hermes está fechado ou não responde.",
			err_unauthorized: "Nada mudou porque o Hermes não aceita mais este navegador.",
			err_not_found: "Nada mudou porque este item não está mais no Hermes.",
			err_busy: "Nada mudou porque o Hermes está ocupado. Tente de novo daqui a pouco.",
			err_refused: "Nada mudou porque o Hermes recusou a mudança.",
			err_video_unknown: "Este vídeo ainda não está no HermesTube, então não pode entrar numa playlist.",
			undo_refused: "Esta mudança só pode ser desfeita no Hermes.",
			undo_not_undoable: "Isso mudou de novo depois. Desfaça no Hermes.",
			undo_other_actor: "Esta mudança foi feita em outro navegador. Desfaça no Hermes.",
			pos_enter_hint: "Pelo teclado, escolha o lugar com as setas e aperte Enter.",
			playlist_member: "{name}, já tem este vídeo",
			save_failed_unreachable: "Não deu para salvar: o Hermes não responde. Confira se ele está aberto.",
			save_failed_plugin_absent: "Não deu para salvar: o HermesTube não está instalado ou está desligado no Hermes.",
			save_failed_unpaired: "Não deu para salvar: este navegador não está conectado ao Hermes. Abra a extensão para conectar.",
			update_available: "Há uma versão nova da extensão ({version}).",
			update_button: "Atualizar"
		}
	}
};
function pickLanguage(tag) {
	return tag && /^pt(-|_|$)/i.test(tag) ? "pt-BR" : "en";
}
var browserLanguage = () => typeof navigator === "undefined" ? void 0 : navigator.language;
var current = pickLanguage(browserLanguage());
var languageListeners = /* @__PURE__ */ new Set();
/**
* `ExtState.language` is `auto` when the user has not chosen: then the browser language applies. Surfaces do not call
* this directly: they go through the shared rule in lib/language.ts.
*/
function setLanguage(tag) {
	const next = pickLanguage(!tag || tag === "auto" ? browserLanguage() : tag);
	const changed = next !== current;
	current = next;
	if (changed) for (const cb of [...languageListeners]) try {
		cb(next);
	} catch (e) {
		console.warn("[tube] language listener failed", e);
	}
	return current;
}
/** Called whenever the current language changes (to redraw text already on screen). Returns the unsubscribe. */
function onLanguageChange(cb) {
	languageListeners.add(cb);
	return () => languageListeners.delete(cb);
}
function getLanguage() {
	return current;
}
/** Text for the key in the current language; falls back to en and then to the key itself. `{name}` is interpolated. */
function t(ns, key, vars) {
	const raw = CATALOGS[current][ns][key] ?? CATALOGS.en[ns][key] ?? key;
	if (!vars) return raw;
	return raw.replace(/\{(\w+)\}/g, (m, name) => name in vars ? String(vars[name]) : m);
}
new TextEncoder();
(BigInt(`0xFFFFFFFFFFFFFFFFC90FDAA22168C234C4C6628B80DC1CD129024E088A67CC74020BBEA63B139B22514A08798E3404DDEF9519B3CD3A431B302B0A6DF25F14374FE1356D6D51C245E485B576625E7EC6F44C42E9A637ED6B0BFF5CB6F406B7EDEE386BFB5A899FA5AE9F24117C4B1FE649286651ECE45B3DC2007CB8A163BF0598DA48361C55D39A69163FA8FD24CF5F83655D23DCA3AD961C62F356208552BB9ED529077096966D670C354E4ABC9804F1746C08CA18217C32905E462E36CE3BE39E772C180E86039B2783A2EC07A28FB5C55DF06F4C52C9DE2BCBF6955817183995497CEA956AE515D2261898FA051015728E5A8AACAA68FFFFFFFFFFFFFFFF`) - 1n) / 2n;
new TextEncoder();
Promise.resolve();
// extension/src/lib/package-files.ts
/** The marker of the folder Hermes makes (plugin/core/extension_setup.py `MARKER_NAME`). */
var FOLDER_MARKER_FILE = `${PLUGIN_ID}-folder.json`;
// extension/src/lib/ports.ts
/** `true` only for an integer that is one of `EXT_PORTS`. */
function isExtPort(v) {
	return typeof v === "number" && Number.isInteger(v) && EXT_PORTS.includes(v);
}
// extension/src/background/pairing.ts
/** `{device_name, paired_at}` of the current pairing (the popup shows the name). */
var PAIR_INFO_KEY = STORAGE_KEYS.pairInfo;
/** Port chosen in the popup's "advanced" section (absent = automatic discovery). */
var PAIR_PORT_KEY = STORAGE_KEYS.pairPort;
/** Only the digits 0–9 of the text (pasting "481-516", "481 516", "Code: 481516"), at most 6. */
function normalizeCode(raw) {
	return (raw ?? "").replace(/[^0-9]/g, "").slice(0, 6);
}
/**
* The address typed in "Connect another way": empty = automatic; this computer as `47616`, `127.0.0.1:47616`,
* `http://127.0.0.1:47616` or `localhost:47616`; or Hermes on another computer of the local network as a literal
* private IPv4 address with its port (`192.168.4.3:47616`, optionally after `http://`). The port is always one of
* `EXT_PORTS` (`lib/ports`). Never a name, a public address, `https`, a path, or a form the browser would rewrite into
* another address (the host is checked as typed, before any URL parsing).
*/
function parseAddress(raw) {
	const s = (raw ?? "").trim();
	if (!s) return {
		ok: true,
		port: null
	};
	if (/^\d+$/.test(s)) return isExtPort(Number(s)) ? {
		ok: true,
		port: Number(s)
	} : { ok: false };
	const m = /^(?:http:\/\/)?([A-Za-z0-9.-]+):(\d{1,5})\/?$/i.exec(s);
	if (!m || !isExtPort(Number(m[2]))) return { ok: false };
	const host = m[1].toLowerCase();
	const port = Number(m[2]);
	if (isLoopback(host)) return {
		ok: true,
		port
	};
	return isPrivateIPv4(host) ? {
		ok: true,
		port,
		host
	} : { ok: false };
}
/** "Chrome — macOS": the name Hermes shows in the device list. Nothing that identifies the person. */
function deviceName(nav = globalThis.navigator ?? {}) {
	const ua = nav.userAgent ?? "";
	const browser = nav.brave ? "Brave" : / Edg\//.test(ua) ? "Edge" : / OPR\//.test(ua) ? "Opera" : / Vivaldi\//.test(ua) ? "Vivaldi" : "Chrome";
	const os = /CrOS/.test(ua) ? "ChromeOS" : /Mac OS X|Macintosh/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /Linux/.test(ua) ? "Linux" : null;
	return os ? `${browser} — ${os}` : browser;
}
// extension/src/lib/bar.ts
/** Defaults of `BrowserPrefs`: what an `ExtState` without `prefs` (an older plugin) means. */
var BROWSER_PREFS_DEFAULTS = {
	bar_position: "left",
	only_favorites: false,
	home_enabled: false,
	home_replaces_youtube: false,
	updated_at: null
};
/** The three positions, in the order the settings show them. */
var BAR_POSITIONS = [
	"left",
	"right",
	"off"
];
/** Where Chrome lets the person change extension shortcuts. */
var SHORTCUTS_URL = "chrome://extensions/shortcuts";
var isBarPosition = (v) => typeof v === "string" && BAR_POSITIONS.includes(v);
var BOOL_KEYS = [
	"only_favorites",
	"home_enabled",
	"home_replaces_youtube"
];
/** Untrusted preferences (cache, server, older plugin) → always a full `BrowserPrefs`; anything odd = the default. */
function normalizePrefs(raw) {
	const r = raw && typeof raw === "object" ? raw : {};
	const out = { ...BROWSER_PREFS_DEFAULTS };
	if (isBarPosition(r.bar_position)) out.bar_position = r.bar_position;
	for (const k of BOOL_KEYS) if (typeof r[k] === "boolean") out[k] = r[k];
	out.updated_at = typeof r.updated_at === "number" && Number.isFinite(r.updated_at) ? r.updated_at : null;
	return out;
}
// extension/src/lib/failure.ts
var UNREACHABLE = /* @__PURE__ */ new Set(["ext_endpoint_down", "timeout"]);
var UNPAIRED$1 = /* @__PURE__ */ new Set(["unauthorized", "not_paired"]);
function failureKind(err) {
	if (!err) return "other";
	const code = String(err.code);
	if (err.reason === "plugin_absent" || code === "plugin_disabled") return "plugin_absent";
	if (UNPAIRED$1.has(code) || err.reason === "not_paired" || err.reason === "revoked") return "unpaired";
	if (UNREACHABLE.has(code) || err.reason === "reconnect_needed") return "unreachable";
	return "other";
}
/** The locale key for a failed save: `<base>_unreachable` and so on; `other` keeps `<base>`. */
function failureKey(base, err) {
	const kind = failureKind(err);
	return kind === "other" ? base : `${base}_${kind}`;
}
// extension/src/lib/permission-growth.ts
var strings = (v) => Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
var record = (v) => v && typeof v === "object" && !Array.isArray(v) ? v : {};
/** JSON with sorted keys (the same policy written in another order is the same policy); `null` when absent. */
function canonical(v) {
	if (v === void 0 || v === null) return null;
	const sort = (x) => Array.isArray(x) ? x.map(sort) : x && typeof x === "object" ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sort(x[k])])) : x;
	return JSON.stringify(sort(v));
}
function reachOf(s) {
	const r = record(s);
	return {
		matches: strings(r.matches),
		excludeMatches: strings(r.exclude_matches),
		includeGlobs: strings(r.include_globs),
		excludeGlobs: strings(r.exclude_globs),
		allFrames: r.all_frames === true,
		matchAboutBlank: r.match_about_blank === true,
		matchOriginAsFallback: r.match_origin_as_fallback === true,
		world: typeof r.world === "string" ? r.world.toUpperCase() : "ISOLATED"
	};
}
function connectableOf(v) {
	if (v === void 0 || v === null) return [];
	const r = record(v);
	const out = [...strings(r.matches).map((m) => `matches ${m}`), ...strings(r.ids).map((id) => `ids ${id}`)];
	if (r.accepts_tls_channel_id === true) out.push("accepts_tls_channel_id");
	return out.length || Object.keys(r).length === 0 ? out : [`entry ${canonical(v)}`];
}
function resourcesOf(v) {
	const out = /* @__PURE__ */ new Set();
	for (const e of Array.isArray(v) ? v : []) {
		const r = record(e);
		for (const res of strings(r.resources)) {
			for (const m of strings(r.matches)) out.add(`${res} for ${m}`);
			for (const id of strings(r.extension_ids)) out.add(`${res} for extension ${id}`);
		}
	}
	return [...out];
}
/** The sets of a parsed `manifest.json` (or `chrome.runtime.getManifest()`). */
function permissionSetsOf(manifest) {
	const m = manifest ?? {};
	const scripts = (Array.isArray(m.content_scripts) ? m.content_scripts : []).map(reachOf);
	return {
		permissions: strings(m.permissions),
		optionalPermissions: strings(m.optional_permissions),
		hostPermissions: strings(m.host_permissions),
		optionalHostPermissions: strings(m.optional_host_permissions),
		contentMatches: [...new Set(scripts.flatMap((s) => s.matches))],
		contentScripts: scripts,
		externallyConnectable: connectableOf(m.externally_connectable),
		webAccessibleResources: resourcesOf(m.web_accessible_resources),
		contentSecurityPolicy: canonical(m.content_security_policy),
		sandbox: canonical(m.sandbox),
		key: typeof m.key === "string" ? m.key : canonical(m.key)
	};
}
var SETS = [
	["permissions", "permissions"],
	["optionalPermissions", "optional_permissions"],
	["hostPermissions", "host_permissions"],
	["optionalHostPermissions", "optional_host_permissions"],
	["contentMatches", "content_scripts"],
	["externallyConnectable", "externally_connectable"],
	["webAccessibleResources", "web_accessible_resources"]
];
var sameSet = (a, b) => a.every((x) => b.includes(x)) && b.every((x) => a.includes(x));
/** What script *s* may do that the running script *r* may not (empty = it fits). New matches are the set check's. */
function scriptGrowth(s, r) {
	const out = [];
	if (s.world !== r.world) out.push(`world ${s.world}`);
	if (s.allFrames && !r.allFrames) out.push("all_frames");
	if (s.matchAboutBlank && !r.matchAboutBlank) out.push("match_about_blank");
	if (s.matchOriginAsFallback && !r.matchOriginAsFallback) out.push("match_origin_as_fallback");
	for (const x of r.excludeMatches) if (!s.excludeMatches.includes(x)) out.push(`exclude_matches ${x}`);
	for (const x of r.excludeGlobs) if (!s.excludeGlobs.includes(x)) out.push(`exclude_globs ${x}`);
	if (!sameSet(s.includeGlobs, r.includeGlobs)) out.push("include_globs");
	return out;
}
function scriptsGrowth(running, next) {
	const out = [];
	for (const s of next) {
		const near = running.filter((r) => s.matches.some((m) => r.matches.includes(m)));
		const best = (near.length ? near : running).map((r) => scriptGrowth(s, r)).sort((a, b) => a.length - b.length)[0] ?? scriptGrowth(s, reachOf({}));
		for (const g of best) if (!out.includes(`content_scripts: ${g}`)) out.push(`content_scripts: ${g}`);
	}
	return out;
}
/** `["permissions: cookies", "content_scripts: world MAIN", "key"]`; empty = no growth. */
function permissionGrowth(running, next) {
	const n = permissionSetsOf(next);
	const out = [];
	for (const [key, field] of SETS) {
		const have = new Set(running[key] ?? []);
		for (const entry of n[key]) if (!have.has(entry)) out.push(`${field}: ${entry}`);
	}
	out.push(...scriptsGrowth(running.contentScripts ?? [], n.contentScripts));
	if (n.contentSecurityPolicy !== (running.contentSecurityPolicy ?? null)) out.push("content_security_policy");
	if (n.sandbox !== (running.sandbox ?? null)) out.push("sandbox");
	if (n.key !== (running.key ?? null)) out.push("key");
	return out;
}
// extension/src/lib/self-update.ts
var UpdateError = class extends Error {
	problem;
	detail;
	constructor(problem, message = problem, detail) {
		super(message);
		this.problem = problem;
		this.detail = detail;
	}
};
var MANIFEST = "manifest.json";
var WINDOWS_DEVICE = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(\..*)?$/i;
/** The parts of a plain relative path (`assets/popup.js` → `['assets', 'popup.js']`), or `null`. */
function pathParts(path) {
	if (typeof path !== "string" || !path || path.length > 200) return null;
	if (path.startsWith("/") || path.includes("\\") || path.includes(":")) return null;
	const parts = path.split("/");
	for (const part of parts) {
		if (!part || part === "." || part === "..") return null;
		if ([...part].some((c) => c.charCodeAt(0) < 32 || c === "" || "<>\"|?*".includes(c))) return null;
		if (part.endsWith(".") || part.endsWith(" ") || WINDOWS_DEVICE.test(part)) return null;
	}
	return parts;
}
function versionKey(version) {
	return [
		...String(version ?? "").split(".").map((p) => /^\d+$/.test(p) ? Number(p) : 0),
		0,
		0,
		0,
		0
	].slice(0, 4);
}
/** `a` newer than `b`. */
function isNewer(a, b) {
	if (!a || !b) return false;
	const x = versionKey(a);
	const y = versionKey(b);
	for (let i = 0; i < 4; i++) if (x[i] !== y[i]) return x[i] > y[i];
	return false;
}
async function readText(dir, path) {
	const parts = pathParts(path);
	if (!parts) return null;
	try {
		let cur = dir;
		for (const p of parts.slice(0, -1)) cur = await cur.getDirectoryHandle(p);
		return await (await (await cur.getFileHandle(parts[parts.length - 1])).getFile()).text();
	} catch {
		return null;
	}
}
/** `Running` from `chrome.runtime.getManifest()`. */
function runningFromManifest(manifest) {
	return {
		name: manifest.name,
		version: manifest.version,
		...permissionSetsOf(manifest)
	};
}
/** The files the folder's marker lists (only plain relative paths), when the folder is this extension's. */
async function checkFolder(dir, running) {
	let manifest = null;
	let marker = null;
	try {
		manifest = JSON.parse(await readText(dir, "manifest.json") ?? "null");
		marker = JSON.parse(await readText(dir, FOLDER_MARKER_FILE) ?? "null");
	} catch {
		throw new UpdateError("wrong_folder", "unreadable manifest or marker");
	}
	if (!manifest || manifest.name !== running.name || manifest.version !== running.version) throw new UpdateError("wrong_folder", "the folder holds another extension or another version");
	if (!marker || marker.created_by !== "hermes-tube" || marker.kind !== "chrome-extension-folder") throw new UpdateError("wrong_folder", "the folder has no marker made by Hermes");
	return (Array.isArray(marker.files) ? marker.files : []).filter((f) => pathParts(f) !== null);
}
function fromBase64(data) {
	const bin = atob(data);
	const out = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
	return out;
}
async function sha256Hex(bytes) {
	const digest = await crypto.subtle.digest("SHA-256", bytes);
	return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
/** Every file of the package, checked (paths, duplicates, manifest, marker, hashes). Throws `UpdateError`. */
async function checkPackage(pkg, running) {
	if (!pkg || !Array.isArray(pkg.files) || typeof pkg.version !== "string") throw new UpdateError("bad_package", "no file list");
	if (pkg.name !== running.name) throw new UpdateError("bad_package", "another extension");
	if (pkg.marker !== FOLDER_MARKER_FILE) throw new UpdateError("bad_package", "unexpected marker");
	if (!isNewer(pkg.version, running.version)) throw new UpdateError("not_newer", "not a newer version");
	const seen = /* @__PURE__ */ new Set();
	const files = [];
	for (const f of pkg.files) {
		if (!f || pathParts(f.path) === null || seen.has(f.path.toLowerCase())) throw new UpdateError("bad_package", "a path that is not plain", String(f?.path));
		seen.add(f.path.toLowerCase());
		if (typeof f.data !== "string" || typeof f.sha256 !== "string") throw new UpdateError("bad_package", "a file without data");
		let bytes;
		try {
			bytes = fromBase64(f.data);
		} catch {
			throw new UpdateError("bad_package", "undecodable data", f.path);
		}
		if (bytes.length !== f.size || await sha256Hex(bytes) !== f.sha256.toLowerCase()) throw new UpdateError("hash_mismatch", "a file does not match its hash", f.path);
		files.push({
			path: f.path,
			bytes
		});
	}
	const manifest = files.find((f) => f.path === MANIFEST);
	if (!manifest || !files.some((f) => f.path === FOLDER_MARKER_FILE)) throw new UpdateError("bad_package", "no manifest or marker");
	let parsed = null;
	try {
		parsed = JSON.parse(new TextDecoder().decode(manifest.bytes));
	} catch {
		throw new UpdateError("bad_package", "unreadable manifest");
	}
	if (!parsed || parsed.name !== running.name || parsed.version !== pkg.version) throw new UpdateError("bad_package", "the manifest does not match");
	const grown = permissionGrowth(running, parsed);
	if (grown.length) throw new UpdateError("permissions_grow", `the new manifest asks for more than this extension has: ${grown.join(", ")}`, grown.join(", "));
	return {
		version: pkg.version,
		files
	};
}
async function parentOf(dir, parts, create) {
	let cur = dir;
	for (const p of parts.slice(0, -1)) cur = await cur.getDirectoryHandle(p, { create });
	return cur;
}
async function writeOne(dir, file) {
	const parts = pathParts(file.path);
	if (!parts) throw new UpdateError("bad_package", "a path that is not plain", file.path);
	const w = await (await (await parentOf(dir, parts, true)).getFileHandle(parts[parts.length - 1], { create: true })).createWritable();
	try {
		await w.write(file.bytes);
		await w.close();
	} catch (e) {
		await w.abort?.().catch(() => void 0);
		throw e;
	}
}
/** The order the files are written in: everything else, then the marker, then the manifest. */
function writeOrder(files) {
	const rank = (p) => p === "manifest.json" ? 2 : p === FOLDER_MARKER_FILE ? 1 : 0;
	return [...files].sort((a, b) => rank(a.path) - rank(b.path));
}
/**
* Writes the checked files into the folder (the manifest last) and removes the old marker's files the new build no
* longer ships. Returns the paths removed. A failure throws `UpdateError('write_failed')`: the folder may then hold a
* mix of both versions under the old manifest.
*/
async function writeUpdate(dir, files, oldFiles) {
	const ordered = writeOrder(files);
	const keep = new Set(files.map((f) => f.path));
	const removed = [];
	try {
		for (const f of ordered.filter((x) => x.path !== "manifest.json" && x.path !== FOLDER_MARKER_FILE)) await writeOne(dir, f);
		for (const old of oldFiles) {
			const parts = pathParts(old);
			if (!parts || keep.has(old) || old === "manifest.json" || old === FOLDER_MARKER_FILE) continue;
			try {
				const parent = await parentOf(dir, parts, false);
				const name = parts[parts.length - 1];
				await parent.getFileHandle(name);
				await parent.removeEntry(name);
				removed.push(old);
			} catch {}
		}
		for (const f of ordered.filter((x) => x.path === FOLDER_MARKER_FILE || x.path === "manifest.json")) await writeOne(dir, f);
	} catch (e) {
		if (e instanceof UpdateError) throw e;
		throw new UpdateError("write_failed", "a file could not be written", e instanceof Error ? e.message : String(e));
	}
	return removed;
}
/** Read and write permission on the folder: kept (`granted`) or asked now (Chrome's "Save changes?"). */
async function ensureWrite(dir, ask) {
	try {
		if (await dir.queryPermission?.({ mode: "readwrite" }) === "granted") return true;
		if (!ask || !dir.requestPermission) return false;
		return await dir.requestPermission({ mode: "readwrite" }) === "granted";
	} catch {
		return false;
	}
}
/**
* The update, start to end. Returns `null` when it cannot go on without a click (no folder kept, or the permission
* not granted yet) — nothing was written. Throws `UpdateError` on any refusal; before `writing`, nothing in the folder
* changed.
*/
async function performUpdate(deps, run) {
	deps.onPhase?.("folder");
	if (run.dropped) {
		const dropped = run.dropped;
		await checkFolder(dropped, deps.running);
		await deps.handles.put(dropped).catch(() => void 0);
		if (!await ensureWrite(dropped, true)) return null;
		return finishUpdate(deps, dropped);
	}
	let dir = run.repick ? null : await deps.handles.get();
	if (dir) {
		if (!await ensureWrite(dir, run.fromClick)) {
			if (!run.fromClick) return null;
			throw new UpdateError("permission_denied");
		}
	} else {
		if (!run.fromClick) return null;
		try {
			dir = await deps.pick();
		} catch (e) {
			if (e instanceof DOMException && e.name === "AbortError") return null;
			throw new UpdateError("permission_denied", "no folder", e instanceof Error ? e.message : String(e));
		}
		if (!await ensureWrite(dir, true)) throw new UpdateError("permission_denied");
	}
	return finishUpdate(deps, dir);
}
/** The folder is reachable and writable: check it, download and check everything, write, reload. */
async function finishUpdate(deps, dir) {
	const oldFiles = await checkFolder(dir, deps.running);
	await deps.handles.put(dir).catch(() => void 0);
	deps.onPhase?.("checking");
	let res;
	try {
		res = await deps.fetchPackage();
	} catch {
		throw new UpdateError("download_failed");
	}
	if (!res.ok) throw new UpdateError("download_failed", res.error.code);
	const checked = await checkPackage(res.data, deps.running);
	deps.onPhase?.("writing");
	const removed = await writeUpdate(dir, checked.files, oldFiles);
	deps.onPhase?.("done");
	deps.reload();
	return {
		version: checked.version,
		removed
	};
}
/** Where the handle of the extension folder is kept (the extension's own IndexedDB; the same origin as its pages). */
var HANDLE_DB = `${PLUGIN_ID}-update`;
var HANDLE_STORE = "handles";
var HANDLE_KEY = "folder";
function indexedDbHandleStore(idb) {
	const open = () => new Promise((resolve, reject) => {
		const req = (idb ?? indexedDB).open(HANDLE_DB, 1);
		req.onupgradeneeded = () => req.result.createObjectStore(HANDLE_STORE);
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error);
	});
	return {
		async get() {
			try {
				const db = await open();
				return await new Promise((resolve) => {
					const req = db.transaction(HANDLE_STORE).objectStore(HANDLE_STORE).get(HANDLE_KEY);
					req.onsuccess = () => resolve(req.result ?? null);
					req.onerror = () => resolve(null);
				});
			} catch {
				return null;
			}
		},
		async put(handle) {
			const db = await open();
			await new Promise((resolve, reject) => {
				const tx = db.transaction(HANDLE_STORE, "readwrite");
				tx.objectStore(HANDLE_STORE).put(handle, HANDLE_KEY);
				tx.oncomplete = () => resolve();
				tx.onerror = () => reject(tx.error);
			});
		}
	};
}
// extension/src/lib/messaging.ts
function normalize(res, what) {
	if (isEnvelope(res)) return res;
	return fail("internal", `no answer from ${what}`);
}
async function sendRequest(type, payload) {
	try {
		return normalize(await chrome.runtime.sendMessage({
			type,
			payload
		}), "background");
	} catch (e) {
		return fail("internal", errorMessage(e));
	}
}
// extension/src/lib/queue-release.ts
var QUEUE_WAITING_KEY = "queue_waiting";
var QUEUE_RELEASE_KEY = "queue_release";
var QUEUE_SNOOZE_KEY = "queue_snooze";
function area() {
	return (globalThis.chrome?.storage)?.session ?? null;
}
var idList = (v) => Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === "string" && x.length > 0 && x.length <= 200))].slice(0, 400) : [];
var ACTIONS = ["unsubscribe", "resubscribe"];
var text = (v) => typeof v === "string" && v.length > 0 && v.length <= 200;
/** Same id, same channel, same action: what the executor got is what the person released. */
var sameItem = (a, b) => a.id === b.id && a.channel_id === b.channel_id && a.action === b.action;
/** Released entries still valid at `now` (known fields only; expired, future or malformed ones dropped). */
function liveItems(v, now) {
	const out = /* @__PURE__ */ new Map();
	for (const raw of Array.isArray(v) ? v : []) {
		const r = raw;
		if (!r || typeof r !== "object" || !text(r.id) || !text(r.channel_id)) continue;
		if (!ACTIONS.includes(r.action)) continue;
		const at = Number(r.at);
		if (!Number.isFinite(at) || now - at > 72e5 || at - now > 6e4 || out.has(r.id)) continue;
		out.set(r.id, {
			id: r.id,
			channel_id: r.channel_id,
			action: r.action,
			at
		});
	}
	return [...out.values()].slice(-400);
}
async function read(key) {
	const s = area();
	if (!s) return null;
	const v = (await s.get(key))[key];
	return v && typeof v === "object" ? v : null;
}
async function readWaiting() {
	const w = await read(QUEUE_WAITING_KEY);
	if (!w || !Array.isArray(w.items)) return null;
	return {
		items: w.items.filter((i) => i && typeof i.id === "string"),
		at: Number(w.at) || 0
	};
}
/** Current release; `null` when absent, empty or expired. */
async function readRelease(now = Date.now()) {
	const items = liveItems((await read(QUEUE_RELEASE_KEY))?.items, now);
	return items.length ? { items } : null;
}
/**
* "Run now" (popup only): releases what the card listed (at most `WAITING_MAX` per click), on top of what is still
* released. An id already released with the same channel and action keeps its deadline (a new click never extends
* it); one whose channel or action changed is released again as it is now.
*/
async function releaseQueue(items, now = Date.now()) {
	const s = area();
	if (!s) return;
	const byId = new Map((await readRelease(now))?.items.map((i) => [i.id, i]) ?? []);
	const clicked = liveItems(items.map((i) => ({
		id: i?.id,
		channel_id: i?.channel_id,
		action: i?.action,
		at: now
	})), now).slice(0, 100);
	for (const i of clicked) {
		const old = byId.get(i.id);
		if (old && sameItem(old, i)) continue;
		byId.delete(i.id);
		byId.set(i.id, i);
	}
	const next = liveItems([...byId.values()], now);
	if (next.length) await s.set({ [QUEUE_RELEASE_KEY]: { items: next } });
	else await s.remove(QUEUE_RELEASE_KEY);
}
/** "Not now" (popup only). */
async function snoozeQueue(ids, now = Date.now()) {
	const s = area();
	if (!s) return;
	const prev = await read(QUEUE_SNOOZE_KEY);
	await s.set({ [QUEUE_SNOOZE_KEY]: {
		ids: idList([...idList(prev?.ids), ...ids]),
		at: now
	} });
}
async function readSnooze() {
	return idList((await read(QUEUE_SNOOZE_KEY))?.ids);
}
/** Items that still need a click (not released as they are now, not snoozed). */
function unreleased(w, release, snoozed = []) {
	const released = new Map((release?.items ?? []).map((i) => [i.id, i]));
	const skip = new Set(snoozed);
	return (w?.items ?? []).filter((i) => {
		const r = released.get(i.id);
		return !skip.has(i.id) && !(r && sameItem(r, i));
	});
}
// extension/src/popup/text.ts
var p = (key, vars) => t("popup", key, vars);
/** `key_one` / `key_other` by number (zero uses `other`: "0 channels"). */
function plural(key, count, vars = {}) {
	return p(`${key}_${count !== 0 && new Intl.PluralRules(getLanguage()).select(count) === "one" ? "one" : "other"}`, {
		count,
		...vars
	});
}
/** "5 minutes ago", "the day before yesterday", "just now"; very old → date. */
function relTime(ms, now) {
	const diffS = (ms - now) / 1e3;
	const abs = Math.abs(diffS);
	if (abs < 45) return p("just_now");
	const rtf = new Intl.RelativeTimeFormat(getLanguage(), { numeric: "auto" });
	if (abs < 2700) return rtf.format(Math.round(diffS / 60), "minute");
	if (abs < 79200) return rtf.format(Math.round(diffS / 3600), "hour");
	if (abs < 2246400) return rtf.format(Math.round(diffS / 86400), "day");
	return shortDate(ms);
}
function shortDate(ms) {
	return new Intl.DateTimeFormat(getLanguage(), {
		day: "numeric",
		month: "short",
		year: "numeric"
	}).format(new Date(ms));
}
var PAIR_ERRORS = /* @__PURE__ */ new Set([
	"expired",
	"used",
	"locked",
	"no_active_code",
	"ext_endpoint_down",
	"invalid",
	"timeout",
	"plugin_disabled"
]);
var REFUSED = /* @__PURE__ */ new Set([
	"origin_forbidden",
	"origin_required",
	"origin_mismatch",
	"host_forbidden",
	"unauthorized"
]);
/** Text for each `pair.submit` failure (`error.code` = reason; `invalid_code` carries `details.remaining`). */
function pairErrorText(err) {
	const code = err.code;
	if (err.reason === "server_outdated") return p("err_server_outdated");
	if (err.reason === "server_unverified" && code !== "invalid_code") return p("err_server_unverified");
	if (code === "invalid_code") {
		const remaining = err.details?.remaining;
		if (typeof remaining === "number" && Number.isFinite(remaining)) {
			if (remaining <= 0) return p("err_locked");
			return plural("err_invalid_code", remaining);
		}
		return p("err_invalid_code");
	}
	if (PAIR_ERRORS.has(code)) return p(`err_${code}`);
	if (REFUSED.has(code)) return p("err_refused");
	return p("err_other");
}
var SYNC_ERRORS = /* @__PURE__ */ new Set([
	"tab_closed",
	"tab_timeout",
	"scrape_failed",
	"nothing_to_send",
	"logged_out",
	"ext_endpoint_down",
	"timeout",
	"invalid",
	"cancelled",
	"unauthorized",
	"not_started"
]);
var REASONS = /* @__PURE__ */ new Set([
	"scroll_stalled",
	"timeout",
	"logged_out",
	"missing_ids",
	"too_many",
	"stale",
	"cancelled",
	"aborted",
	"empty",
	"server_partial"
]);
function reasonText(reason) {
	if (!reason) return null;
	return REASONS.has(reason) ? p(`reason_${reason}`) : p("reason_other");
}
function syncErrorText(code) {
	return code && SYNC_ERRORS.has(code) ? p(`sync_err_${code}`) : p("sync_err_other");
}
/** Not logged in to YouTube: becomes the popup's "problem" state. */
function isLoggedOut(s) {
	return Boolean(s && s.state === "error" && (s.error?.code === "logged_out" || s.reason === "logged_out"));
}
function isRunning(s, now) {
	return Boolean(s && s.state === "running" && now - s.started_at < 6e5);
}
/** Summary of the last sync: when, how many channels, signal and the reason in plain language. */
function syncLines(s, now) {
	const lastOk = s?.last_ok_at ?? null;
	if (!s || s.state === "running") return {
		main: lastOk ? p("sync_last_ok", { when: relTime(lastOk, now) }) : p("sync_never"),
		notes: []
	};
	if (s.state === "ok") {
		const when = relTime(s.finished_at ?? lastOk ?? s.started_at, now);
		const signal = s.signal === "complete" ? p("sync_complete") : p("sync_partial");
		const main = [
			when,
			plural("sync_channels", s.sent),
			signal
		].join(" · ");
		const notes = [];
		if (s.signal !== "complete") {
			if (s.needs_visible) notes.push(p("needs_visible"));
			else {
				const r = reasonText(s.reason);
				if (r) notes.push(r);
			}
			notes.push(p("sync_partial_note"));
		}
		return {
			main,
			notes
		};
	}
	const notes = [];
	const r = s.error?.code === "nothing_to_send" ? reasonText(s.reason) : null;
	if (r) notes.push(r);
	notes.push(lastOk ? p("sync_last_ok", { when: relTime(lastOk, now) }) : p("sync_never_ok"));
	return {
		main: syncErrorText(s.error?.code),
		notes
	};
}
// node_modules/preact/jsx-runtime/dist/jsxRuntime.module.js
var f = 0;
Array.isArray;
function u(e, t, n, o, i, u) {
	t || (t = {});
	var a, c, p = t;
	if ("ref" in p) for (c in p = {}, t) "ref" == c ? a = t[c] : p[c] = t[c];
	var l = {
		type: e,
		props: p,
		key: n,
		ref: a,
		__k: null,
		__: null,
		__b: 0,
		__e: null,
		__c: null,
		constructor: void 0,
		__v: --f,
		__i: -1,
		__u: 0,
		__source: i,
		__self: u
	};
	if ("function" == typeof e && (a = e.defaultProps)) for (c in a) void 0 === p[c] && (p[c] = a[c]);
	return l$1.vnode && l$1.vnode(l), l;
}
// extension/src/popup/bar-settings.tsx
var LABEL = {
	left: "bar_left",
	right: "bar_right",
	off: "bar_off"
};
function BarSettings({ prefs, busy, error, shortcut, onChange, onShortcut }) {
	if (!prefs) return null;
	return /* @__PURE__ */ u("section", {
		class: "card bar-settings",
		"data-testid": "bar-settings",
		"aria-labelledby": "bar-title",
		children: [
			/* @__PURE__ */ u("h2", {
				id: "bar-title",
				class: "label",
				children: p("bar_title")
			}),
			/* @__PURE__ */ u("fieldset", {
				class: "choices",
				disabled: busy,
				children: [/* @__PURE__ */ u("legend", {
					class: "body",
					children: p("bar_position")
				}), BAR_POSITIONS.map((pos) => /* @__PURE__ */ u("label", {
					class: "choice",
					children: [/* @__PURE__ */ u("input", {
						type: "radio",
						name: "bar-position",
						value: pos,
						checked: prefs.bar_position === pos,
						onChange: () => onChange({ bar_position: pos })
					}), /* @__PURE__ */ u("span", { children: p(LABEL[pos]) })]
				}, pos))]
			}),
			/* @__PURE__ */ u("label", {
				class: "choice choice-check",
				children: [/* @__PURE__ */ u("input", {
					type: "checkbox",
					checked: prefs.only_favorites,
					disabled: busy,
					"aria-describedby": "bar-fav-hint",
					onChange: (e) => onChange({ only_favorites: e.currentTarget.checked })
				}), /* @__PURE__ */ u("span", { children: p("bar_only_favorites") })]
			}),
			/* @__PURE__ */ u("p", {
				id: "bar-fav-hint",
				class: "meta choice-hint",
				children: p("bar_only_favorites_hint")
			}),
			/* @__PURE__ */ u("p", {
				class: "error",
				"data-testid": "bar-error",
				"aria-live": "assertive",
				children: error ?? ""
			}),
			shortcut !== null ? /* @__PURE__ */ u("p", {
				class: "meta bar-shortcut",
				children: [
					/* @__PURE__ */ u("span", {
						"data-testid": "bar-shortcut",
						children: shortcut ? p("bar_shortcut", { keys: shortcut }) : p("bar_shortcut_none")
					}),
					" ",
					/* @__PURE__ */ u("button", {
						type: "button",
						class: "link",
						"data-testid": "bar-shortcut-change",
						onClick: onShortcut,
						children: p("bar_shortcut_change")
					})
				]
			}) : null
		]
	});
}
function waitingView(items) {
	const count = items.length;
	const allUnsub = items.every((i) => i.action === "unsubscribe");
	const lines = items.slice(0, 5).map((i) => {
		const channel = i.channel_title || i.channel_id;
		return i.action === "resubscribe" ? p("queue_waiting_resubscribe_item", { channel }) : channel;
	});
	if (count > 5) lines.push(p("queue_waiting_more", { count: count - 5 }));
	return {
		state: "waiting",
		heading: null,
		line: plural(allUnsub ? "queue_waiting" : "queue_waiting_changes", count),
		notes: [p("queue_waiting_note")],
		failures: [],
		holdReason: null,
		channels: lines,
		ids: items.map((i) => i.id)
	};
}
var FAIL_REASONS = /* @__PURE__ */ new Set([
	"button_not_found",
	"confirm_not_found",
	"state_unchanged",
	"wrong_channel",
	"logged_out",
	"challenge",
	"timeout",
	"stopped",
	"interrupted",
	"tab_closed",
	"invalid_item",
	"page_error"
]);
/** Stable executor reason → human sentence. */
function queueReasonText(reason) {
	return p(`queue_reason_${reason && FAIL_REASONS.has(reason) ? reason : "other"}`);
}
function progressLine(run) {
	const channel = run.channel_title || run.channel_id || "";
	if (!run.action || run.index <= 0) return p("queue_starting");
	return p(`queue_running_${run.action === "resubscribe" ? "resubscribe" : "unsubscribe"}`, {
		index: run.index,
		total: Math.max(run.total, run.index),
		channel
	});
}
/** How many are left: the server's count, if newer than the round; otherwise what remains of the round. */
function remaining(run, pending) {
	if (pending && Number.isFinite(pending.count) && pending.at >= run.updated_at) return Math.max(0, pending.count);
	return Math.max(0, run.total - run.index);
}
/** Failures of this round (ledger from its start), grouped by reason, in the order they happened. */
function failuresOf(run, ledger) {
	const since = run.started_at ?? Number.POSITIVE_INFINITY;
	const reasons = Object.values(ledger ?? {}).filter((e) => e && e.status === "failed" && typeof e.at === "number" && e.at >= since).sort((a, b) => (a.at ?? 0) - (b.at ?? 0)).map((e) => e.error ?? null);
	if (reasons.length === 0 && run.last?.status === "failed") reasons.push(run.last.error);
	const counts = /* @__PURE__ */ new Map();
	for (const r of reasons) {
		const text = queueReasonText(r);
		counts.set(text, (counts.get(text) ?? 0) + 1);
	}
	return [...counts].map(([text, n]) => n > 1 ? `${n} × ${text}` : text);
}
function queueView(i) {
	const run = i.run && typeof i.run === "object" ? i.run : null;
	const base = {
		heading: null,
		notes: [],
		failures: [],
		holdReason: null
	};
	if (run?.state === "running") {
		if (i.stopRequested || i.ctl?.stopped) return {
			...base,
			state: "stopping",
			line: progressLine(run),
			notes: [p("queue_stopping")]
		};
		return {
			...base,
			state: "running",
			line: progressLine(run),
			notes: [p("queue_running_note")]
		};
	}
	if (i.resuming) return {
		...base,
		state: "resuming",
		line: p("queue_resuming"),
		notes: [p("queue_resuming_note")]
	};
	if (i.waiting?.length) return waitingView(i.waiting);
	if (!run) return null;
	if (run.state === "stopped") {
		const left = remaining(run, i.pending);
		return {
			...base,
			state: "stopped",
			line: left > 0 ? plural("queue_stopped", left) : p("queue_stopped"),
			notes: [p(i.ctl?.by === "tab" ? "queue_stopped_tab" : "queue_stopped_note")]
		};
	}
	const hold = run.hold_reason;
	if (run.state === "paused" && hold && typeof run.hold_until === "number" && run.hold_until > i.now) {
		const when = relTime(run.hold_until, i.now);
		return {
			state: "held",
			holdReason: hold,
			heading: p(`queue_held_${hold}_title`, { count: Math.max(run.index, run.done + run.failed) }),
			line: p(`queue_held_${hold}_body`),
			notes: [p(hold === "cap" ? "queue_held_cap_until" : "queue_held_until", { when })],
			failures: hold === "failures" ? failuresOf(run, null).slice(-1) : []
		};
	}
	if (run.done + run.failed > 0 && i.now - run.updated_at < 864e5) {
		const parts = [];
		if (run.done > 0) parts.push(plural(`queue_done_${run.action === "resubscribe" ? "resubscribe" : "unsubscribe"}`, run.done));
		if (run.failed > 0) parts.push(plural("queue_failed", run.failed));
		return {
			...base,
			state: "done",
			line: parts.join(" · "),
			notes: [p("queue_finished", { when: relTime(run.updated_at, i.now) })],
			failures: run.failed > 0 ? failuresOf(run, i.ledger) : []
		};
	}
	return null;
}
// extension/src/lib/language.ts
/** The language Hermes reported, from the state cache value (`{state, fetched_at}`); `null` = none (not paired). */
function cachedLanguage(cached) {
	const lang = cached?.state?.language;
	return typeof lang === "string" && lang.trim() ? lang : null;
}
/** Applies the rule to the state cache value (absent = not paired = the browser's language). */
function applyCachedLanguage(cached) {
	return setLanguage(cachedLanguage(cached));
}
/**
* Reads the state cache now and follows its changes. Returns the function that stops following.
* Never throws: an unreadable cache means the browser's language.
*/
async function followLanguage() {
	const onChanged = (changes, area) => {
		if (area === "local" && STORAGE_KEYS.stateCache in changes) applyCachedLanguage(changes[STORAGE_KEYS.stateCache].newValue);
	};
	try {
		chrome.storage.onChanged.addListener(onChanged);
		applyCachedLanguage((await chrome.storage.local.get(STORAGE_KEYS.stateCache))[STORAGE_KEYS.stateCache]);
	} catch {
		applyCachedLanguage(null);
	}
	return () => {
		try {
			chrome.storage.onChanged.removeListener(onChanged);
		} catch {}
	};
}
// extension/src/popup/use-language.ts
/** The current language; the page redraws (and `<html lang>` follows) whenever the rule gives another one. */
function useLanguage() {
	const [lang, setLang] = d(getLanguage());
	h(() => {
		let alive = true;
		let stop = null;
		const apply = () => {
			document.documentElement.lang = getLanguage();
			setLang(getLanguage());
		};
		const off = onLanguageChange(apply);
		followLanguage().then((unfollow) => {
			if (!alive) return unfollow();
			stop = unfollow;
			apply();
		});
		return () => {
			alive = false;
			off();
			stop?.();
		};
	}, []);
	return lang;
}
// extension/src/popup/views.tsx
var svg = (d) => /* @__PURE__ */ u("svg", {
	class: "icon",
	viewBox: "0 0 24 24",
	width: "20",
	height: "20",
	"aria-hidden": "true",
	focusable: "false",
	fill: "none",
	stroke: "currentColor",
	"stroke-width": "1.6",
	"stroke-linecap": "round",
	"stroke-linejoin": "round",
	children: d
});
var Icons = {
	mark: () => svg(/* @__PURE__ */ u(S, { children: [/* @__PURE__ */ u("rect", {
		x: "3",
		y: "5",
		width: "18",
		height: "14",
		rx: "3"
	}), /* @__PURE__ */ u("path", {
		d: "M10.5 9.5v5l4-2.5z",
		fill: "currentColor",
		stroke: "none"
	})] })),
	plug: () => svg(/* @__PURE__ */ u(S, { children: [
		/* @__PURE__ */ u("path", { d: "M9 7V3M15 7V3" }),
		/* @__PURE__ */ u("path", { d: "M7 7h10v4a5 5 0 0 1-10 0z" }),
		/* @__PURE__ */ u("path", { d: "M12 16v5" })
	] })),
	key: () => svg(/* @__PURE__ */ u(S, { children: [/* @__PURE__ */ u("circle", {
		cx: "8",
		cy: "15",
		r: "4"
	}), /* @__PURE__ */ u("path", { d: "M11 12l9-9M17 6l3 3M15 8l2 2" })] })),
	user: () => svg(/* @__PURE__ */ u(S, { children: [/* @__PURE__ */ u("circle", {
		cx: "12",
		cy: "8",
		r: "4"
	}), /* @__PURE__ */ u("path", { d: "M4 21a8 8 0 0 1 16 0" })] })),
	alert: () => svg(/* @__PURE__ */ u(S, { children: [/* @__PURE__ */ u("path", { d: "M12 3l9.5 17h-19z" }), /* @__PURE__ */ u("path", { d: "M12 10v4M12 17.5v.01" })] })),
	external: () => svg(/* @__PURE__ */ u(S, { children: [/* @__PURE__ */ u("path", { d: "M14 4h6v6M20 4l-9 9" }), /* @__PURE__ */ u("path", { d: "M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" })] }))
};
function Header({ pill }) {
	const tone = pill === "connected" ? "ok" : pill === "unpaired" || pill === "loading" || pill === "checking" ? "idle" : pill === "unauthorized" ? "bad" : "warn";
	return /* @__PURE__ */ u("header", {
		class: "top",
		children: [
			/* @__PURE__ */ u("span", {
				class: "mark",
				children: Icons.mark()
			}),
			/* @__PURE__ */ u("h1", {
				class: "title",
				children: p("app_name")
			}),
			pill !== "loading" && /* @__PURE__ */ u("span", {
				class: `pill pill-${tone}`,
				"data-testid": "conn-pill",
				children: [/* @__PURE__ */ u("span", {
					class: "dot",
					"aria-hidden": "true"
				}), p(`pill_${pill}`)]
			})
		]
	});
}
function Unpaired({ initialAddress, onSubmit }) {
	const [code, setCode] = d("");
	const [busy, setBusy] = d(false);
	const [error, setError] = d(null);
	const [address, setAddress] = d(initialAddress);
	const [addressError, setAddressError] = d(false);
	const [advancedOpen, setAdvancedOpen] = d(Boolean(initialAddress));
	const input = A(null);
	const busyRef = A(false);
	const addressRef = A(initialAddress);
	addressRef.current = address;
	h(() => {
		input.current?.focus();
	}, []);
	async function submit(value) {
		if (busyRef.current || value.length !== 6) return;
		const parsed = parseAddress(addressRef.current);
		if (!parsed.ok) {
			setAddressError(true);
			setAdvancedOpen(true);
			return;
		}
		busyRef.current = true;
		setBusy(true);
		setError(null);
		const err = await onSubmit(value, parsed);
		busyRef.current = false;
		setBusy(false);
		if (!err) return;
		setError(err);
		requestAnimationFrame(() => {
			input.current?.focus();
			input.current?.select();
		});
	}
	function change(raw) {
		const value = normalizeCode(raw);
		if (input.current && input.current.value !== value) input.current.value = value;
		setCode(value);
		if (error) setError(null);
		if (value.length === 6) submit(value);
	}
	const errorText = error ? pairErrorText(error) : "";
	return /* @__PURE__ */ u("section", {
		class: "pane",
		"aria-labelledby": "tagline",
		children: [
			/* @__PURE__ */ u("p", {
				id: "tagline",
				class: "lead",
				children: p("tagline")
			}),
			/* @__PURE__ */ u("form", {
				class: "code-form",
				onSubmit: (e) => {
					e.preventDefault();
					submit(code);
				},
				children: [
					/* @__PURE__ */ u("label", {
						class: "label",
						for: "code-input",
						children: p("code_label")
					}),
					/* @__PURE__ */ u("div", {
						class: "code-row",
						children: [/* @__PURE__ */ u("input", {
							ref: input,
							id: "code-input",
							"data-testid": "code-input",
							class: `code${error ? " code-error" : ""}`,
							type: "text",
							inputMode: "numeric",
							autocomplete: "one-time-code",
							spellcheck: false,
							placeholder: "000000",
							value: code,
							disabled: busy,
							"aria-invalid": error ? "true" : void 0,
							"aria-describedby": "code-hint pair-error",
							onInput: (e) => change(e.currentTarget.value),
							onPaste: (e) => {
								const pasted = e.clipboardData?.getData("text");
								if (pasted == null) return;
								e.preventDefault();
								change(pasted);
							}
						}), /* @__PURE__ */ u("button", {
							type: "submit",
							class: "btn btn-primary",
							"data-testid": "code-submit",
							disabled: busy || code.length !== 6,
							children: p("connect")
						})]
					}),
					/* @__PURE__ */ u("p", {
						id: "code-hint",
						class: "hint",
						children: p("code_hint")
					}),
					/* @__PURE__ */ u("p", {
						class: "busy",
						role: "status",
						"aria-live": "polite",
						children: busy ? /* @__PURE__ */ u(S, { children: [/* @__PURE__ */ u("span", {
							class: "spinner",
							"aria-hidden": "true"
						}), p("pairing")] }) : null
					}),
					/* @__PURE__ */ u("p", {
						id: "pair-error",
						"data-testid": "pair-error",
						class: "error",
						"aria-live": "assertive",
						"aria-atomic": "true",
						children: errorText
					})
				]
			}),
			/* @__PURE__ */ u("details", {
				class: "disclosure",
				"data-testid": "where-code",
				children: [/* @__PURE__ */ u("summary", { children: p("where_code") }), /* @__PURE__ */ u("ol", {
					class: "steps",
					children: [
						/* @__PURE__ */ u("li", { children: p("where_step1") }),
						/* @__PURE__ */ u("li", { children: p("where_step2") }),
						/* @__PURE__ */ u("li", { children: p("where_step3") })
					]
				})]
			}),
			/* @__PURE__ */ u("details", {
				class: "disclosure",
				"data-testid": "advanced",
				open: advancedOpen,
				onToggle: (e) => setAdvancedOpen(e.currentTarget.open),
				children: [
					/* @__PURE__ */ u("summary", { children: p("advanced") }),
					/* @__PURE__ */ u("p", {
						class: "hint",
						"data-testid": "another-computer",
						children: p("another_computer")
					}),
					/* @__PURE__ */ u("div", {
						class: "field",
						children: [
							/* @__PURE__ */ u("label", {
								class: "label",
								for: "address-input",
								children: p("address_label")
							}),
							/* @__PURE__ */ u("input", {
								id: "address-input",
								"data-testid": "address-input",
								class: "text",
								type: "text",
								inputMode: "url",
								spellcheck: false,
								placeholder: p("address_placeholder"),
								value: address,
								"aria-invalid": addressError ? "true" : void 0,
								"aria-describedby": "address-hint address-error",
								onInput: (e) => {
									const next = e.currentTarget.value;
									addressRef.current = next;
									setAddress(next);
									setAddressError(false);
								}
							}),
							/* @__PURE__ */ u("p", {
								id: "address-hint",
								class: "hint",
								children: p("address_hint")
							}),
							/* @__PURE__ */ u("p", {
								id: "address-error",
								"data-testid": "address-error",
								class: "error",
								"aria-live": "assertive",
								children: addressError ? p("address_invalid") : ""
							})
						]
					})
				]
			})
		]
	});
}
function seenLine(connected, lastOkAt, now) {
	if (!lastOkAt) return null;
	if (connected) return p("seen", { when: relTime(lastOkAt, now) });
	return now - lastOkAt >= 6e4 ? p("seen_last", { when: relTime(lastOkAt, now) }) : null;
}
function Device({ name, pairedAt, lastOkAt, connected, port, host, deviceId, now }) {
	const meta = [pairedAt ? p("paired_on", { date: shortDate(pairedAt) }) : null, seenLine(connected, lastOkAt, now)].filter(Boolean);
	return /* @__PURE__ */ u("section", {
		class: "card device",
		"aria-labelledby": "device-label",
		children: [
			/* @__PURE__ */ u("p", {
				id: "device-label",
				class: "label",
				children: p("this_browser")
			}),
			/* @__PURE__ */ u("p", {
				class: "head",
				"data-testid": "device-name",
				children: name
			}),
			meta.length > 0 && /* @__PURE__ */ u("p", {
				class: "meta",
				children: meta.join(" · ")
			}),
			/* @__PURE__ */ u("details", {
				class: "disclosure disclosure-quiet",
				children: [/* @__PURE__ */ u("summary", { children: p("details") }), /* @__PURE__ */ u("p", {
					class: "meta mono",
					children: [
						port ? p("details_address", { address: `${host || "127.0.0.1"}:${port}` }) : null,
						port && deviceId ? /* @__PURE__ */ u("br", {}) : null,
						deviceId ? p("details_device", { id: deviceId }) : null
					]
				})]
			})
		]
	});
}
function SyncCard({ sync, running, startedAt, error, now, onSyncNow }) {
	const lines = syncLines(sync, now);
	return /* @__PURE__ */ u("section", {
		class: "card",
		"aria-labelledby": "sync-title",
		children: [
			/* @__PURE__ */ u("h2", {
				id: "sync-title",
				class: "label",
				children: p("last_sync")
			}),
			/* @__PURE__ */ u("div", {
				"data-testid": "sync-summary",
				class: "sync-summary",
				children: [/* @__PURE__ */ u("p", {
					class: "body",
					children: lines.main
				}), lines.notes.map((n) => /* @__PURE__ */ u("p", {
					class: "meta",
					children: n
				}, n))]
			}),
			running && /* @__PURE__ */ u("div", {
				class: "progress",
				"data-testid": "sync-progress",
				role: "status",
				"aria-live": "polite",
				children: [
					/* @__PURE__ */ u("div", {
						class: "bar",
						"aria-hidden": "true",
						children: /* @__PURE__ */ u("span", {})
					}),
					/* @__PURE__ */ u("p", {
						class: "body",
						children: p("syncing")
					}),
					/* @__PURE__ */ u("p", {
						class: "meta",
						children: [startedAt ? `${p("syncing_since", { when: relTime(startedAt, now) })} ` : "", p("syncing_note")]
					})
				]
			}),
			/* @__PURE__ */ u("p", {
				class: "error",
				"aria-live": "assertive",
				"data-testid": "sync-error",
				children: error ?? ""
			}),
			/* @__PURE__ */ u(SyncButton, {
				running,
				onClick: onSyncNow
			})
		]
	});
}
function SyncButton({ running, onClick, quiet }) {
	return /* @__PURE__ */ u("button", {
		type: "button",
		class: `btn ${quiet ? "btn-secondary" : "btn-primary"} btn-block`,
		"data-testid": "sync-now",
		disabled: running,
		"aria-busy": running ? "true" : void 0,
		onClick,
		children: [running && /* @__PURE__ */ u("span", {
			class: "spinner",
			"aria-hidden": "true"
		}), p("sync_now")]
	});
}
/**
* Queue card: shows, stops, resumes and — for items already queued in Hermes — asks for the click that lets a
* round run ("Run now"). No choosing or approving items here.
*/
function QueueCard({ view, busy, error, onStop, onResume, onOpenYouTube, onRunNow, onNotNow }) {
	const moving = view.state === "running" || view.state === "stopping" || view.state === "resuming";
	const askYouTube = view.state === "held" && (view.holdReason === "logged_out" || view.holdReason === "challenge");
	return /* @__PURE__ */ u("section", {
		class: `card queue queue-${view.state}`,
		"data-testid": "queue-card",
		"data-state": view.state,
		"aria-labelledby": "queue-title",
		children: [
			/* @__PURE__ */ u("h2", {
				id: "queue-title",
				class: "label",
				children: p("queue_label")
			}),
			view.heading && /* @__PURE__ */ u("p", {
				class: "head",
				children: view.heading
			}),
			/* @__PURE__ */ u("p", {
				class: "body",
				"data-testid": "queue-line",
				"aria-live": "polite",
				"aria-atomic": "true",
				children: view.line
			}),
			moving && /* @__PURE__ */ u("div", {
				class: "bar",
				"aria-hidden": "true",
				children: /* @__PURE__ */ u("span", {})
			}),
			view.channels && view.channels.length > 0 && /* @__PURE__ */ u("ul", {
				class: "waiting",
				"data-testid": "queue-waiting-list",
				children: view.channels.map((c, i) => /* @__PURE__ */ u("li", { children: c }, `${i}:${c}`))
			}),
			view.failures.length > 0 && /* @__PURE__ */ u("ul", {
				class: "fails",
				"data-testid": "queue-failures",
				children: view.failures.map((f) => /* @__PURE__ */ u("li", { children: f }, f))
			}),
			view.notes.map((n) => /* @__PURE__ */ u("p", {
				class: "meta",
				children: n
			}, n)),
			/* @__PURE__ */ u("p", {
				class: "error",
				"aria-live": "assertive",
				"data-testid": "queue-error",
				children: error ?? ""
			}),
			view.state === "waiting" && /* @__PURE__ */ u("div", {
				class: "actions",
				children: [/* @__PURE__ */ u("button", {
					type: "button",
					class: "btn btn-primary",
					"data-testid": "queue-run-now",
					disabled: busy,
					onClick: onRunNow,
					children: p("queue_run_now")
				}), /* @__PURE__ */ u("button", {
					type: "button",
					class: "btn btn-secondary",
					"data-testid": "queue-not-now",
					disabled: busy,
					onClick: onNotNow,
					children: p("queue_not_now")
				})]
			}),
			view.state === "running" && /* @__PURE__ */ u("div", {
				class: "actions",
				children: /* @__PURE__ */ u("button", {
					type: "button",
					class: "btn btn-secondary",
					"data-testid": "queue-stop",
					disabled: busy,
					onClick: onStop,
					children: p("queue_stop")
				})
			}),
			view.state === "stopped" && /* @__PURE__ */ u("div", {
				class: "actions",
				children: /* @__PURE__ */ u("button", {
					type: "button",
					class: "btn btn-primary",
					"data-testid": "queue-resume",
					disabled: busy,
					onClick: onResume,
					children: p("queue_resume")
				})
			}),
			view.state === "held" && /* @__PURE__ */ u("div", {
				class: "actions",
				children: [/* @__PURE__ */ u("button", {
					type: "button",
					class: "btn btn-primary",
					"data-testid": "queue-retry",
					disabled: busy,
					onClick: onResume,
					children: p(view.holdReason === "cap" ? "queue_continue_now" : "queue_retry")
				}), askYouTube && /* @__PURE__ */ u("button", {
					type: "button",
					class: "btn btn-secondary",
					"data-testid": "queue-open-youtube",
					onClick: onOpenYouTube,
					children: p("open_youtube")
				})]
			})
		]
	});
}
function Problem({ kind, title, body, children }) {
	const icon = kind === "closed" ? Icons.plug() : kind === "unauthorized" ? Icons.key() : kind === "logged_out" ? Icons.user() : Icons.alert();
	return /* @__PURE__ */ u("section", {
		class: "card problem",
		"data-testid": "problem",
		role: "alert",
		"aria-labelledby": "problem-title",
		children: [
			/* @__PURE__ */ u("div", {
				class: "problem-head",
				children: [/* @__PURE__ */ u("span", {
					class: `problem-icon problem-${kind}`,
					children: icon
				}), /* @__PURE__ */ u("h2", {
					id: "problem-title",
					class: "head",
					children: title ?? p(`problem_${kind}_title`)
				})]
			}),
			/* @__PURE__ */ u("p", {
				class: "body",
				children: body ?? p(`problem_${kind}_body`)
			}),
			/* @__PURE__ */ u("div", {
				class: "actions",
				children
			})
		]
	});
}
/** The one confirmation before the pairing is erased: Disconnect and Pair again ask the same, focus on Cancel. */
function ConfirmDisconnect({ testid, labelId, onCancel, onConfirm }) {
	const [busy, setBusy] = d(false);
	const safe = A(null);
	h(() => {
		safe.current?.focus();
	}, []);
	return /* @__PURE__ */ u("div", {
		id: `${testid}-confirm`,
		class: "card confirm",
		"data-testid": `${testid}-confirm`,
		role: "alertdialog",
		"aria-labelledby": `${labelId}-title`,
		"aria-describedby": `${labelId}-body`,
		onKeyDown: (e) => {
			if (e.key === "Escape" && !busy) {
				e.preventDefault();
				onCancel();
			}
		},
		children: [
			/* @__PURE__ */ u("p", {
				id: `${labelId}-title`,
				class: "head",
				children: p("disconnect_title")
			}),
			/* @__PURE__ */ u("p", {
				id: `${labelId}-body`,
				class: "body",
				children: p("disconnect_body")
			}),
			/* @__PURE__ */ u("div", {
				class: "actions",
				children: [/* @__PURE__ */ u("button", {
					ref: safe,
					type: "button",
					class: "btn btn-secondary",
					"data-testid": `${testid}-cancel`,
					disabled: busy,
					onClick: onCancel,
					children: p("cancel")
				}), /* @__PURE__ */ u("button", {
					type: "button",
					class: "btn btn-danger",
					"data-testid": `${testid}-yes`,
					disabled: busy,
					onClick: async () => {
						setBusy(true);
						await onConfirm();
					},
					children: busy ? p("disconnecting") : p("disconnect_yes")
				})]
			})
		]
	});
}
/** Opens a confirmation and gives the focus back to its opener when it closes. */
function useConfirm() {
	const [confirming, setConfirming] = d(false);
	const opener = A(null);
	const wasConfirming = A(false);
	h(() => {
		if (!confirming && wasConfirming.current) opener.current?.focus();
		wasConfirming.current = confirming;
	}, [confirming]);
	return [
		confirming,
		setConfirming,
		opener
	];
}
/** "Pair again" erases the pairing: it asks first, like Disconnect (review-022 C-13). */
function PairAgain({ onConfirm }) {
	const [confirming, setConfirming, opener] = useConfirm();
	return /* @__PURE__ */ u(S, { children: [/* @__PURE__ */ u("button", {
		ref: opener,
		type: "button",
		class: "btn btn-secondary",
		"data-testid": "pair-again",
		"aria-expanded": confirming ? "true" : "false",
		"aria-controls": "pair-again-confirm",
		onClick: () => setConfirming(true),
		children: p("pair_again")
	}), confirming && /* @__PURE__ */ u(ConfirmDisconnect, {
		testid: "pair-again",
		labelId: "pa",
		onCancel: () => setConfirming(false),
		onConfirm
	})] });
}
function Footer({ onOpenHermes, onDisconnect }) {
	const [confirming, setConfirming, opener] = useConfirm();
	return /* @__PURE__ */ u(S, { children: [/* @__PURE__ */ u("footer", {
		class: "foot",
		children: [/* @__PURE__ */ u("button", {
			type: "button",
			class: "link",
			"data-testid": "open-hermes",
			onClick: onOpenHermes,
			children: [p("open_hermes"), Icons.external()]
		}), /* @__PURE__ */ u("button", {
			ref: opener,
			type: "button",
			class: "link link-quiet",
			"data-testid": "disconnect",
			"aria-expanded": confirming ? "true" : "false",
			"aria-controls": "disconnect-confirm",
			onClick: () => setConfirming(true),
			children: p("disconnect")
		})]
	}), confirming && /* @__PURE__ */ u(ConfirmDisconnect, {
		testid: "disconnect",
		labelId: "dc",
		onCancel: () => setConfirming(false),
		onConfirm: onDisconnect
	})] });
}
// extension/src/popup/App.tsx
/** Plugin page in Hermes Desktop (`hermes://open/<route>` → app route). */
var HERMES_URL = `hermes://open${DESKTOP_ROUTES.home}`;
var YOUTUBE_URL = "https://www.youtube.com/";
/** Resume requested and no round started (nothing pending on the server): goes back to the summary after this. */
var RESUMING_MS = 2e4;
var UNPAIRED = {
	state: "unpaired",
	port: null,
	device_id: null,
	last_ok_at: null,
	error: null
};
/** States in which the popup asks the background to use the invitation in the package. */
var INVITE_STATES = ["unpaired", "unauthorized"];
/** The version Hermes ships when it is newer than this extension (the update notice), else `null`. */
function newerShipped(cache, running = chrome.runtime.getManifest().version) {
	const shipped = cache?.state?.extension_version;
	return typeof shipped === "string" && isNewer(shipped, running) ? shipped : null;
}
/** Bar preferences from the state cache (no state = not paired = nothing to show). */
function prefsOf(cache) {
	return cache?.state ? normalizePrefs(cache.state.prefs) : null;
}
function pendingOf(cache) {
	const count = cache?.state?.queue_pending;
	return typeof count === "number" && typeof cache?.fetched_at === "number" ? {
		count,
		at: cache.fetched_at
	} : null;
}
function App({ now = Date.now, closeWindow = () => window.close() }) {
	const [conn, setConn] = d(null);
	const [checking, setChecking] = d(false);
	const [sync, setSync] = d(null);
	const [info, setInfo] = d(null);
	const [portOverride, setPortOverride] = d(null);
	const [syncRequested, setSyncRequested] = d(null);
	const [syncError, setSyncError] = d(null);
	const [queueRun, setQueueRun] = d(null);
	const [queueCtl, setQueueCtl] = d(null);
	const [ledger, setLedger] = d(null);
	const [pending, setPending] = d(null);
	const [stopRequested, setStopRequested] = d(false);
	const [resuming, setResuming] = d(false);
	const [queueBusy, setQueueBusy] = d(false);
	const [queueError, setQueueError] = d(null);
	const [waiting, setWaiting] = d(null);
	const [release, setRelease] = d(null);
	const [snoozed, setSnoozed] = d([]);
	const [barPrefs, setBarPrefs] = d(null);
	const [barBusy, setBarBusy] = d(false);
	const [barError, setBarError] = d(null);
	const [shortcut, setShortcut] = d(null);
	const [newer, setNewer] = d(null);
	const [invite, setInvite] = d("pending");
	const [, setTick] = d(0);
	useLanguage();
	const clock = A(now);
	clock.current = now;
	const lastProbe = A(now());
	const refreshConn = q(async (probe = false) => {
		if (probe) {
			lastProbe.current = clock.current();
			setChecking(true);
		}
		const res = await sendRequest("conn.status", probe ? { probe: true } : {});
		if (probe) setChecking(false);
		if (res.ok) setConn(res.data);
		else setConn((c) => c ?? UNPAIRED);
	}, []);
	h(() => {
		const again = () => {
			if (document.visibilityState !== "visible" || clock.current() - lastProbe.current < 5e3) return;
			refreshConn(true);
		};
		document.addEventListener("visibilitychange", again);
		window.addEventListener("focus", again);
		return () => {
			document.removeEventListener("visibilitychange", again);
			window.removeEventListener("focus", again);
		};
	}, [refreshConn]);
	h(() => {
		let alive = true;
		(async () => {
			const got = await chrome.storage.local.get([
				STORAGE_KEYS.syncStatus,
				STORAGE_KEYS.stateCache,
				PAIR_INFO_KEY,
				PAIR_PORT_KEY,
				STORAGE_KEYS.queueRun,
				STORAGE_KEYS.queueCtl,
				STORAGE_KEYS.queueLedger
			]);
			if (!alive) return;
			const cache = got[STORAGE_KEYS.stateCache];
			setSync(got[STORAGE_KEYS.syncStatus] ?? null);
			setInfo(got[PAIR_INFO_KEY] ?? null);
			const port = got[PAIR_PORT_KEY];
			setPortOverride(isExtPort(port) ? port : null);
			setQueueRun(got[STORAGE_KEYS.queueRun] ?? null);
			setQueueCtl(got[STORAGE_KEYS.queueCtl] ?? null);
			setLedger(got[STORAGE_KEYS.queueLedger] ?? null);
			setPending(pendingOf(cache));
			setBarPrefs(prefsOf(cache));
			setNewer(newerShipped(cache));
			await readSessionQueue();
			await refreshConn(false);
			if (alive) await tryInvite();
			if (alive) await refreshConn(true);
			if (!alive || !prefsOf(cache)) return;
			const fresh = await sendRequest("prefs.get", { refresh: true });
			if (alive && fresh.ok) setBarPrefs((cur) => cur ? normalizePrefs(fresh.data) : cur);
		})();
		chrome.commands?.getAll?.().then((list) => alive && setShortcut(list.find((c) => c.name === "toggle-bar")?.shortcut ?? "")).catch(() => void 0);
		async function readSessionQueue() {
			const [wt, rl, sn] = await Promise.all([
				readWaiting(),
				readRelease(),
				readSnooze()
			]);
			if (!alive) return;
			setWaiting(wt);
			setRelease(rl);
			setSnoozed(sn);
		}
		const onChanged = (changes, area) => {
			if (area === "session") {
				if ("queue_waiting" in changes || "queue_release" in changes || "queue_snooze" in changes) readSessionQueue();
				return;
			}
			if (area !== "local") return;
			if (STORAGE_KEYS.syncStatus in changes) {
				const next = changes[STORAGE_KEYS.syncStatus].newValue ?? null;
				setSync(next);
				if (!next || next.state !== "running") setSyncRequested(null);
			}
			if (PAIR_INFO_KEY in changes) setInfo(changes[PAIR_INFO_KEY].newValue ?? null);
			if (STORAGE_KEYS.queueRun in changes) {
				const next = changes[STORAGE_KEYS.queueRun].newValue ?? null;
				setQueueRun(next);
				if (!next || next.state !== "running") setStopRequested(false);
				if (!next || next.state !== "idle") setResuming(false);
			}
			if (STORAGE_KEYS.queueCtl in changes) setQueueCtl(changes[STORAGE_KEYS.queueCtl].newValue ?? null);
			if (STORAGE_KEYS.queueLedger in changes) setLedger(changes[STORAGE_KEYS.queueLedger].newValue ?? null);
			if (STORAGE_KEYS.stateCache in changes) {
				setPending(pendingOf(changes[STORAGE_KEYS.stateCache].newValue));
				setBarPrefs(prefsOf(changes[STORAGE_KEYS.stateCache].newValue));
				setNewer(newerShipped(changes[STORAGE_KEYS.stateCache].newValue));
			}
			if (STORAGE_KEYS.connection in changes) refreshConn(false);
		};
		chrome.storage.onChanged.addListener(onChanged);
		return () => {
			alive = false;
			chrome.storage.onChanged.removeListener(onChanged);
		};
	}, [refreshConn]);
	/**
	* Not paired, or paired with a pairing Hermes refuses (one this browser kept from an earlier install): the invitation
	* in the package (the background sends it once; a later open only reads the outcome).
	*/
	const tryInvite = q(async () => {
		const st = await sendRequest("conn.status", {});
		if (!st.ok || !INVITE_STATES.includes(st.data.state)) {
			setInvite(null);
			return;
		}
		setInvite("running");
		const res = await sendRequest("pair.invite", {});
		const outcome = res.ok ? res.data.outcome : "unreachable";
		setInvite(outcome === "refused" || outcome === "expired" ? "refused" : outcome === "unreachable" ? outcome : null);
		if (outcome === "paired") await refreshConn(false);
	}, [refreshConn]);
	/**
	* Update: Chrome's "Save changes?" inside this click when the folder is already known (the update page then runs by
	* itself), then the update page in a tab (the popup closes when a picker opens).
	*/
	async function startUpdate() {
		let go = false;
		try {
			const kept = await indexedDbHandleStore().get();
			go = Boolean(kept && await ensureWrite(kept, true));
		} catch {
			go = false;
		}
		if (go) {
			await chrome.tabs.create({ url: chrome.runtime.getURL("popup/index.html?update=1&go=1") });
			closeWindow();
			return;
		}
		await sendRequest("update.open", {});
		closeWindow();
	}
	const t0 = now();
	const running = syncRequested !== null || isRunning(sync, t0);
	const waitingItems = unreleased(waiting, release, snoozed);
	const queue = queueView({
		run: queueRun,
		ctl: queueCtl,
		ledger,
		pending,
		now: t0,
		stopRequested,
		resuming,
		waiting: waitingItems
	});
	const queueMoving = queue?.state === "running" || queue?.state === "stopping" || queue?.state === "resuming";
	h(() => {
		const id = setInterval(() => setTick((n) => n + 1), running || queueMoving ? 1e3 : 15e3);
		return () => clearInterval(id);
	}, [running, queueMoving]);
	h(() => {
		if (!resuming) return;
		const id = setTimeout(() => setResuming(false), RESUMING_MS);
		return () => clearTimeout(id);
	}, [resuming]);
	async function submitCode(code, target) {
		const port = target.port;
		const res = await sendRequest("pair.submit", port === null ? { code } : target.host ? {
			code,
			host: target.host,
			port
		} : {
			code,
			port
		});
		setPortOverride(target.host ? null : port);
		if (!res.ok) return res.error;
		setConn(res.data);
		return null;
	}
	async function syncNow() {
		setSyncError(null);
		setSyncRequested(now());
		const res = await sendRequest("sync.now", {});
		if (!res.ok) {
			setSyncRequested(null);
			setSyncError(syncErrorText(res.error.code));
			if (res.error.code === "unauthorized") refreshConn(false);
			return;
		}
		if (!res.data.started) {
			setSyncRequested(null);
			setSyncError(syncErrorText("not_started"));
		}
	}
	/** Stop: only asks the background (which records the stop); the item in progress finishes. */
	async function onQueueStop() {
		setQueueError(null);
		setQueueBusy(true);
		setStopRequested(true);
		const res = await sendRequest("queue.stop", {});
		setQueueBusy(false);
		if (!res.ok) {
			setStopRequested(false);
			setQueueError(p("queue_err"));
		}
	}
	/** Resume / Try again: the background releases the queue; what runs still comes from the server. */
	async function onQueueResume() {
		setQueueError(null);
		setQueueBusy(true);
		setResuming(true);
		const res = await sendRequest("queue.resume", {});
		setQueueBusy(false);
		if (!res.ok) {
			setResuming(false);
			setQueueError(p("queue_err"));
		}
	}
	/**
	* Run now: releases exactly the items the card lists (id, channel and action, in session storage), then asks the
	* background for a fresh state — the round still takes its items from the server, one by one, and only these.
	*/
	async function onQueueRunNow(items) {
		if (!items.length) return;
		setQueueError(null);
		setQueueBusy(true);
		setResuming(true);
		try {
			await releaseQueue(items);
			const res = await sendRequest("queue.resume", {});
			if (!res.ok) throw new Error(res.error.code);
		} catch {
			setResuming(false);
			setQueueError(p("queue_err"));
		} finally {
			setQueueBusy(false);
		}
	}
	/** Not now: these items stay in the Hermes queue and wait; the badge goes away until something new arrives. */
	async function onQueueNotNow(ids) {
		setQueueError(null);
		await snoozeQueue(ids);
		setSnoozed((s) => [.../* @__PURE__ */ new Set([...s, ...ids])]);
	}
	/** Saves a bar preference through the background; shows it right away and puts it back if the save fails. */
	async function onBarChange(patch) {
		const before = barPrefs;
		if (!before) return;
		setBarError(null);
		setBarBusy(true);
		setBarPrefs({
			...before,
			...patch
		});
		const res = await sendRequest("prefs.set", patch);
		setBarBusy(false);
		if (res.ok) setBarPrefs(normalizePrefs(res.data));
		else {
			setBarPrefs(before);
			setBarError(p(failureKey("bar_error", res.error)));
		}
	}
	async function unpair() {
		const res = await sendRequest("pair.unpair", {});
		setSync(null);
		setInfo(null);
		setPortOverride(null);
		setSyncRequested(null);
		setSyncError(null);
		setQueueRun(null);
		setQueueCtl(null);
		setLedger(null);
		setStopRequested(false);
		setResuming(false);
		setConn(res.ok ? res.data : UNPAIRED);
	}
	const open = (url) => void chrome.tabs.create({ url });
	const barCard = /* @__PURE__ */ u(BarSettings, {
		prefs: barPrefs,
		busy: barBusy,
		error: barError,
		shortcut,
		onChange: (patch) => void onBarChange(patch),
		onShortcut: () => open(SHORTCUTS_URL)
	});
	const state = conn?.state ?? null;
	const pill = !conn ? "loading" : checking && state !== "connected" && state !== "unpaired" ? "checking" : conn.state;
	const queueCard = queue ? /* @__PURE__ */ u(QueueCard, {
		view: queue,
		busy: queueBusy,
		error: queueError,
		onStop: () => void onQueueStop(),
		onResume: () => void onQueueResume(),
		onOpenYouTube: () => open(YOUTUBE_URL),
		onRunNow: () => void onQueueRunNow(waitingItems.filter((i) => (queue.ids ?? []).includes(i.id))),
		onNotNow: () => void onQueueNotNow(queue.ids ?? [])
	}) : null;
	let body;
	if (!conn) body = /* @__PURE__ */ u("div", {
		class: "pane skeleton",
		"aria-busy": "true",
		children: [
			/* @__PURE__ */ u("p", {
				class: "sr-only",
				children: p("loading")
			}),
			/* @__PURE__ */ u("span", { class: "sk sk-line" }),
			/* @__PURE__ */ u("span", { class: "sk sk-line sk-short" }),
			/* @__PURE__ */ u("span", { class: "sk sk-block" })
		]
	});
	else if (INVITE_STATES.includes(conn.state) && invite === "pending") body = /* @__PURE__ */ u("div", {
		class: "pane skeleton",
		"aria-busy": "true",
		children: [
			/* @__PURE__ */ u("p", {
				class: "sr-only",
				children: p("loading")
			}),
			/* @__PURE__ */ u("span", { class: "sk sk-line" }),
			/* @__PURE__ */ u("span", { class: "sk sk-line sk-short" })
		]
	});
	else if (INVITE_STATES.includes(conn.state) && invite === "running") body = /* @__PURE__ */ u("div", {
		class: "pane",
		"aria-busy": "true",
		children: /* @__PURE__ */ u("p", {
			class: "status",
			role: "status",
			"data-testid": "invite-running",
			children: p("invite_connecting")
		})
	});
	else if (conn.state === "unpaired") body = /* @__PURE__ */ u("div", {
		class: "pane-stack",
		children: [invite && /* @__PURE__ */ u("div", {
			class: "notice",
			role: "status",
			"data-testid": "invite-problem",
			"data-kind": invite,
			children: [/* @__PURE__ */ u("p", { children: p(invite === "unreachable" ? "invite_unreachable" : "invite_failed") }), invite === "unreachable" && /* @__PURE__ */ u("button", {
				type: "button",
				class: "btn btn-secondary",
				"data-testid": "invite-retry",
				onClick: () => void tryInvite(),
				children: p("invite_retry")
			})]
		}), /* @__PURE__ */ u(Unpaired, {
			initialAddress: portOverride ? `http://127.0.0.1:${portOverride}` : "",
			onSubmit: submitCode
		})]
	});
	else {
		const device = /* @__PURE__ */ u(Device, {
			name: info?.device_name ?? deviceName(),
			pairedAt: info?.paired_at ?? null,
			lastOkAt: conn.last_ok_at,
			connected: conn.state === "connected",
			port: conn.port,
			host: conn.host ?? null,
			deviceId: conn.device_id,
			now: t0
		});
		const footer = /* @__PURE__ */ u(Footer, {
			onOpenHermes: () => open(HERMES_URL),
			onDisconnect: unpair
		});
		const retry = /* @__PURE__ */ u("button", {
			type: "button",
			class: "btn btn-primary",
			"data-testid": "problem-retry",
			disabled: checking,
			onClick: () => void refreshConn(true),
			children: checking ? p("checking") : p("retry")
		});
		if (conn.state === "unauthorized") body = /* @__PURE__ */ u("div", {
			class: "pane",
			children: [/* @__PURE__ */ u(Problem, {
				kind: "unauthorized",
				...unauthorizedText(conn.error),
				children: [retry, /* @__PURE__ */ u(PairAgain, { onConfirm: unpair })]
			}), queueCard]
		});
		else if (conn.state === "reconnect_needed") body = /* @__PURE__ */ u("div", {
			class: "pane",
			children: [
				/* @__PURE__ */ u(Problem, {
					kind: "closed",
					children: [retry, /* @__PURE__ */ u("button", {
						type: "button",
						class: "btn btn-secondary",
						"data-testid": "open-hermes-problem",
						onClick: () => open(HERMES_URL),
						children: p("open_hermes")
					})]
				}),
				queueCard,
				device,
				footer
			]
		});
		else if (conn.state === "error") body = /* @__PURE__ */ u("div", {
			class: "pane",
			children: [
				/* @__PURE__ */ u(Problem, {
					kind: "error",
					body: connErrorText(conn.error),
					children: retry
				}),
				queueCard,
				device,
				footer
			]
		});
		else if (isLoggedOut(sync) && !running) body = /* @__PURE__ */ u("div", {
			class: "pane",
			children: [
				/* @__PURE__ */ u(Problem, {
					kind: "logged_out",
					children: [/* @__PURE__ */ u("button", {
						type: "button",
						class: "btn btn-primary",
						"data-testid": "open-youtube",
						onClick: () => open(YOUTUBE_URL),
						children: p("open_youtube")
					}), /* @__PURE__ */ u(SyncButton, {
						running,
						onClick: () => void syncNow(),
						quiet: true
					})]
				}),
				queueCard,
				device,
				barCard,
				footer
			]
		});
		else body = /* @__PURE__ */ u("div", {
			class: "pane",
			children: [
				queueCard,
				device,
				/* @__PURE__ */ u(SyncCard, {
					sync,
					running,
					startedAt: isRunning(sync, t0) ? sync?.started_at ?? null : null,
					error: syncError,
					now: t0,
					onSyncNow: () => void syncNow()
				}),
				barCard,
				footer
			]
		});
	}
	return /* @__PURE__ */ u("main", {
		class: "popup",
		"data-testid": "conn-state",
		"data-state": state ?? "",
		"aria-busy": conn ? void 0 : "true",
		children: [
			/* @__PURE__ */ u(Header, { pill }),
			newer && conn && conn.state !== "unpaired" && /* @__PURE__ */ u("div", {
				class: "notice notice-update",
				role: "status",
				"data-testid": "update-notice",
				children: [/* @__PURE__ */ u("p", { children: p("update_available", { version: newer }) }), /* @__PURE__ */ u("button", {
					type: "button",
					class: "btn btn-primary",
					"data-testid": "update-open",
					onClick: () => void startUpdate(),
					children: p("update_button")
				})]
			}),
			body
		]
	});
}
/**
* `unauthorized` connection state, text by `error.reason`: a server that could not prove it is this Hermes is not "the
* pairing was removed" (review-022 C-13); the token was not sent and the pairing may still be good.
*/
function unauthorizedText(err) {
	if (err?.reason === "server_unverified") return {
		title: p("problem_unverified_title"),
		body: t("common", "server_unverified")
	};
	return {};
}
/** `error` connection state (transport error stored by the client): text by code. */
function connErrorText(err) {
	const code = err?.code;
	if (err?.reason === "plugin_absent") return t("common", "plugin_absent");
	if (code === "plugin_disabled") return p("err_plugin_disabled");
	if (code === "timeout") return p("err_timeout");
	if (code && [
		"origin_forbidden",
		"origin_mismatch",
		"host_forbidden"
	].includes(code)) return p("err_refused");
	return p("problem_error_body");
}
// extension/src/lib/folder-path.ts
/** `localStorage` key of the last path read from the marker. */
var FOLDER_PATH_KEY = "tube-folder-path";
var MAX_PATH = 1024;
/** A control character (a path shown on screen never has one). */
var CONTROL = /* @__PURE__ */ new RegExp("[\\u0000-\\u001f\\u007f]");
/** `/…` (macOS, Linux), `C:\…` or `\\server\…` (Windows, WSL as Windows sees it). */
var ABSOLUTE = /^(\/|[A-Za-z]:\\|\\\\)/;
/** A path fit to show: a non-empty absolute path, without control characters, of a sane length; else `null`. */
function cleanFolderPath(raw) {
	if (typeof raw !== "string") return null;
	const path = raw.trim();
	if (!path || path.length > MAX_PATH || CONTROL.test(path) || !ABSOLUTE.test(path)) return null;
	return path;
}
function pageStorage() {
	try {
		return globalThis.localStorage ?? null;
	} catch {
		return null;
	}
}
/** The folder's path from its marker (Hermes's marker only), else the one read before, else `null`. Never throws. */
async function readFolderPath(fetchImpl = (i, init) => globalThis.fetch(i, init), store = pageStorage()) {
	try {
		const res = await fetchImpl(chrome.runtime.getURL(FOLDER_MARKER_FILE), { cache: "no-store" });
		if (res.ok) {
			const marker = await res.json();
			const path = marker && marker.created_by === "hermes-tube" && marker.kind === "chrome-extension-folder" ? cleanFolderPath(marker.path) : null;
			if (path) {
				try {
					store?.setItem(FOLDER_PATH_KEY, path);
				} catch {}
				return path;
			}
		}
	} catch {}
	try {
		return cleanFolderPath(store?.getItem(FOLDER_PATH_KEY));
	} catch {
		return null;
	}
}
// extension/src/popup/update-page.tsx
/** The picker remembers where it was last opened, for this id. */
var PICKER_ID = "tube-extension-folder";
/** Where the picker opens the first time: the downloaded folder is usually there. */
var PICKER_START = "downloads";
/** The picker's options: Downloads for a downloaded folder; Chrome's own start for a folder at a known path. */
function pickerOptions(folderPath) {
	return folderPath ? {
		mode: "readwrite",
		id: PICKER_ID
	} : {
		mode: "readwrite",
		id: PICKER_ID,
		startIn: PICKER_START
	};
}
var PROBLEM_KEY = {
	wrong_folder: "update_wrong_folder",
	not_newer: "update_not_newer",
	bad_package: "update_bad_package",
	hash_mismatch: "update_bad_package",
	download_failed: "update_download_failed",
	permission_denied: "update_denied",
	write_failed: "update_write_failed",
	permissions_grow: "update_permissions_grow",
	unsupported: "update_unsupported",
	not_a_folder: "update_not_a_folder"
};
function defaultDeps(folderPath = () => null) {
	return {
		running: runningFromManifest(chrome.runtime.getManifest()),
		handles: indexedDbHandleStore(),
		pick: () => {
			if (!window.showDirectoryPicker) throw new UpdateError("permission_denied", "unsupported");
			return window.showDirectoryPicker(pickerOptions(folderPath()));
		},
		fetchPackage: () => sendRequest("update.fetch", {}),
		reload: () => chrome.runtime.reload()
	};
}
/** The handles of a drop, asked for while the event lasts (the items are gone once it returns). */
function droppedHandles(e) {
	return [...e.dataTransfer?.items ?? []].filter((i) => i?.kind === "file" && typeof i.getAsFileSystemHandle === "function").map((i) => i.getAsFileSystemHandle().catch(() => null));
}
function UpdatePage({ deps, go = false, folderPath = () => readFolderPath() }) {
	useLanguage();
	const [path, setPath] = d(null);
	const pathRef = A(null);
	pathRef.current = path;
	const all = A({
		...defaultDeps(() => pathRef.current),
		...deps
	});
	const [phase, setPhase] = d(null);
	const [problem, setProblem] = d(null);
	const [kept, setKept] = d(null);
	const [dropReady, setDropReady] = d(false);
	const busy = phase !== null && phase !== "done" && problem === null;
	async function run(fromClick, repick = false, dropped) {
		setProblem(null);
		setDropReady(false);
		try {
			if (!await performUpdate({
				...all.current,
				onPhase: setPhase
			}, {
				fromClick,
				repick,
				dropped
			})) {
				setPhase(null);
				if (dropped) {
					setKept(dropped);
					setDropReady(true);
				}
			}
		} catch (e) {
			setPhase(null);
			if (e instanceof UpdateError) setProblem(e.message === "unsupported" ? "unsupported" : e.problem);
			else setProblem("write_failed");
		}
	}
	async function onDrop(e) {
		e.preventDefault();
		if (busy || phase === "done") return;
		const dir = (await Promise.all(droppedHandles(e))).find((h) => h?.kind === "directory");
		if (!dir) {
			setDropReady(false);
			setProblem("not_a_folder");
			return;
		}
		await run(true, false, dir);
	}
	const dropRef = A(onDrop);
	dropRef.current = onDrop;
	h(() => {
		const over = (e) => {
			e.preventDefault();
			if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
		};
		const drop = (e) => void dropRef.current(e);
		window.addEventListener("dragover", over);
		window.addEventListener("drop", drop);
		return () => {
			window.removeEventListener("dragover", over);
			window.removeEventListener("drop", drop);
		};
	}, []);
	h(() => {
		folderPath().then(setPath, () => void 0);
	}, []);
	h(() => {
		all.current.handles.get().then((h) => {
			setKept(h);
			if (go && h) run(false);
		});
	}, []);
	h(() => {
		document.title = p("update_title");
	});
	const message = phase === "checking" || phase === "folder" ? p("update_checking") : phase === "writing" ? p("update_writing") : phase === "done" ? p("update_done") : dropReady ? p("update_dropped") : null;
	const repick = problem === "wrong_folder" || problem === "not_a_folder" || !kept;
	return /* @__PURE__ */ u("main", {
		class: "popup update-page",
		"data-testid": "update-page",
		"data-phase": phase ?? "",
		"data-problem": problem ?? "",
		children: /* @__PURE__ */ u("div", {
			class: "pane",
			children: [
				/* @__PURE__ */ u("h1", {
					class: "title",
					children: p("update_title")
				}),
				/* @__PURE__ */ u("p", {
					class: "muted",
					children: p("update_intro")
				}),
				repick && /* @__PURE__ */ u("p", {
					class: "muted",
					"data-testid": "update-pick-hint",
					children: path ? p("update_pick_hint_here", { path }) : p("update_pick_hint")
				}),
				repick && /* @__PURE__ */ u("p", {
					class: "muted",
					"data-testid": "update-drop",
					children: p("update_drop")
				}),
				message && /* @__PURE__ */ u("p", {
					class: "status",
					role: "status",
					"data-testid": "update-status",
					children: message
				}),
				problem && /* @__PURE__ */ u("p", {
					class: "error",
					role: "alert",
					"data-testid": "update-problem",
					children: p(PROBLEM_KEY[problem])
				}),
				phase !== "done" && problem !== "not_newer" && problem !== "unsupported" && /* @__PURE__ */ u("button", {
					type: "button",
					class: "btn btn-primary",
					"data-testid": "update-go",
					disabled: busy,
					onClick: () => void run(true, repick && problem !== null),
					children: repick ? p(path ? "update_pick_here" : "update_pick") : problem ? p("update_retry") : p("update_go")
				})
			]
		})
	});
}
// extension/src/popup/main.tsx
var update = isUpdateSurface(location.search);
if (isWelcomeSurface(location.search) || update) document.documentElement.dataset.surface = "tab";
var root = document.getElementById("app");
if (root) R(update ? /* @__PURE__ */ u(UpdatePage, { go: new URLSearchParams(location.search).get("go") === "1" }) : /* @__PURE__ */ u(App, {}), root);
