// HermesTube v0.2.2. Built from desktop-src/ by desktop-src/esbuild.config.mjs. Do not edit by hand.

// desktop-src/main.tsx
import {
  PALETTE_AREA as PALETTE_AREA2,
  ROUTES_AREA,
  SIDEBAR_NAV_AREA,
  STATUSBAR_AREAS,
  TRANSCRIPT_DIRECTIVE_AREA
} from "@hermes/plugin-sdk";

// shared/ids.ts
var PLUGIN_ID = "hermes-tube";
var API_PREFIX = `/api/plugins/${PLUGIN_ID}`;
function rpcMethod(name) {
  return `plugin.${PLUGIN_ID}.${name}`;
}
function eventType(name) {
  return `plugin.${PLUGIN_ID}.${name}`;
}
var RPC_CAPABILITY = "plugin-rpc-v1";
var RPC_UNAVAILABLE_CODE = -32601;
var DESKTOP_ROUTES = {
  home: `/${PLUGIN_ID}`,
  manage: `/${PLUGIN_ID}/manage`,
  cleanup: `/${PLUGIN_ID}/cleanup`,
  extras: `/${PLUGIN_ID}/extras`
};
var DIALOG_IDS = {
  onboarding: "onboarding",
  tabEditor: "tab-editor",
  organize: "organize",
  theme: "theme",
  listImport: "list-import",
  history: "history",
  createTab: "create-tab"
};
var PANE_ID = "subscriptions";
var STATUS_CHIP_ID = "new-count";
var PALETTE_COMMANDS = {
  openHome: "open-home",
  organize: "organize",
  cleanup: "cleanup",
  newThemeTab: "new-theme-tab",
  refreshNow: "refresh-now",
  openExtras: "open-extras"
};
var CHAT_DIRECTIVE = "tube-video";
var MESSAGE_KEYS = {
  /** No RPC on this backend (`-32601`/no `plugin-rpc-v1`): `{message}` fallback of the rpc.yaml methods. */
  openDesktopBackend: "open_desktop_backend",
  /** `ext_endpoint_up` false / the extension cannot find the server: "open Hermes to reconnect". */
  reconnectOpenHermes: "reconnect_open_hermes",
  /** Undo refused with reason `already_executed`. */
  alreadyExecuted: "already_executed",
  /** `llm_unavailable`: set a model for the `curator` task (Settings → Models). */
  noModel: "no_model"
};
var STATUS_POLL_MS = 5e3;
var JOB_POLL_MS = 2e3;
var RPC_TIMEOUT_MS = 3e4;
var EXT_PORT_BASE = 47615;
var EXT_PORT_SPAN = 10;
var EXT_PORTS = Array.from({ length: EXT_PORT_SPAN }, (_, i) => EXT_PORT_BASE + i);

// desktop-src/chat/index.tsx
import { Button as Button11, Codicon as Codicon17 } from "@hermes/plugin-sdk";

// desktop-src/components/Page.tsx
import { Button, Codicon } from "@hermes/plugin-sdk";

// desktop-src/lib/i18n.ts
import { usePluginI18n } from "@hermes/plugin-sdk";
import { useCallback } from "react";

// desktop-src/lib/build.ts
import { atom, useValue } from "@hermes/plugin-sdk";

// desktop-src/lib/lifecycle.ts
var resets = /* @__PURE__ */ new Set();
function onShellReset(fn) {
  resets.add(fn);
}
function resetShellState() {
  for (const fn of resets) {
    try {
      fn();
    } catch {
    }
  }
}

// desktop-src/lib/ctx.ts
var current = null;
function setPluginContext(ctx) {
  current = ctx;
}
function getPluginContext() {
  if (!current) throw new Error(`${PLUGIN_ID}: plugin context not registered`);
  return current;
}
function maybePluginContext() {
  return current;
}
onShellReset(() => {
  current = null;
});

// desktop-src/lib/build.ts
var MARK = /^tube-build:([0-9a-f]{64})$/;
var UNSTAMPED = /^0+$/;
var RELOAD_TRIED_KEY = "stale-screen-reload";
function embedded() {
  const raw = true ? "tube-build:457105a87273f595f1278cf4e950f556ae348464ee626855439936610112e1d4" : "";
  const m = MARK.exec(raw);
  if (!m || UNSTAMPED.test(m[1])) return null;
  return { version: true ? "0.2.2" : "", build: m[1] };
}
var screenOverride;
function screenBuild() {
  return screenOverride !== void 0 ? screenOverride : embedded();
}
var $diskBuild = atom(null);
onShellReset(() => $diskBuild.set(null));
function asBuild(value) {
  if (!value || typeof value !== "object") return null;
  const { version, build } = value;
  return typeof build === "string" && /^[0-9a-f]{64}$/.test(build) ? { version: typeof version === "string" ? version : "", build } : null;
}
function noteStatus(data) {
  const next = data && typeof data === "object" ? asBuild(data.desktop_build) : null;
  const prev = $diskBuild.get();
  if (prev?.build === next?.build && prev?.version === next?.version) return;
  $diskBuild.set(next);
}
function parts(version) {
  return version.split(/[.+-]/).map((p) => /^\d+$/.test(p) ? Number(p) : 0);
}
function compareVersions(a, b) {
  const x = parts(a);
  const y = parts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}
function isStaleBuild(screen, disk) {
  if (!screen || !disk) return false;
  if (screen.build === disk.build) return false;
  return compareVersions(screen.version, disk.version) <= 0;
}
function tried(screen, disk) {
  const ctx = maybePluginContext();
  const got = ctx?.storage?.get(RELOAD_TRIED_KEY, null);
  return !!got && got.from === screen.build && got.to === disk.build;
}
var clicked = false;
onShellReset(() => {
  clicked = false;
});
function staleScreenNow() {
  const screen = screenBuild();
  const disk = $diskBuild.get();
  return isStaleBuild(screen, disk) && (clicked || !tried(screen, disk));
}
function useStaleScreen() {
  const disk = useValue($diskBuild);
  const screen = screenBuild();
  return isStaleBuild(screen, disk) && (clicked || !tried(screen, disk));
}
function reloadScreen() {
  clicked = true;
  const ctx = maybePluginContext();
  const screen = screenBuild();
  const disk = $diskBuild.get();
  if (screen && disk) ctx?.storage?.set(RELOAD_TRIED_KEY, { from: screen.build, to: disk.build });
  ctx?.runAction?.("nav.commandPalette");
}

// desktop-src/locales/en/chrome.json
var palette = {
  "open-home": {
    label: "Subscriptions: open",
    keywords: "youtube subscriptions home feed videos new"
  },
  "refresh-now": {
    label: "Subscriptions: refresh now",
    keywords: "youtube subscriptions refresh update rss fetch reload"
  },
  "new-theme-tab": {
    label: "Subscriptions: new topic tab",
    keywords: "youtube subscriptions theme tab topic new create"
  },
  organize: {
    label: "Subscriptions: organize with Hermes",
    keywords: "youtube subscriptions organize folders sort ai"
  },
  cleanup: {
    label: "Subscriptions: clean up",
    keywords: "youtube subscriptions cleanup unsubscribe tidy inactive"
  },
  connect: {
    label: "HermesTube: Connect a browser or add a channel",
    keywords: "youtube subscriptions extension browser chrome connect pair code channel add link welcome setup"
  }
};

// desktop-src/locales/en/common.json
var plugin_name = "HermesTube";
var loading = "Loading…";
var retry = "Try again";
var update_restart = "Restart Hermes to finish updating HermesTube.";
var stale_screen = {
  text: "HermesTube was updated. To use the new version, open the command palette and run “Reload desktop plugins”.",
  reload: "Open command palette"
};
var error_title = "Something went wrong";
var texts_unavailable = "HermesTube couldn't load its texts from Hermes.";
var plugin_absent = "HermesTube is not installed on the Hermes this window is connected to ({name}).";
var plugin_absent_unnamed = "HermesTube is not installed on the Hermes this window is connected to.";
var pane = {
  title: "Subscriptions",
  open_page: "Open HermesTube",
  open_page_short: "Open",
  open_page_tip: "Open HermesTube in the center"
};

// desktop-src/locales/en/panes.json
var palette2 = {
  show: {
    label: "HermesTube: Show channels panel",
    keywords: "youtube subscriptions channels panel sidebar show open tab"
  }
};

// desktop-src/locales/pt-BR/chrome.json
var palette3 = {
  "open-home": {
    label: "Inscrições: abrir",
    keywords: "youtube inscrições início feed vídeos novos"
  },
  "refresh-now": {
    label: "Inscrições: atualizar agora",
    keywords: "youtube inscrições atualizar buscar rss recarregar"
  },
  "new-theme-tab": {
    label: "Inscrições: nova aba por assunto",
    keywords: "youtube inscrições tema aba assunto nova criar"
  },
  organize: {
    label: "Inscrições: organizar com o Hermes",
    keywords: "youtube inscrições organizar pastas ordenar ia"
  },
  cleanup: {
    label: "Inscrições: faxina",
    keywords: "youtube inscrições faxina cancelar limpar inativos"
  },
  connect: {
    label: "HermesTube: Conectar um navegador ou adicionar um canal",
    keywords: "youtube inscrições extensão navegador conectar parear código canal adicionar link boas-vindas configurar"
  }
};

// desktop-src/locales/pt-BR/common.json
var plugin_name2 = "HermesTube";
var loading2 = "Carregando…";
var retry2 = "Tentar de novo";
var update_restart2 = "Reinicie o Hermes para terminar de atualizar o HermesTube.";
var stale_screen2 = {
  text: "O HermesTube foi atualizado. Para usar a versão nova, abra a paleta de comandos e execute “Reload desktop plugins”.",
  reload: "Abrir paleta de comandos"
};
var error_title2 = "Algo deu errado";
var texts_unavailable2 = "O HermesTube não conseguiu carregar os textos do Hermes.";
var plugin_absent2 = "O HermesTube não está instalado no Hermes conectado a esta janela ({name}).";
var plugin_absent_unnamed2 = "O HermesTube não está instalado no Hermes conectado a esta janela.";
var pane2 = {
  title: "Inscrições",
  open_page: "Abrir o HermesTube",
  open_page_short: "Abrir",
  open_page_tip: "Abrir o HermesTube no centro"
};

// desktop-src/locales/pt-BR/panes.json
var palette4 = {
  show: {
    label: "HermesTube: mostrar o painel de canais",
    keywords: "youtube inscrições canais painel lateral mostrar abrir aba"
  }
};

// desktop-src/lib/i18n.ts
var LOCALES = ["en", "pt-BR"];
var PT_LOCALE_IDS = ["pt-br", "pt-BR", "pt"];
var asMessages = (v) => v;
var EMBEDDED = {
  en: {
    common: asMessages({
      plugin_name,
      loading,
      retry,
      error_title,
      texts_unavailable,
      update_restart,
      plugin_absent,
      plugin_absent_unnamed,
      stale_screen,
      pane
    }),
    chrome: asMessages({ palette }),
    panes: asMessages({ palette: palette2 })
  },
  "pt-BR": {
    common: asMessages({
      plugin_name: plugin_name2,
      loading: loading2,
      retry: retry2,
      error_title: error_title2,
      texts_unavailable: texts_unavailable2,
      update_restart: update_restart2,
      plugin_absent: plugin_absent2,
      plugin_absent_unnamed: plugin_absent_unnamed2,
      stale_screen: stale_screen2,
      pane: pane2
    }),
    chrome: asMessages({ palette: palette3 }),
    panes: asMessages({ palette: palette4 })
  }
};
function localeFolder(appLocale) {
  return PT_LOCALE_IDS.includes(appLocale ?? "") ? "pt-BR" : "en";
}
function bundlesFor(folder, messages) {
  const tree = messages;
  if (folder === "en") return { en: tree };
  const out = {};
  for (const id of PT_LOCALE_IDS) out[id] = tree;
  return out;
}
function registerEmbeddedTexts(ctx) {
  if (typeof ctx.i18n?.register !== "function") return;
  ctx.i18n.register({ ...bundlesFor("en", EMBEDDED.en), ...bundlesFor("pt-BR", EMBEDDED["pt-BR"]) });
}
function interpolate(text2, vars2) {
  if (!vars2) return text2;
  return text2.replace(/\{(\w+)\}/g, (m, name) => name in vars2 ? String(vars2[name]) : m);
}
function lookup(tree, path2) {
  let node = tree;
  for (const part of path2.split(".")) {
    if (!node || typeof node !== "object") return void 0;
    node = node[part];
  }
  return typeof node === "string" ? node : void 0;
}
var loadedEnglish = () => void 0;
function setLoadedEnglish(source) {
  loadedEnglish = source;
}
function fallback(ns, key) {
  return lookup(loadedEnglish()?.[ns], key) ?? lookup(EMBEDDED.en[ns], key) ?? "";
}
function useT(ns = "common") {
  const pt = usePluginI18n(PLUGIN_ID);
  return useCallback(
    (key, vars2) => {
      const full = `${ns}.${key}`;
      const hit = pt(full);
      return interpolate(typeof hit === "string" && hit !== full ? hit : fallback(ns, key), vars2);
    },
    [pt, ns]
  );
}
function tNow(ns, key, vars2) {
  const full = `${ns}.${key}`;
  const t = maybePluginContext()?.i18n?.t;
  const hit = typeof t === "function" ? t(full) : full;
  return interpolate(typeof hit === "string" && hit !== full ? hit : fallback(ns, key), vars2);
}
function errorText(t, error) {
  const missing = (text3, key2) => !text3 || text3 === key2 || text3 === `common.${key2}`;
  if (error.code === "not_found" && error.message === "unknown route" && !staleScreenNow()) {
    const restart = t("update_restart");
    if (!missing(restart, "update_restart")) return restart;
  }
  const key = `errors.${error.code}`;
  const text2 = t(key);
  return missing(text2, key) ? error.message : text2;
}

// raw-css:desktop-src/styles/channel.css
var channel_default = [
  "/* Channel: ChannelAvatar, FolderChip/TagChip, ChannelTable/ChannelRow, Tree/TreeItem. */",
  "",
  "/* --------------------------------------------------------------- Avatar */",
  "",
  ".PFX_avatar {",
  "  display: inline-grid;",
  "  flex: none;",
  "  place-items: center;",
  "  overflow: hidden;",
  "  border-radius: 999px;",
  "  object-fit: cover;",
  "  background: var(--ui-bg-tertiary);",
  "  box-shadow: inset 0 0 0 1px var(--ui-stroke-quaternary);",
  "  color: var(--ui-text-secondary);",
  "  font-weight: 600;",
  "  line-height: 1;",
  "  user-select: none;",
  "}",
  "",
  "/* fallback (no photo or the photo failed): stable tone derived from the name (the SDK's profileColor), soft on the background",
  "   and mixed with the theme text on the letter — legible in light and dark */",
  ".PFX_avatar-fallback {",
  "  background: var(--PFX_avatar-soft, var(--ui-bg-tertiary));",
  "  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--PFX_avatar-tone, var(--ui-text-secondary)) 22%, transparent);",
  "  color: color-mix(in srgb, var(--PFX_avatar-tone, var(--ui-text-secondary)) 52%, var(--ui-text-primary));",
  "  font-weight: 600;",
  "  letter-spacing: -0.02em;",
  "  text-transform: none;",
  "}",
  "",
  "img.PFX_avatar {",
  "  background: var(--ui-bg-quaternary);",
  "}",
  "",
  "/* --------------------------------------------------------------- Chips (folder, tag) */",
  "",
  ".PFX_chip {",
  "  display: inline-flex;",
  "  align-items: center;",
  "  gap: 4px;",
  "  max-width: 12rem;",
  "  height: 22px;",
  "  padding: 0 8px;",
  "  border: 1px solid var(--ui-stroke-tertiary);",
  "  border-radius: 999px;",
  "  background: transparent;",
  "  color: var(--ui-text-secondary);",
  "  font-size: var(--PFX_fs-label);",
  "  line-height: var(--PFX_lh-label);",
  "  font-weight: 450;",
  "  white-space: nowrap;",
  "  transition:",
  "    border-color var(--PFX_dur) var(--PFX_ease),",
  "    background-color var(--PFX_dur) var(--PFX_ease);",
  "}",
  "",
  "button.PFX_chip:hover {",
  "  border-color: var(--ui-stroke-secondary);",
  "  background: var(--ui-bg-quinary);",
  "  color: var(--ui-text-primary);",
  "}",
  "",
  ".PFX_chip[data-active='true'] {",
  "  border-color: var(--ui-text-quaternary);",
  "  background: var(--ui-bg-quaternary);",
  "  color: var(--ui-text-primary);",
  "}",
  "",
  ".PFX_chip-icon {",
  "  flex: none;",
  "  color: var(--PFX_fg3);",
  "}",
  "",
  ".PFX_chip-hash {",
  "  color: var(--ui-text-quaternary);",
  "}",
  "",
  ".PFX_chip-label {",
  "  min-width: 0;",
  "  overflow: hidden;",
  "  text-overflow: ellipsis;",
  "}",
  "",
  ".PFX_chip-count {",
  "  color: var(--PFX_fg3);",
  "  font-variant-numeric: tabular-nums;",
  "}",
  "",
  ".PFX_chip-remove {",
  "  display: inline-grid;",
  "  place-items: center;",
  "  width: 14px;",
  "  height: 14px;",
  "  margin-right: -4px;",
  "  border-radius: 999px;",
  "  color: var(--PFX_fg3);",
  "}",
  "",
  ".PFX_chip-remove:hover {",
  "  background: var(--ui-control-hover-background);",
  "  color: var(--ui-text-primary);",
  "}",
  "",
  ".PFX_chip[data-skeleton] {",
  "  width: 72px;",
  "}",
  "",
  "/* --------------------------------------------------------------- ChannelTable / ChannelRow */",
  "",
  ".PFX_table {",
  "  display: flex;",
  "  flex-direction: column;",
  "  min-width: 0;",
  "  container-type: inline-size;",
  "  container-name: PFX_table;",
  "}",
  "",
  ".PFX_crow {",
  "  --PFX_cols: minmax(200px, 2.4fr) minmax(108px, 1fr) minmax(120px, 1.2fr) 56px minmax(150px, 1.6fr) 32px;",
  "  position: relative;",
  "  display: grid;",
  "  grid-template-columns: var(--PFX_cols);",
  "  align-items: center;",
  "  column-gap: var(--PFX_s3);",
  "  min-height: 52px;",
  "  padding: 6px var(--PFX_s3);",
  "  border-bottom: 1px solid var(--ui-stroke-quaternary);",
  "  color: var(--ui-text-primary);",
  "  transition: background-color var(--PFX_dur) var(--PFX_ease);",
  "}",
  "",
  ".PFX_table[data-selectable='true'] .PFX_crow {",
  "  --PFX_cols: 20px minmax(200px, 2.4fr) minmax(108px, 1fr) minmax(120px, 1.2fr) 56px minmax(150px, 1.6fr) 32px;",
  "}",
  "",
  ".PFX_crow[data-head='true'] {",
  "  min-height: 32px;",
  "  padding-top: 0;",
  "  padding-bottom: 0;",
  "  border-bottom-color: var(--ui-stroke-tertiary);",
  "  color: var(--PFX_fg3);",
  "}",
  "",
  ".PFX_crow:not([data-head='true']):hover {",
  "  background: var(--ui-row-hover-background);",
  "}",
  "",
  ".PFX_crow[aria-selected='true'] {",
  "  background: var(--ui-row-active-background);",
  "}",
  "",
  ".PFX_ccell {",
  "  display: flex;",
  "  align-items: center;",
  "  gap: var(--PFX_s2);",
  "  min-width: 0;",
  "}",
  "",
  ".PFX_ccell[data-col='new'] {",
  "  justify-content: flex-end;",
  "}",
  "",
  ".PFX_ccell[data-col='tags'],",
  ".PFX_ccell[data-col='folder'] {",
  "  flex-wrap: nowrap;",
  "  overflow: hidden;",
  "}",
  "",
  ".PFX_chead {",
  "  font-size: var(--PFX_fs-label);",
  "  line-height: var(--PFX_lh-label);",
  "  font-weight: 500;",
  "  letter-spacing: 0.04em;",
  "}",
  "",
  ".PFX_cname {",
  "  display: flex;",
  "  flex-direction: column;",
  "  min-width: 0;",
  "}",
  "",
  ".PFX_cname-title {",
  "  display: flex;",
  "  align-items: center;",
  "  gap: 6px;",
  "  min-width: 0;",
  "  font-weight: 550;",
  "}",
  "",
  ".PFX_cname-sub {",
  "  color: var(--PFX_fg3);",
  "}",
  "",
  ".PFX_clast {",
  "  display: flex;",
  "  flex-direction: column;",
  "  min-width: 0;",
  "  color: var(--ui-text-secondary);",
  "}",
  "",
  ".PFX_clast-when {",
  "  color: var(--PFX_fg3);",
  "  font-variant-numeric: tabular-nums;",
  "}",
  "",
  ".PFX_cnone {",
  "  color: var(--PFX_fg3);",
  "}",
  "",
  ".PFX_fav {",
  "  display: inline-grid;",
  "  place-items: center;",
  "  width: 20px;",
  "  height: 20px;",
  "  border-radius: 5px;",
  "  color: var(--ui-text-tertiary);",
  "}",
  "",
  ".PFX_fav:hover {",
  "  background: var(--ui-control-hover-background);",
  "  color: var(--ui-text-secondary);",
  "}",
  "",
  ".PFX_fav[aria-pressed='true'] {",
  "  color: var(--ui-text-primary);",
  "}",
  "",
  "@container PFX_table (max-width: 860px) {",
  "  .PFX_crow,",
  "  .PFX_table[data-selectable='true'] .PFX_crow {",
  "    --PFX_cols: minmax(180px, 2fr) minmax(100px, 1fr) 48px minmax(130px, 1.4fr) 32px;",
  "  }",
  "",
  "  .PFX_table[data-selectable='true'] .PFX_crow {",
  "    --PFX_cols: 20px minmax(180px, 2fr) minmax(100px, 1fr) 48px minmax(130px, 1.4fr) 32px;",
  "  }",
  "",
  "  .PFX_ccell[data-col='tags'] {",
  "    display: none;",
  "  }",
  "}",
  "",
  "@container PFX_table (max-width: 600px) {",
  "  .PFX_crow {",
  "    --PFX_cols: minmax(0, 1fr) 40px 28px;",
  "  }",
  "",
  "  .PFX_table[data-selectable='true'] .PFX_crow {",
  "    --PFX_cols: 20px minmax(0, 1fr) 40px 28px;",
  "  }",
  "",
  "  .PFX_ccell[data-col='folder'],",
  "  .PFX_ccell[data-col='last'] {",
  "    display: none;",
  "  }",
  "",
  "  .PFX_crow {",
  "    padding-left: var(--PFX_s2);",
  "    padding-right: var(--PFX_s2);",
  "  }",
  "}",
  "",
  "/* --------------------------------------------------------------- Tree / TreeItem (side pane) */",
  "",
  ".PFX_tree {",
  "  display: flex;",
  "  flex-direction: column;",
  "  gap: 1px;",
  "  margin: 0;",
  "  padding: var(--PFX_s1);",
  "  list-style: none;",
  "}",
  "",
  ".PFX_tree-item {",
  "  list-style: none;",
  "  outline: none;",
  "}",
  "",
  ".PFX_tree-group {",
  "  display: flex;",
  "  flex-direction: column;",
  "  gap: 1px;",
  "  margin: 1px 0 0;",
  "  padding: 0;",
  "  list-style: none;",
  "}",
  "",
  ".PFX_tree-row {",
  "  display: flex;",
  "  align-items: center;",
  "  gap: 6px;",
  "  height: 28px;",
  "  padding: 0 var(--PFX_s2) 0 calc(4px + (var(--PFX_level, 1) - 1) * 16px);",
  "  border-radius: var(--PFX_r-control);",
  "  color: var(--ui-text-secondary);",
  "  font-size: var(--PFX_fs-body);",
  "  line-height: var(--PFX_lh-body);",
  "  cursor: default;",
  "  user-select: none;",
  "  transition: background-color 120ms var(--PFX_ease);",
  "}",
  "",
  ".PFX_tree-row:hover {",
  "  background: var(--ui-row-hover-background);",
  "}",
  "",
  ".PFX_tree-item[aria-selected='true'] > .PFX_tree-row {",
  "  background: var(--ui-row-active-background);",
  "  color: var(--ui-text-primary);",
  "}",
  "",
  ".PFX_tree-item:focus-visible > .PFX_tree-row {",
  "  outline: 2px solid var(--PFX_ring);",
  "  outline-offset: -2px;",
  "}",
  "",
  ".PFX_tree-row[data-drop='true'] {",
  "  background: var(--ui-bg-quaternary);",
  "  box-shadow: inset 0 0 0 1px var(--ui-text-quaternary);",
  "}",
  "",
  ".PFX_tree-caret {",
  "  display: inline-grid;",
  "  flex: none;",
  "  place-items: center;",
  "  width: 16px;",
  "  height: 16px;",
  "  border-radius: 4px;",
  "  color: var(--PFX_fg3);",
  "  transition: transform var(--PFX_dur) var(--PFX_ease);",
  "}",
  "",
  ".PFX_tree-caret:hover {",
  "  color: var(--ui-text-secondary);",
  "}",
  "",
  ".PFX_tree-item[aria-expanded='true'] > .PFX_tree-row .PFX_tree-caret {",
  "  transform: rotate(90deg);",
  "}",
  "",
  ".PFX_tree-spacer {",
  "  flex: none;",
  "  width: 16px;",
  "}",
  "",
  ".PFX_tree-icon {",
  "  flex: none;",
  "  color: var(--PFX_fg3);",
  "}",
  "",
  ".PFX_tree-label {",
  "  flex: 1 1 auto;",
  "  min-width: 0;",
  "  overflow: hidden;",
  "  white-space: nowrap;",
  "  text-overflow: ellipsis;",
  "}",
  "",
  ".PFX_tree-count {",
  "  flex: none;",
  "  color: var(--ui-accent);",
  "  font-size: var(--PFX_fs-label);",
  "  line-height: var(--PFX_lh-label);",
  "  font-weight: 550;",
  "  font-variant-numeric: tabular-nums;",
  "}",
  "",
  ".PFX_tree-actions {",
  "  display: none;",
  "  flex: none;",
  "  align-items: center;",
  "}",
  "",
  ".PFX_tree-row:hover .PFX_tree-actions,",
  ".PFX_tree-item:focus-within > .PFX_tree-row .PFX_tree-actions {",
  "  display: inline-flex;",
  "}",
  ""
].join("\n");

// raw-css:desktop-src/styles/flows.css
var flows_default = [
  "/* AI and welcome flows: StepProgress, SuggestionGroup/Row, ApprovalCard, PathCard, PairingCode. */",
  "",
  "/* --------------------------------------------------------------- StepProgress */",
  "",
  ".PFX_steps {",
  "  display: flex;",
  "  flex-direction: column;",
  "  margin: 0;",
  "  padding: 0;",
  "  list-style: none;",
  "}",
  "",
  ".PFX_step {",
  "  position: relative;",
  "  display: grid;",
  "  grid-template-columns: 20px minmax(0, 1fr);",
  "  column-gap: 10px;",
  "  padding-bottom: 14px;",
  "}",
  "",
  ".PFX_step:last-child {",
  "  padding-bottom: 0;",
  "}",
  "",
  ".PFX_step:not(:last-child)::before {",
  "  content: '';",
  "  position: absolute;",
  "  left: 9.5px;",
  "  top: 23px;",
  "  bottom: 3px;",
  "  width: 1px;",
  "  background: var(--ui-stroke-tertiary);",
  "}",
  "",
  ".PFX_step[data-status='done']:not(:last-child)::before {",
  "  background: var(--ui-text-quaternary);",
  "}",
  "",
  ".PFX_step-icon {",
  "  display: grid;",
  "  place-items: center;",
  "  width: 20px;",
  "  height: 20px;",
  "  color: var(--ui-text-quaternary);",
  "}",
  "",
  ".PFX_step[data-status='running'] .PFX_step-icon {",
  "  color: var(--ui-text-primary);",
  "}",
  "",
  ".PFX_step[data-status='done'] .PFX_step-icon {",
  "  color: var(--ui-text-secondary);",
  "}",
  "",
  ".PFX_step[data-status='failed'] .PFX_step-icon {",
  "  color: var(--ui-red);",
  "}",
  "",
  ".PFX_step-text {",
  "  display: flex;",
  "  flex-direction: column;",
  "  min-width: 0;",
  "  padding-top: 1px;",
  "}",
  "",
  ".PFX_step-label {",
  "  color: var(--PFX_fg3);",
  "}",
  "",
  ".PFX_step[data-status='running'] .PFX_step-label {",
  "  color: var(--ui-text-primary);",
  "  font-weight: 550;",
  "}",
  "",
  ".PFX_step[data-status='done'] .PFX_step-label {",
  "  color: var(--ui-text-secondary);",
  "}",
  "",
  ".PFX_step[data-status='failed'] .PFX_step-label {",
  "  color: var(--ui-text-primary);",
  "}",
  "",
  ".PFX_step-detail {",
  "  color: var(--PFX_fg3);",
  "  font-variant-numeric: tabular-nums;",
  "}",
  "",
  "/* --------------------------------------------------------------- SuggestionGroup / SuggestionRow */",
  "",
  ".PFX_sgroup {",
  "  display: flex;",
  "  flex-direction: column;",
  "  min-width: 0;",
  "  border: 1px solid var(--ui-stroke-tertiary);",
  "  border-radius: var(--PFX_r-card);",
  "  overflow: hidden;",
  "}",
  "",
  ".PFX_sgroup-head {",
  "  display: flex;",
  "  align-items: center;",
  "  flex-wrap: wrap;",
  "  gap: 6px var(--PFX_s2);",
  "  padding: 10px var(--PFX_s3);",
  "  border-bottom: 1px solid var(--ui-stroke-quaternary);",
  "  background: var(--ui-bg-quinary);",
  "}",
  "",
  ".PFX_sgroup-title {",
  "  display: flex;",
  "  align-items: baseline;",
  "  gap: var(--PFX_s2);",
  "  flex: 1 1 auto;",
  "  min-width: 0;",
  "  margin: 0;",
  "}",
  "",
  ".PFX_sgroup-meta {",
  "  color: var(--PFX_fg3);",
  "  font-weight: 450;",
  "}",
  "",
  ".PFX_sgroup-actions {",
  "  display: flex;",
  "  align-items: center;",
  "  gap: 6px;",
  "  margin-left: auto;",
  "}",
  "",
  ".PFX_srow {",
  "  display: grid;",
  "  grid-template-columns: 28px minmax(0, 1fr) auto;",
  "  align-items: center;",
  "  column-gap: 10px;",
  "  padding: 10px var(--PFX_s3);",
  "  transition:",
  "    background-color var(--PFX_dur) var(--PFX_ease),",
  "    opacity var(--PFX_dur) var(--PFX_ease);",
  "}",
  "",
  ".PFX_srow + .PFX_srow {",
  "  border-top: 1px solid var(--ui-stroke-quaternary);",
  "}",
  "",
  ".PFX_srow:hover {",
  "  background: var(--ui-row-hover-background);",
  "}",
  "",
  ".PFX_srow[data-status='rejected'] {",
  "  opacity: 0.55;",
  "}",
  "",
  ".PFX_srow[data-status='rejected'] .PFX_srow-subject {",
  "  text-decoration: line-through;",
  "  text-decoration-color: var(--ui-text-quaternary);",
  "}",
  "",
  ".PFX_srow-main {",
  "  display: flex;",
  "  flex-direction: column;",
  "  gap: 1px;",
  "  min-width: 0;",
  "}",
  "",
  ".PFX_srow-line {",
  "  display: flex;",
  "  align-items: center;",
  "  gap: 6px;",
  "  min-width: 0;",
  "  height: 22px;",
  "}",
  "",
  ".PFX_srow-subject {",
  "  min-width: 0;",
  "  overflow: hidden;",
  "  white-space: nowrap;",
  "  text-overflow: ellipsis;",
  "  font-weight: 550;",
  "}",
  "",
  ".PFX_srow-arrow {",
  "  flex: none;",
  "  color: var(--ui-text-quaternary);",
  "}",
  "",
  ".PFX_srow-reason {",
  "  height: var(--PFX_lh-label);",
  "  color: var(--PFX_fg3);",
  "  overflow: hidden;",
  "  white-space: nowrap;",
  "  text-overflow: ellipsis;",
  "}",
  "",
  ".PFX_srow-actions {",
  "  display: flex;",
  "  align-items: center;",
  "  gap: 2px;",
  "}",
  "",
  ".PFX_srow-status {",
  "  display: inline-flex;",
  "  align-items: center;",
  "  gap: 4px;",
  "  color: var(--PFX_fg3);",
  "}",
  "",
  "/* Row with selection: checkbox · 28 avatar · title + reason. The checkbox, avatar and actions stay",
  "   centered on the height of the first two text lines (title 22 + reason 16); a reason that wraps",
  "   grows downward without moving anything. */",
  ".PFX_srow[data-selectable] {",
  "  grid-template-columns: 16px 28px minmax(0, 1fr) auto;",
  "  align-items: start;",
  "}",
  "",
  ".PFX_srow-lead {",
  "  display: grid;",
  "  place-items: center;",
  "  height: calc(22px + 1px + var(--PFX_lh-label));",
  "}",
  "",
  ".PFX_srow[data-selectable] > .PFX_srow-actions {",
  "  min-height: calc(22px + 1px + var(--PFX_lh-label));",
  "}",
  "",
  '/* Reason that justifies an action: wraps to up to 3 lines instead of cutting with "…". */',
  ".PFX_srow-reason-wrap {",
  "  display: -webkit-box;",
  "  height: auto;",
  "  white-space: normal;",
  "  overflow-wrap: anywhere;",
  "  -webkit-box-orient: vertical;",
  "  -webkit-line-clamp: 3;",
  "  line-clamp: 3;",
  "}",
  "",
  "/* --------------------------------------------------------------- ApprovalCard */",
  "",
  ".PFX_approval {",
  "  display: flex;",
  "  flex-direction: column;",
  "  gap: var(--PFX_s3);",
  "  min-width: 0;",
  "  padding: var(--PFX_s4);",
  "  border: 1px solid var(--ui-stroke-secondary);",
  "  border-radius: var(--PFX_r-card);",
  "  background: var(--ui-bg-quinary);",
  "}",
  "",
  ".PFX_approval-head {",
  "  display: flex;",
  "  align-items: flex-start;",
  "  gap: 10px;",
  "}",
  "",
  ".PFX_approval-icon {",
  "  display: grid;",
  "  flex: none;",
  "  place-items: center;",
  "  width: 28px;",
  "  height: 28px;",
  "  border-radius: 8px;",
  "  background: var(--ui-bg-tertiary);",
  "  color: var(--ui-text-secondary);",
  "}",
  "",
  ".PFX_approval-titles {",
  "  display: flex;",
  "  flex-direction: column;",
  "  gap: 2px;",
  "  min-width: 0;",
  "}",
  "",
  ".PFX_approval-title {",
  "  margin: 0;",
  "}",
  "",
  ".PFX_approval-desc {",
  "  margin: 0;",
  "  color: var(--ui-text-secondary);",
  "}",
  "",
  ".PFX_approval-label {",
  "  margin: 0;",
  "  color: var(--PFX_fg3);",
  "  letter-spacing: 0.04em;",
  "}",
  "",
  ".PFX_approval-effects {",
  "  display: flex;",
  "  flex-direction: column;",
  "  gap: 4px;",
  "  margin: 0;",
  "  padding: 0;",
  "  list-style: none;",
  "  counter-reset: PFX_effect;",
  "}",
  "",
  ".PFX_approval-effects > li {",
  "  display: grid;",
  "  grid-template-columns: 22px minmax(0, 1fr);",
  "  counter-increment: PFX_effect;",
  "  color: var(--ui-text-primary);",
  "}",
  "",
  ".PFX_approval-effects > li::before {",
  "  content: counter(PFX_effect);",
  "  color: var(--ui-text-quaternary);",
  "  font-variant-numeric: tabular-nums;",
  "}",
  "",
  ".PFX_approval-foot {",
  "  display: flex;",
  "  align-items: center;",
  "  justify-content: flex-end;",
  "  flex-wrap: wrap;",
  "  gap: var(--PFX_s2);",
  "  padding-top: var(--PFX_s1);",
  "}",
  "",
  "/* --------------------------------------------------------------- Hero (welcome opening) */",
  "",
  ".PFX_hero {",
  "  display: flex;",
  "  flex-direction: column;",
  "  align-items: center;",
  "  gap: var(--PFX_s2);",
  "  padding: var(--PFX_s4) 0 var(--PFX_s2);",
  "  text-align: center;",
  "}",
  "",
  ".PFX_hero-mark {",
  "  display: grid;",
  "  place-items: center;",
  "  width: 48px;",
  "  height: 48px;",
  "  margin-bottom: var(--PFX_s2);",
  "  border-radius: 14px;",
  "  background: var(--ui-bg-quinary);",
  "  box-shadow: inset 0 0 0 1px var(--ui-stroke-secondary);",
  "  color: var(--ui-text-primary);",
  "}",
  "",
  ".PFX_hero-title {",
  "  margin: 0;",
  "  color: var(--ui-text-primary);",
  "  text-wrap: balance;",
  "}",
  "",
  ".PFX_hero-tagline {",
  "  margin: 0;",
  "  color: var(--ui-text-secondary);",
  "  text-wrap: balance;",
  "}",
  "",
  ".PFX_hero-desc {",
  "  max-width: 52ch;",
  "  margin: var(--PFX_s1) 0 0;",
  "  color: var(--PFX_fg3);",
  "  text-wrap: pretty;",
  "}",
  "",
  "/* --------------------------------------------------------------- PathCard (the 3 paths of the empty state) */",
  "",
  ".PFX_paths {",
  "  display: grid;",
  "  /* 3 paths side by side or stacked: never 2 + 1 orphan */",
  "  grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr));",
  "  gap: var(--PFX_s4);",
  "  min-width: 0;",
  "}",
  "",
  ".PFX_path {",
  "  display: flex;",
  "  flex-direction: column;",
  "  gap: var(--PFX_s3);",
  "  min-width: 0;",
  "  height: 100%;",
  "  padding: var(--PFX_s5) var(--PFX_s5) var(--PFX_s4);",
  "  border: 1px solid var(--ui-stroke-tertiary);",
  "  border-radius: var(--PFX_r-card);",
  "  transition:",
  "    transform var(--PFX_dur) var(--PFX_ease),",
  "    border-color var(--PFX_dur) var(--PFX_ease),",
  "    background-color var(--PFX_dur) var(--PFX_ease);",
  "}",
  "",
  ".PFX_path:hover,",
  ".PFX_path:focus-within {",
  "  transform: translateY(-1px);",
  "  border-color: var(--ui-stroke-secondary);",
  "  background: var(--ui-bg-quinary);",
  "}",
  "",
  "/* the recommended one: stronger line, slightly raised surface and visible label */",
  ".PFX_path[data-primary='true'] {",
  "  border-color: color-mix(in srgb, var(--ui-accent) 36%, var(--ui-stroke-tertiary));",
  "  background: var(--ui-bg-quinary);",
  "}",
  "",
  ".PFX_path-top {",
  "  display: flex;",
  "  align-items: flex-start;",
  "  justify-content: space-between;",
  "  gap: var(--PFX_s2);",
  "  min-height: 40px;",
  "}",
  "",
  ".PFX_path-icon {",
  "  display: grid;",
  "  flex: none;",
  "  place-items: center;",
  "  width: 40px;",
  "  height: 40px;",
  "  border-radius: 10px;",
  "  background: var(--ui-bg-quaternary);",
  "  color: var(--ui-text-secondary);",
  "}",
  "",
  ".PFX_path[data-primary='true'] .PFX_path-icon {",
  "  background: var(--PFX_accent-soft);",
  "  color: var(--ui-accent);",
  "}",
  "",
  ".PFX_path-badge {",
  "  display: inline-flex;",
  "  align-items: center;",
  "  gap: 4px;",
  "  height: 22px;",
  "  padding: 0 8px;",
  "  border-radius: 999px;",
  "  box-shadow: inset 0 0 0 1px var(--ui-stroke-secondary);",
  "  background: var(--ui-bg-elevated);",
  "  color: var(--ui-text-primary);",
  "  white-space: nowrap;",
  "}",
  "",
  ".PFX_path-badge-icon {",
  "  color: var(--ui-text-secondary);",
  "}",
  "",
  ".PFX_path-title {",
  "  margin: var(--PFX_s1) 0 0;",
  "}",
  "",
  ".PFX_path-desc {",
  "  flex: 1 1 auto;",
  "  margin: 0;",
  "  min-height: calc(2 * var(--PFX_lh-body));",
  "  color: var(--ui-text-secondary);",
  "}",
  "",
  ".PFX_path-foot {",
  "  display: flex;",
  "  align-items: center;",
  "  justify-content: space-between;",
  "  gap: var(--PFX_s2);",
  "  min-height: 28px;",
  "  flex-wrap: wrap;",
  "  row-gap: var(--PFX_s2);",
  "}",
  "",
  ".PFX_path-hint {",
  "  color: var(--PFX_fg3);",
  "  white-space: nowrap;",
  "}",
  "",
  "/* --------------------------------------------------------------- PairingCode */",
  "",
  ".PFX_pairing {",
  "  display: flex;",
  "  flex-direction: column;",
  "  align-items: center;",
  "  gap: var(--PFX_s3);",
  "  /* a size container has no width of its own: inside a centering parent, it would shrink",
  "     until the label broke word by word */",
  "  width: 100%;",
  "  align-self: stretch;",
  "  min-width: 0;",
  "  container-type: inline-size;",
  "  container-name: PFX_pairing;",
  "}",
  "",
  ".PFX_pairing-label {",
  "  margin: 0;",
  "  color: var(--PFX_fg3);",
  "  letter-spacing: 0.04em;",
  "}",
  "",
  ".PFX_code {",
  "  display: flex;",
  "  align-items: center;",
  "  gap: 6px;",
  "}",
  "",
  ".PFX_code-digit {",
  "  display: grid;",
  "  place-items: center;",
  "  width: 44px;",
  "  height: 56px;",
  "  border: 1px solid var(--ui-stroke-secondary);",
  "  border-radius: 8px;",
  "  background: var(--ui-bg-quinary);",
  "  color: var(--ui-text-primary);",
  "  font-family: var(--dt-font-mono);",
  "  font-size: 28px;",
  "  line-height: 1;",
  "  font-weight: 600;",
  "  font-variant-numeric: tabular-nums;",
  "  transition: opacity var(--PFX_dur) var(--PFX_ease);",
  "}",
  "",
  ".PFX_code-sep {",
  "  width: 10px;",
  "  height: 2px;",
  "  border-radius: 2px;",
  "  background: var(--ui-text-quaternary);",
  "}",
  "",
  ".PFX_pairing[data-expired='true'] .PFX_code-digit {",
  "  opacity: 0.35;",
  "}",
  "",
  ".PFX_pairing-foot {",
  "  display: flex;",
  "  align-items: center;",
  "  justify-content: center;",
  "  flex-wrap: wrap;",
  "  gap: var(--PFX_s1) var(--PFX_s2);",
  "  max-width: 100%;",
  "  color: var(--PFX_fg3);",
  "  font-variant-numeric: tabular-nums;",
  "}",
  "",
  ".PFX_pstep .PFX_pairing-foot {",
  "  justify-content: flex-start;",
  "}",
  "",
  ".PFX_pairing-bar {",
  "  flex: 0 1 180px;",
  "  min-width: 64px;",
  "  height: 2px;",
  "  border-radius: 2px;",
  "  background: var(--ui-stroke-tertiary);",
  "  overflow: hidden;",
  "}",
  "",
  ".PFX_pairing-bar-fill {",
  "  display: block;",
  "  height: 100%;",
  "  width: var(--PFX_left, 100%);",
  "  background: var(--ui-text-tertiary);",
  "  transition: width 1s linear;",
  "}",
  "",
  "/* --------------------------------------------------------------- PairingSteps (1 open · 2 code · 3 done) */",
  "",
  ".PFX_psteps {",
  "  display: flex;",
  "  flex-direction: column;",
  "  min-width: 0;",
  "  margin: 0;",
  "  padding: var(--PFX_s5);",
  "  list-style: none;",
  "  border: 1px solid var(--ui-stroke-tertiary);",
  "  border-radius: var(--PFX_r-card);",
  "}",
  "",
  ".PFX_pstep {",
  "  position: relative;",
  "  display: grid;",
  "  grid-template-columns: 28px minmax(0, 1fr);",
  "  column-gap: var(--PFX_s4);",
  "  padding-bottom: var(--PFX_s5);",
  "}",
  "",
  ".PFX_pstep:last-child {",
  "  padding-bottom: 0;",
  "}",
  "",
  "/* track between the numbers */",
  ".PFX_pstep:not(:last-child)::before {",
  "  content: '';",
  "  position: absolute;",
  "  left: 13.5px;",
  "  top: 32px;",
  "  bottom: 4px;",
  "  width: 1px;",
  "  background: var(--ui-stroke-tertiary);",
  "}",
  "",
  ".PFX_pstep-num {",
  "  display: grid;",
  "  place-items: center;",
  "  width: 28px;",
  "  height: 28px;",
  "  border-radius: 999px;",
  "  box-shadow: inset 0 0 0 1px var(--ui-stroke-secondary);",
  "  color: var(--ui-text-secondary);",
  "  font-size: var(--PFX_fs-label);",
  "  line-height: 1;",
  "  font-weight: 600;",
  "  transition:",
  "    background-color var(--PFX_dur-slow) var(--PFX_ease),",
  "    color var(--PFX_dur-slow) var(--PFX_ease);",
  "}",
  "",
  ".PFX_pstep[data-state='current'] .PFX_pstep-num {",
  "  background: var(--ui-bg-quaternary);",
  "  color: var(--ui-text-primary);",
  "}",
  "",
  ".PFX_pstep[data-state='done'] .PFX_pstep-num {",
  "  background: var(--ui-text-primary);",
  "  box-shadow: none;",
  "  color: var(--ui-bg-editor);",
  "  animation: PFX_pop var(--PFX_dur-slow) var(--PFX_ease) both;",
  "}",
  "",
  ".PFX_pstep-body {",
  "  display: flex;",
  "  flex-direction: column;",
  "  align-items: flex-start;",
  "  gap: var(--PFX_s2);",
  "  min-width: 0;",
  "  padding-top: 4px;",
  "}",
  "",
  ".PFX_pstep-title {",
  "  margin: 0;",
  "  color: var(--ui-text-primary);",
  "}",
  "",
  ".PFX_pstep[data-state='todo'] .PFX_pstep-title {",
  "  color: var(--ui-text-secondary);",
  "}",
  "",
  ".PFX_pstep-hint {",
  "  margin: 0;",
  "  color: var(--PFX_fg3);",
  "}",
  "",
  "/* the code stays left-aligned, next to the step */",
  ".PFX_pstep .PFX_pairing {",
  "  align-items: flex-start;",
  "}",
  "",
  ".PFX_pstep-status {",
  "  display: grid;",
  "  grid-template-columns: auto minmax(0, 1fr);",
  "  align-items: center;",
  "  column-gap: var(--PFX_s2);",
  "  row-gap: 2px;",
  "  min-width: 0;",
  "}",
  "",
  ".PFX_pstep-status .PFX_pstep-hint {",
  "  grid-column: 2;",
  "}",
  "",
  ".PFX_pstep-status-text {",
  "  color: var(--ui-text-primary);",
  "}",
  "",
  ".PFX_pstep-dots {",
  "  display: inline-flex;",
  "  align-items: center;",
  "  gap: 3px;",
  "  width: 22px;",
  "  height: 18px;",
  "}",
  "",
  ".PFX_pstep-dot {",
  "  width: 5px;",
  "  height: 5px;",
  "  border-radius: 999px;",
  "  background: var(--ui-text-secondary);",
  "  animation: PFX_breathe 1.2s ease-in-out infinite;",
  "}",
  "",
  ".PFX_pstep-dot:nth-child(2) {",
  "  animation-delay: 160ms;",
  "}",
  "",
  ".PFX_pstep-dot:nth-child(3) {",
  "  animation-delay: 320ms;",
  "}",
  "",
  ".PFX_pstep-ok {",
  "  display: grid;",
  "  place-items: center;",
  "  width: 22px;",
  "  height: 22px;",
  "  border-radius: 999px;",
  "  background: color-mix(in srgb, var(--ui-green) 16%, transparent);",
  "  color: var(--ui-green);",
  "  animation: PFX_pop var(--PFX_dur-slow) var(--PFX_ease) both;",
  "}",
  "",
  "@container PFX_page (max-width: 480px) {",
  "  .PFX_psteps {",
  "    padding: var(--PFX_s4) var(--PFX_s3);",
  "  }",
  "",
  "  .PFX_pstep {",
  "    column-gap: var(--PFX_s3);",
  "  }",
  "}",
  "",
  "@container PFX_pairing (max-width: 360px) {",
  "  .PFX_code {",
  "    gap: 4px;",
  "  }",
  "",
  "  .PFX_code-digit {",
  "    width: 34px;",
  "    height: 46px;",
  "    font-size: 22px;",
  "  }",
  "",
  "  .PFX_code-sep {",
  "    width: 6px;",
  "  }",
  "}",
  ""
].join("\n");

// raw-css:desktop-src/styles/layout.css
var layout_default = [
  "/* Structure: Page, Section, Toolbar, Banner, Stack, Grid. Responsive to the container (the page and the panes",
  "   go from ~260 px to ~1800 px and resize all the time), never to the window. */",
  "",
  "/* --------------------------------------------------------------- Page */",
  "",
  ".PFX_page {",
  "  display: flex;",
  "  flex-direction: column;",
  "  height: 100%;",
  "  min-height: 0;",
  "  min-width: 0;",
  "  color: var(--ui-text-primary);",
  "  container-type: inline-size;",
  "  container-name: PFX_page;",
  "}",
  "",
  ".PFX_page > * {",
  "  --PFX_pad: var(--PFX_s5);",
  "}",
  "",
  ".PFX_page-head {",
  "  display: flex;",
  "  align-items: flex-end;",
  "  gap: var(--PFX_s3);",
  "  padding: 20px var(--PFX_pad) var(--PFX_s3);",
  "}",
  "",
  ".PFX_page-titles {",
  "  flex: 1 1 auto;",
  "  min-width: 0;",
  "}",
  "",
  ".PFX_page-title {",
  "  margin: 0;",
  "  color: var(--ui-text-primary);",
  "}",
  "",
  ".PFX_page-sub {",
  "  margin: 2px 0 0;",
  "  color: var(--PFX_fg3);",
  "}",
  "",
  ".PFX_page-actions {",
  "  display: flex;",
  "  flex: none;",
  "  align-items: center;",
  "  gap: 6px;",
  "}",
  "",
  ".PFX_page-actions-tail {",
  "  display: inline-flex;",
  "  align-items: center;",
  "  gap: 6px;",
  "}",
  "",
  ".PFX_page-toolbar {",
  "  padding: 0 var(--PFX_pad);",
  "}",
  "",
  ".PFX_page-banner {",
  "  padding: var(--PFX_s2) var(--PFX_pad) 0;",
  "}",
  "",
  ".PFX_page-body {",
  "  flex: 1 1 auto;",
  "  min-height: 0;",
  "  overflow: auto;",
  "  overscroll-behavior: contain;",
  "}",
  "",
  ".PFX_page-inner {",
  "  display: flex;",
  "  flex-direction: column;",
  "  gap: var(--PFX_s5);",
  "  padding: var(--PFX_s4) var(--PFX_pad) var(--PFX_s6);",
  "}",
  "",
  "/* centered composition (welcome): comfortable max width and more room between blocks */",
  ".PFX_page[data-narrow='true'] .PFX_page-inner {",
  "  width: 100%;",
  "  max-width: 920px;",
  "  margin-inline: auto;",
  "  gap: var(--PFX_s6);",
  "  padding-top: var(--PFX_s6);",
  "  padding-bottom: calc(2 * var(--PFX_s6));",
  "}",
  "",
  "@container PFX_page (max-width: 560px) {",
  "  .PFX_page > * {",
  "    --PFX_pad: var(--PFX_s3);",
  "  }",
  "",
  "  .PFX_page-head {",
  "    flex-wrap: wrap;",
  "    align-items: center;",
  "    padding-top: 14px;",
  "  }",
  "",
  '  /* the actions take their own row and wrap inside it, so the last one ("More") stays on screen */',
  "  .PFX_page-actions {",
  "    flex: 0 1 auto;",
  "    flex-wrap: wrap;",
  "    min-width: 0;",
  "  }",
  "}",
  "",
  "/* --------------------------------------------------------------- Section */",
  "",
  ".PFX_section {",
  "  display: flex;",
  "  flex-direction: column;",
  "  gap: var(--PFX_s3);",
  "  min-width: 0;",
  "}",
  "",
  ".PFX_section-head {",
  "  display: flex;",
  "  align-items: baseline;",
  "  gap: var(--PFX_s2);",
  "  min-width: 0;",
  "}",
  "",
  ".PFX_section-titles {",
  "  display: flex;",
  "  flex-direction: column;",
  "  gap: 2px;",
  "  min-width: 0;",
  "  flex: 1 1 auto;",
  "}",
  "",
  ".PFX_section-title {",
  "  display: flex;",
  "  align-items: baseline;",
  "  gap: var(--PFX_s2);",
  "  margin: 0;",
  "  color: var(--ui-text-primary);",
  "}",
  "",
  ".PFX_section-count {",
  "  color: var(--PFX_fg3);",
  "  font-weight: 450;",
  "}",
  "",
  ".PFX_section-desc {",
  "  margin: 0;",
  "  color: var(--PFX_fg3);",
  "}",
  "",
  ".PFX_section-actions {",
  "  display: flex;",
  "  flex: none;",
  "  align-items: center;",
  "  gap: 6px;",
  "}",
  "",
  "/* --------------------------------------------------------------- Toolbar */",
  "",
  ".PFX_toolbar {",
  "  display: flex;",
  "  align-items: center;",
  "  flex-wrap: wrap;",
  "  gap: var(--PFX_s2) var(--PFX_s3);",
  "  min-height: 36px;",
  "  min-width: 0;",
  "}",
  "",
  ".PFX_toolbar-start {",
  "  display: flex;",
  "  align-items: center;",
  "  flex-wrap: wrap;",
  "  gap: var(--PFX_s2);",
  "  flex: 1 1 auto;",
  "  min-width: 0;",
  "}",
  "",
  ".PFX_toolbar-end {",
  "  display: flex;",
  "  align-items: center;",
  "  justify-content: flex-end;",
  "  flex-wrap: wrap;",
  "  gap: var(--PFX_s2);",
  "  flex: 0 1 auto;",
  "  min-width: 0;",
  "  margin-left: auto;",
  "}",
  "",
  "/* --------------------------------------------------------------- Banner (info / warning / error; strip at the top) */",
  "",
  ".PFX_banner {",
  "  display: flex;",
  "  align-items: flex-start;",
  "  gap: 10px;",
  "  padding: 10px var(--PFX_s3);",
  "  border: 1px solid var(--ui-stroke-tertiary);",
  "  border-radius: var(--PFX_r-control);",
  "  background: var(--ui-bg-quinary);",
  "  color: var(--ui-text-secondary);",
  "  animation: PFX_fade-in 180ms var(--PFX_ease);",
  "}",
  "",
  ".PFX_banner-icon {",
  "  display: inline-flex;",
  "  flex: none;",
  "  height: var(--PFX_lh-body);",
  "  align-items: center;",
  "  color: var(--PFX_fg3);",
  "}",
  "",
  ".PFX_banner[data-tone='warning'] .PFX_banner-icon {",
  "  color: var(--ui-yellow);",
  "}",
  "",
  ".PFX_banner[data-tone='error'] {",
  "  border-color: color-mix(in srgb, var(--ui-red) 28%, var(--ui-stroke-tertiary));",
  "}",
  "",
  ".PFX_banner[data-tone='error'] .PFX_banner-icon {",
  "  color: var(--ui-red);",
  "}",
  "",
  ".PFX_banner-text {",
  "  flex: 1 1 auto;",
  "  min-width: 0;",
  "}",
  "",
  ".PFX_banner-title {",
  "  color: var(--ui-text-primary);",
  "  font-weight: 550;",
  "  margin-right: 6px;",
  "}",
  "",
  ".PFX_banner-actions {",
  "  display: flex;",
  "  flex: none;",
  "  align-items: center;",
  "  gap: var(--PFX_s1);",
  "  margin: -2px -4px -2px 0;",
  "}",
  "",
  "/* inside the page strip: subtle, flush with the edges */",
  ".PFX_page-banner > .PFX_banner,",
  ".PFX_page-banner > .PFX_banner-stack > .PFX_banner {",
  "  padding: 7px var(--PFX_s3);",
  "}",
  "",
  "/* a notice that asks for a step (the extension update strip): the theme's amber as a full background. The ink is",
  "   black or white, picked from the amber's own lightness (the host's amber, light and dark themes: black, 6.6:1; a",
  "   theme with a dark amber gets white), so the text and the solid button stay at AA contrast on any theme. */",
  ".PFX_banner[data-strong='true'] {",
  "  --PFX_amber: var(--ui-yellow);",
  "  --PFX_on-amber: oklch(from var(--PFX_amber) clamp(0, (0.62 - l) * 1000, 1) 0 0);",
  "  border-color: transparent;",
  "  background: var(--PFX_amber);",
  "  color: var(--PFX_on-amber);",
  "}",
  "",
  ".PFX_banner[data-strong='true'] .PFX_banner-icon,",
  ".PFX_banner[data-strong='true'] .PFX_banner-title {",
  "  color: var(--PFX_on-amber);",
  "}",
  "",
  ".PFX_banner[data-strong='true'] .PFX_banner-title {",
  "  font-weight: 700;",
  "}",
  "",
  ".PFX_banner[data-strong='true'] .PFX_banner-actions {",
  "  align-self: center;",
  "  margin: 0;",
  "}",
  "",
  "/* the action: a solid button in the ink, its label in the amber */",
  ".PFX_banner[data-strong='true'] [data-part='banner-action'] {",
  "  border-color: transparent;",
  "  background: var(--PFX_on-amber);",
  "  color: var(--PFX_amber);",
  "  font-weight: 600;",
  "}",
  "",
  ".PFX_banner[data-strong='true'] [data-part='banner-action']:hover {",
  "  background: color-mix(in oklab, var(--PFX_on-amber) 86%, var(--PFX_amber));",
  "}",
  "",
  ".PFX_banner[data-strong='true'] [data-part='banner-action']:focus-visible {",
  "  outline: 2px solid var(--PFX_on-amber);",
  "  outline-offset: 2px;",
  "}",
  "",
  ".PFX_banner[data-strong='true'] code,",
  ".PFX_banner[data-strong='true'] a {",
  "  color: inherit;",
  "}",
  "",
  "/* the update's browsers, one line each (strip and dialog): name · last seen, where it stands, Disconnect */",
  ".PFX_extupd-list {",
  "  display: flex;",
  "  flex-direction: column;",
  "  gap: var(--PFX_s2);",
  "  margin: 0;",
  "  padding: 0;",
  "  list-style: none;",
  "}",
  "",
  ".PFX_extupd-row {",
  "  display: flex;",
  "  align-items: flex-start;",
  "  gap: var(--PFX_s2);",
  "  min-width: 0;",
  "}",
  "",
  ".PFX_extupd-icon {",
  "  display: inline-flex;",
  "  flex: none;",
  "  height: var(--PFX_lh-body);",
  "  align-items: center;",
  "  color: var(--PFX_fg3);",
  "}",
  "",
  ".PFX_extupd-main {",
  "  display: flex;",
  "  flex: 1 1 auto;",
  "  flex-direction: column;",
  "  min-width: 0;",
  "}",
  "",
  ".PFX_extupd-line {",
  "  display: flex;",
  "  flex-wrap: wrap;",
  "  align-items: baseline;",
  "  gap: 0 var(--PFX_s2);",
  "  min-width: 0;",
  "}",
  "",
  ".PFX_extupd-name {",
  "  color: var(--ui-text-primary);",
  "  font-weight: 600;",
  "}",
  "",
  ".PFX_extupd-seen,",
  ".PFX_extupd-note {",
  "  color: var(--PFX_fg3);",
  "}",
  "",
  ".PFX_extupd-row[data-state='updated'] .PFX_extupd-note {",
  "  color: var(--ui-text-secondary);",
  "}",
  "",
  ".PFX_extupd-note-icon {",
  "  display: inline-flex;",
  "  vertical-align: -2px;",
  "}",
  "",
  ".PFX_extupd-row[data-state='updated'] .PFX_extupd-note-icon {",
  "  color: var(--ui-green);",
  "}",
  "",
  ".PFX_extupd-disconnect {",
  "  flex: none;",
  "}",
  "",
  ".PFX_extupd-failed {",
  "  margin: 0;",
  "  color: var(--ui-red);",
  "}",
  "",
  "/* two notices in the page strip (the demo notice on top of the page's own) */",
  ".PFX_banner-stack {",
  "  display: flex;",
  "  flex-direction: column;",
  "  gap: var(--PFX_s2);",
  "  min-width: 0;",
  "}",
  "",
  "/* --------------------------------------------------------------- Stack */",
  "",
  ".PFX_stack {",
  "  display: flex;",
  "  flex-direction: column;",
  "  gap: var(--PFX_s2);",
  "  min-width: 0;",
  "}",
  "",
  ".PFX_stack[data-direction='row'] {",
  "  flex-direction: row;",
  "  align-items: center;",
  "}",
  "",
  ".PFX_stack[data-wrap='true'] {",
  "  flex-wrap: wrap;",
  "}",
  "",
  ".PFX_stack[data-align='start'] {",
  "  align-items: flex-start;",
  "}",
  "",
  ".PFX_stack[data-align='center'] {",
  "  align-items: center;",
  "}",
  "",
  ".PFX_stack[data-align='end'] {",
  "  align-items: flex-end;",
  "}",
  "",
  ".PFX_stack[data-align='stretch'] {",
  "  align-items: stretch;",
  "}",
  "",
  ".PFX_stack[data-justify='between'] {",
  "  justify-content: space-between;",
  "}",
  "",
  ".PFX_stack[data-justify='end'] {",
  "  justify-content: flex-end;",
  "}",
  "",
  ".PFX_stack[data-gap='0'] {",
  "  gap: 0;",
  "}",
  "",
  ".PFX_stack[data-gap='1'] {",
  "  gap: var(--PFX_s1);",
  "}",
  "",
  ".PFX_stack[data-gap='3'] {",
  "  gap: var(--PFX_s3);",
  "}",
  "",
  ".PFX_stack[data-gap='4'] {",
  "  gap: var(--PFX_s4);",
  "}",
  "",
  ".PFX_stack[data-gap='5'] {",
  "  gap: var(--PFX_s5);",
  "}",
  "",
  ".PFX_stack[data-gap='6'] {",
  "  gap: var(--PFX_s6);",
  "}",
  "",
  "/* --------------------------------------------------------------- Grid (auto-fill + 3 densities) */",
  "",
  ".PFX_grid {",
  "  --PFX_col: 264px;",
  "  display: grid;",
  "  grid-template-columns: repeat(auto-fill, minmax(min(100%, var(--PFX_col)), 1fr));",
  "  gap: var(--PFX_s5) var(--PFX_s3);",
  "  min-width: 0;",
  "  outline: none;",
  "}",
  "",
  ".PFX_grid[data-density='compact'] {",
  "  --PFX_col: 184px;",
  "  gap: var(--PFX_s4) var(--PFX_s2);",
  "}",
  "",
  ".PFX_grid[data-density='list'] {",
  "  grid-template-columns: minmax(0, 1fr);",
  "  gap: 0;",
  "}",
  "",
  "/* slight cascade on load (only rows that mount; archiving an item does not re-animate the others) */",
  ".PFX_grid-row {",
  "  min-width: 0;",
  "  animation: PFX_rise var(--PFX_dur-slow) var(--PFX_ease) both;",
  "  animation-delay: calc(min(var(--PFX_i, 0), 14) * var(--PFX_stagger));",
  "}",
  "",
  ".PFX_grid-cell {",
  "  height: 100%;",
  "  min-width: 0;",
  "  border-radius: var(--PFX_r-card);",
  "  outline: none;",
  "}",
  "",
  ".PFX_grid-cell:focus-visible {",
  "  outline: 2px solid var(--PFX_ring);",
  "  outline-offset: 2px;",
  "}",
  "",
  ".PFX_grid[data-density='list'] .PFX_grid-cell:focus-visible {",
  "  outline-offset: -2px;",
  "}",
  ""
].join("\n");

// raw-css:desktop-src/styles/misc.css
var misc_default = [
  "/* Small pieces and states: Why, Stat, Count, Dot, EmptyView/ErrorView/LoadingState, RpcUnavailableNotice, DialogFrame. */",
  "",
  '/* --------------------------------------------------------------- Why ("why is this here") */',
  "",
  ".PFX_why {",
  "  display: flex;",
  "  align-items: center;",
  "  gap: 5px;",
  "  min-width: 0;",
  "  min-height: var(--PFX_lh-label);",
  "  margin: 0;",
  "  color: var(--PFX_fg3);",
  "  white-space: nowrap;",
  "}",
  "",
  ".PFX_why-icon {",
  "  flex: none;",
  "  color: var(--ui-text-quaternary);",
  "}",
  "",
  ".PFX_why-label {",
  "  flex: 0 1 auto;",
  "  min-width: 0;",
  "  overflow: hidden;",
  "  text-overflow: ellipsis;",
  "  color: var(--ui-text-secondary);",
  "}",
  "",
  ".PFX_why-detail {",
  "  flex: 0 10 auto;",
  "  min-width: 0;",
  "  overflow: hidden;",
  "  text-overflow: ellipsis;",
  "}",
  "",
  "/* --------------------------------------------------------------- Stat / Count / Dot */",
  "",
  ".PFX_stat {",
  "  display: flex;",
  "  flex-direction: column;",
  "  gap: 2px;",
  "  min-width: 0;",
  "}",
  "",
  ".PFX_stat-label {",
  "  color: var(--PFX_fg3);",
  "  letter-spacing: 0.04em;",
  "}",
  "",
  ".PFX_stat-value {",
  "  color: var(--ui-text-primary);",
  "  font-variant-numeric: tabular-nums;",
  "}",
  "",
  ".PFX_stat-hint {",
  "  color: var(--PFX_fg3);",
  "}",
  "",
  ".PFX_count {",
  "  display: inline-flex;",
  "  overflow: hidden;",
  "  font-variant-numeric: tabular-nums;",
  "  vertical-align: bottom;",
  "}",
  "",
  ".PFX_count[data-tone='new'] {",
  "  color: var(--ui-accent);",
  "  font-weight: 550;",
  "}",
  "",
  ".PFX_count-value {",
  "  display: inline-block;",
  "  animation: PFX_count-in 180ms var(--PFX_ease);",
  "}",
  "",
  ".PFX_dot {",
  "  display: inline-block;",
  "  flex: none;",
  "  width: 6px;",
  "  height: 6px;",
  "  border-radius: 999px;",
  "  background: var(--ui-text-quaternary);",
  "}",
  "",
  ".PFX_dot[data-tone='new'] {",
  "  background: var(--ui-accent);",
  "}",
  "",
  ".PFX_dot[data-tone='success'] {",
  "  background: var(--ui-green);",
  "}",
  "",
  ".PFX_dot[data-tone='warning'] {",
  "  background: var(--ui-yellow);",
  "}",
  "",
  ".PFX_dot[data-tone='error'] {",
  "  background: var(--ui-red);",
  "}",
  "",
  "/* --------------------------------------------------------------- States (empty, error, loading, no RPC) */",
  "",
  ".PFX_state {",
  "  display: flex;",
  "  flex-direction: column;",
  "  align-items: center;",
  "  justify-content: center;",
  "  gap: var(--PFX_s3);",
  "  min-height: 200px;",
  "  padding: var(--PFX_s6) var(--PFX_s4);",
  "  text-align: center;",
  "  color: var(--ui-text-secondary);",
  "}",
  "",
  ".PFX_state[data-compact='true'] {",
  "  min-height: 0;",
  "  padding: var(--PFX_s4);",
  "}",
  "",
  ".PFX_state-icon {",
  "  display: grid;",
  "  place-items: center;",
  "  width: 44px;",
  "  height: 44px;",
  "  border-radius: 999px;",
  "  background: var(--ui-bg-tertiary);",
  "  color: var(--PFX_fg3);",
  "}",
  "",
  ".PFX_state[data-tone='error'] .PFX_state-icon {",
  "  color: var(--ui-red);",
  "}",
  "",
  "/* title + text of the state: kit markup (not the SDK's EmptyState/ErrorState, see components/states.tsx) */",
  ".PFX_state-copy {",
  "  display: flex;",
  "  flex-direction: column;",
  "  align-items: center;",
  "  gap: var(--PFX_s1);",
  "  min-width: 0;",
  "  max-width: 44ch;",
  "}",
  "",
  ".PFX_state-title {",
  "  margin: 0;",
  "  font-size: var(--PFX_fs-head);",
  "  line-height: var(--PFX_lh-head);",
  "  font-weight: 600;",
  "  color: var(--ui-text-primary);",
  "  text-wrap: balance;",
  "}",
  "",
  ".PFX_state[data-compact='true'] .PFX_state-title {",
  "  font-size: var(--PFX_fs-body);",
  "  line-height: var(--PFX_lh-body);",
  "}",
  "",
  ".PFX_state-desc {",
  "  margin: 0;",
  "  font-size: var(--PFX_fs-label);",
  "  line-height: var(--PFX_lh-label);",
  "  color: var(--PFX_fg3);",
  "  text-wrap: pretty;",
  "}",
  "",
  ".PFX_state-actions {",
  "  display: flex;",
  "  align-items: center;",
  "  justify-content: center;",
  "  flex-wrap: wrap;",
  "  gap: var(--PFX_s2);",
  "}",
  "",
  "/* --------------------------------------------------------------- DialogFrame */",
  "",
  ".PFX_dialog {",
  "  width: min(100% - 32px, 560px);",
  "  max-width: none;",
  "}",
  "",
  ".PFX_dialog[data-size='sm'] {",
  "  width: min(100% - 32px, 420px);",
  "}",
  "",
  ".PFX_dialog[data-size='lg'] {",
  "  width: min(100% - 32px, 760px);",
  "}",
  "",
  ".PFX_dialog[data-size='xl'] {",
  "  width: min(100% - 32px, 980px);",
  "}",
  "",
  "/* the body scrolls inside; header and footer (buttons) stay fixed. The edge shadow says there is more. */",
  ".PFX_dialog-scroll {",
  "  position: relative;",
  "  min-width: 0;",
  "  min-height: 0;",
  "  margin: 0 calc(-1 * var(--PFX_s2));",
  "}",
  "",
  ".PFX_dialog-scroll::before,",
  ".PFX_dialog-scroll::after {",
  "  content: '';",
  "  position: absolute;",
  "  left: 0;",
  "  right: 0;",
  "  z-index: 2;",
  "  height: 14px;",
  "  pointer-events: none;",
  "  opacity: 0;",
  "  transition: opacity var(--PFX_dur) var(--PFX_ease);",
  "}",
  "",
  ".PFX_dialog-scroll::before {",
  "  top: 0;",
  "  border-top: 1px solid var(--ui-stroke-tertiary);",
  "  background: linear-gradient(to bottom, color-mix(in srgb, var(--ui-base) 9%, transparent), transparent);",
  "}",
  "",
  ".PFX_dialog-scroll::after {",
  "  bottom: 0;",
  "  border-bottom: 1px solid var(--ui-stroke-tertiary);",
  "  background: linear-gradient(to top, color-mix(in srgb, var(--ui-base) 9%, transparent), transparent);",
  "}",
  "",
  ".PFX_dialog-scroll[data-overflow='top']::before,",
  ".PFX_dialog-scroll[data-overflow='both']::before,",
  ".PFX_dialog-scroll[data-overflow='bottom']::after,",
  ".PFX_dialog-scroll[data-overflow='both']::after {",
  "  opacity: 1;",
  "}",
  "",
  ".PFX_dialog-body {",
  "  display: flex;",
  "  flex-direction: column;",
  "  gap: var(--PFX_s4);",
  "  min-width: 0;",
  "  max-height: min(62vh, 620px);",
  "  padding: var(--PFX_s1) var(--PFX_s2) var(--PFX_s2);",
  "  overflow: auto;",
  "  overscroll-behavior: contain;",
  "  container-type: inline-size;",
  "  container-name: PFX_dialog;",
  "}",
  "",
  "/* Pane's own header when the app zone does not show the tab strip (pane alone in the zone).",
  "   Same typography as the app's pane strips/labels: small uppercase, spaced, secondary color; the total of",
  `   new ones like the app label's "meta" (no uppercase, tabular figures, text tone — the accent stays on the`,
  "   tree counters, right below). Never a big title. */",
  ".PFX_pane-head {",
  "  display: flex;",
  "  flex: none;",
  "  align-items: center;",
  "  gap: var(--PFX_s2);",
  "  min-width: 0;",
  "  padding: var(--PFX_s3) var(--PFX_pad) var(--PFX_s1);",
  "  font-size: 0.64rem;",
  "  font-weight: 600;",
  "  line-height: 1;",
  "  letter-spacing: 0.16em;",
  "  text-transform: uppercase;",
  "  color: var(--ui-text-secondary);",
  "}",
  "",
  ".PFX_pane-head-title {",
  "  min-width: 0;",
  "  overflow: hidden;",
  "  text-overflow: ellipsis;",
  "  white-space: nowrap;",
  "}",
  "",
  ".PFX_pane-head-count {",
  "  flex: none;",
  "  font-size: 0.6875rem;",
  "  font-weight: 500;",
  "  letter-spacing: normal;",
  "  color: var(--ui-text-secondary);",
  "}",
  "",
  "/* Opens the page in the center. Pushed to the right edge of the header; reads as a quiet link until hovered. */",
  ".PFX_pane-head-open {",
  "  display: inline-flex;",
  "  flex: none;",
  "  align-items: center;",
  "  gap: 5px;",
  "  margin-left: auto;",
  "  padding: 4px 8px;",
  "  border: 1px solid var(--ui-stroke-secondary);",
  "  border-radius: 6px;",
  "  background: transparent;",
  "  font: inherit;",
  "  font-size: 0.6875rem;",
  "  font-weight: 500;",
  "  letter-spacing: normal;",
  "  text-transform: none;",
  "  color: var(--ui-text-secondary);",
  "  cursor: pointer;",
  "}",
  "",
  ".PFX_pane-head-open:hover,",
  ".PFX_pane-head-open:focus-visible {",
  "  border-color: var(--ui-accent);",
  "  color: var(--ui-text-primary);",
  "}",
  "",
  ".PFX_pane-head-open:focus-visible {",
  "  outline: 2px solid var(--ui-accent);",
  "  outline-offset: 1px;",
  "}",
  "",
  '/* "Only favorites": a quiet star next to the way to the page; it takes the right edge, the page link follows it. */',
  ".PFX_pane-head-fav {",
  "  display: inline-grid;",
  "  flex: none;",
  "  place-items: center;",
  "  width: 22px;",
  "  height: 22px;",
  "  margin-left: auto;",
  "  padding: 0;",
  "  border: 0;",
  "  border-radius: 5px;",
  "  background: transparent;",
  "  color: var(--ui-text-tertiary);",
  "  cursor: pointer;",
  "}",
  "",
  ".PFX_pane-head:has(.PFX_pane-head-fav) .PFX_pane-head-open {",
  "  margin-left: 0;",
  "}",
  "",
  ".PFX_pane-head-fav:hover {",
  "  background: var(--ui-control-hover-background);",
  "  color: var(--ui-text-primary);",
  "}",
  "",
  ".PFX_pane-head-fav[aria-pressed='true'] {",
  "  color: var(--ui-text-primary);",
  "}",
  "",
  ".PFX_pane-head-fav:focus-visible {",
  "  outline: 2px solid var(--ui-accent);",
  "  outline-offset: 1px;",
  "}",
  ""
].join("\n");

// raw-css:desktop-src/styles/nav.css
var nav_default = [
  "/* Navigation: TabBar (over the SDK's Tabs*), ModeSwitch (the SDK's SegmentedControl), FilterBar (the SDK's SearchField).",
  "   The SDK look is adjusted only through the plugin's classes (unlayered CSS beats the host's utilities). */",
  "",
  "/* --------------------------------------------------------------- TabBar */",
  "",
  ".PFX_tabbar {",
  "  display: flex;",
  "  align-items: flex-end;",
  "  gap: var(--PFX_s1);",
  "  min-width: 0;",
  "  border-bottom: 1px solid var(--ui-stroke-tertiary);",
  "  container-type: inline-size;",
  "  container-name: PFX_tabbar;",
  "}",
  "",
  ".PFX_tabbar-root {",
  "  display: block;",
  "  flex: 1 1 auto;",
  "  min-width: 0;",
  "  gap: 0;",
  "}",
  "",
  ".PFX_tabbar-scroll {",
  "  position: relative;",
  "  min-width: 0;",
  "  overflow-x: auto;",
  "  overflow-y: hidden;",
  "  scrollbar-width: none;",
  "  overscroll-behavior-x: contain;",
  "}",
  "",
  ".PFX_tabbar-scroll::-webkit-scrollbar {",
  "  display: none;",
  "}",
  "",
  "/* edge shadow: the list fades out where there are still tabs to scroll */",
  ".PFX_tabbar[data-overflow='end'] .PFX_tabbar-scroll {",
  "  mask-image: linear-gradient(to right, currentColor calc(100% - 32px), transparent);",
  "}",
  "",
  ".PFX_tabbar[data-overflow='start'] .PFX_tabbar-scroll {",
  "  mask-image: linear-gradient(to right, transparent, currentColor 32px);",
  "}",
  "",
  ".PFX_tabbar[data-overflow='both'] .PFX_tabbar-scroll {",
  "  mask-image: linear-gradient(to right, transparent, currentColor 32px, currentColor calc(100% - 32px), transparent);",
  "}",
  "",
  ".PFX_tabbar-list {",
  "  display: flex;",
  "  width: max-content;",
  "  height: auto;",
  "  align-items: stretch;",
  "  justify-content: flex-start;",
  "  gap: 2px;",
  "  padding: 0;",
  "  border-radius: 0;",
  "  background: transparent;",
  "}",
  "",
  ".PFX_tab {",
  "  position: relative;",
  "  display: inline-flex;",
  "  align-items: center;",
  "  gap: 6px;",
  "  height: auto;",
  "  padding: 8px 10px 10px;",
  "  border-radius: 0;",
  "  background: transparent;",
  "  box-shadow: none;",
  "  color: var(--PFX_fg3);",
  "  font-size: var(--PFX_fs-body);",
  "  line-height: var(--PFX_lh-body);",
  "  font-weight: 500;",
  "  white-space: nowrap;",
  "  cursor: pointer;",
  "  transition: color var(--PFX_dur) var(--PFX_ease);",
  "}",
  "",
  ".PFX_tab:hover {",
  "  color: var(--ui-text-secondary);",
  "  background: transparent;",
  "}",
  "",
  ".PFX_tab[data-state='active'],",
  ".PFX_tab[aria-selected='true'] {",
  "  color: var(--ui-text-primary);",
  "  background: transparent;",
  "  box-shadow: none;",
  "}",
  "",
  ".PFX_tab::after {",
  "  content: '';",
  "  position: absolute;",
  "  left: 10px;",
  "  right: 10px;",
  "  bottom: -1px;",
  "  height: 2px;",
  "  border-radius: 2px;",
  "  background: var(--ui-text-primary);",
  "  transform: scaleX(0);",
  "  transition: transform var(--PFX_dur) var(--PFX_ease);",
  "}",
  "",
  ".PFX_tab[data-state='active']::after,",
  ".PFX_tab[aria-selected='true']::after {",
  "  transform: scaleX(1);",
  "}",
  "",
  "/* single indicator: slides (position and width) to the active tab; replaces each tab's underline once measured */",
  ".PFX_tab-ink {",
  "  position: absolute;",
  "  left: 0;",
  "  bottom: 0;",
  "  z-index: 1;",
  "  display: none;",
  "  width: var(--PFX_ink-w, 0);",
  "  height: 2px;",
  "  border-radius: 2px;",
  "  background: var(--ui-text-primary);",
  "  transform: translateX(var(--PFX_ink-x, 0));",
  "  pointer-events: none;",
  "}",
  "",
  ".PFX_tabbar[data-ink='true'] .PFX_tab-ink {",
  "  display: block;",
  "}",
  "",
  ".PFX_tab-ink[data-moved='true'] {",
  "  transition:",
  "    transform var(--PFX_dur-slow) var(--PFX_ease),",
  "    width var(--PFX_dur-slow) var(--PFX_ease);",
  "}",
  "",
  ".PFX_tabbar[data-ink='true'] .PFX_tab::after {",
  "  display: none;",
  "}",
  "",
  ".PFX_tab:focus-visible {",
  "  outline: 2px solid var(--PFX_ring);",
  "  outline-offset: -4px;",
  "  border-radius: var(--PFX_r-control);",
  "  box-shadow: none;",
  "}",
  "",
  ".PFX_tab-icon {",
  "  color: var(--PFX_fg3);",
  "}",
  "",
  ".PFX_tab-count {",
  "  color: var(--ui-accent);",
  "  font-size: var(--PFX_fs-label);",
  "  line-height: var(--PFX_lh-label);",
  "  font-weight: 550;",
  "  font-variant-numeric: tabular-nums;",
  "}",
  "",
  ".PFX_tab-add {",
  "  flex: none;",
  "  margin-bottom: 5px;",
  "  /* own outline and readable text: as a light-gray ghost action nobody found the button.",
  "     The outline lives here (not only in the app's variant) so it looks the same in any theme. */",
  "  border: 1px solid var(--ui-stroke-secondary);",
  "  border-radius: 6px;",
  "  color: var(--ui-text-primary);",
  "}",
  "",
  ".PFX_tab-add:hover {",
  "  border-color: var(--ui-stroke-primary, var(--ui-stroke-secondary));",
  "  background: var(--ui-bg-quinary);",
  "}",
  "",
  '/* each tab in a cell: the tab, the subtle "⋯" (active tab only) and the anchor of the right-click menu */',
  ".PFX_tab-cell {",
  "  position: relative;",
  "  display: inline-flex;",
  "  align-items: center;",
  "  flex: none;",
  "  transition: opacity var(--PFX_dur) var(--PFX_ease);",
  "}",
  "",
  ".PFX_tab-more {",
  "  flex: none;",
  "  margin: 0 2px 2px -6px;",
  "  color: var(--PFX_fg3);",
  "  opacity: 0.7;",
  "}",
  "",
  ".PFX_tab-cell:hover .PFX_tab-more,",
  ".PFX_tab-more:focus-visible,",
  ".PFX_tab-more[data-state='open'],",
  ".PFX_tab-more[aria-expanded='true'] {",
  "  opacity: 1;",
  "  color: var(--ui-text-secondary);",
  "}",
  "",
  ".PFX_tab-menu-anchor {",
  "  position: absolute;",
  "  left: 8px;",
  "  bottom: 0;",
  "  width: 1px;",
  "  height: 1px;",
  "  pointer-events: none;",
  "}",
  "",
  "/* dragging: the dragged tab fades a little; the vertical mark shows where it lands */",
  ".PFX_tab-cell[data-dragging='true'] {",
  "  opacity: 0.45;",
  "}",
  "",
  ".PFX_tab-cell[data-drop]::before {",
  "  content: '';",
  "  position: absolute;",
  "  top: 6px;",
  "  bottom: 6px;",
  "  width: 2px;",
  "  border-radius: 2px;",
  "  background: var(--ui-text-secondary);",
  "  pointer-events: none;",
  "}",
  "",
  ".PFX_tab-cell[data-drop='before']::before {",
  "  left: -2px;",
  "}",
  "",
  ".PFX_tab-cell[data-drop='after']::before {",
  "  right: -2px;",
  "}",
  "",
  ".PFX_tab[draggable='true'] {",
  "  -webkit-user-drag: element;",
  "}",
  "",
  '/* `addSlot`: what the screen puts in place of the "+" (e.g. a menu trigger); menu anchor, outside the scroller */',
  ".PFX_tab-add-slot {",
  "  position: relative;",
  "  display: flex;",
  "  flex: none;",
  "  align-items: center;",
  "  gap: 6px;",
  "}",
  "",
  '/* "New theme" (AI) next to "+ New tab": same outline, the wand in the accent color to invite a click */',
  ".PFX_tab-theme {",
  "  flex: none;",
  "  margin-bottom: 5px;",
  "  border: 1px solid var(--ui-stroke-secondary);",
  "  border-radius: 6px;",
  "  color: var(--ui-text-primary);",
  "}",
  "",
  ".PFX_tab-theme:hover:not(:disabled) {",
  "  border-color: var(--ui-stroke-primary, var(--ui-stroke-secondary));",
  "  background: var(--ui-bg-quinary);",
  "}",
  "",
  ".PFX_tab-theme .PFX_tab-theme-icon {",
  "  color: var(--ui-accent);",
  "}",
  "",
  ".PFX_tab-theme:disabled .PFX_tab-theme-icon {",
  "  color: inherit;",
  "}",
  "",
  "/* no AI model: the disabled button sits in a focusable wrapper that carries the reason (tip) */",
  ".PFX_tab-theme-off {",
  "  display: inline-flex;",
  "  border-radius: 6px;",
  "}",
  "",
  ".PFX_tab-theme-off:focus-visible {",
  "  outline: 2px solid var(--PFX_ring);",
  "  outline-offset: 1px;",
  "}",
  "",
  "/* a theme building in the background: a quiet notice with the elapsed time (click = its progress) */",
  ".PFX_tab-building {",
  "  flex: none;",
  "  max-width: 280px;",
  "  margin-bottom: 5px;",
  "  color: var(--ui-text-secondary);",
  "}",
  "",
  ".PFX_tab-building-label {",
  "  min-width: 0;",
  "  overflow: hidden;",
  "  text-overflow: ellipsis;",
  "  white-space: nowrap;",
  "}",
  "",
  ".PFX_tab-building-time {",
  "  color: var(--PFX_fg3);",
  "  font-variant-numeric: tabular-nums;",
  "}",
  "",
  ".PFX_tab-skeleton {",
  "  display: inline-flex;",
  "  align-items: center;",
  "  height: 36px;",
  "  padding: 0 10px;",
  "}",
  "",
  "@container PFX_tabbar (max-width: 420px) {",
  "  .PFX_tab-add-label,",
  "  .PFX_tab-theme-label,",
  "  .PFX_tab-building-label {",
  "    display: none;",
  "  }",
  "}",
  "",
  "/* --------------------------------------------------------------- StatusBarItem (the app's status bar) */",
  "",
  ".PFX_baritem {",
  "  display: inline-flex;",
  "  align-items: center;",
  "  gap: 4px;",
  "  height: 100%;",
  "  padding: 0 6px;",
  "  border-radius: 4px;",
  "  color: var(--PFX_fg3);",
  "  font-size: inherit;",
  "  line-height: 1;",
  "  white-space: nowrap;",
  "  transition: color var(--PFX_dur) var(--PFX_ease);",
  "}",
  "",
  ".PFX_baritem:hover {",
  "  color: var(--ui-text-primary);",
  "  background: var(--ui-control-hover-background);",
  "}",
  "",
  ".PFX_baritem-count {",
  "  color: var(--ui-accent);",
  "  font-weight: 600;",
  "  font-variant-numeric: tabular-nums;",
  "}",
  "",
  ".PFX_baritem-note {",
  "  color: var(--PFX_fg3); /* the app's quaternary gives 2.2–3:1: unreadable on the bar */",
  "}",
  "",
  "/* --------------------------------------------------------------- ModeSwitch */",
  "",
  ".PFX_mode {",
  "  flex: none;",
  "}",
  "",
  "/* --------------------------------------------------------------- FilterBar */",
  "",
  ".PFX_filterbar {",
  "  display: flex;",
  "  align-items: center;",
  "  flex-wrap: wrap;",
  "  gap: var(--PFX_s2);",
  "  min-width: 0;",
  "  flex: 1 1 auto;",
  "}",
  "",
  ".PFX_filterbar-search {",
  "  flex: 1 1 200px;",
  "  min-width: 160px;",
  "  max-width: 340px;",
  "}",
  "",
  ".PFX_filterbar-filters {",
  "  display: flex;",
  "  align-items: center;",
  "  flex-wrap: wrap;",
  "  gap: 6px;",
  "  min-width: 0;",
  "}",
  "",
  `/* filter chip on: besides the kit chip's subtle background, the weight says "on" without relying on color */`,
  ".PFX_filterbar-filters .PFX_chip[data-active='true'] {",
  "  font-weight: 600;",
  "}",
  "",
  ".PFX_filterbar-count {",
  "  color: var(--PFX_fg3);",
  "  font-variant-numeric: tabular-nums;",
  "  white-space: nowrap;",
  "}",
  "",
  "/* --------------------------------------------------------------- Sort / group (Subscriptions filter bar) */",
  "",
  ".PFX_view-controls {",
  "  display: inline-flex;",
  "  flex: none;",
  "  align-items: center;",
  "  gap: 2px;",
  "}",
  "",
  ".PFX_view-trigger {",
  "  gap: 5px;",
  "  max-width: 200px;",
  "  color: var(--ui-text-secondary);",
  "  font-weight: 450;",
  "}",
  "",
  ".PFX_view-trigger:hover,",
  ".PFX_view-trigger[data-open='true'] {",
  "  color: var(--ui-text-primary);",
  "}",
  "",
  ".PFX_view-trigger-text {",
  "  min-width: 0;",
  "  overflow: hidden;",
  "  text-overflow: ellipsis;",
  "  white-space: nowrap;",
  "}",
  "",
  ".PFX_view-trigger-caret {",
  "  flex: none;",
  "  color: var(--ui-text-quaternary);",
  "}",
  "",
  "/* choice item: the ✓ shows only on the chosen one, but keeps its place on all (aligned text) */",
  ".PFX_view-check {",
  "  flex: none;",
  "}",
  "",
  ".PFX_view-check-off {",
  "  visibility: hidden;",
  "}",
  "",
  '/* section label in the single "View" menu (narrow bar) */',
  ".PFX_view-menu-label {",
  "  padding: 4px 8px 2px;",
  "  color: var(--PFX_fg3);",
  "  letter-spacing: 0.04em;",
  "}",
  "",
  "/* --------------------------------------------------------------- SectionNav + the single page */",
  "",
  "/* Frame: the header above the page; the page takes the rest of the height and scrolls inside. The single page",
  "   (ShellPage) uses the same frame with one section box per visited section (only the current one shown). */",
  ".PFX_sections {",
  "  display: flex;",
  "  flex-direction: column;",
  "  height: 100%;",
  "  min-height: 0;",
  "  min-width: 0;",
  "  container-type: inline-size;",
  "  container-name: PFX_sections;",
  "}",
  "",
  ".PFX_sections > .PFX_page {",
  "  flex: 1 1 auto;",
  "  height: auto;",
  "}",
  "",
  "/* the extension update strip: right under the header, above whichever section is shown */",
  ".PFX_shell-strip {",
  "  flex: none;",
  "  min-width: 0;",
  "  padding: var(--PFX_s3) var(--PFX_s5) 0;",
  "}",
  "",
  ".PFX_shell-strip .PFX_banner {",
  "  padding: 10px var(--PFX_s3);",
  "}",
  "",
  ".PFX_shell-section {",
  "  display: flex;",
  "  flex: 1 1 auto;",
  "  flex-direction: column;",
  "  min-height: 0;",
  "  min-width: 0;",
  "}",
  "",
  "/* (the class above sets display: the hidden sections must still go away) */",
  ".PFX_shell-section[hidden] {",
  "  display: none;",
  "}",
  "",
  ".PFX_shell-section > * {",
  "  flex: 1 1 auto;",
  "  min-height: 0;",
  "}",
  "",
  ".PFX_shell-section > .PFX_page {",
  "  height: auto;",
  "}",
  "",
  ".PFX_secnav-back {",
  "  flex: none;",
  "  margin-right: -4px;",
  "  color: var(--ui-text-secondary);",
  "}",
  "",
  ".PFX_secnav-back:disabled {",
  "  color: var(--ui-text-quaternary);",
  "}",
  "",
  ".PFX_secnav {",
  "  display: flex;",
  "  flex: none;",
  "  align-items: center;",
  "  gap: var(--PFX_s3);",
  "  min-width: 0;",
  "  padding: 14px var(--PFX_s5) 0;",
  "}",
  "",
  ".PFX_secnav-brand {",
  "  display: inline-flex;",
  "  flex: none;",
  "  align-items: center;",
  "  gap: 6px;",
  "  color: var(--ui-text-primary);",
  "  white-space: nowrap;",
  "}",
  "",
  ".PFX_secnav-brand-icon {",
  "  color: var(--ui-text-secondary);",
  "}",
  "",
  "/* segmented strip: tinted track, current item raised (the same language as the app's SegmentedControl) */",
  ".PFX_secnav-track {",
  "  display: inline-flex;",
  "  flex: 0 1 auto;",
  "  min-width: 0;",
  "  align-items: center;",
  "  gap: 2px;",
  "  padding: 2px;",
  "  border-radius: var(--PFX_r-control);",
  "  background: var(--ui-bg-tertiary);",
  "}",
  "",
  ".PFX_secnav-item {",
  "  padding: 3px 10px;",
  "  border-radius: 4px;",
  "  color: var(--PFX_fg3);",
  "  white-space: nowrap;",
  "  transition:",
  "    color var(--PFX_dur) var(--PFX_ease),",
  "    background-color var(--PFX_dur) var(--PFX_ease);",
  "}",
  "",
  ".PFX_secnav-item:hover {",
  "  color: var(--ui-text-primary);",
  "}",
  "",
  ".PFX_secnav-item[aria-current='page'] {",
  "  color: var(--ui-text-primary);",
  "  background: var(--ui-bg-editor);",
  "  box-shadow: 0 1px 2px color-mix(in srgb, var(--ui-base) 14%, transparent);",
  "  font-weight: 550;",
  "  cursor: default;",
  "}",
  "",
  ".PFX_secnav-compact {",
  "  flex: none;",
  "  min-width: 0;",
  "}",
  "",
  "/* the Watch tab: one more item in the strip, with the short video title and its own ✕ */",
  ".PFX_secnav-watch {",
  "  display: inline-flex;",
  "  align-items: center;",
  "  min-width: 0;",
  "  max-width: 260px;",
  "  border-radius: 4px;",
  "}",
  "",
  ".PFX_secnav-watch[data-current='true'] {",
  "  background: var(--ui-bg-editor);",
  "  box-shadow: 0 1px 2px color-mix(in srgb, var(--ui-base) 14%, transparent);",
  "}",
  "",
  ".PFX_secnav-watch .PFX_secnav-item[aria-current='page'] {",
  "  background: transparent;",
  "  box-shadow: none;",
  "}",
  "",
  ".PFX_secnav-watch-item {",
  "  display: inline-flex;",
  "  align-items: center;",
  "  gap: 5px;",
  "  min-width: 0;",
  "  padding-right: 4px;",
  "}",
  "",
  ".PFX_secnav-watch-icon {",
  "  flex: none;",
  "}",
  "",
  ".PFX_secnav-watch-close {",
  "  display: inline-grid;",
  "  flex: none;",
  "  place-items: center;",
  "  width: 18px;",
  "  height: 18px;",
  "  margin-right: 3px;",
  "  border-radius: 3px;",
  "  color: var(--PFX_fg3);",
  "}",
  "",
  ".PFX_secnav-watch-close:hover {",
  "  background: color-mix(in srgb, var(--ui-base) 10%, transparent);",
  "  color: var(--ui-text-primary);",
  "}",
  "",
  ".PFX_secnav-watch-close:focus-visible {",
  "  outline: 2px solid var(--PFX_ring);",
  "  outline-offset: 1px;",
  "}",
  "",
  "/* narrow width: the strip gives way to the compact menu (each query hides only one of the forms) */",
  "@container PFX_sections (max-width: 479px) {",
  "  .PFX_secnav-track {",
  "    display: none;",
  "  }",
  "",
  "  .PFX_secnav {",
  "    padding-inline: var(--PFX_s3);",
  "  }",
  "",
  "  .PFX_shell-strip {",
  "    padding-inline: var(--PFX_s3);",
  "  }",
  "}",
  "",
  "@container PFX_sections (min-width: 480px) {",
  "  .PFX_secnav-compact {",
  "    display: none;",
  "  }",
  "}",
  ""
].join("\n");

// raw-css:desktop-src/styles/tokens.css
var tokens_default = [
  "/* Plugin visual language — tokens and base. Normative: docs/design/DESIGN.md.",
  "   Everything here derives from the host theme variables (var(--ui-*), --dt-*); no fixed color.",
  "   `PFX_` is swapped for the plugin prefix in lib/style.ts (derived from PLUGIN_ID). */",
  "",
  ":root {",
  "  /* 4/8 px rhythm */",
  "  --PFX_s1: 4px;",
  "  --PFX_s2: 8px;",
  "  --PFX_s3: 12px;",
  "  --PFX_s4: 16px;",
  "  --PFX_s5: 24px;",
  "  --PFX_s6: 32px;",
  "",
  "  /* typography: 4 levels and only 4 */",
  "  --PFX_fs-title: 17px;",
  "  --PFX_lh-title: 24px;",
  "  --PFX_fs-head: 14px;",
  "  --PFX_lh-head: 20px;",
  "  --PFX_fs-body: 13px;",
  "  --PFX_lh-body: 18px;",
  "  --PFX_fs-label: 12px;",
  "  --PFX_lh-label: 16px;",
  "",
  "  /* one radius for the card, another for the thumbnail */",
  "  --PFX_r-card: 10px;",
  "  --PFX_r-thumb: 6px;",
  "  --PFX_r-control: 6px;",
  "",
  "  /* motion: elevation only on hover/focus */",
  "  --PFX_dur: 160ms;",
  "  --PFX_dur-slow: 180ms;",
  "  --PFX_ease: cubic-bezier(0.2, 0.7, 0.3, 1);",
  "  --PFX_stagger: 28ms;",
  "",
  "  /* theme-derived tones. Text in 3 tones: --ui-text-primary, --ui-text-secondary and --PFX_fg3",
  "     (66% of --ui-base: the host's --ui-text-tertiary, 54%, sits at ~3.5:1 on light; 66% passes 4.5:1",
  "     also on the theme's tinted surfaces). The",
  "     --ui-text-quaternary is decorative only (separators, supporting icons). */",
  "  --PFX_fg3: color-mix(in srgb, var(--ui-base) 66%, transparent);",
  "  --PFX_ring: color-mix(in srgb, var(--ui-base) 52%, transparent);",
  "  --PFX_scrim: color-mix(in srgb, var(--ui-bg-editor) 84%, transparent);",
  "  --PFX_veil: color-mix(in srgb, var(--ui-bg-editor) 58%, transparent);",
  "  --PFX_accent-soft: color-mix(in srgb, var(--ui-accent) 12%, transparent);",
  "}",
  "",
  "/* --------------------------------------------------------------- typography (4 levels) */",
  "",
  ".PFX_t-title {",
  "  font-size: var(--PFX_fs-title);",
  "  line-height: var(--PFX_lh-title);",
  "  font-weight: 600;",
  "  letter-spacing: -0.012em;",
  "}",
  "",
  ".PFX_t-head {",
  "  font-size: var(--PFX_fs-head);",
  "  line-height: var(--PFX_lh-head);",
  "  font-weight: 600;",
  "  letter-spacing: -0.004em;",
  "}",
  "",
  ".PFX_t-body {",
  "  font-size: var(--PFX_fs-body);",
  "  line-height: var(--PFX_lh-body);",
  "  font-weight: 400;",
  "}",
  "",
  ".PFX_t-label {",
  "  font-size: var(--PFX_fs-label);",
  "  line-height: var(--PFX_lh-label);",
  "  font-weight: 450;",
  "  letter-spacing: 0.012em;",
  "}",
  "",
  '/* a weight, not a level: a short title inside a section ("Another computer") at the body size */',
  ".PFX_t-strong {",
  "  font-weight: 600;",
  "  color: var(--ui-text-primary);",
  "}",
  "",
  ".PFX_num {",
  "  font-variant-numeric: tabular-nums;",
  "}",
  "",
  ".PFX_truncate {",
  "  min-width: 0;",
  "  overflow: hidden;",
  "  white-space: nowrap;",
  "  text-overflow: ellipsis;",
  "}",
  "",
  ".PFX_sr {",
  "  position: absolute;",
  "  width: 1px;",
  "  height: 1px;",
  "  padding: 0;",
  "  margin: -1px;",
  "  overflow: hidden;",
  "  clip: rect(0 0 0 0);",
  "  white-space: nowrap;",
  "  border: 0;",
  "}",
  "",
  "/* native button with no appearance (the look comes from the class that uses it) */",
  ".PFX_bare {",
  "  appearance: none;",
  "  margin: 0;",
  "  padding: 0;",
  "  border: 0;",
  "  background: none;",
  "  color: inherit;",
  "  font: inherit;",
  "  text-align: inherit;",
  "  cursor: pointer;",
  "}",
  "",
  ".PFX_bare:focus-visible,",
  ".PFX_focus:focus-visible {",
  "  outline: 2px solid var(--PFX_ring);",
  "  outline-offset: 2px;",
  "  border-radius: var(--PFX_r-control);",
  "}",
  "",
  "/* --------------------------------------------------------------- skeleton (bar in place of text) */",
  "",
  "/* The skeleton line inherits the real line's box (same typography class); the bar takes the glyph height,",
  "   centered — which is why the skeleton has exactly the final geometry. */",
  ".PFX_sk-line {",
  "  display: flex;",
  "  align-items: center;",
  "  min-width: 0;",
  "  height: 1lh;",
  "}",
  "",
  "/* Almost imperceptible tone, derived from the theme line (not from the accent-tinted fill), with a soft",
  "   shimmer that passes slowly. The SDK's Skeleton brings `animate-pulse` + its own background: the plugin class",
  "   (unlayered) beats both. `prefers-reduced-motion` turns the shimmer off (global rule at the end). */",
  ".PFX_sk {",
  "  display: block;",
  "  flex: none;",
  "  height: 0.7em;",
  "  width: var(--PFX_sk-w, 72%);",
  "  border-radius: 3px;",
  "  background-color: color-mix(in srgb, var(--ui-stroke-quaternary) 70%, color-mix(in srgb, var(--ui-base) 3%, transparent));",
  "  background-image: linear-gradient(",
  "    100deg,",
  "    transparent 30%,",
  "    color-mix(in srgb, var(--ui-bg-elevated) 55%, transparent) 50%,",
  "    transparent 70%",
  "  );",
  "  background-size: 220% 100%;",
  "  background-repeat: no-repeat;",
  "  opacity: 1;",
  "  animation: PFX_shimmer 1.8s ease-in-out infinite;",
  "}",
  "",
  "@keyframes PFX_shimmer {",
  "  from {",
  "    background-position: 140% 0;",
  "  }",
  "",
  "  to {",
  "    background-position: -40% 0;",
  "  }",
  "}",
  "",
  ".PFX_sk[data-shape='block'] {",
  "  width: 100%;",
  "  height: 100%;",
  "  border-radius: inherit;",
  "}",
  "",
  ".PFX_sk[data-shape='round'] {",
  "  width: 100%;",
  "  height: 100%;",
  "  border-radius: 999px;",
  "}",
  "",
  "@keyframes PFX_fade-in {",
  "  from {",
  "    opacity: 0;",
  "  }",
  "}",
  "",
  "@keyframes PFX_count-in {",
  "  from {",
  "    opacity: 0;",
  "    transform: translateY(45%);",
  "  }",
  "}",
  "",
  "/* cards enter on load: rise 4 px and appear, in a light cascade (--PFX_i = order) */",
  "@keyframes PFX_rise {",
  "  from {",
  "    opacity: 0;",
  "    transform: translateY(4px);",
  "  }",
  "}",
  "",
  '/* "waiting…": three dots that breathe */',
  "@keyframes PFX_breathe {",
  "  0%,",
  "  100% {",
  "    opacity: 0.25;",
  "  }",
  "",
  "  50% {",
  "    opacity: 1;",
  "  }",
  "}",
  "",
  "/* success: the badge enters with a slight growth */",
  "@keyframes PFX_pop {",
  "  from {",
  "    opacity: 0;",
  "    transform: scale(0.86);",
  "  }",
  "}",
  "",
  "/* --------------------------------------------------------------- reduced motion */",
  "",
  "@media (prefers-reduced-motion: reduce) {",
  "  [class*='PFX_'],",
  "  [class*='PFX_']::before,",
  "  [class*='PFX_']::after {",
  "    transition: none !important;",
  "    animation: none !important;",
  "  }",
  "}",
  ""
].join("\n");

// raw-css:desktop-src/styles/video.css
var video_default = [
  "/* Video: Thumb, VideoCard (grid | compact | row | featured), QuickActions.",
  "   The thumbnail is the only color on the screen: everything around it is monochrome from the theme.",
  "   Font weights on a card: 600 (title) and 450 (everything else) — never more than two. */",
  "",
  "/* --------------------------------------------------------------- Thumb (16:9) */",
  "",
  ".PFX_thumb {",
  "  position: relative;",
  "  display: block;",
  "  width: 100%;",
  "  aspect-ratio: 16 / 9;",
  "  overflow: hidden;",
  "  isolation: isolate;",
  "  border-radius: var(--PFX_r-thumb);",
  "  background: var(--ui-bg-quaternary);",
  "}",
  "",
  "/* inner line: a light thumbnail does not bleed into the light background */",
  ".PFX_thumb::after {",
  "  content: '';",
  "  position: absolute;",
  "  inset: 0;",
  "  z-index: 3;",
  "  border-radius: inherit;",
  "  box-shadow: inset 0 0 0 1px var(--ui-stroke-quaternary);",
  "  pointer-events: none;",
  "}",
  "",
  ".PFX_thumb-img {",
  "  position: absolute;",
  "  inset: 0;",
  "  width: 100%;",
  "  height: 100%;",
  "  max-width: none;",
  "  object-fit: cover;",
  "  opacity: 0;",
  "  transform: scale(1.001);",
  "  transition:",
  "    opacity 220ms ease-out,",
  "    transform var(--PFX_dur-slow) var(--PFX_ease),",
  "    filter var(--PFX_dur-slow) ease-out;",
  "}",
  "",
  ".PFX_thumb-img[data-loaded='true'] {",
  "  opacity: 1;",
  "}",
  "",
  ".PFX_thumb[data-watched='true'] .PFX_thumb-img {",
  "  filter: saturate(0.5);",
  "}",
  "",
  "/* drawn fallback when the image fails */",
  ".PFX_thumb-fallback {",
  "  position: absolute;",
  "  inset: 0;",
  "  display: grid;",
  "  place-items: center;",
  "  color: var(--ui-text-quaternary);",
  "  background:",
  "    repeating-linear-gradient(",
  "      -45deg,",
  "      transparent 0 9px,",
  "      var(--ui-stroke-quaternary) 9px 10px",
  "    ),",
  "    var(--ui-bg-quaternary);",
  "}",
  "",
  '/* "watched" veil: enters fading (no flicker) */',
  ".PFX_thumb-veil {",
  "  position: absolute;",
  "  inset: 0;",
  "  z-index: 1;",
  "  display: flex;",
  "  align-items: flex-start;",
  "  padding: 6px;",
  "  background: var(--PFX_veil);",
  "  animation: PFX_fade-in var(--PFX_dur-slow) var(--PFX_ease) both;",
  "}",
  "",
  ".PFX_thumb-pill {",
  "  display: inline-flex;",
  "  align-items: center;",
  "  gap: 3px;",
  "  height: 18px;",
  "  padding: 0 5px;",
  "  border-radius: 4px;",
  "  background: var(--PFX_scrim);",
  "  color: var(--ui-text-primary);",
  "  font-size: 11px;",
  "  line-height: 18px;",
  "  font-weight: 450;",
  "  letter-spacing: 0.01em;",
  "  font-variant-numeric: tabular-nums;",
  "  white-space: nowrap;",
  "  -webkit-backdrop-filter: blur(6px);",
  "  backdrop-filter: blur(6px);",
  "}",
  "",
  "/* Type mark + duration: ONE only, in the BOTTOM-right corner, always visible — where YouTube puts the",
  "   duration. Quick actions appear at the TOP of the thumbnail (hover/focus), so the two",
  "   never fight for the same corner (not even at 420 px). */",
  ".PFX_thumb-mark {",
  "  position: absolute;",
  "  right: 6px;",
  "  bottom: 6px;",
  "  z-index: 2;",
  "  gap: 4px;",
  "  max-width: calc(100% - 12px);",
  "}",
  "",
  ".PFX_thumb[data-has-progress='true'] .PFX_thumb-mark {",
  "  bottom: 9px;",
  "}",
  "",
  ".PFX_mark-icon {",
  "  flex: none;",
  "}",
  "",
  ".PFX_mark-kind,",
  ".PFX_mark-duration {",
  "  white-space: nowrap;",
  "}",
  "",
  ".PFX_mark-duration {",
  "  font-variant-numeric: tabular-nums;",
  "}",
  "",
  "/* in the list (small thumbnail) the mark is text in the metadata line, without a pill */",
  ".PFX_card-mark {",
  "  display: inline-flex;",
  "  flex: none;",
  "  align-items: center;",
  "  gap: 4px;",
  "  color: var(--PFX_fg3);",
  "  font-variant-numeric: tabular-nums;",
  "  white-space: nowrap;",
  "}",
  "",
  ".PFX_card-mark .PFX_mark-icon {",
  "  color: var(--ui-text-secondary);",
  "}",
  "",
  ".PFX_thumb-badges {",
  "  position: absolute;",
  "  left: 6px;",
  "  bottom: 6px;",
  "  z-index: 2;",
  "  display: flex;",
  "  gap: 4px;",
  '  /* the bottom right belongs to the type mark + duration ("Short 0:47" with icon ≈ 84 px) */',
  "  max-width: calc(100% - 102px);",
  "  transition: opacity var(--PFX_dur) var(--PFX_ease);",
  "}",
  "",
  ".PFX_thumb[data-has-progress='true'] .PFX_thumb-badges {",
  "  bottom: 9px;",
  "}",
  "",
  ".PFX_thumb-new {",
  "  position: absolute;",
  "  top: 8px;",
  "  left: 8px;",
  "  z-index: 2;",
  "  width: 8px;",
  "  height: 8px;",
  "  border-radius: 999px;",
  "  background: var(--ui-accent);",
  "  box-shadow: 0 0 0 2px var(--PFX_scrim);",
  "}",
  "",
  ".PFX_thumb-progress {",
  "  position: absolute;",
  "  left: 0;",
  "  right: 0;",
  "  bottom: 0;",
  "  z-index: 2;",
  "  height: 3px;",
  "  background: color-mix(in srgb, var(--ui-bg-editor) 55%, transparent);",
  "}",
  "",
  ".PFX_thumb-progress-fill {",
  "  display: block;",
  "  height: 100%;",
  "  width: var(--PFX_progress, 0%);",
  "  background: var(--ui-text-primary);",
  "}",
  "",
  "/* --------------------------------------------------------------- VideoCard */",
  "",
  ".PFX_card {",
  "  position: relative;",
  "  display: block;",
  "  min-width: 0;",
  "  height: 100%;",
  "  padding: var(--PFX_s1) var(--PFX_s1) var(--PFX_s2);",
  "  border: 1px solid transparent;",
  "  border-radius: var(--PFX_r-card);",
  "  color: var(--ui-text-primary);",
  "  container-type: inline-size;",
  "  container-name: PFX_card;",
  "  transition:",
  "    transform var(--PFX_dur) var(--PFX_ease),",
  "    border-color var(--PFX_dur) var(--PFX_ease),",
  "    background-color var(--PFX_dur) var(--PFX_ease);",
  "}",
  "",
  ".PFX_card:hover,",
  ".PFX_card:focus-within,",
  ".PFX_grid-cell:focus-visible > .PFX_card {",
  "  transform: translateY(-1px);",
  "  border-color: var(--ui-stroke-secondary);",
  "  background: var(--ui-bg-quinary);",
  "}",
  "",
  "/* minimal thumbnail zoom on hover, inside the clip (.thumb crops) */",
  ".PFX_card:hover .PFX_thumb-img[data-loaded='true'] {",
  "  transform: scale(1.03);",
  "}",
  "",
  "/* outside a Grid (chat, running text), the grid card does not exceed ~360 px */",
  ".PFX_card[data-variant='grid']:not(.PFX_grid *) {",
  "  max-width: 360px;",
  "}",
  "",
  ".PFX_card-media {",
  "  position: relative;",
  "  flex: none;",
  "  min-width: 0;",
  "  transition: opacity var(--PFX_dur-slow) var(--PFX_ease);",
  "}",
  "",
  "/* watched / archived: the card fades (thumbnail and title), no flicker; the text stays legible */",
  ".PFX_card[data-state='watched'] .PFX_card-media,",
  ".PFX_card[data-state='archived'] .PFX_card-media,",
  ".PFX_card[data-state='hidden'] .PFX_card-media {",
  "  opacity: 0.78;",
  "}",
  "",
  ".PFX_card[data-state='watched'] .PFX_card-title,",
  ".PFX_card[data-state='archived'] .PFX_card-title,",
  ".PFX_card[data-state='hidden'] .PFX_card-title {",
  "  color: var(--ui-text-secondary);",
  "}",
  "",
  ".PFX_card-body {",
  "  display: flex;",
  "  flex-direction: column;",
  "  gap: 4px;",
  "  min-width: 0;",
  "  padding: 0 var(--PFX_s1);",
  "  container-type: inline-size;",
  "  container-name: PFX_cardbody;",
  "}",
  "",
  "/* the title flows (1 or 2 lines); only the Grid reserves the 2 lines (grid rows aligned, skeleton without a jump) */",
  ".PFX_card-title {",
  "  margin: 0;",
  "  color: var(--ui-text-primary);",
  "  display: -webkit-box;",
  "  -webkit-box-orient: vertical;",
  "  -webkit-line-clamp: 2;",
  "  line-clamp: 2;",
  "  overflow: hidden;",
  "  overflow-wrap: anywhere;",
  "  transition: color var(--PFX_dur-slow) var(--PFX_ease);",
  "}",
  "",
  ".PFX_grid .PFX_card-title {",
  "  min-height: calc(2 * var(--PFX_lh-head));",
  "}",
  "",
  ".PFX_grid .PFX_card[data-variant='compact'] .PFX_card-title {",
  "  min-height: calc(2 * var(--PFX_lh-body));",
  "}",
  "",
  "/* the frame is the container; the arrangement (column, row, side by side) lives in the frame */",
  ".PFX_card-frame {",
  "  display: flex;",
  "  flex-direction: column;",
  "  gap: 10px;",
  "  min-width: 0;",
  "  height: 100%;",
  "}",
  "",
  "/* skeleton: the lines stack inside the same box */",
  ".PFX_card-title[data-skeleton],",
  ".PFX_card-excerpt[data-skeleton] {",
  "  display: flex;",
  "  flex-direction: column;",
  "}",
  "",
  "/* the title is the open target (a link: inline, so the 2-line cut applies); the ::after stretches the",
  "   click to the whole card */",
  ".PFX_card-open {",
  "  position: static;",
  "  color: inherit;",
  "  text-decoration: none;",
  "}",
  "",
  ".PFX_card-open::after {",
  "  content: '';",
  "  position: absolute;",
  "  inset: 0;",
  "  z-index: 1;",
  "  border-radius: var(--PFX_r-card);",
  "}",
  "",
  ".PFX_card-open:focus-visible {",
  "  outline: none;",
  "}",
  "",
  ".PFX_card-open:focus-visible::after {",
  "  outline: 2px solid var(--PFX_ring);",
  "  outline-offset: 2px;",
  "}",
  "",
  ".PFX_card-meta {",
  "  display: flex;",
  "  align-items: center;",
  "  gap: 6px;",
  "  min-width: 0;",
  "  height: var(--PFX_lh-label);",
  "  overflow: hidden;",
  "  color: var(--ui-text-secondary);",
  "  white-space: nowrap;",
  "}",
  "",
  ".PFX_card-meta .PFX_avatar-fallback {",
  "  font-weight: 600;",
  "}",
  "",
  ".PFX_card-channel {",
  "  flex: 0 1 auto;",
  "  min-width: 0;",
  "  overflow: hidden;",
  "  text-overflow: ellipsis;",
  "}",
  "",
  ".PFX_card-sep {",
  "  flex: none;",
  "  color: var(--ui-text-quaternary);",
  "}",
  "",
  ".PFX_card-stat {",
  "  flex: none;",
  "  color: var(--PFX_fg3);",
  "  font-variant-numeric: tabular-nums;",
  "}",
  "",
  ".PFX_card-excerpt {",
  "  margin: 0;",
  "  color: var(--ui-text-secondary);",
  "  font-weight: 450;",
  "  display: -webkit-box;",
  "  -webkit-box-orient: vertical;",
  "  -webkit-line-clamp: 3;",
  "  line-clamp: 3;",
  "  overflow: hidden;",
  "}",
  "",
  "/* quick actions: appear on hover and focus, at the top of the thumbnail (the bottom belongs to the type mark + duration) */",
  ".PFX_card-actions {",
  "  position: absolute;",
  "  left: 6px;",
  "  top: 6px;",
  "  z-index: 4;",
  "  max-width: calc(100% - 12px);",
  "  opacity: 0;",
  "  transform: translateY(-3px);",
  "  pointer-events: none;",
  "  transition:",
  "    opacity var(--PFX_dur) var(--PFX_ease),",
  "    transform var(--PFX_dur) var(--PFX_ease);",
  "}",
  "",
  ".PFX_card:hover .PFX_card-actions,",
  ".PFX_card:focus-within .PFX_card-actions,",
  ".PFX_grid-cell:focus-visible .PFX_card-actions {",
  "  opacity: 1;",
  "  transform: none;",
  "  pointer-events: auto;",
  "}",
  "",
  "/* actions appear at the top: the bottom (badges on the left, type mark + duration on the right) does not move */",
  "",
  "/* actions always in view (featured): in the body, with label, outside the thumbnail */",
  ".PFX_card-actions[data-persistent='true'] {",
  "  position: relative;",
  "  left: auto;",
  "  top: auto;",
  "  max-width: none;",
  "  margin-top: var(--PFX_s2);",
  "  opacity: 1;",
  "  transform: none;",
  "  pointer-events: auto;",
  "}",
  "",
  ".PFX_card[data-variant='featured'] .PFX_card-media .PFX_thumb-badges {",
  "  opacity: 1;",
  "}",
  "",
  ".PFX_card-actions-sk {",
  "  display: block;",
  "  width: 228px;",
  "  max-width: 100%;",
  "  height: 28px;",
  "  border-radius: var(--PFX_r-control);",
  "}",
  "",
  "/* ---- compact: dense grid */",
  "",
  ".PFX_card[data-variant='compact'] {",
  "  padding: 3px 3px 6px;",
  "}",
  "",
  ".PFX_card[data-variant='compact'] .PFX_card-frame {",
  "  gap: var(--PFX_s2);",
  "}",
  "",
  ".PFX_card[data-variant='compact'] .PFX_card-title {",
  "  font-size: var(--PFX_fs-body);",
  "  line-height: var(--PFX_lh-body);",
  "}",
  "",
  ".PFX_card[data-variant='compact'] .PFX_card-meta .PFX_avatar,",
  ".PFX_card[data-variant='compact'] .PFX_card-stat[data-kind='views'],",
  ".PFX_card[data-variant='compact'] .PFX_card-sep[data-kind='views'] {",
  "  display: none;",
  "}",
  "",
  "/* ---- row: list with small thumbnail (default in chat) */",
  "",
  ".PFX_card[data-variant='row'] {",
  "  padding: 6px;",
  "}",
  "",
  ".PFX_card[data-variant='row'] .PFX_card-frame {",
  "  flex-direction: row;",
  "  align-items: center;",
  "  gap: var(--PFX_s3);",
  "}",
  "",
  ".PFX_grid[data-density='list'] .PFX_grid-row + .PFX_grid-row .PFX_card[data-variant='row']::before {",
  "  content: '';",
  "  position: absolute;",
  "  left: 6px;",
  "  right: 6px;",
  "  top: -1px;",
  "  height: 1px;",
  "  background: var(--ui-stroke-quaternary);",
  "}",
  "",
  ".PFX_card[data-variant='row']:hover::before,",
  ".PFX_card[data-variant='row']:focus-within::before {",
  "  opacity: 0;",
  "}",
  "",
  ".PFX_card[data-variant='row'] .PFX_card-media {",
  "  width: clamp(112px, 24cqi, 176px);",
  "}",
  "",
  ".PFX_card[data-variant='row'] .PFX_card-body {",
  "  flex: 1 1 auto;",
  "  padding: 0;",
  "}",
  "",
  ".PFX_card[data-variant='row'] .PFX_card-actions {",
  "  position: static;",
  "  flex: none;",
  "  max-width: none;",
  "  transform: none;",
  "}",
  "",
  "/* ---- featured: the main piece of Home. Large 16:9 thumbnail; beside it, overline (why it is here),",
  "   level-1 title, description in up to 3 lines, ONE channel line and the actions with label. Narrow: stacks. */",
  "",
  ".PFX_card[data-variant='featured'] {",
  "  padding: var(--PFX_s3);",
  "  border-color: var(--ui-stroke-tertiary);",
  "  background: var(--ui-bg-quinary);",
  "}",
  "",
  ".PFX_card[data-variant='featured']:hover,",
  ".PFX_card[data-variant='featured']:focus-within {",
  "  transform: none;",
  "}",
  "",
  "/* Always a grid: narrow = 1 column; wide = 2 (below). DO NOT switch `display` inside `@container`: the",
  "   card body is itself a query container, and in Chromium (seen in the real app, 145) switching the",
  "   parent's `display` when crossing the threshold leaves the nested container's children without a box (title, description and",
  "   actions vanish until the tree is rebuilt). `test/css-container.test.ts` guards the rule. */",
  ".PFX_card[data-variant='featured'] .PFX_card-frame {",
  "  display: grid;",
  "  grid-template-columns: minmax(0, 1fr);",
  "  gap: var(--PFX_s4);",
  "}",
  "",
  ".PFX_card[data-variant='featured'] .PFX_thumb {",
  "  border-radius: calc(var(--PFX_r-card) - 2px);",
  "}",
  "",
  ".PFX_card[data-variant='featured'] .PFX_card-body {",
  "  gap: var(--PFX_s2);",
  "  padding: 0 var(--PFX_s1) var(--PFX_s1);",
  "}",
  "",
  ".PFX_card[data-variant='featured'] .PFX_card-title {",
  "  font-size: var(--PFX_fs-title);",
  "  line-height: var(--PFX_lh-title);",
  "  text-wrap: pretty;",
  "}",
  "",
  ".PFX_card[data-variant='featured'] .PFX_card-meta {",
  "  gap: 8px;",
  "  height: 20px;",
  "  margin-top: 2px;",
  "}",
  "",
  ".PFX_card[data-variant='featured'] .PFX_card-channel {",
  "  color: var(--ui-text-primary);",
  "}",
  "",
  "@container PFX_card (min-width: 620px) {",
  "  .PFX_card[data-variant='featured'] .PFX_card-frame {",
  "    grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);",
  "    gap: var(--PFX_s5);",
  "    align-items: center;",
  "  }",
  "",
  "  .PFX_card[data-variant='featured'] .PFX_card-body {",
  "    max-width: 52ch;",
  "    padding: var(--PFX_s2) var(--PFX_s4) var(--PFX_s2) 0;",
  "    gap: 10px;",
  "  }",
  "}",
  "",
  "@container PFX_card (min-width: 1100px) {",
  "  .PFX_card[data-variant='featured'] .PFX_card-frame {",
  "    grid-template-columns: minmax(0, 640px) minmax(0, 1fr);",
  "    gap: var(--PFX_s6);",
  "  }",
  "}",
  "",
  "@container PFX_card (max-width: 230px) {",
  "  .PFX_card-meta .PFX_avatar,",
  "  .PFX_quick-kbd {",
  "    display: none;",
  "  }",
  "}",
  "",
  "/* the hover bar never leaves its card: its six key hints need a card wider than ~310 px */",
  "@container PFX_card (max-width: 310px) {",
  "  .PFX_quick-kbd {",
  "    display: none;",
  "  }",
  "}",
  "",
  "/* the metadata line never overflows: with no room, the views go first */",
  "@container PFX_cardbody (max-width: 260px) {",
  "  .PFX_card-stat[data-kind='views'],",
  "  .PFX_card-sep[data-kind='views'] {",
  "    display: none;",
  "  }",
  "}",
  "",
  "@container PFX_card (max-width: 360px) {",
  "  .PFX_card[data-variant='row'] .PFX_card-actions {",
  "    display: none;",
  "  }",
  "}",
  "",
  "/* --------------------------------------------------------------- QuickActions */",
  "",
  ".PFX_quick {",
  "  display: inline-flex;",
  "  align-items: center;",
  "  gap: 2px;",
  "  padding: 2px;",
  "  border-radius: 7px;",
  "  background: var(--PFX_scrim);",
  "  box-shadow: inset 0 0 0 1px var(--ui-stroke-tertiary);",
  "  -webkit-backdrop-filter: blur(8px);",
  "  backdrop-filter: blur(8px);",
  "}",
  "",
  ".PFX_quick-btn {",
  "  gap: 5px;",
  "  height: 24px;",
  "  padding: 0 6px;",
  "  border-radius: 5px;",
  "  color: var(--ui-text-secondary);",
  "  font-weight: 450;",
  "}",
  "",
  ".PFX_quick-btn:hover,",
  ".PFX_quick-btn[aria-pressed='true'] {",
  "  color: var(--ui-text-primary);",
  "  background: var(--ui-control-hover-background);",
  "}",
  "",
  ".PFX_quick-kbd {",
  "  min-width: 16px;",
  "  height: 16px;",
  "  padding: 0 3px;",
  "  font-weight: 450;",
  "}",
  "",
  ".PFX_quick-label {",
  "  white-space: nowrap;",
  "}",
  "",
  ".PFX_card[data-variant='row'] .PFX_quick {",
  "  background: transparent;",
  "  box-shadow: none;",
  "  -webkit-backdrop-filter: none;",
  "  backdrop-filter: none;",
  "}",
  "",
  "/* with label (featured, or `showLabels`): calm bar, no veil; taller buttons */",
  ".PFX_quick[data-labels='true'] {",
  "  flex-wrap: wrap;",
  "  gap: var(--PFX_s1);",
  "  padding: 0;",
  "  background: transparent;",
  "  box-shadow: none;",
  "  -webkit-backdrop-filter: none;",
  "  backdrop-filter: none;",
  "}",
  "",
  ".PFX_quick[data-labels='true'] .PFX_quick-btn {",
  "  height: 28px;",
  "  padding: 0 10px 0 8px;",
  "  border-radius: var(--PFX_r-control);",
  "  box-shadow: inset 0 0 0 1px var(--ui-stroke-tertiary);",
  "  color: var(--ui-text-primary);",
  "  font-size: var(--PFX_fs-label);",
  "}",
  "",
  ".PFX_quick[data-labels='true'] .PFX_quick-btn:hover {",
  "  box-shadow: inset 0 0 0 1px var(--ui-stroke-secondary);",
  "}",
  "",
  ".PFX_quick[data-labels='true'] .PFX_quick-kbd {",
  "  margin-left: 2px;",
  "}",
  "",
  "/* Placeholder of a video archived by click: the card disappears (invisible and inert, only to hold the",
  '   geometry) and the space shows "Archived · Undo" until the list changes; the neighbor does not move up. */',
  ".PFX_card-gone {",
  "  position: relative;",
  "}",
  "",
  ".PFX_card-gone-ghost {",
  "  visibility: hidden;",
  "}",
  "",
  ".PFX_card-gone-note {",
  "  position: absolute;",
  "  inset: 0;",
  "  display: flex;",
  "  align-items: center;",
  "  justify-content: center;",
  "  gap: var(--PFX_s2);",
  "  padding: var(--PFX_s2);",
  "  border: 1px dashed var(--ui-stroke-tertiary);",
  "  border-radius: var(--PFX_r-card);",
  "  color: var(--ui-text-secondary);",
  "  animation: PFX_gone-in var(--PFX_dur-slow) var(--PFX_ease);",
  "}",
  "",
  "@keyframes PFX_gone-in {",
  "  from {",
  "    opacity: 0;",
  "  }",
  "}",
  "",
  "/* Grouped list (GET /feed?group=…): header per group (name, count of the loaded ones, collapse/expand),",
  "   stuck to the top of the scrolling area (the tab bar is outside it, so they do not fight) — each header only holds",
  "   inside its own group: the next one pushes the previous one. */",
  ".PFX_feed-groups {",
  "  display: flex;",
  "  flex-direction: column;",
  "  gap: var(--PFX_s4);",
  "  min-width: 0;",
  "}",
  "",
  ".PFX_feed-group {",
  "  display: flex;",
  "  flex-direction: column;",
  "  gap: var(--PFX_s2);",
  "  min-width: 0;",
  "}",
  "",
  ".PFX_feed-group-head {",
  "  position: sticky;",
  "  top: 0;",
  "  z-index: 6;",
  "  margin: 0 calc(-1 * var(--PFX_s1));",
  "  padding: 2px var(--PFX_s1);",
  "  background: var(--ui-editor-surface-background, var(--ui-bg-editor));",
  "}",
  "",
  ".PFX_feed-group-toggle {",
  "  display: flex;",
  "  align-items: center;",
  "  gap: var(--PFX_s2);",
  "  width: 100%;",
  "  min-width: 0;",
  "  min-height: 32px;",
  "  padding: 4px 6px;",
  "  border-radius: var(--PFX_r-control);",
  "  color: var(--ui-text-primary);",
  "  text-align: left;",
  "  transition: background-color var(--PFX_dur) var(--PFX_ease);",
  "}",
  "",
  ".PFX_feed-group-toggle:hover {",
  "  background: var(--ui-control-hover-background);",
  "}",
  "",
  ".PFX_feed-group-toggle:focus-visible {",
  "  outline: 2px solid var(--PFX_ring);",
  "  outline-offset: 1px;",
  "}",
  "",
  ".PFX_feed-group-caret {",
  "  flex: none;",
  "  color: var(--PFX_fg3);",
  "}",
  "",
  ".PFX_feed-group-lead {",
  "  display: inline-flex;",
  "  flex: none;",
  "  align-items: center;",
  "  color: var(--ui-text-secondary);",
  "}",
  "",
  ".PFX_feed-group-name {",
  "  min-width: 0;",
  "  overflow: hidden;",
  "  text-overflow: ellipsis;",
  "  white-space: nowrap;",
  "}",
  "",
  ".PFX_feed-group-count {",
  "  flex: none;",
  "  color: var(--PFX_fg3);",
  "  font-variant-numeric: tabular-nums;",
  "}",
  ""
].join("\n");

// desktop-src/styles/index.ts
var CSS_SOURCES = [tokens_default, layout_default, video_default, nav_default, channel_default, flows_default, misc_default];

// desktop-src/lib/style.ts
var CSS_TOKEN = "PFX_";
var CLASS_PREFIX = `${PLUGIN_ID.toLowerCase().replace(/[^a-z0-9-]/g, "-")}-`;
var STYLE_ATTR = `data-${CLASS_PREFIX}styles`;
function cx(...names) {
  const out = [];
  for (const n of names) {
    if (!n) continue;
    for (const token of n.split(/\s+/)) if (token) out.push(CLASS_PREFIX + token);
  }
  return out.join(" ");
}
function cssVar(name) {
  return `--${CLASS_PREFIX}${name}`;
}
function resolveCss(source) {
  return source.split(CSS_TOKEN).join(CLASS_PREFIX);
}
var resolved = null;
function cssText() {
  if (resolved === null) resolved = resolveCss(CSS_SOURCES.join("\n"));
  return resolved;
}
var tokenSeq = 0;
function mountStyles(doc = globalThis.document) {
  if (!doc?.head) return () => void 0;
  const found = [...doc.head.querySelectorAll(`style[${STYLE_ATTR}]`)];
  for (const extra of found.slice(1)) extra.remove();
  let el = found[0];
  if (!el) {
    el = doc.createElement("style");
    el.setAttribute(STYLE_ATTR, "");
    doc.head.appendChild(el);
  }
  const css = cssText();
  if (el.textContent !== css) el.textContent = css;
  const token = `${Date.now().toString(36)}-${++tokenSeq}`;
  el.setAttribute(STYLE_ATTR, token);
  let done = false;
  return () => {
    if (done) return;
    done = true;
    if (el.isConnected && el.getAttribute(STYLE_ATTR) === token) el.remove();
  };
}

// desktop-src/components/kit.tsx
import { Skeleton, useI18n } from "@hermes/plugin-sdk";
import { createContext, useContext } from "react";

// desktop-src/lib/format.ts
import { host } from "@hermes/plugin-sdk";
var VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
function isVideoId(value) {
  return typeof value === "string" && VIDEO_ID.test(value);
}
function youtubeWatchUrl(videoId) {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
}
function formatDuration(seconds) {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return "";
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor(s % 3600 / 60);
  const sec = s % 60;
  const mm = h ? String(m).padStart(2, "0") : String(m);
  return `${h ? `${h}:` : ""}${mm}:${String(sec).padStart(2, "0")}`;
}
var numberFormats = /* @__PURE__ */ new Map();
function numberFormat(locale, key, options) {
  const id = `${locale}|${key}`;
  let fmt = numberFormats.get(id);
  if (!fmt) {
    try {
      fmt = new Intl.NumberFormat(locale || "en", options);
    } catch {
      fmt = new Intl.NumberFormat("en", options);
    }
    numberFormats.set(id, fmt);
  }
  return fmt;
}
var COMPACT = {
  notation: "compact",
  compactDisplay: "short",
  maximumFractionDigits: 1,
  maximumSignificantDigits: 3,
  roundingPriority: "lessPrecision"
};
function formatCompact(value, locale) {
  if (value == null || !Number.isFinite(value)) return "";
  return numberFormat(locale, "compact", COMPACT).format(value);
}
function formatCount(value, locale) {
  if (!Number.isFinite(value)) return String(value);
  return numberFormat(locale, "count", {}).format(value);
}
var RELATIVE_UNITS = [
  ["year", 365 * 86400],
  ["month", 30 * 86400],
  ["week", 7 * 86400],
  ["day", 86400],
  ["hour", 3600],
  ["minute", 60]
];
function formatRelativeTime(tsSeconds, nowMs, locale) {
  if (tsSeconds == null || !Number.isFinite(tsSeconds)) return "";
  const diff = tsSeconds - nowMs / 1e3;
  const abs = Math.abs(diff);
  let fmt;
  try {
    fmt = new Intl.RelativeTimeFormat(locale || "en", { numeric: "auto", style: "short" });
  } catch {
    fmt = new Intl.RelativeTimeFormat("en", { numeric: "auto", style: "short" });
  }
  for (const [unit, size] of RELATIVE_UNITS) if (abs >= size) return fmt.format(Math.round(diff / size), unit);
  return fmt.format(0, "minute");
}
function openExternal(url) {
  const os = maybePluginContext()?.os;
  if (os?.openExternal) {
    void os.openExternal(url).then((ok) => {
      if (!ok) host.notify({ kind: "info", message: url });
    });
    return;
  }
  host.notify({ kind: "info", message: url });
}
var videoOpener = null;
function setVideoOpener(opener) {
  videoOpener = opener;
}
function openVideo(videoId, from = {}) {
  if (videoOpener?.(videoId, from)) return;
  openOnYouTube(videoId);
}
function openOnYouTube(videoId) {
  openExternal(youtubeWatchUrl(videoId));
}
function wantsYouTube(e) {
  return !!(e.metaKey || e.ctrlKey);
}

// desktop-src/components/kit.tsx
import { Fragment, jsx } from "react/jsx-runtime";
function withClass(base, extra) {
  return extra ? `${base} ${extra}` : base;
}
function vars(values) {
  const out = {};
  for (const [k, v] of Object.entries(values)) out[cssVar(k)] = v;
  return out;
}
function SkBar({ width = "72%", shape }) {
  return jsx(Skeleton, { className: cx("sk"), "data-shape": shape, style: shape ? void 0 : vars({ "sk-w": width }) });
}
function SkLines({ widths }) {
  return jsx(Fragment, { children: widths.map((w, i) => jsx("span", { className: cx("sk-line"), children: jsx(SkBar, { width: w }) }, i)) });
}
function useLocale() {
  try {
    const value = useI18n();
    return typeof value?.locale === "string" && value.locale ? value.locale : "en";
  } catch {
    return "en";
  }
}
function useUiLocale() {
  return useLocale().toLowerCase().startsWith("pt") ? "pt-BR" : "en";
}
function formatRelative(tsSeconds, nowMs, locale) {
  return formatRelativeTime(tsSeconds, nowMs, locale);
}
function formatNumber(value, locale) {
  return formatCount(value, locale);
}
function useFormatCount() {
  const locale = useLocale();
  return (value) => formatCount(value, locale);
}
var PersistentActionsContext = createContext(false);
var GridContext = createContext(false);
function useInGrid() {
  return useContext(GridContext);
}

// desktop-src/components/Page.tsx
import { jsx as jsx2, jsxs } from "react/jsx-runtime";
var FILL_BODY = { display: "flex", flexDirection: "column", overflow: "hidden" };
var FILL_INNER = { flex: "1 1 auto", minHeight: 0 };
function Page({ title, subtitle, actions, toolbar, banner, narrow, fill, children }) {
  return jsxs("div", { className: cx("page"), "data-part": "page", "data-narrow": narrow ? "true" : void 0, children: [
    title || actions ? jsxs("header", { className: cx("page-head"), "data-part": "page-head", children: [
      jsxs("div", { className: cx("page-titles"), children: [
        title ? jsx2("h1", { className: cx("page-title t-title truncate"), children: title }) : null,
        subtitle ? jsx2("p", { className: cx("page-sub t-body truncate"), children: subtitle }) : null
      ] }),
      actions ? jsx2("div", { className: cx("page-actions"), children: actions }) : null
    ] }) : null,
    toolbar ? jsx2("div", { className: cx("page-toolbar"), "data-part": "page-toolbar", children: toolbar }) : null,
    banner ? jsx2("div", { className: cx("page-banner"), "data-part": "page-banner", children: banner }) : null,
    jsx2("div", { className: cx("page-body"), "data-part": "page-body", style: fill ? FILL_BODY : void 0, children: jsx2("div", { className: cx("page-inner"), style: fill ? FILL_INNER : void 0, children }) })
  ] });
}
function Section({ title, count: count2, description, actions, children, id }) {
  const fmt = useFormatCount();
  const head = title || description || actions;
  return jsxs("section", { className: cx("section"), "data-part": "section", id, children: [
    head ? jsxs("div", { className: cx("section-head"), children: [
      jsxs("div", { className: cx("section-titles"), children: [
        title ? jsxs("h2", { className: cx("section-title t-head"), children: [
          jsx2("span", { className: cx("truncate"), children: title }),
          count2 != null ? jsx2("span", { className: cx("section-count t-label num"), children: fmt(count2) }) : null
        ] }) : null,
        description ? jsx2("p", { className: cx("section-desc t-body"), children: description }) : null
      ] }),
      actions ? jsx2("div", { className: cx("section-actions"), children: actions }) : null
    ] }) : null,
    children
  ] });
}
function Toolbar({ children, end }) {
  return jsxs("div", { className: cx("toolbar"), "data-part": "toolbar", children: [
    jsx2("div", { className: cx("toolbar-start"), children }),
    end ? jsx2("div", { className: cx("toolbar-end"), children: end }) : null
  ] });
}
var BANNER_ICON = { info: "info", warning: "warning", error: "error" };
function Banner({ tone = "info", title, children, action, onDismiss, icon, strong = false }) {
  const t = useT();
  const solid = strong && tone === "warning";
  return jsxs("div", { className: cx("banner t-body"), "data-part": "banner", "data-tone": tone, "data-strong": solid ? "true" : void 0, role: tone === "error" ? "alert" : "status", children: [
    jsx2("span", { className: cx("banner-icon"), "aria-hidden": "true", children: jsx2(Codicon, { name: icon ?? BANNER_ICON[tone], size: 15 }) }),
    jsxs("div", { className: cx("banner-text"), children: [
      title ? jsx2("strong", { className: cx("banner-title"), children: title }) : null,
      children
    ] }),
    action || onDismiss ? jsxs("div", { className: cx("banner-actions"), children: [
      action ? jsx2(Button, { variant: solid ? "default" : "ghost", size: solid ? "sm" : "xs", "data-part": "banner-action", title: action.title, onClick: action.onClick, children: action.label }) : null,
      onDismiss ? jsx2(Button, { variant: "ghost", size: "icon-xs", "data-part": "banner-dismiss", "aria-label": t("kit.banner.dismiss"), onClick: onDismiss, children: jsx2(Codicon, { name: "close", size: 14 }) }) : null
    ] }) : null
  ] });
}
function Stack({ children, direction = "column", gap = 2, align, justify, wrap }) {
  return jsx2(
    "div",
    {
      className: cx("stack"),
      "data-part": "stack",
      "data-direction": direction,
      "data-gap": gap,
      "data-align": align,
      "data-justify": justify,
      "data-wrap": wrap ? "true" : void 0,
      children
    }
  );
}

// desktop-src/components/DialogFrame.tsx
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@hermes/plugin-sdk";
import { useCallback as useCallback2, useLayoutEffect, useRef, useState } from "react";
import { jsx as jsx3, jsxs as jsxs2 } from "react/jsx-runtime";
function DialogFrame({ title, description, onClose, footer, children, className, size = "md", onEscapeKeyDown, onKeyDown }) {
  const bodyRef = useRef(null);
  const [overflow, setOverflow] = useState("none");
  const measure2 = useCallback2(() => {
    const el = bodyRef.current;
    if (!el) return;
    const top = el.scrollTop > 1;
    const bottom = el.scrollTop + el.clientHeight < el.scrollHeight - 1;
    setOverflow(top && bottom ? "both" : top ? "top" : bottom ? "bottom" : "none");
  }, []);
  useLayoutEffect(() => {
    measure2();
    const el = bodyRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure2);
    ro.observe(el);
    for (const child of el.children) ro.observe(child);
    return () => ro.disconnect();
  }, [measure2, children]);
  return jsx3(
    Dialog,
    {
      open: true,
      onOpenChange: (open) => {
        if (!open) onClose();
      },
      children: jsxs2(DialogContent, { className: withClass(cx("dialog"), className), "data-size": size, onKeyDown, ...onEscapeKeyDown ? { onEscapeKeyDown } : {}, children: [
        jsxs2(DialogHeader, { children: [
          jsx3(DialogTitle, { children: title }),
          description ? jsx3(DialogDescription, { children: description }) : null
        ] }),
        jsx3("div", { className: cx("dialog-scroll"), "data-part": "dialog-scroll", "data-overflow": overflow, children: jsx3("div", { className: cx("dialog-body"), "data-part": "dialog-body", ref: bodyRef, onScroll: measure2, children }) }),
        footer ? jsx3(DialogFooter, { children: footer }) : null
      ] })
    }
  );
}

// desktop-src/components/Grid.tsx
import { useEffect as useEffect2, useLayoutEffect as useLayoutEffect2, useRef as useRef3, useState as useState4 } from "react";

// desktop-src/components/ChannelAvatar.tsx
import { profileColor, profileColorSoft } from "@hermes/plugin-sdk";
import { useState as useState2 } from "react";

// desktop-src/lib/safe-url.ts
var PAGE_HOSTS = /* @__PURE__ */ new Set(["youtube.com", "www.youtube.com", "m.youtube.com"]);
var IMAGE_HOST_SUFFIXES = ["ggpht.com", "googleusercontent.com", "ytimg.com"];
function parse(url) {
  if (typeof url !== "string" || !url.trim()) return null;
  try {
    const u = new URL(url.trim());
    if (u.protocol !== "https:" || u.username || u.password || u.port && u.port !== "443") return null;
    return u;
  } catch {
    return null;
  }
}
function youtubeChannelPage(channelId) {
  return `https://www.youtube.com/channel/${encodeURIComponent(channelId)}`;
}
function safeChannelUrl(url, channelId) {
  const u = parse(url);
  if (!u || !PAGE_HOSTS.has(u.hostname.toLowerCase())) return youtubeChannelPage(channelId);
  return `https://www.youtube.com${u.pathname}${u.search}`;
}
function safeImageUrl(url) {
  const u = parse(url);
  if (!u) return null;
  const host32 = u.hostname.toLowerCase();
  return IMAGE_HOST_SUFFIXES.some((s) => host32 === s || host32.endsWith(`.${s}`)) ? u.href : null;
}

// desktop-src/components/ChannelAvatar.tsx
import { jsx as jsx4 } from "react/jsx-runtime";
function initialOf(title) {
  return (title.match(/[\p{L}\p{N}]/u)?.[0] ?? "?").toLocaleUpperCase();
}
function toneOf(title) {
  try {
    return profileColor(title.trim() || null) ?? "var(--ui-text-secondary)";
  } catch {
    return "var(--ui-text-secondary)";
  }
}
function softOf(tone) {
  try {
    return profileColorSoft(tone, 18);
  } catch {
    return "var(--ui-bg-tertiary)";
  }
}
function ChannelAvatar({ title, thumb: raw, size = 28, className }) {
  const thumb = safeImageUrl(raw);
  const [broken, setBroken] = useState2(null);
  const style = { width: size, height: size, minWidth: size };
  const classes = withClass(cx("avatar"), className);
  if (thumb && broken !== thumb) {
    return jsx4(
      "img",
      {
        src: thumb,
        alt: "",
        "data-part": "avatar",
        "data-avatar": true,
        loading: "lazy",
        decoding: "async",
        referrerPolicy: "no-referrer",
        onError: () => setBroken(thumb),
        style,
        className: classes
      }
    );
  }
  const tone = toneOf(title);
  return jsx4(
    "span",
    {
      "aria-hidden": "true",
      "data-part": "avatar",
      "data-fallback": "true",
      style: { ...style, fontSize: Math.max(9, Math.round(size * 0.44)), ...vars({ "avatar-tone": tone, "avatar-soft": softOf(tone) }) },
      className: withClass(cx("avatar avatar-fallback"), className),
      children: initialOf(title)
    }
  );
}
function ChannelAvatarSkeleton({ size = 28 }) {
  return jsx4("span", { "aria-hidden": "true", "data-part": "avatar", "data-skeleton": true, style: { width: size, height: size, minWidth: size }, className: cx("avatar"), children: jsx4(SkBar, { shape: "round" }) });
}

// desktop-src/components/misc.tsx
import { Codicon as Codicon2 } from "@hermes/plugin-sdk";
import { jsx as jsx5, jsxs as jsxs3 } from "react/jsx-runtime";
var WHY_ICON = {
  folder: "folder",
  tag: "tag",
  channel: "account",
  theme: "sparkle",
  hn: "flame",
  list: "list-unordered"
};
var TWO_LINES = {
  p: { whiteSpace: "normal", alignItems: "flex-start", minHeight: `calc(2 * var(${cssVar("lh-label")}))` },
  label: { whiteSpace: "normal", overflowWrap: "anywhere", display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 2 },
  icon: { marginTop: 2 }
};
function Why({ why, subject, lines }) {
  const t = useT();
  const two = lines === 2;
  const box = { className: cx("why t-label"), "data-part": "why", "data-lines": two ? "2" : void 0, style: two ? TWO_LINES.p : void 0 };
  if (!why) return jsx5("p", { ...box, "aria-hidden": "true" });
  const repeats = !!subject && why.via === "channel" && why.label.trim().toLocaleLowerCase() === subject.trim().toLocaleLowerCase();
  if (repeats && !why.detail) return jsx5("p", { ...box, "data-via": why.via, "aria-hidden": "true" });
  const label = repeats ? why.detail ?? "" : why.label;
  const detail = repeats ? null : why.detail;
  return jsxs3("p", { ...box, "data-via": why.via, children: [
    jsx5("span", { className: cx("sr"), children: t("kit.why.label") }),
    jsx5(Codicon2, { name: WHY_ICON[why.via] ?? "info", size: 12, className: cx("why-icon"), style: two ? TWO_LINES.icon : void 0 }),
    jsx5("span", { className: cx("why-label"), style: two ? TWO_LINES.label : void 0, children: label }),
    detail ? jsxs3("span", { className: cx("why-detail"), children: [
      "· ",
      detail
    ] }) : null
  ] });
}
function Count({ value, tone = "neutral", label }) {
  const locale = useLocale();
  return jsx5("span", { className: cx("count num"), "data-part": "count", "data-tone": tone, "aria-label": label, children: jsx5("span", { className: cx("count-value"), "data-part": "count-value", children: formatNumber(value, locale) }, value) });
}
function Stat({ label, value, hint }) {
  return jsxs3("div", { className: cx("stat"), "data-part": "stat", children: [
    jsx5("span", { className: cx("stat-label t-label"), children: label }),
    jsx5("span", { className: cx("stat-value t-title"), children: typeof value === "number" ? jsx5(Count, { value }) : value }),
    hint ? jsx5("span", { className: cx("stat-hint t-label"), children: hint }) : null
  ] });
}
function StatSkeleton() {
  return jsxs3("div", { className: cx("stat"), "data-part": "stat", "data-skeleton": true, "aria-hidden": "true", children: [
    jsx5("span", { className: cx("stat-label t-label"), children: jsx5(SkLines, { widths: ["48px"] }) }),
    jsx5("span", { className: cx("stat-value t-title"), children: jsx5(SkLines, { widths: ["36px"] }) })
  ] });
}
function Dot({ tone = "neutral", label }) {
  return jsx5(
    "span",
    {
      className: cx("dot"),
      "data-part": "dot",
      "data-tone": tone,
      role: label ? "img" : void 0,
      "aria-label": label,
      "aria-hidden": label ? void 0 : true
    }
  );
}

// desktop-src/components/Thumb.tsx
import { Badge, Codicon as Codicon3 } from "@hermes/plugin-sdk";
import { useEffect, useRef as useRef2, useState as useState3 } from "react";

// desktop-src/lib/extras.ts
import { atom as atom2, useValue as useValue2 } from "@hermes/plugin-sdk";
var $extras = atom2(null);
onShellReset(() => {
  $extras.set(null);
});
function setExtras(next) {
  $extras.set(next);
}
function useExtras() {
  return useValue2($extras);
}
var EXTRAS_REFRESH_MS = 6e4;
function thumbnailUrl(videoId, extras, size = "mq") {
  const id = encodeURIComponent(videoId);
  if (extras?.honest_thumbnails) return `https://i.ytimg.com/vi/${id}/hq2.jpg`;
  return `https://i.ytimg.com/vi/${id}/${size}default.jpg`;
}

// desktop-src/components/Thumb.tsx
import { jsx as jsx6, jsxs as jsxs4 } from "react/jsx-runtime";
var MARK_BADGES = { live: "live", premiere: "premiere", upcoming: "premiere" };
var MARK_ICON = {
  video: "device-camera-video",
  short: "device-mobile",
  live: "broadcast",
  premiere: "calendar"
};
var MARK_KEY = {
  video: "video.kind.video",
  short: "video.short",
  live: "video.live",
  premiere: "video.premiere"
};
function videoMarkKind(isShort, badges) {
  for (const b of badges ?? []) if (MARK_BADGES[b]) return MARK_BADGES[b];
  return isShort === true ? "short" : isShort === false ? "video" : "unknown";
}
function hasVideoMark(durationS, isShort, badges) {
  return videoMarkKind(isShort, badges) !== "unknown" || !!formatDuration(durationS);
}
function spokenDuration(seconds, t, locale) {
  if (!formatDuration(seconds)) return "";
  const s = Math.floor(seconds);
  const parts2 = [
    ["video.duration.h", Math.floor(s / 3600)],
    ["video.duration.m", Math.floor(s % 3600 / 60)],
    ["video.duration.s", s % 60]
  ];
  const out = parts2.filter(([, n]) => n > 0).map(([key, n]) => t(key, { count: formatNumber(n, locale) }));
  return out.length ? out.join(" ") : t("video.duration.s", { count: formatNumber(0, locale) });
}
function VideoMark({ durationS, isShort, badges, placement = "thumb" }) {
  const t = useT();
  const locale = useLocale();
  const kind = videoMarkKind(isShort, badges);
  const duration = formatDuration(durationS);
  if (kind === "unknown" && !duration) return null;
  const name = kind === "unknown" ? "" : t(MARK_KEY[kind]);
  const label = [name, spokenDuration(durationS, t, locale)].filter(Boolean).join(" · ");
  return jsxs4(
    "span",
    {
      className: cx(placement === "thumb" ? "thumb-pill thumb-mark" : "card-mark"),
      "data-part": "thumb-mark",
      "data-kind": kind,
      "data-placement": placement,
      role: "img",
      "aria-label": label,
      title: label,
      children: [
        kind !== "unknown" ? jsx6(Codicon3, { name: MARK_ICON[kind], size: 12, className: cx("mark-icon") }) : null,
        kind !== "unknown" && kind !== "video" ? jsx6("span", { className: cx("mark-kind"), children: name }) : null,
        duration ? jsx6("span", { className: cx("mark-duration"), "data-part": "thumb-duration", children: duration }) : null
      ]
    }
  );
}
var BADGE_ICON = { hn: "flame" };
var BADGE_KEY = { hn: "video.badge.hn" };
function fallbackFor(primary, videoId) {
  const id = encodeURIComponent(videoId);
  return primary.includes("/mqdefault.jpg") ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
}
function Thumb({ videoId, title, durationS, progress, watched, isNew, isShort, badges, src, size = "mq", mark: mark2 = true, children }) {
  const t = useT();
  const extras = useExtras();
  const primary = src ?? thumbnailUrl(videoId, extras, size);
  const candidates = [primary, fallbackFor(primary, videoId)];
  const [state, setState2] = useState3({ primary, attempt: 0, loaded: false });
  const current2 = state.primary === primary ? state : { primary, attempt: 0, loaded: false };
  const imgRef = useRef2(null);
  const url = candidates[current2.attempt];
  useEffect(() => {
    const img = imgRef.current;
    if (img?.complete && img.naturalWidth > 0) setState2({ primary, attempt: current2.attempt, loaded: true });
  }, [url, primary, current2.attempt]);
  const shownBadges = badges?.filter((b) => !MARK_BADGES[b]) ?? [];
  const pct = progress != null && progress > 0 ? Math.round(Math.min(1, progress) * 100) : null;
  return jsxs4(
    "div",
    {
      className: cx("thumb"),
      "data-part": "thumb",
      "data-watched": watched ? "true" : void 0,
      "data-has-progress": pct != null ? "true" : void 0,
      children: [
        url ? jsx6(
          "img",
          {
            ref: imgRef,
            "data-thumb": true,
            className: cx("thumb-img"),
            src: url,
            alt: "",
            loading: "lazy",
            decoding: "async",
            referrerPolicy: "no-referrer",
            "data-loaded": current2.loaded ? "true" : "false",
            onLoad: () => setState2({ primary, attempt: current2.attempt, loaded: true }),
            onError: () => setState2({ primary, attempt: current2.attempt + 1, loaded: false })
          },
          url
        ) : jsx6("div", { className: cx("thumb-fallback"), "data-part": "thumb-fallback", role: "img", "aria-label": title || t("kit.thumb.unavailable"), children: jsx6(Codicon3, { name: "play", size: 22 }) }),
        watched ? jsx6("div", { className: cx("thumb-veil"), "data-part": "thumb-veil", children: jsxs4("span", { className: cx("thumb-pill"), children: [
          jsx6(Codicon3, { name: "check", size: 11 }),
          t("kit.thumb.watched")
        ] }) }) : null,
        isNew ? jsx6("span", { className: cx("thumb-new"), "data-part": "thumb-new", role: "img", "aria-label": t("kit.thumb.new") }) : null,
        mark2 ? jsx6(VideoMark, { durationS, isShort, badges }) : null,
        shownBadges.length ? jsx6("span", { className: cx("thumb-badges"), "data-part": "thumb-badges", children: shownBadges.map((b) => jsxs4(Badge, { size: "xs", variant: "muted", className: cx("thumb-pill"), "data-badge": b, children: [
          BADGE_ICON[b] ? jsx6(Codicon3, { name: BADGE_ICON[b], size: 11 }) : null,
          BADGE_KEY[b] ? t(BADGE_KEY[b]) : b
        ] }, b)) }) : null,
        pct != null ? jsx6(
          "div",
          {
            className: cx("thumb-progress"),
            "data-part": "thumb-progress",
            role: "progressbar",
            "aria-valuemin": 0,
            "aria-valuemax": 100,
            "aria-valuenow": pct,
            "aria-label": t("kit.thumb.progress", { percent: pct }),
            children: jsx6("span", { className: cx("thumb-progress-fill"), style: vars({ progress: `${pct}%` }) })
          }
        ) : null,
        children
      ]
    }
  );
}
function ThumbSkeleton() {
  return jsx6("div", { className: cx("thumb"), "data-part": "thumb", "data-skeleton": true, "aria-hidden": "true", children: jsx6(SkBar, { shape: "block" }) });
}

// desktop-src/components/VideoCard.tsx
import { Fragment as Fragment2, jsx as jsx7, jsxs as jsxs5 } from "react/jsx-runtime";
function VideoCard({ item, variant, layout, actions, onOpen, progress, now, whyLines, className }) {
  const t = useT();
  const locale = useLocale();
  const inGrid = useInGrid();
  const kind = variant ?? (layout === "row" ? "row" : "grid");
  const featured = kind === "featured";
  const row = kind === "row";
  const { video, channel, why, badges, is_new } = item;
  const metaMark = row && hasVideoMark(video.duration_s, video.is_short, badges);
  const channelTitle = channel?.title ?? video.channel_title ?? "";
  const open = () => onOpen ? onOpen(video.id) : openVideo(video.id, { item: item.state !== void 0 ? item : null });
  const when = formatRelative(video.published_at, now ?? Date.now(), locale);
  const actionsBox = actions ? jsx7("div", { className: cx("card-actions"), "data-part": "actions", "data-persistent": featured ? "true" : void 0, children: featured ? jsx7(PersistentActionsContext.Provider, { value: true, children: actions }) : actions }) : null;
  return jsx7(
    "article",
    {
      className: withClass(cx("card"), className),
      "data-part": "card",
      "data-variant": kind,
      "data-video": video.id,
      "data-new": is_new ? "true" : "false",
      "data-state": item.state ?? void 0,
      children: jsxs5("div", { className: cx("card-frame"), children: [
        jsxs5("div", { className: cx("card-media"), "data-part": "media", children: [
          jsx7(
            Thumb,
            {
              videoId: video.id,
              title: video.title,
              durationS: video.duration_s,
              progress,
              watched: item.state === "watched",
              isNew: is_new,
              isShort: video.is_short,
              badges,
              size: featured ? "hq" : "mq",
              mark: !row
            }
          ),
          kind === "grid" || kind === "compact" ? actionsBox : null
        ] }),
        jsxs5("div", { className: cx("card-body"), "data-part": "body", children: [
          jsx7(Why, { why, subject: channelTitle, lines: whyLines }),
          jsx7("h3", { className: cx("card-title", featured ? "t-title" : "t-head"), "data-part": "title", children: jsx7(
            "a",
            {
              href: youtubeWatchUrl(video.id),
              className: cx("bare card-open"),
              "data-open-video": true,
              onClick: (e) => {
                e.preventDefault();
                if (wantsYouTube(e)) openOnYouTube(video.id);
                else open();
              },
              onAuxClick: (e) => {
                e.preventDefault();
                if (e.button === 1) openOnYouTube(video.id);
              },
              tabIndex: inGrid ? -1 : void 0,
              children: video.title
            }
          ) }),
          featured && video.description ? jsx7("p", { className: cx("card-excerpt t-body"), "data-part": "excerpt", children: video.description }) : null,
          jsxs5("div", { className: cx("card-meta t-label"), "data-part": "meta", children: [
            jsx7(ChannelAvatar, { title: channelTitle, thumb: channel?.thumb, size: featured ? 20 : 16 }),
            jsx7("span", { className: cx("card-channel"), children: channelTitle }),
            video.views != null ? jsxs5(Fragment2, { children: [
              jsx7("span", { className: cx("card-sep"), "data-kind": "views", "aria-hidden": "true", children: "·" }),
              jsx7("span", { className: cx("card-stat"), "data-kind": "views", children: t("video.views", { count: formatCompact(video.views, locale) }) })
            ] }) : null,
            when ? jsxs5(Fragment2, { children: [
              jsx7("span", { className: cx("card-sep"), "aria-hidden": "true", children: "·" }),
              jsx7("span", { className: cx("card-stat"), "data-kind": "time", children: jsx7("time", { dateTime: video.published_at ? new Date(video.published_at * 1e3).toISOString() : void 0, children: when }) })
            ] }) : null,
            metaMark ? jsxs5(Fragment2, { children: [
              jsx7("span", { className: cx("card-sep"), "data-kind": "mark", "aria-hidden": "true", children: "·" }),
              jsx7(VideoMark, { durationS: video.duration_s, isShort: video.is_short, badges, placement: "meta" })
            ] }) : null
          ] }),
          featured ? actionsBox : null
        ] }),
        kind === "row" ? actionsBox : null
      ] })
    }
  );
}
function VideoCardSkeleton({ variant = "grid", actions = false }) {
  const featured = variant === "featured";
  return jsx7("article", { className: cx("card"), "data-part": "card", "data-variant": variant, "data-skeleton": true, "aria-busy": "true", children: jsxs5("div", { className: cx("card-frame"), "aria-hidden": "true", children: [
    jsx7("div", { className: cx("card-media"), "data-part": "media", children: jsx7(ThumbSkeleton, {}) }),
    jsxs5("div", { className: cx("card-body"), "data-part": "body", children: [
      jsx7("div", { className: cx("why t-label"), "data-part": "why", children: jsx7(SkBar, { width: "38%" }) }),
      jsx7("div", { className: cx("card-title", featured ? "t-title" : "t-head"), "data-part": "title", "data-skeleton": true, children: jsx7(SkLines, { widths: variant === "row" ? ["78%"] : ["94%", "58%"] }) }),
      featured ? jsx7("div", { className: cx("card-excerpt t-body"), "data-part": "excerpt", "data-skeleton": true, children: jsx7(SkLines, { widths: ["100%", "82%"] }) }) : null,
      jsxs5("div", { className: cx("card-meta t-label"), "data-part": "meta", children: [
        jsx7(ChannelAvatarSkeleton, { size: featured ? 20 : 16 }),
        jsx7(SkBar, { width: "46%" })
      ] }),
      featured && actions ? jsx7("div", { className: cx("card-actions"), "data-part": "actions", "data-persistent": "true", children: jsx7("span", { className: cx("card-actions-sk"), children: jsx7(SkBar, { shape: "block" }) }) }) : null
    ] })
  ] }) });
}

// desktop-src/components/Grid.tsx
import { Fragment as Fragment3, jsx as jsx8 } from "react/jsx-runtime";
var DENSITIES = ["comfortable", "compact", "list"];
var GRID_SHORTCUTS = { w: "watched", l: "later", e: "archive" };
function cardVariantFor(density) {
  return density === "list" ? "row" : density === "compact" ? "compact" : "grid";
}
function measureColumns(root) {
  const rows = root ? [...root.querySelectorAll(':scope > [role="row"]')] : [];
  if (!rows.length) return 1;
  const first = rows[0].getBoundingClientRect();
  if (first.width === 0 && first.height === 0) return 1;
  let n = 0;
  for (const r of rows) {
    if (Math.abs(r.getBoundingClientRect().top - first.top) > 2) break;
    n++;
  }
  return Math.max(1, n);
}
function isTextField(el) {
  return el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
}
function Grid(props) {
  const {
    items,
    getKey,
    renderItem,
    label,
    density = "comfortable",
    columns,
    onOpen,
    onAction,
    onSearch,
    shortcuts = GRID_SHORTCUTS,
    loading: loading3,
    skeletonCount,
    empty
  } = props;
  const ref = useRef3(null);
  const [activeKey, setActiveKey] = useState4(null);
  const lastIndex = useRef3(0);
  const keys = items.map((it, i) => getKey(it, i));
  let activeIndex = activeKey === null ? -1 : keys.indexOf(activeKey);
  if (activeIndex < 0) activeIndex = Math.max(0, Math.min(lastIndex.current, items.length - 1));
  useEffect2(() => {
    lastIndex.current = activeIndex;
  });
  const hadFocus = useRef3(false);
  useEffect2(() => {
    if (!hadFocus.current) return;
    const root = ref.current;
    if (root && !root.contains(document.activeElement)) root.querySelector(`[data-index="${activeIndex}"]`)?.focus();
  }, [items.length, activeIndex]);
  if (loading3) return jsx8(GridSkeleton, { density, count: skeletonCount, label });
  if (!items.length) return jsx8(Fragment3, { children: empty ?? null });
  const focusIndex = (i) => {
    const n = Math.max(0, Math.min(items.length - 1, i));
    setActiveKey(keys[n]);
    const el = ref.current?.querySelector(`[data-index="${n}"]`);
    el?.focus();
    el?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  };
  const onKeyDown = (e) => {
    const target = e.target;
    const cell = target.closest('[role="gridcell"]');
    if (!cell || !ref.current?.contains(cell) || isTextField(target)) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const idx = Number(cell.getAttribute("data-index"));
    const cols = columns ?? measureColumns(ref.current);
    const onCell = target === cell;
    switch (e.key) {
      case "ArrowRight":
      case "j":
        focusIndex(idx + 1);
        break;
      case "ArrowLeft":
      case "k":
        focusIndex(idx - 1);
        break;
      case "ArrowDown":
        if (idx + cols < items.length) focusIndex(idx + cols);
        break;
      case "ArrowUp":
        if (idx - cols >= 0) focusIndex(idx - cols);
        break;
      case "Home":
        focusIndex(0);
        break;
      case "End":
        focusIndex(items.length - 1);
        break;
      case "Enter":
        if (!onCell) return;
        onOpen?.(items[idx], idx);
        break;
      case "/":
        if (!onSearch) return;
        onSearch();
        break;
      default: {
        const action = shortcuts[e.key];
        if (!action || !onAction) return;
        onAction(action, items[idx], idx);
      }
    }
    e.preventDefault();
    e.stopPropagation();
  };
  const onFocus = (e) => {
    hadFocus.current = true;
    const cell = e.target.closest('[role="gridcell"]');
    const key = cell?.getAttribute("data-key");
    if (key != null && key !== activeKey) setActiveKey(key);
  };
  return jsx8(GridContext.Provider, { value: true, children: jsx8(
    "div",
    {
      ref,
      role: "grid",
      "aria-label": label,
      "aria-rowcount": items.length,
      className: cx("grid"),
      "data-part": "grid",
      "data-density": density,
      onKeyDown,
      onFocus,
      onBlur: (e) => {
        if (!ref.current?.contains(e.relatedTarget)) hadFocus.current = false;
      },
      children: items.map((item, i) => jsx8("div", { role: "row", "aria-rowindex": i + 1, className: cx("grid-row"), style: vars({ i }), children: jsx8(
        "div",
        {
          role: "gridcell",
          className: cx("grid-cell"),
          tabIndex: i === activeIndex ? 0 : -1,
          "data-index": i,
          "data-key": keys[i],
          children: renderItem(item, { index: i, active: i === activeIndex })
        }
      ) }, keys[i]))
    }
  ) });
}
function resolvedColumns(el) {
  if (!el || typeof getComputedStyle !== "function") return null;
  const tracks = getComputedStyle(el).gridTemplateColumns;
  if (!tracks || tracks === "none") return null;
  const n = tracks.trim().split(/\s+/).filter((t) => /px$/.test(t)).length;
  return n > 0 ? n : null;
}
function GridSkeleton({ density = "comfortable", count: count2 = 8, rows, columns, label }) {
  const variant = cardVariantFor(density);
  const ref = useRef3(null);
  const [measured, setMeasured] = useState4(null);
  useLayoutEffect2(() => {
    if (columns != null) return;
    const read2 = () => setMeasured(resolvedColumns(ref.current));
    read2();
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(read2);
    ro.observe(el);
    return () => ro.disconnect();
  }, [columns, density]);
  const cols = density === "list" ? 1 : Math.max(1, columns ?? measured ?? 1);
  const total = rows != null ? Math.max(1, rows) * cols : Math.ceil(Math.max(1, count2) / cols) * cols;
  return jsx8("div", { ref, className: cx("grid"), "data-part": "grid", "data-density": density, "aria-busy": "true", "aria-label": label, children: Array.from({ length: total }, (_, i) => jsx8("div", { className: cx("grid-row"), style: vars({ i }), children: jsx8(VideoCardSkeleton, { variant }) }, i)) });
}

// desktop-src/components/QuickActions.tsx
import { Button as Button2, Codicon as Codicon4, Kbd, Tip } from "@hermes/plugin-sdk";
import { useContext as useContext2 } from "react";
import { jsx as jsx9, jsxs as jsxs6 } from "react/jsx-runtime";
var TIP_DELAY_MS = 150;
function tipText(name, shortcut) {
  return shortcut ? `${name} · ${shortcut.toUpperCase()}` : name;
}
function QuickActions({ actions, label, showLabels }) {
  const t = useT();
  const inGrid = useInGrid();
  const persistent = useContext2(PersistentActionsContext);
  const labels = showLabels ?? persistent;
  return jsx9("div", { className: cx("quick"), role: "group", "aria-label": label ?? t("kit.actions.label"), "data-part": "quick", "data-labels": labels ? "true" : void 0, children: actions.map((a) => {
    const name = a.hint ?? a.label;
    const btn = jsxs6(
      Button2,
      {
        variant: "ghost",
        size: "xs",
        className: cx("quick-btn"),
        "data-action": a.id,
        "aria-label": a.shortcut ? t("kit.shortcut_label", { label: name, key: a.shortcut }) : name,
        "aria-pressed": a.pressed === void 0 ? void 0 : a.pressed,
        tabIndex: inGrid ? -1 : void 0,
        onClick: (e) => {
          e.stopPropagation();
          a.onSelect();
        },
        children: [
          jsx9(Codicon4, { name: a.icon, size: 14 }),
          labels ? jsx9("span", { className: cx("quick-label"), "data-part": "quick-label", children: a.label }) : null,
          a.shortcut ? jsx9(Kbd, { size: "sm", className: cx("quick-kbd"), children: a.shortcut }) : null
        ]
      },
      a.id
    );
    return labels ? btn : jsx9(Tip, { label: tipText(name, a.shortcut), delayDuration: TIP_DELAY_MS, side: "top", children: btn }, a.id);
  }) });
}
function useStandardQuickActions(h) {
  const t = useT();
  const out = [];
  if (h.watched) {
    const on = h.state === "watched";
    out.push({ id: "watched", label: t("kit.actions.watched"), hint: t(on ? "kit.actions.watched_undo" : "kit.actions.watched_do"), icon: "eye", shortcut: "w", onSelect: h.watched, pressed: on });
  }
  if (h.later) {
    const on = h.state === "later";
    out.push({ id: "later", label: t("kit.actions.later"), hint: t(on ? "kit.actions.later_undo" : "kit.actions.later_do"), icon: "clock", shortcut: "l", onSelect: h.later, pressed: on });
  }
  if (h.archive) out.push({ id: "archive", label: t("kit.actions.archive"), hint: t("kit.actions.archive_do"), icon: "archive", shortcut: "e", onSelect: h.archive });
  return out;
}

// desktop-src/components/nav.tsx
import {
  Button as Button3,
  Codicon as Codicon5,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  SearchField,
  SegmentedControl,
  Tabs,
  TabsList,
  TabsTrigger,
  Tip as Tip2
} from "@hermes/plugin-sdk";
import {
  useCallback as useCallback3,
  useEffect as useEffect3,
  useLayoutEffect as useLayoutEffect3,
  useRef as useRef4,
  useState as useState5
} from "react";
import { jsx as jsx10, jsxs as jsxs7 } from "react/jsx-runtime";
var TAB_INK_INSET = 10;
var DRAG_EDGE_PX = 32;
var DRAG_SCROLL_STEP = 16;
var TAB_DRAG_TYPE = `application/x-${CLASS_PREFIX}tab`;
function reorderIds(ids, from, to, side) {
  const rest = ids.filter((id) => id !== from);
  const at = rest.indexOf(to);
  if (at < 0 || !ids.includes(from)) return [...ids];
  rest.splice(side === "after" ? at + 1 : at, 0, from);
  return rest;
}
function TabBar({ tabs, value, onChange, onAdd, addLabel, label, addSlot, onReorder, reorderable, menu, menuLabel, defaultMenuTab }) {
  const t = useT();
  const fmt = useFormatCount();
  const scrollRef = useRef4(null);
  const [overflow, setOverflow] = useState5("none");
  const [menuTab, setMenuTab] = useState5(defaultMenuTab ?? null);
  const dragId = useRef4(null);
  const [dragging, setDragging] = useState5(null);
  const [over, setOver] = useState5(null);
  const refocus = useRef4(null);
  const canMove = (id) => !!onReorder && (reorderable ? reorderable(id) : true);
  const movable = tabs.filter((x) => canMove(x.id)).map((x) => x.id);
  useLayoutEffect3(() => {
    const id = refocus.current;
    if (!id) return;
    refocus.current = null;
    const el = [...scrollRef.current?.querySelectorAll("[data-tab-id]") ?? []].find((n) => n.getAttribute("data-tab-id") === id);
    if (el && document.activeElement !== el) el.focus();
  }, [tabs]);
  const endDrag = () => {
    dragId.current = null;
    setDragging(null);
    setOver(null);
  };
  const sideFor = (target) => {
    const from = dragId.current;
    if (!from || from === target || !canMove(target)) return null;
    return movable.indexOf(from) < movable.indexOf(target) ? "after" : "before";
  };
  const dragProps = (id) => onReorder ? {
    draggable: canMove(id),
    onDragStart: (e) => {
      if (!canMove(id)) {
        e.preventDefault();
        return;
      }
      dragId.current = id;
      setDragging(id);
      setMenuTab(null);
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData(TAB_DRAG_TYPE, id);
      }
    },
    onDragEnter: (e) => {
      if (sideFor(id)) e.preventDefault();
    },
    onDragOver: (e) => {
      const side = sideFor(id);
      if (!side) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
      setOver((o) => o && o.id === id && o.side === side ? o : { id, side });
    },
    onDrop: (e) => {
      const side = sideFor(id);
      const from = dragId.current;
      if (side && from) {
        e.preventDefault();
        const next = reorderIds(movable, from, id, side);
        if (next.join("\n") !== movable.join("\n")) onReorder(next);
      }
      endDrag();
    },
    onDragEnd: endDrag
  } : {};
  const onScrollDragOver = (e) => {
    const el = scrollRef.current;
    if (!dragId.current || !el) return;
    const r = el.getBoundingClientRect();
    if (e.clientX > r.right - DRAG_EDGE_PX) el.scrollLeft = Math.min(el.scrollWidth - el.clientWidth, el.scrollLeft + DRAG_SCROLL_STEP);
    else if (e.clientX < r.left + DRAG_EDGE_PX) el.scrollLeft = Math.max(0, el.scrollLeft - DRAG_SCROLL_STEP);
  };
  const moveBy2 = (id, delta) => {
    const i = movable.indexOf(id);
    const j = i + delta;
    if (!onReorder || i < 0 || j < 0 || j >= movable.length) return;
    const next = [...movable];
    next.splice(i, 1);
    next.splice(j, 0, id);
    refocus.current = id;
    onReorder(next);
  };
  const onTabKeyDown = (id) => (e) => {
    if (e.altKey && e.shiftKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      if (!canMove(id)) return;
      e.preventDefault();
      moveBy2(id, e.key === "ArrowLeft" ? -1 : 1);
    } else if (e.key === "ContextMenu" || e.key === "F10" && e.shiftKey) {
      if (!menu?.(id)?.length) return;
      e.preventDefault();
      setMenuTab(id);
    }
  };
  const onTabContextMenu = (id) => (e) => {
    if (!menu) return;
    e.preventDefault();
    setMenuTab(menu(id)?.length ? id : null);
  };
  const measure2 = useCallback3(() => {
    const el = scrollRef.current;
    if (!el) return;
    const start = el.scrollLeft > 1;
    const end = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setOverflow(start && end ? "both" : start ? "start" : end ? "end" : "none");
  }, []);
  useEffect3(() => {
    measure2();
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure2);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure2, tabs.length]);
  useEffect3(() => {
    const tabs2 = scrollRef.current?.querySelectorAll("[data-tab-id]") ?? [];
    const active = [...tabs2].find((el) => el.getAttribute("data-tab-id") === value);
    active?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [value]);
  const [ink, setInk] = useState5(null);
  const placeInk = useCallback3(() => {
    const box = scrollRef.current;
    const el = box ? [...box.querySelectorAll("[data-tab-id]")].find((n) => n.getAttribute("data-tab-id") === value) : null;
    if (!box || !el) return setInk(null);
    const a = el.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    if (a.width === 0) return setInk(null);
    const x = Math.round(a.left - b.left + box.scrollLeft + TAB_INK_INSET);
    const w = Math.max(0, Math.round(a.width - 2 * TAB_INK_INSET));
    setInk((prev) => prev && prev.x === x && prev.w === w ? prev : { x, w, moved: prev != null });
  }, [value]);
  useLayoutEffect3(() => {
    placeInk();
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(placeInk);
    ro.observe(el);
    return () => ro.disconnect();
  }, [placeInk, tabs]);
  const select = (id) => {
    if (id !== value) onChange(id);
  };
  return jsxs7("div", { className: cx("tabbar"), "data-part": "tabbar", "data-overflow": overflow, "data-ink": ink ? "true" : void 0, children: [
    jsx10(Tabs, { value, onValueChange: select, className: cx("tabbar-root"), children: jsxs7("div", { className: cx("tabbar-scroll"), "data-part": "tabbar-scroll", ref: scrollRef, onScroll: measure2, onDragOver: onScrollDragOver, children: [
      jsx10(
        "span",
        {
          className: cx("tab-ink"),
          "data-part": "tab-ink",
          "data-moved": ink?.moved ? "true" : void 0,
          "aria-hidden": "true",
          style: ink ? vars({ "ink-x": `${ink.x}px`, "ink-w": `${ink.w}px` }) : void 0
        }
      ),
      jsx10(TabsList, { "aria-label": label ?? t("kit.tabs.label"), className: cx("tabbar-list"), children: tabs.map((tab) => {
        const entries = menu?.(tab.id) ?? null;
        const hasMenu = !!entries?.length;
        const open = hasMenu && menuTab === tab.id;
        const active = tab.id === value;
        const moreLabel = menuLabel ? menuLabel(tab.label) : t("kit.tabs.menu", { name: tab.label });
        const anchor = hasMenu && active ? jsx10(Tip2, { label: moreLabel, delayDuration: TIP_DELAY_MS, side: "top", children: jsx10(DropdownMenuTrigger, { asChild: true, children: jsx10(Button3, { variant: "ghost", size: "icon-xs", className: cx("tab-more"), "data-part": "tab-more", tabIndex: -1, "aria-label": moreLabel, children: jsx10(Codicon5, { name: "ellipsis", size: 14 }) }) }) }) : open ? jsx10(DropdownMenuTrigger, { asChild: true, children: jsx10("span", { className: cx("tab-menu-anchor"), "aria-hidden": "true" }) }) : null;
        return jsxs7(
          "span",
          {
            className: cx("tab-cell"),
            "data-tab-cell": tab.id,
            "data-drop": over?.id === tab.id ? over.side : void 0,
            "data-dragging": dragging === tab.id ? "true" : void 0,
            children: [
              jsxs7(
                TabsTrigger,
                {
                  value: tab.id,
                  className: cx("tab"),
                  "data-tab-id": tab.id,
                  onClick: () => select(tab.id),
                  onKeyDown: onTabKeyDown(tab.id),
                  onContextMenu: onTabContextMenu(tab.id),
                  ...dragProps(tab.id),
                  children: [
                    tab.icon ? jsx10(Codicon5, { name: tab.icon, size: 14, className: cx("tab-icon") }) : null,
                    jsx10("span", { children: tab.label }),
                    tab.count ? jsx10("span", { className: cx("tab-count"), "data-part": "tab-count", "aria-label": t("kit.tabs.new_count", { count: fmt(tab.count) }), children: fmt(tab.count) }) : null
                  ]
                }
              ),
              anchor ? jsxs7(DropdownMenu, { open, onOpenChange: (o) => setMenuTab(o ? tab.id : null), children: [
                anchor,
                jsx10(DropdownMenuContent, { align: "start", children: open && entries ? entries.flatMap((entry, i) => [
                  entry.destructive && i > 0 ? jsx10(DropdownMenuSeparator, {}, `sep-${entry.id}`) : null,
                  jsxs7(
                    DropdownMenuItem,
                    {
                      "data-menu": entry.id,
                      disabled: entry.disabled,
                      variant: entry.destructive ? "destructive" : void 0,
                      onSelect: () => {
                        setMenuTab(null);
                        if (!entry.disabled) entry.onSelect();
                      },
                      children: [
                        entry.icon ? jsx10(Codicon5, { name: entry.icon, size: 14 }) : null,
                        entry.label
                      ]
                    },
                    entry.id
                  )
                ]) : null })
              ] }) : null
            ]
          },
          tab.id
        );
      }) })
    ] }) }),
    addSlot != null && addSlot !== false ? jsx10("div", { className: cx("tab-add-slot"), "data-part": "tab-add-slot", children: addSlot }) : onAdd ? jsxs7(Button3, { variant: "ghost", size: "xs", className: cx("tab-add"), "data-part": "tab-add", onClick: onAdd, children: [
      jsx10(Codicon5, { name: "add", size: 14 }),
      jsx10("span", { className: cx("tab-add-label"), children: addLabel ?? t("kit.tabs.add") })
    ] }) : null
  ] });
}
var TAB_SKELETON_WIDTHS = ["44px", "72px", "56px", "88px", "64px", "52px"];
function TabBarSkeleton({ count: count2 = 4 }) {
  return jsx10("div", { className: cx("tabbar"), "data-part": "tabbar", "data-skeleton": true, "aria-busy": "true", children: jsx10("div", { className: cx("tabbar-list"), "aria-hidden": "true", children: Array.from({ length: count2 }, (_, i) => jsx10("span", { className: cx("tab-skeleton"), style: { width: TAB_SKELETON_WIDTHS[i % TAB_SKELETON_WIDTHS.length] }, children: jsx10(SkBar, { width: "100%" }) }, i)) }) });
}
function ModeSwitch({ value, onChange }) {
  const t = useT();
  const options = DENSITIES.map((id) => ({ id, label: t(`kit.density.${id}`) }));
  return jsx10("div", { className: cx("mode"), "data-part": "mode", role: "group", "aria-label": t("kit.density.label"), children: jsx10(SegmentedControl, { options, value, onChange, sizing: "content" }) });
}
function StatusBarItem({ label, count: count2, icon, note, title, onClick }) {
  const fmt = useFormatCount();
  return jsxs7("button", { type: "button", className: cx("bare baritem"), "data-part": "baritem", title, onClick, children: [
    icon ? jsx10(Codicon5, { name: icon, size: 12 }) : null,
    count2 ? jsx10("span", { className: cx("baritem-count"), children: fmt(count2) }) : null,
    jsx10("span", { children: label }),
    note ? jsx10("span", { className: cx("baritem-note"), children: note }) : null
  ] });
}
function FilterBar({ query, onQueryChange, placeholder, children, resultCount, onClear, searchRef }) {
  const t = useT();
  const fmt = useFormatCount();
  const text2 = placeholder ?? t("kit.filter.search");
  return jsxs7("div", { className: cx("filterbar"), "data-part": "filterbar", children: [
    onQueryChange ? jsx10("div", { className: cx("filterbar-search"), children: jsx10(
      SearchField,
      {
        value: query ?? "",
        onChange: (next) => onQueryChange(next),
        placeholder: text2,
        "aria-label": text2,
        ...searchRef ? { inputRef: searchRef } : {},
        ...query ? { onClear: () => onQueryChange("") } : {}
      }
    ) }) : null,
    children ? jsx10("div", { className: cx("filterbar-filters"), children }) : null,
    resultCount != null ? jsx10("span", { className: cx("filterbar-count t-label"), "aria-live": "polite", children: t("kit.filter.results", { count: fmt(resultCount) }) }) : null,
    onClear ? jsx10(Button3, { variant: "text", size: "xs", "data-part": "filter-clear", onClick: onClear, children: t("kit.filter.clear") }) : null
  ] });
}

// desktop-src/components/SectionNav.tsx
import { Button as Button9, Codicon as Codicon12, DropdownMenu as DropdownMenu2, DropdownMenuContent as DropdownMenuContent2, DropdownMenuItem as DropdownMenuItem2, DropdownMenuSeparator as DropdownMenuSeparator2, DropdownMenuTrigger as DropdownMenuTrigger2, Tip as Tip3, useValue as useValue11 } from "@hermes/plugin-sdk";
import { useRef as useRef9 } from "react";

// desktop-src/lib/nav.ts
import { atom as atom3, host as host2, useValue as useValue3 } from "@hermes/plugin-sdk";
import { createContext as createContext2, useContext as useContext3, useEffect as useEffect4, useRef as useRef5 } from "react";
var PAGE_SECTIONS = ["home", "manage", "cleanup"];
var START = [{ section: "home", detail: null }];
var $nav = atom3(START);
var $navRestore = atom3(null);
var guards = /* @__PURE__ */ new Map();
var restoreSeq = 0;
onShellReset(() => {
  $nav.set(START);
  $navRestore.set(null);
});
function setSectionGuard(section, guard) {
  if (guard) guards.set(section, guard);
  else guards.delete(section);
}
function isSectionAvailable(section) {
  if (section !== "watch" && !PAGE_SECTIONS.includes(section)) return false;
  const guard = guards.get(section);
  if (section === "watch" && !guard) return false;
  try {
    return guard ? guard() : true;
  } catch {
    return false;
  }
}
function valid(stack) {
  const out = stack.filter((e) => isSectionAvailable(e.section));
  return out.length ? out : [...START];
}
function currentEntry(stack = $nav.get()) {
  const v = valid(stack);
  return v[v.length - 1];
}
function currentSection(stack = $nav.get()) {
  return currentEntry(stack).section;
}
function canGoBack(stack = $nav.get()) {
  return valid(stack).length > 1;
}
function showSection(section, detail) {
  if (!isSectionAvailable(section)) return;
  const stack = valid($nav.get());
  const top = stack[stack.length - 1];
  if (top.section === section) {
    if (detail !== void 0 && detail !== top.detail) $nav.set([...stack.slice(0, -1), { section, detail }]);
    else if (stack.length !== $nav.get().length) $nav.set(stack);
    return;
  }
  const old = stack.find((e) => e.section === section);
  const rest = stack.filter((e) => e.section !== section);
  $nav.set([...rest, { section, detail: detail !== void 0 ? detail : old?.detail ?? null }]);
}
function frontPage() {
  try {
    host2.navigate(DESKTOP_ROUTES.home);
  } catch {
  }
}
function openSection(section, detail) {
  showSection(section, detail);
  frontPage();
}
function goBack() {
  const stack = valid($nav.get());
  if (stack.length <= 1) {
    if (stack.length !== $nav.get().length) $nav.set(stack);
    return false;
  }
  const next = stack.slice(0, -1);
  $nav.set(next);
  const target = next[next.length - 1];
  if (target.detail != null) $navRestore.set({ section: target.section, detail: target.detail, seq: ++restoreSeq });
  return true;
}
function noteDetail(section, detail) {
  const stack = $nav.get();
  let at = -1;
  for (let i = stack.length - 1; i >= 0; i--) {
    if (stack[i].section === section) {
      at = i;
      break;
    }
  }
  if (at < 0 || stack[at].detail === detail) return;
  const next = [...stack];
  next[at] = { section, detail };
  $nav.set(next);
}
function dropSection(section) {
  const stack = $nav.get();
  if (!stack.some((e) => e.section === section)) return;
  const next = stack.filter((e) => e.section !== section);
  $nav.set(next.length ? next : START);
}
var watchCloser = null;
function setWatchCloser(fn) {
  watchCloser = fn;
}
function closeWatch() {
  try {
    watchCloser?.();
  } finally {
    dropSection("watch");
  }
}
function useNav() {
  const stack = useValue3($nav);
  return { stack, current: currentSection(stack), canBack: canGoBack(stack) };
}
function useNavDetail(section, detail) {
  useEffect4(() => {
    if (detail !== void 0) noteDetail(section, detail);
  }, [section, detail]);
}
function useNavRestore(section, onRestore) {
  const restore = useValue3($navRestore);
  const seen2 = useRef5(restore?.seq ?? 0);
  const cb = useRef5(onRestore);
  cb.current = onRestore;
  useEffect4(() => {
    if (!restore || restore.seq <= seen2.current) return;
    seen2.current = restore.seq;
    if (restore.section === section) cb.current(restore.detail);
  }, [restore, section]);
}
var InShellContext = createContext2(false);
function useInShell() {
  return useContext3(InShellContext);
}
function isMacLike() {
  try {
    const nav = globalThis.navigator;
    const platform = nav?.userAgentData?.platform || nav?.platform || "";
    return /mac|iphone|ipad/i.test(platform);
  } catch {
    return false;
  }
}
function backShortcutLabel() {
  return isMacLike() ? "⌘[" : "Ctrl+[";
}
function backAriaShortcut() {
  return isMacLike() ? "Meta+BracketLeft Alt+ArrowLeft" : "Control+BracketLeft Alt+ArrowLeft";
}
function isTextField2(target) {
  const el = target;
  if (!el || typeof el.tagName !== "string") return false;
  return el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
}
function isBackShortcut(e) {
  if (isTextField2(e.target) || e.shiftKey) return false;
  const bracket = e.key === "[" || e.code === "BracketLeft";
  if (bracket && !e.altKey && e.metaKey !== e.ctrlKey) return true;
  return e.key === "ArrowLeft" && e.altKey && !e.metaKey && !e.ctrlKey;
}

// desktop-src/lib/player.ts
import { Button as Button4, Codicon as Codicon6, atom as atom7, useValue as useValue7 } from "@hermes/plugin-sdk";
import { createElement } from "react";

// desktop-src/lib/dialogs.tsx
import { atom as atom5, useValue as useValue5 } from "@hermes/plugin-sdk";
import { useEffect as useEffect6 } from "react";

// desktop-src/lib/leader.ts
import { atom as atom4, useValue as useValue4 } from "@hermes/plugin-sdk";
import { useEffect as useEffect5, useId } from "react";
var groups = /* @__PURE__ */ new Map();
function group(name) {
  let g = groups.get(name);
  if (!g) {
    g = atom4([]);
    groups.set(name, g);
  }
  return g;
}
onShellReset(() => {
  for (const g of groups.values()) g.set([]);
});
function useLeader(name) {
  const id = useId();
  const g = group(name);
  const members = useValue4(g);
  useEffect5(() => {
    g.set([...g.get().filter((m) => m !== id), id]);
    return () => {
      g.set(g.get().filter((m) => m !== id));
    };
  }, [g, id]);
  return members[0] === id;
}

// desktop-src/lib/dialogs.tsx
import { jsx as jsx11 } from "react/jsx-runtime";
var registry = {};
var seq = 0;
var $dialogStack = atom5([]);
onShellReset(() => {
  registry = {};
  warned.clear();
  $dialogStack.set([]);
});
function registerDialogs(map) {
  registry = { ...map };
  return () => {
    registry = {};
    $dialogStack.set([]);
  };
}
function openDialog(id, ...[props]) {
  seq += 1;
  $dialogStack.set([...$dialogStack.get(), { id, props: props ?? {}, seq }]);
}
function closeDialog(seqOf) {
  const stack = $dialogStack.get();
  if (!stack.length) return;
  if (seqOf === void 0) $dialogStack.set(stack.slice(0, -1));
  else $dialogStack.set(stack.filter((d) => d.seq !== seqOf));
}
var warned = /* @__PURE__ */ new Set();
function DialogHost() {
  const leader = useLeader("dialog-host");
  const stack = useValue5($dialogStack);
  const top = leader ? stack[stack.length - 1] : void 0;
  const Component = top && registry[top.id];
  const missing = top && !Component ? top.id : null;
  useEffect6(() => {
    if (!missing || warned.has(missing)) return;
    warned.add(missing);
    console.warn(`[dialogs] no component registered for "${missing}"`);
  }, [missing]);
  if (!top || !Component) return null;
  return jsx11(Component, { ...top.props, onClose: () => closeDialog(top.seq) }, top.seq);
}

// desktop-src/lib/queue.ts
import { atom as atom6, useValue as useValue6 } from "@hermes/plugin-sdk";
var serials = 0;
var idOf = (it) => it.video.id;
function createQueue(origin, items, current2) {
  const seen2 = /* @__PURE__ */ new Set();
  const copy = [];
  for (const it of items) {
    const id = idOf(it);
    if (seen2.has(id)) continue;
    seen2.add(id);
    copy.push(it);
  }
  return { origin, items: copy, current: current2 && seen2.has(current2) ? current2 : null, serial: ++serials };
}
function indexOf(q, id) {
  return q.items.findIndex((it) => idOf(it) === id);
}
function queueIndex(q) {
  return q.current ? indexOf(q, q.current) : -1;
}
function nextOf(q) {
  return q.items[queueIndex(q) + 1] ?? null;
}
function prevOf(q) {
  const i = queueIndex(q);
  return i > 0 ? q.items[i - 1] : null;
}
function setCurrent(q, id) {
  if (q.current === id || indexOf(q, id) < 0) return q;
  return { ...q, current: id };
}
function removeItem(q, id) {
  const index = indexOf(q, id);
  if (index < 0) return { queue: q, removed: null };
  const items = q.items.filter((_, i) => i !== index);
  const wasCurrent = q.current === id;
  const current2 = wasCurrent ? items[index] ?? items[index - 1] ?? null : null;
  return {
    queue: { ...q, items, current: wasCurrent ? current2 ? idOf(current2) : null : q.current },
    removed: { item: q.items[index], index, wasCurrent, serial: q.serial }
  };
}
function restoreItem(q, removed) {
  const id = idOf(removed.item);
  if (indexOf(q, id) >= 0) return q;
  const items = [...q.items];
  items.splice(Math.min(Math.max(0, removed.index), items.length), 0, removed.item);
  return { ...q, items, current: removed.wasCurrent ? id : q.current };
}
function moveItem(q, from, to) {
  const n = q.items.length;
  if (from === to || from < 0 || to < 0 || from >= n || to >= n) return q;
  const items = [...q.items];
  const [it] = items.splice(from, 1);
  items.splice(to, 0, it);
  return { ...q, items };
}
function moveBy(q, id, delta) {
  const from = indexOf(q, id);
  if (from < 0) return q;
  return moveItem(q, from, from + delta);
}
function playNext(q, id) {
  const cur = queueIndex(q);
  const from = indexOf(q, id);
  if (cur < 0 || from < 0 || from === cur || from === cur + 1) return q;
  return moveItem(q, from, from < cur ? cur : cur + 1);
}
function sameOrigin(a, b) {
  return !!a && !!b && a.kind === b.kind && a.id === b.id;
}
function queueOriginOf(from) {
  if (from.origin) return from.origin;
  if (!from.list?.length) return null;
  const label = from.source ?? null;
  return { kind: "list", id: label ?? "", label };
}
var $queue = atom6(null);
onShellReset(() => {
  $queue.set(null);
});
function getQueue() {
  return $queue.get();
}
function setQueue(q) {
  if ($queue.get() !== q) $queue.set(q);
}
function useQueue() {
  return useValue6($queue);
}
function openInQueue(id, from) {
  const cur = $queue.get();
  const origin = queueOriginOf(from);
  const queued = !!cur && indexOf(cur, id) >= 0;
  if (origin && from.list?.length) {
    if (cur && queued && sameOrigin(cur.origin, origin)) setQueue(setCurrent(cur, id));
    else setQueue(createQueue(origin, from.list, id));
    return;
  }
  setQueue(cur && queued ? setCurrent(cur, id) : null);
}

// desktop-src/lib/player.ts
var TAB_TITLE_MAX = 40;
var $watch = atom7(null);
var renderer = null;
onShellReset(() => {
  renderer = null;
  $watch.set(null);
});
setSectionGuard("watch", () => !!renderer && $watch.get() !== null);
setWatchCloser(() => $watch.set(null));
function setWatchRenderer(render) {
  renderer = render;
  return () => {
    if (renderer === render) renderer = null;
  };
}
function canWatchInHermes() {
  return !!renderer;
}
function tabTitle(title, fallback2, max = TAB_TITLE_MAX) {
  const text2 = (title ?? "").replace(/\s+/g, " ").trim();
  if (!text2) return fallback2;
  if (text2.length <= max) return text2;
  const room = text2.slice(0, max - 1);
  const space = room.lastIndexOf(" ");
  return `${(space > max / 2 ? room.slice(0, space) : room).trimEnd()}…`;
}
function watchVideo(id, from = {}) {
  if (!isVideoId(id) || !canWatchInHermes()) return false;
  const list = from.list ? [...from.list] : [];
  const item = from.item ?? list.find((it) => it.video.id === id) ?? null;
  openInQueue(id, from);
  show(id, item, list, from.source ?? null);
  return true;
}
function playQueued(id) {
  const q = getQueue();
  const item = q?.items.find((it) => it.video.id === id);
  if (!q || !item || !canWatchInHermes()) return false;
  setQueue(setCurrent(q, id));
  const prev = $watch.get();
  show(id, item, prev?.list ?? [], prev?.source ?? null);
  return true;
}
function show(id, item, list, source) {
  const prev = $watch.get();
  $watch.set({ id, item, list, source, seq: (prev?.seq ?? 0) + 1 });
  if (currentSection() === "watch") noteDetail("watch", id);
  else showSection("watch", id);
  frontPage();
}
function setWatchItem(item) {
  const cur = $watch.get();
  if (!cur || cur.id !== item.video.id || cur.item === item) return;
  $watch.set({ ...cur, item });
}
var LARGE_PLAYER_KEY = "player.large";
var TIP_DISMISSED_KEY = "player.always_allow_tip_dismissed";
var $flags = atom7({});
onShellReset(() => {
  $flags.set({});
});
function storedFlag(key) {
  try {
    return maybePluginContext()?.storage?.get(key, false) === true;
  } catch {
    return false;
  }
}
function setPlayerFlag(key, value) {
  $flags.set({ ...$flags.get(), [key]: value });
  try {
    maybePluginContext()?.storage?.set(key, value);
  } catch {
  }
}
function usePlayerFlag(key) {
  const v = useValue7($flags)[key];
  return v ?? storedFlag(key);
}
var OPEN_MODES = ["hermes", "youtube"];
var OPEN_MODE_KEY = "player.open";
var $openMode = atom7(null);
onShellReset(() => {
  $openMode.set(null);
});
var isOpenMode = (v) => v === "hermes" || v === "youtube";
function storedOpenMode() {
  try {
    const v = maybePluginContext()?.storage?.get(OPEN_MODE_KEY, "hermes");
    return isOpenMode(v) ? v : "hermes";
  } catch {
    return "hermes";
  }
}
function getOpenMode() {
  return $openMode.get() ?? storedOpenMode();
}
function setOpenMode(mode) {
  $openMode.set(mode);
  try {
    maybePluginContext()?.storage?.set(OPEN_MODE_KEY, mode);
  } catch {
  }
}
function useOpenMode() {
  return useValue7($openMode) ?? storedOpenMode();
}
function playVideo(id, from = {}) {
  if (getOpenMode() !== "hermes" || $dialogStack.get().length > 0) return false;
  return watchVideo(id, from);
}
setVideoOpener(playVideo);
var MODE_ICON = { hermes: "play-circle", youtube: "link-external" };
function OpenModeSwitch({ compact = false }) {
  const t = useT("watch");
  const mode = useOpenMode();
  if (!canWatchInHermes()) return null;
  return createElement(
    "div",
    { className: cx("mode"), "data-part": "open-mode", role: "group", "aria-label": t("open_mode.label") },
    createElement(
      "div",
      { className: cx("stack"), "data-direction": "row", "data-gap": 1, "data-align": "center" },
      OPEN_MODES.map((m) => {
        const props = {
          key: m,
          variant: mode === m ? "secondary" : "ghost",
          size: compact ? "icon-xs" : "xs",
          "data-mode": m,
          "aria-pressed": mode === m,
          "aria-label": compact ? `${t("open_mode.label")}: ${t(`open_mode.${m}`)}` : void 0,
          title: t(`open_mode.${m}_hint`),
          onClick: () => setOpenMode(m)
        };
        return createElement(Button4, props, createElement(Codicon6, { name: MODE_ICON[m], size: 14 }), compact ? null : t(`open_mode.${m}`));
      })
    )
  );
}

// desktop-src/components/ext-update.tsx
import { CopyButton } from "@hermes/plugin-sdk";

// desktop-src/lib/ext-update.ts
import { atom as atom8 } from "@hermes/plugin-sdk";
var RECENT_DEVICE_S = 7 * 86400;
var RELOAD_POLL_MS = 2e3;
var DEVICES_RECHECK_MS = 6e4;
var OTHER_FOLDER_HELP_AFTER_MS = 6e4;
var BROWSER_ALIVE_S = 120;
function versionParts(v) {
  const m = /^(\d{1,5})\.(\d{1,5})\.(\d{1,5})$/.exec(v.trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}
function olderExtension(reported, bundled) {
  if (reported === void 0 || !bundled) return false;
  if (reported === null) return true;
  if (reported === bundled) return false;
  const a = versionParts(reported);
  const b = versionParts(bundled);
  if (!a || !b) return true;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
}
var BUILD = /^[0-9a-f]{64}$/;
function stampOf(value) {
  return typeof value === "string" && BUILD.test(value) && /[^0]/.test(value) ? value : null;
}
function shippedParts(s) {
  if (s == null || typeof s === "string") return { version: s ?? null, build: null };
  return { version: s.version ?? null, build: stampOf(s.build) };
}
function shippedOf(data) {
  if (!data) return null;
  return { version: data.bundled_version ?? null, build: stampOf(data.bundled_build) };
}
function folderHoldsShipped(data) {
  return !!data?.bundled_version && data.installed_version === data.bundled_version && data.state === "installed";
}
function writtenOf(result) {
  return { version: result.version, build: stampOf(result.build) };
}
function sameVersion(a, b) {
  if (a === b) return true;
  const x = versionParts(a);
  const y = versionParts(b);
  return !!x && !!y && x.every((n, i) => n === y[i]);
}
function needsUpdate(d, shipped) {
  const { version, build } = shippedParts(shipped);
  if (olderExtension(d.ext_version, version)) return true;
  if (!build || !version || typeof d.ext_version !== "string") return false;
  return sameVersion(d.ext_version, version) && d.ext_build !== build;
}
function otherFiles(d, shipped) {
  return needsUpdate(d, shipped) && !olderExtension(d.ext_version, shippedParts(shipped).version);
}
function updatesItself(d, shipped) {
  return typeof d.ext_version === "string" && olderExtension(d.ext_version, shippedParts(shipped).version);
}
function runsWritten(d, written) {
  const { version, build } = shippedParts(written);
  if (!version || d.ext_version !== version) return false;
  return !build || d.ext_build === build;
}
function recentDevice(d, nowS) {
  return d.revoked_at == null && d.last_seen != null && nowS - d.last_seen <= RECENT_DEVICE_S;
}
function outdatedDevices(items, bundled, nowS) {
  return items.filter((d) => recentDevice(d, nowS) && needsUpdate(d, bundled)).sort((a, b) => (b.last_seen ?? 0) - (a.last_seen ?? 0));
}
function browserUpdateState(d, { bundled, runAt, folderCurrent, nowMs }) {
  if (!needsUpdate(d, bundled)) return "updated";
  const seenMs = d.last_seen == null ? null : d.last_seen * 1e3;
  if (runAt !== null && seenMs !== null && seenMs > runAt) return "waiting";
  const alive = browserAlive(d, nowMs);
  if (alive || !folderCurrent) return "waiting";
  return "silent";
}
function livingBrowserWaits(items, shipped, runAt, nowMs) {
  const input = { bundled: shipped, runAt, folderCurrent: true, nowMs };
  return outdatedDevices(items, shipped, Math.floor(nowMs / 1e3)).some((d) => browserUpdateState(d, input) !== "silent");
}
function browserRows(ids, items, outdated, input) {
  const list = ids?.length ? items.filter((d) => ids.includes(d.id) && d.revoked_at == null) : [...outdated];
  return list.sort((a, b) => (b.last_seen ?? 0) - (a.last_seen ?? 0)).map((device) => ({ device, state: browserUpdateState(device, input) }));
}
function dialogEnd(ids, items, bundled) {
  if (!ids?.length) return "updated";
  const mine = items.filter((d) => ids.includes(d.id) && d.revoked_at == null);
  if (!mine.length) return "gone";
  return mine.some((d) => !needsUpdate(d, bundled)) ? "updated" : null;
}
var CALLS_ITSELF_CHROME = ["chromium", "arc"];
function installedBrowserOf(d, browsers) {
  const word = (d.name ?? "").trim().split(/[\s—-]+/)[0]?.toLowerCase() ?? "";
  const exact = browsers.find((b) => b.key === word);
  if (exact || word !== "chrome") return exact ?? null;
  const alike = browsers.filter((b) => CALLS_ITSELF_CHROME.includes(b.key));
  return alike.length === 1 ? alike[0] : null;
}
function namingOrder(devices, browsers) {
  const found = (d) => installedBrowserOf(d, browsers) ? 0 : 1;
  return [...devices].sort((a, b) => found(a) - found(b) || a.created_at - b.created_at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
function browserAlive(d, nowMs) {
  return d.last_seen != null && nowMs - d.last_seen * 1e3 <= BROWSER_ALIVE_S * 1e3;
}
var $extUpdateRun = atom8(null);
function updateEnd(ids, items) {
  if (!ids?.length) return "updated";
  return items.some((d) => ids.includes(d.id) && d.revoked_at == null) ? "updated" : "gone";
}
function reloadEnd(ids, items, written) {
  if (items.some((d) => ids.includes(d.id) && d.revoked_at == null && runsWritten(d, written))) return "updated";
  return updateEnd(ids, items) === "gone" ? "gone" : null;
}
var $extUpdateDialog = atom8(null);
onShellReset(() => {
  $extUpdateRun.set(null);
  $extUpdateDialog.set(null);
});
function extUpdatePhase({ run }) {
  if (!run) return "offer";
  if (run.busy && !run.result) return "busy";
  if (run.error) return run.error === "not_ours" ? "not_ours" : "error";
  if (!run.result) return "offer";
  if (run.result.action === "installed") return "other_folder";
  return "reload";
}
function otherFolderHelp({ run, outdated, nowMs }) {
  if (!run || extUpdatePhase({ run }) !== "reload") return false;
  const talkedSince = outdated.some((d) => run.alive.includes(d.id) && d.last_seen != null && d.last_seen * 1e3 > run.at);
  return talkedSince && nowMs - run.at >= OTHER_FOLDER_HELP_AFTER_MS;
}

// desktop-src/components/ext-update-dialog.tsx
import { Button as Button8, Codicon as Codicon11 } from "@hermes/plugin-sdk";

// desktop-src/components/sheet.ts
import { useInsertionEffect } from "react";
var sheets = /* @__PURE__ */ new Map();
var hooked = /* @__PURE__ */ new WeakSet();
function removeAll() {
  for (const sheet of sheets.values()) sheet.el.remove();
  sheets.clear();
}
function useSheet(attr, css) {
  useInsertionEffect(() => {
    const doc = globalThis.document;
    if (!doc?.head) return void 0;
    let sheet = sheets.get(attr);
    if (!sheet?.el.isConnected) {
      const el = doc.createElement("style");
      el.setAttribute(attr, "");
      el.textContent = resolveCss(css);
      doc.head.appendChild(el);
      sheet = { users: 0, el };
      sheets.set(attr, sheet);
      const ctx = maybePluginContext();
      if (ctx && !hooked.has(ctx)) {
        hooked.add(ctx);
        ctx.onDispose(removeAll);
      }
    }
    const mine = sheet;
    mine.users++;
    return () => {
      if (--mine.users > 0) return;
      mine.el.remove();
      if (sheets.get(attr) === mine) sheets.delete(attr);
    };
  }, [attr, css]);
}

// desktop-src/components/ext-page-art.tsx
import { Fragment as Fragment4, jsx as jsx12, jsxs as jsxs8 } from "react/jsx-runtime";
var ART_VIEW_W = 480;
var GLYPH_EM = 0.56;
var round = (n) => Math.round(n * 10) / 10;
function fitText(text2, px, max) {
  const w = round(text2.length * px * GLYPH_EM);
  return w <= max ? { w } : { w: max, fit: max };
}
function clipText(text2, px, max) {
  const room = Math.floor(max / (px * GLYPH_EM));
  return text2.length <= room ? text2 : `${text2.slice(0, Math.max(1, room - 1)).trimEnd()}…`;
}
function devLayout(dev, title, search) {
  const devFit = fitText(dev, 12, 192);
  const ringX = round(438 - devFit.w - 16);
  const searchW = Math.max(80, Math.min(140, round(ringX - 16 - 126)));
  return {
    title: { x: 46, ...fitText(title, 12, 72) },
    search: { x: 126, w: searchW },
    searchText: clipText(search, 11, searchW - 20),
    dev: { x: 438, ...devFit },
    ring: { x: ringX, w: round(472 - ringX) }
  };
}
function loadLayout(load, pack, update, dev) {
  const buttons2 = [];
  let x = 16;
  for (const [i, label] of [load, pack, update].entries()) {
    const text2 = fitText(label, 11, i === 0 ? 196 : 160);
    const w = round(text2.w + 24);
    if (i > 0 && x + w > 464) break;
    buttons2.push({ label, x: round(x), w, text: text2 });
    x += w + (i === 0 ? 10 : 8);
  }
  return {
    // room kept for the page title (the same as in the `dev` header)
    title: { x: 46, w: 72 },
    dev: { x: 438, ...fitText(dev, 12, 296) },
    buttons: buttons2,
    ring: { x: 12, w: round(buttons2[0].w + 8) }
  };
}
function reloadLayout(details, remove) {
  const a = fitText(details, 11, 70);
  const b = fitText(remove, 11, 70);
  const aw = round(a.w + 22);
  return {
    buttons: [
      { label: details, x: 74, w: aw, text: a },
      { label: remove, x: round(74 + aw + 8), w: round(b.w + 22), text: b }
    ]
  };
}
var squeeze = (f) => f?.fit ? { textLength: f.fit, lengthAdjust: "spacingAndGlyphs" } : {};
var rect = (c, x, y, w, h, rx, more) => jsx12("rect", { className: cx(c), x, y, width: w, height: h, rx, ...more });
var text = (c, x, y, s, f, more) => jsx12("text", { className: cx(c), x, y, ...squeeze(f), ...more, children: s });
var path = (c, d, more) => jsx12("path", { className: cx(c), d, ...more });
var cursor = (x, y) => path("xart-cur", `M${x} ${y}l0 18 5-4.5 3.5 7.5 3-1.4-3.5-7.4 6.5-.4z`, { "data-part": "ext-art-cursor" });
var RING = { "data-part": "ext-art-ring" };
var header = (title, titleFit, dev, devFit, on) => jsxs8(Fragment4, { children: [
  jsx12("line", { className: cx("xart-ln"), x1: 1, y1: 44, x2: 479, y2: 44 }),
  path("xart-ico", "M20 18h14M20 24h14M20 30h14"),
  text("xart-tx", 46, 28, title, titleFit),
  text("xart-tx", 438, 28, dev, devFit, { textAnchor: "end" }),
  rect(on ? "xart-on" : "xart-off", 448, 18, 22, 12, 6),
  jsx12("circle", { className: cx("xart-knob"), cx: on ? 464 : 454, cy: 24, r: 7 })
] });
var buttons = (items, y, h, tx, ty) => items.map((b) => jsxs8("g", { children: [
  rect("xart-btn", b.x, y, b.w, h, 6),
  text("xart-btxt", round(b.x + tx), ty, b.label, b.text)
] }, b.x));
function ExtPageArt({ kind, dev, load, version, size = "full" }) {
  useArtStyles();
  const t = useT("onboarding");
  const devText = dev ?? t("pair.setup.browsers.generic.dev");
  const loadText = load ?? t("pair.setup.browsers.generic.load");
  const title = t("pair.setup.art.title");
  const folder = t("pair.setup.art.folder");
  const height = kind === "dev" ? 150 : 170;
  let label;
  let body;
  if (kind === "dev") {
    const l = devLayout(devText, title, t("pair.setup.art.search"));
    label = t("pair.setup.art.dev_label", { dev: devText });
    body = jsxs8(Fragment4, { children: [
      header(title, l.title, devText, l.dev, false),
      rect("xart-btn", l.search.x, 12, l.search.w, 22, 11),
      text("xart-tm", 140, 27, l.searchText),
      rect("xart-ring xart-pulse", l.ring.x, 8, l.ring.w, 30, 15, RING),
      cursor(452, 30),
      rect("xart-bar", 24, 66, 200, 66, 8, { opacity: 0.35 }),
      rect("xart-bar", 242, 66, 214, 66, 8, { opacity: 0.35 })
    ] });
  } else if (kind === "load") {
    const l = loadLayout(loadText, t("pair.setup.art.pack"), t("pair.setup.art.update"), devText);
    label = t("pair.setup.art.load_label", { folder, load: loadText });
    body = jsxs8(Fragment4, { children: [
      header(title, fitText(title, 12, l.title.w), devText, l.dev, true),
      buttons(l.buttons, 54, 26, 12, 71),
      rect("xart-ring", l.ring.x, 50, l.ring.w, 34, 9, RING),
      rect("xart-drop xart-pulse", 16, 92, 448, 68, 10, { "data-part": "ext-art-drop" }),
      path("xart-fold", "M222 102h14l4 5h22a3 3 0 0 1 3 3v20a3 3 0 0 1-3 3h-40a3 3 0 0 1-3-3z"),
      text("xart-tm xart-strong", 243, 149, folder, fitText(folder, 11, 200), { textAnchor: "middle" }),
      cursor(256, 120)
    ] });
  } else {
    const l = reloadLayout(t("pair.setup.art.details"), t("pair.setup.art.remove"));
    label = t("pair.setup.art.reload_label");
    body = jsxs8(Fragment4, { children: [
      rect("xart-pg", 60, 14, 300, 142, 10),
      rect("xart-app", 76, 30, 36, 36, 8),
      path("xart-play", "M89 40l12 8-12 8z"),
      text("xart-tx", 124, 44, "HermesTube"),
      version ? text("xart-tm", 214, 44, version, fitText(version, 11, 120)) : null,
      rect("xart-bar", 124, 54, 200, 7, 3.5, { opacity: 0.7 }),
      rect("xart-bar", 124, 67, 150, 7, 3.5, { opacity: 0.7 }),
      text("xart-tm", 124, 94, "ID: jbgf…kjocd"),
      jsx12("line", { className: cx("xart-ln"), x1: 60, y1: 112, x2: 360, y2: 112 }),
      buttons(l.buttons, 122, 24, 11, 138),
      path("xart-ico", "M297 128.5a6.5 6.5 0 1 0 2 4.7M297 124.5v4.5h-4.5"),
      jsx12("circle", { className: cx("xart-ring xart-pulse"), ...RING, cx: 292, cy: 134, r: 14 }),
      rect("xart-on", 318, 128, 26, 13, 6.5),
      jsx12("circle", { className: cx("xart-knob"), cx: 337, cy: 134.5, r: 7.5 }),
      cursor(296, 140)
    ] });
  }
  return jsxs8(
    "svg",
    {
      className: cx("xart"),
      "data-part": "ext-art",
      "data-art": kind,
      "data-size": size,
      viewBox: `0 0 ${ART_VIEW_W} ${height}`,
      role: "img",
      "aria-label": label,
      focusable: "false",
      children: [
        rect("xart-pg", 1, 1, 478, height - 2, 10),
        body
      ]
    }
  );
}
var ART_STYLE_ATTR = `data-${CLASS_PREFIX}ext-art`;
var ART_CSS = `
.PFX_xart { display: block; width: 100%; max-width: 480px; height: auto; margin-top: var(--PFX_s2); font-family: system-ui, -apple-system, sans-serif; }
.PFX_xart[data-size='small'] { max-width: 320px; }
.PFX_xart-pg { fill: var(--ui-bg-editor); stroke: var(--ui-stroke-secondary); }
.PFX_xart-ln, .PFX_xart-btn { fill: none; stroke: var(--ui-stroke-secondary); }
.PFX_xart-bar, .PFX_xart-off { fill: var(--ui-stroke-secondary); }
.PFX_xart-tx { fill: var(--ui-text-primary); font-size: 12px; font-weight: 500; }
.PFX_xart-tm { fill: var(--ui-text-secondary); font-size: 11px; }
.PFX_xart-strong { fill: var(--ui-text-primary); font-weight: 600; }
.PFX_xart-btxt { fill: var(--ui-accent); font-size: 11px; font-weight: 500; }
.PFX_xart-on { fill: var(--ui-accent); }
.PFX_xart-knob { fill: var(--ui-bg-editor); stroke: var(--ui-stroke-secondary); }
.PFX_xart-ico { fill: none; stroke: var(--ui-text-primary); stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.PFX_xart-fold { fill: var(--ui-yellow); stroke: color-mix(in srgb, var(--ui-yellow) 70%, var(--ui-text-primary)); }
.PFX_xart-app { fill: var(--ui-red); }
.PFX_xart-play { fill: var(--ui-bg-editor); }
.PFX_xart-cur { fill: var(--ui-bg-editor); stroke: var(--ui-text-primary); stroke-width: 1.2; stroke-linejoin: round; }
.PFX_xart-ring { fill: none; stroke: var(--ui-accent); stroke-width: 2.5; }
.PFX_xart-drop { fill: none; stroke: var(--ui-accent); stroke-width: 1.6; stroke-dasharray: 6 5; }
.PFX_xart-pulse { animation: PFX_xart-pulse 1.6s ease-in-out infinite; }
@keyframes PFX_xart-pulse { 0%, 100% { opacity: 0.35; stroke-width: 2.5; } 50% { opacity: 1; stroke-width: 4; } }
.PFX_xart-drop.PFX_xart-pulse { animation-name: PFX_xart-fade; }
@keyframes PFX_xart-fade { 0%, 100% { opacity: 0.35; } 50% { opacity: 1; } }
@media (prefers-reduced-motion: reduce) {
  .PFX_xart-pulse { animation: none; opacity: 1; }
}
`;
var useArtStyles = () => useSheet(ART_STYLE_ATTR, ART_CSS);

// desktop-src/components/ext-update-browsers.tsx
import { Button as Button5, Codicon as Codicon7 } from "@hermes/plugin-sdk";
import { Fragment as Fragment5, jsx as jsx13, jsxs as jsxs9 } from "react/jsx-runtime";
function BrowserList({ rows, nowMs, onDisconnect }) {
  const t = useT("onboarding");
  const locale = useLocale();
  if (!rows.length) return null;
  return jsx13("ul", { className: cx("extupd-list"), "data-part": "ext-update-browsers", "aria-label": t("update_banner.browsers_label"), children: rows.map(({ device: d, state }) => {
    const name = d.name?.trim() || t("pair.unnamed");
    const seen2 = d.last_seen != null ? t("update_banner.seen", { when: formatRelative(d.last_seen, nowMs, locale) }) : t("devices.never_seen");
    let note = null;
    if (state === "updated") {
      note = jsxs9(Fragment5, { children: [
        jsx13("span", { className: cx("extupd-note-icon"), "aria-hidden": "true", children: jsx13(Codicon7, { name: "pass-filled", size: 12 }) }),
        " ",
        t("update_banner.row_updated", { version: d.ext_version ?? "" })
      ] });
    } else if (state === "silent") {
      note = t("update_banner.silent");
    }
    return jsxs9("li", { className: cx("extupd-row"), "data-part": "ext-update-browser", "data-id": d.id, "data-state": state, children: [
      jsx13("span", { className: cx("extupd-icon"), "aria-hidden": "true", children: jsx13(Codicon7, { name: "browser", size: 14 }) }),
      jsxs9("span", { className: cx("extupd-main"), children: [
        jsxs9("span", { className: cx("extupd-line"), children: [
          jsx13("strong", { className: cx("extupd-name"), children: name }),
          jsx13("span", { className: cx("extupd-seen t-label num"), "data-part": "ext-update-seen", children: seen2 })
        ] }),
        note ? jsx13("span", { className: cx("extupd-note t-label"), "data-part": "ext-update-note", children: note }) : null
      ] }),
      state === "silent" ? jsx13(
        Button5,
        {
          variant: "outline",
          size: "xs",
          className: cx("extupd-disconnect"),
          "data-part": "ext-update-disconnect",
          "aria-label": t("devices.revoke_label", { name }),
          onClick: () => onDisconnect(d),
          children: t("devices.revoke")
        }
      ) : null
    ] }, d.id);
  }) });
}
function failedNote(t, failed) {
  return failed ? jsx13("p", { className: cx("extupd-failed t-label"), role: "alert", "data-part": "ext-update-disconnect-failed", children: t("devices.revoke_failed", { name: failed }) }) : null;
}

// desktop-src/components/flows.tsx
import { Button as Button6, Checkbox, Codicon as Codicon9 } from "@hermes/plugin-sdk";
import { useEffect as useEffect7, useId as useId2, useRef as useRef6 } from "react";

// desktop-src/components/FolderChip.tsx
import { Codicon as Codicon8 } from "@hermes/plugin-sdk";
import { Fragment as Fragment6, jsx as jsx14, jsxs as jsxs10 } from "react/jsx-runtime";
function FolderChip({ folder, count: count2, active, onClick, className }) {
  const fmt = useFormatCount();
  const classes = withClass(cx("chip t-label"), className);
  const body = jsxs10(Fragment6, { children: [
    jsx14(Codicon8, { name: "folder", size: 12, className: cx("chip-icon") }),
    jsx14("span", { className: cx("chip-label"), children: folder.name }),
    count2 ? jsx14("span", { className: cx("chip-count"), children: fmt(count2) }) : null
  ] });
  if (!onClick) {
    return jsx14("span", { className: classes, "data-folder": folder.id, "data-active": active ? "true" : void 0, children: body });
  }
  return jsx14(
    "button",
    {
      type: "button",
      className: withClass(cx("bare"), classes),
      "data-folder": folder.id,
      "data-active": active ? "true" : void 0,
      "aria-pressed": !!active,
      onClick: () => onClick(folder),
      children: body
    }
  );
}
function TagChip({ tag, active, onClick, onRemove }) {
  const t = useT();
  const label = jsxs10(Fragment6, { children: [
    jsx14("span", { className: cx("chip-hash"), "aria-hidden": "true", children: "#" }),
    jsx14("span", { className: cx("chip-label"), children: tag.name })
  ] });
  return jsxs10("span", { className: cx("chip t-label"), "data-tag": tag.id, "data-active": active ? "true" : void 0, children: [
    onClick ? jsx14("button", { type: "button", className: cx("bare chip-label"), "aria-pressed": !!active, onClick: () => onClick(tag), children: label }) : label,
    onRemove ? jsx14(
      "button",
      {
        type: "button",
        className: cx("bare chip-remove"),
        "data-part": "chip-remove",
        "aria-label": t("kit.chip.remove", { name: tag.name }),
        onClick: (e) => {
          e.stopPropagation();
          onRemove(tag);
        },
        children: jsx14(Codicon8, { name: "close", size: 10 })
      }
    ) : null
  ] });
}
function ChipSkeleton({ width = "64px" }) {
  return jsx14("span", { className: cx("chip t-label"), "data-skeleton": true, "aria-hidden": "true", style: { width }, children: jsx14(SkBar, { width: "100%" }) });
}

// desktop-src/components/flows.tsx
import { Fragment as Fragment7, jsx as jsx15, jsxs as jsxs11 } from "react/jsx-runtime";
var STEP_ICON = {
  waiting: "circle-large-outline",
  running: "loading",
  done: "pass-filled",
  failed: "error"
};
function StepProgress({ steps, label }) {
  const t = useT();
  return jsx15("ol", { className: cx("steps"), "aria-label": label, "data-part": "steps", children: steps.map((s) => jsxs11("li", { className: cx("step"), "data-step": s.id, "data-status": s.status, "aria-current": s.status === "running" ? "step" : void 0, children: [
    jsx15("span", { className: cx("step-icon"), "aria-hidden": "true", children: jsx15(Codicon9, { name: STEP_ICON[s.status], size: s.status === "running" ? 14 : 15, spinning: s.status === "running" }) }),
    jsxs11("span", { className: cx("step-text"), children: [
      jsxs11("span", { className: cx("step-label t-body"), children: [
        s.label,
        jsx15("span", { className: cx("sr"), children: t(`kit.steps.${s.status}`) })
      ] }),
      s.detail ? jsx15("span", { className: cx("step-detail t-label"), children: s.detail }) : null
    ] })
  ] }, s.id)) });
}
function StepProgressSkeleton({ count: count2 = 3 }) {
  return jsx15("ol", { className: cx("steps"), "data-part": "steps", "data-skeleton": true, "aria-busy": "true", children: Array.from({ length: count2 }, (_, i) => jsxs11("li", { className: cx("step"), "data-status": "waiting", "aria-hidden": "true", children: [
    jsx15("span", { className: cx("step-icon"), children: jsx15(Codicon9, { name: STEP_ICON.waiting, size: 15 }) }),
    jsx15("span", { className: cx("step-text"), children: jsx15("span", { className: cx("step-label t-body"), children: jsx15(SkLines, { widths: [`${40 + i * 17 % 35}%`] }) }) })
  ] }, i)) });
}
function suggestCountKey(count2, locale) {
  let rule = count2 === 1 ? "one" : "other";
  try {
    rule = new Intl.PluralRules(locale).select(count2);
  } catch {
  }
  return rule === "one" ? "kit.suggest.count_one" : "kit.suggest.count";
}
function SuggestionGroup({ title, count: count2, model, onAcceptAll, onRejectAll, children }) {
  const t = useT();
  const fmt = useFormatCount();
  const locale = useLocale();
  return jsxs11("section", { className: cx("sgroup"), "data-part": "sgroup", children: [
    jsxs11("header", { className: cx("sgroup-head"), children: [
      jsxs11("h3", { className: cx("sgroup-title t-head"), children: [
        jsx15("span", { className: cx("truncate"), children: title }),
        count2 != null ? jsx15("span", { className: cx("sgroup-meta t-label num"), children: t(suggestCountKey(count2, locale), { count: fmt(count2) }) }) : null
      ] }),
      model ? jsx15("span", { className: cx("sgroup-meta t-label"), children: t("kit.suggest.by_model", { model }) }) : null,
      onAcceptAll || onRejectAll ? jsxs11("div", { className: cx("sgroup-actions"), children: [
        onRejectAll ? jsx15(Button6, { variant: "ghost", size: "xs", "data-part": "group-reject", onClick: onRejectAll, children: t("kit.suggest.reject_all") }) : null,
        onAcceptAll ? jsxs11(Button6, { variant: "secondary", size: "xs", "data-part": "group-accept", onClick: onAcceptAll, children: [
          jsx15(Codicon9, { name: "check-all", size: 14 }),
          t("kit.suggest.accept_all")
        ] }) : null
      ] }) : null
    ] }),
    jsx15("div", { role: "list", children })
  ] });
}
function SuggestionRow({
  subject,
  avatar,
  target,
  reason,
  model,
  confidence,
  status = "pending",
  onAccept,
  onReject,
  selected,
  onSelectedChange,
  selectLabel
}) {
  const t = useT();
  const meta = [
    model ? t("kit.suggest.by_model", { model }) : null,
    confidence != null ? t("kit.suggest.confidence", { percent: Math.round(confidence * 100) }) : null
  ].filter(Boolean);
  const selectable = !!onSelectedChange;
  const avatarNode = avatar ? jsx15(ChannelAvatar, { title: avatar.title, thumb: avatar.thumb, size: 28 }) : null;
  return jsxs11("div", { role: "listitem", className: cx("srow"), "data-part": "suggestion-row", "data-status": status, "data-selectable": selectable ? "true" : void 0, children: [
    selectable ? jsxs11(Fragment7, { children: [
      jsx15("span", { className: cx("srow-lead"), children: jsx15(
        Checkbox,
        {
          checked: !!selected,
          onCheckedChange: (v) => onSelectedChange?.(v === true),
          "aria-label": selectLabel ?? (typeof subject === "string" ? subject : void 0)
        }
      ) }),
      jsx15("span", { className: cx("srow-lead"), children: avatarNode })
    ] }) : avatarNode ?? jsx15("span", {}),
    jsxs11("div", { className: cx("srow-main"), children: [
      jsxs11("div", { className: cx("srow-line t-body"), children: [
        jsx15("span", { className: cx("srow-subject"), children: subject }),
        jsx15(Codicon9, { name: "arrow-right", size: 12, className: cx("srow-arrow") }),
        typeof target === "string" ? jsx15(FolderChip, { folder: { id: target, name: target } }) : target
      ] }),
      jsxs11("div", { className: cx("srow-reason t-label"), children: [
        reason,
        meta.length ? jsxs11(Fragment7, { children: [
          " · ",
          meta.join(" · ")
        ] }) : null
      ] })
    ] }),
    jsx15("div", { className: cx("srow-actions"), children: status === "pending" ? jsxs11(Fragment7, { children: [
      onReject ? jsx15(Button6, { variant: "ghost", size: "icon-xs", "data-part": "suggestion-reject", "aria-label": t("kit.suggest.reject"), onClick: onReject, children: jsx15(Codicon9, { name: "close", size: 14 }) }) : null,
      onAccept ? jsx15(Button6, { variant: "secondary", size: "icon-xs", "data-part": "suggestion-accept", "aria-label": t("kit.suggest.accept"), onClick: onAccept, children: jsx15(Codicon9, { name: "check", size: 14 }) }) : null
    ] }) : jsxs11("span", { className: cx("srow-status t-label"), children: [
      jsx15(Codicon9, { name: status === "accepted" ? "check" : "close", size: 12 }),
      t(`kit.suggest.${status}`)
    ] }) })
  ] });
}
function SuggestionRowSkeleton({ selectable } = {}) {
  return jsxs11("div", { className: cx("srow"), "data-part": "suggestion-row", "data-skeleton": true, "aria-hidden": "true", "data-selectable": selectable ? "true" : void 0, children: [
    selectable ? jsxs11(Fragment7, { children: [
      jsx15("span", { className: cx("srow-lead") }),
      jsx15("span", { className: cx("srow-lead"), children: jsx15(ChannelAvatarSkeleton, { size: 28 }) })
    ] }) : jsx15(ChannelAvatarSkeleton, { size: 28 }),
    jsxs11("div", { className: cx("srow-main"), children: [
      jsxs11("div", { className: cx("srow-line t-body"), children: [
        jsx15(SkLines, { widths: ["96px"] }),
        jsx15(ChipSkeleton, { width: "72px" })
      ] }),
      jsx15("div", { className: cx("srow-reason t-label"), children: jsx15(SkLines, { widths: ["62%"] }) })
    ] }),
    jsx15("div", { className: cx("srow-actions") })
  ] });
}
function ApprovalCard({
  title,
  description,
  effects,
  children,
  confirmLabel,
  onConfirm,
  onCancel,
  cancelLabel,
  busy,
  tone = "destructive",
  autoFocus
}) {
  const t = useT();
  const titleId = useId2();
  const cancelRef = useRef6(null);
  useEffect7(() => {
    if (autoFocus) cancelRef.current?.focus();
  }, [autoFocus]);
  return jsxs11("section", { className: cx("approval"), "data-part": "approval", "aria-labelledby": titleId, children: [
    jsxs11("div", { className: cx("approval-head"), children: [
      jsx15("span", { className: cx("approval-icon"), "aria-hidden": "true", children: jsx15(Codicon9, { name: "shield", size: 15 }) }),
      jsxs11("div", { className: cx("approval-titles"), children: [
        jsx15("h3", { id: titleId, className: cx("approval-title t-head"), children: title }),
        description ? jsx15("p", { className: cx("approval-desc t-body"), children: description }) : null
      ] })
    ] }),
    jsx15("p", { className: cx("approval-label t-label"), children: t("kit.approval.what") }),
    jsx15("ol", { className: cx("approval-effects t-body"), "data-part": "approval-effects", children: effects.map((e, i) => jsx15("li", { children: e }, i)) }),
    children,
    jsxs11("div", { className: cx("approval-foot"), children: [
      jsx15(Button6, { ref: cancelRef, variant: "outline", size: "sm", "data-part": "approval-cancel", onClick: onCancel, children: cancelLabel ?? t("kit.approval.not_now") }),
      jsx15(
        Button6,
        {
          variant: tone === "destructive" ? "destructive" : "default",
          size: "sm",
          "data-part": "approval-confirm",
          loading: busy,
          disabled: busy,
          onClick: onConfirm,
          children: confirmLabel
        }
      )
    ] })
  ] });
}

// desktop-src/components/states.tsx
import { Button as Button7, Codicon as Codicon10, Loader } from "@hermes/plugin-sdk";

// desktop-src/lib/rest.ts
import { atom as atom9, host as host3, useMutation, useQuery, useValue as useValue8, queryClient } from "@hermes/plugin-sdk";
import { useEffect as useEffect8, useRef as useRef7 } from "react";
var TubeApiError = class extends Error {
  code;
  reason;
  details;
  /** true = the call never reached an envelope (network, Desktop 4xx/5xx, plugin off). */
  transport;
  constructor(error, transport = false) {
    super(error.message);
    this.name = "TubeApiError";
    this.code = error.code;
    if (error.reason !== void 0) this.reason = error.reason;
    if (error.details !== void 0) this.details = error.details;
    this.transport = transport;
  }
  toApiError() {
    return {
      code: this.code,
      message: this.message,
      ...this.reason !== void 0 ? { reason: this.reason } : {},
      ...this.details !== void 0 ? { details: this.details } : {}
    };
  }
};
function toApiError(error) {
  if (error instanceof TubeApiError) return error.toApiError();
  if (isApiError(error)) return error;
  const message = error instanceof Error ? error.message : String(error);
  return { code: "internal", message };
}
function isApiError(value) {
  return !!value && typeof value === "object" && typeof value.code === "string" && typeof value.message === "string";
}
var BARE_404 = /(?:^\s*|error:\s*)404\b|no such api endpoint|endpoint is likely missing/i;
var UNKNOWN_ROUTE = "unknown route";
var PLUGIN_NOT_FOUND = /plugin not found/i;
function isPluginAbsent(error) {
  if (!error) return false;
  if (error instanceof TubeApiError) return error.transport && PLUGIN_NOT_FOUND.test(error.message);
  const reason = error?.reason;
  if (reason && reason !== error) return isPluginAbsent(reason);
  const api = toApiError(error);
  return api.code === "internal" && PLUGIN_NOT_FOUND.test(api.message);
}
function isMissingRoute(error) {
  if (error instanceof TubeApiError) {
    if (error.transport) return BARE_404.test(error.message);
    return error.code === "not_found" && error.message === UNKNOWN_ROUTE;
  }
  const api = toApiError(error);
  return api.code === "not_found" && api.message === UNKNOWN_ROUTE;
}
function unwrapEnvelope(value) {
  if (value && typeof value === "object" && "ok" in value) {
    const env = value;
    if (env.ok === true) return env.data;
    if (env.ok === false && isApiError(env.error)) throw new TubeApiError(env.error);
  }
  throw new TubeApiError({ code: "internal", message: "invalid response envelope" });
}
function buildRestRequest(key, args = {}) {
  const space = key.indexOf(" ");
  const method = key.slice(0, space);
  const template = key.slice(space + 1);
  const path2 = template.replace(/\{(\w+)\}/g, (_m, name) => {
    const v = args.path?.[name];
    if (v === void 0 || v === null || v === "") {
      throw new TubeApiError({ code: "invalid", message: `missing path parameter "${name}" for ${key}` });
    }
    return encodeURIComponent(String(v));
  });
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(args.query ?? {})) {
    if (v === void 0 || v === null || v === "") continue;
    qs.append(k, Array.isArray(v) ? v.join(",") : String(v));
  }
  const q = qs.toString();
  return { method, path: q ? `${path2}?${q}` : path2 };
}
async function restLoose(key, args = {}, timeoutMs) {
  const { method, path: path2 } = buildRestRequest(key, args);
  const base = method === "GET" || args.body === void 0 ? { method } : { method, body: args.body };
  const opts = timeoutMs ? { ...base, timeoutMs } : base;
  let raw;
  try {
    raw = await getPluginContext().rest(path2, opts);
  } catch (error) {
    if (error instanceof TubeApiError) throw error;
    const message = error instanceof Error ? error.message : String(error);
    throw new TubeApiError({ code: "internal", message }, true);
  }
  const data = unwrapEnvelope(raw);
  if (method !== "GET") noteWrite(key, args, data);
  return data;
}
var writeListeners = /* @__PURE__ */ new Set();
function noteWrite(key, args, data) {
  if (!writeListeners.size) return;
  const write2 = { key, path: args.path ?? {}, data, scope: restScope() };
  for (const l of [...writeListeners]) {
    try {
      l(write2);
    } catch {
    }
  }
}
function onRestWrite(listener) {
  writeListeners.add(listener);
  return () => {
    writeListeners.delete(listener);
  };
}
function restCall(key, ...[args]) {
  return restLoose(key, args);
}
function restCallTimed(key, timeoutMs, ...[args]) {
  return restLoose(key, args, timeoutMs);
}
function restCallLoose(key, args) {
  return restLoose(key, args);
}
var NO_CONNECTION = atom9(null);
var NO_PROFILE = atom9("default");
function activeConnectionId() {
  const stated = host3.state?.connectionId?.get?.();
  if (typeof stated === "string" && stated) return stated;
  try {
    const id = typeof host3.activeConnectionId === "function" ? host3.activeConnectionId() : null;
    return typeof id === "string" && id ? id : null;
  } catch {
    return null;
  }
}
function scopeOf(connection, profile) {
  return `${connection ?? ""}::${typeof profile === "string" && profile.trim() || "default"}`;
}
function restScope() {
  return scopeOf(activeConnectionId(), host3.state?.profile?.get?.());
}
function useActiveConnectionId() {
  const stated = useValue8(host3.state?.connectionId ?? NO_CONNECTION);
  return typeof stated === "string" && stated || activeConnectionId();
}
function useRestScope() {
  const connection = useActiveConnectionId();
  const profile = useValue8(host3.state?.profile ?? NO_PROFILE);
  return scopeOf(connection, profile);
}
function restQueryKey(key, args, scope = restScope()) {
  return [PLUGIN_ID, "rest", key, args?.path ?? null, args?.query ?? null, scope];
}
function retryPolicy(failureCount, error) {
  return error instanceof TubeApiError && error.transport && failureCount < 2 && !isMissingRoute(error);
}
function useRest(key, args, options = {}) {
  const loose = args;
  const ri = options.refetchInterval;
  const scope = useRestScope();
  return useQuery({
    queryKey: restQueryKey(key, loose, scope),
    queryFn: () => restLoose(key, loose),
    enabled: options.enabled ?? true,
    staleTime: options.staleTime,
    retry: retryPolicy,
    refetchInterval: typeof ri === "function" ? (query) => ri(query.state.data, query.state.error) : ri
  });
}
var RETRY_BASE_MS = 2e3;
var RETRY_MAX_MS = 3e4;
function retryDelay(attempt) {
  return Math.min(RETRY_BASE_MS * 2 ** Math.max(0, attempt), RETRY_MAX_MS);
}
function useRetryOnError(query, enabled = true) {
  const attempt = useRef7(0);
  const refetch = useRef7(query.refetch);
  refetch.current = query.refetch;
  if (!query.isError && !query.isFetching) attempt.current = 0;
  const waiting = enabled && query.isError && !query.isFetching;
  useEffect8(() => {
    if (!waiting) return void 0;
    const id = setTimeout(() => {
      attempt.current += 1;
      void refetch.current();
    }, retryDelay(attempt.current));
    return () => clearTimeout(id);
  }, [waiting]);
}
function useLastError(query) {
  const last = useRef7(null);
  if (query.error) last.current = query.error;
  else if (query.data !== void 0 || !query.isFetching) last.current = null;
  return last.current;
}
function updateRestData(key, updater) {
  const scope = restScope();
  queryClient.setQueriesData(
    { queryKey: [PLUGIN_ID, "rest", key], predicate: (q) => q.queryKey[5] === scope },
    (old) => old === void 0 ? void 0 : updater(old)
  );
}
function invalidateRest(...keys) {
  if (!keys.length) return queryClient.invalidateQueries({ queryKey: [PLUGIN_ID] });
  return Promise.all(keys.map((k) => queryClient.invalidateQueries({ queryKey: [PLUGIN_ID, "rest", k] }))).then(
    () => void 0
  );
}
function invalidateRestExact(key, args) {
  return queryClient.invalidateQueries({ queryKey: restQueryKey(key, args) });
}

// desktop-src/components/states.tsx
import { Fragment as Fragment8, jsx as jsx16, jsxs as jsxs12 } from "react/jsx-runtime";
function LoadingState({ label, className, children }) {
  const t = useT();
  return jsx16("div", { className: withClass(cx("state"), className), "data-part": "loading", "aria-busy": "true", children: children ?? jsx16(Loader, { label: label ?? t("loading") }) });
}
function StateCopy({ slot, title, description }) {
  return jsxs12("div", { className: cx("state-copy"), "data-slot": `${slot}-state`, role: slot === "error" ? "alert" : void 0, children: [
    jsx16("p", { className: cx("state-title"), "data-slot": `${slot}-title`, children: title }),
    description ? jsx16("p", { className: cx("state-desc"), "data-slot": `${slot}-description`, children: description }) : null
  ] });
}
function EmptyView({ title, description, action, icon, compact }) {
  const t = useT();
  return jsxs12("div", { className: cx("state"), "data-part": "empty", "data-compact": compact ? "true" : void 0, children: [
    icon ? jsx16("span", { className: cx("state-icon"), "aria-hidden": "true", children: jsx16(Codicon10, { name: icon, size: 20 }) }) : null,
    jsx16(StateCopy, { slot: "empty", title: title ?? t("empty"), description }),
    action ? jsx16("div", { className: cx("state-actions"), children: action }) : null
  ] });
}
function ErrorView({
  error,
  onRetry,
  title,
  description,
  compact
}) {
  const t = useT();
  const api = toApiError(error);
  return jsxs12("div", { className: cx("state"), "data-part": "error", "data-tone": "error", "data-compact": compact ? "true" : void 0, children: [
    jsx16("span", { className: cx("state-icon"), "aria-hidden": "true", children: jsx16(Codicon10, { name: "error", size: 20 }) }),
    jsx16(StateCopy, { slot: "error", title: title ?? t("error_title"), description: description ?? errorText(t, api) }),
    onRetry ? jsx16("div", { className: cx("state-actions"), children: jsx16(Button7, { variant: "outline", size: "sm", onClick: onRetry, children: t("retry") }) }) : null
  ] });
}
function RpcUnavailableNotice({ className }) {
  const t = useT();
  return jsxs12("div", { className: withClass(cx("state"), className), "data-rpc-unavailable": true, "data-compact": "true", children: [
    jsx16("span", { className: cx("state-icon"), "aria-hidden": "true", children: jsx16(Codicon10, { name: "plug", size: 20 }) }),
    jsx16(StateCopy, { slot: "empty", title: t(MESSAGE_KEYS.openDesktopBackend) })
  ] });
}

// desktop-src/components/ext-update-dialog.tsx
import { Fragment as Fragment9, jsx as jsx17, jsxs as jsxs13 } from "react/jsx-runtime";
function dialogFrame(t, leader, onClose, phase, body) {
  return leader ? jsx17(DialogFrame, { title: t("pair.setup.update_action"), onClose, children: jsx17("div", { "data-part": "ext-update-dialog", "data-phase": phase, children: body }) }) : null;
}
function doneBody(t, open, bundled, onOk, list, failed) {
  const ok = jsx17(Button8, { "data-part": "ext-update-ok", onClick: onOk, children: t("pair.setup.ok") });
  return jsxs13(Stack, { gap: 3, children: [
    jsx17(EmptyView, { compact: true, icon: "pass-filled", title: t("pair.setup.updated_title"), description: t(open.unchanged ? "pair.setup.step_now_runs" : open.files ? "pair.setup.step_restored" : "pair.setup.step_updated", { version: bundled }), action: ok }),
    list,
    failedNote(t, failed)
  ] });
}
function stepsBody({ t, phase, open, inPlace, version, browser, text: text2, address, otherFolder, list, failed, reopen, go }) {
  const updated = phase === "reload";
  const steps = [
    {
      id: "files",
      label: `1. ${t(updated ? inPlace ? "pair.setup.step_in_place" : open?.files ? "pair.setup.step_restored" : "pair.setup.step_updated" : "pair.setup.step_update", { version })}`,
      status: updated ? "done" : phase === "busy" ? "running" : "waiting"
    },
    {
      id: "reload",
      label: `2. ${t("pair.setup.step_reload", { browser })}`,
      status: updated ? "running" : "waiting",
      detail: jsxs13(Fragment9, { children: [
        t("pair.setup.step_reload_detail"),
        jsx17(ExtPageArt, { kind: "reload", version }),
        updated ? otherFolder : null
      ] })
    }
  ];
  const busy = phase === "busy";
  return jsxs13(Stack, { gap: 3, children: [
    jsx17("p", { className: cx("t-body"), children: updated ? t(inPlace ? "update_banner.in_place" : "update_banner.updated") : text2 }),
    address ? jsx17("p", { className: cx("t-label"), children: address }) : null,
    jsx17(StepProgress, { steps, label: t("pair.setup.steps_label") }),
    list,
    failedNote(t, failed),
    jsx17(Stack, { direction: "row", gap: 2, wrap: true, children: updated ? jsxs13(Button8, { variant: "outline", size: "sm", "data-part": "ext-update-reopen", onClick: reopen.onClick, children: [
      jsx17(Codicon11, { name: "extensions", size: 14 }),
      reopen.label
    ] }) : jsxs13(Button8, { "data-part": "ext-update-go", loading: busy, disabled: busy, onClick: go, children: [
      jsx17(Codicon11, { name: "sync", size: 14 }),
      busy ? t("update_banner.busy") : t("pair.setup.update_open", { browser })
    ] }) })
  ] });
}
function noticeBody(t, phase, notice, retry5, path2, pathRow, list, failed) {
  const { props, text: text2, withPath } = notice;
  const action = phase === "not_ours" || phase === "error" ? { ...props.action, onClick: retry5 } : props.action;
  return jsxs13(Stack, { gap: 3, children: [
    jsxs13(Banner, { ...props, strong: false, action, children: [
      text2,
      withPath && path2 ? pathRow : null
    ] }),
    list,
    failedNote(t, failed)
  ] });
}

// desktop-src/components/ext-update-model.ts
import { useValue as useValue10 } from "@hermes/plugin-sdk";
import { useEffect as useEffect10, useRef as useRef8, useState as useState7 } from "react";

// desktop-src/lib/status.ts
import { atom as atom10, host as host4, useValue as useValue9 } from "@hermes/plugin-sdk";
import { useEffect as useEffect9, useState as useState6 } from "react";
function documentVisible() {
  return typeof document === "undefined" || document.visibilityState !== "hidden";
}
var $windowVisible = atom10(documentVisible());
var $status = atom10(null);
onShellReset(() => {
  $status.set(null);
  $windowVisible.set(documentVisible());
});
function bindWindowVisibility(ctx) {
  if (typeof document === "undefined") return;
  const update = () => $windowVisible.set(documentVisible());
  update();
  ctx.addEventListener(document, "visibilitychange", update);
}
function statusPollInterval(visible) {
  return visible ? STATUS_POLL_MS : false;
}
function useStatus(options = {}) {
  const visible = useValue9($windowVisible);
  return useRest("GET /status", {}, { refetchInterval: options.poll ? statusPollInterval(visible) : false });
}
var NOT_HERE = /\b404\b|not found|expected json|got html|plugin.*(disabled|not (installed|loaded|enabled))/i;
function pluginMissing(error, options = {}) {
  if (!error) return false;
  if (error instanceof TubeApiError) {
    if (error.code === "plugin_disabled") return options.disabled === true;
    return error.transport && NOT_HERE.test(error.message);
  }
  const api = toApiError(error);
  if (api.code === "plugin_disabled") return options.disabled === true;
  return api.code === "internal" && NOT_HERE.test(api.message);
}
var LOCAL_PLACE = { known: true, remote: false, name: null, local: null };
var UNKNOWN_PLACE = { known: false, remote: false, name: null, local: null };
var LOOPBACK = /^(localhost|127(?:\.\d{1,3}){3}|::1|\[::1\])$/i;
function hostnameOf(c) {
  if (typeof c.host === "string" && c.host.trim()) return c.host.trim();
  if (typeof c.url !== "string" || !c.url) return null;
  try {
    return new URL(c.url).hostname || null;
  } catch {
    return null;
  }
}
function placeOf(list, id) {
  const items = list.filter((c) => !!c && typeof c === "object" && typeof c.id === "string");
  const local = items.find((c) => c.kind === "local")?.label?.trim() || null;
  const conn = id ? items.find((c) => c.id === id) : items.find((c) => c.primary);
  if (!conn || !conn.kind || conn.kind === "local") return { known: true, remote: false, name: null, local };
  const address = hostnameOf(conn);
  if (address && LOOPBACK.test(address)) return { known: true, remote: false, name: null, local };
  return { known: true, remote: true, name: conn.label?.trim() || address || conn.kind, local };
}
function useGatewayPlace() {
  const key = useRestScope();
  const id = useActiveConnectionId();
  const listed = typeof host4.connections === "function";
  const [read2, setRead] = useState6(null);
  useEffect9(() => {
    if (typeof host4.connections !== "function") return void 0;
    let alive = true;
    let pending2;
    try {
      pending2 = Promise.resolve(host4.connections());
    } catch (error) {
      pending2 = Promise.reject(error);
    }
    pending2.then(
      (list) => {
        if (alive) setRead({ key, place: placeOf(Array.isArray(list) ? list : [], id) });
      },
      () => {
        if (alive) setRead({ key, place: LOCAL_PLACE });
      }
    );
    return () => {
      alive = false;
    };
  }, [key, id]);
  if (!listed) return LOCAL_PLACE;
  return read2?.key === key ? read2.place : UNKNOWN_PLACE;
}
function useExtensionSetupStatus(wanted = true, staleTime) {
  const place = useGatewayPlace();
  return useRest("GET /extension/setup", {}, { enabled: wanted && place.known && !place.remote, ...staleTime === void 0 ? {} : { staleTime } });
}

// desktop-src/components/ext-update-model.ts
function useExtUpdateModel() {
  const scope = useRestScope();
  const visible = useValue10($windowVisible);
  const stored = useValue10($extUpdateRun);
  const run = stored && stored.scope === scope ? stored : null;
  const storedDialog = useValue10($extUpdateDialog);
  const open = storedDialog && storedDialog.scope === scope ? storedDialog : null;
  const leader = useLeader("ext-update-dialog");
  const waiting = Boolean(run?.result) && !run?.error;
  const place = useGatewayPlace();
  const shippedRef = useRef8(null);
  const slow = place.known && !place.remote ? DEVICES_RECHECK_MS : false;
  const pace = (data) => {
    if (!visible) return false;
    if (open !== null) return RELOAD_POLL_MS;
    if (waiting && run && livingBrowserWaits(data?.items ?? [], shippedRef.current, run.at, Date.now())) return RELOAD_POLL_MS;
    return slow;
  };
  const devices = useRest("GET /devices", {}, { refetchInterval: pace });
  const [removed, setRemoved] = useState7(() => /* @__PURE__ */ new Set());
  const [failed, setFailed] = useState7(null);
  const items = (devices.data?.items ?? []).filter((d) => !removed.has(d.id));
  const nowMs = Date.now();
  const nowS = Math.floor(nowMs / 1e3);
  const wanted = items.some((d) => recentDevice(d, nowS) && d.ext_version !== void 0);
  const setup = useExtensionSetupStatus(wanted, 6e4);
  const bundled = setup.data?.bundled_version ?? null;
  const shipped = shippedOf(setup.data);
  shippedRef.current = shipped;
  const outdated = outdatedDevices(items, shipped, nowS);
  const input = {
    bundled: shipped,
    runAt: waiting && run ? run.at : null,
    // the folder holds the shipped version and its files (`update_available` with the same number: other files)
    folderCurrent: waiting || bundled !== null && setup.data?.installed_version === bundled && setup.data?.state !== "update_available",
    nowMs
  };
  const live = outdated.filter((d) => browserUpdateState(d, input) !== "silent");
  const silent = outdated.filter((d) => browserUpdateState(d, input) === "silent");
  const browsers = setup.data?.browsers ?? [];
  const named = namingOrder(live.length ? live : outdated, browsers);
  const online = useStatus().data?.devices_online;
  const lastOnline = useRef8(online);
  useEffect10(() => {
    if (lastOnline.current !== void 0 && online !== void 0 && lastOnline.current !== online) void devices.refetch();
    if (online !== void 0) lastOnline.current = online;
  }, [online]);
  const [, setTick] = useState7(0);
  const runAt = run?.at ?? null;
  useEffect10(() => {
    const left = runAt === null ? -1 : runAt + OTHER_FOLDER_HELP_AFTER_MS - Date.now();
    if (!waiting || left < 0) return void 0;
    return maybePluginContext()?.setTimeout(() => setTick((n) => n + 1), left + 1);
  }, [waiting, runAt]);
  const ticking = waiting && visible && live.length > 0;
  useEffect10(() => {
    if (!ticking) return void 0;
    return maybePluginContext()?.setInterval(() => setTick((n) => n + 1), RELOAD_POLL_MS);
  }, [ticking]);
  const known = devices.data !== void 0 && setup.data !== void 0 && bundled !== null;
  const current2 = known && live.length === 0;
  const settled = known && outdated.length === 0 && run !== null && !run.busy;
  const end = current2 && open !== null && !open.done ? dialogEnd(open.ids, items, shipped) : null;
  useEffect10(() => {
    if (settled) $extUpdateRun.set(null);
    const now = $extUpdateDialog.get();
    if (end && now?.scope === scope) $extUpdateDialog.set(end === "updated" ? { ...now, done: true } : null);
  }, [settled, end, scope]);
  return {
    scope,
    run,
    open,
    leader,
    place,
    items,
    nowMs,
    setupData: setup.data,
    bundled,
    shipped,
    outdated,
    input,
    live,
    silent,
    browsers,
    named,
    failed,
    setFailed,
    setRemoved
  };
}

// desktop-src/components/ext-update-strip.tsx
import { Fragment as Fragment10, jsx as jsx18, jsxs as jsxs14 } from "react/jsx-runtime";
function stripNotice({ t, tc: tc2, phase, named, shipped, bundled, inPlace, browser, address, otherFolder, version, reopen, show: show2 }) {
  let props;
  let text2 = null;
  let withPath = false;
  let art = null;
  const first = named[0] ?? null;
  const name = first?.name?.trim() || t("pair.unnamed");
  const files = first ? otherFiles(first, shipped) : false;
  const said = first ? files ? t("update_banner.offer_files", { name }) : t("update_banner.offer", { name, bundled }) : null;
  if (phase === "offer" || phase === "busy") {
    const self = named.every((d) => updatesItself(d, shipped));
    const label = phase === "busy" ? "update_banner.busy" : self ? "update_banner.other_way" : "pair.setup.update_action";
    props = { tone: "warning", strong: true, icon: "extensions", title: t("update_banner.title"), action: { label: t(label), onClick: show2 } };
    text2 = self ? `${said} ${t("update_banner.self")}` : said;
  } else if (phase === "reload") {
    props = { tone: "warning", strong: true, icon: "sync", title: t(inPlace ? "update_banner.in_place" : "update_banner.updated"), action: reopen };
    text2 = t("pair.setup.step_reload", { browser });
    if (address) text2 = jsxs14(Fragment10, { children: [
      text2,
      ". ",
      address
    ] });
    art = jsxs14(Fragment10, { children: [
      jsx18(ExtPageArt, { kind: "reload", size: "small", version }),
      otherFolder
    ] });
  } else if (phase === "other_folder") {
    props = { tone: "warning", strong: true, icon: "folder", title: t("update_banner.title"), action: reopen };
    text2 = t("update_banner.loads_other_folder", { browser });
    withPath = true;
  } else if (phase === "not_ours") {
    props = { tone: "warning", strong: true, icon: "folder", title: t("pair.setup.not_ours_title"), action: { label: t("pair.setup.check_again"), onClick: show2 } };
    text2 = t("pair.setup.not_ours_body");
    withPath = true;
  } else {
    props = { tone: "error", title: t("pair.setup.error_title"), action: { label: tc2("retry"), onClick: show2 } };
  }
  return { props, text: text2, withPath, art, summary: said };
}
function strongStrip(phase, { props, text: text2, withPath, art }, path2, pathRow) {
  return jsx18("div", { "data-part": "ext-update", "data-phase": phase, children: jsxs14(Banner, { ...props, children: [
    text2,
    withPath && path2 ? pathRow : null,
    art
  ] }) });
}
function summaryStrip(phase, t, { props, summary }) {
  const tone = props.tone === "error" ? "error" : "warning";
  return jsx18("div", { "data-part": "ext-update", "data-phase": phase, "data-summary": "true", children: jsx18(Banner, { tone, icon: tone === "error" ? void 0 : "extensions", title: t("update_banner.title"), children: summary }) });
}
function calmStrip(t, silentList, failed) {
  return jsx18("div", { "data-part": "ext-update", "data-phase": "silent", children: jsxs14(Banner, { tone: "info", icon: "debug-disconnect", children: [
    silentList,
    failedNote(t, failed)
  ] }) });
}
function stripStack(strong, calm) {
  return strong && calm ? jsxs14("div", { className: cx("banner-stack"), "data-part": "ext-update-stack", children: [
    strong,
    calm
  ] }) : strong ?? calm;
}

// desktop-src/components/ext-update-write.ts
function disconnectBrowser(d, { setRemoved, setFailed, unnamed }) {
  setFailed(null);
  setRemoved((s) => new Set(s).add(d.id));
  restCall("POST /devices/{id}/revoke", { path: { id: d.id } }).then(
    () => void invalidateRest("GET /devices", "GET /status"),
    () => {
      setRemoved((s) => {
        const next = new Set(s);
        next.delete(d.id);
        return next;
      });
      setFailed(d.name?.trim() || unnamed);
    }
  );
}
function sendSetup(first, { scope, key, outdated, shipped }) {
  const cur = $extUpdateRun.get();
  const mine = cur?.scope === scope ? cur : null;
  if (mine?.busy) return;
  const body = { open_folder: false };
  if (key) body.browser = key;
  const nowMs = Date.now();
  const alive = first ? outdated.filter((d) => browserAlive(d, nowMs)).map((d) => d.id) : mine?.alive ?? [];
  $extUpdateRun.set({ scope, busy: true, result: first ? null : mine?.result ?? null, error: null, at: mine?.at ?? nowMs, alive });
  const dlg = $extUpdateDialog.get();
  if (first && dlg?.scope === scope && !dlg.done) $extUpdateDialog.set({ ...dlg, ids: outdated.map((d) => d.id), files: outdated.some((d) => otherFiles(d, shipped)) });
  const settle = (patch2) => {
    const now = $extUpdateRun.get();
    if (now?.scope === scope) $extUpdateRun.set({ ...now, busy: false, ...patch2 });
  };
  restCall("POST /extension/setup", { body }).then(
    (out) => {
      const before2 = $extUpdateRun.get()?.result;
      settle(first ? { result: out, at: Date.now() } : { result: before2 ? { ...out, action: before2.action } : out });
      const now = $extUpdateDialog.get();
      if (first && now?.scope === scope && !now.done) $extUpdateDialog.set({ ...now, unchanged: out.action === "unchanged" });
      void invalidateRest("GET /extension/setup", "GET /devices");
    },
    (err) => {
      const api = toApiError(err);
      settle({ error: api.code === "conflict" && api.reason === "not_ours" ? "not_ours" : "generic" });
      void invalidateRest("GET /extension/setup");
    }
  );
}

// desktop-src/components/ext-update.tsx
import { Fragment as Fragment11, jsx as jsx19, jsxs as jsxs15 } from "react/jsx-runtime";
var OFF = { active: false, banner: null, dialog: null };
function useExtUpdate() {
  const t = useT("onboarding");
  const tc2 = useT();
  const m = useExtUpdateModel();
  const { scope, run, open, leader, place, items, nowMs, setupData, bundled, shipped, outdated, input, live, silent, browsers, named, failed } = m;
  const disconnect = (d) => disconnectBrowser(d, { setRemoved: m.setRemoved, setFailed: m.setFailed, unnamed: t("pair.unnamed") });
  const rows = browserRows(open?.ids, items, outdated, input);
  const list = jsx19(BrowserList, { rows, nowMs, onDisconnect: disconnect });
  const silentList = jsx19(BrowserList, { rows: silent.map((device) => ({ device, state: "silent" })), nowMs, onDisconnect: disconnect });
  const close = () => $extUpdateDialog.set(null);
  const frame = (phase2, body2) => dialogFrame(t, leader, close, phase2, body2);
  const calm = silent.length && !place.remote ? calmStrip(t, silentList, failed) : null;
  if (open?.done && bundled !== null) {
    const done = frame("done", doneBody(t, open, bundled, close, list, failed));
    if (!live.length) return { active: calm !== null, banner: calm, dialog: done };
  }
  if (!place.known || place.remote || bundled === null || !outdated.length) return OFF;
  if (!live.length) {
    if (!open) return { active: calm !== null, banner: calm, dialog: null };
  }
  const res = run?.result;
  const found = named.length ? installedBrowserOf(named[0], browsers) : null;
  const target = found ?? (res ? null : browsers[0] ?? null);
  const key = target?.key ?? null;
  const browser = target?.name ?? (res ? named[0]?.name?.trim() : void 0) ?? t("pair.setup.browser_generic");
  const send3 = (first) => sendSetup(first, { scope, key, outdated, shipped });
  const show2 = () => $extUpdateDialog.set({ scope, done: false, ids: outdated.map((d) => d.id) });
  const phase = extUpdatePhase({ run });
  const inPlace = res?.action === "unchanged";
  const helpShown = otherFolderHelp({ run, outdated: live, nowMs });
  const path2 = res?.path ?? setupData?.path ?? "";
  const version = res?.version || bundled;
  const reopen = { label: t("pair.setup.reopen"), onClick: () => send3(false) };
  const retry5 = () => send3(!res);
  const address = res?.opened.extensions_page === false ? jsxs15(Fragment11, { children: [
    t("pair.setup.open_yourself"),
    " ",
    jsx19("code", { className: cx("num"), children: target?.extensions_url ?? res.browser?.extensions_url ?? "chrome://extensions/" })
  ] }) : null;
  const pathRow = jsxs15("span", { className: cx("t-label"), children: [
    " ",
    jsx19("code", { className: cx("num"), "data-part": "ext-update-path", children: path2 }),
    " ",
    jsx19(CopyButton, { text: path2, label: t("pair.setup.copy_path") })
  ] });
  const otherFolder = helpShown ? jsxs15("span", { className: cx("t-label"), "data-part": "ext-update-other-folder", children: [
    t("update_banner.other_folder_if", { browser }),
    path2 ? pathRow : null
  ] }) : null;
  const notice = stripNotice({ t, tc: tc2, phase, named, shipped, bundled, inPlace, browser, address, otherFolder, version, reopen, show: show2 });
  const body = phase === "offer" || phase === "busy" || phase === "reload" ? stepsBody({ t, phase, open, inPlace, version, browser, text: notice.text, address, otherFolder, list, failed, reopen, go: () => send3(true) }) : noticeBody(t, phase, notice, retry5, path2, pathRow, list, failed);
  const strong = !live.length ? null : open ? summaryStrip(phase, t, notice) : strongStrip(phase, notice, path2, pathRow);
  const banner = stripStack(strong, calm);
  return {
    active: banner !== null,
    banner,
    dialog: open ? frame(phase, body) : null
  };
}
function ExtUpdateStrip() {
  const u = useExtUpdate();
  return jsxs15(Fragment11, { children: [
    u.banner ? jsx19("div", { className: cx("shell-strip"), "data-part": "shell-strip", children: u.banner }) : null,
    u.dialog
  ] });
}

// desktop-src/components/stale-screen.tsx
import { jsx as jsx20 } from "react/jsx-runtime";
function StaleScreenNotice() {
  const t = useT();
  return jsx20("div", { "data-part": "stale-screen", children: jsx20(Banner, { tone: "warning", strong: true, icon: "sync", action: { label: t("stale_screen.reload"), onClick: reloadScreen }, children: t("stale_screen.text") }) });
}
function StaleScreenStrip() {
  const stale = useStaleScreen();
  if (!stale) return null;
  return jsx20("div", { className: cx("shell-strip"), "data-part": "shell-strip", children: jsx20(StaleScreenNotice, {}) });
}

// desktop-src/components/SectionNav.tsx
import { Fragment as Fragment12, jsx as jsx21, jsxs as jsxs16 } from "react/jsx-runtime";
var SECTION_KEYS = PAGE_SECTIONS;
var WATCH_TAB_MAX = 28;
var SECTION_ICON = {
  home: "play-circle",
  manage: "list-flat",
  cleanup: "trash",
  watch: "play"
};
function BackButton() {
  const t = useT();
  const { canBack } = useNav();
  const label = t("sections.back");
  return jsx21(Tip3, { label: `${label} · ${backShortcutLabel()}`, children: jsx21(
    Button9,
    {
      variant: "ghost",
      size: "icon-sm",
      className: cx("secnav-back"),
      "data-part": "nav-back",
      "aria-label": label,
      "aria-keyshortcuts": backAriaShortcut(),
      disabled: !canBack,
      onClick: () => goBack(),
      children: jsx21(Codicon12, { name: "arrow-left", size: 15 })
    }
  ) });
}
function SectionNav({ current: forced }) {
  const t = useT();
  const nav = useNav();
  const watch = useValue11($watch);
  const current2 = forced ?? nav.current;
  const trackRef = useRef9(null);
  const label = (k) => t(`routes.${k}`);
  const hasWatch = !!watch && isSectionAvailable("watch");
  const watchTitle = hasWatch ? tabTitle(watch?.item?.video.title, t("routes.watch"), WATCH_TAB_MAX) : "";
  const go = (k) => showSection(k);
  const onKeyDown = (e) => {
    const buttons2 = [...trackRef.current?.querySelectorAll("button[data-section]") ?? []];
    const at = buttons2.indexOf(e.target);
    if (at < 0) return;
    let next = -1;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (at + 1) % buttons2.length;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (at - 1 + buttons2.length) % buttons2.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = buttons2.length - 1;
    if (next < 0) return;
    e.preventDefault();
    buttons2[next]?.focus();
  };
  const watchCurrent = current2 === "watch";
  return jsxs16("nav", { className: cx("secnav"), "data-part": "section-nav", "aria-label": t("sections.label"), children: [
    jsx21(BackButton, {}),
    jsxs16("span", { className: cx("secnav-brand t-head"), "data-part": "section-brand", children: [
      jsx21(Codicon12, { name: "play-circle", size: 15, className: cx("secnav-brand-icon") }),
      t("plugin_name")
    ] }),
    jsxs16("div", { className: cx("secnav-track"), "data-part": "section-tabs", ref: trackRef, onKeyDown, children: [
      SECTION_KEYS.map((k) => jsx21(
        "button",
        {
          type: "button",
          className: cx("bare secnav-item t-label"),
          "data-section": k,
          "aria-current": k === current2 ? "page" : void 0,
          tabIndex: k === current2 ? 0 : -1,
          onClick: () => go(k),
          children: label(k)
        },
        k
      )),
      hasWatch ? jsxs16("span", { className: cx("secnav-watch"), "data-part": "section-watch", "data-current": watchCurrent ? "true" : void 0, children: [
        jsxs16(
          "button",
          {
            type: "button",
            className: cx("bare secnav-item secnav-watch-item t-label"),
            "data-section": "watch",
            "aria-current": watchCurrent ? "page" : void 0,
            tabIndex: watchCurrent ? 0 : -1,
            title: watch?.item?.video.title ?? void 0,
            onClick: () => go("watch"),
            children: [
              jsx21(Codicon12, { name: SECTION_ICON.watch, size: 11, className: cx("secnav-watch-icon") }),
              jsx21("span", { className: cx("truncate"), children: watchTitle })
            ]
          }
        ),
        jsx21("button", { type: "button", className: cx("bare secnav-watch-close"), "data-part": "watch-close", "aria-label": t("sections.close_video"), title: t("sections.close_video"), onClick: () => closeWatch(), children: jsx21(Codicon12, { name: "close", size: 12 }) })
      ] }) : null
    ] }),
    jsx21("div", { className: cx("secnav-compact"), "data-part": "section-menu", children: jsxs16(DropdownMenu2, { children: [
      jsx21(DropdownMenuTrigger2, { asChild: true, children: jsxs16(
        Button9,
        {
          variant: "ghost",
          size: "sm",
          "data-part": "section-menu-trigger",
          "aria-label": t("sections.menu", { section: current2 === "watch" ? watchTitle : label(current2) }),
          children: [
            jsx21(Codicon12, { name: SECTION_ICON[current2], size: 14 }),
            jsx21("span", { className: cx("truncate"), children: current2 === "watch" ? watchTitle : label(current2) }),
            jsx21(Codicon12, { name: "chevron-down", size: 12 })
          ]
        }
      ) }),
      jsxs16(DropdownMenuContent2, { align: "start", children: [
        SECTION_KEYS.map((k) => jsxs16(DropdownMenuItem2, { "data-section": k, "aria-current": k === current2 ? "page" : void 0, onSelect: () => go(k), children: [
          jsx21(Codicon12, { name: k === current2 ? "check" : SECTION_ICON[k], size: 14 }),
          label(k)
        ] }, k)),
        hasWatch ? jsxs16(Fragment12, { children: [
          jsxs16(DropdownMenuItem2, { "data-section": "watch", "aria-current": watchCurrent ? "page" : void 0, onSelect: () => go("watch"), children: [
            jsx21(Codicon12, { name: watchCurrent ? "check" : SECTION_ICON.watch, size: 14 }),
            watchTitle
          ] }),
          jsx21(DropdownMenuSeparator2, {}),
          jsxs16(DropdownMenuItem2, { "data-part": "watch-close-menu", onSelect: () => closeWatch(), children: [
            jsx21(Codicon12, { name: "close", size: 14 }),
            t("sections.close_video")
          ] })
        ] }) : null
      ] })
    ] }) })
  ] });
}
function SectionFrame({ current: current2, children }) {
  const inShell = useInShell();
  if (inShell) return jsx21(Fragment12, { children });
  return jsxs16("div", { className: cx("sections"), "data-part": "sections", children: [
    jsx21(SectionNav, { current: current2 }),
    jsx21(StaleScreenStrip, {}),
    jsx21(ExtUpdateStrip, {}),
    children
  ] });
}
var MOUSE_BACK = 3;
function ShellPage({ sections }) {
  const { current: current2 } = useNav();
  const visited = useRef9(/* @__PURE__ */ new Set());
  if (current2 !== "watch") visited.current.add(current2);
  const onKeyDown = (e) => {
    if (e.defaultPrevented || !isBackShortcut(e)) return;
    if (goBack()) e.preventDefault();
  };
  const onMouseUp = (e) => {
    if (e.button === MOUSE_BACK && goBack()) e.preventDefault();
  };
  const Watch = sections.watch;
  return jsx21(InShellContext.Provider, { value: true, children: jsxs16("div", { className: cx("sections shell"), "data-part": "shell", "data-section": current2, onKeyDown, onMouseUp, children: [
    jsx21(SectionNav, { current: current2 }),
    jsx21(StaleScreenStrip, {}),
    jsx21(ExtUpdateStrip, {}),
    PAGE_SECTIONS.filter((k) => visited.current.has(k)).map((k) => {
      const Screen = sections[k];
      return jsx21("div", { className: cx("shell-section"), "data-part": "shell-section", "data-section": k, hidden: k !== current2, children: Screen ? jsx21(Screen, {}) : null }, k);
    }),
    current2 === "watch" && Watch ? jsx21("div", { className: cx("shell-section"), "data-part": "shell-section", "data-section": "watch", children: jsx21(Watch, {}) }, "watch") : null
  ] }) });
}

// desktop-src/components/ChannelRow.tsx
import { Checkbox as Checkbox2, Codicon as Codicon13 } from "@hermes/plugin-sdk";
import { createContext as createContext3, useContext as useContext4 } from "react";
import { jsx as jsx22, jsxs as jsxs17 } from "react/jsx-runtime";
var TableContext = createContext3({ selectable: false });

// desktop-src/components/Tree.tsx
import { Codicon as Codicon14 } from "@hermes/plugin-sdk";
import { useEffect as useEffect11, useRef as useRef10, useState as useState8 } from "react";
import { jsx as jsx23, jsxs as jsxs18 } from "react/jsx-runtime";
var ITEM = '[role="treeitem"]';
function visibleItems(root) {
  if (!root) return [];
  return [...root.querySelectorAll(ITEM)].filter(
    (el) => !el.parentElement?.closest('[role="treeitem"][aria-expanded="false"]') && !el.hasAttribute("data-skeleton")
  );
}
function focusItem(items, el) {
  if (!el) return;
  for (const it of items) it.tabIndex = it === el ? 0 : -1;
  el.focus();
}
function Tree({ label, children }) {
  const ref = useRef10(null);
  useEffect11(() => {
    const items = visibleItems(ref.current);
    if (!items.length || items.some((i) => i.tabIndex === 0)) return;
    const pick = items.find((i) => i.getAttribute("aria-selected") === "true") ?? items[0];
    pick.tabIndex = 0;
  });
  const onKeyDown = (e) => {
    const items = visibleItems(ref.current);
    const current2 = e.target.closest(ITEM);
    const i = current2 ? items.indexOf(current2) : -1;
    if (i < 0) return;
    let next;
    if (e.key === "ArrowDown") next = items[i + 1];
    else if (e.key === "ArrowUp") next = items[i - 1];
    else if (e.key === "Home") next = items[0];
    else if (e.key === "End") next = items[items.length - 1];
    else return;
    e.preventDefault();
    focusItem(items, next ?? current2 ?? void 0);
  };
  const onFocus = (e) => {
    const item = e.target.closest(ITEM);
    if (!item) return;
    for (const it of visibleItems(ref.current)) it.tabIndex = it === item ? 0 : -1;
  };
  return jsx23("ul", { ref, role: "tree", "aria-label": label, className: cx("tree"), "data-part": "tree", onKeyDown, onFocus, children });
}
function TreeItem({
  id,
  label,
  level = 1,
  icon,
  avatar,
  count: count2,
  expanded,
  onToggle,
  selected,
  onSelect,
  onDropItem,
  dropType = "text/plain",
  dragData: dragData2,
  actions,
  children
}) {
  const t = useT();
  const fmt = useFormatCount();
  const [over, setOver] = useState8(false);
  const expandable = !!onToggle || !!children;
  const isOpen = expandable ? !!expanded : void 0;
  const onKeyDown = (e) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === "Enter" || e.key === " ") {
      onSelect?.();
    } else if (e.key === "ArrowRight") {
      if (expandable && !expanded) onToggle?.();
      else if (expanded) (e.currentTarget.querySelector(`:scope > [role="group"] > ${ITEM}`) ?? void 0)?.focus();
      else return;
    } else if (e.key === "ArrowLeft") {
      if (expandable && expanded) onToggle?.();
      else e.currentTarget.parentElement?.closest(ITEM)?.focus();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const dropHandlers = onDropItem ? {
    onDragOver: (e) => {
      e.preventDefault();
      if (!over) setOver(true);
    },
    onDragLeave: () => setOver(false),
    onDrop: (e) => {
      e.preventDefault();
      setOver(false);
      const data = e.dataTransfer?.getData(dropType);
      if (data) onDropItem(data);
    }
  } : {};
  return jsxs18(
    "li",
    {
      role: "treeitem",
      "aria-level": level,
      "aria-expanded": isOpen,
      "aria-selected": !!selected,
      tabIndex: -1,
      className: cx("tree-item"),
      "data-part": "tree-item",
      "data-id": id,
      style: vars({ level }),
      onKeyDown,
      children: [
        jsxs18(
          "div",
          {
            className: cx("tree-row"),
            "data-part": "tree-row",
            "data-drop": over ? "true" : void 0,
            title: onDropItem && over ? t("kit.tree.drop") : void 0,
            onClick: onSelect,
            draggable: dragData2 ? true : void 0,
            onDragStart: dragData2 ? (e) => e.dataTransfer?.setData(dropType, dragData2) : void 0,
            ...dropHandlers,
            children: [
              expandable ? jsx23(
                "button",
                {
                  type: "button",
                  className: cx("bare tree-caret"),
                  tabIndex: -1,
                  "aria-label": expanded ? t("kit.tree.collapse") : t("kit.tree.expand"),
                  onClick: (e) => {
                    e.stopPropagation();
                    onToggle?.();
                  },
                  children: jsx23(Codicon14, { name: "chevron-right", size: 12 })
                }
              ) : jsx23("span", { className: cx("tree-spacer") }),
              avatar ? jsx23(ChannelAvatar, { title: avatar.title, thumb: avatar.thumb, size: 18 }) : icon ? jsx23(Codicon14, { name: icon, size: 14, className: cx("tree-icon") }) : null,
              jsx23("span", { className: cx("tree-label"), children: label }),
              actions ? jsx23("span", { className: cx("tree-actions"), children: actions }) : null,
              count2 ? jsx23("span", { className: cx("tree-count"), "aria-label": t("kit.tree.new_count", { count: fmt(count2) }), children: fmt(count2) }) : null
            ]
          }
        ),
        expandable && expanded && children ? jsx23("ul", { role: "group", className: cx("tree-group"), children }) : null
      ]
    }
  );
}
function TreeItemSkeleton({ level = 1, avatar }) {
  return jsx23("li", { className: cx("tree-item"), "data-skeleton": true, "aria-hidden": "true", style: vars({ level }), children: jsxs18("div", { className: cx("tree-row"), children: [
    jsx23("span", { className: cx("tree-spacer") }),
    avatar ? jsx23(ChannelAvatarSkeleton, { size: 18 }) : null,
    jsx23("span", { className: cx("tree-label"), children: jsx23(SkLines, { widths: [level > 1 ? "64%" : "48%"] }) })
  ] }) });
}

// desktop-src/components/welcome.tsx
import { Button as Button10, Codicon as Codicon15, CopyButton as CopyButton2, host as host7 } from "@hermes/plugin-sdk";
import { useEffect as useEffect14, useRef as useRef13, useState as useState10 } from "react";

// desktop-src/lib/jobs.ts
import { atom as atom11, useValue as useValue12 } from "@hermes/plugin-sdk";
import { useCallback as useCallback4, useEffect as useEffect13, useMemo, useRef as useRef12, useState as useState9 } from "react";

// desktop-src/lib/events.ts
import { host as host5 } from "@hermes/plugin-sdk";
import { useEffect as useEffect12, useRef as useRef11 } from "react";
function pluginEventType(name) {
  return `plugin.${PLUGIN_ID}.${name}`;
}
function subscribe(type, listener) {
  const handler = (event) => {
    try {
      listener(event?.payload);
    } catch {
    }
  };
  const ctx = maybePluginContext();
  if (ctx) return ctx.onEvent(type, handler);
  return host5.onEvent(type, handler);
}
function onTubeEvent(name, listener) {
  return subscribe(eventType(name), listener);
}
function onRawEvent(type, listener) {
  return subscribe(type, listener);
}
function useTubeEvents(names, listener, enabled = true) {
  const ref = useRef11(listener);
  ref.current = listener;
  const key = names.join("|");
  useEffect12(() => {
    if (!enabled) return;
    const offs = (key ? key.split("|") : []).map((n) => onTubeEvent(n, (p) => ref.current(n, p)));
    return () => {
      for (const off of offs) off();
    };
  }, [key, enabled]);
}

// desktop-src/lib/rpc.ts
import { gatewayActivationEpoch, host as host6 } from "@hermes/plugin-sdk";
var RPC_FALLBACK = {
  "job.cancel": { message: MESSAGE_KEYS.openDesktopBackend },
  "organize.run": { message: MESSAGE_KEYS.openDesktopBackend },
  "organize.accept": { message: MESSAGE_KEYS.openDesktopBackend },
  "organize.reject": { message: MESSAGE_KEYS.openDesktopBackend },
  "cleanup.scan": { message: MESSAGE_KEYS.openDesktopBackend },
  "cleanup.approve": { message: MESSAGE_KEYS.openDesktopBackend },
  "cleanup.resubscribe": { message: MESSAGE_KEYS.openDesktopBackend },
  "theme.create": { message: MESSAGE_KEYS.openDesktopBackend },
  "theme.save": { message: MESSAGE_KEYS.openDesktopBackend },
  "theme.refresh": { message: MESSAGE_KEYS.openDesktopBackend },
  "pair.start": { rest: "POST /pair/start" }
};
var capability = null;
var routed = null;
onShellReset(() => {
  capability = null;
  routed = null;
});
function profileNameFromId(id) {
  if (typeof id !== "string" || !id.trim()) return null;
  const text2 = id.trim();
  const parts2 = text2.split(/[\\/]+/).filter(Boolean);
  if (!/[\\/]/.test(text2)) return parts2[0] ?? null;
  const at = parts2.lastIndexOf("profiles");
  return at >= 0 && at === parts2.length - 2 ? parts2[at + 1] : "default";
}
function rpcCode(error) {
  const code = error?.code;
  return typeof code === "number" ? code : void 0;
}
function isMethodNotFound(error) {
  return rpcCode(error) === RPC_UNAVAILABLE_CODE;
}
function isTimeout(error) {
  const message = error instanceof Error ? error.message : String(error);
  return /time[d ]?\s*out/i.test(message);
}
function describeGateway() {
  const epoch = gatewayActivationEpoch();
  if (capability && capability.epoch === epoch) return capability.value;
  const value = host6.request("runtime.describe", {}, RPC_TIMEOUT_MS).then(
    (res) => ({
      rpc: Array.isArray(res?.capabilities) && res.capabilities.includes(RPC_CAPABILITY),
      profile: profileNameFromId(res?.profile_id)
    }),
    (error) => {
      if (isMethodNotFound(error)) return { rpc: false, profile: null };
      throw error;
    }
  );
  const entry = { epoch, value };
  capability = entry;
  value.catch(() => {
    if (capability === entry) capability = null;
  });
  return value;
}
function statedProfile() {
  const value = host6.state?.profile?.get?.();
  return typeof value === "string" && value.trim() ? value.trim() : null;
}
function selectedProfile() {
  return statedProfile() ?? "default";
}
async function profileCandidates(profile) {
  const out = [];
  if (typeof host6.profileRoutes === "function") {
    try {
      const routes = await host6.profileRoutes();
      const exact = routes.filter((r) => r.profile === profile);
      const target = routes.filter((r) => r.profile !== profile && r.targetProfile === profile);
      out.push(...exact, ...target);
    } catch {
    }
  }
  out.push(profile);
  return out;
}
function envelope(raw) {
  try {
    return { kind: "ok", data: unwrapEnvelope(raw) };
  } catch (error) {
    return { kind: "error", error: error instanceof TubeApiError ? error.toApiError() : toApiError(error) };
  }
}
function timeoutOutcome(error) {
  return { kind: "error", error: { code: "timeout", message: error instanceof Error ? error.message : "timeout" } };
}
async function viaProfileRoute(name, params) {
  if (typeof host6.requestProfile !== "function") return null;
  const epoch = gatewayActivationEpoch();
  const profile = selectedProfile();
  const known = routed && routed.epoch === epoch && routed.profile === profile ? routed.route : null;
  const candidates = known ? [known] : await profileCandidates(profile);
  let timedOut = null;
  for (const route of candidates) {
    try {
      const raw = await host6.requestProfile(route, rpcMethod(name), params, RPC_TIMEOUT_MS);
      routed = { epoch, profile, route };
      return envelope(raw);
    } catch (error) {
      if (isMethodNotFound(error)) continue;
      if (isTimeout(error)) timedOut = error;
      else if (rpcCode(error) !== void 0) return { kind: "error", error: toApiError(error) };
    }
  }
  routed = null;
  return timedOut ? timeoutOutcome(timedOut) : null;
}
async function viaFallback(name, params) {
  const fb = RPC_FALLBACK[name];
  if ("rest" in fb) {
    const body = params && typeof params === "object" && Object.keys(params).length ? params : void 0;
    try {
      const data = await restCallLoose(fb.rest, { body });
      return { kind: "ok", data };
    } catch (error) {
      return { kind: "error", error: toApiError(error) };
    }
  }
  return { kind: "unavailable", messageKey: fb.message };
}
async function callRpc(name, params) {
  if (routed && routed.epoch === gatewayActivationEpoch() && routed.profile === selectedProfile()) {
    const viaRoute = await viaProfileRoute(name, params);
    if (viaRoute) return viaRoute;
  }
  let gateway;
  try {
    gateway = await describeGateway();
  } catch (error) {
    return { kind: "error", error: toApiError(error) };
  }
  const selected = statedProfile();
  const elsewhere = gateway.profile !== null && selected !== null && gateway.profile !== selected;
  if (elsewhere || !gateway.rpc) return await viaProfileRoute(name, params) ?? viaFallback(name, params);
  let raw;
  try {
    raw = await host6.request(rpcMethod(name), params, RPC_TIMEOUT_MS);
  } catch (error) {
    if (isMethodNotFound(error)) return await viaProfileRoute(name, params) ?? viaFallback(name, params);
    if (isTimeout(error)) return timeoutOutcome(error);
    return { kind: "error", error: toApiError(error) };
  }
  return envelope(raw);
}

// desktop-src/lib/jobs.ts
var JOB_EVENTS = ["organize.done", "theme.progress", "theme.ready", "lists.ready", "cleanup.scanned"];
function isJobActive(job) {
  return !!job && (job.status === "queued" || job.status === "running");
}
function jobPollInterval(job, error) {
  if (error instanceof TubeApiError && !error.transport) return false;
  if (!job) return JOB_POLL_MS;
  return isJobActive(job) ? JOB_POLL_MS : false;
}
function useJob(jobId, events = JOB_EVENTS) {
  const id = jobId ?? "";
  const query = useRest("GET /jobs/{id}", { path: { id } }, { enabled: !!jobId, refetchInterval: jobPollInterval });
  useTubeEvents(
    events,
    (_name, payload) => {
      const p = payload;
      if (jobId && p && p.job === jobId) void invalidateRestExact("GET /jobs/{id}", { path: { id: jobId } });
    },
    !!jobId
  );
  return query;
}
var IDLE = { phase: "idle", jobId: null, error: null };
function useRpcJob(name, initialJobId) {
  const [local, setLocal] = useState9(
    initialJobId ? { phase: "tracking", jobId: initialJobId, error: null } : IDLE
  );
  const query = useJob(local.phase === "tracking" ? local.jobId : null);
  const job = query.data ?? null;
  const start = useCallback4(
    async (params) => {
      setLocal({ phase: "starting", jobId: null, error: null });
      const out = await callRpc(name, params);
      if (out.kind === "ok") {
        const accepted = out.data;
        if (accepted?.job?.id) setLocal({ phase: "tracking", jobId: accepted.job.id, error: null });
        else setLocal({ phase: "error", jobId: null, error: { code: "internal", message: "RPC returned no job" } });
      } else if (out.kind === "error") setLocal({ phase: "error", jobId: null, error: out.error });
      else setLocal({ phase: "unavailable", jobId: null, error: null });
    },
    [name]
  );
  const resume = useCallback4((jobId) => setLocal({ phase: "tracking", jobId, error: null }), []);
  const reset = useCallback4(() => setLocal(IDLE), []);
  useEffect13(() => {
    if (initialJobId) resume(initialJobId);
  }, [initialJobId, resume]);
  return useMemo(() => {
    const base = {
      jobId: local.jobId,
      job: local.phase === "tracking" ? job : null,
      progress: local.phase === "tracking" ? job?.progress ?? null : null,
      result: null,
      error: local.error,
      messageKey: null,
      start,
      resume,
      reset
    };
    if (local.phase === "unavailable") return { ...base, phase: "unavailable", messageKey: MESSAGE_KEYS.openDesktopBackend };
    if (local.phase !== "tracking") return { ...base, phase: local.phase };
    if (query.error && !(query.error instanceof TubeApiError && query.error.transport)) {
      return { ...base, phase: "error", error: toError(query.error) };
    }
    if (!job || isJobActive(job)) return { ...base, phase: "running" };
    if (job.status === "done") return { ...base, phase: "done", result: job.result };
    const err = job.error ?? {};
    return {
      ...base,
      phase: "error",
      error: { code: err.code ?? "internal", message: err.message ?? "job failed" }
    };
  }, [local, job, query.error, start, resume, reset]);
}
function toError(error) {
  return error instanceof TubeApiError ? error.toApiError() : { code: "internal", message: String(error) };
}
function jobError(job) {
  const err = job.error ?? {};
  return { code: err.code ?? "internal", message: err.message ?? "job failed" };
}
function useNowTicker(enabled, ms = 1e3) {
  const [now, setNow] = useState9(() => Date.now());
  useEffect13(() => {
    if (!enabled) return void 0;
    setNow(Date.now());
    return maybePluginContext()?.setInterval(() => setNow(Date.now()), ms);
  }, [enabled, ms]);
  return now;
}
function formatElapsed(ms) {
  const total = Math.max(0, Math.floor(ms / 1e3));
  const h = Math.floor(total / 3600);
  const m = Math.floor(total % 3600 / 60);
  const s = String(total % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}
var AI_STATUS_DEADLINE_MS = 4e3;
function isAiStatus(value) {
  return !!value && typeof value === "object" && typeof value.available === "boolean";
}
function useAiStatus(enabled = true) {
  const [status, setStatus] = useState9(null);
  useEffect13(() => {
    if (!enabled) return void 0;
    let alive = true;
    const deadline = setTimeout(() => {
      alive = false;
    }, AI_STATUS_DEADLINE_MS);
    restCall("GET /ai/status").then(
      (data) => {
        if (alive && isAiStatus(data)) setStatus(data);
      },
      () => void 0
      // 404, network, error envelope: "unknown"
    );
    return () => {
      alive = false;
      clearTimeout(deadline);
    };
  }, [enabled]);
  return status;
}
var THEME_PENDING_KEY = "theme.pending";
var THEME_PENDING_MAX_AGE_MS = 7 * 864e5;
var $themePendingRev = atom11(0);
function themeStorage() {
  try {
    return maybePluginContext()?.storage ?? null;
  } catch {
    return null;
  }
}
function readThemePending(now = Date.now()) {
  try {
    const v = themeStorage()?.get(THEME_PENDING_KEY, null);
    if (!v || typeof v !== "object" || typeof v.jobId !== "string" || !v.jobId) return null;
    if (typeof v.at !== "number" || now - v.at > THEME_PENDING_MAX_AGE_MS) return null;
    return {
      jobId: v.jobId,
      query: typeof v.query === "string" ? v.query : "",
      at: v.at,
      counts: v.counts && typeof v.counts === "object" ? v.counts : void 0,
      params: v.params && typeof v.params === "object" && typeof v.params.query === "string" ? v.params : void 0,
      seen: v.seen === true ? true : void 0
    };
  } catch {
    return null;
  }
}
function writeThemePending(p) {
  try {
    themeStorage()?.set(THEME_PENDING_KEY, p);
  } catch {
  }
  $themePendingRev.set($themePendingRev.get() + 1);
}
function clearThemePending() {
  try {
    themeStorage()?.remove(THEME_PENDING_KEY);
  } catch {
  }
  $themePendingRev.set($themePendingRev.get() + 1);
}
var announced = /* @__PURE__ */ new Set();
onShellReset(() => announced.clear());
function useThemeBuild(onEnd) {
  const rev = useValue12($themePendingRev);
  const pending2 = useMemo(() => readThemePending(), [rev]);
  const activeQ = useRest("GET /jobs", { query: { kind: "theme" } });
  const active = (activeQ.data?.items ?? []).find((j) => isJobActive(j)) ?? null;
  const trackedId = pending2 && !pending2.seen ? pending2.jobId : active?.id ?? null;
  const jobQ = useJob(trackedId);
  const polled = jobQ.data ?? null;
  const job = polled && polled.id === trackedId ? polled : active && active.id === trackedId ? active : null;
  const endRef = useRef12(onEnd);
  endRef.current = onEnd;
  const gone = jobQ.error instanceof TubeApiError && !jobQ.error.transport;
  useEffect13(() => {
    if (!trackedId) return;
    const mine2 = pending2?.jobId === trackedId ? pending2 : null;
    if (gone) {
      if (mine2) writeThemePending({ ...mine2, seen: true });
      return;
    }
    if (!job || isJobActive(job) || announced.has(job.id)) return;
    announced.add(job.id);
    const dialogOpen = $dialogStack.get().some((d) => d.id === "theme");
    const query = mine2?.query ?? "";
    if (job.status === "done") {
      if (mine2) writeThemePending({ ...mine2, seen: true });
      if (!dialogOpen) endRef.current?.({ kind: "ready", jobId: job.id, query });
      return;
    }
    const error = jobError(job);
    if (mine2) clearThemePending();
    if (!dialogOpen && error.code !== "cancelled") endRef.current?.({ kind: "failed", jobId: job.id, query, error, params: mine2?.params ?? null });
  }, [trackedId, job, gone, pending2]);
  if (!trackedId || !job || !isJobActive(job)) return null;
  const mine = pending2?.jobId === job.id ? pending2 : null;
  return {
    jobId: job.id,
    query: mine?.query ?? "",
    startedAt: mine?.at ?? job.created_at * 1e3,
    progress: job.progress ?? null
  };
}
async function retryThemeBuild(params, query) {
  const out = await callRpc("theme.create", params).catch(() => null);
  const id = out && out.kind === "ok" ? out.data?.job?.id : null;
  if (!id) return false;
  writeThemePending({ jobId: id, query, at: Date.now(), counts: {}, params });
  void invalidateRestExact("GET /jobs", { query: { kind: "theme" } });
  return true;
}

// desktop-src/components/welcome.tsx
import { Fragment as Fragment13, jsx as jsx24, jsxs as jsxs19 } from "react/jsx-runtime";
function PathGroup({ children, label }) {
  return jsx24("div", { className: cx("paths"), "data-part": "paths", role: "group", "aria-label": label, children });
}
function Hero({ icon, title, tagline, description }) {
  return jsxs19("header", { className: cx("hero"), "data-part": "hero", children: [
    icon ? jsx24("span", { className: cx("hero-mark"), "aria-hidden": "true", children: jsx24(Codicon15, { name: icon, size: 22 }) }) : null,
    jsx24("h1", { className: cx("hero-title t-title"), children: title }),
    tagline ? jsx24("p", { className: cx("hero-tagline t-head"), children: tagline }) : null,
    description ? jsx24("p", { className: cx("hero-desc t-body"), children: description }) : null
  ] });
}
function PathCard({ icon, title, description, actionLabel, onAction, primary, recommended, hint }) {
  const t = useT();
  return jsxs19("article", { className: cx("path"), "data-part": "path-card", "data-primary": primary ? "true" : "false", "data-recommended": recommended ? "true" : void 0, children: [
    jsxs19("div", { className: cx("path-top"), children: [
      jsx24("span", { className: cx("path-icon"), "data-part": "path-icon", "aria-hidden": "true", children: jsx24(Codicon15, { name: icon, size: 20 }) }),
      recommended ? jsxs19("span", { className: cx("path-badge t-label"), "data-part": "path-badge", children: [
        jsx24(Codicon15, { name: "star-full", size: 11, className: cx("path-badge-icon") }),
        t("kit.path.recommended")
      ] }) : null
    ] }),
    jsx24("h3", { className: cx("path-title t-head"), "data-part": "path-title", children: title }),
    jsx24("p", { className: cx("path-desc t-body"), "data-part": "path-desc", children: description }),
    jsxs19("div", { className: cx("path-foot"), "data-part": "path-foot", children: [
      jsx24(Button10, { variant: primary ? "default" : "outline", size: "sm", onClick: onAction, children: actionLabel }),
      hint ? jsx24("span", { className: cx("path-hint t-label"), children: hint }) : null
    ] })
  ] });
}
function mmss(totalSeconds) {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}
function PairingCode({ code, expiresAt: expiresAt2, onRegenerate, label }) {
  const t = useT();
  const now = useNowTicker(true);
  const [total] = useState10(() => Math.max(1, expiresAt2 - Date.now()));
  const left = Math.max(0, Math.ceil((expiresAt2 - now) / 1e3));
  const expired = left <= 0;
  const digits = code.padEnd(6, " ").slice(0, 6).split("");
  const title = label ?? t("kit.pairing.label");
  const digit = (d, i) => jsx24("span", { className: cx("code-digit"), "data-part": "code-digit", "aria-hidden": "true", children: d }, i);
  return jsxs19("div", { className: cx("pairing"), "data-part": "pairing", "data-expired": expired ? "true" : "false", children: [
    jsx24("p", { className: cx("pairing-label t-label"), children: title }),
    jsxs19("div", { className: cx("code"), role: "img", "aria-label": `${title}: ${digits.join(" ")}`, children: [
      digits.slice(0, 3).map(digit),
      jsx24("span", { className: cx("code-sep"), "aria-hidden": "true" }),
      digits.slice(3).map((d, i) => digit(d, i + 3))
    ] }),
    jsx24("div", { className: cx("pairing-foot t-label"), children: expired ? jsxs19(Fragment13, { children: [
      jsx24("span", { children: t("kit.pairing.expired") }),
      onRegenerate ? jsxs19(Button10, { variant: "outline", size: "xs", "data-part": "pairing-regenerate", onClick: onRegenerate, children: [
        jsx24(Codicon15, { name: "refresh", size: 12 }),
        t("kit.pairing.regenerate")
      ] }) : null
    ] }) : jsxs19(Fragment13, { children: [
      jsx24("span", { className: cx("pairing-bar"), "aria-hidden": "true", children: jsx24("span", { className: cx("pairing-bar-fill"), style: vars({ left: `${Math.round(left * 1e3 / total * 100)}%` }) }) }),
      jsx24("span", { className: cx("num"), children: t("kit.pairing.expires", { time: mmss(left) }) }),
      jsx24(CopyButton2, { text: code, label: t("kit.pairing.copy") })
    ] }) })
  ] });
}
function PairingCodeSkeleton() {
  return jsxs19("div", { className: cx("pairing"), "data-part": "pairing", "data-skeleton": true, "aria-busy": "true", children: [
    jsx24("p", { className: cx("pairing-label t-label"), "aria-hidden": "true", children: jsx24(SkLines, { widths: ["96px"] }) }),
    jsxs19("div", { className: cx("code"), "aria-hidden": "true", children: [
      [0, 1, 2].map((i) => jsx24("span", { className: cx("code-digit"), "data-part": "code-digit" }, i)),
      jsx24("span", { className: cx("code-sep") }),
      [3, 4, 5].map((i) => jsx24("span", { className: cx("code-digit"), "data-part": "code-digit" }, i))
    ] })
  ] });
}
function useDemoLoaded() {
  const demo = useRest("GET /demo", {});
  return demo.data?.loaded === true;
}
function DemoClearReview({ onConfirm, onCancel, busy }) {
  const t = useT();
  return jsx24(
    ApprovalCard,
    {
      title: t("kit.demo.review_title"),
      description: t("kit.demo.review_desc"),
      effects: [t("kit.demo.effect_channels"), t("kit.demo.effect_folders"), t("kit.demo.effect_keep")],
      confirmLabel: t("kit.demo.confirm"),
      onConfirm,
      onCancel,
      busy,
      autoFocus: true
    }
  );
}
function DemoNotice() {
  const t = useT();
  const [step, setStep] = useState10("idle");
  const mounted = useRef13(true);
  useEffect14(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const clear = () => {
    setStep("busy");
    restCall("POST /demo/clear").then(
      () => {
        host7.notify({ kind: "success", message: t("kit.demo.cleared") });
        if (mounted.current) setStep("done");
        void invalidateRest();
      },
      () => {
        if (mounted.current) setStep("failed");
      }
    );
  };
  if (step === "done") return null;
  if (step === "review" || step === "busy") {
    return jsx24("div", { "data-part": "demo-review", children: jsx24(DemoClearReview, { busy: step === "busy", onConfirm: clear, onCancel: () => setStep("idle") }) });
  }
  if (step === "failed") {
    return jsx24(Banner, { tone: "error", action: { label: t("retry"), onClick: () => setStep("review") }, children: t("kit.demo.clear_failed") });
  }
  return jsx24(Banner, { tone: "info", icon: "beaker", action: { label: t("kit.demo.clear"), onClick: () => setStep("review") }, children: t("kit.demo.notice") });
}
function withDemoNotice(demoLoaded, banner) {
  if (!demoLoaded) return banner;
  if (!banner) return jsx24(DemoNotice, {});
  return jsxs19("div", { className: cx("banner-stack"), "data-part": "banner-stack", children: [
    jsx24(DemoNotice, {}),
    banner
  ] });
}

// desktop-src/components/WhyBadge.tsx
import { Badge as Badge2, Codicon as Codicon16 } from "@hermes/plugin-sdk";
import { jsx as jsx25, jsxs as jsxs20 } from "react/jsx-runtime";

// desktop-src/lib/texts.ts
import { atom as atom12, useValue as useValue13 } from "@hermes/plugin-sdk";
import { useEffect as useEffect15 } from "react";
var TEXTS_RETRY_MS = 600;
var TEXTS_CONFIRM_MS = 5e3;
var TEXTS_CONFIRM_STEPS_MS = [150, 300, 600, 1e3];
var IDLE2 = { status: "idle", error: null, version: null };
function initial() {
  return Object.fromEntries(LOCALES.map((l) => [l, IDLE2]));
}
var $texts = atom12(initial());
var loaded = {};
var inflight = {};
var generation = 0;
setLoadedEnglish(() => loaded.en);
onShellReset(() => {
  generation++;
  for (const l of LOCALES) {
    delete loaded[l];
    delete inflight[l];
  }
  $texts.set(initial());
});
function setState(folder, next) {
  $texts.set({ ...$texts.get(), [folder]: next });
}
function textsState(folder) {
  return $texts.get()[folder];
}
function isPlainObject(value) {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function acceptTexts(folder, data, ctx = maybePluginContext()) {
  if (!isPlainObject(data) || data.locale !== folder || !isPlainObject(data.namespaces)) {
    throw new TubeApiError({ code: "internal", message: `invalid texts answer for ${folder}` });
  }
  const namespaces = {};
  for (const [ns, tree] of Object.entries(data.namespaces)) {
    if (isPlainObject(tree)) namespaces[ns] = tree;
  }
  loaded[folder] = namespaces;
  if (typeof ctx?.i18n?.register === "function") ctx.i18n.register(bundlesFor(folder, namespaces));
  setState(folder, { status: "ready", error: null, version: typeof data.version === "string" ? data.version : null });
}
var wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
var TextsNeedRestart = class extends Error {
  constructor(reason = null) {
    super("the running Hermes has no route for the interface texts yet");
    this.reason = reason;
    this.name = "TextsNeedRestart";
  }
  reason;
};
async function textsFromStatus(folder, gen) {
  const end = Date.now() + TEXTS_CONFIRM_MS;
  for (let ask = 0; ; ask++) {
    let data;
    try {
      data = await restCall("GET /status", { query: { texts: folder } });
    } catch (e) {
      if (isMissingRoute(e) && !isPluginAbsent(e)) throw new TextsNeedRestart(e);
      throw e;
    }
    if (gen !== generation) return null;
    noteStatus(data);
    const texts = isPlainObject(data) ? data.texts : void 0;
    if (texts !== void 0 && texts !== null) return texts;
    const step = TEXTS_CONFIRM_STEPS_MS[Math.min(ask, TEXTS_CONFIRM_STEPS_MS.length - 1)];
    if (Date.now() + step > end) throw new TextsNeedRestart();
    await wait(step);
    if (gen !== generation) return null;
  }
}
function ensureTexts(folder) {
  const state = textsState(folder);
  if (state.status === "ready") return Promise.resolve();
  const running = inflight[folder];
  if (running) return running;
  const gen = generation;
  setState(folder, { ...state, status: "loading", error: null });
  const run = (async () => {
    let error = null;
    let viaStatus = false;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt > 0) await wait(TEXTS_RETRY_MS);
      if (gen !== generation) return;
      try {
        if (!viaStatus) {
          try {
            const data2 = await restCall("GET /texts", { query: { locale: folder } });
            if (gen !== generation) return;
            acceptTexts(folder, data2);
            return;
          } catch (e) {
            if (!isMissingRoute(e) || isPluginAbsent(e)) throw e;
            viaStatus = true;
          }
        }
        const data = await textsFromStatus(folder, gen);
        if (data === null || gen !== generation) return;
        acceptTexts(folder, data);
        return;
      } catch (e) {
        error = e;
        if (e instanceof TextsNeedRestart || isPluginAbsent(e)) break;
      }
    }
    if (gen === generation) setState(folder, { ...textsState(folder), status: "error", error });
  })().finally(() => {
    if (inflight[folder] === run) delete inflight[folder];
  });
  inflight[folder] = run;
  return run;
}
function retryTexts(folder) {
  if (textsState(folder).status === "error") setState(folder, { ...textsState(folder), status: "idle" });
  return ensureTexts(folder);
}
function useTexts(folder) {
  const all = useValue13($texts);
  const state = all[folder];
  const status = state.status;
  useEffect15(() => {
    if (status === "idle") void ensureTexts(folder);
  }, [folder, status]);
  return state;
}
function isOlderPlugin(error) {
  return error instanceof TextsNeedRestart;
}

// desktop-src/components/TextsGate.tsx
import { Fragment as Fragment14, jsx as jsx26 } from "react/jsx-runtime";
function TextsGate({ children, quiet }) {
  const folder = localeFolder(useLocale());
  const state = useTexts(folder);
  const t = useT();
  const stale = useStaleScreen();
  const place = useGatewayPlace();
  if (state.status === "ready") return jsx26(Fragment14, { children });
  if (quiet) return null;
  if (state.status === "error" && stale) {
    return jsx26("div", { "data-part": "texts-gate", "data-state": "stale", children: jsx26(StaleScreenNotice, {}) });
  }
  if (state.status === "error") {
    const absent = isPluginAbsent(state.error);
    const name = place.remote ? place.name : place.local;
    const description = absent ? name ? t("plugin_absent", { name }) : t("plugin_absent_unnamed") : t(isOlderPlugin(state.error) ? "update_restart" : "texts_unavailable");
    return jsx26("div", { "data-part": "texts-gate", "data-state": absent ? "absent" : "error", children: jsx26(
      ErrorView,
      {
        error: state.error,
        title: t("error_title"),
        description,
        onRetry: () => void retryTexts(folder)
      }
    ) });
  }
  return jsx26("div", { "data-part": "texts-gate", "data-state": "loading", children: jsx26(LoadingState, {}) });
}

// desktop-src/chat/actions.ts
import { host as host8 } from "@hermes/plugin-sdk";

// desktop-src/lib/video-actions.ts
import { atom as atom13, useValue as useValue14 } from "@hermes/plugin-sdk";
var VIDEO_ACTIONS = ["watched", "later", "archive", "up", "down"];
var isVideoAction = (a) => VIDEO_ACTIONS.includes(a);
function changeFor(action, item, prior) {
  const back = (on) => prior && prior !== on ? prior : "seen";
  switch (action) {
    case "watched":
      return item.state === "watched" ? { change: { state: back("watched") }, toast: "toast.unwatched" } : { change: { state: "watched" }, toast: "toast.watched" };
    case "later":
      return item.state === "later" ? { change: { state: back("later") }, toast: "toast.unlater" } : { change: { state: "later" }, toast: "toast.later" };
    case "archive":
      return item.state === "archived" ? { change: { state: back("archived") }, toast: "toast.unarchived" } : { change: { state: "archived" }, toast: "toast.archived" };
    case "up":
      return item.reaction === "up" ? { change: { reaction: null }, toast: "toast.reaction_cleared" } : { change: { reaction: "up" }, toast: "toast.up" };
    case "down":
      return item.reaction === "down" ? { change: { reaction: null }, toast: "toast.reaction_cleared" } : { change: { reaction: "down" }, toast: "toast.down" };
  }
}
var STATE_OF = { watched: "watched", later: "later", archive: "archived" };
function inverseOf(change, before2) {
  const out = {};
  if ("state" in change) out.state = before2.state;
  if ("reaction" in change) out.reaction = before2.reaction;
  return out;
}
function asLayer(change) {
  const l = {};
  if (change.state !== void 0) l.state = change.state;
  if ("reaction" in change) l.reaction = change.reaction ?? null;
  return l;
}
function planVideoAction(priors3, action, id, current2) {
  const memo2 = `${id}:${action}`;
  const prevPrior = priors3.get(memo2);
  const { change, toast } = changeFor(action, current2, prevPrior);
  if (change.state !== void 0) {
    if (change.state === STATE_OF[action]) priors3.set(memo2, current2.state);
    else priors3.delete(memo2);
  }
  return {
    change,
    toast,
    inverse: inverseOf(change, { state: current2.state, reaction: current2.reaction }),
    restore: () => {
      if (prevPrior === void 0) priors3.delete(memo2);
      else priors3.set(memo2, prevPrior);
    }
  };
}
var $playlistPick = atom13(null);
onShellReset(() => {
  $playlistPick.set(null);
});
function openPlaylistPicker(item) {
  $playlistPick.set({ item });
}
function closePlaylistPicker() {
  if ($playlistPick.get() !== null) $playlistPick.set(null);
}
function usePlaylistPick() {
  return useValue14($playlistPick);
}
var PLAYLIST_ORIGIN = "playlist";
function playAll(playlist, items) {
  const first = items[0];
  if (!first) return false;
  const origin = { kind: PLAYLIST_ORIGIN, id: playlist.id, label: playlist.name };
  if (!watchVideo(first.video.id, { item: first, list: items, source: playlist.name, origin })) openOnYouTube(first.video.id);
  return true;
}
function openFromPlaylist(playlist, items, item) {
  const from = { item, list: items, source: playlist.name, origin: { kind: PLAYLIST_ORIGIN, id: playlist.id, label: playlist.name } };
  openVideo(item.video.id, from);
}

// desktop-src/chat/videos.ts
import { atom as atom14, useValue as useValue15 } from "@hermes/plugin-sdk";
import { useEffect as useEffect16 } from "react";
var BATCH_MAX = 50;
var STALE_MS = 6e4;
var $chatVideos = atom14({});
var $chatOverlay = atom14({});
var pending = /* @__PURE__ */ new Set();
var inFlight = /* @__PURE__ */ new Set();
var scheduled = false;
var generation2 = 0;
onShellReset(() => {
  generation2++;
  pending.clear();
  inFlight.clear();
  scheduled = false;
  $chatVideos.set({});
  $chatOverlay.set({});
});
function patch(next) {
  $chatVideos.set({ ...$chatVideos.get(), ...next });
}
async function fetchChunk(ids) {
  const gen = generation2;
  const now = Date.now();
  try {
    const data = await restCall("GET /videos", { query: { ids: ids.join(",") } });
    if (gen !== generation2) return;
    const found = /* @__PURE__ */ new Map();
    for (const it of data?.items ?? []) if (it?.video?.id) found.set(it.video.id, it);
    const next = {};
    for (const id of ids) {
      const it = found.get(id);
      next[id] = it ? { status: "ready", item: it, at: now } : { status: "unknown", at: now };
    }
    patch(next);
  } catch (error) {
    if (gen !== generation2) return;
    const err = toApiError(error);
    const current2 = $chatVideos.get();
    const next = {};
    for (const id of ids) if (current2[id]?.status !== "ready") next[id] = { status: "error", error: err, at: now };
    patch(next);
  } finally {
    if (gen === generation2) for (const id of ids) inFlight.delete(id);
  }
}
function flushPending() {
  scheduled = false;
  const ids = [...pending].filter((id) => !inFlight.has(id));
  pending.clear();
  for (const id of ids) inFlight.add(id);
  for (let i = 0; i < ids.length; i += BATCH_MAX) void fetchChunk(ids.slice(i, i + BATCH_MAX));
}
function requestChatVideos(ids, options = {}) {
  const fresh = ids.filter((id) => !inFlight.has(id) && !pending.has(id));
  if (!fresh.length) return;
  if (!options.silent) {
    const next = {};
    for (const id of fresh) next[id] = { status: "loading" };
    patch(next);
  }
  for (const id of fresh) pending.add(id);
  if (!scheduled) {
    scheduled = true;
    queueMicrotask(flushPending);
  }
}
function retryFailedChatVideos() {
  const failed = Object.entries($chatVideos.get()).filter(([, e]) => e.status === "error").map(([id]) => id);
  requestChatVideos(failed);
}
function useChatVideo(id) {
  const all = useValue15($chatVideos);
  const entry = all[id];
  useEffect16(() => {
    const current2 = $chatVideos.get()[id];
    if (!current2) requestChatVideos([id]);
    else if (current2.status !== "loading" && Date.now() - current2.at > STALE_MS) requestChatVideos([id], { silent: current2.status === "ready" });
  }, [id]);
  return entry ?? { status: "loading" };
}
function setChatLayer(id, layer) {
  const next = { ...$chatOverlay.get() };
  if (layer && Object.keys(layer).length) next[id] = layer;
  else delete next[id];
  $chatOverlay.set(next);
}
function applyLayer(item, layer) {
  if (!layer) return item;
  const state = layer.state ?? item.state;
  return {
    ...item,
    state,
    reaction: layer.reaction !== void 0 ? layer.reaction : item.reaction,
    is_new: item.is_new && state === "new"
  };
}
function useChatLayer(id) {
  return useValue15($chatOverlay)[id];
}

// desktop-src/chat/actions.ts
var CHAT_SHORTCUTS = { l: "later", w: "watched", o: "open" };
var UNDO_MS = 7e3;
var priors = /* @__PURE__ */ new Map();
onShellReset(() => priors.clear());
var send = (id, change) => restCall("POST /videos/state", { body: { video_ids: [id], ...change } });
function runChatAction(action, raw, t, tc2) {
  const id = raw.video.id;
  if (action === "open") {
    openVideo(id);
    return;
  }
  const prevLayer = $chatOverlay.get()[id];
  const current2 = applyLayer(raw, prevLayer);
  const { change, toast, inverse, restore } = planVideoAction(priors, action, id, current2);
  const applied = { ...prevLayer, ...asLayer(change) };
  const fail = (key, error) => host8.notify({ kind: "error", message: t(key, { error: errorText(tc2, toApiError(error)) }) });
  setChatLayer(id, applied);
  send(id, change).then(
    () => {
      void invalidateRest("GET /status");
      host8.notify({
        kind: "success",
        message: t(toast),
        durationMs: UNDO_MS,
        action: {
          label: t("toast.undo"),
          onClick: () => {
            const undone = { ...applied, ...asLayer(inverse) };
            setChatLayer(id, undone);
            send(id, inverse).then(
              () => void invalidateRest("GET /status"),
              (error) => {
                setChatLayer(id, applied);
                fail("toast.undo_failed", error);
              }
            );
          }
        }
      });
    },
    (error) => {
      if ($chatOverlay.get()[id] === applied) {
        setChatLayer(id, prevLayer);
        restore();
      }
      fail("toast.failed", error);
    }
  );
}
function shortcutFor(e) {
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return null;
  const el = e.target;
  if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return null;
  return CHAT_SHORTCUTS[e.key.toLowerCase()] ?? null;
}

// desktop-src/chat/directive.ts
function parseVideoDirective(attrs) {
  if (!attrs || typeof attrs !== "object" || Array.isArray(attrs)) return null;
  const proto = Object.getPrototypeOf(attrs);
  if (proto !== Object.prototype && proto !== null) return null;
  const keys = Reflect.ownKeys(attrs);
  if (keys.length !== 1 || keys[0] !== "id") return null;
  const desc = Object.getOwnPropertyDescriptor(attrs, "id");
  if (!desc || !("value" in desc)) return null;
  const id = desc.value;
  return isVideoId(id) ? id : null;
}
var FALLBACK_MAX = 240;
function fallbackText(source) {
  if (typeof source !== "string") return "";
  const flat = source.replace(/\s+/g, " ").trim();
  return flat.length > FALLBACK_MAX ? `${flat.slice(0, FALLBACK_MAX)}…` : flat;
}

// desktop-src/chat/styles.ts
var CHAT_CSS = [
  "/* root of each directive: block in the reply flow, with the same spacing as a paragraph */",
  ".PFX_chat {",
  "  display: block;",
  "  max-width: 640px;",
  "  margin-block: var(--paragraph-gap, 0.7rem) 0;",
  "  animation: PFX_fade-in var(--PFX_dur-slow) var(--PFX_ease) both;",
  "}",
  "",
  ".PFX_chat:first-child {",
  "  margin-top: 0;",
  "}",
  "",
  "/* stack: consecutive cards touch and share the divider (a single block, corners only at the ends) */",
  ".PFX_chat > .PFX_card {",
  "  border-color: var(--ui-stroke-tertiary);",
  "}",
  "",
  ".PFX_chat + .PFX_chat {",
  "  margin-top: -1px;",
  "}",
  "",
  ".PFX_chat:has(+ .PFX_chat) > .PFX_card {",
  "  border-bottom-left-radius: 0;",
  "  border-bottom-right-radius: 0;",
  "}",
  "",
  ".PFX_chat + .PFX_chat > .PFX_card {",
  "  border-top-left-radius: 0;",
  "  border-top-right-radius: 0;",
  "}",
  "",
  "/* in the stack the card does not lift on hover (it would misalign the divider); the highlight is the surface and the divider on top */",
  ".PFX_chat > .PFX_card:hover,",
  ".PFX_chat > .PFX_card:focus-within {",
  "  z-index: 1;",
  "  transform: none;",
  "}",
  "",
  '/* the "why is this here" line does not exist in chat (the agent explains it itself): no empty line above */',
  ".PFX_chat [data-part='why'] {",
  "  display: none;",
  "}",
  "",
  ".PFX_chat .PFX_card[data-variant='row'] .PFX_card-body {",
  "  gap: 2px;",
  "}",
  "",
  "/* the root does not remount when data arrives, but the card does: the thumbnail (already cached) shows without",
  "   fading in again — the whole card already entered with a fade */",
  ".PFX_chat .PFX_thumb-img {",
  "  opacity: 1;",
  "}",
  "",
  "/* minimal card (unknown video): the bottom line says where it comes from, in a tertiary tone */",
  ".PFX_chat-note {",
  "  min-width: 0;",
  "  overflow: hidden;",
  "  color: var(--PFX_fg3);",
  "  text-overflow: ellipsis;",
  "}",
  "",
  "/* narrow: the kit hides the row actions; in chat they stay, over the corner, on hover/focus */",
  "@container PFX_card (max-width: 360px) {",
  "  .PFX_chat .PFX_card[data-variant='row'] .PFX_card-actions {",
  "    display: block;",
  "    position: absolute;",
  "    left: auto;",
  "    right: 6px;",
  "    bottom: 6px;",
  "  }",
  "",
  "  .PFX_chat .PFX_card[data-variant='row'] .PFX_quick {",
  "    background: var(--PFX_scrim);",
  "    box-shadow: inset 0 0 0 1px var(--ui-stroke-tertiary);",
  "    -webkit-backdrop-filter: blur(8px);",
  "    backdrop-filter: blur(8px);",
  "  }",
  "",
  "  .PFX_chat .PFX_quick-kbd {",
  "    display: none;",
  "  }",
  "",
  "  /* the metadata line keeps the channel and age (no avatar) — nothing cut without an ellipsis */",
  "  .PFX_chat .PFX_card-meta .PFX_avatar {",
  "    display: none;",
  "  }",
  "}",
  "",
  "/* error: a plain link (the video stays reachable) + discreet reason + retry */",
  ".PFX_chat-fallback {",
  "  display: flex;",
  "  flex-wrap: wrap;",
  "  align-items: center;",
  "  gap: 2px var(--PFX_s2);",
  "  min-height: var(--PFX_lh-body);",
  "  color: var(--ui-text-secondary);",
  "}",
  "",
  ".PFX_chat-link {",
  "  display: inline-flex;",
  "  align-items: center;",
  "  gap: var(--PFX_s1);",
  "  min-width: 0;",
  "  color: var(--ui-text-primary);",
  "  text-decoration: underline;",
  "  text-decoration-color: var(--ui-stroke-secondary);",
  "  text-underline-offset: 3px;",
  "  overflow-wrap: anywhere;",
  "}",
  "",
  ".PFX_chat-link:hover {",
  "  text-decoration-color: currentColor;",
  "}",
  "",
  ".PFX_chat-link:focus-visible {",
  "  outline: 2px solid var(--PFX_ring);",
  "  outline-offset: 2px;",
  "  border-radius: 2px;",
  "}",
  "",
  ".PFX_chat-why {",
  "  color: var(--PFX_fg3);",
  "}",
  "",
  "/* rejected directive: the text the model wrote, as prose (nothing clickable) */",
  ".PFX_chat-raw {",
  "  margin-block: var(--paragraph-gap, 0.7rem) 0;",
  "  overflow-wrap: anywhere;",
  "}"
].join("\n");
var CHAT_STYLE_ATTR = `data-${CLASS_PREFIX}chat-styles`;
var useChatStyles = () => useSheet(CHAT_STYLE_ATTR, CHAT_CSS);

// desktop-src/chat/mascot.tsx
var MASCOT_KEYS = {
  /** channel_id → last `latest_video_id` seen. */
  seen: "chat.mascot.seen",
  /** channel_id → local day (YYYY-MM-DD) of the last bubble. */
  said: "chat.mascot.said"
};
var MASCOT_MAX_CHARS = 120;
var MASCOT_MAX_LINES = 2;
var memory = /* @__PURE__ */ new Map();
onShellReset(() => memory.clear());
function read(key, fallback2) {
  const storage4 = maybePluginContext()?.storage;
  try {
    if (storage4) return storage4.get(key, fallback2);
  } catch {
  }
  return memory.has(key) ? memory.get(key) : fallback2;
}
function write(key, value) {
  const storage4 = maybePluginContext()?.storage;
  try {
    if (storage4) {
      storage4.set(key, value);
      return;
    }
  } catch {
  }
  memory.set(key, value);
}
function isRecord(v) {
  return !!v && typeof v === "object" && !Array.isArray(v);
}
function today() {
  const d = /* @__PURE__ */ new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function clip(text2, max) {
  const flat = text2.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}
function lineFor(f) {
  const channel = clip(f.title || "", 48);
  if (!f.latest_title) return clip(tNow("chat", "mascot.published_untitled", { channel }), MASCOT_MAX_CHARS);
  const empty = tNow("chat", "mascot.published", { channel, title: "" });
  const room = Math.max(12, MASCOT_MAX_CHARS - empty.length);
  return clip(tNow("chat", "mascot.published", { channel, title: clip(f.latest_title, room) }), MASCOT_MAX_CHARS);
}
function mascotLines(prev, next) {
  void prev;
  const favs = (Array.isArray(next?.fav_new) ? next.fav_new : []).filter((f) => f && typeof f.channel_id === "string");
  const storedSeen = read(MASCOT_KEYS.seen, null);
  const firstEver = !isRecord(storedSeen);
  const seen2 = firstEver ? {} : { ...storedSeen };
  const day = today();
  const storedSaid = read(MASCOT_KEYS.said, {});
  const said = Object.fromEntries(Object.entries(isRecord(storedSaid) ? storedSaid : {}).filter(([, d]) => d === day));
  const fresh = [];
  for (const f of favs) {
    const vid = f.latest_video_id;
    if (!vid) continue;
    if (!firstEver && seen2[f.channel_id] !== vid && said[f.channel_id] !== day) fresh.push(f);
    seen2[f.channel_id] = vid;
  }
  const enabled = next.mascot_favorites !== false;
  const lines = [];
  if (enabled && fresh.length) {
    const shown = fresh.length > MASCOT_MAX_LINES + 1 ? fresh.slice(0, MASCOT_MAX_LINES) : fresh;
    for (const f of shown) lines.push({ id: `fav:${f.channel_id}`, text: lineFor(f) });
    const rest = fresh.length - shown.length;
    if (rest > 0) lines.push({ id: "fav:more", text: clip(tNow("chat", "mascot.more", { count: rest }), MASCOT_MAX_CHARS) });
    for (const f of fresh) said[f.channel_id] = day;
  }
  write(MASCOT_KEYS.seen, seen2);
  write(MASCOT_KEYS.said, said);
  return lines;
}

// desktop-src/chat/index.tsx
import { jsx as jsx27, jsxs as jsxs21 } from "react/jsx-runtime";
function ChatVideoCard({ attrs, source }) {
  const id = parseVideoDirective(attrs);
  if (!id) {
    const text2 = fallbackText(source);
    return text2 ? jsx27("p", { className: cx("chat-raw"), children: text2 }) : null;
  }
  return jsx27(ChatVideo, { id });
}
function ChatVideo({ id }) {
  useChatStyles();
  const t = useT("chat");
  const tc2 = useT();
  const entry = useChatVideo(id);
  const layer = useChatLayer(id);
  const ready = entry.status === "ready" ? entry.item : null;
  const run = (action) => {
    if (action === "open") openOnYouTube(id);
    else if (ready) runChatAction(action, ready, t, tc2);
  };
  const onKeyDown = (e) => {
    const action = shortcutFor(e);
    if (!action || action !== "open" && !ready) return;
    e.preventDefault();
    e.stopPropagation();
    run(action);
  };
  let body;
  let label;
  if (entry.status === "ready" && ready) {
    const item = applyLayer(ready, layer);
    label = t("card.label", { title: item.video.title });
    body = jsx27(VideoCard, { item, variant: "row", actions: jsx27(ChatActions, { t, item, onAction: run }) });
  } else if (entry.status === "unknown") {
    label = t("card.unknown_title");
    body = jsx27(MinimalCard, { id, t, onAction: run });
  } else if (entry.status === "error") {
    label = t("card.error");
    body = jsx27(FallbackLink, { id, t, reason: errorText(tc2, entry.error) });
  } else {
    label = t("card.loading");
    body = jsx27(LoadingCard, { id });
  }
  return jsx27(
    "div",
    {
      className: cx("chat"),
      role: "group",
      "aria-label": label,
      "aria-busy": entry.status === "loading" ? "true" : void 0,
      "data-chat-video": id,
      "data-chat-status": entry.status,
      onKeyDown,
      children: body
    }
  );
}
function ChatActions({ t, item, onAction }) {
  const tc2 = useT();
  const actions = [];
  if (item) {
    const later2 = item.state === "later";
    const watched = item.state === "watched";
    actions.push(
      { id: "later", label: t("actions.later"), hint: tc2(later2 ? "kit.actions.later_undo" : "kit.actions.later_do"), icon: "clock", shortcut: "l", onSelect: () => onAction("later"), pressed: later2 },
      { id: "watched", label: t("actions.watched"), hint: tc2(watched ? "kit.actions.watched_undo" : "kit.actions.watched_do"), icon: "eye", shortcut: "w", onSelect: () => onAction("watched"), pressed: watched }
    );
  }
  actions.push({ id: "open", label: t("actions.open"), icon: "link-external", shortcut: "o", onSelect: () => onAction("open") });
  return jsx27(QuickActions, { actions, label: t("actions.label") });
}
function LoadingCard({ id }) {
  return jsx27("article", { className: cx("card"), "data-part": "card", "data-variant": "row", "data-skeleton": true, children: jsxs21("div", { className: cx("card-frame"), children: [
    jsx27("div", { className: cx("card-media"), "data-part": "media", children: jsx27(Thumb, { videoId: id }) }),
    jsxs21("div", { className: cx("card-body"), "data-part": "body", "aria-hidden": "true", children: [
      jsx27("div", { className: cx("card-title t-head"), "data-part": "title", "data-skeleton": true, children: jsx27(SkLines, { widths: ["78%"] }) }),
      jsxs21("div", { className: cx("card-meta t-label"), "data-part": "meta", children: [
        jsx27(ChannelAvatarSkeleton, { size: 16 }),
        jsx27(SkBar, { width: "46%" })
      ] })
    ] })
  ] }) });
}
function MinimalCard({ id, t, onAction }) {
  return jsx27("article", { className: cx("card"), "data-part": "card", "data-variant": "row", "data-video": id, children: jsxs21("div", { className: cx("card-frame"), children: [
    jsx27("div", { className: cx("card-media"), "data-part": "media", children: jsx27(Thumb, { videoId: id }) }),
    jsxs21("div", { className: cx("card-body"), "data-part": "body", children: [
      jsx27("h3", { className: cx("card-title t-head"), "data-part": "title", children: jsx27(
        "a",
        {
          href: youtubeWatchUrl(id),
          className: cx("bare card-open"),
          "data-open-video": true,
          onClick: (e) => {
            e.preventDefault();
            if (wantsYouTube(e)) onAction("open");
            else openVideo(id);
          },
          onAuxClick: (e) => {
            e.preventDefault();
            if (e.button === 1) onAction("open");
          },
          children: t("card.unknown_title")
        }
      ) }),
      jsx27("div", { className: cx("card-meta t-label"), "data-part": "meta", children: jsx27("span", { className: cx("chat-note"), children: t("card.unknown_note") }) })
    ] }),
    jsx27("div", { className: cx("card-actions"), "data-part": "actions", children: jsx27(ChatActions, { t, onAction }) })
  ] }) });
}
function FallbackLink({ id, t, reason }) {
  const url = youtubeWatchUrl(id);
  return jsxs21("div", { className: cx("chat-fallback t-body"), children: [
    jsxs21(
      "a",
      {
        href: url,
        className: cx("chat-link"),
        "data-open-video": true,
        onClick: (e) => {
          e.preventDefault();
          openVideo(id);
        },
        children: [
          jsx27(Codicon17, { name: "play-circle", size: 14 }),
          url.replace(/^https:\/\/www\./, "")
        ]
      }
    ),
    jsx27("span", { className: cx("chat-why t-label"), title: reason, children: t("card.error") }),
    jsxs21(Button11, { variant: "ghost", size: "xs", "data-chat-retry": true, onClick: () => retryFailedChatVideos(), children: [
      jsx27(Codicon17, { name: "refresh", size: 12 }),
      t("card.retry")
    ] })
  ] });
}

// desktop-src/chrome/index.tsx
import { atom as atom16, host as host9, icons, useValue as useValue16 } from "@hermes/plugin-sdk";

// desktop-src/lib/pet.ts
import { atom as atom15 } from "@hermes/plugin-sdk";
var $petFallback = atom15(null);
onShellReset(() => {
  $petFallback.set(null);
});
function petAvailable() {
  const pet = maybePluginContext()?.pet;
  return !!pet && typeof pet.say === "function" && pet.visible?.get?.() === true;
}
function sayToPet(line) {
  const ctx = maybePluginContext();
  if (ctx && petAvailable()) {
    ctx.pet.say(line.text, {
      id: line.id,
      ...line.tone ? { tone: line.tone } : {},
      ...line.ttlMs ? { ttlMs: line.ttlMs } : {}
    });
    return "pet";
  }
  $petFallback.set({ ...line, at: Date.now() });
  return "fallback";
}
function clearPetFallback() {
  $petFallback.set(null);
}

// desktop-src/chrome/index.tsx
import { Fragment as Fragment15, jsx as jsx28, jsxs as jsxs22 } from "react/jsx-runtime";
var NOT_HERE2 = /\b404\b|not found|expected json|got html|plugin.*(disabled|not (installed|loaded|enabled))/i;
function failureKind(error) {
  if (error instanceof TubeApiError) {
    if (error.code === "plugin_disabled") return "unavailable";
    if (error.transport) return NOT_HERE2.test(error.message) ? "unavailable" : "offline";
    return "error";
  }
  const api = toApiError(error);
  if (api.code === "plugin_disabled") return "unavailable";
  if (api.code !== "internal") return "error";
  return NOT_HERE2.test(api.message) ? "unavailable" : "offline";
}
function chipState(q) {
  if (q.error) return { kind: "error", reason: failureKind(q.error), error: toApiError(q.error) };
  const s = q.data;
  if (!s) return { kind: "loading" };
  const count2 = Math.max(0, s.new_total | 0);
  if (s.refresh_running) return { kind: "refreshing", count: count2, lastRssAt: s.last_rss_at };
  return count2 > 0 ? { kind: "new", count: count2, lastRssAt: s.last_rss_at } : { kind: "zero", lastRssAt: s.last_rss_at };
}
function plural(locale, n) {
  try {
    return new Intl.PluralRules(locale).select(n) === "one" ? "one" : "other";
  } catch {
    return n === 1 ? "one" : "other";
  }
}
var NO_PROFILE_ATOM = atom16("default");
function ChipView({ state, petText, onClick }) {
  const t = useT("chrome");
  const tc2 = useT();
  const locale = useLocale();
  const profile = useValue16(host9.state?.profile ?? NO_PROFILE_ATOM) || "default";
  const now = Date.now();
  const updated = (ts) => ts ? t("chip.updated", { when: formatRelative(ts, now, locale) }) : "";
  const withPet = (title2) => [title2, petText ? t("chip.pet", { text: petText }) : ""].filter(Boolean).join("\n");
  let label;
  let count2 = null;
  let note = null;
  let title;
  let reason;
  switch (state.kind) {
    case "loading":
      label = t("chip.loading");
      title = t("chip.title_loading");
      break;
    case "error": {
      reason = state.reason;
      const why = state.reason === "unavailable" ? t("chip.reason_unavailable", { profile }) : state.reason === "offline" ? t("chip.reason_offline") : t("chip.reason_error", { error: errorText(tc2, state.error) });
      label = jsxs22(Fragment15, { children: [
        jsx28("span", { "aria-hidden": "true", children: "—" }),
        jsx28("span", { className: cx("sr"), children: t("chip.unavailable_label") })
      ] });
      title = why;
      break;
    }
    case "refreshing":
      count2 = state.count || null;
      note = t("chip.refreshing");
      label = state.count ? t(`chip.new_${plural(locale, state.count)}`) : "";
      title = [t("chip.title_refreshing"), updated(state.lastRssAt)].filter(Boolean).join(" · ");
      break;
    case "new":
      count2 = state.count;
      label = t(`chip.new_${plural(locale, state.count)}`);
      title = [t("chip.title_new", { count: formatNumber(state.count, locale) }), updated(state.lastRssAt)].filter(Boolean).join(" · ");
      break;
    case "zero":
      label = t("chip.none");
      title = [t("chip.title_none"), updated(state.lastRssAt)].filter(Boolean).join(" · ");
      break;
  }
  return (
    // wrapper without a box (display: contents) only to expose the state to the test and the preview
    jsx28("span", { "data-status-chip": true, "data-state": state.kind, "data-reason": reason, style: { display: "contents" }, children: jsx28(StatusBarItem, { icon: petText ? "star-full" : "play", count: count2, label, note, title: withPet(title), onClick }) })
  );
}
function StatusChip() {
  const q = useStatus();
  const fallback2 = useValue16($petFallback);
  const fresh = fallback2 && (!fallback2.ttlMs || Date.now() - fallback2.at < fallback2.ttlMs) ? fallback2 : null;
  const state = chipState({ data: q.data, error: q.error });
  return jsx28(
    ChipView,
    {
      state,
      petText: fresh?.text ?? null,
      onClick: () => {
        if (fallback2) clearPetFallback();
        host9.navigate(DESKTOP_ROUTES.home);
      }
    }
  );
}
function PluginGate({ children }) {
  const t = useT("chrome");
  const tc2 = useT();
  const status = useStatus();
  const extras = useRest("GET /extras", {});
  const place = useGatewayPlace();
  const profile = useValue16(host9.state?.profile ?? NO_PROFILE_ATOM) || "default";
  const missing = !status.data && !extras.data && pluginMissing(status.error) && pluginMissing(extras.error);
  if (!missing) return jsx28(Fragment15, { children });
  const absentName = place.remote ? place.name : place.local;
  const hint = isPluginAbsent(status.error) ? absentName ? tc2("plugin_absent", { name: absentName }) : tc2("plugin_absent_unnamed") : place.remote && place.name ? t("gate.remote", { name: place.name, local: place.local || t("gate.local_default") }) : t("gate.hint", { profile });
  return jsx28("div", { "data-part": "plugin-gate", children: jsx28(
    ErrorView,
    {
      error: status.error,
      title: t("gate.title", { profile }),
      description: hint,
      onRetry: () => {
        void status.refetch();
        void extras.refetch();
      }
    }
  ) });
}
function keywordsOf(id) {
  const words = LOCALES.flatMap((loc) => ((EMBEDDED[loc].chrome ?? {}).palette?.[id]?.keywords ?? "").split(/\s+/));
  return [...new Set(words.filter(Boolean))];
}
var tc = (key, vars2) => tNow("chrome", key, vars2);
function refreshDetail(status = $status.get()) {
  if (!status) return "";
  if (status.refresh_running) return tc("detail.refreshing");
  const locale = tc("locale");
  const n = Math.max(0, status.new_total | 0);
  const head = n > 0 ? tc(`detail.new_${plural(locale, n)}`, { count: formatNumber(n, locale) }) : tc("detail.none");
  const when = status.last_rss_at ? tc("detail.updated", { when: formatRelative(status.last_rss_at, Date.now(), locale) }) : "";
  return [head, when].filter(Boolean).join(" · ");
}
async function refreshNow() {
  try {
    const out = await restCall("POST /refresh", { body: { force: true } });
    host9.notify({ kind: out.result === "skipped" ? "success" : "info", message: tc(`refresh.${out.result}`) });
  } catch (error) {
    const translate = (key, vars2) => tNow("common", key, vars2);
    host9.notify({ kind: "error", message: tc("refresh.failed", { error: errorText(translate, toApiError(error)) }) });
  } finally {
    void invalidateRest("GET /status");
  }
}
function command(id, labelKey, icon, run, detail) {
  return { id, labelKey, label: () => tc(`palette.${id}.label`), icon, keywords: keywordsOf(id), run, ...detail ? { detail } : {} };
}
function paletteCommands() {
  return [
    command(PALETTE_COMMANDS.openHome, "palette.open-home", icons.MonitorPlay, () => host9.navigate(DESKTOP_ROUTES.home)),
    command(PALETTE_COMMANDS.refreshNow, "palette.refresh-now", icons.RefreshCw, () => void refreshNow(), () => refreshDetail()),
    command(PALETTE_COMMANDS.newThemeTab, "palette.new-theme-tab", icons.Plus, () => {
      host9.navigate(DESKTOP_ROUTES.home);
      openDialog(DIALOG_IDS.theme, {});
    }),
    command(PALETTE_COMMANDS.organize, "palette.organize", icons.FolderOpen, () => {
      host9.navigate(DESKTOP_ROUTES.manage);
      openDialog(DIALOG_IDS.organize, {});
    }),
    command(PALETTE_COMMANDS.cleanup, "palette.cleanup", icons.Archive, () => host9.navigate(DESKTOP_ROUTES.cleanup))
  ];
}
var CONNECT_COMMAND = "connect";
function connectCommand(open = () => host9.navigate(DESKTOP_ROUTES.home)) {
  const words = LOCALES.flatMap((loc) => ((EMBEDDED[loc].chrome ?? {}).palette?.[CONNECT_COMMAND]?.keywords ?? "").split(/\s+/));
  return {
    id: `${PLUGIN_ID}.${CONNECT_COMMAND}`,
    label: tc(`palette.${CONNECT_COMMAND}.label`),
    icon: icons.Plug,
    keywords: [...new Set(words.filter(Boolean))],
    run: () => {
      open();
      openDialog(DIALOG_IDS.onboarding, {});
    }
  };
}
function paletteContribution(c) {
  return {
    id: `${PLUGIN_ID}.${c.id}`,
    label: c.label(),
    icon: c.icon,
    keywords: c.keywords,
    run: c.run,
    ...c.detail ? { detail: c.detail, detailVariant: "state" } : {}
  };
}

// desktop-src/dialogs/history/index.tsx
import { Button as Button12, Codicon as Codicon18, host as host10 } from "@hermes/plugin-sdk";
import { useEffect as useEffect18, useMemo as useMemo2, useRef as useRef14, useState as useState12 } from "react";

// desktop-src/lib/live.ts
import { useValue as useValue17 } from "@hermes/plugin-sdk";
import { useEffect as useEffect17, useState as useState11 } from "react";
var LIVE_POLL_MS = 8e3;
var LIVE_POLL_IDLE_MS = 15e3;
var PULSE_ENTRIES = 10;
var PULSE_ARGS = { query: { limit: PULSE_ENTRIES } };
var OWN_WRITE_WINDOW_MS = 3e4;
var LIVE_ROUTES = ["GET /folders", "GET /channels", "GET /state", "GET /status", "GET /changes", "GET /feed"];
function changesSignature(items) {
  if (!Array.isArray(items)) return null;
  return items.map((c) => `${c.id}:${c.undone_at ?? ""}`).join(",");
}
var seen = /* @__PURE__ */ new Map();
var ownWrites = /* @__PURE__ */ new Map();
var ownUndone = /* @__PURE__ */ new Map();
onShellReset(() => {
  seen.clear();
  ownWrites.clear();
  ownUndone.clear();
});
onRestWrite((write2) => {
  const times = ownWrites.get(write2.scope) ?? [];
  times.push(Date.now());
  ownWrites.set(write2.scope, times);
  if (write2.key === "POST /changes/{id}/undo") {
    const ids = ownUndone.get(write2.scope) ?? /* @__PURE__ */ new Set();
    const id = Number(write2.path.id);
    if (Number.isFinite(id)) ids.add(id);
    const undone = write2.data?.undone;
    if (Array.isArray(undone)) {
      for (const c of undone) if (typeof c?.id === "number") ids.add(c.id);
    }
    ownUndone.set(write2.scope, ids);
  }
});
function onlyOwnChanges(scope, previous, items) {
  const fresh = items.filter((c) => !previous.has(c.id));
  const flipped = items.filter((c) => previous.has(c.id) && previous.get(c.id) !== (c.undone_at ?? null));
  const now = Date.now();
  const writes = (ownWrites.get(scope) ?? []).filter((at) => now - at <= OWN_WRITE_WINDOW_MS);
  const undone = ownUndone.get(scope) ?? /* @__PURE__ */ new Set();
  const own = fresh.length <= writes.length && fresh.every((c) => c.actor === "user" && (c.undone_at == null || undone.has(c.id))) && flipped.every((c) => undone.has(c.id));
  ownWrites.set(scope, own ? writes.slice(fresh.length) : writes);
  return own;
}
function documentFocused() {
  if (typeof document === "undefined" || typeof document.hasFocus !== "function") return true;
  try {
    return document.hasFocus();
  } catch {
    return true;
  }
}
function useWindowFocused() {
  const [focused, setFocused] = useState11(documentFocused);
  useEffect17(() => {
    const ctx = maybePluginContext();
    if (!ctx || typeof window === "undefined") return void 0;
    const update = () => setFocused(documentFocused());
    const off = [ctx.addEventListener(window, "focus", update), ctx.addEventListener(window, "blur", update)];
    return () => off.forEach((f) => f());
  }, []);
  return focused;
}
function useLibraryLive(enabled = true) {
  const visible = useValue17($windowVisible);
  const focused = useWindowFocused();
  const on = enabled && visible;
  const pulse = useRest("GET /changes", PULSE_ARGS, { enabled: on, refetchInterval: on ? focused ? LIVE_POLL_MS : LIVE_POLL_IDLE_MS : false });
  const items = pulse.data?.items;
  const signature = changesSignature(items);
  useEffect17(() => {
    if (signature === null || !Array.isArray(items)) return;
    const scope = restScope();
    const last = seen.get(scope);
    if (last?.signature === signature) return;
    seen.set(scope, { signature, undone: new Map(items.map((c) => [c.id, c.undone_at ?? null])) });
    if (last === void 0) return;
    if (onlyOwnChanges(scope, last.undone, items)) return;
    void invalidateRest(...LIVE_ROUTES).catch(() => void 0);
  }, [signature]);
  useEffect17(() => {
    if (!on || typeof window === "undefined") return void 0;
    return maybePluginContext()?.addEventListener(window, "focus", () => void invalidateRest("GET /changes").catch(() => void 0));
  }, [on]);
}

// desktop-src/dialogs/history/model.ts
var HISTORY_PAGE = 50;
var GROUP_LEADS = /* @__PURE__ */ new Set([
  "organize_accept",
  "theme_save",
  "demo_load",
  "data_import",
  "cleanup_approve",
  "cleanup_resubscribe",
  "channel_batch"
]);
var NOT_UNDOABLE = /* @__PURE__ */ new Set(["data_import"]);
function groupChanges(items) {
  const out = [];
  for (const c of items) {
    const last = out[out.length - 1];
    if (last && c.group_id && last.entries[0].group_id === c.group_id) {
      last.entries.push(c);
      last.ids.push(c.id);
      last.size += 1;
      if (GROUP_LEADS.has(c.action) && !GROUP_LEADS.has(last.lead.action)) last.lead = c;
      continue;
    }
    out.push({ id: c.id, ids: [c.id], size: 1, ts: c.ts, actor: c.actor, lead: c, entries: [c], undone: c.undone_at != null });
  }
  return out;
}
function canUndo(row) {
  return !row.undone && !row.entries.some((e) => NOT_UNDOABLE.has(e.action));
}
function mergeEntries(...lists) {
  const byId = /* @__PURE__ */ new Map();
  for (const list of lists) for (const c of list) if (!byId.has(c.id)) byId.set(c.id, c);
  return [...byId.values()].sort((a, b) => b.id - a.id);
}
var str = (v) => typeof v === "string" ? v : "";
var num = (v) => typeof v === "number" && Number.isFinite(v) ? v : 0;
var plural2 = (base, n) => `${base}_${n === 1 ? "one" : "other"}`;
function before(c) {
  const b = c.undo?.before;
  return b && typeof b === "object" && !Array.isArray(b) ? b : {};
}
function fields(c) {
  const f = c.payload?.fields;
  return Array.isArray(f) ? f.filter((x) => typeof x === "string") : [];
}
var BATCH_OPS = /* @__PURE__ */ new Set(["favorite", "unfavorite", "mute", "unmute", "tag", "untag", "follow", "ignore"]);
function lineOf(c, ctx) {
  const p = c.payload ?? {};
  const label = str(p.label);
  const count2 = num(p.count);
  switch (c.action) {
    case "channel_add":
      return { key: "channel_add", vars: { label } };
    case "channel_update": {
      const f = fields(c);
      const b = before(c);
      if (f.length === 1 && f[0] === "favorite") return { key: b.favorite === true ? "channel_favorite_off" : "channel_favorite_on", vars: { label } };
      if (f.length === 1 && f[0] === "muted") return { key: b.muted === true ? "channel_muted_off" : "channel_muted_on", vars: { label } };
      if (f.length === 1 && f[0] === "folder_id") return { key: "channel_folder", vars: { label } };
      return { key: "channel_update", vars: { label } };
    }
    case "channel_relation": {
      const to = str(p.to);
      return { key: ["followed", "subscribed", "ignored", "ex"].includes(to) ? `channel_relation_${to}` : "channel_update", vars: { label } };
    }
    case "channel_move": {
      const folderId = str(p.folder_id);
      const folder = folderId ? ctx.folderName(folderId) : null;
      if (!folderId) return { key: plural2("channel_move_none", count2), vars: { count: count2 } };
      return folder ? { key: plural2("channel_move", count2), vars: { count: count2, folder } } : { key: plural2("channel_move_some", count2), vars: { count: count2 } };
    }
    case "channel_tags":
      return { key: "channel_tags", vars: { label } };
    case "channel_batch": {
      const op = str(p.op);
      if (op === "move") {
        const folderId = str(p.value);
        const folder = folderId ? ctx.folderName(folderId) : null;
        if (!folderId) return { key: plural2("channel_move_none", count2), vars: { count: count2 } };
        return folder ? { key: plural2("channel_move", count2), vars: { count: count2, folder } } : { key: plural2("channel_move_some", count2), vars: { count: count2 } };
      }
      return BATCH_OPS.has(op) ? { key: plural2(`batch_${op}`, count2), vars: { count: count2 } } : { key: plural2("batch", count2), vars: { count: count2 } };
    }
    case "folder_create":
      return { key: "folder_create", vars: { label } };
    case "folder_update": {
      const f = fields(c);
      if (f.length === 1 && f[0] === "favorite") return { key: before(c).favorite === true ? "folder_favorite_off" : "folder_favorite_on", vars: { label } };
      if (f.includes("name")) return { key: "folder_rename", vars: { label } };
      if (f.includes("parent_id")) return { key: "folder_move", vars: { label } };
      return { key: "folder_update", vars: { label } };
    }
    case "folder_delete":
      return { key: "folder_delete", vars: { label } };
    case "folder_reorder":
      return { key: "folder_reorder", vars: {} };
    case "tag_create":
    case "tag_update":
    case "tag_delete":
    case "tab_create":
    case "tab_update":
    case "tab_delete":
    case "theme_save":
      return { key: c.action, vars: { label } };
    case "tab_reorder":
      return { key: "tab_reorder", vars: {} };
    case "video_state":
      return { key: plural2("video_state", count2), vars: { count: count2 } };
    case "playlist_add":
      return { key: plural2("playlist_add", count2), vars: { count: count2, label } };
    case "mark_read":
      return str(p.scope) === "all" ? { key: "mark_read_all", vars: {} } : { key: plural2("mark_read", count2), vars: { count: count2 } };
    case "organize_accept":
    case "cleanup_approve":
    case "cleanup_resubscribe":
      return { key: plural2(c.action, count2), vars: { count: count2 } };
    case "demo_load":
      return { key: "demo_load", vars: {} };
    case "data_import":
      return { key: str(p.kind) === "mytube" ? "data_import_mytube" : "data_import", vars: {} };
    default:
      return { key: "other", vars: {} };
  }
}

// desktop-src/dialogs/history/style.ts
var HISTORY_STYLE_ATTR = `data-${CLASS_PREFIX}history`;
var HISTORY_CSS = `
.PFX_hlist {
  container-type: inline-size;
  container-name: PFX_hlist;
}

/* narrow window: what changed and who/when get two lines each instead of being cut with "…" */
@container PFX_hlist (max-width: 480px) {
  .PFX_hlist .PFX_srow {
    align-items: start;
  }

  .PFX_hlist .PFX_srow-line {
    height: auto;
    min-height: 22px;
  }

  .PFX_hlist .PFX_srow-subject,
  .PFX_hlist .PFX_srow-main > .PFX_srow-reason {
    display: -webkit-box;
    height: auto;
    white-space: normal;
    overflow-wrap: anywhere;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }
}
`;
var useHistoryStyles = () => useSheet(HISTORY_STYLE_ATTR, HISTORY_CSS);

// desktop-src/dialogs/history/index.tsx
import { jsx as jsx29, jsxs as jsxs23 } from "react/jsx-runtime";
var GAP_PAGES_MAX = 10;
var ACTOR_ICON = {
  user: "account",
  hermes: "sparkle",
  extension: "browser",
  routine: "watch"
};
function HistoryDialog({ onClose }) {
  const t = useT("history");
  const tc2 = useT();
  const locale = useLocale();
  useHistoryStyles();
  useLibraryLive();
  const first = useRest("GET /changes", { query: { limit: HISTORY_PAGE } });
  const folders = useRest("GET /folders", {});
  const [older, setOlder] = useState12([]);
  const [olderLoaded, setOlderLoaded] = useState12(false);
  const [olderFull, setOlderFull] = useState12(true);
  const olderTop = useRef14(null);
  const gapRun = useRef14(0);
  const [loadingMore, setLoadingMore] = useState12(false);
  const [moreError, setMoreError] = useState12(null);
  const [busy, setBusy] = useState12(/* @__PURE__ */ new Set());
  const [undoneHere, setUndoneHere] = useState12(/* @__PURE__ */ new Map());
  const [refused, setRefused] = useState12(/* @__PURE__ */ new Set());
  const folderNames = useMemo2(() => new Map((folders.data?.items ?? []).map((f) => [f.id, f.name])), [folders.data]);
  const firstItems = first.data?.items;
  const rows = useMemo2(() => {
    if (!Array.isArray(firstItems)) return null;
    const merged = mergeEntries(firstItems, older).map((c) => c.undone_at == null && undoneHere.has(c.id) ? { ...c, undone_at: undoneHere.get(c.id) ?? null } : c);
    return groupChanges(merged);
  }, [firstItems, older, undoneHere]);
  const hasMore = olderLoaded ? olderFull : (firstItems?.length ?? 0) >= HISTORY_PAGE;
  useEffect18(() => {
    const top = olderTop.current;
    if (!Array.isArray(firstItems) || top === null || firstItems.length < HISTORY_PAGE) return void 0;
    const oldestFirst = Math.min(...firstItems.map((c) => c.id));
    if (!(oldestFirst > top)) return void 0;
    const run = ++gapRun.current;
    let cancelled2 = false;
    void (async () => {
      let before2 = oldestFirst;
      const found = [];
      try {
        for (let i = 0; i < GAP_PAGES_MAX; i++) {
          const page = await restCall("GET /changes", { query: { limit: HISTORY_PAGE, before_id: before2 } });
          found.push(...page.items);
          const oldest = page.items.length ? Math.min(...page.items.map((c) => c.id)) : top;
          if (page.items.length < HISTORY_PAGE || oldest <= top) break;
          before2 = oldest;
          if (i === GAP_PAGES_MAX - 1) throw new Error("history gap too long");
        }
      } catch {
        if (cancelled2 || run !== gapRun.current) return;
        olderTop.current = null;
        setOlder([]);
        setOlderLoaded(false);
        setOlderFull(true);
        return;
      }
      if (cancelled2 || run !== gapRun.current) return;
      olderTop.current = oldestFirst;
      setOlder((o) => mergeEntries(found, o));
    })();
    return () => {
      cancelled2 = true;
    };
  }, [firstItems]);
  const line = (row) => {
    const l = lineOf(row.lead, { folderName: (id) => folderNames.get(id) ?? null });
    return t(`line.${l.key}`, l.vars);
  };
  const loadMore = () => {
    const all = mergeEntries(firstItems ?? [], older);
    const last = all[all.length - 1];
    if (!last || loadingMore) return;
    setLoadingMore(true);
    setMoreError(null);
    restCall("GET /changes", { query: { limit: HISTORY_PAGE, before_id: last.id } }).then(
      (page) => {
        if (olderTop.current === null) olderTop.current = last.id;
        setOlder((o) => mergeEntries(o, page.items));
        setOlderLoaded(true);
        setOlderFull(page.items.length >= HISTORY_PAGE);
        setLoadingMore(false);
      },
      (error) => {
        setMoreError(error);
        setLoadingMore(false);
      }
    );
  };
  const undo = (row) => {
    const what = line(row);
    setBusy((s) => new Set(s).add(row.id));
    const done = () => setBusy((s) => {
      const next = new Set(s);
      next.delete(row.id);
      return next;
    });
    restCall("POST /changes/{id}/undo", { path: { id: row.id } }).then(
      (res) => {
        const now = Math.floor(Date.now() / 1e3);
        setUndoneHere((m) => {
          const next = new Map(m);
          for (const id of row.ids) next.set(id, now);
          for (const c of res.undone ?? []) next.set(c.id, c.undone_at ?? now);
          return next;
        });
        done();
        host10.notify({ kind: "success", message: t("toast.undone", { what }) });
        void invalidateRest(...LIVE_ROUTES).catch(() => void 0);
      },
      (error) => {
        done();
        const api = toApiError(error);
        if (api.code === "undo_refused" && api.reason === "already_undone") {
          const now = Math.floor(Date.now() / 1e3);
          setUndoneHere((m) => {
            const next = new Map(m);
            for (const id of row.ids) if (!next.has(id)) next.set(id, now);
            return next;
          });
        } else if (api.code === "undo_refused" && (api.reason === "already_executed" || api.reason === "not_undoable")) {
          setRefused((s) => new Set(s).add(row.id));
        }
        host10.notify({ kind: "error", message: undoError(t, tc2, error) });
        void invalidateRest("GET /changes").catch(() => void 0);
      }
    );
  };
  let body;
  if (!rows) {
    body = first.error ? jsx29(ErrorView, { error: first.error, title: t("error.title"), onRetry: () => void first.refetch() }) : jsx29("div", { "data-part": "history-skeleton", children: jsx29(LoadingState, {}) });
  } else if (!rows.length) {
    body = jsx29(
      EmptyView,
      {
        icon: "history",
        title: t("empty.title"),
        description: t("empty.description"),
        action: jsx29(Button12, { variant: "outline", size: "sm", onClick: onClose, children: t("empty.action") })
      }
    );
  } else {
    const now = Date.now();
    body = jsx29("div", { "data-part": "history", className: cx("hlist"), children: jsxs23(Stack, { gap: 3, children: [
      jsx29("div", { className: cx("sgroup"), children: jsx29("div", { role: "list", "aria-label": tc2("dialogs.history"), children: rows.map((row) => {
        const what = line(row);
        const who = t(`actor.${row.actor}`);
        const when = formatRelative(row.ts, now, locale);
        return jsxs23("div", { role: "listitem", className: cx("srow"), "data-part": "history-row", "data-id": row.id, "data-actor": row.actor, "data-undone": row.undone || void 0, children: [
          jsx29("span", { className: cx("approval-icon"), "aria-hidden": "true", children: jsx29(Codicon18, { name: ACTOR_ICON[row.actor] ?? "history", size: 15 }) }),
          jsxs23("div", { className: cx("srow-main"), children: [
            jsx29("div", { className: cx("srow-line t-body"), children: jsx29("span", { className: cx("srow-subject"), title: what, children: what }) }),
            jsxs23("div", { className: cx("srow-reason t-label num"), children: [
              t("meta", { who, when }),
              row.size > 1 ? ` · ${t("group", { count: row.size })}` : ""
            ] })
          ] }),
          jsx29("div", { className: cx("srow-actions"), children: row.undone ? jsx29("span", { className: cx("srow-reason t-label"), "data-part": "history-undone", children: t("undone") }) : canUndo(row) && !refused.has(row.id) ? jsx29(
            Button12,
            {
              variant: "ghost",
              size: "xs",
              "data-part": "history-undo",
              "aria-label": t("undo_label", { what }),
              disabled: busy.has(row.id),
              onClick: () => undo(row),
              children: t("undo")
            }
          ) : null })
        ] }, row.id);
      }) }) }),
      moreError ? jsx29(ErrorView, { compact: true, error: moreError, title: t("error.more"), onRetry: loadMore }) : null,
      hasMore && !moreError ? jsx29("div", { className: cx("state-actions"), children: jsx29(Button12, { variant: "outline", size: "sm", "data-part": "history-more", disabled: loadingMore, onClick: loadMore, children: loadingMore ? t("loading_more") : t("more") }) }) : null
    ] }) });
  }
  return jsx29(DialogFrame, { title: tc2("dialogs.history"), description: t("description"), onClose, children: body });
}
function undoError(t, tc2, error) {
  const api = toApiError(error);
  if (api.code === "undo_refused" && api.reason === "already_executed") return tc2("already_executed");
  if (api.code === "undo_refused" && api.reason === "already_undone") return t("toast.already_undone");
  return t("toast.undo_failed", { error: errorText(tc2, api) });
}

// desktop-src/dialogs/onboarding/index.tsx
import { Button as Button21, Codicon as Codicon25, Kbd as Kbd2 } from "@hermes/plugin-sdk";
import { useCallback as useCallback9, useEffect as useEffect24, useRef as useRef21, useState as useState22 } from "react";

// desktop-src/dialogs/onboarding/demo.tsx
import { Button as Button14 } from "@hermes/plugin-sdk";
import { useCallback as useCallback6, useEffect as useEffect20, useRef as useRef16, useState as useState14 } from "react";

// desktop-src/dialogs/onboarding/model.ts
var LIVE_POLL_MS2 = 2e3;
var AUTO_CLOSE_S = 5;
var SYNC_PATIENCE_MS = 9e4;
var DEMO_PATIENCE_MS = 6e4;
var ONLINE_WINDOW_S = 120;
var AFTER_CHANNELS = ["GET /channels", "GET /tabs", "GET /status", "GET /feed", "GET /demo"];
var CHANNEL_ID = /^UC[0-9A-Za-z_-]{22}$/;
var VIDEO_ID2 = /^[0-9A-Za-z_-]{11}$/;
var HANDLE = /^@[\p{L}\p{M}\p{N}._\-·]{1,100}$/u;
var VANITY = /^[\p{L}\p{N}_.-]+$/u;
var YOUTUBE_HOSTS = /* @__PURE__ */ new Set(["youtube.com", "www.youtube.com", "m.youtube.com"]);
var SHORT_HOSTS = /* @__PURE__ */ new Set(["youtu.be", "www.youtu.be"]);
var VIDEO_PREFIXES = /* @__PURE__ */ new Set(["shorts", "live", "embed", "v", "e"]);
var RESERVED = /* @__PURE__ */ new Set([
  "about",
  "account",
  "attribution_link",
  "c",
  "channel",
  "feed",
  "gaming",
  "hashtag",
  "howyoutubeworks",
  "kids",
  "logout",
  "music",
  "playlist",
  "post",
  "premium",
  "redirect",
  "results",
  "signin",
  "source",
  "t",
  "trending",
  "upload",
  "user",
  "watch"
]);
function segmentsOf(pathname) {
  return pathname.split("/").filter(Boolean).map((s) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  });
}
function parseChannelInput(raw) {
  const value = raw.trim();
  if (!value || /\s/.test(value)) return null;
  if (CHANNEL_ID.test(value)) return "channel_id";
  if (value.startsWith("@")) return HANDLE.test(value) ? "handle" : null;
  let url;
  try {
    url = new URL(value.includes("://") ? value : `https://${value}`);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host32 = url.hostname.toLowerCase();
  const segs = segmentsOf(url.pathname);
  if (SHORT_HOSTS.has(host32)) return segs[0] && VIDEO_ID2.test(segs[0]) ? "video_url" : null;
  if (!YOUTUBE_HOSTS.has(host32) || !segs.length) return null;
  const first = segs[0];
  const lower = first.toLowerCase();
  if (first.startsWith("@")) return HANDLE.test(first) ? "channel_url" : null;
  if (lower === "channel") return segs[1] && CHANNEL_ID.test(segs[1]) ? "channel_url" : null;
  if (lower === "c" || lower === "user") return segs[1] && VANITY.test(segs[1]) ? "channel_url" : null;
  if (lower === "watch") return VIDEO_ID2.test(url.searchParams.get("v") ?? "") ? "video_url" : null;
  if (VIDEO_PREFIXES.has(lower)) return segs[1] && VIDEO_ID2.test(segs[1]) ? "video_url" : null;
  if (RESERVED.has(lower)) return null;
  return VANITY.test(first) ? "channel_url" : null;
}
function pairErrorKind(error) {
  if (error?.code === "ext_endpoint_down") return "ext_endpoint_down";
  if (error?.code === "timeout") return "timeout";
  return "generic";
}
function addErrorOutcome(error) {
  const details = error.details ?? {};
  switch (error.code) {
    case "conflict": {
      const existing = details.channel && typeof details.channel === "object" ? details.channel : null;
      return { state: "exists", key: "link.status.exists", retryable: false, existing };
    }
    case "invalid":
      return { state: "error", key: "link.errors.format", retryable: false };
    case "youtube_error": {
      const status = Number(details.status);
      if (status === 404 || status === 410) return { state: "error", key: "link.errors.not_found", retryable: false };
      if (status === 429) return { state: "error", key: "link.errors.rate_limited", retryable: true };
      return { state: "error", key: "link.errors.youtube_down", retryable: true };
    }
    case "timeout":
      return details.pending === true ? { state: "late", key: "link.status.late", retryable: false } : { state: "error", key: "link.errors.timeout", retryable: true };
    default:
      return { state: "error", key: "link.errors.generic", retryable: true };
  }
}
function findNewDevice(items, baseline, issuedAtS) {
  const fresh = items.filter(
    (d) => d.revoked_at == null && (baseline ? !baseline.includes(d.id) : d.created_at >= issuedAtS - 30)
  );
  if (!fresh.length) return null;
  return fresh.reduce((a, b) => b.created_at > a.created_at ? b : a);
}
function pluralCategory(count2) {
  return count2 === 1 ? "one" : "other";
}
function isSafeExternalUrl(url) {
  return typeof url === "string" && /^https:\/\/[^\s]+$/.test(url);
}

// desktop-src/dialogs/onboarding/parts.tsx
import { Button as Button13, useValue as useValue18 } from "@hermes/plugin-sdk";
import { useCallback as useCallback5, useEffect as useEffect19, useRef as useRef15, useState as useState13 } from "react";
import { jsx as jsx30, jsxs as jsxs24 } from "react/jsx-runtime";
function usePlural() {
  const t = useT("onboarding");
  const locale = useLocale();
  return useCallback5(
    (what, count2) => t(`plural.${what}_${pluralCategory(count2)}`, { count: formatNumber(count2, locale) }),
    [t, locale]
  );
}
function useWindowVisible() {
  return useValue18($windowVisible);
}
function AutoClose({ onDone }) {
  const t = useT("onboarding");
  const locale = useLocale();
  const [left, setLeft] = useState13(AUTO_CLOSE_S);
  const [stayed, setStayed] = useState13(false);
  const fired = useRef15(false);
  const done = useCallback5(() => {
    if (fired.current) return;
    fired.current = true;
    onDone();
  }, [onDone]);
  useEffect19(() => {
    if (stayed) return void 0;
    return maybePluginContext()?.setInterval(() => setLeft((l) => Math.max(0, l - 1)), 1e3);
  }, [stayed]);
  useEffect19(() => {
    if (!stayed && left <= 0) done();
  }, [left, stayed, done]);
  return jsx30("div", { "data-part": "auto-close", children: jsxs24(Stack, { direction: "row", gap: 2, justify: "between", wrap: true, children: [
    jsx30("span", { className: cx("t-label num"), role: "status", "aria-live": "polite", children: stayed ? null : t("done.closing", { seconds: formatNumber(left, locale) }) }),
    jsxs24(Stack, { direction: "row", gap: 2, children: [
      stayed ? null : jsx30(Button13, { variant: "ghost", size: "sm", "data-part": "auto-close-stay", onClick: () => setStayed(true), children: t("done.stay") }),
      jsx30(Button13, { size: "sm", "data-part": "auto-close-now", onClick: done, children: t("done.open_now") })
    ] })
  ] }) });
}

// desktop-src/dialogs/onboarding/demo.tsx
import { Fragment as Fragment16, jsx as jsx31, jsxs as jsxs25 } from "react/jsx-runtime";
function DemoPanel({ seed, autoLoad, onFinish, onDirty }) {
  const t = useT("onboarding");
  const tc2 = useT();
  const plural6 = usePlural();
  const visible = useWindowVisible();
  const [state, setState2] = useState14(seed ?? { phase: "checking" });
  const [reviewing, setReviewing] = useState14(false);
  const { phase } = state;
  const live = phase === "arriving";
  const demo = useRest("GET /demo", {}, { enabled: !seed });
  const status = useRest("GET /status", {}, { refetchInterval: visible && live ? LIVE_POLL_MS2 : false });
  const uiLocale = useUiLocale();
  const load = useCallback6(() => {
    setState2({ phase: "loading" });
    restCall("POST /demo/load", { body: { ui_locale: uiLocale } }).then(
      (report2) => {
        onDirty();
        setState2({ phase: "arriving", report: report2, since: Date.now() });
        restCall("POST /refresh", { body: { force: true } }).catch(() => void 0);
        void invalidateRest(...AFTER_CHANNELS);
      },
      () => setState2({ phase: "error", failed: "load" })
    );
  }, [onDirty, uiLocale]);
  const retryClear = () => {
    setState2((s) => ({ ...s, failed: void 0 }));
    setReviewing(true);
  };
  const clear = () => {
    const before2 = state;
    setReviewing(false);
    setState2({ phase: "cleared" });
    restCall("POST /demo/clear").then(
      () => {
        onDirty();
        void invalidateRest(...AFTER_CHANNELS);
      },
      () => setState2({ ...before2, failed: "clear" })
    );
  };
  const decided = useRef16(!!seed);
  useEffect20(() => {
    if (decided.current || phase !== "checking") return;
    if (demo.data !== void 0) {
      decided.current = true;
      if (demo.data.loaded) setState2({ phase: "loaded" });
      else if (autoLoad) load();
      else setState2({ phase: "idle" });
    } else if (demo.error) {
      decided.current = true;
      if (autoLoad) load();
      else setState2({ phase: "idle" });
    }
  }, [demo.data, demo.error, phase, autoLoad, load]);
  const data = status.data;
  useEffect20(() => {
    if (phase !== "arriving" || !data || state.since === void 0 || seed) return;
    if (status.dataUpdatedAt < state.since) return;
    const videos2 = data.new_total;
    const finished = !data.refresh_running && (videos2 > 0 || (data.last_rss_at ?? 0) * 1e3 > state.since);
    setState2((s) => s.phase !== "arriving" ? s : { ...s, videos: videos2, phase: finished ? "ready" : "arriving" });
  }, [data, status.dataUpdatedAt, phase, state.since, seed]);
  useEffect20(() => {
    if (phase !== "arriving" || seed) return void 0;
    const left = (state.since ?? Date.now()) + DEMO_PATIENCE_MS - Date.now();
    const ready = () => setState2((s) => s.phase === "arriving" ? { ...s, phase: "ready", late: true } : s);
    if (left <= 0) {
      ready();
      return void 0;
    }
    const id = setTimeout(ready, left);
    return () => clearTimeout(id);
  }, [phase, state.since, seed]);
  const report = state.report;
  const videos = state.videos;
  const steps = [
    {
      id: "channels",
      label: t("demo.step_channels"),
      status: phase === "loading" ? "running" : "done",
      detail: report ? `${plural6("channels", report.channels)} · ${plural6("folders", report.folders)}` : void 0
    },
    {
      id: "videos",
      label: t("demo.step_videos"),
      status: phase === "loading" ? "waiting" : phase === "arriving" ? "running" : "done",
      detail: videos !== void 0 && videos > 0 ? plural6("videos", videos) : phase === "ready" && state.late ? t("demo.videos_later") : void 0
    },
    { id: "ready", label: t("demo.step_ready"), status: phase === "ready" ? "done" : "waiting" }
  ];
  const progress = phase === "loading" || phase === "arriving" || phase === "ready";
  const rssDown = progress && data?.rss_down_since != null;
  const clearButton = jsx31(Button14, { variant: "outline", size: "sm", "data-part": "demo-clear", onClick: () => setReviewing(true), children: t("demo.clear") });
  return jsx31("div", { "data-part": "demo", "data-phase": phase, children: jsxs25(Stack, { gap: 5, children: [
    state.failed === "clear" ? jsx31(Banner, { tone: "error", action: { label: tc2("retry"), onClick: retryClear }, children: t("demo.errors.clear") }) : null,
    phase === "error" ? jsx31(Banner, { tone: "error", action: { label: tc2("retry"), onClick: load }, children: t("demo.errors.load") }) : null,
    rssDown ? jsx31(Banner, { tone: "warning", children: t("demo.rss_down") }) : null,
    phase === "checking" ? jsx31(StepProgressSkeleton, { count: 3 }) : null,
    progress ? jsx31(StepProgress, { steps, label: t("demo.steps_label") }) : null,
    progress && report && report.skipped > 0 ? jsx31("p", { className: cx("section-desc t-label"), children: t("demo.skipped", { count: report.skipped }) }) : null,
    phase === "idle" || phase === "error" ? jsx31(Stack, { direction: "row", justify: "end", children: jsx31(Button14, { size: "sm", "data-part": "demo-load", onClick: load, children: t("demo.load") }) }) : null,
    reviewing && (phase === "loaded" || phase === "ready") ? jsx31(DemoClearReview, { onConfirm: clear, onCancel: () => setReviewing(false) }) : null,
    phase === "loaded" && !reviewing ? jsx31(
      EmptyView,
      {
        compact: true,
        icon: "beaker",
        title: t("demo.loaded_title"),
        description: t("demo.loaded_desc"),
        action: jsxs25(Fragment16, { children: [
          clearButton,
          jsx31(Button14, { size: "sm", "data-part": "demo-open", onClick: onFinish, children: t("done.open_now") })
        ] })
      }
    ) : null,
    phase === "cleared" ? jsx31(
      EmptyView,
      {
        compact: true,
        icon: "check",
        title: t("demo.cleared_title"),
        description: t("demo.cleared_desc"),
        action: jsx31(Button14, { variant: "outline", size: "sm", "data-part": "demo-load-again", onClick: load, children: t("demo.load_again") })
      }
    ) : null,
    phase === "arriving" ? jsx31(Stack, { direction: "row", justify: "end", children: jsx31(Button14, { variant: "outline", size: "sm", "data-part": "demo-open", onClick: onFinish, children: t("done.open_now") }) }) : null,
    phase === "ready" && !reviewing ? jsxs25(Stack, { gap: 3, children: [
      jsx31(Stack, { direction: "row", justify: "end", children: clearButton }),
      jsx31(AutoClose, { onDone: onFinish })
    ] }) : null
  ] }) });
}

// desktop-src/dialogs/onboarding/devices.tsx
import { Button as Button17, Codicon as Codicon21 } from "@hermes/plugin-sdk";
import { useState as useState18 } from "react";

// desktop-src/dialogs/onboarding/browser-prefs.tsx
import { SegmentedControl as SegmentedControl2, Switch, host as host11 } from "@hermes/plugin-sdk";
import { useId as useId3, useRef as useRef17, useState as useState15 } from "react";
import { jsx as jsx32, jsxs as jsxs26 } from "react/jsx-runtime";
var POSITIONS = ["left", "right", "off"];
function BrowserPrefsSection() {
  const t = useT("onboarding");
  const tc2 = useT();
  const visible = useWindowVisible();
  const query = useRest("GET /prefs/browser", {}, { refetchInterval: (_d, err) => visible && !(err && isMissingRoute(err)) ? STATUS_POLL_MS : false });
  const error = useLastError(query);
  const missing = error !== null && isMissingRoute(error);
  useRetryOnError(query, !missing);
  const [pending2, setPending] = useState15({});
  const writes = useRef17(0);
  const switchId = useId3();
  if (query.data === void 0) {
    if (!error) return null;
    const retry5 = { label: tc2("retry"), onClick: () => void query.refetch() };
    return jsx32("div", { className: cx("obprefs"), "data-part": "browser-prefs", children: missing ? jsx32("div", { "data-part": "browser-prefs-restart", children: jsx32(Banner, { tone: "warning", icon: "debug-restart", action: retry5, children: tc2("update_restart") }) }) : jsx32(Banner, { tone: "error", icon: "browser", action: retry5, children: t("browser.error") }) });
  }
  const prefs = { ...query.data, ...pending2 };
  const save = (patch2) => {
    const write2 = ++writes.current;
    setPending((p) => ({ ...p, ...patch2 }));
    const clear = () => setPending((p) => {
      const next = { ...p };
      for (const k of Object.keys(patch2)) if (next[k] === patch2[k]) delete next[k];
      return next;
    });
    restCall("PATCH /prefs/browser", { body: patch2 }).then(
      async (stored) => {
        if (write2 === writes.current) updateRestData("GET /prefs/browser", () => stored);
        await invalidateRest("GET /prefs/browser").catch(() => void 0);
        clear();
      },
      (err) => {
        clear();
        host11.notify({ kind: "error", message: t("browser.save_failed", { error: errorText(tc2, toApiError(err)) }) });
      }
    );
  };
  const options = POSITIONS.map((id) => ({ id, label: t(`browser.position_${id}`) }));
  return jsx32("div", { className: cx("obprefs"), "data-part": "browser-prefs", children: jsxs26(Section, { title: t("browser.title"), description: t("browser.desc"), children: [
    jsxs26("div", { className: cx("sgroup"), children: [
      jsxs26("div", { className: cx("srow obprefs-row"), "data-part": "browser-position", children: [
        jsx32("div", { className: cx("srow-main"), children: jsx32("span", { className: cx("srow-subject t-body"), id: `${switchId}-pos`, children: t("browser.position") }) }),
        jsx32("div", { className: cx("srow-actions"), role: "group", "aria-labelledby": `${switchId}-pos`, children: jsx32(
          SegmentedControl2,
          {
            options,
            value: prefs.bar_position,
            onChange: (id) => {
              if (id !== prefs.bar_position) save({ bar_position: id });
            },
            sizing: "content"
          }
        ) })
      ] }),
      jsxs26("div", { className: cx("srow obprefs-row"), children: [
        jsxs26("div", { className: cx("srow-main"), children: [
          jsx32("label", { className: cx("srow-subject t-body"), htmlFor: switchId, children: t("browser.only_favorites") }),
          jsx32("span", { className: cx("srow-reason srow-reason-wrap t-label"), children: t("browser.only_favorites_hint") })
        ] }),
        jsx32("div", { className: cx("srow-actions"), children: jsx32(
          Switch,
          {
            id: switchId,
            "data-part": "browser-only-favorites",
            checked: prefs.only_favorites,
            onCheckedChange: (checked) => save({ only_favorites: checked })
          }
        ) })
      ] })
    ] }),
    jsx32("p", { className: cx("obprefs-note t-label"), "data-part": "browser-sync-note", children: t("browser.sync_note") })
  ] }) });
}

// desktop-src/dialogs/onboarding/network.tsx
import { Button as Button16, Codicon as Codicon20 } from "@hermes/plugin-sdk";
import { useCallback as useCallback7, useState as useState17 } from "react";

// desktop-src/lib/ext-network.ts
function networkOf(raw) {
  if (!raw || typeof raw !== "object") return void 0;
  const r = raw;
  const bind = r.bind === "local_network" ? "local_network" : "loopback";
  const listening = r.listening === "local_network" || r.listening === "loopback" ? r.listening : r.listening === null ? null : bind;
  const reasons = ["wsl", "unavailable", "needs_crypto"];
  const reason = reasons.includes(r.reason) ? r.reason : "";
  const addresses = Array.isArray(r.addresses) ? r.addresses.filter((a) => !!a && typeof a.address === "string").map((a) => ({ address: a.address })) : [];
  const suggested = typeof r.suggested === "string" && addresses.some((a) => a.address === r.suggested) ? r.suggested : null;
  const ordered = suggested === null ? addresses : [...addresses.filter((a) => a.address === suggested), ...addresses.filter((a) => a.address !== suggested)];
  return { bind, listening, pending: r.pending === true, port: typeof r.port === "number" ? r.port : null, addresses: ordered, suggested, reason };
}
var DOWNLOAD_ROUTE = "GET /extension/download";
var REVOKE_AFTER_MS = 6e4;
var ZIP_NAME = /^HermesTube-extension-[0-9]+(?:\.[0-9]+){0,3}\.zip$/;
function bytesOf(b64) {
  const text2 = atob(b64);
  const out = new Uint8Array(text2.length);
  for (let i = 0; i < text2.length; i++) out[i] = text2.charCodeAt(i);
  return out;
}
async function downloadExtension() {
  const data = await restCallLoose(DOWNLOAD_ROUTE);
  const name = typeof data?.file_name === "string" && ZIP_NAME.test(data.file_name) ? data.file_name : null;
  const bytes = typeof data?.zip_b64 === "string" ? bytesOf(data.zip_b64) : null;
  if (!name || !bytes || bytes.length !== data?.size) throw new Error("invalid extension download");
  const blob = new Blob([bytes], { type: "application/zip" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.rel = "noopener";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS);
  return name;
}

// desktop-src/dialogs/onboarding/download.tsx
import { Button as Button15, Codicon as Codicon19 } from "@hermes/plugin-sdk";
import { useState as useState16 } from "react";
import { jsx as jsx33, jsxs as jsxs27 } from "react/jsx-runtime";
function DownloadExtension({ update = false }) {
  const t = useT("onboarding");
  const tc2 = useT();
  const [state, setState2] = useState16({ kind: "idle" });
  if (state.kind === "missing") {
    return jsx33("div", { "data-part": "ext-download", "data-state": "missing", children: jsx33(Banner, { tone: "warning", icon: "debug-restart", children: tc2("update_restart") }) });
  }
  const run = () => {
    setState2({ kind: "busy" });
    downloadExtension().then(
      (file) => setState2({ kind: "saved", file }),
      (error) => setState2(isMissingRoute(error) ? { kind: "missing" } : { kind: "failed" })
    );
  };
  return jsx33("div", { "data-part": "ext-download", "data-state": state.kind, children: jsxs27(Stack, { gap: 2, children: [
    jsx33(Stack, { direction: "row", gap: 2, align: "center", wrap: true, children: jsxs27(Button15, { variant: "secondary", size: "sm", onClick: run, disabled: state.kind === "busy", "data-part": "ext-download-button", children: [
      jsx33(Codicon19, { name: "desktop-download", size: 14 }),
      update ? t("pair.download.update") : t("pair.download.button")
    ] }) }),
    state.kind === "saved" ? jsx33("p", { className: cx("t-label"), role: "status", "data-part": "ext-download-saved", children: t("pair.download.saved", { file: state.file }) }) : null,
    state.kind === "failed" ? jsx33("p", { className: cx("t-label"), role: "alert", "data-part": "ext-download-failed", children: t("pair.download.failed") }) : null
  ] }) });
}

// desktop-src/dialogs/onboarding/network.tsx
import { jsx as jsx34, jsxs as jsxs28 } from "react/jsx-runtime";
function useExtNetwork(enabled = true) {
  const query = useRest("GET /network", {}, { enabled });
  const error = useLastError(query);
  return { query, error, data: networkOf(query.data) };
}
function setNetwork(bind) {
  return restCall("POST /network", { body: { bind } }).then(() => invalidateRest("GET /network", "GET /status"));
}
function NetworkChoice({ download = false } = {}) {
  const t = useT("onboarding");
  const tc2 = useT();
  const { query, error, data } = useExtNetwork();
  const missing = error !== null && isMissingRoute(error);
  const [busy, setBusy] = useState17(false);
  const [failed, setFailed] = useState17(false);
  const wide = data?.bind === "local_network";
  const flip = useCallback7(() => {
    setBusy(true);
    setFailed(false);
    void setNetwork(wide ? "loopback" : "local_network").catch(() => setFailed(true)).finally(() => setBusy(false));
  }, [wide]);
  if (data === void 0 && error !== null) {
    return jsx34("div", { "data-part": "pair-network", className: cx("t-body"), children: jsx34("div", { "data-part": "pair-network-restart", children: missing ? jsx34(Banner, { tone: "warning", icon: "debug-restart", children: tc2("update_restart") }) : jsx34(Banner, { tone: "warning", icon: "debug-restart", action: { label: tc2("retry"), onClick: () => void query.refetch() }, children: t("pair.network.failed") }) }) });
  }
  if (data === void 0) return jsx34("div", { "data-part": "pair-network", "aria-busy": true });
  const listening = data.listening === "local_network" && data.port !== null;
  const reason = wide && !data.pending ? data.reason || (listening && data.addresses.length ? "" : "unavailable") : "";
  const shown = wide && !data.pending && listening && !reason && data.addresses.length > 0;
  const first = data.suggested === null ? data.addresses : data.addresses.filter((item) => item.address === data.suggested);
  const others = data.suggested === null ? [] : data.addresses.filter((item) => item.address !== data.suggested);
  const state = data.pending ? "pending" : shown ? "on" : wide ? "blocked" : "off";
  const stateText = data.pending ? t("pair.network.pending") : shown ? t("pair.network.on") : wide ? null : t("pair.network.off");
  const icon = data.pending ? "loading" : shown ? "broadcast" : "lock";
  return jsx34("div", { "data-part": "pair-network", "data-state": state, className: cx("t-body obnet"), children: jsxs28(Stack, { gap: 2, children: [
    jsxs28(Stack, { gap: 1, children: [
      jsx34("span", { className: cx("t-strong"), "data-part": "pair-network-title", children: t("pair.network.title") }),
      jsx34("span", { className: cx("t-label"), children: t("pair.network.effect") })
    ] }),
    stateText ? jsx34("div", { "data-part": "pair-network-state", children: jsxs28(Stack, { direction: "row", gap: 2, align: "center", children: [
      jsx34("span", { "data-part": "pair-network-icon", "aria-hidden": "true", children: jsx34(Codicon20, { name: icon, size: 12, spinning: data.pending }) }),
      jsx34("span", { className: cx("t-label"), children: stateText })
    ] }) }) : null,
    shown ? jsx34("ul", { "data-part": "pair-network-addresses", children: first.map((item) => jsx34("li", { children: jsxs28("code", { children: [
      item.address,
      ":",
      data.port
    ] }) }, item.address)) }) : null,
    shown && others.length > 0 ? jsxs28(Stack, { gap: 1, children: [
      jsx34("span", { className: cx("t-label"), "data-part": "pair-network-others-title", children: t("pair.network.others") }),
      jsx34("ul", { "data-part": "pair-network-others", children: others.map((item) => jsx34("li", { children: jsxs28("code", { children: [
        item.address,
        ":",
        data.port
      ] }) }, item.address)) })
    ] }) : null,
    reason ? jsx34("div", { "data-part": "pair-network-reason", "data-reason": reason, children: jsx34(Banner, { tone: "warning", icon: "warning", children: t(`pair.network.reason.${reason}`) }) }) : null,
    jsx34(Stack, { direction: "row", children: jsx34(Button16, { variant: "secondary", size: "sm", onClick: flip, disabled: busy || data.pending, "data-part": "pair-network-toggle", children: busy ? t("pair.network.busy") : wide ? t("pair.network.turn_off") : t("pair.network.turn_on") }) }),
    failed ? jsx34("p", { role: "alert", "data-part": "pair-network-failed", children: t("pair.network.failed") }) : null,
    download && shown ? jsxs28(Stack, { gap: 1, children: [
      jsx34("span", { className: cx("t-label"), children: t("pair.download.hint") }),
      jsx34(DownloadExtension, {})
    ] }) : null
  ] }) });
}

// desktop-src/dialogs/onboarding/devices.tsx
import { jsx as jsx35, jsxs as jsxs29 } from "react/jsx-runtime";
function DevicesSection({ showPrefs = false, network: withNetwork = true } = {}) {
  const t = useT("onboarding");
  const tc2 = useT();
  const locale = useLocale();
  const query = useRest("GET /devices", {}, { refetchInterval: useWindowVisible() ? STATUS_POLL_MS : false });
  useRetryOnError(query);
  const error = useLastError(query);
  const paired = (query.data?.items ?? []).some((d) => d.revoked_at == null);
  const setup = useExtensionSetupStatus(paired);
  const shipped = shippedOf(setup.data);
  const written = folderHoldsShipped(setup.data);
  const [removed, setRemoved] = useState18(/* @__PURE__ */ new Set());
  const [confirming, setConfirming] = useState18(null);
  const [failed, setFailed] = useState18(null);
  const network = useExtNetwork();
  const open = withNetwork && network.data?.bind === "local_network";
  const [netBusy, setNetBusy] = useState18(false);
  const [netFailed, setNetFailed] = useState18(false);
  const turnOff = () => {
    setNetBusy(true);
    setNetFailed(false);
    void setNetwork("loopback").catch(() => setNetFailed(true)).finally(() => setNetBusy(false));
  };
  const networkLine = open ? jsxs29("div", { "data-part": "devices-network", className: cx("t-label"), children: [
    jsxs29(Stack, { direction: "row", gap: 2, align: "center", wrap: true, children: [
      jsx35(Codicon21, { name: "broadcast", size: 12 }),
      jsx35("span", { children: t("devices.network_on") }),
      jsx35(Button17, { variant: "ghost", size: "xs", "data-part": "devices-network-off", disabled: netBusy, onClick: turnOff, children: t("devices.network_turn_off") })
    ] }),
    netFailed ? jsx35("p", { role: "alert", children: t("devices.network_failed") }) : null
  ] }) : null;
  if (query.data === void 0) {
    if (!error) return null;
    return jsx35("div", { "data-part": "devices", children: jsx35(Banner, { tone: "error", icon: "plug", action: { label: tc2("retry"), onClick: () => void query.refetch() }, children: t("devices.error") }) });
  }
  const items = query.data.items.filter((d) => d.revoked_at == null && !removed.has(d.id));
  if (!items.length && !failed) return networkLine ? jsx35("div", { "data-part": "devices", children: networkLine }) : null;
  const nameOf = (d) => d.name?.trim() || t("pair.unnamed");
  const now = Date.now();
  const target = items.find((d) => d.id === confirming) ?? null;
  const revoke = (d) => {
    setConfirming(null);
    setFailed(null);
    setRemoved((s) => new Set(s).add(d.id));
    restCall("POST /devices/{id}/revoke", { path: { id: d.id } }).then(
      () => void invalidateRest("GET /devices", "GET /status"),
      () => {
        setRemoved((s) => {
          const next = new Set(s);
          next.delete(d.id);
          return next;
        });
        setFailed(nameOf(d));
      }
    );
  };
  return jsxs29("div", { "data-part": "devices", children: [
    jsxs29(Section, { title: t("devices.title"), count: items.length, description: t("devices.desc"), children: [
      networkLine,
      failed ? jsx35(Banner, { tone: "error", onDismiss: () => setFailed(null), children: t("devices.revoke_failed", { name: failed }) }) : null,
      items.length ? jsx35("div", { className: cx("sgroup"), children: jsx35("div", { role: "list", children: items.map((d) => {
        const name = nameOf(d);
        const online = d.last_seen != null && now / 1e3 - d.last_seen <= ONLINE_WINDOW_S;
        return jsxs29("div", { role: "listitem", className: cx("srow"), "data-part": "device-row", "data-id": d.id, children: [
          jsx35("span", { className: cx("approval-icon"), "aria-hidden": "true", children: jsx35(Codicon21, { name: "browser", size: 15 }) }),
          jsxs29("div", { className: cx("srow-main"), children: [
            jsxs29("div", { className: cx("srow-line t-body"), children: [
              jsx35("span", { className: cx("srow-subject"), title: name, children: name }),
              online ? jsx35(Dot, { tone: "success", label: t("devices.online") }) : null
            ] }),
            jsx35("div", { className: cx("srow-reason t-label num"), children: d.last_seen != null ? t("devices.seen", { when: formatRelative(d.last_seen, now, locale) }) : t("devices.never_seen") })
          ] }),
          jsx35("div", { className: cx("srow-actions"), children: jsx35(
            Button17,
            {
              variant: "ghost",
              size: "xs",
              "data-part": "device-revoke",
              "aria-label": t("devices.revoke_label", { name }),
              "aria-expanded": confirming === d.id,
              onClick: () => setConfirming(confirming === d.id ? null : d.id),
              children: t("devices.revoke")
            }
          ) }),
          needsUpdate(d, shipped) ? jsxs29("div", { className: cx("srow-reason srow-reason-wrap t-label obdevice-note"), "data-part": "device-outdated", "data-tone": "warning", children: [
            jsx35(Codicon21, { name: "warning", size: 12 }),
            " ",
            written ? t("devices.reload_left") : otherFiles(d, shipped) ? t("devices.other_files") : d.ext_version ? t("devices.outdated", { version: d.ext_version }) : t("devices.outdated_unknown")
          ] }) : null
        ] }, d.id);
      }) }) }) : null,
      target ? jsx35(
        ApprovalCard,
        {
          autoFocus: true,
          title: t("devices.revoke_title", { name: nameOf(target) }),
          description: t("devices.revoke_desc"),
          effects: [t("devices.revoke_effect_stop"), t("devices.revoke_effect_again")],
          confirmLabel: t("devices.revoke_confirm", { name: nameOf(target) }),
          cancelLabel: t("devices.revoke_cancel"),
          onConfirm: () => revoke(target),
          onCancel: () => setConfirming(null)
        }
      ) : null
    ] }),
    showPrefs && items.length ? jsx35(BrowserPrefsSection, {}) : null
  ] });
}

// desktop-src/dialogs/onboarding/link.tsx
import { Button as Button18, Codicon as Codicon22, Input } from "@hermes/plugin-sdk";
import { useEffect as useEffect21, useId as useId4, useRef as useRef18, useState as useState19 } from "react";
import { jsx as jsx36, jsxs as jsxs30 } from "react/jsx-runtime";
var keySeq = 0;
var nextKey = () => `l${++keySeq}`;
function LinkPanel({ seed, onFinish, onDirty, autoFocus = true }) {
  const t = useT("onboarding");
  const errorId = useId4();
  const hintId = useId4();
  const inputRef = useRef18(null);
  const [draft, setDraft] = useState19(seed?.draft ?? "");
  const [fieldError, setFieldError] = useState19(seed?.fieldError ?? null);
  const [items, setItems] = useState19(seed?.items ?? []);
  useEffect21(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);
  const update = (key, patch2) => setItems((list) => list.map((i) => i.key === key ? { ...i, ...patch2 } : i));
  const add = (text2, key = nextKey()) => {
    setItems((list) => {
      const fresh = { key, input: text2, state: "pending" };
      return list.some((i) => i.key === key) ? list.map((i) => i.key === key ? fresh : i) : [fresh, ...list];
    });
    restCall("POST /channels/add", { body: { url_or_handle: text2 } }).then(
      (channel) => {
        onDirty();
        update(key, { state: "added", channel, errorKey: void 0, undoFailed: false });
        void invalidateRest(...AFTER_CHANNELS);
      },
      (error) => {
        const out = addErrorOutcome(toApiError(error));
        if (out.state === "late") onDirty();
        update(key, { state: out.state, errorKey: out.key, retryable: out.retryable, existing: out.existing ?? null });
      }
    );
  };
  const submit = (e) => {
    e?.preventDefault();
    const text2 = draft.trim();
    if (!text2) {
      setFieldError("empty");
      inputRef.current?.focus();
      return;
    }
    if (!parseChannelInput(text2)) {
      setFieldError("format");
      inputRef.current?.focus();
      return;
    }
    setFieldError(null);
    setDraft("");
    add(text2);
    inputRef.current?.focus();
  };
  const undo = async (item) => {
    const id = item.channel?.id;
    if (!id) return;
    update(item.key, { state: "undoing", undoFailed: false });
    try {
      const { items: changes } = await restCall("GET /changes", { query: { limit: 50 } });
      const entry = changes.find((c) => c.action === "channel_add" && c.payload?.channel_id === id && c.undone_at == null);
      if (!entry) throw new Error("change not found");
      await restCall("POST /changes/{id}/undo", { path: { id: entry.id } });
      update(item.key, { state: "undone" });
      onDirty();
      void invalidateRest(...AFTER_CHANNELS, "GET /changes");
    } catch {
      update(item.key, { state: "added", undoFailed: true });
    }
  };
  const dismiss = (key) => setItems((list) => list.filter((i) => i.key !== key));
  const anyKept = items.some((i) => i.state === "added" || i.state === "late" || i.state === "exists");
  return jsx36("div", { "data-part": "link", children: jsxs30(Stack, { gap: 5, children: [
    jsx36("form", { onSubmit: submit, noValidate: true, "data-part": "link-form", children: jsxs30(Stack, { gap: 2, children: [
      jsxs30(Stack, { direction: "row", gap: 2, align: "center", children: [
        jsx36(
          Input,
          {
            ref: inputRef,
            "data-part": "link-input",
            name: "channel",
            type: "text",
            inputMode: "url",
            autoComplete: "off",
            spellCheck: false,
            value: draft,
            placeholder: t("link.placeholder"),
            "aria-label": t("link.label"),
            "aria-invalid": fieldError ? true : void 0,
            "aria-describedby": fieldError ? errorId : hintId,
            onChange: (e) => {
              setDraft(e.target.value);
              if (fieldError) setFieldError(null);
            }
          }
        ),
        jsxs30(Button18, { type: "submit", size: "sm", "data-part": "link-submit", children: [
          jsx36(Codicon22, { name: "add", size: 14 }),
          t("link.submit")
        ] })
      ] }),
      fieldError ? jsx36("p", { id: errorId, className: cx("t-label"), role: "alert", "data-part": "link-error", children: t(`link.errors.${fieldError}`) }) : jsx36("p", { id: hintId, className: cx("section-desc t-label"), children: t("link.examples") })
    ] }) }),
    items.length ? jsxs30("section", { className: cx("sgroup"), "data-part": "link-list", "aria-label": t("link.list_title"), children: [
      jsx36("header", { className: cx("sgroup-head"), children: jsx36("h3", { className: cx("sgroup-title t-head"), children: jsx36("span", { className: cx("truncate"), children: t("link.list_title") }) }) }),
      jsx36("div", { role: "list", children: items.map((item) => jsx36(
        LinkRow,
        {
          item,
          onUndo: () => void undo(item),
          onRetry: () => add(item.input, item.key),
          onAddAgain: () => add(item.channel?.url ?? item.input, item.key),
          onDismiss: () => dismiss(item.key)
        },
        item.key
      )) })
    ] }) : null,
    anyKept ? jsx36(Stack, { direction: "row", justify: "end", children: jsx36(Button18, { variant: "outline", size: "sm", "data-part": "link-done", onClick: onFinish, children: t("link.done") }) }) : null
  ] }) });
}
function LinkRow({
  item,
  onUndo,
  onRetry,
  onAddAgain,
  onDismiss
}) {
  const t = useT("onboarding");
  const ch = item.channel ?? null;
  const shown = ch ?? item.existing ?? null;
  const title = shown?.title || item.input;
  const busy = item.state === "pending" || item.state === "undoing";
  let reason;
  switch (item.state) {
    case "pending":
      reason = t("link.status.pending");
      break;
    case "added":
      reason = item.undoFailed ? t("link.errors.undo_failed") : ch?.handle ? t("link.status.added", { handle: ch.handle }) : t("link.status.added_plain");
      break;
    case "undoing":
      reason = t("link.status.undoing");
      break;
    case "undone":
      reason = t("link.status.undone");
      break;
    default:
      reason = item.errorKey ? t(item.errorKey) : t("link.errors.generic");
  }
  const avatar = shown?.title && (item.state !== "pending" || ch) ? jsx36(ChannelAvatar, { title: shown.title, thumb: shown.thumb ?? null, size: 28 }) : item.state === "error" || item.state === "late" ? jsx36("span", { className: cx("approval-icon"), "aria-hidden": "true", children: jsx36(Codicon22, { name: item.state === "late" ? "clock" : "warning", size: 14 }) }) : jsx36(ChannelAvatarSkeleton, { size: 28 });
  return jsxs30(
    "div",
    {
      role: "listitem",
      className: cx("srow"),
      "data-part": "link-row",
      "data-state": item.state,
      "data-status": item.state === "undone" ? "rejected" : "pending",
      "aria-busy": busy ? true : void 0,
      children: [
        avatar,
        jsxs30("div", { className: cx("srow-main"), children: [
          jsx36("div", { className: cx("srow-line t-body"), children: jsx36("span", { className: cx("srow-subject"), title, children: title }) }),
          item.state === "error" || item.undoFailed ? jsx36("p", { className: cx("t-label"), role: "alert", children: reason }) : jsx36("div", { className: cx("srow-reason t-label"), title: reason, children: reason })
        ] }),
        jsxs30("div", { className: cx("srow-actions"), children: [
          busy ? jsx36(Codicon22, { name: "loading", size: 14, spinning: true }) : null,
          item.state === "added" ? jsxs30(Button18, { variant: "ghost", size: "xs", "data-part": "link-undo", onClick: onUndo, children: [
            jsx36(Codicon22, { name: "discard", size: 12 }),
            t("link.undo")
          ] }) : null,
          item.state === "undone" ? jsx36(Button18, { variant: "ghost", size: "xs", "data-part": "link-add-again", onClick: onAddAgain, children: t("link.add_again") }) : null,
          item.state === "error" && item.retryable ? jsx36(Button18, { variant: "ghost", size: "xs", "data-part": "link-retry", onClick: onRetry, children: t("link.retry") }) : null,
          item.state === "error" || item.state === "exists" || item.state === "late" ? jsx36(Button18, { variant: "ghost", size: "icon-xs", "data-part": "link-dismiss", "aria-label": t("link.dismiss"), onClick: onDismiss, children: jsx36(Codicon22, { name: "close", size: 14 }) }) : null
        ] })
      ]
    }
  );
}

// desktop-src/dialogs/onboarding/pair.tsx
import { Button as Button20, Codicon as Codicon24 } from "@hermes/plugin-sdk";
import { useCallback as useCallback8, useEffect as useEffect23, useRef as useRef20, useState as useState21 } from "react";

// desktop-src/dialogs/onboarding/remote.tsx
import { jsx as jsx37, jsxs as jsxs31 } from "react/jsx-runtime";
function RemotePairSide() {
  const t = useT("onboarding");
  const visible = useWindowVisible();
  const devices = useRest("GET /devices", {}, { refetchInterval: visible ? STATUS_POLL_MS : false });
  const status = useRest("GET /status", {});
  const version = status.data?.desktop_build?.version || null;
  const outdated = !!version && (devices.data?.items ?? []).some((d) => d.revoked_at == null && needsUpdate(d, { version, build: null }));
  return jsx37("div", { "data-part": "pair-remote", className: cx("t-body"), children: jsxs31(Stack, { gap: 3, children: [
    jsx37("span", { className: cx("t-strong"), children: t("pair.remote.title") }),
    jsxs31("ol", { "data-part": "pair-remote-steps", className: cx("t-label obremote-steps"), children: [
      jsxs31("li", { children: [
        "1. ",
        t("pair.remote.step_network")
      ] }),
      jsxs31("li", { children: [
        "2. ",
        t("pair.remote.step_download")
      ] }),
      jsxs31("li", { children: [
        "3. ",
        t("pair.remote.step_pair")
      ] })
    ] }),
    jsx37(NetworkChoice, {}),
    jsx37(DownloadExtension, { update: outdated }),
    outdated ? jsx37("p", { className: cx("t-label"), "data-part": "pair-remote-update", children: t("pair.remote.update_hint") }) : null
  ] }) });
}

// desktop-src/dialogs/onboarding/setup.tsx
import { Button as Button19, Codicon as Codicon23, CopyButton as CopyButton3, host as host12 } from "@hermes/plugin-sdk";
import { useEffect as useEffect22, useRef as useRef19, useState as useState20 } from "react";

// desktop-src/dialogs/onboarding/setup-request.ts
var DEFAULT_EXTENSIONS_URL = "chrome://extensions/";
var OS_NAME = {
  macos: "macOS",
  linux: "Linux",
  windows: "Windows",
  other: "an operating system Hermes cannot open apps on"
};
function shellQuote(value) {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}
var SAFE_APP_ID = /^[A-Za-z0-9._-]{1,200}$/;
function flatpakAccessCommand(browser, path2) {
  if (!browser || browser.sandbox !== "flatpak" || !browser.app_id || !SAFE_APP_ID.test(browser.app_id) || !path2) return null;
  return `flatpak override --user --filesystem=${shellQuote(`${path2}:ro`)} ${browser.app_id}`;
}
function buildHermesRequest({ platform, path: path2, browser, folderReady, wsl }) {
  const name = browser?.name ?? "a Chromium browser (Chrome, Edge, Brave, Chromium, Vivaldi or Opera)";
  const url = browser?.extensions_url ?? DEFAULT_EXTENSIONS_URL;
  const system = platform ? OS_NAME[platform] : "unknown";
  const lines = [
    "Please help me finish installing the HermesTube browser extension. Guide me step by step; I will do the clicks in the browser myself.",
    "",
    `- Computer where Hermes runs: ${wsl ? `Windows, with Hermes inside WSL${wsl.distro ? ` (${wsl.distro})` : ""}` : system}`,
    `- Extension folder: ${path2 || "(not known yet)"}${folderReady ? " (already prepared by the HermesTube plugin)" : ' (the HermesTube plugin creates it when I press "Set up the extension")'}`,
    `- Browser: ${name} (Extensions page: ${url})`
  ];
  if (browser?.sandbox) {
    lines.push(
      `- The browser is installed as a ${browser.sandbox === "flatpak" ? "Flatpak" : "snap"}${browser.app_id ? ` (${browser.app_id})` : ""}; ${browser.folder_visible ? "it should be able to read the folder." : "it may not be able to read the folder."}`
    );
  }
  if (wsl) {
    lines.push(
      "- The browser runs on Windows; Hermes runs inside WSL, on this same computer. The extension looks for Hermes at 127.0.0.1."
    );
    if (!wsl.interop) {
      lines.push("- WSL interop is off, so Hermes could not start Windows programs: I open the browser and the folder myself.");
    }
    if (!wsl.windows_folder) {
      lines.push(
        "- Hermes did not find my Windows user folder, so the extension folder is on WSL's disk. If the browser does not accept that path, I can copy the folder to my Windows user folder and load the copy."
      );
    }
  }
  lines.push(
    "",
    "What the browser needs from me:",
    `1. Open ${url} in ${browser?.name ?? "the browser"}.`,
    '2. Turn on "Developer mode".',
    '3. Click "Load unpacked" and choose the folder above (or drag the folder onto the page).',
    '4. The extension opens a tab that asks for a 6-digit code; HermesTube shows the code in its "Connect the browser extension" dialog.',
    "",
    "You may check that the folder exists, list its files and look at what is installed, and explain what you find. Rules:",
    "- Do not read, change or delete anything in the browser's profile or settings (Preferences, Secure Preferences, extension databases, cookies, history).",
    "- Do not try to get around the steps the browser requires: no command-line flags such as --load-extension, no browser policies, no automated clicks or keystrokes on my screen. I turn on Developer mode and load the folder myself.",
    "- Do not install, download, update or remove anything without first telling me what and why, and waiting for my OK.",
    '- Do not change or delete the extension folder. If it is missing or broken, tell me to press "Set up the extension" in HermesTube again.'
  );
  return lines.join("\n");
}
function canAskHermes(host32) {
  const h = host32;
  return typeof h?.newChat === "function" && typeof h?.composer?.setDraft === "function";
}
var ASK_ATTEMPTS = 8;
var ASK_RETRY_MS = 250;
var wait2 = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function askHermes(host32, text2) {
  if (!canAskHermes(host32)) return false;
  const h = host32;
  try {
    h.newChat();
  } catch {
    return false;
  }
  for (let i = 0; i < ASK_ATTEMPTS; i += 1) {
    await wait2(ASK_RETRY_MS);
    try {
      if (await h.composer.setDraft("new", text2)) return true;
    } catch {
    }
  }
  return false;
}

// desktop-src/dialogs/onboarding/setup.tsx
import { Fragment as Fragment17, jsx as jsx38, jsxs as jsxs32 } from "react/jsx-runtime";
var EXTENSIONS_URL = DEFAULT_EXTENSIONS_URL;
var GESTURES = ["dev", "drag", "code"];
var BROWSER_TEXT_KEYS = /* @__PURE__ */ new Set(["chrome", "chromium", "edge", "brave", "vivaldi", "opera", "arc"]);
function helloAfter(seen2, base, atMs) {
  if (typeof seen2 !== "number") return false;
  if (typeof base === "number") return seen2 > base;
  return base === null || seen2 >= Math.floor(atMs / 1e3);
}
function isOlderBackend(error) {
  const api = toApiError(error);
  return api.code === "not_found" && !error?.transport;
}
function ThisComputerNotice() {
  const t = useT("onboarding");
  return jsx38("div", { "data-part": "ext-setup", "data-phase": "this-computer", children: jsx38(Banner, { tone: "info", icon: "info", title: t("pair.setup.this_computer.title"), children: t("pair.setup.this_computer.body") }) });
}
function ExtensionSetup({ connected, seedResult, seedGesture, seedShown, onDone, onCodeStep }) {
  const t = useT("onboarding");
  const tc2 = useT();
  const locale = useLocale();
  const place = useGatewayPlace();
  const status = useExtensionSetupStatus();
  const statusError = useLastError(status);
  const olderBackend = statusError !== null && isOlderBackend(statusError);
  const readFailed = statusError !== null && !olderBackend;
  useRetryOnError(status, readFailed && !connected);
  const [busy, setBusy] = useState20(false);
  const [result, setResult] = useState20(seedResult ?? null);
  const [error, setError] = useState20(null);
  const [choice, setChoice] = useState20(null);
  const [ask, setAsk] = useState20("idle");
  const [manualToggled, setManualToggled] = useState20(null);
  const [repairRun, setRepairRun] = useState20(false);
  const [gesture, setGesture] = useState20(seedGesture ?? "dev");
  const [shown, setShown] = useState20(seedShown ?? false);
  const busyRef = useRef19(false);
  const mounted = useRef19(true);
  const visible = useWindowVisible();
  const awaitingReload = !connected && result?.action === "updated";
  const devices = useRest("GET /devices", {}, { enabled: awaitingReload, refetchInterval: awaitingReload && visible ? LIVE_POLL_MS2 : false });
  const [reloadBase, setReloadBase] = useState20(null);
  const items = devices.data?.items ?? [];
  useEffect22(() => {
    if (!awaitingReload || !result || !devices.data || reloadBase?.result === result) return;
    const written = writtenOf(result);
    setReloadBase({ result, ids: items.filter((d) => d.revoked_at == null && !runsWritten(d, written)).map((d) => d.id) });
  }, [awaitingReload, result, devices.data, reloadBase]);
  const pending2 = reloadBase?.result === result ? reloadBase.ids : null;
  const end = !pending2?.length || !result ? null : reloadEnd(pending2, items, writtenOf(result));
  const reloaded = end === "updated";
  useEffect22(() => {
    if (end !== "gone") return;
    setResult(null);
    setShown(false);
  }, [end]);
  const [clicked2, setClicked] = useState20(null);
  const watchHello = !connected && clicked2 !== null && result !== null && result.action !== "updated" && gesture !== "code";
  const hello = useRest("GET /status", {}, { enabled: watchHello, refetchInterval: watchHello && visible ? LIVE_POLL_MS2 : false });
  const seenAt = hello.data?.ext_pairing_seen_at;
  useEffect22(() => {
    if (!watchHello || !clicked2 || !helloAfter(seenAt, clicked2.used ?? clicked2.base, clicked2.at)) return;
    setClicked({ ...clicked2, used: seenAt });
    setGesture("code");
  }, [watchHello, seenAt, clicked2]);
  const codeStep = !connected && result !== null && result.action !== "updated" && gesture === "code";
  useEffect22(() => {
    onCodeStep?.(codeStep);
  }, [codeStep, onCodeStep]);
  useEffect22(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  if (connected) return null;
  if (!place.known) return jsx38("div", { "data-part": "ext-setup", "data-phase": "loading", "aria-busy": true });
  if (place.remote) return jsx38(ThisComputerNotice, {});
  const data = status.data;
  const browsers = Array.isArray(data?.browsers) ? data.browsers : [];
  const selected = browsers.find((b) => b.key === choice) ?? browsers[0] ?? null;
  const browser = result ? result.browser ?? selected : selected;
  const browserName = browser?.name ?? t("pair.setup.browser_generic");
  const textKey = browser && BROWSER_TEXT_KEYS.has(browser.key) ? browser.key : "generic";
  const dev = t(`pair.setup.browsers.${textKey}.dev`);
  const load = t(`pair.setup.browsers.${textKey}.load`);
  const where = t(`pair.setup.browsers.${textKey}.where`);
  const url = browser?.extensions_url ?? EXTENSIONS_URL;
  const repair = data?.state === "update_available" && Boolean(data.installed_version) && data.installed_version === data.bundled_version;
  const update = data?.state === "update_available";
  const run = (pageOnly = false) => {
    if (busyRef.current) return;
    busyRef.current = true;
    const again = result !== null;
    if (!again) setBusy(true);
    setError(null);
    if (!again) setRepairRun(repair);
    const key = result?.browser?.key ?? selected?.key;
    const body2 = pageOnly ? { open_folder: false } : {};
    if (key) body2.browser = key;
    const call = pageOnly || key ? restCall("POST /extension/setup", { body: body2 }) : restCall("POST /extension/setup");
    call.then(
      (out) => {
        busyRef.current = false;
        if (!mounted.current) return;
        setBusy(false);
        setResult((prev) => again && prev ? { ...prev, opened: out.opened, open_problem: out.open_problem } : out);
        void invalidateRest("GET /extension/setup");
      },
      (err) => {
        busyRef.current = false;
        if (!mounted.current) return;
        const api = toApiError(err);
        setBusy(false);
        setResult(null);
        setError(api.code === "conflict" && api.reason === "not_ours" ? "not_ours" : "generic");
        void invalidateRest("GET /extension/setup");
      }
    );
  };
  const recheck = () => {
    setError(null);
    void status.refetch();
  };
  const showFolder = (folder) => {
    const os = maybePluginContext()?.os;
    if (!folder || !os || typeof os.revealPath !== "function") {
      run();
      return;
    }
    os.revealPath(folder).then(
      (ok) => {
        if (!ok && mounted.current) run();
      },
      () => {
        if (mounted.current) run();
      }
    );
  };
  const phase = busy ? "busy" : result ? "done" : error === "generic" ? "error" : error === "not_ours" || data?.state === "not_ours" ? "not_ours" : olderBackend ? "manual" : readFailed && !data ? shown ? "guide" : "offer" : !data ? "loading" : data.state === "unavailable" ? "manual" : data.state === "update_available" ? shown ? "update_guide" : "update" : data.state === "installed" ? "ready" : shown ? "guide" : "offer";
  const n = (i) => `${formatNumber(i, locale)}.`;
  const path2 = result?.path ?? data?.path ?? "";
  const platform = result?.platform ?? data?.platform ?? null;
  const folderReady = Boolean(result) || data?.state === "installed" || data?.state === "update_available";
  const wsl = (result ? result.wsl : data?.wsl) ?? null;
  const pathRow = (part = "ext-setup-path") => path2 ? jsx38("span", { className: cx("t-label"), "data-part": `${part}-row`, children: jsxs32(Stack, { direction: "row", gap: 2, align: "center", wrap: true, children: [
    jsx38("code", { className: cx("num"), "data-part": part, children: path2 }),
    jsx38("span", { "data-part": `${part}-copy`, children: jsx38(CopyButton3, { text: path2, label: t("pair.setup.copy_path") }) })
  ] }) }) : null;
  const urlRow = jsx38("span", { className: cx("t-label"), "data-part": "ext-setup-url-row", children: jsxs32(Stack, { direction: "row", gap: 2, align: "center", wrap: true, children: [
    jsx38("span", { children: t("pair.setup.open_yourself") }),
    jsx38("code", { className: cx("num"), children: url }),
    jsx38(CopyButton3, { text: url, label: t("pair.setup.copy_url") })
  ] }) });
  const showPicker = browsers.length > 1 && (phase === "offer" || phase === "update" || phase === "guide" || phase === "update_guide" || phase === "ready" || phase === "not_ours" || phase === "error");
  const picker = showPicker ? jsxs32(Stack, { direction: "row", gap: 2, align: "center", wrap: true, children: [
    jsx38("span", { className: cx("t-label"), id: "ext-setup-browser-label", children: t("pair.setup.choose_browser") }),
    jsx38("div", { role: "radiogroup", "aria-labelledby": "ext-setup-browser-label", "data-part": "ext-setup-browsers", children: jsx38(Stack, { direction: "row", gap: 1, wrap: true, children: browsers.map((b) => {
      const on = b.key === selected?.key;
      return jsx38(
        Button19,
        {
          role: "radio",
          "aria-checked": on ? "true" : "false",
          "data-part": "ext-setup-browser",
          "data-key": b.key,
          variant: on ? "default" : "outline",
          size: "sm",
          onClick: () => setChoice(b.key),
          children: b.name
        },
        b.key
      );
    }) }) })
  ] }) : null;
  const noBrowser = Array.isArray(data?.browsers) && browsers.length === 0 && (phase === "offer" || phase === "update" || phase === "guide" || phase === "update_guide" || phase === "ready") ? jsx38("p", { className: cx("t-label"), "data-part": "ext-setup-no-browser", children: t("pair.setup.no_browser_found") }) : null;
  const flatpakCommand = browser && !browser.folder_visible ? flatpakAccessCommand(browser, path2) : null;
  const sandboxNotice = browser && browser.sandbox && !browser.folder_visible ? jsx38("div", { "data-part": "ext-setup-sandbox", children: jsx38(
    Banner,
    {
      tone: "warning",
      icon: "lock",
      title: t(browser.sandbox === "flatpak" ? "pair.setup.sandbox.flatpak_title" : "pair.setup.sandbox.snap_title", { browser: browser.name }),
      children: jsxs32(Stack, { gap: 2, children: [
        jsx38("span", { children: t(browser.sandbox === "flatpak" ? "pair.setup.sandbox.flatpak_body" : "pair.setup.sandbox.snap_body") }),
        flatpakCommand ? jsx38("span", { className: cx("t-label"), children: jsxs32(Stack, { direction: "row", gap: 2, align: "center", wrap: true, children: [
          jsx38("code", { className: cx("num"), children: flatpakCommand }),
          jsx38(CopyButton3, { text: flatpakCommand, label: t("pair.setup.sandbox.copy_command") })
        ] }) }) : null
      ] })
    }
  ) }) : null;
  const wslNotice = wsl ? jsx38("div", { "data-part": "ext-setup-wsl", children: jsx38(Banner, { tone: "info", icon: "remote", title: t("pair.setup.wsl.title"), children: jsxs32(Stack, { gap: 2, children: [
    wsl.interop ? null : jsx38("span", { "data-part": "ext-setup-wsl-interop", children: t("pair.setup.wsl.no_interop") }),
    wsl.windows_folder ? null : jsx38("span", { "data-part": "ext-setup-wsl-disk", children: t("pair.setup.wsl.wsl_disk") }),
    jsx38("span", { children: t("pair.setup.wsl.localhost", { ask: t("pair.setup.ask.action") }) })
  ] }) }) }) : null;
  const pathAbove = Boolean(path2) && (phase === "ready" || phase === "not_ours");
  const manualOpen = manualToggled ?? phase === "error";
  const manual = jsxs32(
    "details",
    {
      "data-part": "ext-setup-manual",
      className: cx("t-body obmanual"),
      open: manualOpen,
      onToggle: (e) => {
        const open = e.currentTarget.open;
        if (open !== manualOpen) setManualToggled(open);
      },
      children: [
        jsxs32("summary", { "data-part": "ext-setup-manual-toggle", className: cx("t-label"), children: [
          jsx38(Codicon23, { name: "chevron-right", size: 12, className: cx("obmanual-caret") }),
          jsx38("span", { children: t("pair.setup.manual_title") })
        ] }),
        jsxs32("ol", { children: [
          jsx38("li", { children: jsxs32(Stack, { direction: "row", gap: 2, align: "center", wrap: true, children: [
            jsx38("span", { children: t("pair.setup.manual_open", { browser: browserName }) }),
            jsx38("code", { className: cx("num"), children: url }),
            jsx38(CopyButton3, { text: url, label: t("pair.setup.copy_url") })
          ] }) }),
          jsxs32("li", { children: [
            t("pair.setup.manual_dev", { dev }),
            " ",
            jsx38("span", { className: cx("t-label"), children: where })
          ] }),
          jsx38("li", { children: pathAbove ? jsx38("span", { "data-part": "ext-setup-manual-load", children: t("pair.setup.manual_load_above", { load }) }) : jsxs32(Stack, { gap: 1, children: [
            jsx38("span", { "data-part": "ext-setup-manual-load", children: t("pair.setup.manual_load", { load }) }),
            pathRow("ext-setup-manual-path"),
            folderReady ? null : jsx38("span", { className: cx("t-label"), children: t("pair.setup.manual_folder_later") })
          ] }) }),
          jsx38("li", { children: t("pair.setup.manual_code") })
        ] })
      ]
    }
  );
  const requestText = buildHermesRequest({ platform, path: path2, browser, folderReady, ...wsl ? { wsl } : {} });
  const canAsk = canAskHermes(host12);
  const startAsk = () => {
    if (ask === "busy") return;
    setAsk("busy");
    void askHermes(host12, requestText).then((ok) => {
      if (mounted.current) setAsk(ok ? "sent" : "failed");
    });
  };
  const askDesc = canAsk ? t("pair.setup.ask.desc") : t("pair.setup.ask.copy_desc");
  const askBox = jsxs32("div", { "data-part": "ext-setup-ask", className: cx("t-body obask"), title: askDesc, children: [
    jsxs32("span", { className: cx("t-label"), children: [
      jsx38(Codicon23, { name: "comment-discussion", size: 12 }),
      " ",
      t("pair.setup.ask.title")
    ] }),
    !canAsk ? jsx38(CopyButton3, { text: requestText, label: t("pair.setup.ask.copy_label"), title: askDesc }) : ask === "sent" ? jsxs32("span", { className: cx("t-label"), role: "status", children: [
      jsx38(Codicon23, { name: "pass", size: 12 }),
      " ",
      t("pair.setup.ask.sent")
    ] }) : ask === "failed" ? jsxs32(Fragment17, { children: [
      jsx38("span", { className: cx("t-label"), children: t("pair.setup.ask.failed") }),
      jsx38(CopyButton3, { text: requestText, label: t("pair.setup.ask.copy_label") })
    ] }) : jsx38(
      Button19,
      {
        variant: "outline",
        size: "xs",
        "data-part": "ext-setup-ask-action",
        title: askDesc,
        "aria-describedby": "ext-setup-ask-desc",
        loading: ask === "busy",
        disabled: ask === "busy",
        onClick: startAsk,
        children: ask === "busy" ? t("pair.setup.ask.busy") : t("pair.setup.ask.action")
      }
    ),
    jsx38("span", { id: "ext-setup-ask-desc", className: cx("obsr"), "data-part": "ext-setup-ask-desc", children: askDesc })
  ] });
  const go = () => {
    if (!update && !busyRef.current) setClicked({ at: Date.now(), base: hello.data?.ext_pairing_seen_at });
    run(update);
  };
  const reopen = () => run(true);
  const posted = result !== null;
  const at = GESTURES.indexOf(gesture);
  const statusOf2 = (id) => {
    const i = GESTURES.indexOf(id);
    return i < at ? "done" : i > at ? "waiting" : posted ? "running" : "waiting";
  };
  const current2 = (id, text2, art) => id !== gesture ? text2 : jsxs32("span", { className: cx("obstep"), "data-part": "ext-setup-step-current", children: [
    jsx38("span", { children: text2 }),
    jsxs32("span", { className: cx("obstep-row"), children: [
      art,
      jsxs32("span", { className: cx("obstep-nav"), children: [
        at > 0 ? jsxs32(Button19, { variant: "ghost", size: "xs", "data-part": "ext-setup-step-back", onClick: () => setGesture(GESTURES[at - 1]), children: [
          jsx38(Codicon23, { name: "arrow-left", size: 12 }),
          t("pair.setup.art.back")
        ] }) : null,
        at < GESTURES.length - 1 ? jsxs32(Button19, { variant: "outline", size: "xs", "data-part": "ext-setup-step-next", onClick: () => setGesture(GESTURES[at + 1]), children: [
          jsx38(Codicon23, { name: "check", size: 12 }),
          t("pair.setup.art.next")
        ] }) : null
      ] })
    ] })
  ] });
  const first = (label, doneLabel) => ({
    id: "folder",
    label: `${n(1)} ${posted ? doneLabel : label}`,
    status: posted ? "done" : busy ? "running" : "waiting",
    detail: posted ? pathRow() : void 0
  });
  const version = result?.version ?? data?.bundled_version ?? "";
  const updateSteps = () => [
    first(t("pair.setup.step_update", { version }), t(repairRun ? "pair.setup.step_restored" : "pair.setup.step_updated", { version })),
    {
      id: "reload",
      label: `${n(2)} ${t("pair.setup.step_reload", { browser: browserName })}`,
      status: posted ? "running" : "waiting",
      detail: jsxs32("span", { className: cx("obstep"), children: [
        jsx38("span", { children: t("pair.setup.step_reload_detail") }),
        jsx38("span", { className: cx("obstep-row"), children: jsx38(ExtPageArt, { kind: "reload", version }) })
      ] })
    }
  ];
  const devArt = browser?.key === "edge" ? null : jsx38(ExtPageArt, { kind: "dev", dev, load });
  const gestureSteps = () => [
    first(t("pair.setup.step_open", { browser: browserName }), t("pair.setup.step_folder")),
    { id: "dev", label: `${n(2)} ${t("pair.setup.step_dev", { dev })}`, status: statusOf2("dev"), detail: current2("dev", where, devArt) },
    {
      id: "drag",
      label: `${n(3)} ${t("pair.setup.step_drag")}`,
      status: statusOf2("drag"),
      detail: current2("drag", t("pair.setup.step_drag_detail", { load }), jsx38(ExtPageArt, { kind: "load", dev, load }))
    },
    { id: "code", label: `${n(4)} ${t("pair.setup.step_code")}`, status: statusOf2("code"), detail: current2("code", t("pair.setup.step_code_detail"), null) }
  ];
  let body = null;
  if (phase === "loading") {
    body = null;
  } else if (phase === "manual") {
    const storeUrl = t("pair.install.store_url");
    body = jsx38(
      Banner,
      {
        tone: "info",
        icon: "extensions",
        title: t("pair.install.title"),
        action: isSafeExternalUrl(storeUrl) ? { label: t("pair.install.store_link"), onClick: () => void maybePluginContext()?.os.openExternal(storeUrl) } : void 0,
        children: t("pair.install.body")
      }
    );
  } else if (phase === "not_ours") {
    body = jsx38(Banner, { tone: "warning", icon: "folder", title: t("pair.setup.not_ours_title"), action: { label: t("pair.setup.check_again"), onClick: recheck }, children: jsxs32(Stack, { gap: 2, children: [
      jsx38("span", { children: t("pair.setup.not_ours_body") }),
      pathRow()
    ] }) });
  } else if (phase === "error") {
    body = jsx38(Banner, { tone: "error", title: t("pair.setup.error_title"), action: { label: tc2("retry"), onClick: go }, children: t("pair.setup.error_body") });
  } else if (phase === "offer" || phase === "update" || phase === "guide" || phase === "update_guide" || phase === "busy") {
    const guide = phase === "guide" || phase === "update_guide" || phase === "busy" && shown;
    body = jsxs32(Stack, { gap: 3, children: [
      jsxs32("div", { className: cx("t-body"), children: [
        jsx38("strong", { className: cx("t-head"), children: update ? t(repair ? "pair.setup.repair_title" : "pair.setup.update_title") : t("pair.setup.title") }),
        guide ? null : jsx38("p", { className: cx("t-label"), children: update ? t(repair ? "pair.setup.repair_desc" : "pair.setup.update_desc", { version: data?.bundled_version ?? "" }) : t("pair.setup.desc", { browser: browserName }) })
      ] }),
      picker,
      noBrowser,
      jsx38(Stack, { direction: "row", gap: 2, align: "center", wrap: true, children: guide ? jsxs32(Button19, { "data-part": "ext-setup-go", loading: busy, disabled: busy, onClick: go, children: [
        jsx38(Codicon23, { name: update ? "sync" : "extensions", size: 14 }),
        busy ? t("pair.setup.busy") : t(update ? "pair.setup.update_open" : "pair.setup.open_action", { browser: browserName })
      ] }) : jsxs32(Button19, { "data-part": "ext-setup-action", loading: busy, disabled: busy, onClick: () => setShown(true), children: [
        jsx38(Codicon23, { name: update ? "sync" : "extensions", size: 14 }),
        busy ? t("pair.setup.busy") : update ? t(repair ? "pair.setup.repair_action" : "pair.setup.update_action") : t("pair.setup.action")
      ] }) }),
      readFailed && !data ? jsx38("p", { className: cx("t-label"), role: "status", "data-part": "ext-setup-read-failed", children: t("pair.setup.read_failed") }) : null,
      guide ? jsx38(StepProgress, { steps: update ? updateSteps() : gestureSteps(), label: t("pair.setup.steps_label") }) : null
    ] });
  } else if (phase === "ready") {
    body = jsxs32(Stack, { gap: 2, children: [
      jsxs32(Stack, { direction: "row", gap: 3, justify: "between", align: "center", wrap: true, children: [
        jsxs32(Stack, { gap: 1, children: [
          jsxs32("span", { className: cx("t-body"), children: [
            jsx38(Codicon23, { name: "pass", size: 14 }),
            " ",
            t("pair.setup.ready_title")
          ] }),
          pathRow()
        ] }),
        jsxs32(Stack, { direction: "row", gap: 2, align: "center", wrap: true, children: [
          jsxs32(Button19, { variant: "outline", size: "sm", "data-part": "ext-setup-action", onClick: reopen, children: [
            jsx38(Codicon23, { name: "extensions", size: 14 }),
            t("pair.setup.reopen")
          ] }),
          jsxs32(Button19, { variant: "outline", size: "sm", "data-part": "ext-setup-show-folder", onClick: () => showFolder(path2), children: [
            jsx38(Codicon23, { name: "folder-opened", size: 14 }),
            t("pair.setup.show_folder")
          ] })
        ] })
      ] }),
      picker,
      noBrowser
    ] });
  } else if (phase === "done" && result && result.action === "updated" && reloaded) {
    body = jsx38("div", { "data-part": "ext-setup-updated", children: jsx38(
      EmptyView,
      {
        compact: true,
        icon: "pass-filled",
        title: t("pair.setup.updated_title"),
        description: t(repairRun ? "pair.setup.step_restored" : "pair.setup.step_updated", { version: result.version }),
        action: jsx38(Button19, { "data-part": "ext-setup-ok", onClick: () => onDone?.(), children: t("pair.setup.ok") })
      }
    ) });
  } else if (phase === "done" && result) {
    const problem = result.open_problem && result.open_problem !== "disabled" ? result.open_problem : "failed";
    body = jsxs32(Stack, { gap: 3, children: [
      result.opened.extensions_page ? jsxs32(Stack, { gap: 1, children: [
        jsx38("p", { className: cx("t-label"), role: "status", "data-part": "ext-setup-opened", children: result.opened.folder ? t("pair.setup.opened", { browser: browserName }) : t("pair.setup.opened_page_only", { browser: browserName }) }),
        urlRow
      ] }) : jsx38("div", { "data-part": "ext-setup-not-opened", children: jsx38(Banner, { tone: "warning", icon: "browser", title: t("pair.setup.not_opened_title", { browser: browserName }), children: jsxs32(Stack, { gap: 2, children: [
        jsx38("span", { children: wsl && !wsl.interop && problem === "unsupported" ? t("pair.setup.wsl.no_interop") : t(`pair.setup.problem.${problem}`, { browser: browserName }) }),
        urlRow
      ] }) }) }),
      jsxs32(Stack, { direction: "row", gap: 2, align: "center", wrap: true, children: [
        jsxs32(Button19, { variant: "outline", size: "sm", "data-part": "ext-setup-open-page", onClick: reopen, children: [
          jsx38(Codicon23, { name: "extensions", size: 14 }),
          t("pair.setup.reopen")
        ] }),
        jsxs32(Button19, { variant: "outline", size: "sm", "data-part": "ext-setup-show-folder", onClick: () => showFolder(result.path), children: [
          jsx38(Codicon23, { name: "folder-opened", size: 14 }),
          t("pair.setup.show_folder")
        ] })
      ] }),
      jsx38(StepProgress, { steps: result.action === "updated" ? updateSteps() : gestureSteps(), label: t("pair.setup.steps_label") })
    ] });
  }
  const withExtras = phase !== "loading" && phase !== "manual";
  const showManual = withExtras && phase !== "done" && !(shown && (phase === "guide" || phase === "update_guide" || phase === "busy"));
  return jsx38("div", { "data-part": "ext-setup", "data-phase": phase, "aria-busy": phase === "loading" || phase === "busy" ? true : void 0, children: withExtras ? jsxs32(Stack, { gap: 3, children: [
    body,
    wslNotice,
    sandboxNotice,
    showManual ? manual : null,
    shown && update && !result || result?.action === "updated" ? null : askBox
  ] }) : body });
}

// desktop-src/dialogs/onboarding/pair.tsx
import { jsx as jsx39, jsxs as jsxs33 } from "react/jsx-runtime";
function lastSyncAt(status) {
  if (!status || !("ext_last_sync_at" in status)) return void 0;
  return typeof status.ext_last_sync_at === "number" ? status.ext_last_sync_at : null;
}
function readArrived(at, before2, device) {
  if (typeof at !== "number") return false;
  if (typeof before2 === "number") return at > before2;
  if (before2 === null) return true;
  return device !== void 0 && at >= device.created_at;
}
function PairPanel({ seed, onFinish, onDirty, onPhase, aside, remote: remoteProp = false }) {
  const place = useGatewayPlace();
  const remote = remoteProp || place.known && place.remote;
  const t = useT("onboarding");
  const tc2 = useT();
  const locale = useLocale();
  const plural6 = usePlural();
  const visible = useWindowVisible();
  const [state, setState2] = useState21(seed ?? { phase: "starting" });
  const [slow, setSlow] = useState21(false);
  const [codeTurn, setCodeTurn] = useState21(false);
  const { phase } = state;
  const waiting = phase === "waiting" || phase === "expired";
  const syncing = phase === "syncing";
  useEffect23(() => {
    onPhase?.(phase);
  }, [phase, onPhase]);
  const devices = useRest("GET /devices", {}, { refetchInterval: visible && waiting ? LIVE_POLL_MS2 : false });
  const channels = useRest("GET /channels", { query: { limit: 1 } }, { refetchInterval: visible && syncing ? LIVE_POLL_MS2 : false });
  const status = useRest("GET /status", {}, { refetchInterval: visible && (waiting || syncing) ? STATUS_POLL_MS : false });
  const devicesRef = useRef20(devices.data);
  devicesRef.current = devices.data;
  const channelsRef = useRef20(channels.data);
  channelsRef.current = channels.data;
  const statusRef = useRef20(status.data);
  statusRef.current = status.data;
  const request = useRef20(0);
  const mounted = useRef20(true);
  const start = useCallback8(() => {
    const token = ++request.current;
    setSlow(false);
    setState2({ phase: "starting" });
    void callRpc("pair.start", {}).then((out) => {
      if (!mounted.current || token !== request.current) return;
      if (out.kind === "ok") {
        setState2({
          phase: "waiting",
          code: out.data.code,
          expiresAt: out.data.expires_at * 1e3,
          issuedAt: Date.now(),
          baseline: devicesRef.current ? devicesRef.current.items.map((d) => d.id) : null,
          channelsBefore: channelsRef.current ? channelsRef.current.total : null,
          syncBefore: lastSyncAt(statusRef.current)
        });
      } else {
        setState2({ phase: "error", error: out.kind === "error" ? pairErrorKind(out.error) : "generic" });
      }
    });
  }, []);
  useEffect23(() => {
    mounted.current = true;
    if (!seed) start();
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect23(() => {
    if (phase !== "waiting" || state.expiresAt === void 0) return void 0;
    const expire = () => setState2((s) => s.phase === "waiting" ? { ...s, phase: "expired" } : s);
    const ms = state.expiresAt - Date.now();
    if (ms <= 0) {
      expire();
      return void 0;
    }
    const id = setTimeout(expire, ms);
    return () => clearTimeout(id);
  }, [phase, state.expiresAt]);
  useEffect23(() => {
    if (!waiting || seed) return;
    const total = channels.data?.total;
    const synced = lastSyncAt(status.data);
    setState2((s) => {
      if (s.phase !== "waiting" && s.phase !== "expired") return s;
      let next = s;
      if (s.channelsBefore == null && total !== void 0) next = { ...next, channelsBefore: total };
      if (s.syncBefore === void 0 && synced !== void 0) next = { ...next, syncBefore: synced };
      return next;
    });
  }, [waiting, channels.data, status.data, seed]);
  useEffect23(() => {
    if (!waiting || !devices.data || seed) return;
    const found = findNewDevice(devices.data.items, state.baseline ?? null, (state.issuedAt ?? Date.now()) / 1e3);
    if (!found) return;
    onDirty();
    setState2((s) => ({ ...s, phase: "syncing", device: found, syncSince: Date.now() }));
    void invalidateRest("GET /channels", "GET /status");
  }, [devices.data, waiting, state.baseline, state.issuedAt, seed, onDirty]);
  useEffect23(() => {
    if (!syncing || seed || state.syncSeenAt !== void 0) return;
    if (!readArrived(lastSyncAt(status.data), state.syncBefore, state.device)) return;
    setState2((s) => s.phase === "syncing" && s.syncSeenAt === void 0 ? { ...s, syncSeenAt: Date.now() } : s);
    void invalidateRest("GET /channels");
  }, [status.data, syncing, state.syncSeenAt, state.syncBefore, state.device, seed]);
  useEffect23(() => {
    if (!syncing || !channels.data || seed) return;
    const total = channels.data.total;
    const grew = total > (state.channelsBefore ?? 0);
    const read2 = state.syncSeenAt !== void 0 && channels.dataUpdatedAt >= state.syncSeenAt;
    if (grew || read2) {
      setState2((s) => ({ ...s, phase: "done", total }));
      void invalidateRest("GET /tabs", "GET /feed", "GET /status");
    }
  }, [channels.data, channels.dataUpdatedAt, syncing, state.channelsBefore, state.syncSeenAt, seed]);
  useEffect23(() => {
    if (!syncing) return void 0;
    const left = (state.syncSince ?? Date.now()) + SYNC_PATIENCE_MS - Date.now();
    if (left <= 0) {
      setSlow(true);
      return void 0;
    }
    const id = setTimeout(() => setSlow(true), left);
    return () => clearTimeout(id);
  }, [syncing, state.syncSince]);
  const n = (i) => `${formatNumber(i, locale)}.`;
  const name = state.device?.name?.trim() || t("pair.unnamed");
  const connected = phase === "syncing" || phase === "done";
  const steps = [
    {
      id: "open",
      label: `${n(1)} ${t("pair.step_open")}`,
      status: connected ? "done" : phase === "waiting" ? "running" : "waiting",
      // connected: the device name is already in the success message just above (nothing repeated)
      detail: connected ? void 0 : remote ? t("pair.step_open_detail_remote") : t("pair.step_open_detail")
    },
    {
      id: "read",
      label: `${n(2)} ${t("pair.step_read")}`,
      status: phase === "syncing" ? "running" : phase === "done" ? "done" : "waiting",
      detail: t("pair.step_read_detail")
    },
    {
      id: "ready",
      label: `${n(3)} ${t("pair.step_ready")}`,
      status: phase === "done" ? "done" : "waiting"
    }
  ];
  const endpointDown = status.data?.ext_endpoint_up === false && !(phase === "error" && state.error === "ext_endpoint_down");
  const columns = connected ? "1" : "2";
  return jsxs33("div", { "data-part": "pair", "data-phase": phase, "data-columns": columns, className: cx("obpair"), children: [
    connected ? null : jsxs33("div", { "data-part": "pair-side", className: cx("obpair-side"), children: [
      remote ? jsx39(RemotePairSide, {}) : jsx39(
        ExtensionSetup,
        {
          connected,
          seedResult: seed?.setup,
          seedGesture: seed?.setupGesture,
          seedShown: seed?.setupShown,
          onDone: onFinish,
          onCodeStep: setCodeTurn
        }
      ),
      aside
    ] }),
    jsxs33("div", { "data-part": "pair-main", className: cx("obpair-main"), children: [
      endpointDown ? jsx39(Banner, { tone: "warning", icon: "debug-disconnect", title: tc2(MESSAGE_KEYS.reconnectOpenHermes), children: t("pair.endpoint_down") }) : null,
      phase === "error" && state.error ? jsx39(Banner, { tone: "error", title: t(`pair.errors.${state.error}.title`), action: { label: tc2("retry"), onClick: start }, children: t(`pair.errors.${state.error}.body`) }) : null,
      phase === "starting" ? jsx39(PairingCodeSkeleton, {}) : null,
      waiting ? jsx39("div", { className: cx("t-label"), role: "status", "aria-live": "polite", "data-part": "pair-live", children: jsxs33(Stack, { direction: "row", gap: 2, align: "center", children: [
        jsx39(Codicon24, { name: "loading", size: 12, spinning: true }),
        jsx39("span", { children: t("pair.waiting") })
      ] }) }) : null,
      remote && (phase === "waiting" || phase === "expired") && state.code && state.expiresAt !== void 0 ? jsx39("div", { "data-part": "pair-code", "data-highlight": "false", className: cx("obcode"), children: jsxs33(Stack, { gap: 3, align: "center", children: [
        jsx39(
          PairingCode,
          {
            code: state.code,
            expiresAt: state.expiresAt,
            onRegenerate: start,
            label: t("pair.code_label")
          },
          `${state.code}:${state.expiresAt}`
        ),
        phase === "expired" ? jsx39("p", { className: cx("t-label"), "data-part": "pair-expired", children: t("pair.expired_hint") }) : null
      ] }) }) : null,
      !remote && (phase === "waiting" || phase === "expired") && state.code && state.expiresAt !== void 0 ? jsxs33("details", { "data-part": "pair-other-way", className: cx("t-body obmanual"), children: [
        jsxs33("summary", { "data-part": "pair-other-way-toggle", className: cx("t-label"), children: [
          jsx39(Codicon24, { name: "chevron-right", size: 12, className: cx("obmanual-caret") }),
          jsx39("span", { children: t("pair.other_way") })
        ] }),
        jsx39("div", { "data-part": "pair-code", "data-highlight": codeTurn && phase === "waiting" ? "true" : "false", className: cx("obcode"), children: jsxs33(Stack, { gap: 3, align: "center", children: [
          jsx39("p", { className: cx("t-label"), children: t("pair.other_way_desc") }),
          jsx39(
            PairingCode,
            {
              code: state.code,
              expiresAt: state.expiresAt,
              onRegenerate: start,
              label: t("pair.code_label")
            },
            `${state.code}:${state.expiresAt}`
          ),
          phase === "expired" ? jsx39("p", { className: cx("t-label"), "data-part": "pair-expired", children: t("pair.expired_hint") }) : null,
          jsx39(NetworkChoice, { download: true })
        ] }) })
      ] }) : null,
      connected ? jsx39("div", { role: "status", "aria-live": "polite", "data-part": "pair-success", children: jsx39(
        EmptyView,
        {
          compact: true,
          icon: phase === "done" ? "pass-filled" : "plug",
          title: phase === "done" ? t("pair.done_title") : t("pair.connected_title", { name }),
          description: phase === "done" && state.total !== void 0 ? plural6("channels", state.total) : t("pair.connected_desc")
        }
      ) }) : null,
      phase === "starting" ? jsx39(StepProgressSkeleton, { count: 3 }) : phase === "error" ? null : jsx39(StepProgress, { steps, label: t("pair.steps_label") }),
      phase === "syncing" && slow ? jsxs33(Stack, { direction: "row", gap: 3, justify: "between", align: "center", wrap: true, children: [
        jsx39("p", { className: cx("t-label"), children: t("pair.slow") }),
        jsx39(Button20, { variant: "outline", size: "sm", "data-part": "pair-close", onClick: onFinish, children: t("pair.close") })
      ] }) : null,
      phase === "done" ? jsx39(AutoClose, { onDone: onFinish }) : null
    ] }),
    connected ? aside : null
  ] });
}

// desktop-src/dialogs/onboarding/reach.tsx
import { atom as atom17, host as host13, useValue as useValue19 } from "@hermes/plugin-sdk";
import { jsx as jsx40 } from "react/jsx-runtime";
var NO_PROFILE2 = atom17("default");
function usePairReach() {
  const place = useGatewayPlace();
  const status = useStatus();
  const profile = useValue19(host13.state?.profile ?? NO_PROFILE2) || "default";
  if (!place.known) return { kind: "checking" };
  if (place.remote) return { kind: "elsewhere" };
  if (!status.data && pluginMissing(status.error, { disabled: true })) return { kind: "off", profile, retry: () => void status.refetch() };
  return { kind: "ok" };
}
function PluginOffNotice({ profile, onRetry }) {
  const t = useT("onboarding");
  const tc2 = useT();
  return jsx40("div", { "data-part": "pair-off", children: jsx40(Banner, { tone: "warning", icon: "plug", title: t("reach.off_title", { profile }), action: { label: tc2("retry"), onClick: onRetry }, children: t("reach.off_body", { profile }) }) });
}

// desktop-src/dialogs/onboarding/style.ts
var ONBOARDING_STYLE_ATTR = `data-${CLASS_PREFIX}onboarding`;
var ONBOARDING_CSS = `
/* ------------------------------------------------ the dialog body: up to the app's own dialog limit */

.PFX_obdialog .PFX_dialog-body {
  max-height: min(calc(85vh - 5rem), 760px);
}

/* ------------------------------------------------ pairing step: one column, or two when there is room */

.PFX_obpair {
  display: flex;
  flex-direction: column;
  gap: var(--PFX_s4);
  min-width: 0;
}

.PFX_obpair-side,
.PFX_obpair-main {
  display: flex;
  flex-direction: column;
  gap: var(--PFX_s3);
  min-width: 0;
}

@container PFX_dialog (min-width: 820px) {
  .PFX_obpair[data-columns='2'] {
    display: grid;
    grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
    align-items: start;
    column-gap: var(--PFX_s5);
  }

  .PFX_obpair[data-columns='2'] .PFX_obpair-main {
    padding-left: var(--PFX_s5);
    border-left: 1px solid var(--ui-stroke-tertiary);
  }
}

/* the code: smaller boxes, still big enough to read out loud */
.PFX_obpair .PFX_pairing {
  gap: var(--PFX_s2);
}

.PFX_obpair .PFX_code-digit {
  width: 36px;
  height: 44px;
  font-size: 22px;
  border-radius: 7px;
}

/* the code step is current (the extension asks for it): the code stands out */
.PFX_obcode { border-radius: 10px; padding: var(--PFX_s2); margin: calc(-1 * var(--PFX_s2)); transition: box-shadow var(--PFX_dur) var(--PFX_ease), background var(--PFX_dur) var(--PFX_ease); }
.PFX_obcode[data-highlight='true'] { box-shadow: 0 0 0 2px var(--PFX_ring); background: var(--ui-bg-quinary); }

/* "Another computer": its own block under the code (left-aligned, a line above it), never part of the code card */
.PFX_obnet { align-self: stretch; text-align: left; border-top: 1px solid var(--ui-stroke-tertiary); padding-top: var(--PFX_s3); }

/* the three steps of the window connected to another computer's Hermes: one step per line, a little apart */
.PFX_obremote-steps { display: flex; flex-direction: column; gap: var(--PFX_s1); margin: 0; padding: 0; list-style: none; }

/* ------------------------------------------------ "Or do it by hand" (disclosure) */

.PFX_obmanual {
  min-width: 0;
}

.PFX_obmanual > summary {
  display: inline-flex;
  align-items: center;
  gap: var(--PFX_s1);
  color: var(--ui-text-secondary);
  cursor: pointer;
  list-style: none;
  border-radius: 4px;
}

.PFX_obmanual > summary::-webkit-details-marker {
  display: none;
}

.PFX_obmanual > summary:hover {
  color: var(--ui-text-primary);
}

.PFX_obmanual > summary:focus-visible {
  outline: 2px solid var(--PFX_ring);
  outline-offset: 2px;
}

.PFX_obmanual-caret {
  transition: transform var(--PFX_dur) var(--PFX_ease);
}

.PFX_obmanual[open] .PFX_obmanual-caret {
  transform: rotate(90deg);
}

.PFX_obmanual > ol {
  display: flex;
  flex-direction: column;
  gap: var(--PFX_s1);
  margin: var(--PFX_s2) 0 0;
  padding-left: 1.4em;
}

/* ------------------------------------------------ the gesture in progress: text, where to click (~480 px), next/back */

.PFX_obstep { display: flex; flex-direction: column; gap: var(--PFX_s1); min-width: 0; }
.PFX_obstep-row { display: flex; flex-direction: column; align-items: flex-start; gap: var(--PFX_s2); min-width: 0; }
.PFX_obstep-row > .PFX_xart { margin-top: var(--PFX_s1); }
.PFX_obstep-nav { display: flex; flex-wrap: wrap; align-items: center; gap: var(--PFX_s2); }

/* short window (1280×720): still no scrolling, so a smaller drawing with the buttons beside it, and the steps ahead
   keep only their title until they are current (before the browser opens, the current step waits too: it keeps its
   drawing) */
@media (max-height: 880px) {
  .PFX_obstep-row { flex-direction: row; align-items: flex-end; }
  .PFX_obstep-row > .PFX_xart { flex: 0 1 300px; max-width: 300px; min-width: 0; }
  .PFX_obstep-row > .PFX_obstep-nav { flex: none; flex-direction: column; align-items: flex-start; flex-wrap: nowrap; }
  .PFX_steps:has(.PFX_xart) > .PFX_step[data-status='waiting']:not(:has(.PFX_xart)) .PFX_step-detail { display: none; }
  /* the update steps above already say what the browser's "older extension" line says */
  .PFX_obpair-side:has([data-step='reload']) .PFX_srow > .PFX_obdevice-note { display: none; }
}

/* ------------------------------------------------ "Stuck? Hermes can help": one line */

.PFX_obask {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--PFX_s1) var(--PFX_s2);
  min-width: 0;
}

/* read by screen readers, not drawn (the same text is the button's tooltip) */
.PFX_obsr {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
  border: 0;
}

@media (prefers-reduced-motion: reduce) {
  .PFX_obmanual-caret,
  .PFX_obcode {
    transition: none;
  }
}

/* ------------------------------------------------ "In the browser": a row without the icon column */

/* its own section under "Connected browsers": the same distance as between the dialog's sections */
.PFX_obprefs {
  margin-top: var(--PFX_s4);
}

.PFX_srow.PFX_obprefs-row {
  grid-template-columns: minmax(0, 1fr) auto;
  row-gap: var(--PFX_s2);
}

.PFX_obprefs-note {
  margin: var(--PFX_s2) 0 0;
  color: var(--PFX_fg3);
}

/* ------------------------------------------------ "Connected browsers": the older-extension line */

/* The kit's wrapping reason (srow-reason-wrap), on its own grid line under the name and "Disconnect", across the
   row; without the kit's 3-line cap, so what to do is never cut with "…" (the sentence is kept short instead). */
.PFX_srow > .PFX_srow-reason-wrap.PFX_obdevice-note {
  grid-column: 2 / -1;
  display: block;
  margin-top: 2px;
  overflow: visible;
  text-overflow: clip;
  -webkit-line-clamp: none;
  line-clamp: none;
}

/* narrow dialog: the position choice goes under its label */
@container PFX_dialog (max-width: 460px) {
  .PFX_srow.PFX_obprefs-row[data-part='browser-position'] {
    grid-template-columns: minmax(0, 1fr);
  }
}
`;
var useOnboardingStyles = () => useSheet(ONBOARDING_STYLE_ATTR, ONBOARDING_CSS);

// desktop-src/dialogs/onboarding/index.tsx
import { Fragment as Fragment18, jsx as jsx41, jsxs as jsxs34 } from "react/jsx-runtime";
var PAIR_DESC = { syncing: "pair.desc_syncing", done: "pair.desc_done" };
var KEY_TO_CARD = { "1": 0, "2": 1, "3": 2 };
function isTypingTarget(target) {
  const el = target;
  if (!el || typeof el.closest !== "function") return false;
  return !!el.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]');
}
function OnboardingDialog({ step, onClose, initial: initial2 }) {
  const t = useT("onboarding");
  useOnboardingStyles();
  const [view, setView] = useState22(initial2?.view ?? step ?? "paths");
  const [autoLoadDemo, setAutoLoadDemo] = useState22(!initial2 && step === "demo");
  const [pairPhase, setPairPhase] = useState22(initial2?.pair?.phase ?? null);
  const reach = usePairReach();
  const backRef = useRef21(null);
  const rootRef = useRef21(null);
  const chosen = useRef21(false);
  const dirty = useRef21(false);
  const markDirty = useCallback9(() => {
    dirty.current = true;
  }, []);
  const finish = useCallback9(() => {
    dirty.current = false;
    void invalidateRest();
    onClose();
  }, [onClose]);
  useEffect24(
    () => () => {
      if (dirty.current) void invalidateRest();
    },
    []
  );
  const choose = useCallback9((next) => {
    chosen.current = true;
    if (next === "demo") setAutoLoadDemo(true);
    setView(next);
  }, []);
  useEffect24(() => {
    if (!chosen.current) return;
    if (view === "paths") rootRef.current?.focus();
    else if (view !== "link") backRef.current?.focus();
  }, [view]);
  const onKeyDown = (e) => {
    if (view !== "paths" || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) return;
    const index = KEY_TO_CARD[e.key];
    if (index === void 0) return;
    const cards = rootRef.current?.querySelectorAll('[data-part="path-card"]');
    const button = cards?.[index]?.querySelector('[data-part="path-foot"] button');
    if (!button) return;
    e.preventDefault();
    button.focus();
  };
  const back = jsx41(Stack, { direction: "row", children: jsxs34(Button21, { ref: backRef, variant: "ghost", size: "sm", "data-part": "onboarding-back", onClick: () => choose("paths"), children: [
    jsx41(Codicon25, { name: "arrow-left", size: 14 }),
    t("back")
  ] }) });
  let body;
  if (view === "pair") {
    const blocked = initial2 ? null : reach.kind === "off" ? reach : null;
    const elsewhere = reach.kind === "elsewhere";
    const checking = !initial2 && reach.kind === "checking";
    body = jsxs34(Fragment18, { children: [
      back,
      jsx41(
        Section,
        {
          title: t("pair.title"),
          description: blocked ? void 0 : elsewhere ? t("pair.remote.desc") : t(pairPhase && PAIR_DESC[pairPhase] || "pair.desc"),
          children: blocked?.kind === "off" ? jsx41(PluginOffNotice, { profile: blocked.profile, onRetry: blocked.retry }) : checking ? null : jsx41(
            PairPanel,
            {
              seed: initial2?.view === "pair" ? initial2.pair : void 0,
              onFinish: finish,
              onDirty: markDirty,
              onPhase: setPairPhase,
              aside: jsx41(DevicesSection, { network: !elsewhere }),
              remote: elsewhere
            }
          )
        }
      ),
      blocked || !checking ? null : jsx41(DevicesSection, {})
    ] });
  } else if (view === "link") {
    body = jsxs34(Fragment18, { children: [
      back,
      jsx41(Section, { title: t("link.title"), description: t("link.desc"), children: jsx41(LinkPanel, { seed: initial2?.view === "link" ? initial2.link : void 0, onFinish: finish, onDirty: markDirty, autoFocus: !initial2 }) })
    ] });
  } else if (view === "demo") {
    body = jsxs34(Fragment18, { children: [
      back,
      jsx41(Section, { title: t("demo.title"), description: t("demo.desc"), children: jsx41(DemoPanel, { seed: initial2?.view === "demo" ? initial2.demo : void 0, autoLoad: autoLoadDemo, onFinish: finish, onDirty: markDirty }) })
    ] });
  } else {
    body = jsx41(PathsView, { onChoose: choose });
  }
  const pairing = view === "pair";
  return jsx41(DialogFrame, { title: t("title"), onClose, size: pairing ? "xl" : "lg", className: cx("obdialog"), onKeyDown, children: jsx41("div", { ref: rootRef, tabIndex: -1, "data-part": "onboarding", "data-view": view, children: jsx41(Stack, { gap: pairing ? 3 : 5, children: body }) }) });
}
function PathsView({ onChoose }) {
  const t = useT("onboarding");
  const demo = useRest("GET /demo", {});
  const demoLoaded = demo.data?.loaded === true;
  const hint = (label, key) => jsxs34("span", { title: t("paths.key_hint", { key }), children: [
    label,
    " · ",
    jsx41(Kbd2, { children: key })
  ] });
  return jsxs34(Fragment18, { children: [
    jsx41(Hero, { icon: "play-circle", title: t("hero.tagline"), description: t("hero.lead") }),
    jsxs34(PathGroup, { label: t("paths.label"), children: [
      jsx41(
        PathCard,
        {
          primary: true,
          icon: "plug",
          title: t("paths.pair.title"),
          description: t("paths.pair.desc"),
          actionLabel: t("paths.pair.action"),
          onAction: () => onChoose("pair"),
          hint: hint(t("paths.pair.hint"), "1")
        }
      ),
      jsx41(
        PathCard,
        {
          icon: "link",
          title: t("paths.link.title"),
          description: t("paths.link.desc"),
          actionLabel: t("paths.link.action"),
          onAction: () => onChoose("link"),
          hint: hint(t("paths.link.hint"), "2")
        }
      ),
      jsx41(
        PathCard,
        {
          icon: "beaker",
          title: t("paths.demo.title"),
          description: demoLoaded ? t("paths.demo.loaded_desc") : t("paths.demo.desc"),
          actionLabel: demoLoaded ? t("paths.demo.loaded_action") : t("paths.demo.action"),
          onAction: () => onChoose("demo"),
          hint: hint(t("paths.demo.hint"), "3")
        }
      )
    ] }),
    jsx41(DevicesSection, { showPrefs: true })
  ] });
}

// desktop-src/dialogs/organize/index.tsx
import { Button as Button23, Codicon as Codicon27, atom as atom18, host as host14, useValue as useValue20 } from "@hermes/plugin-sdk";
import { useCallback as useCallback10, useEffect as useEffect26, useMemo as useMemo3, useRef as useRef23, useState as useState25 } from "react";

// desktop-src/dialogs/organize/ai.ts
import { useEffect as useEffect25, useState as useState23 } from "react";
var JOB_CANCELLED_CODE = "cancelled";
var AI_STATUS_DEADLINE_MS2 = 4e3;
function isCancelledError(error) {
  return error?.code === JOB_CANCELLED_CODE;
}
function isJobCancelled(job) {
  return !!job && job.status === "error" && isCancelledError(job.error);
}
function isAiStatus2(value) {
  return !!value && typeof value === "object" && typeof value.available === "boolean";
}
function useAiStatus2(enabled = true) {
  const [status, setStatus] = useState23(null);
  useEffect25(() => {
    if (!enabled) return void 0;
    let alive = true;
    const deadline = setTimeout(() => {
      alive = false;
    }, AI_STATUS_DEADLINE_MS2);
    restCall("GET /ai/status").then(
      (data) => {
        if (alive && isAiStatus2(data)) setStatus(data);
      },
      () => void 0
      // 404, network, error envelope: "unknown"
    );
    return () => {
      alive = false;
      clearTimeout(deadline);
    };
  }, [enabled]);
  return status;
}
var NO_MODEL_REASON = "no_model";
var PROVIDER_UNAVAILABLE_REASON = "provider_unavailable";
var ROUTE_PART_CHARS = 80;
function routePart(value) {
  if (typeof value !== "string") return "";
  let text2 = value.replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, " ").trim();
  if (/^([/~\\]|[A-Za-z]:[\\/])/.test(text2)) text2 = text2.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? "";
  return text2.length <= ROUTE_PART_CHARS ? text2 : `${text2.slice(0, ROUTE_PART_CHARS - 1)}…`;
}
function providerRoute(provider, model) {
  return [routePart(provider), routePart(model)].filter(Boolean).join(" · ");
}
function statusProblem(status) {
  if (!status || status.available !== false) return null;
  if (status.reason === PROVIDER_UNAVAILABLE_REASON) return { kind: "provider_unavailable", route: providerRoute(status.provider, status.model) };
  return { kind: "no_model" };
}
function errorProblem(error) {
  if (!error || error.code !== "llm_unavailable") return null;
  const details = error.details && typeof error.details === "object" ? error.details : {};
  const reason = error.reason ?? details.reason;
  if (reason === PROVIDER_UNAVAILABLE_REASON) return { kind: "provider_unavailable", route: providerRoute(details.provider, details.model) };
  if (reason === NO_MODEL_REASON) return { kind: "no_model" };
  return null;
}
function afterFailure(status) {
  if (status?.available === true) return { kind: "other" };
  return statusProblem(status) ?? { kind: "no_model" };
}
function useAiProblem(error) {
  const direct = errorProblem(error);
  const needsStatus = !!error && error.code === "llm_unavailable" && !direct;
  const [read2, setRead] = useState23(null);
  useEffect25(() => {
    if (!needsStatus) return void 0;
    let alive = true;
    const settle = (status) => {
      if (!alive) return;
      alive = false;
      setRead({ error, problem: afterFailure(status) });
    };
    const deadline = setTimeout(() => settle(null), AI_STATUS_DEADLINE_MS2);
    restCall("GET /ai/status").then(
      (data) => settle(isAiStatus2(data) ? data : null),
      () => settle(null)
    );
    return () => {
      alive = false;
      clearTimeout(deadline);
    };
  }, [error, needsStatus]);
  if (!error || error.code !== "llm_unavailable") return { problem: null, pending: false };
  if (direct) return { problem: direct, pending: false };
  if (read2 && read2.error === error) return { problem: read2.problem, pending: false };
  return { problem: null, pending: true };
}
async function cancelJob(jobId) {
  const out = await callRpc("job.cancel", { job_id: jobId }).catch(() => null);
  if (!out || out.kind !== "ok") return "failed";
  const job = out.data?.job ?? null;
  if (out.data?.cancelled || !job || isJobCancelled(job)) return "cancelled";
  void invalidateRestExact("GET /jobs/{id}", { path: { id: jobId } });
  return "finished";
}

// desktop-src/dialogs/organize/model.ts
var REJECT_GRACE_MS = 5e3;
var CHANNEL_LIST_LIMIT = 2e3;
var ORGANIZABLE_RELATIONS = "subscribed,followed";
var CHANGES_LOOKUP_LIMIT = 200;
function curatorTask() {
  return `${PLUGIN_ID.replace(/-/g, "_")}_curator`;
}
function modelSettingsPath() {
  return `/settings?tab=config:model&aux=${encodeURIComponent(curatorTask())}`;
}
var str2 = (v) => typeof v === "string" && v.trim() ? v : null;
var strings = (v) => Array.isArray(v) ? v.filter((t) => typeof t === "string" && !!t.trim()) : [];
function proposalOf(s) {
  const p = s.payload ?? {};
  const channelId = str2(p.channel_id) ?? str2(s.channel_id);
  const folder = str2(p.folder);
  if (!channelId || !folder) return null;
  const conf = typeof p.confidence === "number" && Number.isFinite(p.confidence) ? Math.min(1, Math.max(0, p.confidence)) : null;
  const tags = strings(p.tags);
  const fromFolder = str2(p.from_folder);
  const sameFolder = typeof p.same_folder === "boolean" ? p.same_folder : fromFolder !== null && folderKey(fromFolder) === folderKey(folder);
  return {
    channelId,
    channelTitle: str2(p.channel_title),
    folder: folder.trim(),
    newFolder: p.new_folder === true,
    tags,
    confidence: conf,
    why: typeof p.why === "string" ? p.why : "",
    fromFolder,
    sameFolder,
    newTags: Array.isArray(p.new_tags) ? strings(p.new_tags) : tags
  };
}
function changesNothing(p) {
  return p.sameFolder && p.newTags.length === 0;
}
function rankOf(p) {
  return p.sameFolder ? 2 : p.fromFolder === null ? 0 : 1;
}
var TAGS_GROUP_KEY = "\0tags";
function folderKey(name) {
  return name.normalize("NFC").trim().replace(/\s+/g, " ").toLocaleLowerCase();
}
function groupItems(items) {
  const groups2 = /* @__PURE__ */ new Map();
  const order = /* @__PURE__ */ new Map();
  items.forEach((item, index) => {
    const r = rankOf(item.proposal);
    const tagsOnly = r === 2;
    const key = tagsOnly ? TAGS_GROUP_KEY : folderKey(item.proposal.folder);
    let g = groups2.get(key);
    if (!g) {
      g = { key, kind: tagsOnly ? "tags" : "folder", folder: tagsOnly ? "" : item.proposal.folder, isNew: false, items: [] };
      groups2.set(key, g);
    }
    g.items.push(item);
    const best = order.get(key);
    if (!best || r < best[0]) order.set(key, [r, index]);
    if (item.proposal.newFolder && !tagsOnly) g.isNew = true;
  });
  const byRank = (a, b) => rankOf(a.proposal) - rankOf(b.proposal);
  const pos = (g) => order.get(g.key) ?? [0, 0];
  return [...groups2.values()].map((g) => ({ ...g, items: [...g.items].sort(byRank) })).sort((a, b) => pos(a)[0] - pos(b)[0] || pos(a)[1] - pos(b)[1]);
}
function mergeSuggestions(prev, incoming, keep, prune) {
  const fresh = /* @__PURE__ */ new Map();
  for (const s of incoming) {
    if (s.kind !== "organize") continue;
    const proposal = proposalOf(s);
    if (proposal && !changesNothing(proposal)) fresh.set(s.id, { suggestion: s, proposal });
  }
  const out = [];
  const seen2 = /* @__PURE__ */ new Set();
  for (const item of prev) {
    const id = item.suggestion.id;
    seen2.add(id);
    const next = fresh.get(id);
    if (next) out.push(next);
    else if (!prune || keep(id)) out.push(item);
  }
  for (const [id, item] of fresh) if (!seen2.has(id)) out.push(item);
  return out;
}
function missingChannels(targets, items) {
  const covered = new Set(items.map((i) => i.proposal.channelId));
  return [...new Set(targets)].filter((id) => !covered.has(id));
}
var ZERO_WIDTH = /[\u200b\u200c\u200d\u2060\ufeff\u00ad]/g;
var MARK2 = /\p{M}/u;
function isCombining(ch) {
  if (!MARK2.test(ch)) return false;
  const after = `${ch}̴`;
  const before2 = `́${ch}`;
  return after.normalize("NFD") !== after || before2.normalize("NFD") !== before2;
}
function serverNameKey(name) {
  const folded = name.normalize("NFKD").toLocaleUpperCase("en-US").toLocaleLowerCase("en-US").normalize("NFKD");
  let out = "";
  for (const ch of folded.replace(ZERO_WIDTH, "")) if (!isCombining(ch)) out += ch;
  return out.split(/\s+/).filter(Boolean).join(" ");
}
var pathKey = (path2) => path2.split("/").map(serverNameKey).join("/");
function foldersToCreate(groups2, existing) {
  const have = new Set((existing ?? []).map(pathKey));
  const seen2 = /* @__PURE__ */ new Set();
  const byGroup = /* @__PURE__ */ new Map();
  const all = [];
  for (const g of groups2) {
    if (g.kind !== "folder" || !g.isNew) continue;
    const parts2 = g.folder.split("/").map((p) => p.trim()).filter(Boolean);
    let mine = [];
    if (existing) {
      for (let i = 1; i <= parts2.length; i++) {
        const path2 = parts2.slice(0, i).join("/");
        if (!have.has(pathKey(path2))) mine.push(path2);
      }
    }
    if (!mine.length) mine = [parts2.join("/") || g.folder];
    byGroup.set(g.key, mine);
    for (const path2 of mine) {
      const key = pathKey(path2);
      if (seen2.has(key)) continue;
      seen2.add(key);
      all.push(path2);
    }
  }
  return { byGroup, all };
}
function folderPaths(folders) {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const pathOf = (f, depth = 0) => {
    const parent = f.parent_id ? byId.get(f.parent_id) : void 0;
    return parent && depth < 8 ? `${pathOf(parent, depth + 1)}/${f.name}` : f.name;
  };
  return folders.map((f) => pathOf(f)).sort((a, b) => a.localeCompare(b));
}
function pluralKey(base, count2, locale) {
  let rule = "other";
  try {
    rule = new Intl.PluralRules(locale).select(count2);
  } catch {
    rule = count2 === 1 ? "one" : "other";
  }
  return `${base}_${rule === "one" ? "one" : "other"}`;
}

// desktop-src/dialogs/organize/parts.tsx
import { Button as Button22, Codicon as Codicon26, Input as Input2 } from "@hermes/plugin-sdk";
import { useId as useId5, useRef as useRef22, useState as useState24 } from "react";
import { Fragment as Fragment19, jsx as jsx42, jsxs as jsxs35 } from "react/jsx-runtime";
function usePlural2() {
  const t = useT("organize");
  const locale = useLocale();
  const fmt = useFormatCount();
  return (base, count2, extra) => t(pluralKey(base, count2, locale), { count: fmt(count2), ...extra });
}
var STEP_IDS = ["read", "suggest", "review"];
function introSteps(t) {
  return STEP_IDS.map((id) => ({ id, label: t(`steps.${id}`), status: "waiting" }));
}
function IntroBody({
  count: count2,
  selection,
  modelLine,
  onChooseModel
}) {
  const t = useT("organize");
  return jsxs35(Stack, { gap: 5, children: [
    jsxs35(Stack, { gap: 2, children: [
      jsx42("div", { "data-part": "organize-count", children: jsx42(Stat, { label: selection ? t("intro.count_selection") : t("intro.count_none"), value: count2 }) }),
      jsx42("p", { className: cx("section-desc t-body"), children: t("intro.lead") })
    ] }),
    jsx42(Section, { title: t("intro.steps_label"), children: jsx42(StepProgress, { steps: introSteps(t), label: t("intro.steps_label") }) }),
    modelLine !== null ? jsx42(ModelLine, { text: modelLine, onChooseModel }) : null
  ] });
}
function ModelLine({ text: text2, onChooseModel }) {
  const t = useT("organize");
  return jsxs35(Stack, { direction: "row", gap: 2, align: "center", wrap: true, children: [
    jsxs35("span", { className: cx("stat-label t-label"), "data-part": "organize-model", children: [
      jsx42(Codicon26, { name: "sparkle", size: 12 }),
      " ",
      text2
    ] }),
    jsx42(Button22, { variant: "ghost", size: "xs", "data-part": "organize-model-settings", onClick: onChooseModel, children: t("intro.choose_model") })
  ] });
}
function IntroSkeleton() {
  const t = useT("organize");
  return jsxs35(Stack, { gap: 5, children: [
    jsxs35(Stack, { gap: 2, children: [
      jsx42(StatSkeleton, {}),
      jsx42("div", { className: cx("section-desc t-body"), "aria-hidden": "true", children: jsx42(SkLines, { widths: ["92%", "58%"] }) })
    ] }),
    jsx42(Section, { title: t("intro.steps_label"), children: jsx42(StepProgressSkeleton, { count: 3 }) }),
    jsx42("span", { className: cx("stat-label t-label"), "aria-hidden": "true", children: jsx42(SkLines, { widths: ["220px"] }) })
  ] });
}
function ProgressPanel({ progress }) {
  const t = useT("organize");
  const fmt = useFormatCount();
  const total = progress?.total ?? null;
  const done = Math.max(0, progress?.done ?? 0);
  const pct = total && total > 0 ? Math.min(100, Math.round(done / total * 100)) : 0;
  const channels = total != null ? t("progress.channels", { done: fmt(done), total: fmt(total) }) : t("progress.preparing");
  const started = !!progress;
  const steps = [
    { id: "read", label: t("steps.read"), status: started ? "done" : "running" },
    { id: "suggest", label: t("steps.suggest"), status: started ? "running" : "waiting" },
    { id: "review", label: t("steps.review"), status: "waiting" }
  ];
  return jsxs35(Stack, { gap: 3, children: [
    jsx42(StepProgress, { steps, label: t("progress.label") }),
    jsxs35(Stack, { direction: "row", gap: 3, align: "center", children: [
      jsx42(
        "span",
        {
          className: cx("pairing-bar"),
          role: "progressbar",
          "aria-label": t("progress.label"),
          "aria-valuemin": 0,
          "aria-valuemax": 100,
          "aria-valuenow": pct,
          "aria-valuetext": channels,
          "data-part": "organize-progress",
          children: jsx42("span", { className: cx("pairing-bar-fill"), style: vars({ left: `${pct}%` }) })
        }
      ),
      jsxs35("span", { className: cx("stat-label t-label num"), "aria-hidden": "true", children: [
        channels,
        total ? jsxs35(Fragment19, { children: [
          " · ",
          t("progress.percent", { percent: fmt(pct) })
        ] }) : null
      ] })
    ] })
  ] });
}
function statusOf(decision) {
  return decision === "accepted" ? "accepted" : decision === "rejected" ? "rejected" : "pending";
}
function SuggestionList({
  groups: groups2,
  decisions,
  edits,
  channels,
  folderOptions,
  showModelPerGroup,
  arriving,
  created,
  onAccept,
  onReject,
  onEdit
}) {
  const t = useT("organize");
  const listId = useId5();
  const pendingOf = (items) => items.filter((i) => statusOf(decisions[i.suggestion.id]) === "pending");
  return jsxs35("div", { role: "group", "aria-label": t("review.list_label"), "data-part": "organize-groups", children: [
    jsxs35(Stack, { gap: 3, children: [
      groups2.map((g) => {
        const pending2 = pendingOf(g.items);
        const model = showModelPerGroup ? g.items.find((i) => i.suggestion.model)?.suggestion.model ?? null : null;
        return jsx42(
          SuggestionGroup,
          {
            title: jsx42(GroupTitle, { group: g, created: created?.get(g.key) }),
            count: null,
            model,
            onAcceptAll: pending2.length ? () => onAccept(pending2) : void 0,
            onRejectAll: pending2.length ? () => onReject(pending2) : void 0,
            children: g.items.map((item) => jsx42(
              Row,
              {
                item,
                decision: decisions[item.suggestion.id],
                edit: edits[item.proposal.channelId],
                channel: channels.get(item.proposal.channelId),
                listId,
                onAccept,
                onReject,
                onEdit
              },
              item.suggestion.id
            ))
          },
          g.key
        );
      }),
      arriving ? jsx42(ArrivingGroup, {}) : null
    ] }),
    jsx42("datalist", { id: listId, children: folderOptions.map((f) => jsx42("option", { value: f }, f)) })
  ] });
}
function GroupTitle({ group: group2, created }) {
  const t = useT("organize");
  const tp = usePlural2();
  const many = created && created.length > 1 ? created : null;
  return jsxs35(Fragment19, { children: [
    group2.kind === "tags" ? t("group.tags_only") : group2.folder,
    group2.isNew ? jsxs35(Fragment19, { children: [
      " ",
      jsxs35("span", { className: cx("sgroup-meta t-label"), "data-part": "organize-new-folder", children: [
        jsx42(Dot, { tone: "new" }),
        " ",
        many ? t("group.new_many", { count: many.length, paths: many.join(", ") }) : t("group.new")
      ] })
    ] }) : null,
    " ",
    jsx42("span", { className: cx("sgroup-meta t-label num"), "data-part": "organize-group-count", children: tp("review.suggestions", group2.items.length) })
  ] });
}
function Row({
  item,
  decision,
  edit,
  channel,
  listId,
  onAccept,
  onReject,
  onEdit
}) {
  const t = useT("organize");
  const tp = usePlural2();
  const p = item.proposal;
  const title = channel?.title ?? p.channelTitle ?? p.channelId;
  const status = statusOf(decision);
  const folder = edit ?? p.folder;
  const edited = edit !== void 0 && folderKey(edit) !== folderKey(p.folder);
  const hashtags = (tags) => tags.map((tag) => `#${tag}`).join(" ");
  if (p.sameFolder) {
    return jsx42(
      SuggestionRow,
      {
        subject: title,
        avatar: { title, thumb: channel?.thumb ?? null },
        target: jsx42("span", { className: cx("t-label"), "data-part": "organize-add-tags", children: tp("row.add_tags", p.newTags.length, { tags: hashtags(p.newTags) }) }),
        reason: [p.fromFolder ? t("row.from", { folder: p.fromFolder }) : null, p.why || null].filter(Boolean).join(" · "),
        confidence: p.confidence,
        status,
        onAccept: () => onAccept([item]),
        onReject: () => onReject([item])
      }
    );
  }
  const reason = [p.fromFolder ? t("row.from", { folder: p.fromFolder }) : null, p.why || null, p.tags.length ? hashtags(p.tags) : null].filter(Boolean).join(" · ");
  const target = jsxs35(Fragment19, { children: [
    status === "pending" ? jsx42(FolderPick, { channelTitle: title, folder, listId, onCommit: (next) => onEdit(p.channelId, next) }) : folder,
    edited ? jsx42("span", { className: cx("sgroup-meta t-label"), children: t("row.edited") }) : null
  ] });
  return jsx42(
    SuggestionRow,
    {
      subject: title,
      avatar: { title, thumb: channel?.thumb ?? null },
      target,
      reason,
      confidence: p.confidence,
      status,
      onAccept: () => onAccept([item]),
      onReject: () => onReject([item])
    }
  );
}
function FolderPick({
  channelTitle,
  folder,
  listId,
  onCommit
}) {
  const t = useT("organize");
  const [editing, setEditing] = useState24(false);
  const [draft, setDraft] = useState24(folder);
  const settled = useRef22(false);
  const pickRef = useRef22(null);
  const open = () => {
    settled.current = false;
    setDraft(folder);
    setEditing(true);
  };
  const close = (commit) => {
    if (settled.current) return;
    settled.current = true;
    if (commit) onCommit(cleanFolder(draft));
    setEditing(false);
    queueMicrotask(() => pickRef.current?.focus());
  };
  const onKeyDown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      close(true);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close(false);
    }
  };
  if (editing) {
    return jsx42(
      Input2,
      {
        "data-part": "organize-folder-input",
        "aria-label": t("row.folder_input", { channel: channelTitle }),
        title: t("row.folder_hint"),
        list: listId,
        value: draft,
        autoFocus: true,
        spellCheck: false,
        autoComplete: "off",
        onChange: (e) => setDraft(e.target.value),
        onKeyDown,
        onBlur: () => close(true)
      }
    );
  }
  return jsxs35(
    "button",
    {
      ref: pickRef,
      type: "button",
      className: cx("bare chip t-label"),
      "data-part": "organize-folder-pick",
      "aria-label": t("row.change_folder", { channel: channelTitle }),
      title: t("row.change_folder", { channel: channelTitle }),
      onClick: open,
      children: [
        jsx42(Codicon26, { name: "folder", size: 12, className: cx("chip-icon") }),
        jsx42("span", { className: cx("chip-label"), children: folder }),
        jsx42(Codicon26, { name: "edit", size: 10, className: cx("chip-icon") })
      ]
    }
  );
}
function cleanFolder(value) {
  const parts2 = value.split("/").map((s) => s.trim().replace(/\s+/g, " ")).filter(Boolean);
  return parts2.length ? parts2.join("/") : null;
}
function ArrivingGroup() {
  const t = useT("organize");
  return jsxs35("section", { className: cx("sgroup"), "data-part": "organize-arriving", "data-skeleton": true, "aria-busy": "true", children: [
    jsxs35("header", { className: cx("sgroup-head"), children: [
      jsx42("span", { className: cx("sgroup-title t-head"), "aria-hidden": "true", children: jsx42(SkLines, { widths: ["140px"] }) }),
      jsx42("span", { className: cx("sgroup-meta t-label"), children: t("progress.arriving") })
    ] }),
    jsxs35("div", { "aria-hidden": "true", children: [
      jsx42(SuggestionRowSkeleton, {}),
      jsx42(SuggestionRowSkeleton, {})
    ] })
  ] });
}
function Notice({
  part,
  tone = "info",
  title,
  children,
  action,
  icon
}) {
  return jsx42("div", { "data-part": part, children: jsx42(Banner, { tone, title, action, icon, children }) });
}

// desktop-src/dialogs/organize/index.tsx
import { Fragment as Fragment20, jsx as jsx43, jsxs as jsxs36 } from "react/jsx-runtime";
function isMac() {
  return typeof navigator !== "undefined" && /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent || "");
}
var NO_MODEL_ATOM = atom18("");
function omit(map, ids, only) {
  const out = { ...map };
  for (const id of ids) if (only === void 0 || out[id] === only) delete out[id];
  return out;
}
function mark(map, ids, value) {
  const out = { ...map };
  for (const id of ids) out[id] = value;
  return out;
}
function OrganizeDialog({ channelIds, jobId, onClose, initial: initial2 }) {
  const t = useT("organize");
  const tc2 = useT();
  const tp = usePlural2();
  const selection = useMemo3(() => channelIds && channelIds.length ? [...new Set(channelIds)] : null, [channelIds]);
  const job = useRpcJob("organize.run", jobId ?? null);
  const { start, resume, reset } = job;
  const channelsQ = useRest(
    "GET /channels",
    selection ? { query: { ids: selection.join(","), limit: CHANNEL_LIST_LIMIT } } : { query: { folder: "none", relation: ORGANIZABLE_RELATIONS, limit: CHANNEL_LIST_LIMIT } }
  );
  const suggestionsQ = useRest("GET /suggestions", {});
  const jobsQ = useRest("GET /jobs", { query: { kind: "organize" } }, { enabled: !jobId });
  const foldersQ = useRest("GET /folders", {});
  const mainModel = useValue20(host14.state?.model ?? NO_MODEL_ATOM);
  const ai = useAiStatus2();
  const [items, setItems] = useState25(() => mergeSuggestions([], initial2?.items ?? [], () => true, false));
  const [decisions, setDecisionsState] = useState25(initial2?.decisions ?? {});
  const decisionsRef = useRef23(decisions);
  const setDecisions = useCallback10((fn) => {
    const next = fn(decisionsRef.current);
    if (next === decisionsRef.current) return;
    decisionsRef.current = next;
    setDecisionsState(next);
  }, []);
  const [edits, setEdits] = useState25(initial2?.edits ?? {});
  const editsRef = useRef23(edits);
  editsRef.current = edits;
  const [session, setSession] = useState25(initial2?.sessionGroups ?? []);
  const sessionRef = useRef23(session);
  sessionRef.current = session;
  const [notice, setNotice] = useState25(initial2?.notice ?? null);
  const [forced, setForced] = useState25(initial2?.view ?? null);
  const [busyFailed, setBusyFailed] = useState25(null);
  const [actionError, setActionError] = useState25(null);
  const [undoing, setUndoing] = useState25(false);
  const [cancelling, setCancelling] = useState25(false);
  const [rejectCount, setRejectCount] = useState25(0);
  const pendingRejects = useRef23([]);
  const rejectTimer = useRef23(null);
  const lastRun = useRef23(null);
  const autoResumed = useRef23(!!jobId || !!initial2);
  const rootRef = useRef23(null);
  const focusAfter = useRef23(null);
  const channelMap = useRef23(/* @__PURE__ */ new Map());
  if (channelsQ.data) for (const r of channelsQ.data.items) channelMap.current.set(r.channel.id, r.channel);
  useEffect26(() => {
    const data = suggestionsQ.data;
    if (!data) return;
    setItems((prev) => mergeSuggestions(prev, data.items, (id) => id in decisionsRef.current, true));
    const present = new Set(data.items.map((s) => s.id));
    setDecisions((d) => {
      const back = Object.keys(d).filter((id) => d[id] === "restoring" && present.has(id));
      return back.length ? omit(d, back) : d;
    });
  }, [suggestionsQ.data, setDecisions]);
  const result = job.phase === "done" ? job.result : null;
  useEffect26(() => {
    const list2 = result?.suggestions;
    if (!list2?.length) return;
    setItems((prev) => mergeSuggestions(prev, list2.filter((s) => s.status === "pending"), () => true, false));
  }, [result]);
  const progressDone = job.progress?.done ?? -1;
  useEffect26(() => {
    if (job.phase === "running") void invalidateRest("GET /suggestions");
    else if (job.phase === "done") void invalidateRest("GET /suggestions", "GET /channels");
  }, [progressDone, job.phase]);
  const activeJob = jobsQ.data?.items.find((j) => isJobActive(j)) ?? null;
  useEffect26(() => {
    if (autoResumed.current || !jobsQ.data) return;
    autoResumed.current = true;
    if (job.phase === "idle" && activeJob) resume(activeJob.id);
  }, [jobsQ.data, activeJob, job.phase, resume]);
  const cancelledJob = job.phase === "error" && isCancelledError(job.error);
  useEffect26(() => {
    if (!cancelledJob) return;
    reset();
    setNotice("cancelled");
    void invalidateRest("GET /suggestions");
  }, [cancelledJob, reset]);
  const jobPhase = cancelledJob ? "idle" : job.phase;
  const aiFailure = useAiProblem(jobPhase === "error" ? job.error : null);
  const busy = job.phase === "error" && job.error?.code === "busy" ? job.error : null;
  useEffect26(() => {
    if (!busy) return;
    let alive = true;
    restCall("GET /jobs", { query: { kind: "organize" } }).then(
      (data) => {
        if (!alive) return;
        const running = data.items.find((j) => isJobActive(j));
        if (running) {
          setNotice("busy");
          resume(running.id);
        } else setBusyFailed(busy);
      },
      () => {
        if (alive) setBusyFailed(busy);
      }
    );
    return () => {
      alive = false;
    };
  }, [busy, resume]);
  const flushRejects = useCallback10(() => {
    if (rejectTimer.current) clearTimeout(rejectTimer.current);
    rejectTimer.current = null;
    const ids = pendingRejects.current;
    pendingRejects.current = [];
    setRejectCount(0);
    if (ids.length) sendReject(ids);
  }, []);
  const sendReject = (ids) => {
    void callRpc("organize.reject", { suggestion_ids: ids }).then((out) => {
      if (out.kind === "ok") return;
      setDecisions((d) => omit(d, ids, "rejected"));
      setActionError({
        kind: "reject",
        error: out.kind === "error" ? out.error : null,
        retry: () => {
          setActionError(null);
          setDecisions((d) => mark(d, ids, "rejected"));
          sendReject(ids);
        }
      });
    });
  };
  const reject = useCallback10(
    (target) => {
      const ids = target.map((i) => i.suggestion.id).filter((id) => statusOf(decisionsRef.current[id]) === "pending");
      if (!ids.length) return;
      setActionError(null);
      setDecisions((d) => mark(d, ids, "rejected"));
      pendingRejects.current = [...pendingRejects.current, ...ids];
      setRejectCount(pendingRejects.current.length);
      if (rejectTimer.current) clearTimeout(rejectTimer.current);
      rejectTimer.current = setTimeout(flushRejects, REJECT_GRACE_MS);
    },
    [flushRejects, setDecisions]
  );
  const undoReject = useCallback10(() => {
    if (rejectTimer.current) clearTimeout(rejectTimer.current);
    rejectTimer.current = null;
    const ids = pendingRejects.current;
    pendingRejects.current = [];
    setRejectCount(0);
    setDecisions((d) => omit(d, ids, "rejected"));
  }, [setDecisions]);
  useEffect26(() => () => flushRejects(), [flushRejects]);
  const acceptRef = useRef23(() => void 0);
  acceptRef.current = (target) => {
    const chosen = target.filter((i) => statusOf(decisionsRef.current[i.suggestion.id]) === "pending");
    const ids = chosen.map((i) => i.suggestion.id);
    if (!ids.length) return;
    const changed = {};
    for (const i of chosen) {
      const edit2 = editsRef.current[i.proposal.channelId];
      if (edit2 !== void 0 && folderKey(edit2) !== folderKey(i.proposal.folder)) changed[i.proposal.channelId] = { folder: edit2 };
    }
    const params = { suggestion_ids: ids, ...Object.keys(changed).length ? { edits: changed } : {} };
    setActionError(null);
    setDecisions((d) => mark(d, ids, "accepted"));
    void callRpc("organize.accept", params).then((out) => {
      if (out.kind === "ok") {
        const group2 = out.data?.change_group ?? null;
        const changeIds = Array.isArray(out.data?.change_ids) ? out.data.change_ids.filter((n) => Number.isInteger(n)) : void 0;
        if (group2 || changeIds?.length) setSession((s) => [...s, { group: group2 ?? "", ids, ...changeIds ? { changeIds } : {} }]);
        void invalidateRest();
        return;
      }
      setDecisions((d) => omit(d, ids, "accepted"));
      setActionError({ kind: "accept", error: out.kind === "error" ? out.error : null, retry: () => acceptRef.current(chosen) });
    });
  };
  const accept = useCallback10((target) => acceptRef.current(target), []);
  const edit = useCallback10((channelId, folder) => {
    setEdits((e) => {
      const next = { ...e };
      if (folder === null) delete next[channelId];
      else next[channelId] = folder;
      return next;
    });
  }, []);
  const undoAll = useCallback10(async () => {
    const groups3 = sessionRef.current;
    if (!groups3.length) return;
    setUndoing(true);
    setActionError(null);
    setDecisions((d) => mark(d, groups3.flatMap((g) => g.ids), "restoring"));
    const failed = [];
    let error = null;
    try {
      const changes = groups3.some((g) => !g.changeIds) ? await restCall("GET /changes", { query: { limit: CHANGES_LOOKUP_LIMIT } }) : null;
      for (const g of [...groups3].reverse()) {
        let id;
        if (g.changeIds) {
          if (!g.changeIds.length) continue;
          id = g.changeIds[0];
        } else {
          const items2 = changes?.items ?? [];
          const rec = items2.find((c) => c.group_id === g.group && c.undone_at === null) ?? items2.find((c) => c.group_id === g.group);
          if (rec && rec.undone_at !== null) continue;
          if (!rec) {
            failed.push(g);
            error = error ?? toApiError(new TubeApiError({ code: "not_found", message: g.group }));
            continue;
          }
          id = rec.id;
        }
        try {
          await restCall("POST /changes/{id}/undo", { path: { id } });
        } catch (e) {
          const api = toApiError(e);
          if (api.code === "undo_refused" && api.reason === "already_undone") continue;
          failed.push(g);
          error = error ?? api;
        }
      }
    } catch (e) {
      failed.push(...groups3.filter((g) => !failed.includes(g)));
      error = toApiError(e);
    }
    if (failed.length) setDecisions((d) => mark(d, failed.flatMap((g) => g.ids), "accepted"));
    setSession(failed);
    if (error) setActionError({ kind: "undo", error, retry: () => void undoAll() });
    setUndoing(false);
    void invalidateRest();
  }, [setDecisions]);
  const run = useCallback10(
    (ids) => {
      flushRejects();
      setNotice(null);
      setBusyFailed(null);
      setForced(null);
      setActionError(null);
      autoResumed.current = true;
      const list2 = ids ?? selection;
      lastRun.current = ids ?? null;
      void start(list2 ? { channel_ids: list2 } : {});
    },
    [flushRejects, start, selection]
  );
  const cancel = useCallback10(async () => {
    const id = job.jobId;
    if (!id) return;
    setCancelling(true);
    setNotice(null);
    const outcome = await cancelJob(id);
    setCancelling(false);
    if (outcome === "cancelled") {
      reset();
      setNotice("cancelled");
      void invalidateRest("GET /suggestions");
    } else if (outcome === "failed") setNotice("cancel_failed");
  }, [job.jobId, reset]);
  const keepOpenOnFieldEscape = useCallback10((e) => {
    const target = e.target instanceof Element ? e.target : typeof document !== "undefined" ? document.activeElement : null;
    if (target?.closest('[data-part="organize-folder-input"]')) e.preventDefault();
  }, []);
  const chooseModel = useCallback10(() => {
    onClose();
    host14.navigate(modelSettingsPath());
  }, [onClose]);
  const groups2 = useMemo3(() => groupItems(items), [items]);
  const pending2 = useMemo3(() => items.filter((i) => statusOf(decisions[i.suggestion.id]) === "pending"), [items, decisions]);
  const models = useMemo3(() => [...new Set(items.map((i) => i.suggestion.model).filter((m) => !!m))], [items]);
  const suggester = result?.model ?? models[0] ?? null;
  const tracked = job.jobId !== null;
  const countError = !selection && channelsQ.data === void 0 && channelsQ.error ? channelsQ.error : null;
  const count2 = selection ? selection.length : channelsQ.data?.total ?? null;
  let view;
  if (forced) view = forced;
  else if (jobPhase === "unavailable") view = "unavailable";
  else if (jobPhase === "error" && job.error?.code === "llm_unavailable" && aiFailure.problem?.kind !== "other")
    view = aiFailure.pending ? "boot" : aiFailure.problem?.kind === "provider_unavailable" ? "provider_unavailable" : "no_model";
  else if (busy && !busyFailed) view = "running";
  else if (jobPhase === "error") view = "error";
  else if (jobPhase === "starting" || jobPhase === "running") view = "running";
  else if (jobPhase === "done") view = "review";
  else if (!autoResumed.current && !jobsQ.error && (jobsQ.data === void 0 || activeJob)) view = activeJob ? "running" : "boot";
  else if (items.length) view = "review";
  else if (suggestionsQ.data === void 0 && suggestionsQ.error) view = "error";
  else if (suggestionsQ.data === void 0) view = "boot";
  else if (countError) view = "error";
  else if (count2 === null) view = "boot";
  else if (count2 === 0) view = "nothing";
  else view = "intro";
  const targets = selection ?? channelsQ.data?.items.map((r) => r.channel.id) ?? null;
  const missing = view === "review" && tracked && job.phase === "done" && targets ? missingChannels(targets, items) : [];
  const uncovered = view === "review" && !tracked && !selection && channelsQ.data ? missingChannels(channelsQ.data.items.map((r) => r.channel.id), items) : [];
  const timedOut = !!job.progress && job.progress.total != null && job.progress.done < job.progress.total;
  const acceptAll = useCallback10(() => accept(pending2), [accept, pending2]);
  const onKeyDown = (e) => {
    if (e.key !== "Enter" || !(e.metaKey || e.ctrlKey) || e.altKey) return;
    if (view !== "review" && view !== "running" || !pending2.length) return;
    e.preventDefault();
    acceptAll();
  };
  const actOn = useCallback10(
    (fn) => (target) => {
      const flat = groupItems(items).flatMap((g) => g.items);
      const last = Math.max(...target.map((i) => flat.indexOf(i)));
      const root = rootRef.current;
      focusAfter.current = root && root.contains(document.activeElement) ? last : null;
      fn(target);
    },
    [items]
  );
  useEffect26(() => {
    const idx = focusAfter.current;
    focusAfter.current = null;
    const root = rootRef.current;
    if (idx === null || !root) return;
    const rows = [...root.querySelectorAll('[data-part="suggestion-row"]:not([data-skeleton])')];
    const next = rows.slice(idx + 1).find((r) => r.getAttribute("data-status") === "pending") ?? rows.find((r) => r.getAttribute("data-status") === "pending");
    const target = next?.querySelector('[data-part="suggestion-accept"]');
    if (target) target.focus();
  }, [decisions]);
  const folderOptions = useMemo3(() => {
    const own = foldersQ.data ? folderPaths(foldersQ.data.items) : [];
    const suggested = groups2.map((g) => g.folder);
    return [.../* @__PURE__ */ new Set([...own, ...suggested])];
  }, [foldersQ.data, groups2]);
  const created = useMemo3(() => foldersToCreate(groups2, foldersQ.data ? folderPaths(foldersQ.data.items) : null), [foldersQ.data, groups2]);
  const modelText = ai?.available && ai.model ? t("intro.model_exact", { model: ai.model }) : suggester ? t("intro.model_last", { model: suggester }) : mainModel ? t("intro.model_main", { model: mainModel }) : t("intro.model_unknown");
  const unreachable = (route) => route ? tc2("provider_unavailable", { route }) : tc2("provider_unavailable_plain");
  const before2 = statusProblem(ai);
  const aiWarning = before2?.kind === "provider_unavailable" ? jsx43(
    Notice,
    {
      part: "organize-ai-warning",
      tone: "warning",
      title: t("ai.provider_unavailable_title"),
      action: { label: t("provider_unavailable.action"), onClick: chooseModel },
      children: unreachable(before2.route)
    },
    "ai"
  ) : before2 ? jsx43(
    Notice,
    {
      part: "organize-ai-warning",
      tone: "warning",
      title: t("ai.no_model_title"),
      action: { label: t("ai.choose_model"), onClick: chooseModel },
      children: t("ai.no_model_desc")
    },
    "ai"
  ) : null;
  const list = (arriving) => groups2.length || arriving ? jsx43(
    SuggestionList,
    {
      groups: groups2,
      decisions,
      edits,
      channels: channelMap.current,
      folderOptions,
      showModelPerGroup: models.length > 1,
      arriving,
      created: created.byGroup,
      onAccept: actOn(accept),
      onReject: actOn(reject),
      onEdit: edit
    }
  ) : null;
  const sessionChannels = new Set(session.flatMap((g) => g.ids)).size;
  const banners = [];
  if (notice) banners.push(jsx43(Notice, { part: "organize-notice", children: t(`notice.${notice}`) }, "notice"));
  if (actionError)
    banners.push(
      jsx43(
        Notice,
        {
          part: "organize-action-error",
          tone: "error",
          title: t(`error.${actionError.kind}`),
          action: { label: t("error.retry"), onClick: actionError.retry },
          children: actionError.error ? errorText(tc2, actionError.error) : tc2(MESSAGE_KEYS.openDesktopBackend)
        },
        "action-error"
      )
    );
  if (missing.length)
    banners.push(
      jsx43(
        Notice,
        {
          part: "organize-partial",
          tone: "warning",
          title: tp("partial.title", missing.length),
          action: { label: t("partial.retry"), onClick: () => run(missing) },
          children: timedOut ? t("partial.timeout") : t("partial.batch")
        },
        "partial"
      )
    );
  if (uncovered.length)
    banners.push(
      jsx43(
        Notice,
        {
          part: "organize-uncovered",
          tone: "warning",
          title: tp("uncovered.title", uncovered.length),
          action: { label: t("uncovered.action"), onClick: () => run(uncovered) },
          children: t("uncovered.desc")
        },
        "uncovered"
      )
    );
  if (suggestionsQ.error && (view === "review" || view === "running"))
    banners.push(
      jsx43(
        Notice,
        {
          part: "organize-read-error",
          tone: "warning",
          action: { label: t("error.retry"), onClick: () => void suggestionsQ.refetch() },
          children: errorText(tc2, toApiError(suggestionsQ.error))
        },
        "read-error"
      )
    );
  if (session.length && (view === "review" || view === "running"))
    banners.push(
      jsx43(
        Notice,
        {
          part: "organize-undo",
          icon: "pass",
          title: tp("undo.organized", sessionChannels),
          action: undoing ? void 0 : { label: t("undo.action"), onClick: () => void undoAll() },
          children: undoing ? t("undo.undoing") : null
        },
        "undo"
      )
    );
  if (rejectCount)
    banners.push(
      jsx43(Notice, { part: "organize-reject-undo", icon: "close", title: tp("reject.pending", rejectCount), action: { label: t("reject.undo"), onClick: undoReject } }, "reject")
    );
  let body;
  let footer;
  const closeBtn = (part = "organize-close") => jsx43(Button23, { variant: "outline", size: "sm", "data-part": part, onClick: onClose, children: t("review.close") });
  if (view === "boot" || view === "intro") {
    body = view === "intro" && count2 !== null ? jsxs36(Fragment20, { children: [
      notice ? jsx43(Notice, { part: "organize-notice", children: t(`notice.${notice}`) }, "notice") : null,
      aiWarning,
      jsx43(IntroBody, { count: count2, selection: !!selection, modelLine: aiWarning ? null : modelText, onChooseModel: chooseModel })
    ] }) : jsx43(IntroSkeleton, {});
    footer = jsxs36(Fragment20, { children: [
      jsx43(Button23, { variant: "outline", size: "sm", "data-part": "organize-not-now", onClick: onClose, children: t("intro.not_now") }),
      jsxs36(
        Button23,
        {
          size: "sm",
          variant: aiWarning ? "outline" : void 0,
          "data-part": "organize-start",
          disabled: view !== "intro",
          onClick: () => run(),
          children: [
            jsx43(Codicon27, { name: "sparkle", size: 14 }),
            t("intro.start")
          ]
        }
      )
    ] });
  } else if (view === "nothing") {
    body = jsx43(
      EmptyView,
      {
        icon: "pass",
        title: t("nothing.title"),
        description: t("nothing.desc"),
        action: jsx43(
          Button23,
          {
            variant: "outline",
            size: "sm",
            "data-part": "organize-open-manage",
            onClick: () => {
              onClose();
              openSection("manage");
            },
            children: t("nothing.action")
          }
        )
      }
    );
    footer = closeBtn();
  } else if (view === "no_model") {
    body = jsx43(
      EmptyView,
      {
        icon: "sparkle",
        title: t("no_model.title"),
        description: t("no_model.desc"),
        action: jsx43(Button23, { variant: "outline", size: "sm", "data-part": "organize-retry", onClick: () => run(lastRun.current), children: t("no_model.retry") })
      }
    );
    footer = jsxs36(Fragment20, { children: [
      closeBtn(),
      jsx43(Button23, { size: "sm", "data-part": "organize-choose-model", onClick: chooseModel, children: t("no_model.action") })
    ] });
  } else if (view === "provider_unavailable") {
    const route = forced === "provider_unavailable" ? initial2?.aiRoute ?? "" : aiFailure.problem?.kind === "provider_unavailable" ? aiFailure.problem.route : "";
    body = jsx43(
      EmptyView,
      {
        icon: "sparkle",
        title: t("provider_unavailable.title"),
        description: unreachable(route),
        action: jsx43(Button23, { variant: "outline", size: "sm", "data-part": "organize-retry", onClick: () => run(lastRun.current), children: t("provider_unavailable.retry") })
      }
    );
    footer = jsxs36(Fragment20, { children: [
      closeBtn(),
      jsx43(Button23, { size: "sm", "data-part": "organize-open-model", onClick: chooseModel, children: t("provider_unavailable.action") })
    ] });
  } else if (view === "unavailable") {
    body = jsx43(RpcUnavailableNotice, {});
    footer = closeBtn();
  } else if (view === "error") {
    const err = countError ?? (suggestionsQ.data === void 0 && !tracked ? suggestionsQ.error : null) ?? busyFailed ?? job.error;
    const retry5 = countError ? () => void channelsQ.refetch() : suggestionsQ.data === void 0 && !tracked && suggestionsQ.error ? () => void suggestionsQ.refetch() : () => run(lastRun.current);
    const aiOther = err === job.error && aiFailure.problem?.kind === "other" ? job.error?.message : void 0;
    body = jsx43(ErrorView, { error: err, title: t("error.title"), description: aiOther, onRetry: retry5 });
    footer = closeBtn();
  } else if (view === "running") {
    body = jsxs36(Fragment20, { children: [
      banners,
      jsx43(ProgressPanel, { progress: job.progress }),
      list(true)
    ] });
    footer = jsxs36(Fragment20, { children: [
      jsx43(Button23, { variant: "ghost", size: "sm", "data-part": "organize-cancel", loading: cancelling, disabled: cancelling || !job.jobId, onClick: () => void cancel(), children: t("progress.cancel") }),
      jsx43(Button23, { variant: "outline", size: "sm", "data-part": "organize-background", onClick: onClose, children: t("progress.background") }),
      pending2.length ? jsxs36(Button23, { size: "sm", "data-part": "organize-accept-all", onClick: acceptAll, children: [
        jsx43(Codicon27, { name: "check-all", size: 14 }),
        tp("progress.accept_ready", pending2.length)
      ] }) : null
    ] });
  } else {
    const newFolders = created.all.length;
    const folderGroups = groups2.filter((g) => g.kind === "folder").length;
    body = items.length ? jsxs36(Fragment20, { children: [
      banners,
      jsxs36(Stack, { gap: 1, children: [
        jsxs36("p", { className: cx("t-head"), "data-part": "organize-summary", children: [
          tp("review.suggestions", items.length),
          folderGroups ? jsxs36(Fragment20, { children: [
            " · ",
            tp("review.folders", folderGroups)
          ] }) : null,
          newFolders ? jsxs36(Fragment20, { children: [
            " · ",
            tp("review.new_folders", newFolders)
          ] }) : null,
          suggester && models.length <= 1 ? jsxs36("span", { className: cx("sgroup-meta t-label"), children: [
            " · ",
            t("review.by_model", { model: suggester })
          ] }) : null
        ] }),
        pending2.length ? jsxs36("p", { className: cx("section-desc t-body"), "data-part": "organize-hint", children: [
          t("review.nothing_changes"),
          " ",
          jsx43("span", { className: cx("stat-label t-label"), children: isMac() ? t("review.shortcut_mac") : t("review.shortcut_other") })
        ] }) : null
      ] }),
      list(false),
      !tracked ? jsx43(ModelLine, { text: modelText, onChooseModel: chooseModel }) : null
    ] }) : jsxs36(Fragment20, { children: [
      banners,
      jsx43(
        EmptyView,
        {
          icon: "search",
          title: t("empty.title"),
          description: t("empty.desc"),
          action: jsx43(Button23, { variant: "outline", size: "sm", "data-part": "organize-retry", onClick: () => run(lastRun.current), children: t("empty.retry") })
        }
      )
    ] });
    footer = jsxs36(Fragment20, { children: [
      items.length && !tracked && !session.length ? jsxs36(Button23, { variant: "ghost", size: "sm", "data-part": "organize-again", onClick: () => run(), children: [
        jsx43(Codicon27, { name: "refresh", size: 14 }),
        t("review.suggest_again")
      ] }) : null,
      pending2.length ? closeBtn() : null,
      pending2.length ? jsxs36(Button23, { size: "sm", "data-part": "organize-accept-all", onClick: acceptAll, children: [
        jsx43(Codicon27, { name: "check-all", size: 14 }),
        t("review.accept_all", { count: pending2.length })
      ] }) : jsx43(Button23, { size: "sm", "data-part": "organize-done", onClick: onClose, children: t("review.done") })
    ] });
  }
  return jsx43(DialogFrame, { title: t("title"), onClose, size: "lg", footer, onEscapeKeyDown: keepOpenOnFieldEscape, children: jsx43("div", { ref: rootRef, "data-part": "organize", "data-view": view, onKeyDown, children: jsx43(Stack, { gap: 4, children: body }) }) });
}

// desktop-src/dialogs/tab-editor/index.tsx
import { Button as Button25, Codicon as Codicon29, Input as Input4, host as host15 } from "@hermes/plugin-sdk";
import { useCallback as useCallback12, useEffect as useEffect29, useMemo as useMemo5, useRef as useRef26, useState as useState28 } from "react";

// desktop-src/dialogs/tab-editor/live.ts
import { useCallback as useCallback11, useEffect as useEffect27, useRef as useRef24, useState as useState26 } from "react";

// desktop-src/dialogs/tab-editor/model.ts
var HOME_TAB_KEY = "home.tab";
var PREVIEW_DEBOUNCE_MS = 300;
var PREVIEW_LIMIT = 6;
var NAME_MAX = 40;
var ICON_MAX = 8;
var SHORT_MAX_S = 600;
var LONG_MIN_S = 1200;
var MODES = ["fresh", "long", "classics"];
var NO_KEEP = { themes: [], lenses: [], all: false, favorites: false, excludeFolders: [], excludeTags: [] };
var uniq = (ids) => [...new Set((ids ?? []).filter((x) => typeof x === "string" && x))];
function draftFromPreset(preset) {
  const r = preset?.rules ?? {};
  const name = (preset?.name ?? "").trim();
  return {
    name,
    nameTouched: false,
    icon: "",
    folders: uniq(r.include?.folders),
    tags: uniq(r.include?.tags),
    channels: uniq(r.include?.channels),
    excludeChannels: uniq(r.exclude?.channels),
    noShorts: !!r.exclude?.shorts,
    onlyNew: !!r.filters?.only_new,
    perChannel: r.filters?.per_channel ?? null,
    minS: r.filters?.min_s ?? null,
    maxS: r.filters?.max_s ?? null,
    mode: r.mode ?? "fresh",
    keep: {
      ...NO_KEEP,
      themes: uniq(r.include?.themes),
      lenses: uniq(r.include?.lenses),
      all: !!r.include?.all,
      favorites: !!r.include?.favorites,
      excludeFolders: uniq(r.exclude?.folders),
      excludeTags: uniq(r.exclude?.tags)
    }
  };
}
function draftFromTab(tab) {
  return { ...draftFromPreset({ name: tab.name, rules: tab.rules }), name: tab.name, nameTouched: true, icon: tab.icon ?? "" };
}
function rulesOf(d) {
  return {
    include: {
      folders: [...d.folders],
      tags: [...d.tags],
      channels: [...d.channels],
      themes: [...d.keep.themes],
      lenses: [...d.keep.lenses],
      all: d.keep.all,
      favorites: d.keep.favorites
    },
    exclude: { folders: [...d.keep.excludeFolders], tags: [...d.keep.excludeTags], channels: [...d.excludeChannels], shorts: d.noShorts },
    filters: { only_new: d.onlyNew, per_channel: d.perChannel, min_s: d.minS, max_s: d.maxS },
    mode: d.mode
  };
}
function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    const o = value;
    return `{${Object.keys(o).filter((k) => o[k] !== void 0).sort().map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`).join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}
function sameRules(a, b) {
  return canonical(rulesOf(draftFromPreset({ rules: a }))) === canonical(rulesOf(draftFromPreset({ rules: b })));
}
function rulesKey(r) {
  return canonical(r);
}
function hasSource(d) {
  return !!(d.folders.length || d.tags.length || d.channels.length || d.keep.themes.length || d.keep.lenses.length || d.keep.all || d.keep.favorites);
}
function deriveKind(d, original) {
  if (original === "theme" || d.keep.themes.length && !d.folders.length && !d.tags.length && !d.channels.length) return original ?? "theme";
  const cat = d.folders.length + d.tags.length > 0 || d.keep.all || d.keep.favorites;
  const ch = d.channels.length > 0;
  if (cat && ch) return "mixed";
  if (ch) return "channels";
  if (cat) return "category";
  return original ?? "category";
}
function openGroups(kind, d) {
  if (kind === "channels") return ["channels"];
  if (kind === "mixed") return ["folders", "tags", "channels"];
  if (kind === "category") return d.channels.length ? ["folders", "tags", "channels"] : ["folders", "tags"];
  const open = [];
  if (d.folders.length) open.push("folders");
  if (d.tags.length) open.push("tags");
  if (d.channels.length) open.push("channels");
  return open.length ? open : ["folders", "tags", "channels"];
}
function childrenOf(folders) {
  const ids = new Set(folders.map((f) => f.id));
  const map = /* @__PURE__ */ new Map();
  for (const f of folders) {
    const parent = f.parent_id && ids.has(f.parent_id) ? f.parent_id : null;
    const list = map.get(parent) ?? [];
    list.push(f);
    map.set(parent, list);
  }
  for (const list of map.values()) list.sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
  return map;
}
function descendants(folders, id) {
  const kids = childrenOf(folders);
  const out = /* @__PURE__ */ new Set();
  const walk = (p) => {
    for (const c of kids.get(p) ?? []) {
      if (out.has(c.id)) continue;
      out.add(c.id);
      walk(c.id);
    }
  };
  walk(id);
  return out;
}
function ancestors(folders, id) {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const out = [];
  let cur = byId.get(id)?.parent_id ?? null;
  while (cur && byId.has(cur) && !out.includes(cur)) {
    out.push(cur);
    cur = byId.get(cur)?.parent_id ?? null;
  }
  return out;
}
function coveredBy(selected, id, folders) {
  for (const a of ancestors(folders, id)) if (selected.includes(a)) return a;
  return null;
}
function toggleFolder(selected, id, folders) {
  if (selected.includes(id)) return selected.filter((x) => x !== id);
  const cover = coveredBy(selected, id, folders);
  if (cover) {
    const kids = childrenOf(folders);
    const path2 = [id, ...ancestors(folders, id)];
    const upTo = path2.indexOf(cover);
    const replacement = [];
    for (let i = upTo - 1; i >= 0; i--) {
      const node = path2[i];
      const parent = path2[i + 1];
      for (const sib of kids.get(parent) ?? []) if (sib.id !== node) replacement.push(sib.id);
    }
    const at = selected.indexOf(cover);
    return [...selected.slice(0, at), ...replacement, ...selected.slice(at + 1)];
  }
  const under = descendants(folders, id);
  return [...selected.filter((x) => !under.has(x)), id];
}
function suggestName(labels) {
  const clean = labels.map((l) => l.trim()).filter(Boolean);
  if (!clean.length) return "";
  if (clean.length === 1) return clean[0];
  if (clean.length === 2) return `${clean[0]} + ${clean[1]}`;
  return `${clean[0]} + ${clean[1]} +${clean.length - 2}`;
}
function normName(s) {
  return s.normalize("NFC").trim().replace(/\s+/g, " ").toLocaleLowerCase();
}
function nameProblem(name, tabs, selfId) {
  const clean = name.trim();
  if (!clean) return { kind: "empty" };
  if ([...clean].length > NAME_MAX) return { kind: "long" };
  const n = normName(clean);
  const other = (tabs ?? []).find((t) => t.id !== selfId && normName(t.name) === n);
  return other ? { kind: "duplicate", name: other.name } : null;
}
function durationProblem(d) {
  return d.minS != null && d.maxS != null && d.minS > d.maxS;
}
function filterChips(d) {
  const out = [];
  if (d.excludeChannels.length) out.push("exclude");
  if (d.noShorts) out.push("shorts");
  if (d.onlyNew) out.push("only_new");
  if (d.perChannel != null) out.push("per_channel");
  if (d.minS != null || d.maxS != null) out.push("duration");
  if (d.mode !== "fresh") out.push("mode");
  return out;
}
function clearFilter(d, id) {
  switch (id) {
    case "exclude":
      return { ...d, excludeChannels: [] };
    case "shorts":
      return { ...d, noShorts: false };
    case "only_new":
      return { ...d, onlyNew: false };
    case "per_channel":
      return { ...d, perChannel: null };
    case "duration":
      return { ...d, minS: null, maxS: null };
    case "mode":
      return { ...d, mode: "fresh" };
  }
}
function emptySuggestion(d) {
  const order = ["only_new", "duration", "mode", "shorts", "exclude", "per_channel"];
  const on = new Set(filterChips(d));
  return order.find((f) => on.has(f)) ?? null;
}
var ACTIVE = /* @__PURE__ */ new Set(["subscribed", "followed"]);
function isActive(c) {
  return ACTIVE.has(c.relation);
}
function coveredChannels(d, channels, folders) {
  const folderSet = /* @__PURE__ */ new Set();
  for (const f of d.folders) {
    folderSet.add(f);
    for (const x of descendants(folders, f)) folderSet.add(x);
  }
  const tagSet = new Set(d.tags);
  const explicit = new Set(d.channels);
  const excluded = new Set(d.excludeChannels);
  const out = [];
  for (const c of channels) {
    if (excluded.has(c.id)) continue;
    const open = ACTIVE.has(c.relation) && !c.muted;
    const inside = explicit.has(c.id) || open && (d.keep.all || d.keep.favorites && c.favorite || c.folder_id != null && folderSet.has(c.folder_id) || c.tag_ids.some((t) => tagSet.has(t)));
    if (inside) out.push(c);
  }
  return out;
}
function fold(s) {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase().trim();
}
function searchChannels(channels, query, skip, limit) {
  const qf = fold(query);
  const pool2 = channels.filter((c) => !skip.has(c.id));
  if (!qf) {
    return [...pool2].sort((a, b) => Number(b.favorite) - Number(a.favorite) || a.title.localeCompare(b.title)).slice(0, limit);
  }
  const scored = pool2.map((c) => {
    const t = fold(c.title);
    const h = fold(c.handle ?? "");
    const at = t.indexOf(qf);
    const score = at === 0 ? 0 : t.split(/\s+/).some((w) => w.startsWith(qf)) ? 1 : at > 0 ? 2 : h.includes(qf) ? 3 : -1;
    return { c, score };
  }).filter((x) => x.score >= 0);
  scored.sort((a, b) => a.score - b.score || a.c.title.localeCompare(b.c.title));
  return scored.slice(0, limit).map((x) => x.c);
}
function cleanIcon(icon) {
  const v = icon.trim();
  return v ? v : null;
}
function buildCreate(d, name) {
  const icon = cleanIcon(d.icon);
  return { name: name.trim(), kind: deriveKind(d), ...icon ? { icon } : {}, rules: rulesOf(d) };
}
function buildPatch(original, d) {
  const out = {};
  const name = d.name.trim();
  if (name !== original.name) out.name = name;
  const icon = cleanIcon(d.icon);
  if (icon !== (original.icon ?? null)) out.icon = icon;
  const r = rulesOf(d);
  if (!sameRules(r, original.rules)) {
    const kind = deriveKind(d, original.kind);
    if (kind !== original.kind) out.kind = kind;
    out.rules = r;
  }
  return out;
}
function rememberHomeTab(tabId) {
  try {
    maybePluginContext()?.storage?.set(HOME_TAB_KEY, tabId);
  } catch {
  }
}
function changeIdOf(data) {
  const v = data && typeof data === "object" ? data.change_id : null;
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

// desktop-src/dialogs/tab-editor/live.ts
function useLivePreview(rules) {
  const key = rules ? rulesKey(rules) : null;
  const rulesRef = useRef24(rules);
  rulesRef.current = rules;
  const seq2 = useRef24(0);
  const immediate = useRef24(true);
  const [nonce, setNonce] = useState26(0);
  const [state, setState2] = useState26({ page: null, error: null, pending: false });
  useEffect27(() => {
    seq2.current += 1;
    if (!key) {
      setState2((s) => s.pending ? { ...s, pending: false } : s);
      return;
    }
    setState2((s) => s.pending ? s : { ...s, pending: true });
    const run = () => {
      const current2 = rulesRef.current;
      if (!current2) return;
      const my = ++seq2.current;
      restCall("POST /feed/preview", { body: { rules: current2, limit: PREVIEW_LIMIT } }).then(
        (page) => {
          if (my === seq2.current) setState2({ page, error: null, pending: false });
        },
        (error) => {
          if (my === seq2.current) setState2((s) => ({ page: s.page, error, pending: false }));
        }
      );
    };
    if (immediate.current) {
      immediate.current = false;
      run();
      return;
    }
    const timer = setTimeout(run, PREVIEW_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [key, nonce]);
  const retry5 = useCallback11(() => {
    immediate.current = true;
    setNonce((n) => n + 1);
  }, []);
  let status;
  if (!key) status = "idle";
  else if (state.error && !state.pending) status = "error";
  else if (state.page) status = "ready";
  else status = "loading";
  return { status, page: state.page, stale: !!key && state.pending && !!state.page, error: state.error, retry: retry5 };
}

// desktop-src/dialogs/tab-editor/parts.tsx
import { Button as Button24, Codicon as Codicon28, Input as Input3, Switch as Switch2 } from "@hermes/plugin-sdk";
import { useEffect as useEffect28, useMemo as useMemo4, useRef as useRef25, useState as useState27 } from "react";
import { Fragment as Fragment21, jsx as jsx44, jsxs as jsxs37 } from "react/jsx-runtime";
function plural3(t, base, count2, fmt, vars2 = {}) {
  return t(`${base}_${count2 === 1 ? "one" : "other"}`, { ...vars2, count: fmt(count2) });
}
var minutes = (s) => Math.round(s / 60);
function moveFocus(e, selector, horizontal = true) {
  const root = e.currentTarget;
  const items = [...root.querySelectorAll(selector)];
  const i = items.indexOf(e.target);
  if (i < 0) return false;
  const next = e.key === "ArrowDown" || horizontal && e.key === "ArrowRight" ? items[i + 1] : e.key === "ArrowUp" || horizontal && e.key === "ArrowLeft" ? items[i - 1] : e.key === "Home" ? items[0] : e.key === "End" ? items[items.length - 1] : void 0;
  const handled = ["ArrowDown", "ArrowUp", "Home", "End", ...horizontal ? ["ArrowLeft", "ArrowRight"] : []].includes(e.key);
  if (!handled) return false;
  e.preventDefault();
  next?.focus();
  return true;
}
function blurOnEscape(e) {
  if (e.key === "Escape") e.currentTarget.blur();
}
function Group({
  id,
  title,
  summary,
  open,
  onToggle,
  children
}) {
  const bodyId = `te-group-${id}`;
  return jsxs37("div", { className: cx("te-group"), "data-part": "te-group", "data-group": id, children: [
    jsxs37("button", { type: "button", className: cx("bare te-group-toggle"), "data-part": "te-group-toggle", "aria-expanded": open, "aria-controls": bodyId, onClick: onToggle, children: [
      jsx44(Codicon28, { name: "chevron-right", size: 12, className: cx("te-caret") }),
      jsx44("span", { className: cx("te-group-title t-head"), children: title }),
      summary ? jsx44("span", { className: cx("te-group-sum t-label"), children: summary }) : null
    ] }),
    open ? jsx44("div", { id: bodyId, className: cx("te-group-body"), "data-part": "te-group-body", children }) : null
  ] });
}
function FolderTree({ t, folders, selected, onToggle }) {
  const kids = useMemo4(() => childrenOf(folders), [folders]);
  const byId = useMemo4(() => new Map(folders.map((f) => [f.id, f])), [folders]);
  const [collapsed, setCollapsed] = useState27(() => /* @__PURE__ */ new Set());
  if (!folders.length) return jsx44("p", { className: cx("te-note t-label"), children: t("sources.folders_empty") });
  const level = (parent, depth) => (kids.get(parent) ?? []).map((f) => {
    const cover = selected.includes(f.id) ? null : coveredBy(selected, f.id, folders);
    const state = selected.includes(f.id) ? "checked" : cover ? "covered" : "unchecked";
    const hasKids = (kids.get(f.id) ?? []).length > 0;
    const open = hasKids && !collapsed.has(f.id);
    return jsx44(
      TreeItem,
      {
        id: f.id,
        level: depth,
        selected: state !== "unchecked",
        onSelect: () => onToggle(f.id),
        expanded: hasKids ? open : void 0,
        onToggle: hasKids ? () => setCollapsed((c) => {
          const n = new Set(c);
          if (n.has(f.id)) n.delete(f.id);
          else n.add(f.id);
          return n;
        }) : void 0,
        label: jsxs37("span", { className: cx("te-folder"), "data-state": state, title: cover ? t("sources.covered", { name: byId.get(cover)?.name ?? "" }) : void 0, children: [
          jsx44("span", { className: cx("te-check"), "data-part": "te-check", "data-state": state, "aria-hidden": "true", children: state !== "unchecked" ? jsx44(Codicon28, { name: "check", size: 10 }) : null }),
          jsx44("span", { className: cx("te-folder-name"), children: f.name })
        ] }),
        children: hasKids ? level(f.id, depth + 1) : null
      },
      f.id
    );
  });
  return jsx44("div", { className: cx("te-tree"), children: jsx44(Tree, { label: t("sources.folders"), children: level(null, 1) }) });
}
function TagList({ t, tags, selected, onToggle, disabled }) {
  if (!tags.length) return jsx44("p", { className: cx("te-note t-label"), children: t("sources.tags_empty") });
  return jsx44("div", { className: cx("te-tags"), role: "group", "aria-label": t("sources.tags"), onKeyDown: (e) => moveFocus(e, '[data-part="te-tag"]'), children: tags.map((tag) => {
    const on = selected.includes(tag.id);
    return jsxs37(
      "button",
      {
        type: "button",
        className: cx("bare chip t-label te-tag"),
        "data-part": "te-tag",
        "data-id": tag.id,
        "data-active": on ? "true" : void 0,
        "aria-pressed": on,
        disabled,
        onClick: () => onToggle(tag.id),
        children: [
          jsx44("span", { className: cx("chip-hash"), "aria-hidden": "true", children: "#" }),
          jsx44("span", { className: cx("chip-label"), children: tag.name })
        ]
      },
      tag.id
    );
  }) });
}
function ChannelPicker({ t, which, label, placeholder, chosenLabel, pool: pool2, chosen, resolve, onAdd, onRemove, inputRef, disabled }) {
  const [query, setQuery] = useState27("");
  const ownRef = useRef25(null);
  const ref = inputRef ?? ownRef;
  const listRef = useRef25(null);
  const skip = useMemo4(() => new Set(chosen), [chosen]);
  const options = useMemo4(() => searchChannels(pool2, query, skip, query.trim() ? 8 : 5), [pool2, query, skip]);
  const optionEls = () => [...listRef.current?.querySelectorAll('[data-part="te-picker-option"]') ?? []];
  const add = (id, index) => {
    onAdd(id);
    queueMicrotask(() => {
      const els = optionEls();
      (els[Math.min(index, els.length - 1)] ?? ref.current)?.focus();
    });
  };
  const onSearchKey = (e) => {
    if (e.key === "ArrowDown") {
      const first = optionEls()[0];
      if (first) {
        e.preventDefault();
        first.focus();
      }
    } else if (e.key === "Escape") {
      if (query) setQuery("");
      else e.currentTarget.blur();
    } else if (e.key === "Enter" && !e.metaKey && !e.ctrlKey && options.length === 1) {
      e.preventDefault();
      add(options[0].id, 0);
    }
  };
  const onOptionKey = (e) => {
    const els = optionEls();
    const i = els.indexOf(e.target);
    if (i < 0) return;
    if (e.key === "ArrowUp" && i === 0) {
      e.preventDefault();
      ref.current?.focus();
      return;
    }
    if ((e.key === "Enter" || e.key === " ") && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      const id = els[i].getAttribute("data-id");
      if (id) add(id, i);
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      ref.current?.focus();
      return;
    }
    moveFocus(e, '[data-part="te-picker-option"]', false);
  };
  const onChosenKey = (e) => {
    if (e.key === "Delete" || e.key === "Backspace") {
      const id = e.target.closest('[data-part="te-picker-chosen"]')?.getAttribute("data-id");
      if (id) {
        e.preventDefault();
        onRemove(id);
        queueMicrotask(() => ref.current?.focus());
      }
      return;
    }
    moveFocus(e, '[data-part="te-picker-remove"]', false);
  };
  return jsxs37("div", { className: cx("te-picker"), "data-part": "te-picker", "data-picker": which, children: [
    jsxs37("div", { className: cx("te-search"), children: [
      jsx44(Codicon28, { name: "search", size: 13, className: cx("te-search-icon") }),
      jsx44(
        Input3,
        {
          ref,
          type: "search",
          className: cx("te-search-input"),
          "data-part": "te-picker-search",
          value: query,
          placeholder,
          "aria-label": label,
          autoComplete: "off",
          spellCheck: false,
          disabled,
          onChange: (e) => setQuery(e.target.value),
          onKeyDown: onSearchKey
        }
      )
    ] }),
    options.length ? jsxs37(Fragment21, { children: [
      jsx44("p", { className: cx("te-list-label t-label"), children: query.trim() ? t("channels.results") : t("channels.suggestions") }),
      jsx44("ul", { ref: listRef, className: cx("te-options"), role: "listbox", "aria-label": label, onKeyDown: onOptionKey, children: options.map((c, i) => jsx44("li", { role: "presentation", children: jsxs37(
        "button",
        {
          type: "button",
          role: "option",
          "aria-selected": false,
          tabIndex: -1,
          className: cx("bare te-option"),
          "data-part": "te-picker-option",
          "data-id": c.id,
          "aria-label": t(which === "include" ? "channels.add" : "channels.leave_out", { name: c.title }),
          disabled,
          onClick: () => add(c.id, i),
          children: [
            jsx44(ChannelAvatar, { title: c.title, thumb: c.thumb, size: 24 }),
            jsxs37("span", { className: cx("te-option-text"), children: [
              jsx44("span", { className: cx("te-option-title t-body"), children: c.title }),
              c.handle ? jsx44("span", { className: cx("te-option-sub t-label"), children: c.handle }) : null
            ] }),
            jsx44(Codicon28, { name: which === "include" ? "add" : "circle-slash", size: 14, className: cx("te-option-add") })
          ]
        }
      ) }, c.id)) })
    ] }) : query.trim() ? jsx44("p", { className: cx("te-note t-label"), "data-part": "te-picker-none", children: t("channels.no_match", { query: query.trim() }) }) : null,
    chosen.length ? jsxs37(Fragment21, { children: [
      jsx44("p", { className: cx("te-list-label t-label"), children: chosenLabel }),
      jsx44("ul", { className: cx("te-chosen"), "aria-label": chosenLabel, onKeyDown: onChosenKey, children: chosen.map((id) => {
        const c = resolve(id);
        const title = c?.title ?? id;
        return jsxs37("li", { className: cx("te-chosen-row"), "data-part": "te-picker-chosen", "data-id": id, children: [
          jsx44(ChannelAvatar, { title, thumb: c?.thumb, size: 22 }),
          jsx44("span", { className: cx("te-option-text"), children: jsx44("span", { className: cx("te-option-title t-body"), children: title }) }),
          jsx44(
            "button",
            {
              type: "button",
              className: cx("bare te-remove"),
              "data-part": "te-picker-remove",
              "aria-label": t("channels.remove", { name: title }),
              title: t("channels.remove", { name: title }),
              disabled,
              onClick: () => onRemove(id),
              children: jsx44(Codicon28, { name: "close", size: 12 })
            }
          )
        ] }, id);
      }) })
    ] }) : null
  ] });
}
function NumberField({
  value,
  onValue,
  part,
  label,
  placeholder,
  disabled,
  min = 0
}) {
  const [text2, setText] = useState27(value == null ? "" : String(value));
  useEffect28(() => {
    const parsed = text2 === "" ? null : Number(text2);
    if (parsed !== value) setText(value == null ? "" : String(value));
  }, [value]);
  return jsx44(
    Input3,
    {
      type: "text",
      inputMode: "numeric",
      className: cx("te-num"),
      "data-part": part,
      value: text2,
      "aria-label": label,
      placeholder,
      disabled,
      onChange: (e) => {
        const v = e.target.value.replace(/\D/g, "").slice(0, 4);
        setText(v);
        if (v === "") onValue(null);
        else if (Number(v) >= min) onValue(Number(v));
      },
      onKeyDown: blurOnEscape
    }
  );
}
function FilterRows({ t, draft, onChange, disabled }) {
  const shortOn = draft.minS == null && draft.maxS === SHORT_MAX_S;
  const longOn = draft.minS === LONG_MIN_S && draft.maxS == null;
  return jsxs37("div", { className: cx("te-rows"), children: [
    jsxs37("label", { className: cx("te-row"), children: [
      jsx44("span", { className: cx("te-row-text"), children: jsx44("span", { className: cx("t-body"), children: t("filters.no_shorts") }) }),
      jsx44(Switch2, { "data-part": "te-no-shorts", checked: draft.noShorts, disabled, "aria-label": t("filters.no_shorts"), onCheckedChange: (v) => onChange({ noShorts: v }) })
    ] }),
    jsxs37("label", { className: cx("te-row"), children: [
      jsxs37("span", { className: cx("te-row-text"), children: [
        jsx44("span", { className: cx("t-body"), children: t("filters.only_new") }),
        jsx44("span", { className: cx("te-row-desc t-label"), children: t("filters.only_new_desc") })
      ] }),
      jsx44(Switch2, { "data-part": "te-only-new", checked: draft.onlyNew, disabled, "aria-label": t("filters.only_new"), onCheckedChange: (v) => onChange({ onlyNew: v }) })
    ] }),
    jsxs37("div", { className: cx("te-row"), children: [
      jsxs37("span", { className: cx("te-row-text"), children: [
        jsx44("span", { className: cx("t-body"), children: t("filters.per_channel") }),
        jsx44("span", { className: cx("te-row-desc t-label"), children: t("filters.per_channel_desc") })
      ] }),
      jsx44(
        NumberField,
        {
          part: "te-per-channel-value",
          value: draft.perChannel,
          min: 1,
          label: t("filters.per_channel_value"),
          placeholder: "3",
          disabled: disabled || draft.perChannel == null,
          onValue: (n) => n != null && onChange({ perChannel: n })
        }
      ),
      jsx44(
        Switch2,
        {
          "data-part": "te-per-channel",
          checked: draft.perChannel != null,
          disabled,
          "aria-label": t("filters.per_channel"),
          onCheckedChange: (v) => onChange({ perChannel: v ? 3 : null })
        }
      )
    ] }),
    jsxs37("div", { className: cx("te-row"), children: [
      jsxs37("span", { className: cx("te-row-text"), children: [
        jsx44("span", { className: cx("t-body"), children: t("filters.duration") }),
        jsx44("span", { className: cx("te-row-desc t-label"), children: t("filters.duration_desc") })
      ] }),
      jsxs37("div", { className: cx("te-duration"), children: [
        jsx44(NumberField, { part: "te-min", value: draft.minS == null ? null : minutes(draft.minS), label: t("filters.min"), placeholder: t("filters.min_short"), disabled, onValue: (n) => onChange({ minS: n == null ? null : n * 60 }) }),
        jsx44("span", { className: cx("te-dash"), "aria-hidden": "true", children: "–" }),
        jsx44(NumberField, { part: "te-max", value: draft.maxS == null ? null : minutes(draft.maxS), label: t("filters.max"), placeholder: t("filters.max_short"), disabled, onValue: (n) => onChange({ maxS: n == null ? null : n * 60 }) })
      ] }),
      jsxs37("div", { className: cx("te-duration"), role: "group", "aria-label": t("filters.shortcuts"), children: [
        jsx44("button", { type: "button", className: cx("bare chip t-label"), "data-part": "te-short", "data-active": shortOn ? "true" : void 0, "aria-pressed": shortOn, disabled, onClick: () => onChange(shortOn ? { minS: null, maxS: null } : { minS: null, maxS: SHORT_MAX_S }), children: t("filters.short") }),
        jsx44("button", { type: "button", className: cx("bare chip t-label"), "data-part": "te-long", "data-active": longOn ? "true" : void 0, "aria-pressed": longOn, disabled, onClick: () => onChange(longOn ? { minS: null, maxS: null } : { minS: LONG_MIN_S, maxS: null }), children: t("filters.long") })
      ] })
    ] }),
    jsxs37("div", { className: cx("te-row"), children: [
      jsx44("span", { className: cx("te-row-text"), children: jsx44("span", { className: cx("t-body"), children: t("filters.mode") }) }),
      jsx44("div", { className: cx("te-modes"), role: "group", "aria-label": t("filters.mode"), onKeyDown: (e) => moveFocus(e, '[data-part="te-mode"]'), children: MODES.map((m) => jsxs37(
        "button",
        {
          type: "button",
          className: cx("bare te-mode"),
          "data-part": "te-mode",
          "data-mode": m,
          "aria-pressed": draft.mode === m,
          disabled,
          onClick: () => onChange({ mode: m }),
          children: [
            jsx44("span", { className: cx("t-body"), children: t(`filters.mode_${m}`) }),
            jsx44("span", { className: cx("te-mode-desc t-label"), children: t(`filters.mode_${m}_desc`) })
          ]
        },
        m
      )) })
    ] })
  ] });
}
function chipLabel(t, id, d, fmt, nameOf) {
  switch (id) {
    case "exclude":
      return d.excludeChannels.length === 1 ? t("chips.exclude_one", { name: nameOf(d.excludeChannels[0]) }) : t("chips.exclude_other", { count: fmt(d.excludeChannels.length) });
    case "shorts":
      return t("chips.no_shorts");
    case "only_new":
      return t("chips.only_new");
    case "per_channel":
      return t("chips.per_channel", { count: fmt(d.perChannel ?? 0) });
    case "duration":
      if (d.minS != null && d.maxS != null) return t("chips.range", { min: fmt(minutes(d.minS)), max: fmt(minutes(d.maxS)) });
      if (d.minS != null) return t("chips.min", { min: fmt(minutes(d.minS)) });
      return t("chips.max", { max: fmt(minutes(d.maxS ?? 0)) });
    case "mode":
      return t(`chips.mode_${d.mode}`);
  }
}
function FilterChips({ t, chips, onRemove }) {
  if (!chips.length) return null;
  return jsx44("div", { className: cx("te-chips"), "data-part": "te-chips", role: "group", "aria-label": t("chips.label"), children: chips.map((c) => jsxs37("span", { className: cx("chip t-label"), "data-part": "te-chip", "data-filter": c.id, "data-active": "true", children: [
    jsx44("span", { className: cx("chip-label"), children: c.label }),
    jsx44(
      "button",
      {
        type: "button",
        className: cx("bare chip-remove"),
        "data-part": "te-chip-remove",
        "aria-label": t("chips.remove", { label: c.label }),
        title: t("chips.remove", { label: c.label }),
        onClick: () => onRemove(c.id),
        children: jsx44(Codicon28, { name: "close", size: 10 })
      }
    )
  ] }, c.id)) });
}
function PreviewPane({
  t,
  live,
  state,
  channels,
  chips,
  onRemoveChip,
  suggestion,
  onClearSuggestion,
  onPickSources
}) {
  const fmt = useFormatCount();
  const page = live.page;
  const items = page?.items ?? [];
  const videos = page?.counts.total ?? items.length;
  const distinct = new Set(items.map((i) => i.video.channel_id)).size;
  const showCounts = state === "ready" || state === "empty";
  let body;
  if (state === "need") {
    body = jsx44(
      EmptyView,
      {
        compact: true,
        icon: "layers",
        title: t("preview.need_title"),
        description: t("preview.need_desc"),
        action: jsx44(Button24, { variant: "outline", size: "sm", "data-part": "te-empty-action", onClick: onPickSources, children: t("preview.need_action") })
      }
    );
  } else if (state === "invalid") {
    body = jsx44(EmptyView, { compact: true, icon: "warning", title: t("preview.invalid_title"), description: t("filters.duration_bad"), action: jsx44("span", {}) });
  } else if (state === "loading") {
    body = jsx44(GridSkeleton, { density: "compact", count: PREVIEW_LIMIT, label: t("preview.grid_label") });
  } else if (state === "error") {
    body = jsx44(ErrorView, { compact: true, error: live.error, title: t("preview.error_title"), onRetry: live.retry });
  } else if (state === "empty") {
    body = suggestion ? jsx44(
      EmptyView,
      {
        compact: true,
        icon: "filter",
        title: t("preview.empty_title"),
        description: t("preview.empty_desc", { filter: suggestion.label }),
        action: jsx44(Button24, { variant: "outline", size: "sm", "data-part": "te-empty-action", onClick: onClearSuggestion, children: t("preview.empty_action", { filter: suggestion.label }) })
      }
    ) : jsx44(
      EmptyView,
      {
        compact: true,
        icon: "inbox",
        title: t("preview.empty_sources_title"),
        description: t("preview.empty_sources_desc"),
        action: jsx44(Button24, { variant: "outline", size: "sm", "data-part": "te-empty-action", onClick: onPickSources, children: t("preview.empty_sources_action") })
      }
    );
  } else {
    body = jsx44(
      Grid,
      {
        items,
        getKey: (it) => it.video.id,
        label: t("preview.grid_label"),
        density: "compact",
        shortcuts: {},
        renderItem: (it) => jsx44(VideoCard, { item: it, variant: "compact" })
      }
    );
  }
  return jsxs37("section", { className: cx("te-preview"), "data-part": "te-preview", "data-state": state, "data-stale": live.stale && (state === "ready" || state === "empty") ? "true" : void 0, "aria-busy": state === "loading" || live.stale, children: [
    jsxs37("div", { className: cx("te-preview-head"), children: [
      jsx44("h3", { className: cx("t-head"), children: t("preview.title") }),
      jsx44("span", { className: cx("te-counts t-label"), "data-part": "te-counts", "aria-live": "polite", children: showCounts ? `${plural3(t, "preview.videos", videos, fmt)} · ${plural3(t, "preview.channels", channels ?? distinct, fmt)}` : state === "loading" ? t("preview.loading") : "" })
    ] }),
    jsx44(FilterChips, { t, chips, onRemove: onRemoveChip }),
    jsx44("div", { className: cx("te-grid"), "data-part": "te-grid", children: body })
  ] });
}
function ConfirmStrip({
  kind,
  title,
  description,
  yes,
  no,
  onYes,
  onNo,
  busy
}) {
  const noRef = useRef25(null);
  useEffect28(() => {
    noRef.current?.focus();
  }, []);
  return jsxs37("div", { className: cx("te-confirm"), "data-part": "te-confirm", "data-kind": kind, role: "alertdialog", "aria-label": title, children: [
    jsxs37("span", { className: cx("te-confirm-text"), children: [
      jsx44("span", { className: cx("t-body"), children: title }),
      description ? jsx44("span", { className: cx("te-confirm-desc t-label"), children: description }) : null
    ] }),
    jsxs37("div", { className: cx("te-foot-end"), children: [
      jsx44(Button24, { ref: noRef, variant: "outline", size: "sm", "data-part": "te-confirm-no", onClick: onNo, children: no }),
      jsx44(Button24, { variant: "destructive", size: "sm", "data-part": "te-confirm-yes", loading: busy, disabled: busy, onClick: onYes, children: yes })
    ] })
  ] });
}

// desktop-src/dialogs/tab-editor/styles.ts
var TAB_EDITOR_CSS = `
/* two panes: choices on the left, live preview on the right (the preview sticks to the top while scrolling) */
.PFX_te {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--PFX_s5);
  align-items: start;
  min-width: 0;
}

@container PFX_dialog (min-width: 720px) {
  .PFX_te {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.08fr);
  }

  .PFX_te-side {
    position: sticky;
    top: 0;
  }
}

.PFX_te-main,
.PFX_te-side {
  display: flex;
  flex-direction: column;
  gap: var(--PFX_s5);
  min-width: 0;
}

/* --------------------------------------------------------------- fields */

.PFX_te-field {
  display: flex;
  flex-direction: column;
  gap: var(--PFX_s1);
  min-width: 0;
}

.PFX_te-label {
  color: var(--ui-text-secondary);
}

.PFX_te-name-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 72px;
  gap: var(--PFX_s3);
  align-items: start;
}

.PFX_te-hint {
  min-height: var(--PFX_lh-label);
  color: var(--PFX_fg3);
}

.PFX_te-hint[data-tone='error'] {
  color: var(--ui-text-primary);
}

.PFX_te-hint-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--PFX_s1) var(--PFX_s2);
}

.PFX_te-icon-input {
  text-align: center;
}

/* --------------------------------------------------------------- sections and groups */

.PFX_te-section {
  display: flex;
  flex-direction: column;
  gap: var(--PFX_s2);
  min-width: 0;
}

.PFX_te-section-title {
  color: var(--ui-text-primary);
}

.PFX_te-group {
  border: 1px solid var(--ui-stroke-tertiary);
  border-radius: var(--PFX_r-card);
  min-width: 0;
}

.PFX_te-group + .PFX_te-group {
  margin-top: calc(-1 * var(--PFX_s1));
}

.PFX_te-group-toggle {
  display: flex;
  align-items: center;
  gap: var(--PFX_s2);
  width: 100%;
  min-height: 36px;
  padding: 0 var(--PFX_s3);
  border-radius: var(--PFX_r-card);
  color: var(--ui-text-primary);
  text-align: left;
}

.PFX_te-group-toggle:hover {
  background: var(--ui-row-hover-background);
}

.PFX_te-group-toggle:focus-visible {
  outline: 2px solid var(--PFX_ring);
  outline-offset: -2px;
}

.PFX_te-caret {
  flex: none;
  color: var(--PFX_fg3);
  transition: transform var(--PFX_dur) var(--PFX_ease);
}

.PFX_te-group-toggle[aria-expanded='true'] .PFX_te-caret {
  transform: rotate(90deg);
}

.PFX_te-group-title {
  flex: 1 1 auto;
  min-width: 0;
}

.PFX_te-group-sum {
  flex: none;
  color: var(--PFX_fg3);
  font-variant-numeric: tabular-nums;
}

.PFX_te-group-body {
  display: flex;
  flex-direction: column;
  gap: var(--PFX_s2);
  padding: 0 var(--PFX_s3) var(--PFX_s3);
  min-width: 0;
}

.PFX_te-note {
  color: var(--PFX_fg3);
}

/* folder tree with checkboxes (the box is drawing; the tree item does the checking) */
.PFX_te-tree {
  max-height: 248px;
  overflow: auto;
  margin: 0 calc(-1 * var(--PFX_s1));
}

.PFX_te-check {
  display: inline-grid;
  flex: none;
  place-items: center;
  width: 14px;
  height: 14px;
  margin-right: var(--PFX_s2);
  border: 1px solid var(--ui-stroke-secondary);
  border-radius: 3px;
  background: var(--ui-bg-editor);
  color: var(--ui-bg-editor);
  vertical-align: -2px;
}

.PFX_te-check[data-state='checked'] {
  border-color: var(--ui-text-primary);
  background: var(--ui-text-primary);
}

.PFX_te-check[data-state='covered'] {
  border-color: color-mix(in srgb, var(--ui-text-primary) 40%, transparent);
  background: color-mix(in srgb, var(--ui-text-primary) 40%, transparent);
}

.PFX_te-folder {
  display: inline-flex;
  align-items: center;
  min-width: 0;
}

.PFX_te-folder-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.PFX_te-folder[data-state='covered'] .PFX_te-folder-name {
  color: var(--ui-text-secondary);
}

/* tags: kit chips that toggle */
.PFX_te-tags {
  display: flex;
  flex-wrap: wrap;
  gap: var(--PFX_s2);
}

.PFX_te-tag:focus-visible {
  outline: 2px solid var(--PFX_ring);
  outline-offset: 1px;
}

/* --------------------------------------------------------------- channel search */

.PFX_te-picker {
  display: flex;
  flex-direction: column;
  gap: var(--PFX_s2);
  min-width: 0;
}

.PFX_te-search {
  position: relative;
  min-width: 0;
}

.PFX_te-search-icon {
  position: absolute;
  top: 50%;
  left: 9px;
  transform: translateY(-50%);
  color: var(--PFX_fg3);
  pointer-events: none;
}

.PFX_te-search-input {
  padding-left: 28px;
}

.PFX_te-list-label {
  color: var(--PFX_fg3);
}

.PFX_te-options,
.PFX_te-chosen {
  display: flex;
  flex-direction: column;
  min-width: 0;
  margin: 0;
  padding: 0;
  list-style: none;
}

.PFX_te-option,
.PFX_te-chosen-row {
  display: flex;
  align-items: center;
  gap: var(--PFX_s2);
  width: 100%;
  min-height: 32px;
  padding: 2px var(--PFX_s2);
  border-radius: var(--PFX_r-control);
  color: var(--ui-text-primary);
  text-align: left;
}

.PFX_te-option:hover,
.PFX_te-option:focus-visible {
  background: var(--ui-row-hover-background);
}

.PFX_te-option:focus-visible,
.PFX_te-remove:focus-visible {
  outline: 2px solid var(--PFX_ring);
  outline-offset: -2px;
}

/* a single row: name and @handle side by side (the action icon sits in the middle of the row) */
.PFX_te-option-text {
  display: flex;
  flex: 1 1 auto;
  align-items: baseline;
  gap: var(--PFX_s2);
  min-width: 0;
}

.PFX_te-option-title {
  flex: 0 1 auto;
}

.PFX_te-option-sub {
  flex: 1 1 0;
}

.PFX_te-option-title,
.PFX_te-option-sub {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.PFX_te-option-sub {
  color: var(--PFX_fg3);
}

.PFX_te-option-add {
  flex: none;
  color: var(--PFX_fg3);
}

.PFX_te-chosen-row {
  border: 1px solid var(--ui-stroke-quaternary);
}

.PFX_te-chosen-row + .PFX_te-chosen-row {
  margin-top: var(--PFX_s1);
}

.PFX_te-remove {
  display: inline-grid;
  flex: none;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 999px;
  color: var(--PFX_fg3);
}

.PFX_te-remove:hover {
  background: var(--ui-control-hover-background);
  color: var(--ui-text-primary);
}

/* --------------------------------------------------------------- filters */

.PFX_te-rows {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--ui-stroke-tertiary);
  border-radius: var(--PFX_r-card);
  min-width: 0;
}

.PFX_te-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--PFX_s2) var(--PFX_s3);
  min-height: 40px;
  padding: var(--PFX_s2) var(--PFX_s3);
  min-width: 0;
}

.PFX_te-row + .PFX_te-row {
  border-top: 1px solid var(--ui-stroke-quaternary);
}

.PFX_te-row-text {
  display: flex;
  flex: 1 1 160px;
  flex-direction: column;
  min-width: 0;
}

.PFX_te-row-desc {
  color: var(--PFX_fg3);
}

.PFX_te-num {
  width: 72px;
  font-variant-numeric: tabular-nums;
}

.PFX_te-duration {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--PFX_s2);
}

.PFX_te-dash {
  color: var(--ui-text-quaternary);
}

.PFX_te-modes {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: var(--PFX_s2);
  width: 100%;
}

.PFX_te-mode {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: var(--PFX_s2) var(--PFX_s3);
  border: 1px solid var(--ui-stroke-tertiary);
  border-radius: var(--PFX_r-control);
  color: var(--ui-text-secondary);
  text-align: left;
  transition:
    border-color var(--PFX_dur) var(--PFX_ease),
    background-color var(--PFX_dur) var(--PFX_ease);
}

.PFX_te-mode:hover {
  border-color: var(--ui-stroke-secondary);
  background: var(--ui-bg-quinary);
}

.PFX_te-mode[aria-pressed='true'] {
  border-color: var(--ui-text-quaternary);
  background: var(--ui-bg-quaternary);
  color: var(--ui-text-primary);
}

.PFX_te-mode:focus-visible {
  outline: 2px solid var(--PFX_ring);
  outline-offset: 1px;
}

.PFX_te-mode-desc {
  color: var(--PFX_fg3);
}

/* --------------------------------------------------------------- preview */

.PFX_te-preview {
  display: flex;
  flex-direction: column;
  gap: var(--PFX_s3);
  min-width: 0;
  padding: var(--PFX_s3);
  border: 1px solid var(--ui-stroke-tertiary);
  border-radius: var(--PFX_r-card);
  background: color-mix(in srgb, var(--ui-bg-quinary) 60%, transparent);
}

.PFX_te-preview-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--PFX_s1) var(--PFX_s3);
}

.PFX_te-counts {
  color: var(--ui-text-secondary);
  font-variant-numeric: tabular-nums;
}

.PFX_te-chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--PFX_s1) var(--PFX_s2);
}

.PFX_te-chips .PFX_chip {
  max-width: 16rem;
}

.PFX_te-grid {
  min-width: 0;
  transition: opacity var(--PFX_dur-slow) var(--PFX_ease);
}

.PFX_te-preview[data-stale='true'] .PFX_te-grid {
  opacity: 0.45;
}

/* --------------------------------------------------------------- footer */

.PFX_te-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--PFX_s2);
  width: 100%;
}

.PFX_te-foot-status {
  flex: 1 1 180px;
  min-width: 0;
  color: var(--PFX_fg3);
}

.PFX_te-foot-status[data-tone='warn'] {
  color: var(--ui-text-secondary);
}

.PFX_te-error {
  display: flex;
  align-items: flex-start;
  gap: var(--PFX_s2);
  color: var(--ui-text-primary);
}

.PFX_te-error-icon {
  flex: none;
  margin-top: 1px;
  color: var(--ui-red);
}

.PFX_te-foot-end {
  display: flex;
  flex-wrap: wrap;
  gap: var(--PFX_s2);
  margin-left: auto;
}

.PFX_te-confirm {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--PFX_s2) var(--PFX_s3);
  width: 100%;
}

.PFX_te-confirm-text {
  display: flex;
  flex: 1 1 220px;
  flex-direction: column;
  min-width: 0;
}

.PFX_te-confirm-desc {
  color: var(--PFX_fg3);
}

@media (prefers-reduced-motion: reduce) {
  .PFX_te-caret,
  .PFX_te-mode,
  .PFX_te-grid {
    transition: none;
  }
}
`;
var TAB_EDITOR_STYLE_ATTR = `data-${CLASS_PREFIX}tab-editor-styles`;
var useTabEditorStyles = () => useSheet(TAB_EDITOR_STYLE_ATTR, TAB_EDITOR_CSS);

// desktop-src/dialogs/tab-editor/index.tsx
import { Fragment as Fragment22, jsx as jsx45, jsxs as jsxs38 } from "react/jsx-runtime";
var CHANGED = ["GET /tabs", "GET /status", "GET /feed"];
var withSeed = (d, seed) => seed ? { ...d, ...seed, keep: { ...d.keep, ...seed.keep } } : d;
var FIRST_SOURCE = '[role="treeitem"][tabindex="0"], [data-part="te-tag"], [data-part="te-picker-search"]';
function TabEditorDialog({ tabId, preset, onClose, initial: initial2 }) {
  const t = useT("tab-editor");
  const tc2 = useT();
  const fmt = useFormatCount();
  useTabEditorStyles();
  const editing = !!tabId;
  const tabsQ = useRest("GET /tabs", {});
  const foldersQ = useRest("GET /folders", {});
  const tagsQ = useRest("GET /tags", {});
  const channelsQ = useRest("GET /channels", { query: { limit: 2e3 } });
  const tabs = tabsQ.data?.items;
  const original = editing ? tabs?.find((x) => x.id === tabId) ?? null : null;
  const missing = editing && !!tabs && !original;
  const builtin = !!original?.builtin;
  const folders = useMemo5(() => foldersQ.data?.items ?? [], [foldersQ.data]);
  const tags = useMemo5(() => tagsQ.data?.items ?? [], [tagsQ.data]);
  const [draft, setDraft] = useState28(() => editing ? null : withSeed(draftFromPreset(preset), initial2?.draft));
  const baseline = useRef26(editing ? null : draftFromPreset(preset));
  const [open, setOpen] = useState28(() => new Set(editing ? [] : openGroups(preset?.kind, draft ?? draftFromPreset(preset))));
  useEffect29(() => {
    if (!editing || !original || draft) return;
    const d = draftFromTab(original);
    baseline.current = d;
    setDraft(withSeed(d, initial2?.draft));
    setOpen(new Set(openGroups(void 0, d)));
  }, [editing, original, draft, initial2]);
  const change = useCallback12((patch3) => setDraft((d) => d ? { ...d, ...patch3 } : d), []);
  const listed = useMemo5(() => (channelsQ.data?.items ?? []).map((r) => r.channel), [channelsQ.data]);
  const listedIds = useMemo5(() => new Set(listed.map((c) => c.id)), [listed]);
  const outside = draft ? [...draft.channels, ...draft.excludeChannels].filter((id) => !listedIds.has(id)) : [];
  const extraQ = useRest("GET /channels", { query: { ids: outside.join(","), limit: 200 } }, { enabled: !!channelsQ.data && outside.length > 0 });
  const allChannels = useMemo5(() => {
    const extra = (extraQ.data?.items ?? []).map((r) => r.channel).filter((c) => !listedIds.has(c.id));
    return [...listed, ...extra];
  }, [listed, listedIds, extraQ.data]);
  const byChannel = useMemo5(() => new Map(allChannels.map((c) => [c.id, c])), [allChannels]);
  const activeChannels2 = useMemo5(() => listed.filter(isActive), [listed]);
  const resolve = useCallback12((id) => byChannel.get(id), [byChannel]);
  const labels = useMemo5(() => {
    if (!draft) return [];
    const fById = new Map(folders.map((f) => [f.id, f.name]));
    const tById = new Map(tags.map((x) => [x.id, x.name]));
    return [
      ...draft.folders.map((id) => fById.get(id)),
      ...draft.tags.map((id) => tById.get(id)),
      ...draft.channels.map((id) => byChannel.get(id)?.title)
    ].filter((x) => !!x);
  }, [draft, folders, tags, byChannel]);
  const suggestion = suggestName(labels) || (preset?.name ?? "").trim();
  const nameValue = draft ? draft.nameTouched ? draft.name : suggestion || draft.name : "";
  const nameProb = draft ? nameProblem(nameValue, tabs, tabId) : null;
  const noSource = !!draft && !hasSource(draft);
  const durBad = !!draft && durationProblem(draft);
  const rules = draft ? rulesOf(draft) : null;
  const live = useLivePreview(draft && !noSource && !durBad ? rules : null);
  const effective = draft ? { ...draft, name: nameValue } : null;
  const patch2 = original && effective ? buildPatch(original, effective) : null;
  const dirty = (() => {
    if (!draft) return false;
    if (editing) return !!patch2 && Object.keys(patch2).length > 0;
    const base = baseline.current ?? draftFromPreset(preset);
    return rulesKey(rulesOf(draft)) !== rulesKey(rulesOf(base)) || draft.icon.trim() !== "" || draft.nameTouched && draft.name.trim() !== (preset?.name ?? "").trim() && draft.name.trim() !== suggestion;
  })();
  const [saving, setSaving] = useState28(false);
  const [deleting, setDeleting] = useState28(false);
  const [saveError, setSaveError] = useState28(initial2?.saveError ?? null);
  const [confirm, setConfirm] = useState28(initial2?.confirm ?? null);
  const canSave = !!draft && !missing && !noSource && !durBad && !nameProb && !saving && !deleting && (!editing || dirty);
  const rootRef = useRef26(null);
  const sourcesRef = useRef26(null);
  const includeSearch = useRef26(null);
  useEffect29(() => {
    if (!editing && preset?.kind === "channels") includeSearch.current?.focus();
  }, []);
  const focusSources = useCallback12(() => {
    const rootEl = rootRef.current;
    if (!rootEl) return;
    if (builtin) {
      rootEl.querySelector('[data-part="te-no-shorts"]')?.focus();
      return;
    }
    const box = sourcesRef.current;
    const first = box?.querySelector(`[data-part="te-group-body"] :is(${FIRST_SOURCE})`);
    if (first) {
      first.focus();
      return;
    }
    if (open.size === 0) setOpen(/* @__PURE__ */ new Set(["folders"]));
    box?.querySelector('[data-part="te-group-toggle"]')?.focus();
  }, [builtin, open]);
  const undoAction = useCallback12(
    (changeId, name) => changeId == null ? {} : {
      action: {
        label: t("toast.undo"),
        onClick: () => {
          restCall("POST /changes/{id}/undo", { path: { id: changeId } }).then(
            () => {
              void invalidateRest(...CHANGED);
              host15.notify({ kind: "success", message: t("toast.undone", { name }) });
            },
            (error) => host15.notify({ kind: "error", message: t("toast.undo_failed", { error: errorText(tc2, toApiError(error)) }) })
          );
        }
      }
    },
    [t, tc2]
  );
  const save = useCallback12(async () => {
    if (!canSave || !draft) return;
    setSaving(true);
    setSaveError(null);
    try {
      if (editing && original) {
        const body2 = buildPatch(original, { ...draft, name: nameValue });
        const saved = await restCall("PATCH /tabs/{id}", { path: { id: original.id }, body: body2 });
        void invalidateRest(...CHANGED);
        const name = saved?.name ?? nameValue.trim();
        host15.notify({ kind: "success", message: t("toast.saved", { name }), ...undoAction(changeIdOf(saved), name) });
        onClose();
      } else {
        const created = await restCall("POST /tabs", { body: buildCreate(draft, nameValue) });
        const name = created?.name ?? nameValue.trim();
        if (created?.id) rememberHomeTab(created.id);
        void invalidateRest(...CHANGED);
        openSection("home");
        host15.notify({ kind: "success", message: t("toast.created", { name }), ...undoAction(changeIdOf(created), name) });
        onClose();
      }
    } catch (error) {
      setSaveError(toApiError(error));
      setSaving(false);
    }
  }, [canSave, draft, editing, original, nameValue, onClose, t, undoAction]);
  const remove = useCallback12(async () => {
    if (!original || original.builtin) return;
    setDeleting(true);
    setSaveError(null);
    try {
      const out = await restCall("DELETE /tabs/{id}", { path: { id: original.id } });
      void invalidateRest(...CHANGED);
      host15.notify({ kind: "success", message: t("toast.deleted", { name: original.name }), ...undoAction(changeIdOf(out), original.name) });
      onClose();
    } catch (error) {
      setDeleting(false);
      setConfirm(null);
      setSaveError(toApiError(error));
    }
  }, [original, onClose, t, undoAction]);
  const requestClose = useCallback12(() => {
    if (saving || deleting) return;
    if (dirty) setConfirm("discard");
    else onClose();
  }, [saving, deleting, dirty, onClose]);
  const onEscapeKeyDown = useCallback12((e) => {
    const target = e.target instanceof Element ? e.target : typeof document !== "undefined" ? document.activeElement : null;
    if (target && rootRef.current?.contains(target) && target.closest('input, textarea, [role="listbox"]')) e.preventDefault();
  }, []);
  const onRootKey = (e) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      void save();
    }
  };
  const chips = draft ? filterChips(draft).map((id) => ({ id, label: chipLabel(t, id, draft, fmt, (cid) => byChannel.get(cid)?.title ?? cid) })) : [];
  const suggestionId = draft ? emptySuggestion(draft) : null;
  const suggestionChip = suggestionId ? chips.find((c) => c.id === suggestionId) ?? null : null;
  const covered = draft && channelsQ.data ? coveredChannels(draft, allChannels, folders) : null;
  let previewState;
  if (!draft || noSource) previewState = "need";
  else if (durBad) previewState = "invalid";
  else if (live.status === "idle") previewState = "need";
  else if (live.status === "loading") previewState = "loading";
  else if (live.status === "error") previewState = "error";
  else previewState = live.page && live.page.items.length ? "ready" : "empty";
  const statusText = noSource ? t("sources.need") : durBad ? t("filters.duration_bad") : editing ? dirty ? t("footer.unsaved") : t("footer.no_changes") : t("footer.hint");
  const statusTone = noSource || durBad || editing && dirty ? "warn" : void 0;
  const title = editing ? original ? t("title_edit", { name: original.name }) : t("title_edit_loading") : t("title_create");
  const description = missing ? void 0 : editing ? builtin ? t("subtitle_builtin") : t("subtitle_edit") : t("subtitle_create");
  let body;
  let footer;
  const cancelButton = jsx45(Button25, { variant: "outline", size: "sm", "data-part": "te-cancel", onClick: requestClose, children: t("footer.cancel") });
  if (missing) {
    body = jsx45("div", { "data-part": "tab-editor", "data-mode": "edit", children: jsx45("div", { "data-part": "te-missing", children: jsx45(
      EmptyView,
      {
        icon: "search",
        title: t("load.missing_title"),
        description: t("load.missing_desc"),
        action: jsx45(Button25, { variant: "outline", size: "sm", onClick: onClose, children: t("load.close") })
      }
    ) }) });
    footer = null;
  } else if (!draft) {
    body = jsx45(EditorSkeleton, { t });
    footer = jsx45("div", { className: cx("te-foot"), children: jsx45("div", { className: cx("te-foot-end"), children: cancelButton }) });
  } else {
    const toggleGroup = (g) => setOpen((s) => {
      const n = new Set(s);
      if (n.has(g)) n.delete(g);
      else n.add(g);
      return n;
    });
    const chosenSum = (n) => n ? plural3(t, "sources.chosen", n, fmt) : t("sources.none");
    const excludePool = coveredChannels({ ...draft, excludeChannels: [] }, allChannels, folders);
    body = jsxs38("div", { ref: rootRef, className: cx("te"), "data-part": "tab-editor", "data-mode": editing ? "edit" : "create", "data-builtin": builtin ? "true" : void 0, onKeyDown: onRootKey, children: [
      jsxs38("div", { className: cx("te-main"), children: [
        jsxs38("div", { className: cx("te-name-row"), children: [
          jsxs38("div", { className: cx("te-field"), children: [
            jsx45("label", { className: cx("te-label t-label"), htmlFor: "te-name", children: t("name.label") }),
            jsx45(
              Input4,
              {
                id: "te-name",
                "data-part": "te-name",
                value: nameValue,
                placeholder: t("name.placeholder"),
                maxLength: NAME_MAX + 20,
                autoComplete: "off",
                disabled: builtin || saving,
                "aria-invalid": nameProb && nameProb.kind !== "empty" ? true : void 0,
                "aria-describedby": "te-name-hint",
                onChange: (e) => change({ name: e.target.value, nameTouched: true }),
                onKeyDown: (e) => {
                  if (e.key === "Enter" && !e.metaKey && !e.ctrlKey) {
                    e.preventDefault();
                    focusSources();
                  } else if (e.key === "Escape") e.currentTarget.blur();
                }
              }
            ),
            jsxs38("div", { className: cx("te-hint-row"), children: [
              jsx45("p", { id: "te-name-hint", className: cx("te-hint t-label"), "data-part": "te-name-hint", "data-tone": nameProb ? "error" : void 0, role: nameProb && nameProb.kind !== "empty" ? "alert" : void 0, children: nameProb?.kind === "duplicate" ? t("name.duplicate", { name: nameProb.name }) : nameProb?.kind === "long" ? t("name.long", { max: fmt(NAME_MAX) }) : nameProb?.kind === "empty" ? suggestion ? t("name.empty") : t("name.empty_no_suggestion") : builtin ? t("name.builtin") : !draft.nameTouched && suggestion ? t("name.suggested") : "" }),
              nameProb?.kind === "empty" && suggestion ? jsx45(Button25, { variant: "ghost", size: "xs", "data-part": "te-name-use", onClick: () => change({ name: suggestion, nameTouched: true }), children: t("name.use", { name: suggestion }) }) : null
            ] })
          ] }),
          jsxs38("div", { className: cx("te-field"), children: [
            jsx45("label", { className: cx("te-label t-label"), htmlFor: "te-icon", children: t("icon.label") }),
            jsx45(
              Input4,
              {
                id: "te-icon",
                className: cx("te-icon-input"),
                "data-part": "te-icon",
                value: draft.icon,
                placeholder: t("icon.placeholder"),
                maxLength: ICON_MAX,
                autoComplete: "off",
                disabled: builtin || saving,
                "aria-describedby": "te-icon-hint",
                onChange: (e) => change({ icon: e.target.value }),
                onKeyDown: (e) => {
                  if (e.key === "Escape") e.currentTarget.blur();
                }
              }
            ),
            jsx45("p", { id: "te-icon-hint", className: cx("te-hint t-label"), children: t("icon.hint") })
          ] })
        ] }),
        jsxs38("section", { ref: sourcesRef, className: cx("te-section"), "data-part": "te-sources", "aria-labelledby": "te-sources-title", children: [
          jsx45("h3", { id: "te-sources-title", className: cx("te-section-title t-head"), children: t("sources.title") }),
          builtin ? jsx45("p", { className: cx("te-note t-body"), "data-part": "te-builtin-note", children: t(original?.rules.include.favorites ? "sources.builtin_favorites" : "sources.builtin_all") }) : jsxs38(Fragment22, { children: [
            jsx45("p", { className: cx("te-note t-label"), children: t("sources.desc") }),
            jsx45(Group, { id: "folders", title: t("sources.folders"), summary: chosenSum(draft.folders.length), open: open.has("folders"), onToggle: () => toggleGroup("folders"), children: jsx45(FolderTree, { t, folders, selected: draft.folders, onToggle: (id) => change({ folders: toggleFolder(draft.folders, id, folders) }) }) }),
            jsx45(Group, { id: "tags", title: t("sources.tags"), summary: chosenSum(draft.tags.length), open: open.has("tags"), onToggle: () => toggleGroup("tags"), children: jsx45(
              TagList,
              {
                t,
                tags,
                selected: draft.tags,
                onToggle: (id) => change({ tags: draft.tags.includes(id) ? draft.tags.filter((x) => x !== id) : [...draft.tags, id] })
              }
            ) }),
            jsx45(Group, { id: "channels", title: t("sources.channels"), summary: chosenSum(draft.channels.length), open: open.has("channels"), onToggle: () => toggleGroup("channels"), children: jsx45(
              ChannelPicker,
              {
                t,
                which: "include",
                label: t("channels.search"),
                placeholder: t("channels.search_placeholder"),
                chosenLabel: t("channels.chosen"),
                pool: activeChannels2,
                chosen: draft.channels,
                resolve,
                inputRef: includeSearch,
                onAdd: (id) => setDraft((d) => d && !d.channels.includes(id) ? { ...d, channels: [...d.channels, id], excludeChannels: d.excludeChannels.filter((x) => x !== id) } : d),
                onRemove: (id) => setDraft((d) => d ? { ...d, channels: d.channels.filter((x) => x !== id) } : d)
              }
            ) })
          ] })
        ] }),
        jsxs38("section", { className: cx("te-section"), "data-part": "te-filters", "aria-labelledby": "te-filters-title", children: [
          jsx45("h3", { id: "te-filters-title", className: cx("te-section-title t-head"), children: t("filters.title") }),
          jsxs38("div", { className: cx("te-field"), children: [
            jsx45("span", { className: cx("te-label t-label"), children: t("filters.exclude") }),
            jsx45(
              ChannelPicker,
              {
                t,
                which: "exclude",
                label: t("filters.exclude"),
                placeholder: t("filters.exclude_placeholder"),
                chosenLabel: t("filters.excluded"),
                pool: excludePool,
                chosen: draft.excludeChannels,
                resolve,
                onAdd: (id) => setDraft((d) => d && !d.excludeChannels.includes(id) ? { ...d, excludeChannels: [...d.excludeChannels, id], channels: d.channels.filter((x) => x !== id) } : d),
                onRemove: (id) => setDraft((d) => d ? { ...d, excludeChannels: d.excludeChannels.filter((x) => x !== id) } : d)
              }
            )
          ] }),
          jsx45(FilterRows, { t, draft, onChange: change, disabled: saving })
        ] })
      ] }),
      jsx45("div", { className: cx("te-side"), children: jsx45(
        PreviewPane,
        {
          t,
          live,
          state: previewState,
          channels: covered ? covered.length : null,
          chips,
          onRemoveChip: (id) => setDraft((d) => d ? clearFilter(d, id) : d),
          suggestion: suggestionChip,
          onClearSuggestion: () => suggestionId && setDraft((d) => d ? clearFilter(d, suggestionId) : d),
          onPickSources: focusSources
        }
      ) })
    ] });
    if (confirm === "discard") {
      footer = jsx45(ConfirmStrip, { kind: "discard", title: t("confirm.discard_title"), description: t("confirm.discard_desc"), yes: t("confirm.discard"), no: t("confirm.keep"), onYes: onClose, onNo: () => setConfirm(null) });
    } else if (confirm === "delete" && original) {
      footer = jsx45(
        ConfirmStrip,
        {
          kind: "delete",
          title: t("confirm.delete_title", { name: original.name }),
          description: t("confirm.delete_desc"),
          yes: t("confirm.delete"),
          no: t("confirm.not_now"),
          busy: deleting,
          onYes: () => void remove(),
          onNo: () => setConfirm(null)
        }
      );
    } else {
      footer = jsxs38("div", { className: cx("te-foot"), children: [
        editing && original && !builtin ? jsxs38(Button25, { variant: "ghost", size: "sm", "data-part": "te-delete", disabled: saving, onClick: () => setConfirm("delete"), children: [
          jsx45(Codicon29, { name: "trash", size: 13 }),
          t("footer.delete")
        ] }) : null,
        saveError ? jsxs38("p", { className: cx("te-foot-status te-error t-label"), "data-part": "te-error", role: "alert", children: [
          jsx45(Codicon29, { name: "error", size: 13, className: cx("te-error-icon") }),
          jsx45("span", { children: t("footer.error", { error: saveErrorText(tc2, saveError) }) })
        ] }) : jsx45("p", { className: cx("te-foot-status t-label"), "data-part": "te-status", "data-tone": statusTone, "aria-live": "polite", children: statusText }),
        jsxs38("div", { className: cx("te-foot-end"), children: [
          cancelButton,
          jsx45(Button25, { size: "sm", "data-part": "te-primary", disabled: !canSave, loading: saving, title: t("footer.shortcut"), onClick: () => void save(), children: saving ? t("footer.saving") : editing ? t("footer.save") : t("footer.create") })
        ] })
      ] });
    }
  }
  return jsx45(DialogFrame, { title, description, onClose: requestClose, size: "xl", footer, onEscapeKeyDown, children: body });
}
var DETAILED_CODES = /* @__PURE__ */ new Set(["invalid", "conflict"]);
function saveErrorText(tc2, error) {
  const text2 = errorText(tc2, error);
  if (!DETAILED_CODES.has(error.code)) return text2;
  return error.message && text2 !== error.message ? `${text2} (${error.message})` : text2;
}
function EditorSkeleton({ t }) {
  return jsxs38("div", { className: cx("te"), "data-part": "tab-editor", "data-mode": "edit", "aria-busy": "true", children: [
    jsxs38("div", { className: cx("te-main"), children: [
      jsxs38("div", { className: cx("te-name-row"), children: [
        jsxs38("div", { className: cx("te-field"), children: [
          jsx45("span", { className: cx("te-label t-label"), children: t("name.label") }),
          jsx45(Input4, { value: "", disabled: true, readOnly: true, "aria-busy": "true", "aria-label": t("name.label") })
        ] }),
        jsxs38("div", { className: cx("te-field"), children: [
          jsx45("span", { className: cx("te-label t-label"), children: t("icon.label") }),
          jsx45(Input4, { value: "", disabled: true, readOnly: true, "aria-busy": "true", "aria-label": t("icon.label") })
        ] })
      ] }),
      jsxs38("section", { className: cx("te-section"), children: [
        jsx45("h3", { className: cx("te-section-title t-head"), children: t("sources.title") }),
        jsxs38("ul", { className: cx("tree"), "aria-hidden": "true", children: [
          jsx45(TreeItemSkeleton, {}),
          jsx45(TreeItemSkeleton, { level: 2 }),
          jsx45(TreeItemSkeleton, { level: 2 }),
          jsx45(TreeItemSkeleton, {})
        ] })
      ] })
    ] }),
    jsx45("div", { className: cx("te-side"), children: jsxs38("section", { className: cx("te-preview"), "data-part": "te-preview", "data-state": "loading", "aria-busy": "true", children: [
      jsx45("div", { className: cx("te-preview-head"), children: jsx45("h3", { className: cx("t-head"), children: t("preview.title") }) }),
      jsx45(GridSkeleton, { density: "compact", count: PREVIEW_LIMIT, label: t("preview.grid_label") })
    ] }) })
  ] });
}

// desktop-src/dialogs/theme/index.tsx
import { Button as Button27, Codicon as Codicon31, host as host16 } from "@hermes/plugin-sdk";
import { useCallback as useCallback13, useEffect as useEffect31, useMemo as useMemo6, useRef as useRef27, useState as useState30 } from "react";

// desktop-src/dialogs/theme/ai.ts
import { useEffect as useEffect30, useState as useState29 } from "react";
var JOB_CANCELLED_CODE2 = "cancelled";
function isCancelledError2(error) {
  return error?.code === JOB_CANCELLED_CODE2;
}
function isJobCancelled2(job) {
  return !!job && job.status === "error" && isCancelledError2(job.error);
}
function isAiStatus3(value) {
  return !!value && typeof value === "object" && typeof value.available === "boolean";
}
function modelSettingsPath2() {
  return `/settings?tab=config:model&aux=${encodeURIComponent(`${PLUGIN_ID.replace(/-/g, "_")}_curator`)}`;
}
var NO_MODEL_REASON2 = "no_model";
var PROVIDER_UNAVAILABLE_REASON2 = "provider_unavailable";
var ROUTE_PART_CHARS2 = 80;
function routePart2(value) {
  if (typeof value !== "string") return "";
  let text2 = value.replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, " ").trim();
  if (/^([/~\\]|[A-Za-z]:[\\/])/.test(text2)) text2 = text2.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? "";
  return text2.length <= ROUTE_PART_CHARS2 ? text2 : `${text2.slice(0, ROUTE_PART_CHARS2 - 1)}…`;
}
function providerRoute2(provider, model) {
  return [routePart2(provider), routePart2(model)].filter(Boolean).join(" · ");
}
function statusProblem2(status) {
  if (!status || status.available !== false) return null;
  if (status.reason === PROVIDER_UNAVAILABLE_REASON2) return { kind: "provider_unavailable", route: providerRoute2(status.provider, status.model) };
  return { kind: "no_model" };
}
function errorProblem2(error) {
  if (!error || error.code !== "llm_unavailable") return null;
  const details = error.details && typeof error.details === "object" ? error.details : {};
  const reason = error.reason ?? details.reason;
  if (reason === PROVIDER_UNAVAILABLE_REASON2) return { kind: "provider_unavailable", route: providerRoute2(details.provider, details.model) };
  if (reason === NO_MODEL_REASON2) return { kind: "no_model" };
  return null;
}
function afterFailure2(status) {
  if (status?.available === true) return { kind: "other" };
  return statusProblem2(status) ?? { kind: "no_model" };
}
function useAiProblem2(error) {
  const direct = errorProblem2(error);
  const needsStatus = !!error && error.code === "llm_unavailable" && !direct;
  const [read2, setRead] = useState29(null);
  useEffect30(() => {
    if (!needsStatus) return void 0;
    let alive = true;
    const settle = (status) => {
      if (!alive) return;
      alive = false;
      setRead({ error, problem: afterFailure2(status) });
    };
    const stop = maybePluginContext()?.setTimeout(() => settle(null), AI_STATUS_DEADLINE_MS);
    restCall("GET /ai/status").then(
      (data) => settle(isAiStatus3(data) ? data : null),
      () => settle(null)
    );
    return () => {
      alive = false;
      stop?.();
    };
  }, [error, needsStatus]);
  if (!error || error.code !== "llm_unavailable") return { problem: null, pending: false };
  if (direct) return { problem: direct, pending: false };
  if (read2 && read2.error === error) return { problem: read2.problem, pending: false };
  return { problem: null, pending: true };
}
async function cancelJob2(jobId) {
  const out = await callRpc("job.cancel", { job_id: jobId }).catch(() => null);
  if (!out || out.kind !== "ok") return "failed";
  const job = out.data?.job ?? null;
  if (out.data?.cancelled || !job || isJobCancelled2(job)) return "cancelled";
  void invalidateRestExact("GET /jobs/{id}", { path: { id: jobId } });
  return "finished";
}

// desktop-src/dialogs/theme/model.ts
var STAGES = ["expand", "search", "curate", "preview"];
var QUERY_MIN = 2;
var QUERY_MAX = 200;
var NAME_MAX2 = 40;
var HOME_TAB_KEY2 = "home.tab";
var SETTINGS_PATH = "/settings";
var LANGUAGES = ["any", "pt", "en"];
var DEFAULT_OPTIONS = { language: "any", classics: false };
function cleanText(text2) {
  return text2.replace(/\s+/g, " ").trim();
}
function createParams(text2, options) {
  const params = { query: cleanText(text2).slice(0, QUERY_MAX).trimEnd() };
  if (options.language !== "any") params.language = options.language;
  if (options.classics) params.classics = true;
  return params;
}
function stripHints(query, t) {
  let out = cleanText(query);
  const hints = [t("hints.classics"), ...LANGUAGES.filter((l) => l !== "any").map((l) => t(`hints.lang_${l}`))];
  for (let changed = true; changed; ) {
    changed = false;
    for (const h of hints)
      if (h && out.endsWith(h) && out.length > h.length) {
        out = out.slice(0, -h.length).trimEnd();
        changed = true;
      }
  }
  return out;
}
var count = (n) => typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : void 0;
function absorbProgress(prev, p) {
  const s = p?.step;
  if (!s) return prev;
  const done = count(s.done);
  const total = s.total == null ? void 0 : count(s.total);
  const next = { ...prev };
  if (s.name === "expand") {
    if (total !== void 0) next.searches = total;
  } else if (s.name === "search") {
    if (total !== void 0) next.found = total;
  } else if (s.name === "curate") {
    if (done !== void 0) next.rated = done;
    if (total !== void 0) next.found = total;
  } else if (s.name === "preview") {
    if (done !== void 0) next.kept = done;
    if (total !== void 0) next.rated = total;
  }
  return next;
}
function sameCounts(a, b) {
  return a.searches === b.searches && a.found === b.found && a.rated === b.rated && a.kept === b.kept;
}
function stageOf(p) {
  return p?.step?.name ?? p?.stage ?? null;
}
function stepStates(stage, phase) {
  if (phase === "done") return STAGES.map(() => "done");
  const at = Math.max(0, stage ? STAGES.indexOf(stage) : 0);
  return STAGES.map((_, i) => i < at ? "done" : i > at ? "waiting" : phase === "error" ? "failed" : "running");
}
var plural4 = (base, count2) => ({ key: `${base}_${count2 === 1 ? "one" : "other"}`, vars: { count: count2 } });
function stepDetails(states, counts, progress) {
  const legacy = !!progress && !progress.step;
  return STAGES.map((stage, i) => {
    const state = states[i];
    if (state === "waiting") return null;
    const running = state === "running";
    if (running && legacy) return progress?.message?.trim() ? { key: "", text: progress.message.trim() } : null;
    if (stage === "expand") return counts.searches != null ? plural4("steps.searches", counts.searches) : running ? { key: "steps.expand_running" } : null;
    if (stage === "search") {
      if (counts.found != null) return plural4("steps.found", counts.found);
      return running && counts.searches != null ? plural4("steps.search_running", counts.searches) : null;
    }
    if (stage === "curate") {
      if (counts.rated != null && counts.found != null && running) return { key: "steps.rated_progress", vars: { done: counts.rated, total: counts.found } };
      if (counts.rated != null) return plural4("steps.rated", counts.rated);
      if (running && counts.found != null) return plural4("steps.rating", counts.found);
      return null;
    }
    return counts.kept != null ? plural4("steps.kept", counts.kept) : null;
  });
}
function isThemePreview(value) {
  const v = value;
  return !!v && typeof v === "object" && !!v.theme && typeof v.theme.id === "string" && Array.isArray(v.items) && !!v.videos && typeof v.videos === "object" && Array.isArray(v.seeds);
}
function feedItemOf(item, preview, sourceLabel) {
  const video = preview.videos[item.video_id];
  if (!video) return null;
  return {
    video,
    channel: null,
    state: "new",
    reaction: null,
    is_new: false,
    why: { via: "theme", label: item.reason?.trim() || sourceLabel(item.source), detail: null },
    badges: []
  };
}
function nameProblem2(name) {
  const n = cleanText(name);
  if (!n) return "empty";
  return [...n].length > NAME_MAX2 ? "long" : null;
}
function defaultChoices(preview) {
  return Object.fromEntries(preview.seeds.map((s) => [s.channel_id, "follow"]));
}
function buildEdits({ preview, name, createFolder, choices, inList, removed }) {
  const clean = cleanText(name);
  const seedActions = {};
  for (const s of preview.seeds) {
    const choice = choices[s.channel_id];
    if (choice && !inList.has(s.channel_id)) seedActions[s.channel_id] = choice;
  }
  const kept = new Set(preview.items.map((i) => i.video_id));
  const edits = { name: clean };
  if (preview.theme.icon) edits.icon = preview.theme.icon;
  edits.create_folder = createFolder;
  if (createFolder) edits.folder_name = clean;
  edits.seed_actions = seedActions;
  edits.removed_video_ids = removed.filter((id) => kept.has(id));
  return edits;
}
var readPending = readThemePending;
var writePending = writeThemePending;
var clearPending = clearThemePending;
function storage() {
  try {
    return maybePluginContext()?.storage ?? null;
  } catch {
    return null;
  }
}
var DISMISSED_KEY = "theme.dismissed";
var RECOVER_MAX_AGE_S = 7 * 86400;
var DISMISSED_MAX = 50;
function readDismissedList(now) {
  try {
    const raw = storage()?.get(DISMISSED_KEY, null);
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (d) => !!d && typeof d === "object" && typeof d.id === "string" && typeof d.at === "number" && now - d.at < RECOVER_MAX_AGE_S * 1e3
    );
  } catch {
    return [];
  }
}
function readDismissed(now = Date.now()) {
  return new Set(readDismissedList(now).map((d) => d.id));
}
function rememberDismissed(themeId, now = Date.now()) {
  try {
    const list = readDismissedList(now).filter((d) => d.id !== themeId);
    list.push({ id: themeId, at: now });
    storage()?.set(DISMISSED_KEY, list.slice(-DISMISSED_MAX));
  } catch {
  }
}
function pickRecoverable(items, dismissed, nowMs = Date.now()) {
  const nowS = Math.floor(nowMs / 1e3);
  for (const t of items ?? []) {
    if (!t || t.status !== "preview" || t.tab_id || dismissed.has(t.id)) continue;
    if (typeof t.created_at !== "number" || nowS - t.created_at >= RECOVER_MAX_AGE_S) continue;
    return t;
  }
  return null;
}
function rememberHomeTab2(tabId) {
  try {
    storage()?.set(HOME_TAB_KEY2, tabId);
  } catch {
  }
}

// desktop-src/dialogs/theme/parts.tsx
import { Button as Button26, Checkbox as Checkbox3, Codicon as Codicon30, Input as Input5, Switch as Switch3 } from "@hermes/plugin-sdk";
import { useId as useId6 } from "react";
import { Fragment as Fragment23, jsx as jsx46, jsxs as jsxs39 } from "react/jsx-runtime";
var EXAMPLE_KEYS = ["ex1", "ex2", "ex3", "ex4", "ex5"];
var DOWN_KEY = "d";
function FormView({ t, draft, onDraft, options, onOptions, fieldError, onSubmit, inputRef, banner }) {
  const id = useId6();
  const hintId = `${id}-hint`;
  const onKey = (e) => {
    if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
    e.preventDefault();
    onSubmit();
  };
  return jsxs39(Stack, { gap: 5, children: [
    banner,
    jsxs39(Stack, { gap: 2, children: [
      jsx46("label", { htmlFor: id, className: cx("t-head"), children: t("field.label") }),
      jsx46(
        Input5,
        {
          ref: inputRef,
          id,
          "data-part": "theme-query",
          value: draft,
          placeholder: t("field.placeholder"),
          maxLength: QUERY_MAX,
          autoComplete: "off",
          spellCheck: false,
          "aria-invalid": fieldError ? true : void 0,
          "aria-describedby": hintId,
          onChange: (e) => onDraft(e.target.value),
          onKeyDown: onKey
        }
      ),
      jsx46("p", { id: hintId, className: cx("t-label"), "data-part": "theme-field-hint", "data-tone": fieldError ? "error" : void 0, role: fieldError ? "alert" : void 0, children: fieldError ? t(`field.${fieldError}`) : t("field.hint") })
    ] }),
    jsxs39(Stack, { gap: 2, children: [
      jsx46("span", { className: cx("t-label"), children: t("examples.label") }),
      jsx46(Stack, { direction: "row", gap: 2, wrap: true, children: EXAMPLE_KEYS.map((k) => jsxs39(
        "button",
        {
          type: "button",
          className: cx("bare chip t-label"),
          "data-part": "theme-example",
          onClick: () => {
            onDraft(t(`examples.${k}`));
            inputRef.current?.focus();
          },
          children: [
            jsx46(Codicon30, { name: "sparkle", size: 12, className: cx("chip-icon") }),
            jsx46("span", { className: cx("chip-label"), children: t(`examples.${k}`) })
          ]
        },
        k
      )) })
    ] }),
    jsxs39(Stack, { gap: 2, children: [
      jsx46("span", { className: cx("t-label"), children: t("options.label") }),
      jsxs39(Stack, { direction: "row", gap: 4, wrap: true, align: "center", children: [
        jsxs39(Stack, { direction: "row", gap: 1, align: "center", wrap: true, children: [
          jsx46("span", { className: cx("t-label"), id: `${id}-lang`, children: t("options.language") }),
          jsx46("div", { role: "group", "aria-labelledby": `${id}-lang`, className: cx("stack"), "data-direction": "row", "data-gap": "1", children: LANGUAGES.map((l) => jsx46(
            Button26,
            {
              variant: options.language === l ? "secondary" : "ghost",
              size: "xs",
              "data-part": "theme-lang",
              "data-value": l,
              "aria-pressed": options.language === l,
              onClick: () => onOptions({ ...options, language: l }),
              children: t(`options.lang_${l}`)
            },
            l
          )) })
        ] }),
        jsxs39("label", { className: cx("stack"), "data-direction": "row", "data-gap": "2", "data-align": "center", children: [
          jsx46(Switch3, { "data-part": "theme-classics", checked: options.classics, onCheckedChange: (v) => onOptions({ ...options, classics: v }) }),
          jsx46("span", { className: cx("t-body"), children: t("options.classics") }),
          jsxs39("span", { className: cx("t-label"), children: [
            "· ",
            t("options.classics_hint")
          ] })
        ] })
      ] })
    ] })
  ] });
}
function detailText(t, fmt, d) {
  if (!d) return void 0;
  if (d.text !== void 0) return d.text;
  const vars2 = {};
  for (const [k, v] of Object.entries(d.vars ?? {})) vars2[k] = fmt(v);
  return t(d.key, vars2);
}
function ProgressSteps({ t, states, details }) {
  const fmt = useFormatCount();
  const steps = STAGES.map((stage, i) => ({ id: stage, label: t(`steps.${stage}`), status: states[i], detail: detailText(t, fmt, details[i]) }));
  return jsx46(StepProgress, { steps, label: t("steps.label") });
}
function ProgressView({
  t,
  query,
  states,
  details,
  elapsed,
  banner,
  children
}) {
  return jsxs39(Stack, { gap: 5, children: [
    banner,
    jsxs39(Stack, { gap: 1, children: [
      jsxs39(Stack, { direction: "row", gap: 3, align: "center", justify: "between", children: [
        jsx46("p", { className: cx("t-head"), "data-part": "theme-asked", children: query ? `“${query}”` : t("title") }),
        elapsed ? jsxs39("span", { className: cx("t-label"), "data-part": "theme-elapsed", role: "timer", "aria-label": t("progress.elapsed", { time: elapsed }), children: [
          jsx46(Codicon30, { name: "watch", size: 12 }),
          " ",
          elapsed
        ] }) : null
      ] }),
      jsx46("p", { className: cx("section-desc t-body"), "data-part": "theme-lead", children: t("progress.lead") }),
      jsx46("p", { className: cx("t-label"), "data-part": "theme-background-hint", children: t("progress.background") })
    ] }),
    jsx46(ProgressSteps, { t, states, details }),
    children ?? jsx46(Section, { title: t("progress.coming"), description: t("progress.coming_desc"), children: jsx46(GridSkeleton, { density: "compact", rows: 1, label: t("progress.coming") }) })
  ] });
}
function PreviewBody(props) {
  const { t, preview, about, name, onName, problem, createFolder, onCreateFolder, choices, onChoice, onChoiceAll, inList, thumbs, removed, onDown, banner, empty, disabled, readOnly } = props;
  const fmt = useFormatCount();
  const nameId = useId6();
  const gone = new Set(removed);
  const sourceLabel = (s) => t(`preview.reason_${s}`);
  const items = preview.items.filter((i) => !gone.has(i.video_id)).map((i) => feedItemOf(i, preview, sourceLabel)).filter((i) => i !== null);
  const meta = [
    t("preview.about", { query: about }),
    t(`steps.found_${items.length === 1 ? "one" : "other"}`, { count: fmt(items.length) }),
    t(`steps.channels_${preview.channel_count === 1 ? "one" : "other"}`, { count: fmt(preview.channel_count) })
  ];
  const editable = preview.seeds.filter((s) => !inList.has(s.channel_id));
  return jsxs39(Stack, { gap: 5, children: [
    banner,
    jsxs39(Stack, { gap: 2, children: [
      jsxs39("label", { htmlFor: nameId, className: cx("t-label"), children: [
        preview.theme.icon ? jsxs39("span", { "aria-hidden": "true", children: [
          preview.theme.icon,
          " "
        ] }) : null,
        t("preview.name_label")
      ] }),
      jsx46(
        Input5,
        {
          id: nameId,
          "data-part": "theme-name",
          value: name,
          disabled: disabled || readOnly,
          maxLength: NAME_MAX2 + 20,
          "aria-invalid": problem ? true : void 0,
          onChange: (e) => onName(e.target.value)
        }
      ),
      jsx46("p", { className: cx("t-label"), "data-part": "theme-name-hint", "data-tone": problem ? "error" : void 0, role: problem ? "alert" : void 0, children: problem === "empty" ? t("preview.name_empty") : problem === "long" ? t("preview.name_long", { max: fmt(NAME_MAX2) }) : meta.join(" · ") })
    ] }),
    jsx46(Section, { title: t("preview.videos"), count: items.length, description: items.length && !readOnly ? t("preview.videos_desc") : void 0, children: items.length ? jsx46("div", { "data-part": "theme-grid", children: jsx46(
      Grid,
      {
        items,
        getKey: (it) => it.video.id,
        label: t("preview.grid_label"),
        density: "compact",
        shortcuts: readOnly ? {} : { [DOWN_KEY]: "down" },
        onOpen: (it) => openVideo(it.video.id),
        onAction: (action, it) => {
          if (action === "down" && !disabled && !readOnly) onDown(it.video.id);
        },
        renderItem: (it) => jsx46(
          VideoCard,
          {
            item: it,
            variant: "compact",
            whyLines: 2,
            actions: readOnly ? void 0 : jsx46(QuickActions, { actions: [{ id: "down", label: t("preview.down"), icon: "thumbsdown", shortcut: DOWN_KEY, onSelect: () => !disabled && onDown(it.video.id) }] })
          }
        )
      }
    ) }) : empty }),
    jsx46(
      Section,
      {
        title: t("preview.seeds"),
        count: preview.seeds.length,
        description: preview.seeds.length ? readOnly ? void 0 : t("preview.seeds_desc") : t("preview.seeds_empty"),
        actions: editable.length > 1 && !readOnly ? jsxs39(Fragment23, { children: [
          jsx46(Button26, { variant: "ghost", size: "xs", "data-part": "seeds-ignore-all", disabled, onClick: () => onChoiceAll("ignore"), children: t("preview.ignore_all") }),
          jsx46(Button26, { variant: "ghost", size: "xs", "data-part": "seeds-follow-all", disabled, onClick: () => onChoiceAll("follow"), children: t("preview.follow_all") })
        ] }) : void 0,
        children: preview.seeds.length ? jsx46("div", { role: "list", className: cx("sgroup"), "data-part": "theme-seeds", children: preview.seeds.map((s) => jsx46(
          SeedRow,
          {
            t,
            seed: s,
            thumb: thumbs[s.channel_id] ?? null,
            choice: choices[s.channel_id] ?? null,
            inList: inList.has(s.channel_id),
            disabled,
            readOnly,
            onChoice: (c) => onChoice(s.channel_id, c)
          },
          s.channel_id
        )) }) : null
      }
    ),
    readOnly ? null : jsxs39("label", { className: cx("stack"), "data-direction": "row", "data-gap": "2", "data-align": "center", children: [
      jsx46(Checkbox3, { "data-part": "theme-folder", checked: createFolder, disabled, onCheckedChange: (v) => onCreateFolder(v === true) }),
      jsx46("span", { className: cx("t-body"), children: problem ? t("preview.folder_plain") : t("preview.folder", { name: name.trim() }) })
    ] })
  ] });
}
function SeedRow({
  t,
  seed,
  thumb,
  choice,
  inList,
  disabled,
  readOnly,
  onChoice
}) {
  const fmt = useFormatCount();
  const status = inList ? "accepted" : choice === "ignore" ? "rejected" : "pending";
  return jsxs39("div", { role: "listitem", className: cx("srow"), "data-part": "theme-seed", "data-channel": seed.channel_id, "data-status": status, "data-choice": choice ?? void 0, children: [
    jsx46(ChannelAvatar, { title: seed.title, thumb, size: 28 }),
    jsxs39("div", { className: cx("srow-main"), children: [
      jsx46("div", { className: cx("srow-line t-body"), children: jsx46("span", { className: cx("srow-subject"), children: seed.title }) }),
      jsx46("div", { className: cx("srow-reason t-label"), children: t(`preview.seed_kept_${seed.kept_videos === 1 ? "one" : "other"}`, { count: fmt(seed.kept_videos) }) })
    ] }),
    jsx46("div", { className: cx("srow-actions"), role: "group", "aria-label": t("preview.seed_choice", { name: seed.title }), children: inList ? jsxs39("span", { className: cx("srow-status t-label"), children: [
      jsx46(Codicon30, { name: "check", size: 12 }),
      t("preview.in_list")
    ] }) : readOnly ? null : jsxs39(Fragment23, { children: [
      jsx46(Button26, { variant: choice === "ignore" ? "secondary" : "ghost", size: "xs", "data-part": "seed-ignore", "aria-pressed": choice === "ignore", disabled, onClick: () => onChoice("ignore"), children: t("preview.ignore") }),
      jsxs39(Button26, { variant: choice === "follow" ? "secondary" : "ghost", size: "xs", "data-part": "seed-follow", "aria-pressed": choice === "follow", disabled, onClick: () => onChoice("follow"), children: [
        jsx46(Codicon30, { name: "add", size: 12 }),
        t("preview.follow")
      ] })
    ] }) })
  ] });
}
function PreviewSkeleton({ t }) {
  return jsxs39(Stack, { gap: 5, children: [
    jsxs39(Stack, { gap: 2, children: [
      jsx46("span", { className: cx("t-label"), children: t("preview.name_label") }),
      jsx46(Input5, { "data-part": "theme-name-skeleton", value: "", disabled: true, readOnly: true, "aria-busy": "true", "aria-label": t("preview.name_label") }),
      jsx46("p", { className: cx("t-label"), "aria-hidden": "true", children: " " })
    ] }),
    jsx46(Section, { title: t("preview.videos"), description: t("preview.videos_desc"), children: jsx46(GridSkeleton, { density: "compact", rows: 2, label: t("preview.grid_label") }) }),
    jsx46(Section, { title: t("preview.seeds"), description: t("preview.seeds_desc"), children: jsxs39("div", { className: cx("sgroup"), children: [
      jsx46(SuggestionRowSkeleton, {}),
      jsx46(SuggestionRowSkeleton, {})
    ] }) })
  ] });
}

// desktop-src/dialogs/theme/index.tsx
import { Fragment as Fragment24, jsx as jsx47, jsxs as jsxs40 } from "react/jsx-runtime";
var CHANGED_BY_SAVE = ["GET /tabs", "GET /status", "GET /feed", "GET /channels", "GET /folders", "GET /themes"];
function ThemeDialog({ query, jobId, themeId, onClose, initial: initial2 }) {
  const t = useT("theme");
  const tc2 = useT();
  const [boot] = useState30(() => {
    const stored = themeId ? null : readPending();
    const pending2 = jobId ? stored?.jobId === jobId ? stored : null : stored;
    return { jobId: jobId ?? pending2?.jobId ?? null, pending: pending2 };
  });
  const [mode, setMode] = useState30(() => initial2?.view ?? (boot.jobId ? "job" : themeId ? "theme" : "form"));
  const [draft, setDraft] = useState30(() => initial2?.draft ?? query ?? boot.pending?.query ?? "");
  const [asked, setAsked] = useState30(() => query ?? boot.pending?.query ?? initial2?.draft ?? "");
  const [options, setOptions] = useState30(() => initial2?.options ?? DEFAULT_OPTIONS);
  const [fieldError, setFieldError] = useState30(null);
  const [startError, setStartError] = useState30(null);
  const [aiStartError, setAiStartError] = useState30(null);
  const [counts, setCounts] = useState30(() => initial2?.counts ?? boot.pending?.counts ?? {});
  const lastParams = useRef27(null);
  const inputRef = useRef27(null);
  const focusField = useRef27(false);
  const [startedAt, setStartedAt] = useState30(() => boot.pending?.at ?? null);
  const [cancelState, setCancelState] = useState30(() => initial2?.cancelFailed ? "failed" : "idle");
  const job = useRpcJob("theme.create", boot.jobId);
  const tracking = mode === "job";
  const ai = useAiStatus(mode === "form");
  const liveCounts = useMemo6(() => tracking ? absorbProgress(counts, job.progress) : counts, [tracking, counts, job.progress]);
  const [shownId, setShownId] = useState30(themeId ?? null);
  const [recovered, setRecovered] = useState30(false);
  const themeQ = useRest("GET /themes/{id}", { path: { id: shownId ?? "" } }, { enabled: mode === "theme" && !!shownId });
  const jobResult = tracking && job.phase === "done" ? job.result : null;
  const preview = mode === "theme" ? isThemePreview(themeQ.data) ? themeQ.data : null : isThemePreview(jobResult) ? jobResult : null;
  const badResult = tracking && job.phase === "done" && !preview;
  const [edits, setEdits] = useState30(null);
  if (preview && edits?.themeId !== preview.theme.id) {
    setEdits({
      themeId: preview.theme.id,
      name: initial2?.name ?? preview.theme.name ?? stripHints(preview.theme.query, t),
      createFolder: initial2?.createFolder ?? false,
      choices: initial2?.choices ?? defaultChoices(preview),
      removed: initial2?.removed ?? []
    });
  }
  const [saving, setSaving] = useState30(!!initial2?.saving);
  const [saveError, setSaveError] = useState30(null);
  const seedIds = preview?.seeds.map((s) => s.channel_id) ?? [];
  const channelsQ = useRest("GET /channels", { query: { ids: seedIds.join(","), limit: Math.max(1, seedIds.length) } }, { enabled: seedIds.length > 0 });
  const { inList, thumbs } = useMemo6(() => {
    const set = /* @__PURE__ */ new Set();
    const pics = {};
    for (const row of channelsQ.data?.items ?? []) {
      const ch = row?.channel;
      if (!ch?.id) continue;
      pics[ch.id] = ch.thumb ?? null;
      if (ch.relation === "subscribed" || ch.relation === "followed") set.add(ch.id);
    }
    return { inList: set, thumbs: pics };
  }, [channelsQ.data]);
  const rawJobError = tracking && job.phase === "error" ? job.error : null;
  const cancelledJob = isCancelledError2(rawJobError);
  const jobError2 = cancelledJob ? null : rawJobError;
  const aiFailure = useAiProblem2(mode === "no-model" ? aiStartError : jobError2?.code === "llm_unavailable" ? jobError2 : null);
  const aiPhase = () => aiFailure.pending ? "progress" : aiFailure.problem?.kind === "provider_unavailable" ? "provider-unavailable" : aiFailure.problem?.kind === "other" ? "error" : "no-model";
  const phase = (() => {
    if (mode === "form") return "form";
    if (mode === "starting") return "progress";
    if (mode === "no-model") return aiPhase();
    if (mode === "busy" || mode === "unavailable" || mode === "expired") return mode;
    if (mode === "start-error") return "error";
    if (mode === "theme") return preview ? saving ? "saving" : "preview" : themeQ.error ? "error" : "loading";
    if (job.phase === "unavailable") return "unavailable";
    if (jobError2) {
      if (jobError2.code === "llm_unavailable") return aiPhase();
      if (jobError2.code === "not_found" && !job.job) return "expired";
      return "error";
    }
    if (badResult) return "error";
    if (preview) return saving ? "saving" : "preview";
    return "progress";
  })();
  const [recoveryDone, setRecoveryDone] = useState30(() => !!initial2 || !!themeId || !!query);
  const lookForPreview = !recoveryDone && (mode === "form" && !cleanText(draft) || phase === "expired");
  const [openedAt] = useState30(() => Date.now());
  const themesQ = useRest("GET /themes", {}, { enabled: lookForPreview, staleTime: 0 });
  const themesFresh = !!themesQ.data && !themesQ.isFetching && themesQ.dataUpdatedAt >= openedAt;
  useEffect31(() => {
    if (!lookForPreview) return;
    if (themesQ.error) {
      setRecoveryDone(true);
      return;
    }
    if (!themesQ.data || !themesFresh) return;
    setRecoveryDone(true);
    const found = pickRecoverable(themesQ.data.items, readDismissed());
    if (!found) return;
    if (mode === "job") {
      clearPending();
      job.reset();
    }
    setShownId(found.id);
    setRecovered(true);
    setMode("theme");
  }, [lookForPreview, themesQ.data, themesFresh, themesQ.error, mode, job]);
  useEffect31(() => {
    if (!recoveryDone && mode === "form" && cleanText(draft)) setRecoveryDone(true);
  }, [recoveryDone, mode, draft]);
  useEffect31(() => {
    if (!tracking) return;
    if (!sameCounts(liveCounts, counts)) setCounts(liveCounts);
    if (job.jobId && (phase === "progress" || phase === "preview")) {
      const stored = readPending();
      const mine = stored?.jobId === job.jobId ? stored : null;
      writePending({
        jobId: job.jobId,
        query: asked,
        at: mine?.at ?? startedAt ?? Date.now(),
        counts: liveCounts,
        params: lastParams.current ?? mine?.params,
        // the preview is on screen: Home has nothing left to announce
        seen: phase === "preview" || mine?.seen ? true : void 0
      });
    } else if (phase === "error" || phase === "expired" || phase === "no-model" || phase === "provider-unavailable") clearPending();
  }, [tracking, liveCounts, counts, job.jobId, phase, asked, startedAt]);
  useEffect31(() => {
    if (mode !== "form") return;
    if (focusField.current || !initial2) {
      focusField.current = false;
      inputRef.current?.focus();
      inputRef.current?.select?.();
    }
  }, [mode, initial2]);
  const follow = useCallback13(
    (id) => {
      setStartError(null);
      setMode("job");
      job.resume(id);
    },
    [job]
  );
  const begin = useCallback13(
    async (text2, sent) => {
      const clean = cleanText(text2);
      if (clean.length < QUERY_MIN) {
        setFieldError("too_short");
        inputRef.current?.focus();
        return;
      }
      const params = sent ?? createParams(clean, options);
      lastParams.current = params;
      setFieldError(null);
      setStartError(null);
      setAiStartError(null);
      setSaveError(null);
      setCancelState("idle");
      setAsked(clean);
      setCounts({});
      setStartedAt(Date.now());
      job.reset();
      setMode("starting");
      const out = await callRpc("theme.create", params);
      if (out.kind === "ok") {
        const id = out.data?.job?.id;
        if (!id) {
          setStartError({ code: "internal", message: "RPC returned no job" });
          setMode("start-error");
          return;
        }
        const at = Date.now();
        setStartedAt(at);
        writePending({ jobId: id, query: clean, at, counts: {}, params });
        setMode("job");
        job.resume(id);
      } else if (out.kind === "unavailable") setMode("unavailable");
      else if (out.error.code === "llm_unavailable") {
        setAiStartError(out.error);
        setMode("no-model");
      } else if (out.error.code === "busy") setMode("busy");
      else if (out.error.code === "invalid") {
        setFieldError("invalid");
        focusField.current = true;
        setMode("form");
      } else {
        setStartError(out.error);
        setMode("start-error");
      }
    },
    [job, options]
  );
  const submit = () => void begin(draft);
  const retry5 = () => void begin(asked, lastParams.current ?? void 0);
  const rephrase = useCallback13(() => {
    job.reset();
    clearPending();
    setCancelState("idle");
    setDraft((d) => asked || d);
    focusField.current = true;
    setMode("form");
  }, [job, asked]);
  const cancel = useCallback13(async () => {
    const id = job.jobId;
    if (!id) return;
    setCancelState("pending");
    const outcome = await cancelJob2(id);
    if (outcome === "cancelled") rephrase();
    else setCancelState(outcome === "failed" ? "failed" : "idle");
  }, [job.jobId, rephrase]);
  useEffect31(() => {
    if (cancelledJob) rephrase();
  }, [cancelledJob, rephrase]);
  const followActive = useCallback13(async () => {
    try {
      const data = await restCall("GET /jobs", { query: { kind: "theme" } });
      const active = (data.items ?? []).find((j) => j.status === "queued" || j.status === "running");
      if (active) {
        follow(active.id);
        return;
      }
    } catch {
    }
    retry5();
  }, [follow, retry5]);
  const setEdit = (patch2) => setEdits((e) => e ? { ...e, ...patch2 } : e);
  const restore = useCallback13((videoId) => {
    setEdits((e) => e ? { ...e, removed: e.removed.filter((id) => id !== videoId) } : e);
  }, []);
  const drop = useCallback13(
    (videoId) => {
      if (!preview || edits?.removed.includes(videoId)) return;
      const title = preview.videos[videoId]?.title ?? videoId;
      setEdits((e) => e ? { ...e, removed: [...e.removed, videoId] } : e);
      host16.notify({ kind: "info", message: t("toast.removed", { title }), action: { label: t("toast.undo"), onClick: () => restore(videoId) } });
    },
    [preview, edits, t, restore]
  );
  const openInHome = useCallback13(
    (tabId) => {
      rememberHomeTab2(tabId);
      void invalidateRest(...CHANGED_BY_SAVE);
      openSection("home");
      onClose();
    },
    [onClose]
  );
  const problem = edits ? nameProblem2(edits.name) : null;
  const visibleCount = preview && edits ? preview.items.filter((i) => !edits.removed.includes(i.video_id)).length : 0;
  const alreadySaved = preview?.theme.status === "saved";
  const canSave = !!preview && !!edits && !problem && visibleCount > 0 && !saving && !alreadySaved;
  const save = useCallback13(async () => {
    if (!preview || !edits || !canSave) return;
    setSaving(true);
    setSaveError(null);
    const built = buildEdits({ preview, name: edits.name, createFolder: edits.createFolder, choices: edits.choices, inList, removed: edits.removed });
    const out = await callRpc("theme.save", { theme_id: preview.theme.id, edits: built });
    if (out.kind !== "ok") {
      setSaving(false);
      setSaveError(out.kind === "unavailable" ? { kind: "unavailable" } : { kind: "error", error: out.error });
      return;
    }
    const down = built.removed_video_ids;
    if (down?.length)
      restCall("POST /videos/state", { body: { video_ids: down, reaction: "down" } }).catch(
        (error) => host16.notify({ kind: "error", message: t("toast.down_failed", { error: errorText(tc2, toApiError(error)) }) })
      );
    const saved = out.data;
    const name = saved.tab?.name ?? cleanText(edits.name);
    clearPending();
    openInHome(saved.tab.id);
    const themeIdSaved = saved.theme_id;
    const changeId = saved.change_id;
    host16.notify({
      kind: "success",
      message: t("toast.saved", { name }),
      action: changeId != null ? {
        label: t("toast.undo"),
        onClick: () => {
          restCall("POST /changes/{id}/undo", { path: { id: changeId } }).then(
            () => {
              void invalidateRest(...CHANGED_BY_SAVE);
              host16.notify({
                kind: "success",
                message: t("toast.undone", { name }),
                action: { label: t("toast.reopen"), onClick: () => openDialog("theme", { themeId: themeIdSaved }) }
              });
            },
            (error) => host16.notify({ kind: "error", message: t("toast.undo_failed", { error: errorText(tc2, toApiError(error)) }) })
          );
        }
      } : void 0
    });
  }, [preview, edits, canSave, inList, openInHome, t, tc2]);
  const discard = () => {
    if (preview && preview.theme.status === "preview") rememberDismissed(preview.theme.id);
    clearPending();
    onClose();
  };
  const onKeyDown = (e) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && (phase === "preview" || phase === "saving")) {
      e.preventDefault();
      void save();
    }
  };
  const states = stepStates(tracking ? stageOf(job.progress) : null, phase === "error" ? "error" : "running");
  const details = stepDetails(states, liveCounts, tracking ? job.progress : null);
  const shownQuery = asked || (preview ? stripHints(preview.theme.query, t) : "");
  const now = useNowTicker(phase === "progress");
  const since = startedAt ?? (job.job ? job.job.created_at * 1e3 : null);
  const elapsed = phase === "progress" && since != null ? formatElapsed(now - since) : null;
  const unreachable = (route) => route ? tc2("provider_unavailable", { route }) : tc2("provider_unavailable_plain");
  const before2 = statusProblem2(ai);
  let body;
  let footer;
  const notNow = jsx47(Button27, { variant: "outline", size: "sm", "data-part": "theme-secondary", onClick: onClose, children: t("footer.not_now") });
  if (phase === "form") {
    body = jsx47(
      FormView,
      {
        t,
        draft,
        onDraft: (v) => {
          setDraft(v);
          if (fieldError) setFieldError(null);
        },
        options,
        onOptions: setOptions,
        fieldError,
        onSubmit: submit,
        inputRef,
        banner: (
          // only an explicit `available: false` warns; the request stays possible (the config may have changed just now)
          before2?.kind === "provider_unavailable" ? jsx47("div", { "data-part": "theme-ai-warning", children: jsx47(
            Banner,
            {
              tone: "warning",
              title: t("ai.provider_unavailable_title"),
              action: {
                label: t("ai.provider_unavailable_action"),
                onClick: () => {
                  host16.navigate(modelSettingsPath2());
                  onClose();
                }
              },
              children: unreachable(before2.route)
            }
          ) }) : before2 ? jsx47("div", { "data-part": "theme-ai-warning", children: jsx47(
            Banner,
            {
              tone: "warning",
              title: t("ai.no_model_title"),
              action: {
                label: t("ai.open_settings"),
                onClick: () => {
                  host16.navigate(SETTINGS_PATH);
                  onClose();
                }
              },
              children: t("ai.no_model_desc")
            }
          ) }) : null
        )
      }
    );
    footer = jsxs40(Fragment24, { children: [
      notNow,
      jsxs40(
        Button27,
        {
          size: "sm",
          variant: ai?.available === false ? "outline" : void 0,
          "data-part": "theme-primary",
          disabled: cleanText(draft).length < QUERY_MIN,
          onClick: submit,
          children: [
            jsx47(Codicon31, { name: "sparkle", size: 14 }),
            t("footer.start")
          ]
        }
      )
    ] });
  } else if (phase === "progress") {
    body = jsx47(
      ProgressView,
      {
        t,
        query: shownQuery,
        states,
        details,
        elapsed,
        banner: cancelState === "failed" ? jsx47("div", { "data-part": "theme-cancel-failed", children: jsx47(Banner, { tone: "warning", children: t("progress.cancel_failed") }) }) : null
      }
    );
    footer = jsxs40(Fragment24, { children: [
      jsx47(
        Button27,
        {
          variant: "outline",
          size: "sm",
          "data-part": "theme-secondary",
          loading: cancelState === "pending",
          disabled: cancelState === "pending" || !job.jobId,
          onClick: () => void cancel(),
          children: t("footer.cancel")
        }
      ),
      jsx47(Button27, { size: "sm", "data-part": "theme-background", disabled: cancelState === "pending", onClick: onClose, children: t("footer.background") })
    ] });
  } else if (phase === "no-model") {
    body = jsx47(
      EmptyView,
      {
        icon: "sparkle",
        title: t("no_model.title"),
        description: t("no_model.desc"),
        action: jsxs40(
          Button27,
          {
            size: "sm",
            "data-part": "theme-settings",
            onClick: () => {
              host16.navigate(SETTINGS_PATH);
              onClose();
            },
            children: [
              jsx47(Codicon31, { name: "settings-gear", size: 14 }),
              t("no_model.action")
            ]
          }
        )
      }
    );
    footer = notNow;
  } else if (phase === "provider-unavailable") {
    const route = aiFailure.problem?.kind === "provider_unavailable" ? aiFailure.problem.route : "";
    body = jsx47(
      EmptyView,
      {
        icon: "sparkle",
        title: t("provider_unavailable.title"),
        description: unreachable(route),
        action: jsxs40(Fragment24, { children: [
          jsx47(Button27, { variant: "outline", size: "sm", "data-part": "theme-retry", onClick: retry5, children: t("provider_unavailable.retry") }),
          jsxs40(
            Button27,
            {
              size: "sm",
              "data-part": "theme-settings",
              onClick: () => {
                host16.navigate(modelSettingsPath2());
                onClose();
              },
              children: [
                jsx47(Codicon31, { name: "settings-gear", size: 14 }),
                t("provider_unavailable.action")
              ]
            }
          )
        ] })
      }
    );
    footer = notNow;
  } else if (phase === "busy") {
    body = jsx47(
      EmptyView,
      {
        icon: "watch",
        title: t("busy.title"),
        description: t("busy.desc"),
        action: jsxs40(Fragment24, { children: [
          jsx47(Button27, { variant: "outline", size: "sm", onClick: retry5, children: t("busy.retry") }),
          jsx47(Button27, { size: "sm", onClick: () => void followActive(), children: t("busy.follow") })
        ] })
      }
    );
    footer = notNow;
  } else if (phase === "unavailable") {
    body = jsx47(RpcUnavailableNotice, {});
    footer = notNow;
  } else if (phase === "expired") {
    body = jsx47(EmptyView, { icon: "history", title: t("error.expired_title"), description: t("error.expired") });
    footer = jsxs40(Fragment24, { children: [
      notNow,
      jsx47(Button27, { size: "sm", "data-part": "theme-primary", onClick: rephrase, children: t("footer.new_theme") })
    ] });
  } else if (phase === "error") {
    if (mode === "theme") {
      body = jsx47(ErrorView, { error: themeQ.error, title: t("error.load_title"), onRetry: () => void themeQ.refetch?.() });
      footer = notNow;
    } else {
      const error = startError ?? (mode === "no-model" ? aiStartError : null) ?? jobError2 ?? { code: "internal", message: "invalid job result" };
      const aiOther = aiFailure.problem?.kind === "other" ? error.message : void 0;
      body = jsxs40(Stack, { gap: 5, children: [
        mode === "job" ? jsx47(ProgressSteps, { t, states, details }) : null,
        jsx47(ErrorView, { error, title: t("error.title"), description: aiOther, onRetry: retry5, compact: mode === "job" })
      ] });
      footer = jsx47(Button27, { variant: "outline", size: "sm", "data-part": "theme-secondary", onClick: rephrase, children: t("footer.rephrase") });
    }
  } else if (phase === "loading") {
    body = jsx47(PreviewSkeleton, { t });
    footer = jsxs40(Fragment24, { children: [
      notNow,
      jsxs40(Button27, { size: "sm", "data-part": "theme-primary", disabled: true, children: [
        jsx47(Codicon31, { name: "save", size: 14 }),
        t("footer.save")
      ] })
    ] });
  } else if (preview && edits) {
    const partial = !alreadySaved && !!preview.theme.error && preview.items.length > 0;
    let banner = null;
    if (saveError) {
      const msg = saveError.kind === "unavailable" ? tc2(MESSAGE_KEYS.openDesktopBackend) : saveError.error.code === "conflict" ? t("error.conflict") : errorText(tc2, saveError.error);
      banner = jsx47(Banner, { tone: "error", title: t("error.save_title"), children: msg });
    } else if (alreadySaved) {
      banner = jsx47(Banner, { tone: "info", title: t("preview.saved_title"), children: t("preview.saved") });
    } else if (partial) {
      banner = jsxs40(Banner, { tone: "warning", title: t("preview.partial_title"), children: [
        t("preview.partial"),
        " ",
        jsx47("span", { className: cx("t-label"), children: preview.theme.error })
      ] });
    } else if (recovered) {
      banner = jsx47("div", { "data-part": "theme-recovered", children: jsx47(Banner, { tone: "info", title: t("preview.recovered_title"), children: t("preview.recovered") }) });
    }
    const allRemoved = preview.items.length > 0 && visibleCount === 0;
    const empty = allRemoved ? jsx47(
      EmptyView,
      {
        compact: true,
        icon: "thumbsdown",
        title: t("preview.all_removed_title"),
        description: t("preview.all_removed"),
        action: jsx47(Button27, { variant: "outline", size: "sm", onClick: () => edits.removed.forEach(restore), children: t("empty.restore") })
      }
    ) : jsx47(
      EmptyView,
      {
        compact: true,
        icon: "search",
        title: t("empty.title", { query: stripHints(preview.theme.query, t) }),
        description: preview.theme.error ? `${preview.theme.error} ${t("empty.desc")}` : t("empty.desc"),
        action: jsx47(Button27, { variant: "outline", size: "sm", onClick: rephrase, children: t("footer.rephrase") })
      }
    );
    body = jsx47(
      PreviewBody,
      {
        t,
        preview,
        about: shownQuery,
        name: edits.name,
        onName: (v) => setEdit({ name: v }),
        problem: alreadySaved ? null : problem,
        createFolder: edits.createFolder,
        onCreateFolder: (v) => setEdit({ createFolder: v }),
        choices: edits.choices,
        onChoice: (id, c) => setEdits((e) => e ? { ...e, choices: { ...e.choices, [id]: c } } : e),
        onChoiceAll: (c) => setEdits((e) => e ? { ...e, choices: Object.fromEntries(preview.seeds.map((s) => [s.channel_id, c])) } : e),
        inList,
        thumbs,
        removed: edits.removed,
        onDown: drop,
        banner,
        empty,
        disabled: saving,
        readOnly: alreadySaved
      }
    );
    footer = alreadySaved ? jsxs40(Fragment24, { children: [
      jsx47(Button27, { variant: "outline", size: "sm", "data-part": "theme-secondary", onClick: rephrase, children: t("footer.new_theme") }),
      jsxs40(Button27, { size: "sm", "data-part": "theme-primary", onClick: () => preview.theme.tab_id && openInHome(preview.theme.tab_id), children: [
        jsx47(Codicon31, { name: "home", size: 14 }),
        t("footer.open_home")
      ] })
    ] }) : jsxs40(Fragment24, { children: [
      jsx47(Button27, { variant: "outline", size: "sm", "data-part": "theme-secondary", disabled: saving, onClick: discard, children: t("footer.discard") }),
      jsxs40(Button27, { size: "sm", "data-part": "theme-primary", title: t("footer.save_shortcut"), loading: saving, disabled: !canSave, onClick: () => void save(), children: [
        jsx47(Codicon31, { name: "save", size: 14 }),
        edits.createFolder ? t("footer.save_folder") : t("footer.save")
      ] })
    ] });
  } else {
    body = jsx47(PreviewSkeleton, { t });
    footer = notNow;
  }
  return (
    // theme already saved: the preview is read-only and "nothing is saved until you confirm" no longer applies
    jsx47(DialogFrame, { title: t("title"), description: alreadySaved ? void 0 : t("description"), onClose, footer, size: "lg", children: jsx47("div", { "data-part": "theme", "data-phase": phase, onKeyDown, children: body }) })
  );
}

// desktop-src/lib/shell.tsx
import { useEffect as useEffect32, useRef as useRef28 } from "react";
import { jsx as jsx48 } from "react/jsx-runtime";
var DEFAULT_CONFIG = { mascotLines: () => [] };
var config = DEFAULT_CONFIG;
onShellReset(() => {
  config = DEFAULT_CONFIG;
});
function configureShell(next) {
  config = { ...config, ...next };
}
var STATUS_EVENTS = ["refresh.done", "queue.changed"];
function useStatusPoller() {
  const q = useStatus({ poll: true });
  const data = q.data;
  const prev = useRef28(null);
  useEffect32(() => {
    if (!data) return;
    $status.set(data);
    noteStatus(data);
    let lines = [];
    try {
      lines = config.mascotLines(prev.current, data);
    } catch {
      lines = [];
    }
    for (const line of lines) if (line.text.trim()) sayToPet(line);
    prev.current = data;
  }, [data]);
  useTubeEvents(STATUS_EVENTS, () => {
    void invalidateRest("GET /status");
  });
}
function useExtrasSync() {
  const q = useRest("GET /extras", {}, { refetchInterval: EXTRAS_REFRESH_MS });
  useEffect32(() => {
    if (q.data) setExtras(q.data);
  }, [q.data]);
  useEffect32(
    () => onRawEvent(pluginEventType("settings.changed"), () => {
      void invalidateRest("GET /extras");
    }),
    []
  );
}
function useScopeRefresh() {
  const scope = useRestScope();
  const last = useRef28(scope);
  useEffect32(() => {
    if (last.current === scope) return;
    last.current = scope;
    $status.set(null);
    noteStatus(null);
    void invalidateRest();
  }, [scope]);
}
function ShellLeader() {
  useStatusPoller();
  useExtrasSync();
  useScopeRefresh();
  return jsx48(DialogHost, {});
}
function ShellHost() {
  const leader = useLeader("shell-host");
  return leader ? jsx48(ShellLeader, {}) : null;
}

// desktop-src/pages/cleanup/index.tsx
import { Button as Button29, Codicon as Codicon33, host as host18 } from "@hermes/plugin-sdk";
import { useCallback as useCallback15, useEffect as useEffect35, useId as useId7, useMemo as useMemo7, useRef as useRef30, useState as useState32 } from "react";

// desktop-src/lib/ext-notice.ts
function pickExtNotice({ status, neverPaired, needed }) {
  if (!status || neverPaired === null) return null;
  if (neverPaired) return "ext_not_paired";
  if (status.devices_online === 0 && needed) return "ext_disconnected";
  return null;
}
function useNeverPaired(enabled = true) {
  const devices = useRest("GET /devices", {}, { enabled });
  if (!enabled || devices.isError || !devices.data) return null;
  return devices.data.items.length === 0;
}

// desktop-src/pages/cleanup/actions.ts
import { host as host17 } from "@hermes/plugin-sdk";
import { useCallback as useCallback14, useEffect as useEffect34, useRef as useRef29, useState as useState31 } from "react";

// desktop-src/pages/cleanup/live.ts
import { useEffect as useEffect33 } from "react";

// desktop-src/pages/cleanup/model.ts
var GROUPS = ["stale", "ignored", "off_profile", "manual"];
var RULE_GROUPS = ["stale", "ignored", "off_profile"];
var SAID_BY_REASON = {
  stale: ["last_video", "per_week"],
  ignored: ["watched", "per_week"],
  off_profile: [],
  manual: []
};
function trimReason(why) {
  return why.trim().replace(/\s*[.。]+$/u, "").trim();
}
var EX_RETENTION_DAYS = 30;
var UNDO_MS2 = 7e3;
var QUEUE_POLL_MS = JOB_POLL_MS;
var QUEUE_IDLE_POLL_MS = 3e4;
var QUEUE_HIDDEN_POLL_MS = 1e4;
var TIMEOUT_REREAD_MS = 3e3;
var QUEUE_REASON_CODES = [
  "not_subscribed",
  "already_subscribed",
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
];
function failureReason(error) {
  const value = error?.trim() ?? "";
  if (!value) return { kind: "unknown" };
  if (QUEUE_REASON_CODES.includes(value)) return { kind: "code", code: value };
  if (/^[a-z0-9_]+$/.test(value)) return { kind: "unknown" };
  return { kind: "text", text: value };
}
var QUEUE_RECENT_S = 24 * 3600;
var QUEUE_STATUSES = "approved,running,done,failed";
var LOCAL_PREFIX = "local:";
function isActive2(item) {
  return item.status === "approved" || item.status === "running";
}
function plural5(t, key, count2, fmt, vars2 = {}) {
  return t(`${key}_${count2 === 1 ? "one" : "other"}`, { ...vars2, count: fmt(count2) });
}
function localItem(channelId, action, nowS) {
  return {
    id: `${LOCAL_PREFIX}${action}:${channelId}`,
    channel_id: channelId,
    action,
    status: "approved",
    approved_at: nowS,
    approved_via: "desktop_rpc",
    created_at: nowS,
    updated_at: nowS,
    reason: null,
    error: null,
    device_id: null
  };
}
function mergeQueue(server, local, hidden, nowS) {
  const byId = /* @__PURE__ */ new Map();
  for (const it of server ?? []) byId.set(it.id, it);
  for (const it of local) {
    if (byId.has(it.id)) continue;
    if (it.id.startsWith(LOCAL_PREFIX) && [...byId.values()].some((s) => s.channel_id === it.channel_id && s.action === it.action && isActive2(s))) continue;
    byId.set(it.id, it);
  }
  return [...byId.values()].filter((it) => !hidden.has(it.id) && it.status !== "undone" && (isActive2(it) || nowS - it.updated_at <= QUEUE_RECENT_S)).sort((a, b) => a.created_at - b.created_at || a.id.localeCompare(b.id));
}
function activeChannels(queue, action) {
  return new Set(queue.filter((it) => it.action === action && isActive2(it)).map((it) => it.channel_id));
}
function groupCandidates(candidates, hiddenChannels) {
  const out = { stale: [], ignored: [], off_profile: [], manual: [] };
  const seen2 = /* @__PURE__ */ new Set();
  for (const c of candidates) {
    if (c.status !== "pending" || hiddenChannels.has(c.channel_id) || seen2.has(c.channel_id)) continue;
    seen2.add(c.channel_id);
    out[c.group]?.push(c);
  }
  return out;
}
function lacksWatchHistory(rows) {
  return !!rows && rows.length > 0 && rows.every((r) => r.watched_90d === null);
}
var NOT_HERE3 = /\b404\b|not found|expected json|got html|plugin.*(disabled|not (installed|loaded|enabled))/i;
function isPluginUnavailable(error) {
  if (!error) return false;
  if (error instanceof TubeApiError) return error.code === "plugin_disabled" || error.transport && NOT_HERE3.test(error.message);
  return toApiError(error).code === "plugin_disabled";
}
function pickBanner({
  scanPhase,
  status,
  statusFailed,
  needsExtension,
  noModel,
  providerUnavailable,
  pluginUnavailable,
  neverPaired = null,
  subscribed = null
}) {
  if (scanPhase === "error") return "scan_failed";
  if (scanPhase === "unavailable") return "scan_unavailable";
  if (scanPhase === "scanning") return "scanning";
  if (pluginUnavailable) return null;
  if (statusFailed && !status) return "server_down";
  if (status && needsExtension && !status.ext_endpoint_up) return "ext_endpoint_down";
  const ext = pickExtNotice({ status, neverPaired, needed: needsExtension || subscribed != null && subscribed > 0 });
  if (ext) return ext;
  if (noModel) return providerUnavailable ? "provider_unavailable" : "no_model";
  return null;
}
var ROUTE_PART_CHARS3 = 80;
function routePart3(value) {
  if (typeof value !== "string") return "";
  let text2 = value.replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, " ").trim();
  if (/^([/~\\]|[A-Za-z]:[\\/])/.test(text2)) text2 = text2.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? "";
  return text2.length <= ROUTE_PART_CHARS3 ? text2 : `${text2.slice(0, ROUTE_PART_CHARS3 - 1)}…`;
}
function unreachableRoute(status) {
  if (!status || status.available !== false || status.reason !== "provider_unavailable") return null;
  return [routePart3(status.provider), routePart3(status.model)].filter(Boolean).join(" · ");
}
function modelSettingsPath3() {
  return `/settings?tab=config:model&aux=${encodeURIComponent(`${PLUGIN_ID.replace(/-/g, "_")}_curator`)}`;
}
function expiresAt(row) {
  const v = row.expires_at;
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

// desktop-src/pages/cleanup/live.ts
var later = (fn, ms) => maybePluginContext()?.setTimeout(fn, ms);
var every = (fn, ms) => maybePluginContext()?.setInterval(fn, ms);
function documentHidden() {
  return typeof document !== "undefined" && document.visibilityState === "hidden";
}
function useQueueCatchUp(active) {
  useEffect33(() => {
    if (typeof document === "undefined") return void 0;
    return maybePluginContext()?.addEventListener(document, "visibilitychange", () => {
      if (!documentHidden()) void invalidateRest("GET /queue", "GET /status");
    });
  }, []);
  useEffect33(() => {
    if (!active) return void 0;
    return every(() => {
      if (documentHidden()) void invalidateRest("GET /queue");
    }, QUEUE_HIDDEN_POLL_MS);
  }, [active]);
}

// desktop-src/pages/cleanup/actions.ts
function undoErrorText(tc2, error) {
  if (error.code === "undo_refused" && error.reason === MESSAGE_KEYS.alreadyExecuted) return tc2(MESSAGE_KEYS.alreadyExecuted);
  return errorText(tc2, error);
}
var without = (set, ids) => {
  const next = new Set(set);
  for (const id of ids) next.delete(id);
  return next;
};
var withAll = (set, ids) => {
  const next = new Set(set);
  for (const id of ids) next.add(id);
  return next;
};
function useQueueActions(t, tc2, fmt) {
  const [local, setLocal] = useState31([]);
  const [hidden, setHidden] = useState31(/* @__PURE__ */ new Set());
  const refresh2 = () => void invalidateRest("GET /queue", "GET /cleanup", "GET /status", "GET /channels");
  const lateRead = useRef29(void 0);
  const cancelLateRead = () => {
    lateRead.current?.();
    lateRead.current = void 0;
  };
  useEffect34(() => cancelLateRead, []);
  const refreshAfterTimeout = () => {
    refresh2();
    cancelLateRead();
    lateRead.current = later(() => {
      lateRead.current = void 0;
      refresh2();
    }, TIMEOUT_REREAD_MS);
  };
  const undo = useCallback14(
    (ids) => {
      const real = ids.filter((id) => !id.startsWith("local:"));
      if (!real.length) return;
      setHidden((h) => withAll(h, real));
      restCall("POST /queue/undo", { body: { ids: [...real] } }).then(
        (r) => {
          setLocal((l) => l.filter((it) => !real.includes(it.id)));
          refresh2();
          const n = r.items?.length || real.length;
          host17.notify({ kind: "success", message: t(`toast.undone_${n === 1 ? "one" : "other"}`, { count: fmt(n) }) });
        },
        (error) => {
          setHidden((h) => without(h, real));
          void invalidateRest("GET /queue");
          host17.notify({ kind: "error", message: t("toast.undo_failed", { error: undoErrorText(tc2, toApiError(error)) }) });
        }
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, tc2, fmt]
  );
  const request = useCallback14(
    async (action, channelIds, toast) => {
      const nowS = Math.floor(Date.now() / 1e3);
      const placeholders = channelIds.map((id) => localItem(id, action, nowS));
      const ids = new Set(placeholders.map((p) => p.id));
      setLocal((l) => [...l.filter((it) => !ids.has(it.id)), ...placeholders]);
      const params = { channel_ids: [...channelIds] };
      const out = action === "unsubscribe" ? await callRpc("cleanup.approve", params) : await callRpc("cleanup.resubscribe", params);
      if (out.kind !== "ok") {
        setLocal((l) => l.filter((it) => !ids.has(it.id)));
        if (out.kind === "error" && out.error.code === "timeout") {
          refreshAfterTimeout();
          return { kind: "timeout" };
        }
        return out.kind === "error" ? { kind: "error", error: out.error } : { kind: "unavailable" };
      }
      const items = Array.isArray(out.data?.items) ? out.data.items : [];
      setLocal((l) => [...l.filter((it) => !ids.has(it.id)), ...items]);
      refresh2();
      host17.notify({
        kind: "success",
        message: toast(items),
        durationMs: UNDO_MS2,
        action: { label: t("toast.undo"), onClick: () => undo(items.filter((it) => it.status === "approved").map((it) => it.id)) }
      });
      return { kind: "ok", items };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, undo]
  );
  return { local, hidden, request, undo };
}
function useKeep(t, tc2) {
  const [kept, setKept] = useState31(/* @__PURE__ */ new Set());
  const pending2 = useRef29(/* @__PURE__ */ new Map());
  const mounted = useRef29(true);
  const release = (channelId) => {
    if (mounted.current) setKept((k) => without(k, [channelId]));
  };
  const commit = useCallback14(
    (channelId) => {
      const entry = pending2.current.get(channelId);
      if (!entry) return;
      pending2.current.delete(channelId);
      entry.stop?.();
      restCall("POST /cleanup/dismiss", { body: { ids: entry.candidateIds } }).then(
        // stays hidden until the new list arrives (no flicker back)
        () => invalidateRest("GET /cleanup").finally(() => release(channelId)),
        (error) => {
          release(channelId);
          host17.notify({ kind: "error", message: t("toast.keep_failed", { error: errorText(tc2, toApiError(error)) }) });
        }
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, tc2]
  );
  const keep = useCallback14(
    (channelId, candidateIds, name) => {
      if (pending2.current.has(channelId) || !candidateIds.length) return;
      setKept((k) => withAll(k, [channelId]));
      pending2.current.set(channelId, { stop: later(() => commit(channelId), UNDO_MS2), candidateIds });
      host17.notify({
        kind: "success",
        message: t("toast.kept", { name }),
        durationMs: UNDO_MS2,
        action: {
          label: t("toast.undo"),
          onClick: () => {
            const entry = pending2.current.get(channelId);
            if (!entry) return;
            entry.stop?.();
            pending2.current.delete(channelId);
            release(channelId);
          }
        }
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, commit]
  );
  const commitRef = useRef29(commit);
  commitRef.current = commit;
  useEffect34(() => {
    mounted.current = true;
    const map = pending2.current;
    return () => {
      mounted.current = false;
      for (const id of [...map.keys()]) commitRef.current(id);
    };
  }, []);
  return { kept, keep };
}

// desktop-src/pages/cleanup/parts.tsx
import { Button as Button28, Checkbox as Checkbox4, Codicon as Codicon32 } from "@hermes/plugin-sdk";
import { Fragment as Fragment25, jsx as jsx49, jsxs as jsxs41 } from "react/jsx-runtime";
function formatDate(tsSeconds, locale) {
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(tsSeconds * 1e3));
  } catch {
    return new Date(tsSeconds * 1e3).toISOString().slice(0, 10);
  }
}
function formatDecimal(value, locale) {
  try {
    return new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value);
  } catch {
    return String(Math.round(value * 10) / 10);
  }
}
function RowList({ label, children }) {
  return jsx49("div", { role: "list", "aria-label": label, className: cx("sgroup"), "data-part": "cleanup-list", children });
}
function InfoRow({ icon, text: text2, action }) {
  return jsxs41("div", { role: "listitem", className: cx("srow"), "data-part": "cleanup-info", children: [
    jsx49(Codicon32, { name: icon, size: 14, className: cx("srow-arrow") }),
    jsx49("div", { className: cx("srow-main"), children: jsx49("div", { className: cx("srow-reason t-label"), children: text2 }) }),
    jsx49("div", { className: cx("srow-actions"), children: action })
  ] });
}
function CandidateRow({ candidate, channel, facts, selected, onSelect, onKeep, now }) {
  const t = useT("cleanup");
  const locale = useLocale();
  const said = SAID_BY_REASON[candidate.group] ?? [];
  const fact = {
    watched: facts && facts.watched_90d != null ? t("row.watched", { count: formatDecimal(facts.watched_90d, locale) }) : null,
    last_video: channel.last_video_at ? t("row.last_video", { when: formatRelative(channel.last_video_at, now, locale) }) : t("row.no_videos"),
    per_week: channel.videos_per_week ? t("row.per_week", { count: formatDecimal(channel.videos_per_week, locale) }) : null
  };
  const order = ["watched", "last_video", "per_week"];
  const why = trimReason(candidate.why ?? "");
  const numbers = order.filter((f) => !said.includes(f)).map((f) => fact[f]).filter(Boolean).join(" · ");
  const reason = [why, numbers].filter(Boolean).join(" · ");
  return jsxs41(
    "div",
    {
      role: "listitem",
      className: cx("srow"),
      "data-part": "cleanup-row",
      "data-selectable": "true",
      "data-channel": channel.id,
      "data-group": candidate.group,
      "data-selected": selected ? "true" : void 0,
      children: [
        jsx49("span", { className: cx("srow-lead"), children: jsx49(Checkbox4, { checked: selected, onCheckedChange: (v) => onSelect(v === true), "aria-label": t("row.select", { name: channel.title }) }) }),
        jsx49("span", { className: cx("srow-lead"), children: jsx49(ChannelAvatar, { title: channel.title, thumb: channel.thumb, size: 28 }) }),
        jsxs41("div", { className: cx("srow-main"), children: [
          jsx49("div", { className: cx("srow-line t-body"), "data-part": "row-title", children: jsx49("span", { className: cx("srow-subject"), children: channel.title }) }),
          jsxs41("div", { className: cx("srow-reason srow-reason-wrap t-label"), "data-part": "row-reason", title: reason, children: [
            why ? jsx49("span", { "data-part": "row-why", children: why }) : null,
            why && numbers ? " · " : null,
            numbers
          ] })
        ] }),
        jsx49("div", { className: cx("srow-actions"), children: jsx49(Button28, { variant: "ghost", size: "xs", "data-part": "row-keep", "aria-label": t("row.keep_label", { name: channel.title }), onClick: onKeep, children: t("row.keep") }) })
      ]
    }
  );
}
function groupRule(t, group2) {
  return t(`groups.${group2}.rule`);
}
function GroupSection({ group: group2, items, channels, facts, selected, needsHistory, extensionPaired, onSelect, onKeep, onConnect, now }) {
  const t = useT("cleanup");
  const title = t(`groups.${group2}.title`);
  const visible = items.filter((c) => channels[c.channel_id]);
  const ids = visible.map((c) => c.channel_id);
  const all = ids.length > 0 && ids.every((id) => selected.has(id));
  let body;
  if (visible.length) {
    body = visible.map((c) => {
      const ch = channels[c.channel_id];
      if (!ch) return null;
      return jsx49(
        CandidateRow,
        {
          candidate: c,
          channel: ch,
          facts: facts.get(c.channel_id),
          selected: selected.has(c.channel_id),
          onSelect: (v) => onSelect([c.channel_id], v),
          onKeep: () => onKeep(c, ch),
          now
        },
        c.id
      );
    });
  } else if (group2 === "ignored" && needsHistory) {
    body = extensionPaired ? jsx49(InfoRow, { icon: "history", text: t("groups.ignored.needs_history_paired") }) : jsx49(
      InfoRow,
      {
        icon: "history",
        text: t("groups.ignored.needs_history"),
        action: jsx49(Button28, { variant: "ghost", size: "xs", onClick: onConnect, children: t("actions.connect") })
      }
    );
  } else {
    return null;
  }
  return jsx49("div", { "data-part": "cleanup-group", "data-group": group2, children: jsx49(
    Section,
    {
      title,
      count: visible.length,
      description: groupRule(t, group2),
      actions: ids.length ? jsx49(Button28, { variant: "ghost", size: "xs", "data-part": "group-select", "aria-pressed": all, onClick: () => onSelect(ids, !all), children: all ? t("groups.clear") : t("groups.select_all", { count: ids.length }) }) : null,
      children: jsx49(RowList, { label: t("groups.label", { group: title }), children: body })
    }
  ) });
}
function GroupsSkeleton({ label }) {
  const t = useT("cleanup");
  return jsx49(Fragment25, { children: RULE_GROUPS.map((g, i) => jsx49("div", { "data-part": "cleanup-group", "data-group": g, "data-skeleton": true, "aria-busy": "true", "aria-label": label, children: jsx49(Section, { title: t(`groups.${g}.title`), description: groupRule(t, g), children: jsx49(RowList, { label: t(`groups.${g}.title`), children: Array.from({ length: 3 - i % 2 }, (_, k) => jsx49(SuggestionRowSkeleton, { selectable: true }, k)) }) }) }, g)) });
}
var STEP_STATUS = { approved: "waiting", running: "running", done: "done", failed: "failed", undone: "waiting" };
var DONE_NOTES = ["not_subscribed", "already_subscribed"];
var doneNote = (error) => {
  const note = error?.trim();
  return DONE_NOTES.includes(note ?? "") ? note : null;
};
function QueueSection({ items, channelName, offline, onUndo, now }) {
  const t = useT("cleanup");
  const locale = useLocale();
  const fmt = (n) => new Intl.NumberFormat(locale).format(n);
  const undoable = items.filter((it) => it.status === "approved" && !it.id.startsWith("local:"));
  const pending2 = items.filter(isActive2).length;
  const steps = items.map((it) => {
    const name = channelName(it.channel_id);
    let text2;
    if (it.status === "approved") text2 = offline ? t("queue.status.approved_offline") : t("queue.status.approved");
    else if (it.status === "running") text2 = t("queue.status.running");
    else if (it.status === "done") {
      text2 = t("queue.status.done", { when: formatRelative(it.updated_at, now, locale) });
      const note = doneNote(it.error);
      if (note) text2 = `${text2} · ${t(`queue.note.${note}`)}`;
    } else {
      const why = failureReason(it.error);
      text2 = why.kind === "code" ? t("queue.status.failed", { reason: t(`queue.reason.${why.code}`) }) : why.kind === "text" ? t("queue.status.failed", { reason: why.text }) : t("queue.status.failed_unknown");
    }
    const canUndo2 = it.status === "approved" && !it.id.startsWith("local:");
    return {
      id: it.id,
      label: name,
      status: STEP_STATUS[it.status],
      detail: jsxs41(Fragment25, { children: [
        t(`queue.action.${it.action}`),
        " · ",
        text2,
        canUndo2 ? jsxs41(Fragment25, { children: [
          " ",
          jsx49(Button28, { variant: "ghost", size: "xs", "data-part": "queue-undo", "aria-label": t("queue.undo_label", { name }), onClick: () => onUndo([it.id]), children: t("queue.undo") })
        ] }) : null
      ] })
    };
  });
  return jsx49("div", { "data-part": "cleanup-queue", children: jsx49(
    Section,
    {
      title: t("queue.title"),
      count: pending2 || null,
      description: t("queue.description"),
      actions: undoable.length > 1 ? jsxs41(Button28, { variant: "ghost", size: "xs", "data-part": "queue-undo-all", onClick: () => onUndo(undoable.map((it) => it.id)), children: [
        jsx49(Codicon32, { name: "discard", size: 13 }),
        plural5(t, "queue.undo_all", undoable.length, fmt)
      ] }) : null,
      children: jsx49(StepProgress, { steps, label: t("queue.label") })
    }
  ) });
}
function ExSection({ rows, error, queued, onResubscribe, onRetry, now, days = EX_RETENTION_DAYS }) {
  const t = useT("cleanup");
  const locale = useLocale();
  let body;
  if (rows) {
    body = rows.length ? jsx49(RowList, { label: t("ex.label"), children: rows.map((r) => {
      const ch = r.channel;
      const until = expiresAt(r);
      const meta = [
        ch.unsubscribed_at ? t("ex.cancelled", { when: formatRelative(ch.unsubscribed_at, now, locale) }) : null,
        until ? t("ex.until", { date: formatDate(until, locale) }) : null
      ].filter(Boolean);
      const inQueue = queued.has(ch.id);
      return jsxs41("div", { role: "listitem", className: cx("srow"), "data-part": "ex-row", "data-selectable": "true", "data-channel": ch.id, children: [
        jsx49("span", { className: cx("srow-lead") }),
        jsx49("span", { className: cx("srow-lead"), children: jsx49(ChannelAvatar, { title: ch.title, thumb: ch.thumb, size: 28 }) }),
        jsxs41("div", { className: cx("srow-main"), children: [
          jsx49("div", { className: cx("srow-line t-body"), "data-part": "row-title", children: jsx49("span", { className: cx("srow-subject"), children: ch.title }) }),
          jsx49("div", { className: cx("srow-reason srow-reason-wrap t-label"), "data-part": "row-reason", children: meta.join(" · ") || ch.handle || " " })
        ] }),
        jsx49("div", { className: cx("srow-actions"), children: inQueue ? jsxs41("span", { className: cx("srow-status t-label"), "data-part": "ex-queued", children: [
          jsx49(Codicon32, { name: "clock", size: 12 }),
          t("ex.queued")
        ] }) : jsx49(Button28, { variant: "outline", size: "xs", "data-part": "ex-resubscribe", "aria-label": t("ex.resubscribe_label", { name: ch.title }), onClick: () => onResubscribe(ch), children: t("ex.resubscribe") }) })
      ] }, ch.id);
    }) }) : jsx49(RowList, { label: t("ex.label"), children: jsx49(InfoRow, { icon: "history", text: t("ex.empty", { days }) }) });
  } else if (error) {
    body = jsx49(ErrorView, { compact: true, title: t("ex.error"), error, onRetry });
  } else {
    body = jsxs41(RowList, { label: t("ex.label"), children: [
      jsx49(SuggestionRowSkeleton, { selectable: true }),
      jsx49(SuggestionRowSkeleton, { selectable: true })
    ] });
  }
  return jsx49("div", { "data-part": "cleanup-ex", children: jsx49(Section, { title: t("ex.title"), count: rows ? rows.length : null, description: t("ex.description", { days }), children: body }) });
}
var CRITERIA = [
  ["stale", "history"],
  ["ignored", "eye-closed"],
  ["off_profile", "compass"]
];
function NeverScanned({ onScan, children }) {
  const t = useT("cleanup");
  return jsxs41("div", { className: cx("state"), "data-part": "empty", "data-kind": "never", children: [
    jsx49(Hero, { icon: "search", title: t("empty.never_title"), description: t("empty.never_desc") }),
    jsx49("div", { role: "list", "aria-label": t("empty.criteria.label"), className: cx("stack"), "data-gap": "2", "data-align": "start", "data-part": "cleanup-criteria", children: CRITERIA.map(([group2, icon]) => jsxs41("div", { role: "listitem", className: cx("stack t-body"), "data-direction": "row", "data-gap": "2", "data-align": "start", children: [
      jsx49(Codicon32, { name: icon, size: 16 }),
      jsx49("span", { children: t(`empty.criteria.${group2}`) })
    ] }, group2)) }),
    jsxs41(Button28, { size: "sm", onClick: onScan, children: [
      jsx49(Codicon32, { name: "search", size: 14 }),
      t("actions.scan_first")
    ] }),
    children
  ] });
}

// desktop-src/pages/cleanup/index.tsx
import { Fragment as Fragment26, jsx as jsx50, jsxs as jsxs42 } from "react/jsx-runtime";
var CLOCK_MS = 3e4;
var PREVIEW_NAMES = 6;
var APPROVAL_LIST_MAX_PX = 232;
function useNow(ms) {
  const [now, setNow] = useState32(() => Date.now());
  useEffect35(() => every(() => setNow(Date.now()), ms), [ms]);
  return now;
}
function CleanupPage() {
  return jsx50(CleanupView, {});
}
function CleanupView({ initialSelected, initialReview, scanJobId, initialShowAll } = {}) {
  const t = useT("cleanup");
  const tc2 = useT();
  const locale = useLocale();
  const fmt = useFormatCount();
  const now = useNow(CLOCK_MS);
  const nowS = Math.floor(now / 1e3);
  const cleanupQ = useRest("GET /cleanup", {});
  const statusQ = useStatus();
  const status = statusQ.data;
  const neverPaired = useNeverPaired();
  const queueQ = useRest(
    "GET /queue",
    { query: { status: QUEUE_STATUSES, limit: 200 } },
    { refetchInterval: (data) => data && data.pending > 0 ? QUEUE_POLL_MS : QUEUE_IDLE_POLL_MS }
  );
  const exQ = useRest("GET /channels", { query: { relation: "ex", limit: 500 } });
  const historyQ = useRest("GET /channels", { query: { relation: "subscribed", limit: 1 } });
  const scanData = cleanupQ.data?.scan ?? null;
  const days = cleanupQ.data?.ex_retention_days ?? EX_RETENTION_DAYS;
  const aiStatus = useAiStatus(!!scanData && scanData.model == null);
  const candidateIds = useMemo7(() => [...new Set((scanData?.candidates ?? []).map((c) => c.channel_id))].sort(), [scanData]);
  const factsQ = useRest("GET /channels", { query: { ids: candidateIds.join(","), limit: Math.max(1, candidateIds.length) } }, { enabled: candidateIds.length > 0 });
  const facts = useMemo7(() => new Map((factsQ.data?.items ?? []).map((r) => [r.channel.id, r])), [factsQ.data]);
  useTubeEvents(["queue.changed", "cleanup.scanned"], (name) => {
    if (name === "queue.changed") void invalidateRest("GET /queue", "GET /status");
    else void invalidateRest("GET /cleanup");
  });
  const scan = useRpcJob("cleanup.scan", scanJobId ?? null);
  const startScan = useCallback15(() => void scan.start({}), [scan]);
  useEffect35(() => {
    if (scan.phase !== "done") return;
    void invalidateRest("GET /cleanup", "GET /channels").finally(() => scan.reset());
  }, [scan.phase]);
  const scanning = scan.phase === "starting" || scan.phase === "running" || scan.phase === "done";
  const queueActions = useQueueActions(t, tc2, fmt);
  const { kept, keep } = useKeep(t, tc2);
  const queue = useMemo7(
    () => mergeQueue(queueQ.data?.items, queueActions.local, queueActions.hidden, nowS),
    [queueQ.data, queueActions.local, queueActions.hidden, nowS]
  );
  const unsubscribing = useMemo7(() => activeChannels(queue, "unsubscribe"), [queue]);
  const resubscribing = useMemo7(() => activeChannels(queue, "resubscribe"), [queue]);
  useQueueCatchUp((queueQ.data?.items ?? []).some(isActive2) || (queueQ.data?.pending ?? 0) > 0);
  const doneSeen = useRef30(null);
  useEffect35(() => {
    const done = new Set((queueQ.data?.items ?? []).filter((it) => it.status === "done" || it.status === "failed").map((it) => it.id));
    const before2 = doneSeen.current;
    doneSeen.current = done;
    if (before2 && [...done].some((id) => !before2.has(id))) void invalidateRest("GET /channels", "GET /cleanup");
  }, [queueQ.data]);
  const known = useRef30(/* @__PURE__ */ new Map());
  for (const ch of Object.values(cleanupQ.data?.channels ?? {})) known.current.set(ch.id, ch);
  for (const r of exQ.data?.items ?? []) known.current.set(r.channel.id, r.channel);
  for (const r of factsQ.data?.items ?? []) if (!known.current.has(r.channel.id)) known.current.set(r.channel.id, r.channel);
  const unknownIds = [...new Set(queue.map((it) => it.channel_id))].filter((id) => !known.current.has(id)).sort();
  const lookupQ = useRest("GET /channels", { query: { ids: unknownIds.join(","), limit: Math.max(1, unknownIds.length) } }, { enabled: unknownIds.length > 0 });
  for (const r of lookupQ.data?.items ?? []) known.current.set(r.channel.id, r.channel);
  const channelName = (id) => known.current.get(id)?.title ?? t("queue.unknown_channel", { id });
  const hiddenChannels = useMemo7(() => /* @__PURE__ */ new Set([...kept, ...unsubscribing]), [kept, unsubscribing]);
  const groups2 = useMemo7(() => groupCandidates(scanData?.candidates ?? [], hiddenChannels), [scanData, hiddenChannels]);
  const channels = cleanupQ.data?.channels ?? {};
  const visibleIds = useMemo7(() => new Set(GROUPS.flatMap((g) => groups2[g].map((c) => c.channel_id)).filter((id) => channels[id])), [groups2, channels]);
  const visibleCount = visibleIds.size;
  const [selectedRaw, setSelected] = useState32(() => new Set(initialSelected ?? []));
  const selected = useMemo7(() => new Set([...selectedRaw].filter((id) => visibleIds.has(id))), [selectedRaw, visibleIds]);
  const select = useCallback15((ids, on) => {
    setSelected((s) => {
      const next = new Set(s);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }, []);
  const [review, setReview] = useState32(() => initialReview && initialSelected?.length ? { kind: "unsubscribe" } : null);
  const [problem, setProblem] = useState32(null);
  const [busy, setBusy] = useState32(false);
  const [showAll, setShowAll] = useState32(!!initialShowAll);
  const listId = useId7();
  const returnFocus = useRef30(null);
  const openReview = (r) => {
    returnFocus.current = typeof document !== "undefined" ? document.activeElement : null;
    setProblem(null);
    setShowAll(false);
    setReview(r);
  };
  const closeReview = useCallback15(() => {
    setReview(null);
    setProblem(null);
    setShowAll(false);
    const el = returnFocus.current;
    returnFocus.current = null;
    if (el && el.isConnected) later(() => el.focus(), 0);
  }, []);
  const loaded2 = !!cleanupQ.data;
  useEffect35(() => {
    if (loaded2 && review?.kind === "unsubscribe" && selected.size === 0 && !busy) setReview(null);
  }, [loaded2, review, selected.size, busy]);
  const confirm = async () => {
    if (!review || busy) return;
    setBusy(true);
    setProblem(null);
    let out;
    if (review.kind === "unsubscribe") {
      const ids = [...selected];
      out = await queueActions.request("unsubscribe", ids, (items) => plural5(t, "toast.queued", items.length || ids.length, fmt));
      if (out.kind === "ok") select(ids, false);
    } else {
      const ch = review.channel;
      out = await queueActions.request("resubscribe", [ch.id], () => t("toast.resub_queued", { name: ch.title }));
    }
    setBusy(false);
    if (out.kind === "ok") closeReview();
    else if (out.kind === "timeout") {
      closeReview();
      host18.notify({ kind: "warning", message: t("approve.timeout") });
    } else setProblem(out.kind === "error" ? { kind: "error", error: out.error } : { kind: "unavailable" });
  };
  const guardKeys = (e) => {
    if (e.key === "Enter" && e.target?.closest?.('[data-part="approval-confirm"]')) {
      e.preventDefault();
      e.stopPropagation();
    }
  };
  const escape = (e) => {
    if (e.key === "Escape" && !busy) {
      e.preventDefault();
      closeReview();
    }
  };
  const offline = !!status && (status.devices_online === 0 || !status.ext_endpoint_up);
  let approval = null;
  if (review) {
    const problemNode = problem?.kind === "unavailable" ? jsx50(RpcUnavailableNotice, {}) : problem?.kind === "error" ? jsx50(Banner, { tone: "error", children: problem.error.code === "approval_refused" ? t("approve.refused") : t("approve.failed", { error: errorText(tc2, problem.error) }) }) : null;
    if (review.kind === "unsubscribe") {
      const count2 = selected.size;
      const chosen = [...selected].map((id) => channels[id]).filter((c) => !!c);
      const names = chosen.slice(0, PREVIEW_NAMES).map((c) => c.title);
      const rest = chosen.length - names.length;
      approval = jsxs42(
        ApprovalCard,
        {
          title: plural5(t, "approve.title", count2, fmt),
          description: t("approve.description"),
          effects: [
            plural5(t, "approve.effect", count2, fmt),
            t("approve.effect_resubscribe", { days }),
            t("run_now.effect"),
            offline ? t("approve.effect_offline") : t("approve.effect_undo")
          ],
          confirmLabel: plural5(t, "approve.confirm", count2, fmt),
          onConfirm: () => void confirm(),
          onCancel: closeReview,
          busy,
          autoFocus: true,
          children: [
            jsxs42(Stack, { direction: "row", gap: 2, align: "center", wrap: true, children: [
              showAll ? null : jsxs42(Fragment26, { children: [
                jsx50(Stack, { direction: "row", gap: 1, align: "center", children: chosen.slice(0, PREVIEW_NAMES).map((c) => jsx50(ChannelAvatar, { title: c.title, thumb: c.thumb, size: 20 }, c.id)) }),
                jsxs42("span", { className: cx("t-label"), children: [
                  names.join(" · "),
                  rest > 0 ? ` ${t("approve.more", { count: fmt(rest) })}` : ""
                ] })
              ] }),
              rest > 0 ? jsxs42(
                Button29,
                {
                  variant: "ghost",
                  size: "xs",
                  "data-part": "approval-show-all",
                  "aria-expanded": showAll,
                  "aria-controls": listId,
                  onClick: () => setShowAll((v) => !v),
                  children: [
                    jsx50(Codicon33, { name: showAll ? "chevron-up" : "chevron-down", size: 13 }),
                    showAll ? t("approve.show_less") : t("approve.show_all", { count: fmt(chosen.length) })
                  ]
                }
              ) : null
            ] }),
            showAll && rest > 0 ? (
              // full list inside the card: scrolls inside, max height (the kit has no class for it)
              jsx50(
                "div",
                {
                  id: listId,
                  role: "list",
                  "aria-label": t("approve.list_label"),
                  className: cx("sgroup"),
                  "data-part": "approval-list",
                  tabIndex: 0,
                  style: { maxHeight: APPROVAL_LIST_MAX_PX, overflowY: "auto", overscrollBehavior: "contain" },
                  children: chosen.map((c) => jsxs42("div", { role: "listitem", className: cx("srow"), "data-part": "approval-list-item", "data-channel": c.id, children: [
                    jsx50(ChannelAvatar, { title: c.title, thumb: c.thumb, size: 20 }),
                    jsx50("div", { className: cx("srow-main"), children: jsx50("div", { className: cx("srow-line t-body"), children: jsx50("span", { className: cx("srow-subject"), children: c.title }) }) }),
                    jsx50("div", { className: cx("srow-actions") })
                  ] }, c.id))
                }
              )
            ) : null,
            problemNode
          ]
        }
      );
    } else {
      const ch = review.channel;
      approval = jsx50(
        ApprovalCard,
        {
          title: t("resub.title", { name: ch.title }),
          description: t("resub.description"),
          effects: [t("resub.effect", { name: ch.title }), t("run_now.effect"), offline ? t("approve.effect_offline") : t("resub.effect_undo")],
          confirmLabel: t("resub.confirm", { name: ch.title }),
          onConfirm: () => void confirm(),
          onCancel: closeReview,
          busy,
          tone: "default",
          autoFocus: true,
          children: problemNode
        }
      );
    }
  }
  const hasScan = !!scanData;
  let toolbar = null;
  if (approval) {
    toolbar = jsx50("div", { "data-part": "approval-wrap", onKeyDownCapture: guardKeys, onKeyDown: escape, children: approval });
  } else if (hasScan && visibleCount > 0) {
    const count2 = selected.size;
    toolbar = jsx50("div", { "data-part": "selection-bar", "aria-label": t("selection.label"), role: "group", children: jsx50(
      Toolbar,
      {
        end: jsxs42(Fragment26, { children: [
          count2 > 0 ? jsx50(Button29, { variant: "ghost", size: "sm", onClick: () => setSelected(/* @__PURE__ */ new Set()), children: t("selection.clear") }) : null,
          jsxs42(Button29, { size: "sm", "data-part": "review", disabled: count2 === 0, onClick: () => openReview({ kind: "unsubscribe" }), children: [
            jsx50(Codicon33, { name: "shield", size: 14 }),
            count2 > 0 ? plural5(t, "selection.review", count2, fmt) : t("selection.review_none")
          ] })
        ] }),
        children: jsx50("span", { className: cx("t-label"), "aria-live": "polite", children: count2 > 0 ? plural5(t, "selection.count", count2, fmt) : t("selection.none") })
      }
    ) });
  }
  const needsExtension = queue.some((it) => it.status === "approved") || visibleCount > 0;
  const pluginUnavailable = isPluginUnavailable(statusQ.error) || isPluginUnavailable(cleanupQ.error);
  const noModel = hasScan && scanData?.model == null && visibleCount > 0;
  const aiRoute = unreachableRoute(aiStatus);
  const bannerKind = pickBanner({
    scanPhase: scan.phase === "error" ? "error" : scan.phase === "unavailable" ? "unavailable" : scanning ? "scanning" : "idle",
    status,
    statusFailed: !!statusQ.error,
    pluginUnavailable,
    needsExtension,
    noModel,
    providerUnavailable: aiRoute !== null,
    neverPaired,
    subscribed: typeof status?.subscribed_total === "number" ? status.subscribed_total : null
  });
  let banner = null;
  const progress = scan.progress;
  if (bannerKind === "scan_failed" && scan.error) {
    banner = jsx50(Banner, { tone: "error", action: { label: t("banner.retry"), onClick: startScan }, onDismiss: scan.reset, children: t("banner.scan_failed", { error: errorText(tc2, scan.error) }) });
  } else if (bannerKind === "scan_unavailable") {
    banner = jsx50(Banner, { tone: "info", icon: "plug", onDismiss: scan.reset, children: tc2(MESSAGE_KEYS.openDesktopBackend) });
  } else if (bannerKind === "scanning") {
    banner = jsx50(Banner, { tone: "info", icon: "sync", children: progress && progress.total ? t("banner.scanning_progress", { done: fmt(progress.done), total: fmt(progress.total) }) : t("banner.scanning") });
  } else if (bannerKind === "server_down") {
    banner = jsx50(Banner, { tone: "warning", action: { label: t("banner.retry"), onClick: () => void statusQ.refetch() }, children: t("banner.server_down") });
  } else if (bannerKind === "ext_endpoint_down") {
    banner = jsx50(Banner, { tone: "warning", icon: "debug-disconnect", children: t("banner.ext_endpoint_down") });
  } else if (bannerKind === "ext_not_paired") {
    banner = jsx50(Banner, { tone: "info", icon: "extensions", action: { label: t("banner.connect"), onClick: () => openDialog("onboarding", { step: "pair" }) }, children: t("banner.ext_not_paired") });
  } else if (bannerKind === "ext_disconnected") {
    banner = jsx50(Banner, { tone: "info", icon: "debug-disconnect", action: { label: t("banner.reconnect"), onClick: () => openDialog("onboarding", { step: "pair" }) }, children: t("banner.ext_disconnected") });
  } else if (bannerKind === "provider_unavailable") {
    banner = jsx50(Banner, { tone: "warning", icon: "sparkle", action: { label: t("banner.provider_unavailable_action"), onClick: () => host18.navigate(modelSettingsPath3()) }, children: aiRoute ? t("banner.provider_unavailable", { route: aiRoute }) : t("banner.provider_unavailable_plain") });
  } else if (bannerKind === "no_model") {
    banner = jsx50(Banner, { tone: "info", icon: "sparkle", children: t("banner.no_model") });
  }
  let subtitle = " ";
  if (scanData) {
    const by = scanData.model ? t("subtitle.by_model", { model: scanData.model }) : t("subtitle.by_rule");
    subtitle = `${t("subtitle.last_scan", { when: formatRelative(scanData.created_at, now, locale) })} · ${by}`;
  } else if (cleanupQ.data) {
    subtitle = scanning ? t("subtitle.scanning") : t("subtitle.never");
  } else if (cleanupQ.error) {
    subtitle = t("subtitle.error");
  }
  const neverScanned = !!cleanupQ.data && !scanData && !scanning;
  const actions = neverScanned ? null : jsxs42(Button29, { variant: "outline", size: "sm", loading: scanning, disabled: scanning || !cleanupQ.data, onClick: startScan, children: [
    jsx50(Codicon33, { name: "refresh", size: 14 }),
    t("actions.scan")
  ] });
  const connect = () => openDialog("onboarding", { step: "pair" });
  const queueNode = queue.length ? jsx50(QueueSection, { items: queue, channelName, offline, onUndo: queueActions.undo, now }) : null;
  const exNode = jsx50(
    ExSection,
    {
      rows: exQ.data?.items,
      error: exQ.error,
      queued: resubscribing,
      onResubscribe: (ch) => openReview({ kind: "resubscribe", channel: ch }),
      onRetry: () => void exQ.refetch(),
      now,
      days
    }
  );
  let main;
  if (!cleanupQ.data && cleanupQ.error) {
    main = jsx50(
      ErrorView,
      {
        error: cleanupQ.error,
        description: isPluginUnavailable(cleanupQ.error) ? tc2("errors.plugin_disabled") : void 0,
        onRetry: () => void cleanupQ.refetch()
      }
    );
  } else if (!cleanupQ.data || !scanData && scanning) {
    main = jsx50(GroupsSkeleton, { label: scanning ? t("subtitle.scanning") : t("groups.loading") });
  } else if (!scanData) {
    main = jsx50(NeverScanned, { onScan: startScan, children: scan.phase === "unavailable" ? jsx50(RpcUnavailableNotice, {}) : null });
  } else if (visibleCount === 0) {
    main = jsx50(
      EmptyView,
      {
        icon: "check-all",
        title: t("empty.clean_title"),
        description: t("empty.clean_desc", { when: formatRelative(scanData.created_at, now, locale) }),
        action: jsx50(Button29, { variant: "outline", size: "sm", onClick: () => showSection("home"), children: t("actions.home") })
      }
    );
  } else {
    const shown = GROUPS;
    main = jsx50(Fragment26, { children: shown.map((g) => jsx50(
      GroupSection,
      {
        group: g,
        items: groups2[g],
        channels,
        facts,
        selected,
        needsHistory: g === "ignored" && lacksWatchHistory(historyQ.data?.items),
        extensionPaired: neverPaired === false,
        onSelect: select,
        onKeep: (c, ch) => {
          select([ch.id], false);
          keep(
            ch.id,
            (scanData.candidates ?? []).filter((x) => x.channel_id === c.channel_id && x.status === "pending").map((x) => x.id),
            ch.title
          );
        },
        onConnect: connect,
        now
      },
      g
    )) });
  }
  return (
    // section selector (Subscriptions · Manage · Cleanup), the same on all three screens
    jsx50(SectionFrame, { current: "cleanup", children: jsxs42(Page, { title: t("title"), subtitle, actions, toolbar, banner, children: [
      queueNode,
      main,
      cleanupQ.data ? exNode : null
    ] }) })
  );
}

// desktop-src/pages/home/index.tsx
import {
  Button as Button34,
  Codicon as Codicon38,
  ConfirmDialog as ConfirmDialog2,
  DropdownMenu as DropdownMenu4,
  DropdownMenuContent as DropdownMenuContent4,
  DropdownMenuItem as DropdownMenuItem4,
  DropdownMenuTrigger as DropdownMenuTrigger4,
  Tip as Tip4,
  host as host24
} from "@hermes/plugin-sdk";
import { useCallback as useCallback19, useEffect as useEffect39, useMemo as useMemo8, useRef as useRef35, useState as useState39 } from "react";

// desktop-src/components/PlaylistPicker.tsx
import { Button as Button30, Checkbox as Checkbox5, Codicon as Codicon34, Input as Input6, host as host19 } from "@hermes/plugin-sdk";
import { useState as useState33 } from "react";
import { jsx as jsx51, jsxs as jsxs43 } from "react/jsx-runtime";
var PLAYLIST_NAME_MAX = 80;
function invalidatePlaylists() {
  return invalidateRest("GET /playlists", "GET /playlists/{id}");
}
function playlistCountKey(count2) {
  return count2 === 1 ? "count_one" : "count";
}
function PlaylistPicker() {
  const pick = usePlaylistPick();
  if (!pick) return null;
  return jsx51(PickerDialog, { item: pick.item }, pick.item.video.id);
}
function PickerDialog({ item }) {
  const t = useT();
  const videoId = item.video.id;
  const listQ = useRest("GET /playlists", { query: { video_id: videoId } });
  const [local, setLocal] = useState33({});
  const [busy, setBusy] = useState33(/* @__PURE__ */ new Set());
  const [creating, setCreating] = useState33(false);
  const [name, setName] = useState33("");
  const [saving, setSaving] = useState33(false);
  const items = listQ.data?.items ?? [];
  const member = new Set(listQ.data?.member_of ?? []);
  const isChecked = (id) => local[id] ?? member.has(id);
  const fail = (error) => host19.notify({ kind: "error", message: t("playlists.failed", { error: errorText(t, toApiError(error)) }) });
  const setBusyFor = (id, on) => setBusy((s) => {
    const next = new Set(s);
    if (on) next.add(id);
    else next.delete(id);
    return next;
  });
  const toggle = (p, on) => {
    if (busy.has(p.id)) return;
    const before2 = isChecked(p.id);
    setLocal((m) => ({ ...m, [p.id]: on }));
    setBusyFor(p.id, true);
    const call = on ? restCall("POST /playlists/{id}/items", { path: { id: p.id }, body: { video_ids: [videoId] } }) : restCall("POST /playlists/{id}/items/remove", { path: { id: p.id }, body: { video_ids: [videoId] } });
    call.then(
      () => {
        setBusyFor(p.id, false);
        host19.notify({ kind: "success", message: t(on ? "playlists.saved" : "playlists.removed", { name: p.name }) });
        void invalidatePlaylists();
      },
      (error) => {
        setBusyFor(p.id, false);
        setLocal((m) => ({ ...m, [p.id]: before2 }));
        fail(error);
      }
    );
  };
  const clean = name.replace(/\s+/g, " ").trim();
  const create = () => {
    if (!clean || saving) return;
    setSaving(true);
    restCall("POST /playlists", { body: { name: clean, video_ids: [videoId] } }).then(
      (made) => {
        setSaving(false);
        setCreating(false);
        setName("");
        setLocal((m) => ({ ...m, [made.id]: true }));
        host19.notify({ kind: "success", message: t("playlists.saved", { name: made.name }) });
        void invalidatePlaylists();
      },
      (error) => {
        setSaving(false);
        fail(error);
      }
    );
  };
  const onNameKey = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      create();
    }
  };
  const footer = jsx51(Button30, { variant: "secondary", size: "sm", "data-part": "playlist-picker-done", onClick: closePlaylistPicker, children: t("playlists.picker.done") });
  return jsx51(DialogFrame, { size: "sm", title: t("playlists.picker.title"), description: t("playlists.picker.description"), onClose: closePlaylistPicker, footer, children: jsx51("div", { "data-part": "playlist-picker", "data-video": videoId, children: jsxs43(Stack, { gap: 2, children: [
    jsx51("p", { className: cx("t-label"), children: item.video.title }),
    listQ.error && !listQ.data ? jsx51("p", { className: cx("t-body"), role: "alert", children: t("playlists.failed", { error: errorText(t, toApiError(listQ.error)) }) }) : !listQ.data ? jsx51("p", { className: cx("t-label"), role: "status", children: t("playlists.picker.loading") }) : items.length === 0 ? jsx51("p", { className: cx("t-body"), children: t("playlists.picker.empty") }) : jsx51("div", { role: "group", "aria-label": t("playlists.picker.title"), children: jsx51(Stack, { gap: 1, children: items.map((p) => jsx51("label", { "data-part": "playlist-option", "data-playlist": p.id, children: jsxs43(Stack, { direction: "row", gap: 2, align: "center", children: [
      jsx51(Checkbox5, { checked: isChecked(p.id), disabled: busy.has(p.id), onCheckedChange: (v) => toggle(p, v === true), "aria-label": p.name }),
      jsx51("span", { className: cx("t-body"), children: p.name }),
      jsx51("span", { className: cx("t-label num"), children: t(`playlists.${playlistCountKey(p.count)}`, { count: p.count }) })
    ] }) }, p.id)) }) }),
    creating ? jsxs43(Stack, { direction: "row", gap: 2, align: "center", children: [
      jsx51(
        Input6,
        {
          "data-part": "playlist-new-name",
          "aria-label": t("playlists.picker.name_label"),
          placeholder: t("playlists.picker.name_placeholder"),
          maxLength: PLAYLIST_NAME_MAX,
          autoFocus: true,
          value: name,
          onChange: (e) => setName(e.target.value),
          onKeyDown: onNameKey
        }
      ),
      jsx51(Button30, { variant: "secondary", size: "sm", "data-part": "playlist-new-create", disabled: !clean, loading: saving, onClick: create, children: t("playlists.picker.create") }),
      jsx51(Button30, { variant: "ghost", size: "sm", "data-part": "playlist-new-cancel", onClick: () => setCreating(false), children: t("playlists.picker.cancel") })
    ] }) : jsxs43(Button30, { variant: "ghost", size: "sm", "data-part": "playlist-new", onClick: () => setCreating(true), children: [
      jsx51(Codicon34, { name: "add", size: 14 }),
      t("playlists.picker.new")
    ] })
  ] }) }) });
}

// desktop-src/lib/pane-visibility.ts
import { host as host20 } from "@hermes/plugin-sdk";
import { useCallback as useCallback16, useSyncExternalStore } from "react";
var PANE_TREE_ID = `${PLUGIN_ID}:${PANE_ID}`;
var RIGHT_SIDEBAR_ACTION = "view.toggleRightSidebar";
function paneControlsAvailable() {
  return typeof host20.paneVisibility === "function" && typeof host20.revealPane === "function";
}
function paneShownAtom() {
  if (typeof host20.paneVisibility !== "function") return null;
  try {
    return host20.paneVisibility(PANE_TREE_ID);
  } catch {
    return null;
  }
}
function showPane() {
  if (typeof host20.revealPane !== "function") return false;
  host20.revealPane(PANE_TREE_ID);
  return true;
}
function hidePane() {
  const shown = paneShownAtom();
  const run = maybePluginContext()?.runAction;
  if (!shown || typeof run !== "function") return "unavailable";
  for (let i = 0; i < 2 && shown.get(); i++) {
    const out = run(RIGHT_SIDEBAR_ACTION);
    if (!out?.ok) return "unavailable";
  }
  if (!shown.get()) return "hidden";
  host20.notify({ kind: "info", message: tNow("panes", "toggle.elsewhere") });
  return "elsewhere";
}
function togglePane() {
  const shown = paneShownAtom();
  if (shown?.get()) hidePane();
  else showPane();
}
var NO_ATOM = { get: () => false, listen: () => () => void 0 };
function listenTo(store, cb) {
  if (typeof store.listen === "function") return store.listen(() => cb());
  if (typeof store.subscribe === "function") return store.subscribe(() => cb());
  return () => void 0;
}
function usePaneShown() {
  const store = paneShownAtom();
  const target = store ?? NO_ATOM;
  const subscribe2 = useCallback16((cb) => listenTo(target, cb), [target]);
  const read2 = useCallback16(() => target.get(), [target]);
  const value = useSyncExternalStore(subscribe2, read2, read2);
  return store && paneControlsAvailable() ? value : null;
}

// desktop-src/pages/home/actions.ts
import { host as host21 } from "@hermes/plugin-sdk";
import { useCallback as useCallback17, useRef as useRef31, useState as useState34 } from "react";
var UNDO_MS3 = 7e3;
function useVideoActions(t, tc2) {
  const [overlay, setOverlay] = useState34({});
  const overlayRef = useRef31(overlay);
  overlayRef.current = overlay;
  const view = useCallback17(
    (item) => {
      const l = overlay[item.video.id];
      if (!l) return item;
      const state = l.state ?? item.state;
      return {
        ...item,
        state,
        reaction: l.reaction !== void 0 ? l.reaction : item.reaction,
        // going back to `new` here (undo) is new again, even if the feed has already arrived with the video watched
        // (if the feed says `new` but not fresh — already read by the watermark —, it stays not fresh)
        is_new: state !== "new" ? false : item.state === "new" ? item.is_new : l.state === "new"
      };
    },
    [overlay]
  );
  const isHidden = useCallback17((item) => overlay[item.video.id]?.state === "archived", [overlay]);
  const setLayer2 = (id, layer) => setOverlay((o) => {
    const next = { ...o };
    if (layer && Object.keys(layer).length) next[id] = layer;
    else delete next[id];
    return next;
  });
  const send3 = (id, change) => restCall("POST /videos/state", { body: { video_ids: [id], ...change } });
  const fail = (key, error) => host21.notify({ kind: "error", message: t(key, { error: errorText(tc2, toApiError(error)) }) });
  const priorRef = useRef31(/* @__PURE__ */ new Map());
  const run = useCallback17(
    (action, raw) => {
      const id = raw.video.id;
      const prevLayer = overlayRef.current[id];
      const current2 = view(raw);
      const { change, toast, inverse, restore } = planVideoAction(priorRef.current, action, id, current2);
      const applied = { ...prevLayer, ...asLayer(change) };
      setLayer2(id, applied);
      send3(id, change).then(
        () => {
          void invalidateRest("GET /status");
          host21.notify({
            kind: "success",
            message: t(toast),
            durationMs: UNDO_MS3,
            action: {
              label: t("toast.undo"),
              onClick: () => {
                setLayer2(id, { ...applied, ...asLayer(inverse) });
                send3(id, inverse).then(
                  () => void invalidateRest("GET /status"),
                  (error) => {
                    setLayer2(id, applied);
                    fail("toast.undo_failed", error);
                  }
                );
              }
            }
          });
        },
        (error) => {
          setLayer2(id, prevLayer);
          restore();
          fail("toast.failed", error);
        }
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [view, t, tc2]
  );
  return { view, isHidden, run };
}
function canMarkRead(tab) {
  if (!tab || tab.kind === "theme") return false;
  const inc = tab.rules?.include;
  if (!inc) return false;
  return !!(inc.all || inc.favorites || inc.folders?.length || inc.channels?.length || inc.tags?.length);
}
function readScopeOf(tab) {
  return { kind: "tab", id: tab.id };
}
function useMarkRead(t, tc2) {
  const [read2, setRead] = useState34(/* @__PURE__ */ new Set());
  const mark2 = (key, scope, label) => {
    const add = () => setRead((s) => new Set(s).add(key));
    const drop = () => setRead((s) => {
      const n = new Set(s);
      n.delete(key);
      return n;
    });
    add();
    restCall("POST /read", { query: { change_ids: true }, body: scope }).then((result) => {
      void invalidateRest("GET /status");
      if (!(result.changed > 0)) {
        host21.notify({ kind: "info", message: t("toast.read_nothing") });
        return;
      }
      const undoIds = result.change_ids ?? [];
      host21.notify({
        kind: "success",
        message: t("toast.read", { tab: label }),
        durationMs: UNDO_MS3,
        ...undoIds.length ? {
          action: {
            label: t("toast.undo"),
            onClick: () => {
              drop();
              Promise.all(undoIds.map((id) => restCall("POST /changes/{id}/undo", { path: { id } }))).then(
                () => void invalidateRest("GET /status", "GET /feed"),
                (error) => {
                  add();
                  host21.notify({ kind: "error", message: t("toast.undo_failed", { error: errorText(tc2, toApiError(error)) }) });
                }
              );
            }
          }
        } : {}
      });
    }).catch((error) => {
      drop();
      host21.notify({ kind: "error", message: t("toast.failed", { error: errorText(tc2, toApiError(error)) }) });
    });
  };
  return { read: read2, mark: mark2 };
}

// desktop-src/pages/home/banners.ts
function pickBanner2({ status, subscribed, arriving, neverPaired = null }) {
  if (arriving) return "arriving";
  if (status?.rss_down_since != null) return "rss_down";
  return pickExtNotice({ status, neverPaired, needed: subscribed != null && subscribed > 0 });
}

// desktop-src/pages/home/feed.ts
import { queryClient as queryClient2, useQuery as useQuery2 } from "@hermes/plugin-sdk";
import { useCallback as useCallback18, useEffect as useEffect36, useRef as useRef32, useState as useState35 } from "react";

// desktop-src/pages/home/prefs.ts
var STORAGE_KEYS = {
  tab: "home.tab",
  density: "home.density",
  /** Sort and group PER SOURCE — `{ [tab | ':later' | ':folder:<id>' | ':channel:<id>']: {sort, group} }`. */
  view: "home.view",
  /** Written by the pane (`panes/prefs.ts` → `PANE_KEYS.target`): `{kind, id, at}` of the clicked folder/channel. Read-only here. */
  paneTarget: "pane.target"
};
function storage2() {
  try {
    return maybePluginContext()?.storage ?? null;
  } catch {
    return null;
  }
}
function readPref(key, fallback2, valid2) {
  try {
    const value = storage2()?.get(key, fallback2);
    return valid2(value) ? value : fallback2;
  } catch {
    return fallback2;
  }
}
function writePref(key, value) {
  try {
    storage2()?.set(key, value);
  } catch {
  }
}
var isDensity = (v) => typeof v === "string" && DENSITIES.includes(v);
var isText = (v) => typeof v === "string" && v.length > 0;
var SORTS = ["newest", "oldest", "longest", "shortest", "views"];
var GROUPS2 = ["none", "channel", "folder", "day", "kind"];
var DEFAULT_VIEW = { sort: "newest", group: "none" };
var isSort = (v) => typeof v === "string" && SORTS.includes(v);
var isGroup = (v) => typeof v === "string" && GROUPS2.includes(v);
var isObject = (v) => !!v && typeof v === "object" && !Array.isArray(v);
function readViewMap() {
  const raw = readPref(STORAGE_KEYS.view, {}, isObject);
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!isObject(v)) continue;
    out[k] = { sort: isSort(v.sort) ? v.sort : DEFAULT_VIEW.sort, group: isGroup(v.group) ? v.group : DEFAULT_VIEW.group };
  }
  return out;
}

// desktop-src/pages/home/feed.ts
var PAGE_SIZE = 30;
var LATER_TAB = ":later";
function sourceKey(src) {
  if (src.kind === "later") return "later";
  if (src.kind === "scope") return `scope:${src.scope.kind}:${src.scope.id}`;
  return `${src.kind}:${src.tabId}`;
}
function serverSearch(src) {
  return !!src && src.kind !== "seen";
}
function serverOrder(src) {
  return serverSearch(src);
}
function orderQuery(src, order) {
  if (!order || !serverOrder(src)) return {};
  return {
    ...order.sort !== DEFAULT_VIEW.sort ? { sort: order.sort } : {},
    ...order.group !== DEFAULT_VIEW.group ? { group: order.group } : {},
    ...order.group === "day" ? { tz_offset_min: Math.max(-840, Math.min(840, Math.round(order.tzOffsetMin ?? 0))) } : {}
  };
}
function seenRules(rules) {
  return { ...rules, filters: { ...rules.filters, only_new: false } };
}
function cancelled() {
  return new TubeApiError({ code: "internal", message: "cancelled", reason: "cancelled" });
}
async function fetchPage(src, cursor2, q = "", signal, order) {
  const extra = { ...q && serverSearch(src) ? { q } : {}, ...orderQuery(src, order), limit: PAGE_SIZE, ...cursor2 ? { cursor: cursor2 } : {} };
  let page;
  if (src.kind === "tab") {
    page = await restCall("GET /feed", { query: { tab: src.tabId, ...extra } });
  } else if (src.kind === "scope") {
    const scope = src.scope.kind === "folder" ? { folder: src.scope.id } : { channel: src.scope.id };
    page = await restCall("GET /feed", { query: { ...scope, ...extra } });
  } else if (src.kind === "later") {
    page = await restCall("GET /feed", { query: { state: "later", ...extra } });
  } else {
    page = await restCall("POST /feed/preview", { body: { rules: seenRules(src.rules), limit: PAGE_SIZE, ...cursor2 ? { cursor: cursor2 } : {} } });
  }
  if (signal?.aborted) throw cancelled();
  return page;
}
function routeOf(src) {
  return src.kind === "seen" ? "POST /feed/preview" : "GET /feed";
}
function feedQueryKey(src, q, order) {
  return restQueryKey(routeOf(src), { query: { source: sourceKey(src), ...q ? { q } : {}, ...orderQuery(src, order) } });
}
function retry3(failureCount, error) {
  return error instanceof TubeApiError && error.transport && failureCount < 2;
}
function dedupe(items) {
  const seen2 = /* @__PURE__ */ new Set();
  const out = [];
  for (const it of items) {
    const id = it?.video?.id;
    if (!id || seen2.has(id)) continue;
    seen2.add(id);
    out.push(it);
  }
  return out;
}
var EMPTY_MORE = (key) => ({ key, items: [], cursor: void 0, loading: false, error: null });
function useFeed(src, options = {}) {
  const q = serverSearch(src) ? (options.q ?? "").trim() : "";
  const order = src && serverOrder(src) ? options.order ?? null : null;
  const orderKey = src ? new URLSearchParams(Object.entries(orderQuery(src, order)).map(([k, v]) => [k, String(v)])).toString() : "";
  const base = src ? sourceKey(src) : "";
  const key = `${base}${q ? `?q=${q}` : ""}${orderKey ? `&${orderKey}` : ""}`;
  const srcRef = useRef32(src);
  srcRef.current = src;
  const qRef = useRef32(q);
  qRef.current = q;
  const orderRef = useRef32(order);
  orderRef.current = order;
  const queryKey = src ? feedQueryKey(src, q, order) : ["home-feed-idle"];
  const first = useQuery2({
    queryKey,
    queryFn: ({ signal }) => fetchPage(srcRef.current, null, qRef.current, signal, orderRef.current),
    enabled: !!src,
    retry: retry3,
    refetchInterval: options.refetchInterval ?? false
  });
  const data = first.data;
  const keyJson = JSON.stringify(queryKey);
  useEffect36(() => {
    const searchKey = q ? JSON.parse(keyJson) : null;
    return () => {
      if (searchKey) void queryClient2.cancelQueries({ queryKey: searchKey, exact: true });
    };
  }, [keyJson, q]);
  const [moreRaw, setMore] = useState35(() => EMPTY_MORE(key));
  const more = moreRaw.key === key ? moreRaw : EMPTY_MORE(key);
  const keyRef = useRef32(key);
  keyRef.current = key;
  useEffect36(() => {
    setMore((m) => m.key === key ? m : EMPTY_MORE(key));
  }, [key]);
  const cursor2 = more.cursor === void 0 ? data?.next_cursor ?? null : more.cursor;
  const hasMore = !!data && cursor2 != null;
  const loadMore = useCallback18(() => {
    const s = srcRef.current;
    if (!s || !hasMore || more.loading || cursor2 == null) return;
    const k = keyRef.current;
    const qq = qRef.current;
    const oo = orderRef.current;
    setMore((m) => ({ ...m.key === k ? m : EMPTY_MORE(k), loading: true, error: null }));
    fetchPage(s, cursor2, qq, void 0, oo).then(
      (p) => {
        if (keyRef.current !== k) return;
        setMore((m) => m.key !== k ? m : { key: k, items: [...m.items, ...p.items ?? []], cursor: p.next_cursor ?? null, loading: false, error: null });
      },
      (error) => {
        if (keyRef.current !== k) return;
        setMore((m) => m.key !== k ? m : { ...m, loading: false, error });
      }
    );
  }, [hasMore, more.loading, cursor2]);
  const items = data ? dedupe([...data.items ?? [], ...more.items]) : [];
  const total = data ? data.counts?.total ?? items.length : null;
  const fresh = data ? data.counts?.new ?? null : null;
  const shownRef = useRef32(null);
  if (data) shownRef.current = { base, q, items, total: total ?? items.length, fresh };
  const held = !data && !first.error && !!src && shownRef.current?.base === base ? shownRef.current : null;
  return {
    items: held ? held.items : items,
    total: held ? null : total,
    fresh: held ? null : fresh,
    pending: !data && !first.error && !held,
    searching: !!held && held.q !== q,
    reordering: !!held && held.q === q,
    error: data ? null : first.error,
    refetch: () => {
      void first.refetch();
    },
    hasMore: held ? false : hasMore,
    loadingMore: more.loading,
    moreError: more.error,
    loadMore
  };
}

// desktop-src/pages/home/pane-link.ts
import { useEffect as useEffect37, useRef as useRef33 } from "react";
var PANE_POLL_MS = 600;
var PANE_FRESH_MS = 5e3;
function isPaneTarget(v) {
  if (!v || typeof v !== "object") return false;
  const o = v;
  return (o.kind === "folder" || o.kind === "channel") && typeof o.id === "string" && o.id.length > 0 && typeof o.at === "number";
}
function exactTabFor(target, tabs) {
  const key = target.kind === "folder" ? "folders" : "channels";
  const other = target.kind === "folder" ? "channels" : "folders";
  for (const tab of tabs ?? []) {
    const inc = tab.rules?.include;
    if (!inc || inc.all || inc.favorites) continue;
    const list = inc[key] ?? [];
    if (list.length !== 1 || list[0] !== target.id) continue;
    if ((inc[other] ?? []).length || (inc.tags ?? []).length || (inc.themes ?? []).length || (inc.lenses ?? []).length) continue;
    return tab.id;
  }
  return null;
}
function usePaneLink(handlers) {
  const ref = useRef33(handlers);
  ref.current = handlers;
  const lastTab = useRef33(null);
  const lastAt = useRef33(0);
  useEffect37(() => {
    lastTab.current = readPref(STORAGE_KEYS.tab, null, isText);
    const first = readPref(STORAGE_KEYS.paneTarget, null, isPaneTarget);
    lastAt.current = first?.at ?? 0;
    if (first && Date.now() - first.at <= PANE_FRESH_MS) ref.current.onTarget(first);
    return maybePluginContext()?.setInterval(() => {
      const target = readPref(STORAGE_KEYS.paneTarget, null, isPaneTarget);
      const tab = readPref(STORAGE_KEYS.tab, null, isText);
      if (target && target.at > lastAt.current) {
        lastAt.current = target.at;
        lastTab.current = tab;
        ref.current.onTarget(target);
        return;
      }
      if (tab && tab !== lastTab.current) {
        lastTab.current = tab;
        ref.current.onTab(tab);
      }
    }, PANE_POLL_MS);
  }, []);
  return {
    noteTab: (tabId) => {
      lastTab.current = tabId;
    }
  };
}

// desktop-src/pages/home/playlists.tsx
import { Button as Button31, Codicon as Codicon35, ConfirmDialog, Input as Input7, host as host22 } from "@hermes/plugin-sdk";
import { useState as useState36 } from "react";
import { jsx as jsx52, jsxs as jsxs44 } from "react/jsx-runtime";
var PLAYLISTS_TAB = ":playlists";
var countText = (t, count2) => t(`playlists.${playlistCountKey(count2)}`, { count: count2 });
function PlaylistsView({ density, onBrowse, initialOpen = null }) {
  const t = useT("home");
  const [openId, setOpenId] = useState36(initialOpen);
  const [deleted, setDeleted] = useState36(/* @__PURE__ */ new Set());
  const listQ = useRest("GET /playlists", {}, { enabled: !openId });
  if (openId) {
    return jsx52(
      PlaylistDetail,
      {
        id: openId,
        density,
        onBack: () => setOpenId(null),
        onDeleted: (id) => {
          setDeleted((s) => new Set(s).add(id));
          setOpenId(null);
        }
      },
      openId
    );
  }
  if (listQ.error && !listQ.data) return jsx52(ErrorView, { error: listQ.error, onRetry: () => void listQ.refetch() });
  if (!listQ.data) return jsx52(GridSkeleton, { density: "comfortable", count: 4, label: t("playlists.label") });
  const items = (listQ.data.items ?? []).filter((p) => !deleted.has(p.id));
  if (!items.length) {
    return jsx52("div", { "data-part": "playlists-empty", children: jsx52(
      EmptyView,
      {
        icon: "list-unordered",
        title: t("playlists.empty_title"),
        description: t("playlists.empty_desc"),
        action: jsx52(Button31, { variant: "outline", size: "sm", onClick: onBrowse, children: t("playlists.empty_action") })
      }
    ) });
  }
  return jsx52("div", { "data-part": "playlists", children: jsx52(Section, { title: t("playlists.label"), count: items.length, description: t("playlists.local_note"), children: jsx52(
    Grid,
    {
      items,
      getKey: (p) => p.id,
      label: t("playlists.label"),
      density: "comfortable",
      onOpen: (p) => setOpenId(p.id),
      renderItem: (p) => jsx52(PlaylistCard, { playlist: p, t, onOpen: () => setOpenId(p.id) })
    }
  ) }) });
}
function PlaylistCard({ playlist, t, onOpen }) {
  const first = playlist.first_video_id;
  return jsx52("article", { className: cx("card"), "data-part": "playlist-card", "data-variant": "grid", "data-playlist": playlist.id, children: jsxs44("div", { className: cx("card-frame"), children: [
    jsx52("div", { className: cx("card-media"), "data-part": "media", children: first ? jsx52(Thumb, { videoId: first, title: playlist.name, mark: false }) : jsx52("div", { className: cx("thumb"), "data-part": "thumb", "data-empty": "true", children: jsx52("div", { className: cx("thumb-fallback"), role: "img", "aria-label": playlist.name, children: jsx52(Codicon35, { name: "list-unordered", size: 22 }) }) }) }),
    jsxs44("div", { className: cx("card-body"), "data-part": "body", children: [
      jsx52("h3", { className: cx("card-title t-head"), "data-part": "title", children: jsx52("button", { type: "button", className: cx("bare card-open"), "data-part": "playlist-open", "aria-label": t("playlists.open", { name: playlist.name }), onClick: onOpen, children: playlist.name }) }),
      jsx52("div", { className: cx("card-meta t-label"), "data-part": "meta", children: jsx52("span", { className: cx("card-stat num"), children: countText(t, playlist.count) }) })
    ] })
  ] }) });
}
function PlaylistDetail({ id, density, onBack, onDeleted }) {
  const t = useT("home");
  const tc2 = useT();
  const detailQ = useRest("GET /playlists/{id}", { path: { id } });
  const [removed, setRemoved] = useState36(/* @__PURE__ */ new Set());
  const [renaming, setRenaming] = useState36(false);
  const [name, setName] = useState36("");
  const [savingName, setSavingName] = useState36(false);
  const [confirming, setConfirming] = useState36(false);
  const fail = (error) => host22.notify({ kind: "error", message: t("playlists.failed", { error: errorText(tc2, toApiError(error)) }) });
  const back = jsxs44(Button31, { variant: "ghost", size: "sm", "data-part": "playlist-back", onClick: onBack, children: [
    jsx52(Codicon35, { name: "arrow-left", size: 14 }),
    t("playlists.back")
  ] });
  if (detailQ.error && !detailQ.data) {
    return jsxs44("div", { "data-part": "playlist-detail", "data-playlist": id, children: [
      back,
      jsx52(ErrorView, { error: detailQ.error, onRetry: () => void detailQ.refetch() })
    ] });
  }
  if (!detailQ.data) return jsx52(GridSkeleton, { density, count: 6, label: t("playlists.label") });
  const playlist = detailQ.data.playlist;
  const items = (detailQ.data.items ?? []).filter((it) => !removed.has(it.video.id));
  const ref = { id: playlist.id, name: playlist.name };
  const remove = (it) => {
    setRemoved((s) => new Set(s).add(it.video.id));
    restCall("POST /playlists/{id}/items/remove", { path: { id }, body: { video_ids: [it.video.id] } }).then(
      () => {
        host22.notify({ kind: "success", message: t("playlists.removed", { name: playlist.name }) });
        void invalidatePlaylists();
      },
      (error) => {
        setRemoved((s) => {
          const next = new Set(s);
          next.delete(it.video.id);
          return next;
        });
        fail(error);
      }
    );
  };
  const clean = name.replace(/\s+/g, " ").trim();
  const saveName = () => {
    if (!clean || savingName) return;
    if (clean === playlist.name) {
      setRenaming(false);
      return;
    }
    setSavingName(true);
    restCall("PATCH /playlists/{id}", { path: { id }, body: { name: clean } }).then(
      (next) => {
        setSavingName(false);
        setRenaming(false);
        host22.notify({ kind: "success", message: t("playlists.renamed", { name: next.name }) });
        void invalidatePlaylists();
      },
      (error) => {
        setSavingName(false);
        fail(error);
      }
    );
  };
  const onNameKey = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      saveName();
    } else if (e.key === "Escape") {
      e.preventDefault();
      setRenaming(false);
    }
  };
  const confirmDelete = async () => {
    try {
      await restCall("DELETE /playlists/{id}", { path: { id } });
    } catch (error) {
      throw new Error(t("playlists.failed", { error: errorText(tc2, toApiError(error)) }));
    }
    host22.notify({ kind: "success", message: t("playlists.deleted", { name: playlist.name }) });
    void invalidatePlaylists();
    onDeleted(id);
  };
  const title = renaming ? jsxs44(Stack, { direction: "row", gap: 2, align: "center", children: [
    jsx52(
      Input7,
      {
        "data-part": "playlist-rename-input",
        "aria-label": t("playlists.rename_label"),
        maxLength: PLAYLIST_NAME_MAX,
        autoFocus: true,
        value: name,
        onChange: (e) => setName(e.target.value),
        onKeyDown: onNameKey
      }
    ),
    jsx52(Button31, { variant: "secondary", size: "xs", "data-part": "playlist-rename-save", disabled: !clean, loading: savingName, onClick: saveName, children: t("playlists.rename_save") }),
    jsx52(Button31, { variant: "ghost", size: "xs", "data-part": "playlist-rename-cancel", onClick: () => setRenaming(false), children: t("playlists.rename_cancel") })
  ] }) : playlist.name;
  const actions = jsxs44(Stack, { direction: "row", gap: 2, align: "center", wrap: true, children: [
    jsx52("span", { className: cx("t-label num"), children: countText(t, items.length) }),
    jsxs44(Button31, { variant: "secondary", size: "xs", "data-part": "playlist-play-all", disabled: !items.length, onClick: () => playAll(ref, items), children: [
      jsx52(Codicon35, { name: "play", size: 13 }),
      t("playlists.play_all")
    ] }),
    renaming ? null : jsxs44(
      Button31,
      {
        variant: "ghost",
        size: "xs",
        "data-part": "playlist-rename",
        onClick: () => {
          setName(playlist.name);
          setRenaming(true);
        },
        children: [
          jsx52(Codicon35, { name: "edit", size: 13 }),
          t("playlists.rename")
        ]
      }
    ),
    jsxs44(Button31, { variant: "ghost", size: "xs", "data-part": "playlist-delete", onClick: () => setConfirming(true), children: [
      jsx52(Codicon35, { name: "trash", size: 13 }),
      t("playlists.delete")
    ] })
  ] });
  const cardActions = (it) => {
    const list = [
      { id: "playlist", label: tc2("playlists.add"), icon: "list-unordered", onSelect: () => openPlaylistPicker(it) },
      { id: "remove_from_playlist", label: t("playlists.remove"), icon: "close", onSelect: () => remove(it) }
    ];
    return jsx52(QuickActions, { actions: list });
  };
  return jsxs44("div", { "data-part": "playlist-detail", "data-playlist": id, children: [
    back,
    jsx52(Section, { title, actions, description: t("playlists.local_note"), children: items.length ? jsx52(
      Grid,
      {
        items,
        getKey: (it) => it.video.id,
        label: t("playlists.items_label", { name: playlist.name }),
        density,
        onOpen: (it) => openFromPlaylist(ref, items, it),
        renderItem: (it) => jsx52(VideoCard, { item: it, variant: cardVariantFor(density), onOpen: () => openFromPlaylist(ref, items, it), actions: cardActions(it) })
      }
    ) : jsx52(EmptyView, { compact: true, icon: "list-unordered", title: t("playlists.playlist_empty_title"), description: t("playlists.playlist_empty_desc") }) }),
    jsx52(
      ConfirmDialog,
      {
        open: confirming,
        onClose: () => setConfirming(false),
        onConfirm: confirmDelete,
        title: t("playlists.delete_title", { name: playlist.name }),
        description: t("playlists.delete_desc"),
        confirmLabel: t("playlists.delete_confirm"),
        cancelLabel: t("playlists.delete_cancel"),
        destructive: true
      }
    )
  ] });
}

// desktop-src/pages/home/view.tsx
import { Button as Button32, Codicon as Codicon36, DropdownMenu as DropdownMenu3, DropdownMenuContent as DropdownMenuContent3, DropdownMenuItem as DropdownMenuItem3, DropdownMenuSeparator as DropdownMenuSeparator3, DropdownMenuTrigger as DropdownMenuTrigger3 } from "@hermes/plugin-sdk";
import { useState as useState37 } from "react";
import { jsx as jsx53, jsxs as jsxs45 } from "react/jsx-runtime";
function groupsFor(scope, tab) {
  const drop = /* @__PURE__ */ new Set();
  if (scope?.kind === "channel") {
    drop.add("channel");
    drop.add("folder");
  } else if (scope?.kind === "folder") {
    drop.add("folder");
  } else if (tab?.rules?.include) {
    const inc = tab.rules.include;
    const others = (keep) => keep !== "channels" && inc.channels.length > 0 || keep !== "folders" && inc.folders.length > 0 || inc.tags.length > 0 || inc.themes.length > 0 || inc.lenses.length > 0 || inc.all || inc.favorites;
    if (inc.channels.length === 1 && !others("channels")) {
      drop.add("channel");
      drop.add("folder");
    } else if (inc.folders.length === 1 && !others("folders")) {
      drop.add("folder");
    }
  }
  return GROUPS2.filter((g) => !drop.has(g));
}
function effectiveView(view, groups2) {
  return groups2.includes(view.group) ? view : { ...view, group: "none" };
}
function browserTzOffsetMin() {
  return -(/* @__PURE__ */ new Date()).getTimezoneOffset();
}
var SORT_ICON = "sort-precedence";
var GROUP_ICON = "group-by-ref-type";
function Choice({ checked, label, data, onSelect }) {
  return jsxs45(DropdownMenuItem3, { role: "menuitemradio", "aria-checked": checked, ...data, onSelect, children: [
    jsx53(Codicon36, { name: "check", size: 14, className: cx(checked ? "view-check" : "view-check view-check-off") }),
    jsx53("span", { className: cx("t-body"), children: label })
  ] });
}
function trigger(part, icon, text2, label, open) {
  return jsxs45(Button32, { variant: "ghost", size: "xs", className: cx("view-trigger"), "data-part": part, "data-open": open ? "true" : void 0, "aria-label": label, title: label, children: [
    jsx53(Codicon36, { name: icon, size: 13 }),
    jsx53("span", { className: cx("view-trigger-text"), children: text2 }),
    jsx53(Codicon36, { name: "chevron-down", size: 12, className: cx("view-trigger-caret") })
  ] });
}
function ViewControls({ value, groups: groups2, onChange, narrow, initialOpen }) {
  const t = useT("home");
  const [open, setOpen] = useState37(initialOpen ?? null);
  const toggle = (id) => (next) => setOpen((cur) => next ? id : cur === id ? null : cur);
  const sortText = t(`view.sort.${value.sort}`);
  const groupText = t(`view.group_trigger.${value.group}`);
  const sortItems = SORTS.map((s) => jsx53(Choice, { checked: value.sort === s, label: t(`view.sort.${s}`), data: { "data-sort": s }, onSelect: () => onChange({ ...value, sort: s }) }, s));
  const groupItems2 = groups2.map((g) => jsx53(Choice, { checked: value.group === g, label: t(`view.group.${g}`), data: { "data-group-option": g }, onSelect: () => onChange({ ...value, group: g }) }, g));
  if (narrow) {
    const label = t("view.menu_label", { sort: sortText, group: groupText });
    return jsxs45(DropdownMenu3, { open: open === "view", onOpenChange: toggle("view"), children: [
      jsx53(DropdownMenuTrigger3, { asChild: true, children: trigger("view-menu", SORT_ICON, t("view.label"), label, open === "view") }),
      jsxs45(DropdownMenuContent3, { align: "end", children: [
        jsx53("div", { className: cx("view-menu-label t-label"), role: "presentation", children: t("view.sort_title") }),
        sortItems,
        jsx53(DropdownMenuSeparator3, {}),
        jsx53("div", { className: cx("view-menu-label t-label"), role: "presentation", children: t("view.group_title") }),
        groupItems2
      ] })
    ] });
  }
  return jsxs45("div", { className: cx("view-controls"), "data-part": "view-controls", children: [
    jsxs45(DropdownMenu3, { open: open === "sort", onOpenChange: toggle("sort"), children: [
      jsx53(DropdownMenuTrigger3, { asChild: true, children: trigger("view-sort", SORT_ICON, sortText, t("view.sort_label", { value: sortText }), open === "sort") }),
      jsx53(DropdownMenuContent3, { align: "end", children: sortItems })
    ] }),
    jsxs45(DropdownMenu3, { open: open === "group", onOpenChange: toggle("group"), children: [
      jsx53(DropdownMenuTrigger3, { asChild: true, children: trigger("view-group", GROUP_ICON, groupText, t("view.group_label", { value: t(`view.group.${value.group}`) }), open === "group") }),
      jsx53(DropdownMenuContent3, { align: "end", children: groupItems2 })
    ] })
  ] });
}
var DAY_S = 86400;
function dayOf(ts, tzOffsetMin) {
  return Math.floor((ts + tzOffsetMin * 60) / DAY_S);
}
function groupKeyOf(it, group2, tzOffsetMin) {
  switch (group2) {
    case "channel":
      return `c:${it.channel?.id ?? it.video.channel_id}`;
    case "folder":
      return `f:${it.channel?.folder_id ?? ""}`;
    case "day":
      return it.video.published_at == null ? "d:" : `d:${dayOf(it.video.published_at, tzOffsetMin)}`;
    case "kind":
      return `k:${it.video.is_short === true ? "short" : it.video.is_short === false ? "video" : "unknown"}`;
    default:
      return "";
  }
}
function runsOf(items, group2, tzOffsetMin) {
  const out = [];
  for (const it of items) {
    const key = groupKeyOf(it, group2, tzOffsetMin);
    const last = out[out.length - 1];
    if (last && last.key === key) last.items.push(it);
    else out.push({ key, id: `${key}#${out.length}`, items: [it] });
  }
  return out;
}
function capitalize(text2, locale) {
  return text2 ? text2.charAt(0).toLocaleUpperCase(locale) + text2.slice(1) : text2;
}
function dayLabel(day, tzOffsetMin, t, locale, nowMs = Date.now()) {
  const today2 = dayOf(Math.floor(nowMs / 1e3), tzOffsetMin);
  if (day === today2) return t("group.today");
  if (day === today2 - 1) return t("group.yesterday");
  const d = new Date(day * DAY_S * 1e3);
  const sameYear = d.getUTCFullYear() === new Date(today2 * DAY_S * 1e3).getUTCFullYear();
  const opts = { weekday: "long", day: "numeric", month: "long", timeZone: "UTC", ...sameYear ? {} : { year: "numeric" } };
  try {
    return capitalize(new Intl.DateTimeFormat(locale, opts).format(d), locale);
  } catch {
    return capitalize(new Intl.DateTimeFormat("en", opts).format(d), "en");
  }
}
var KIND_ICON = { video: "device-camera-video", short: "device-mobile", unknown: "question" };
function headInfo(run, group2, folders, tzOffsetMin, t, locale) {
  const first = run.items[0];
  const icon = (name) => jsx53(Codicon36, { name, size: 14, className: cx("feed-group-icon") });
  switch (group2) {
    case "channel": {
      const title = first.channel?.title ?? first.video.channel_title ?? "";
      return { label: title || t("group.no_channel"), lead: jsx53(ChannelAvatar, { title, thumb: first.channel?.thumb ?? null, size: 20 }) };
    }
    case "folder": {
      const id = first.channel?.folder_id ?? null;
      const name = id ? folders.get(id)?.name : null;
      return { label: id ? name ?? "…" : t("group.no_folder"), lead: icon(id ? "folder" : "folder-opened") };
    }
    case "day": {
      const ts = first.video.published_at;
      return { label: ts == null ? t("group.no_date") : dayLabel(dayOf(ts, tzOffsetMin), tzOffsetMin, t, locale), lead: icon("calendar") };
    }
    default: {
      const kind = run.key.slice(2);
      return { label: t(`group.kind.${kind}`), lead: icon(KIND_ICON[kind] ?? "question") };
    }
  }
}
var gridsIn = (root) => [...root.querySelectorAll('[role="grid"]')];
var cellsIn = (grid) => [...grid.querySelectorAll('[role="gridcell"]')];
function columnsIn(grid) {
  const rows = [...grid.querySelectorAll(':scope > [role="row"]')];
  if (!rows.length) return 1;
  const first = rows[0].getBoundingClientRect();
  if (first.width === 0 && first.height === 0) return 1;
  let n = 0;
  for (const r of rows) {
    if (Math.abs(r.getBoundingClientRect().top - first.top) > 2) break;
    n++;
  }
  return Math.max(1, n);
}
function crossGridKeys(e) {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const target = e.target;
  if (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
  const cell = target.closest('[role="gridcell"]');
  const grid = cell?.closest('[role="grid"]');
  if (!cell || !grid) return;
  const grids = gridsIn(e.currentTarget);
  const gi = grids.indexOf(grid);
  if (gi < 0) return;
  const cells = cellsIn(grid);
  const idx = cells.indexOf(cell);
  const cols = columnsIn(grid);
  const next = grids[gi + 1];
  const prev = grids[gi - 1];
  let to;
  switch (e.key) {
    case "ArrowRight":
    case "j":
      if (idx === cells.length - 1 && next) to = cellsIn(next)[0];
      break;
    case "ArrowLeft":
    case "k":
      if (idx === 0 && prev) to = cellsIn(prev).at(-1);
      break;
    case "ArrowDown":
      if (idx + cols >= cells.length && next) {
        const below = cellsIn(next);
        to = below[Math.min(idx % cols, below.length - 1)];
      }
      break;
    case "ArrowUp":
      if (idx - cols < 0 && prev) {
        const above = cellsIn(prev);
        const pc = columnsIn(prev);
        const lastRow = Math.floor((above.length - 1) / pc) * pc;
        to = above[Math.min(lastRow + idx % cols, above.length - 1)];
      }
      break;
    case "Home":
      if (gi > 0) to = cellsIn(grids[0])[0];
      break;
    case "End":
      if (gi < grids.length - 1) to = cellsIn(grids[grids.length - 1]).at(-1);
      break;
    default:
      return;
  }
  if (!to) return;
  e.preventDefault();
  e.stopPropagation();
  to.focus();
  to.scrollIntoView?.({ block: "nearest", inline: "nearest" });
}
function GroupedGrids({ runs, group: group2, folders, tzOffsetMin, locale, more, collapsed, onToggle, renderGrid }) {
  const t = useT("home");
  return jsx53("div", { className: cx("feed-groups"), "data-part": "feed-groups", "data-group-by": group2, onKeyDownCapture: crossGridKeys, children: runs.map((run, i) => {
    const info = headInfo(run, group2, folders, tzOffsetMin, t, locale);
    const open = !collapsed.has(run.key);
    const count2 = formatNumber(run.items.length, locale);
    const last = i === runs.length - 1;
    const countText2 = last && more ? t("group.count_more", { count: count2 }) : count2;
    const countHint = t("group.count_hint", { count: count2 });
    return jsxs45("section", { className: cx("feed-group"), "data-part": "feed-group", "data-group": run.key, "data-collapsed": open ? void 0 : "true", children: [
      jsx53("div", { className: cx("feed-group-head"), "data-part": "group-head", role: "heading", "aria-level": 3, children: jsxs45("button", { type: "button", className: cx("bare feed-group-toggle"), "aria-expanded": open, onClick: () => onToggle(run.key), children: [
        jsx53(Codicon36, { name: open ? "chevron-down" : "chevron-right", size: 12, className: cx("feed-group-caret") }),
        jsx53("span", { className: cx("feed-group-lead"), children: info.lead }),
        jsx53("span", { className: cx("feed-group-name t-head"), "data-part": "group-name", children: info.label }),
        jsx53("span", { className: cx("feed-group-count t-label num"), "data-part": "group-count", title: countHint, children: countText2 })
      ] }) }),
      open ? renderGrid(run, info.label) : null
    ] }, run.id);
  }) });
}

// desktop-src/pages/home/Welcome.tsx
import { Button as Button33, Codicon as Codicon37, Input as Input8, host as host23 } from "@hermes/plugin-sdk";
import { useEffect as useEffect38, useRef as useRef34, useState as useState38 } from "react";
import { Fragment as Fragment27, jsx as jsx54, jsxs as jsxs46 } from "react/jsx-runtime";
var AFTER_CHANNELS2 = ["GET /channels", "GET /tabs", "GET /status", "GET /feed", "GET /demo"];
var LINK_ERROR_ID = "home-link-error";
function linkErrorKey(error) {
  const api = toApiError(error);
  switch (api.code) {
    case "conflict": {
      const ch = api.details?.channel ?? null;
      return ch?.title ? { key: "welcome.errors.conflict", vars: { title: ch.title } } : { key: "welcome.errors.conflict_generic" };
    }
    case "invalid":
      return { key: "welcome.errors.invalid" };
    case "youtube_error":
      return { key: "welcome.errors.youtube_error" };
    case "timeout":
      return { key: "welcome.errors.timeout" };
    default:
      return { key: "" };
  }
}
function PasteCard({ onArriving }) {
  const t = useT("home");
  const tc2 = useT();
  const inputRef = useRef34(null);
  const [open, setOpen] = useState38(false);
  const [value, setValue] = useState38("");
  const [busy, setBusy] = useState38(false);
  const [error, setError] = useState38(null);
  useEffect38(() => {
    if (open) inputRef.current?.focus();
  }, [open]);
  const submit = (e) => {
    e?.preventDefault();
    const text2 = value.trim();
    if (!text2) {
      setError(t("welcome.errors.empty"));
      inputRef.current?.focus();
      return;
    }
    if (busy) return;
    setBusy(true);
    setError(null);
    restCall("POST /channels/add", { body: { url_or_handle: text2 } }).then(
      (channel) => {
        setBusy(false);
        setValue("");
        host23.notify({ kind: "success", message: t("welcome.link_added", { title: channel.title }) });
        onArriving({ kind: "channel", channels: 1, title: channel.title, since: Date.now() });
        void invalidateRest(...AFTER_CHANNELS2);
      },
      (err) => {
        setBusy(false);
        const { key, vars: vars2 } = linkErrorKey(err);
        setError(key ? t(key, vars2) : errorText(tc2, toApiError(err)));
        inputRef.current?.focus();
      }
    );
  };
  return jsxs46("article", { className: cx("path"), "data-part": "path-card", "data-primary": "false", "data-open": open ? "true" : void 0, children: [
    jsx54("div", { className: cx("path-top"), children: jsx54("span", { className: cx("path-icon"), "data-part": "path-icon", "aria-hidden": "true", children: jsx54(Codicon37, { name: "link", size: 20 }) }) }),
    jsx54("h3", { className: cx("path-title t-head"), "data-part": "path-title", children: t("welcome.link_title") }),
    open ? jsx54("form", { onSubmit: submit, noValidate: true, "data-part": "link-form", children: jsxs46(Stack, { gap: 2, align: "stretch", children: [
      jsx54(
        Input8,
        {
          ref: inputRef,
          name: "channel",
          type: "text",
          inputMode: "url",
          autoComplete: "off",
          spellCheck: false,
          value,
          placeholder: t("welcome.link_placeholder"),
          "aria-label": t("welcome.link_label"),
          "aria-invalid": error ? true : void 0,
          "aria-describedby": error ? LINK_ERROR_ID : void 0,
          onChange: (e) => {
            setValue(e.target.value);
            if (error) setError(null);
          }
        }
      ),
      error ? jsx54("p", { id: LINK_ERROR_ID, className: cx("t-label"), role: "alert", "data-part": "link-error", children: error }) : jsx54("p", { className: cx("path-hint t-label"), "data-part": "link-hint", children: t("welcome.link_hint") }),
      jsx54("div", { className: cx("path-foot"), "data-part": "path-foot", children: jsxs46(Button33, { type: "submit", variant: "outline", size: "sm", loading: busy, children: [
        jsx54(Codicon37, { name: "add", size: 14 }),
        t("welcome.link_submit")
      ] }) })
    ] }) }) : jsxs46(Fragment27, { children: [
      jsx54("p", { className: cx("path-desc t-body"), "data-part": "path-desc", children: t("welcome.link_desc") }),
      jsx54("div", { className: cx("path-foot"), "data-part": "path-foot", children: jsx54(Button33, { variant: "outline", size: "sm", "aria-expanded": false, onClick: () => setOpen(true), children: t("welcome.link_action") }) })
    ] })
  ] });
}
function ConnectedCard() {
  const t = useT("home");
  return jsxs46("article", { className: cx("path"), "data-part": "path-card", "data-primary": "false", "data-state": "connected", children: [
    jsx54("div", { className: cx("path-top"), children: jsx54("span", { className: cx("path-icon"), "data-part": "path-icon", "aria-hidden": "true", children: jsx54(Codicon37, { name: "pass", size: 20 }) }) }),
    jsx54("h3", { className: cx("path-title t-head"), "data-part": "path-title", children: t("welcome.connected_title") }),
    jsx54("p", { className: cx("path-desc t-body"), "data-part": "path-desc", children: t("welcome.connected_desc") })
  ] });
}
function Welcome({ onArriving, connected = false }) {
  const t = useT("home");
  const tc2 = useT();
  const [demoBusy, setDemoBusy] = useState38(false);
  const uiLocale = useUiLocale();
  const loadDemo = () => {
    if (demoBusy) return;
    setDemoBusy(true);
    restCall("POST /demo/load", { body: { ui_locale: uiLocale } }).then(
      (report) => {
        setDemoBusy(false);
        onArriving({ kind: "demo", channels: report.channels, since: Date.now() });
        restCall("POST /refresh", { body: { force: true } }).catch(() => void 0);
        void invalidateRest(...AFTER_CHANNELS2);
      },
      (error) => {
        setDemoBusy(false);
        host23.notify({
          kind: "error",
          message: t("welcome.demo_failed", { error: errorText(tc2, error instanceof TubeApiError ? error.toApiError() : toApiError(error)) })
        });
      }
    );
  };
  return jsxs46(Fragment27, { children: [
    jsx54(
      Hero,
      {
        icon: "play-circle",
        title: tc2("kit.welcome.title"),
        tagline: tc2("kit.welcome.tagline"),
        description: connected ? t("welcome.connected_lead") : t("welcome.lead")
      }
    ),
    jsxs46(PathGroup, { label: t("welcome.group"), children: [
      connected ? jsx54(ConnectedCard, {}) : jsx54(
        PathCard,
        {
          primary: true,
          recommended: true,
          icon: "plug",
          title: t("welcome.pair_title"),
          description: t("welcome.pair_desc"),
          actionLabel: t("welcome.pair_action"),
          onAction: () => openDialog("onboarding", { step: "pair" }),
          hint: t("welcome.pair_hint")
        }
      ),
      jsx54(PasteCard, { onArriving }),
      jsx54(
        PathCard,
        {
          icon: "beaker",
          title: t("welcome.demo_title"),
          description: t("welcome.demo_desc"),
          actionLabel: demoBusy ? t("welcome.demo_loading") : t("welcome.demo_action"),
          onAction: loadDemo,
          hint: t("welcome.demo_hint")
        }
      )
    ] })
  ] });
}

// desktop-src/pages/home/index.tsx
import { Fragment as Fragment28, jsx as jsx55, jsxs as jsxs47 } from "react/jsx-runtime";
var FAST_POLL_MS = 3e3;
var CLOCK_MS2 = 3e4;
var ARRIVING_MAX_MS = 18e4;
var SEARCH_DEBOUNCE_MS = 250;
var NARROW_PX = 560;
var SHORTCUTS = { ...GRID_SHORTCUTS, u: "up", d: "down", p: "playlist" };
var BUILTIN_TABS = /* @__PURE__ */ new Set(["all-new", "favorites"]);
var CODICON_NAME = /^[a-z][a-z0-9-]*$/;
var KIND_ICON2 = { category: "folder", channels: "account", theme: "sparkle", mixed: "layers" };
var BUILTIN_ICON = { "all-new": "inbox", favorites: "star-full" };
var DENSITY_ICON = { comfortable: "preview", compact: "extensions", list: "list-flat" };
var MORE_SKELETON = { comfortable: 4, compact: 6, list: 3 };
var NO_KEYS = /* @__PURE__ */ new Set();
function withOrder(tabs, order) {
  if (!order) return [...tabs];
  const pos = new Map(order.map((id, i) => [id, i]));
  const rank = (t, i) => pos.get(t.id) ?? order.length + i;
  return tabs.map((t, i) => [t, rank(t, i)]).sort((a, b) => a[1] - b[1]).map(([t]) => t);
}
function tabEmoji(tab) {
  return tab.icon && !CODICON_NAME.test(tab.icon) ? tab.icon : null;
}
function tabLabel(tab, t) {
  if (tab.builtin && BUILTIN_TABS.has(tab.id)) return t(`tabs.${tab.id}`);
  const emoji = tabEmoji(tab);
  return emoji && !tab.name.startsWith(emoji) ? `${emoji} ${tab.name}` : tab.name;
}
function tabIcon(tab) {
  if (tab.icon && CODICON_NAME.test(tab.icon)) return tab.icon;
  if (tab.builtin && BUILTIN_ICON[tab.id]) return BUILTIN_ICON[tab.id];
  if (tabEmoji(tab)) return null;
  return KIND_ICON2[tab.kind] ?? null;
}
function fold2(text2) {
  return text2.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}
function useDebounced(value, ms) {
  const [settled, setSettled] = useState39(value);
  useEffect39(() => {
    if (!value) {
      setSettled("");
      return;
    }
    const id = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return value ? settled : "";
}
function matches(item, needle) {
  if (!needle) return true;
  const hay = fold2(`${item.video.title} ${item.channel?.title ?? item.video.channel_title ?? ""} ${item.why?.label ?? ""}`);
  return needle.split(/\s+/).every((w) => hay.includes(w));
}
function featuredOf(items) {
  return items.find((it) => (it.is_new || it.channel?.favorite) && canFeature(it)) ?? null;
}
function canFeature(it) {
  return isVideoId(it.video.id) && it.video.is_short !== true;
}
function compactWhy(item) {
  const why = item.why;
  if (!why || why.via === "channel") return item;
  const head = why.label.split(/:\s/, 1)[0]?.trim() ?? "";
  const label = head && head.length < why.label.length && head.length <= 24 ? head : why.label;
  if (label === why.label && !why.detail) return item;
  return { ...item, why: { ...why, label, detail: null } };
}
function sinceText(ts, locale, now = Date.now()) {
  const d = new Date(ts * 1e3);
  const today2 = new Date(now);
  try {
    const time = new Intl.DateTimeFormat(locale, { timeStyle: "short" }).format(d);
    if (today2.toDateString() === d.toDateString()) return time;
    const yesterday = new Date(today2);
    yesterday.setDate(today2.getDate() - 1);
    if (yesterday.toDateString() === d.toDateString()) return `${new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(-1, "day")} ${time}`;
    return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(d);
  } catch {
    return d.toISOString();
  }
}
function useNarrow(limit) {
  const [el, setEl] = useState39(null);
  const [narrow, setNarrow] = useState39(false);
  useEffect39(() => {
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[entries.length - 1]?.contentRect?.width;
      if (typeof w === "number" && w > 0) setNarrow(w < limit);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [el, limit]);
  return [setEl, narrow];
}
function CardActions({ item, onAction, reactions }) {
  const tc2 = useT();
  const standard = useStandardQuickActions({
    watched: () => onAction("watched", item),
    later: () => onAction("later", item),
    archive: () => onAction("archive", item),
    state: item.state
  });
  const playlist = { id: "playlist", label: tc2("playlists.add"), icon: "list-unordered", shortcut: "p", onSelect: () => openPlaylistPicker(item) };
  const actions = reactions ? [
    ...standard,
    {
      id: "up",
      label: tc2("kit.actions.up"),
      hint: tc2(item.reaction === "up" ? "kit.actions.up_undo" : "kit.actions.up_do"),
      icon: "thumbsup",
      shortcut: "u",
      onSelect: () => onAction("up", item),
      pressed: item.reaction === "up"
    },
    {
      id: "down",
      label: tc2("kit.actions.down"),
      hint: tc2(item.reaction === "down" ? "kit.actions.down_undo" : "kit.actions.down_do"),
      icon: "thumbsdown",
      shortcut: "d",
      onSelect: () => onAction("down", item),
      pressed: item.reaction === "down"
    },
    playlist
  ] : [...standard, playlist];
  return jsx55(QuickActions, { actions });
}
function GoneSlot({ children, onUndo }) {
  const t = useT("home");
  const inGrid = useInGrid();
  return jsxs47("div", { className: cx("card-gone"), "data-part": "card-gone", children: [
    jsx55("div", { className: cx("card-gone-ghost"), "aria-hidden": "true", inert: true, children }),
    jsxs47("div", { className: cx("card-gone-note"), role: "status", children: [
      jsx55(Codicon38, { name: "archive", size: 14 }),
      jsx55("span", { className: cx("t-label"), children: t("gone.archived") }),
      jsx55(Button34, { variant: "ghost", size: "xs", "data-part": "gone-undo", tabIndex: inGrid ? -1 : void 0, onClick: onUndo, children: t("gone.undo") })
    ] })
  ] });
}
function useListSession(key) {
  const ref = useRef35(null);
  if (!ref.current || ref.current.key !== key) ref.current = { key, featured: null, touched: /* @__PURE__ */ new Set(), gone: /* @__PURE__ */ new Set() };
  return ref.current;
}
var NEW_TAB_ENTRIES = [
  { id: "category", icon: "folder", run: () => openDialog("tab-editor", { preset: { kind: "category" } }) },
  { id: "channels", icon: "account", run: () => openDialog("tab-editor", { preset: { kind: "channels" } }) },
  { id: "theme", icon: "sparkle", run: () => openDialog("theme", {}) },
  { id: "mixed", icon: "layers", run: () => openDialog("tab-editor", { preset: { kind: "mixed" } }) }
];
function NewTabMenu({ open, onOpenChange }) {
  const t = useT("home");
  return jsxs47(DropdownMenu4, { open, onOpenChange, children: [
    jsx55(DropdownMenuTrigger4, { asChild: true, children: jsxs47(Button34, { variant: "outline", size: "xs", className: cx("tab-add"), "data-part": "new-tab", "aria-label": t("actions.new_tab"), children: [
      jsx55(Codicon38, { name: "add", size: 14 }),
      jsx55("span", { className: cx("tab-add-label"), children: t("actions.new_tab") })
    ] }) }),
    jsx55(DropdownMenuContent4, { align: "end", children: NEW_TAB_ENTRIES.map((e) => jsxs47(DropdownMenuItem4, { "data-entry": e.id, onSelect: () => e.run(), children: [
      jsx55(Codicon38, { name: e.icon, size: 14 }),
      jsxs47(Stack, { gap: 0, children: [
        jsx55("span", { className: cx("t-body"), children: t(`new_tab.${e.id}`) }),
        jsx55("span", { className: cx("t-label"), children: t(`new_tab.${e.id}_desc`) })
      ] })
    ] }, e.id)) })
  ] });
}
function ThemeSlot({ compact }) {
  const t = useT("home");
  const tc2 = useT();
  const ai = useAiStatus();
  const onEnd = (end) => {
    const name = end.query;
    if (end.kind === "ready") {
      host24.notify({
        kind: "success",
        message: name ? t("theme_build.ready", { name }) : t("theme_build.ready_unnamed"),
        action: { label: t("theme_build.open_preview"), onClick: () => openDialog("theme", { jobId: end.jobId }) }
      });
      return;
    }
    const error = errorText(tc2, end.error);
    const params = end.params ?? (name ? { query: name } : null);
    host24.notify({
      kind: "error",
      message: name ? t("theme_build.failed", { name, error }) : t("theme_build.failed_unnamed", { error }),
      action: {
        label: t("theme_build.retry"),
        onClick: () => {
          if (!params) return openDialog("theme", {});
          void retryThemeBuild(params, name).then((started) => started ? void 0 : openDialog("theme", { query: name }));
        }
      }
    });
  };
  const build = useThemeBuild(onEnd);
  const now = useNowTicker(!!build);
  if (build) {
    const label2 = build.query ? t("theme_build.building", { name: build.query }) : t("theme_build.building_unnamed");
    const time = formatElapsed(now - build.startedAt);
    return jsx55(Tip4, { label: compact ? label2 : t("theme_build.building_tip"), children: jsxs47(Button34, { variant: "ghost", size: "xs", className: cx("tab-building"), "data-part": "theme-building", "data-job": build.jobId, "aria-label": `${label2} ${time}`, onClick: () => openDialog("theme", { jobId: build.jobId }), children: [
      jsx55(Codicon38, { name: "loading", size: 14, spinning: true }),
      compact ? null : jsx55("span", { className: cx("tab-building-label"), children: label2 }),
      jsx55("span", { className: cx("tab-building-time"), "data-part": "theme-building-time", children: time })
    ] }) });
  }
  const off = ai?.available === false;
  const label = t("theme_build.button");
  const button = jsxs47(Button34, { variant: "outline", size: "xs", className: cx("tab-theme"), "data-part": "new-theme", "aria-label": label, disabled: off, onClick: () => openDialog("theme", {}), children: [
    jsx55(Codicon38, { name: "wand", size: 14, className: cx("tab-theme-icon") }),
    compact ? null : jsx55("span", { className: cx("tab-theme-label"), children: label })
  ] });
  if (off)
    return jsx55(Tip4, { label: t("theme_build.no_ai"), children: jsx55("span", { className: cx("tab-theme-off"), "data-part": "new-theme-off", tabIndex: 0, children: button }) });
  return jsx55(Tip4, { label: compact ? label : t("theme_build.button_tip"), children: button });
}
function PaneToggle() {
  const tp = useT("panes");
  const shown = usePaneShown();
  if (shown === null) return null;
  const label = shown ? tp("toggle.hide") : tp("toggle.show");
  return jsx55(Tip4, { label, children: jsx55(Button34, { variant: "ghost", size: "icon-sm", "data-part": "pane-toggle", "aria-label": label, "aria-pressed": shown, onClick: togglePane, children: jsx55(Codicon38, { name: shown ? "layout-sidebar-right" : "layout-sidebar-right-off", size: 15 }) }) });
}
function FilterChip({ label, active, onToggle, icon }) {
  return jsxs47("button", { type: "button", className: cx("bare chip t-label"), "aria-pressed": active, "data-active": active ? "true" : void 0, onClick: onToggle, children: [
    jsx55(Codicon38, { name: active ? "check" : icon, size: 12, className: cx("chip-icon") }),
    jsx55("span", { className: cx("chip-label"), children: label })
  ] });
}
function DensityIcons({ value, onChange }) {
  const tc2 = useT();
  return jsx55("div", { className: cx("mode"), "data-part": "density-icons", role: "group", "aria-label": tc2("kit.density.label"), children: jsx55(Stack, { direction: "row", gap: 1, children: DENSITIES.map((d) => jsx55(
    Button34,
    {
      variant: value === d ? "secondary" : "ghost",
      size: "icon-xs",
      "aria-label": tc2(`kit.density.${d}`),
      title: tc2(`kit.density.${d}`),
      "aria-pressed": value === d,
      onClick: () => onChange(d),
      children: jsx55(Codicon38, { name: DENSITY_ICON[d], size: 14 })
    },
    d
  )) }) });
}
function MoreLoader({ onLoad, label, watchKey }) {
  const ref = useRef35(null);
  const cb = useRef35(onLoad);
  cb.current = onLoad;
  const supported = typeof IntersectionObserver !== "undefined";
  useEffect39(() => {
    const el = ref.current;
    if (!el || !supported) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) cb.current();
    }, { rootMargin: "0px 0px 800px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [supported, watchKey]);
  return jsx55("div", { ref, "data-part": "feed-more", children: supported ? null : jsx55(Button34, { variant: "outline", size: "sm", onClick: onLoad, children: label }) });
}
function scopeTab(scope, name) {
  return {
    id: `:${scope.kind}:${scope.id}`,
    name,
    kind: scope.kind === "folder" ? "category" : "channels",
    rules: {
      include: { folders: scope.kind === "folder" ? [scope.id] : [], tags: [], channels: scope.kind === "channel" ? [scope.id] : [], themes: [], lenses: [], all: false, favorites: false },
      exclude: { folders: [], tags: [], channels: [], shorts: false },
      filters: { only_new: false, per_channel: null, min_s: null, max_s: null },
      mode: "fresh"
    },
    icon: null,
    filters: {},
    sort: 0,
    builtin: false
  };
}
function HomePage() {
  return jsx55(HomeView, {});
}
function HomeView({
  initialTab,
  initialDensity,
  initialMenuOpen,
  initialFilter,
  initialQuery,
  initialActions,
  initialTabMenu,
  initialDelete,
  initialView,
  initialViewMenu
}) {
  const t = useT("home");
  const tc2 = useT();
  const locale = useLocale();
  const now = useNowTicker(true, CLOCK_MS2);
  const fmt = useCallback19((n) => formatNumber(n, locale), [locale]);
  const [density, setDensityState] = useState39(() => initialDensity ?? readPref(STORAGE_KEYS.density, "comfortable", isDensity));
  const [wantedTab, setWantedTab] = useState39(() => initialTab ?? readPref(STORAGE_KEYS.tab, null, isText));
  const setDensity = (d) => {
    setDensityState(d);
    writePref(STORAGE_KEYS.density, d);
  };
  const [viewMap, setViewMap] = useState39(() => {
    const stored = readViewMap();
    const first = initialFilter ? `:${initialFilter.kind}:${initialFilter.id}` : initialTab;
    return initialView && first ? { ...stored, [first]: initialView } : stored;
  });
  const tzOffsetMin = useMemo8(() => browserTzOffsetMin(), []);
  const [query, setQuery] = useState39(initialQuery ?? "");
  const searchText = useDebounced(query.trim(), SEARCH_DEBOUNCE_MS);
  const [newOnly, setNewOnly] = useState39(false);
  const [noShorts, setNoShorts] = useState39(false);
  const [seen2, setSeen] = useState39(false);
  const [arriving, setArriving] = useState39(null);
  const [kickedAt, setKickedAt] = useState39(null);
  const [menuOpen, setMenuOpen] = useState39(!!initialMenuOpen);
  const [paneFilter, setPaneFilter] = useState39(initialFilter ?? null);
  const [pendingTarget, setPendingTarget] = useState39(null);
  const [epoch, setEpoch] = useState39(0);
  const toolbarEl = useRef35(null);
  const [observeWidth, narrow] = useNarrow(NARROW_PX);
  const toolbarRef = useCallback19(
    (el) => {
      toolbarEl.current = el;
      observeWidth(el);
    },
    [observeWidth]
  );
  const resetFilters = () => {
    setQuery("");
    setNewOnly(false);
    setNoShorts(false);
    setSeen(false);
  };
  const link = usePaneLink({
    onTab: (id) => {
      setPaneFilter(null);
      setWantedTab(id);
      resetFilters();
    },
    onTarget: (target) => setPendingTarget(target)
  });
  const refreshingGuess = kickedAt != null;
  const tabsQ = useRest("GET /tabs", {});
  const statusQ = useRest("GET /status", {}, { refetchInterval: refreshingGuess || arriving ? FAST_POLL_MS : false });
  const status = statusQ.data;
  const totalChannels = typeof status?.channels_total === "number" ? status.channels_total : null;
  const subscribedCount = typeof status?.subscribed_total === "number" ? status.subscribed_total : null;
  const foldersQ = useRest("GET /folders", {}, { enabled: paneFilter?.kind === "folder" });
  const channelQ = useRest("GET /channels/{id}", { path: { id: paneFilter?.kind === "channel" ? paneFilter.id : "" } }, { enabled: paneFilter?.kind === "channel" });
  const [tabOrder, setTabOrder] = useState39(null);
  const [deletedTabs, setDeletedTabs] = useState39(/* @__PURE__ */ new Set());
  const [deletingId, setDeletingId] = useState39(initialDelete ?? null);
  const serverTabs = tabsQ.data ? tabsQ.data.items ?? [] : null;
  const tabs = useMemo8(
    () => serverTabs ? withOrder(serverTabs, tabOrder).filter((x) => !deletedTabs.has(x.id)) : null,
    [serverTabs, tabOrder, deletedTabs]
  );
  useEffect39(() => {
    if (tabOrder && serverTabs && serverTabs.map((x) => x.id).join("\n") === withOrder(serverTabs, tabOrder).map((x) => x.id).join("\n")) setTabOrder(null);
  }, [serverTabs, tabOrder]);
  const tabId = tabs ? wantedTab === LATER_TAB || wantedTab === PLAYLISTS_TAB || wantedTab && tabs.some((x) => x.id === wantedTab) ? wantedTab : tabs[0]?.id ?? LATER_TAB : null;
  const onPlaylists = !paneFilter && tabId === PLAYLISTS_TAB;
  useEffect39(() => {
    if (!pendingTarget || !tabs) return;
    setPendingTarget(null);
    const exact = exactTabFor(pendingTarget, tabs);
    resetFilters();
    if (exact) {
      setPaneFilter(null);
      setWantedTab(exact);
    } else {
      setPaneFilter({ kind: pendingTarget.kind, id: pendingTarget.id });
    }
  }, [pendingTarget, tabs]);
  const filterName = paneFilter?.kind === "folder" ? foldersQ.data?.items?.find((f) => f.id === paneFilter.id)?.name ?? "" : paneFilter?.kind === "channel" ? channelQ.data?.channel?.title ?? "" : "";
  const activeId = paneFilter ? null : tabId;
  const activeTab = paneFilter ? scopeTab(paneFilter, filterName) : tabs?.find((x) => x.id === activeId) ?? null;
  const onlyNewTab = !paneFilter && !!activeTab?.rules?.filters?.only_new;
  const isWelcome = totalChannels === 0 && !arriving;
  const source = isWelcome ? null : paneFilter ? { kind: "scope", scope: paneFilter } : !activeId || activeId === PLAYLISTS_TAB ? null : activeId === LATER_TAB ? { kind: "later" } : seen2 && onlyNewTab && activeTab ? { kind: "seen", tabId: activeId, rules: activeTab.rules } : { kind: "tab", tabId: activeId };
  const viewKey = paneFilter ? `:${paneFilter.kind}:${paneFilter.id}` : activeId;
  const groupChoices = groupsFor(paneFilter, paneFilter ? null : activeTab);
  const listView = effectiveView((viewKey ? viewMap[viewKey] : void 0) ?? DEFAULT_VIEW, groupChoices);
  const orderable = serverOrder(source);
  const order = orderable ? { ...listView, tzOffsetMin } : null;
  const grouping = order?.group ?? "none";
  const setListView = (next) => {
    if (!viewKey) return;
    setViewMap((m) => ({ ...m, [viewKey]: next }));
    writePref(STORAGE_KEYS.view, { ...readViewMap(), [viewKey]: next });
  };
  const feed = useFeed(source, { refetchInterval: arriving ? FAST_POLL_MS : false, q: searchText, order });
  const remoteSearch = serverSearch(source);
  const actions = useVideoActions(t, tc2);
  const reads = useMarkRead(t, tc2);
  const refreshing = !!status?.refresh_running || refreshingGuess;
  const refresh2 = useCallback19(() => {
    setKickedAt(Date.now());
    setEpoch((e) => e + 1);
    restCall("POST /refresh", { body: { force: true } }).then(
      (r) => {
        if (r.result === "skipped") {
          setKickedAt(null);
          host24.notify({ kind: "info", message: t("toast.refresh_skipped") });
        }
        void invalidateRest("GET /status");
      },
      (error) => {
        setKickedAt(null);
        host24.notify({ kind: "error", message: t("toast.refresh_failed", { error: errorText(tc2, toApiError(error)) }) });
      }
    );
  }, [t, tc2]);
  const prevRunning = useRef35(void 0);
  const prevRss = useRef35(void 0);
  useEffect39(() => {
    if (!status) return;
    const wasRunning = prevRunning.current;
    const lastRss = prevRss.current;
    prevRunning.current = status.refresh_running;
    prevRss.current = status.last_rss_at;
    const finished = wasRunning === true && !status.refresh_running;
    if (finished) setKickedAt(null);
    if (finished || lastRss !== void 0 && lastRss !== status.last_rss_at) void invalidateRest("GET /feed", "POST /feed/preview");
  }, [status]);
  useEffect39(() => {
    if (kickedAt == null) return;
    const id = setTimeout(() => setKickedAt(null), 15e3);
    return () => clearTimeout(id);
  }, [kickedAt]);
  useEffect39(() => {
    if (!arriving) return;
    const age = now - arriving.since;
    if (age > ARRIVING_MAX_MS || feed.items.length > 0 && status && !status.refresh_running && age > 8e3) setArriving(null);
  }, [arriving, now, feed.items.length, status]);
  useEffect39(() => {
    if (!arriving) return;
    const id = setTimeout(() => setArriving((a) => a === arriving ? null : a), ARRIVING_MAX_MS);
    return () => clearTimeout(id);
  }, [arriving]);
  const selectTab = (id) => {
    setPaneFilter(null);
    setWantedTab(id);
    writePref(STORAGE_KEYS.tab, id);
    link.noteTab(id);
    resetFilters();
  };
  useNavDetail("home", activeId);
  useNavRestore("home", (id) => {
    if (id !== activeId && tabItems?.some((x) => x.id === id)) selectTab(id);
  });
  const reorderTabs = (ids) => {
    setTabOrder(ids);
    restCall("POST /tabs/reorder", { body: { ids } }).then(
      () => void invalidateRest("GET /tabs"),
      (error) => {
        setTabOrder(null);
        void invalidateRest("GET /tabs");
        host24.notify({ kind: "error", message: t("toast.reorder_failed", { error: errorText(tc2, toApiError(error)) }) });
      }
    );
  };
  const moveTab = (id, delta) => {
    const ids = (tabs ?? []).map((x) => x.id);
    const i = ids.indexOf(id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= ids.length) return;
    ids.splice(i, 1);
    ids.splice(j, 0, id);
    reorderTabs(ids);
  };
  const tabMenu = (id) => {
    const list = tabs ?? [];
    const i = list.findIndex((x) => x.id === id);
    if (i < 0) return null;
    const tab = list[i];
    const entries = [
      { id: "edit", label: t("tab_menu.edit"), icon: "edit", onSelect: () => openDialog("tab-editor", { tabId: id }) },
      { id: "move_left", label: t("tab_menu.move_left"), icon: "arrow-left", disabled: i === 0, onSelect: () => moveTab(id, -1) },
      { id: "move_right", label: t("tab_menu.move_right"), icon: "arrow-right", disabled: i === list.length - 1, onSelect: () => moveTab(id, 1) }
    ];
    if (!tab.builtin) entries.push({ id: "delete", label: t("tab_menu.delete"), icon: "trash", destructive: true, onSelect: () => setDeletingId(id) });
    return entries;
  };
  const deleting = deletingId ? tabs?.find((x) => x.id === deletingId) ?? null : null;
  const deletingName = deleting ? tabLabel(deleting, t) : "";
  const confirmDelete = async () => {
    const tab = deleting;
    if (!tab) return;
    const list = tabs ?? [];
    const i = list.findIndex((x) => x.id === tab.id);
    const neighbor = list[i + 1]?.id ?? list[i - 1]?.id ?? LATER_TAB;
    const name = tabLabel(tab, t);
    let result;
    try {
      result = await restCall("DELETE /tabs/{id}", { path: { id: tab.id } });
    } catch (error) {
      throw new Error(t("tab_menu.delete_failed", { error: errorText(tc2, toApiError(error)) }));
    }
    setDeletedTabs((s) => new Set(s).add(tab.id));
    setTabOrder((o) => o ? o.filter((x) => x !== tab.id) : o);
    if (tabId === tab.id && !paneFilter) selectTab(neighbor);
    void invalidateRest("GET /tabs", "GET /status");
    const changeId = result?.change_id;
    host24.notify({
      kind: "success",
      message: t("toast.tab_deleted", { name }),
      durationMs: UNDO_MS3,
      ...typeof changeId === "number" ? {
        action: {
          label: t("toast.undo"),
          onClick: () => {
            restCall("POST /changes/{id}/undo", { path: { id: changeId } }).then(
              () => {
                setDeletedTabs((s) => {
                  const n = new Set(s);
                  n.delete(tab.id);
                  return n;
                });
                void invalidateRest("GET /tabs", "GET /status");
              },
              (error) => host24.notify({ kind: "error", message: t("toast.undo_failed", { error: errorText(tc2, toApiError(error)) }) })
            );
          }
        }
      } : {}
    });
  };
  const countByTab = useMemo8(() => {
    const m = /* @__PURE__ */ new Map();
    for (const c of status?.new_by_tab ?? []) m.set(c.tab_id, c.count);
    return m;
  }, [status]);
  const tabItems = tabs ? [
    ...tabs.map((tab) => ({
      id: tab.id,
      label: tabLabel(tab, t),
      icon: tabIcon(tab),
      count: reads.read.has(tab.id) ? null : countByTab.get(tab.id) ?? null
    })),
    { id: LATER_TAB, label: t("tabs.later"), icon: "clock" },
    { id: PLAYLISTS_TAB, label: t("tabs.playlists"), icon: "list-unordered" }
  ] : null;
  const activeLabel = paneFilter ? filterName : activeId === LATER_TAB ? t("tabs.later") : activeId === PLAYLISTS_TAB ? t("tabs.playlists") : activeTab ? tabLabel(activeTab, t) : "";
  const readKey = activeTab?.id ?? null;
  const readActive = !!readKey && reads.read.has(readKey);
  const typed = query.trim();
  const localNeedle = remoteSearch ? "" : fold2(typed);
  const searching = !!typed;
  const chips = newOnly || noShorts;
  const filtering = searching || chips;
  const sessionKey = JSON.stringify([source, searchText, newOnly, noShorts, seen2, density, epoch, order]);
  const session = useListSession(sessionKey);
  const [collapsedRaw, setCollapsed] = useState39(() => ({ key: sessionKey, keys: /* @__PURE__ */ new Set() }));
  const collapsed = collapsedRaw.key === sessionKey ? collapsedRaw.keys : NO_KEYS;
  const toggleGroup = (k) => setCollapsed((c) => {
    const keys = new Set(c.key === sessionKey ? c.keys : NO_KEYS);
    if (keys.has(k)) keys.delete(k);
    else keys.add(k);
    return { key: sessionKey, keys };
  });
  const shownGrouping = useRef35(grouping);
  if (!feed.reordering && !feed.pending) shownGrouping.current = grouping;
  const drawGroup = feed.reordering ? shownGrouping.current : grouping;
  const groupFoldersQ = useRest("GET /folders", {}, { enabled: grouping === "folder" || drawGroup === "folder" });
  const folderById = useMemo8(() => new Map((groupFoldersQ.data?.items ?? []).map((f) => [f.id, f])), [groupFoldersQ.data]);
  const isGone = (it) => session.gone.has(it.video.id) && actions.isHidden(it);
  const shown = feed.items.filter((it) => !actions.isHidden(it) || session.gone.has(it.video.id)).map((it) => {
    const v = actions.view(it);
    return readActive && v.is_new ? { ...v, is_new: false } : v;
  });
  const visible = shown.filter(
    (it) => matches(it, localNeedle) && (!newOnly || it.is_new || session.touched.has(it.video.id)) && (!noShorts || !it.video.is_short)
  );
  let featured = null;
  if (density === "comfortable" && !filtering && drawGroup === "none") {
    const pinned = session.touched.size && session.featured ? visible.find((it) => it.video.id === session.featured && canFeature(it)) : void 0;
    featured = pinned ?? featuredOf(visible.filter((it) => !isGone(it)));
    session.featured = featured?.video.id ?? null;
  }
  const resultCount = !filtering ? null : feed.searching || feed.reordering ? null : remoteSearch && searching && !noShorts ? newOnly ? feed.fresh : feed.total : visible.length;
  const gridItems = featured ? visible.filter((it) => it !== featured) : visible;
  const playFrom = (it) => openVideo(it.video.id, { item: it, list: (featured ? [featured, ...gridItems] : gridItems).filter((x) => !isGone(x)), source: activeLabel });
  const variant = cardVariantFor(density);
  const reactions = density !== "compact";
  const onAction = (a, item) => {
    if (!isVideoAction(a)) return;
    session.touched.add(item.video.id);
    if (a === "archive" && item.state !== "archived") session.gone.add(item.video.id);
    actions.run(a, item);
  };
  const onKeyAction = (a, item) => {
    if (a === "playlist" && !isGone(item)) return openPlaylistPicker(item);
    if (!isVideoAction(a) || isGone(item) && a !== "archive") return;
    session.touched.add(item.video.id);
    actions.run(a, item);
  };
  const initialDone = useRef35(false);
  useEffect39(() => {
    if (initialDone.current || !initialActions?.length || !visible.length) return;
    initialDone.current = true;
    for (const [a, i] of initialActions) if (visible[i]) onAction(a, visible[i]);
  });
  const cardFor = (it, v, withReactions) => {
    const cardEl = jsx55(VideoCard, { item: v === "compact" ? compactWhy(it) : it, variant: v, onOpen: () => playFrom(it), actions: jsx55(CardActions, { item: it, onAction, reactions: withReactions }) });
    return isGone(it) ? jsx55(GoneSlot, { onUndo: () => onAction("archive", it), children: cardEl }) : cardEl;
  };
  const focusSearch = () => toolbarEl.current?.querySelector("input")?.focus();
  const gridOf = (items, label) => jsx55(
    Grid,
    {
      items,
      getKey: (it) => it.video.id,
      label,
      density,
      shortcuts: SHORTCUTS,
      onAction: onKeyAction,
      onOpen: (it) => {
        if (!isGone(it)) playFrom(it);
      },
      onSearch: focusSearch,
      renderItem: (it) => cardFor(it, variant, reactions)
    }
  );
  const clearFilters = () => {
    setQuery("");
    setNewOnly(false);
    setNoShorts(false);
  };
  const markRead = () => {
    if (paneFilter) reads.mark(`:${paneFilter.kind}:${paneFilter.id}`, { kind: paneFilter.kind, id: paneFilter.id }, activeLabel);
    else if (activeTab) reads.mark(activeTab.id, readScopeOf(activeTab), activeLabel);
  };
  const neverPaired = useNeverPaired(!isWelcome);
  const demoLoaded = useDemoLoaded();
  const bannerKind = pickBanner2({ status, subscribed: subscribedCount, arriving: !!arriving, neverPaired });
  const rssDetail = bannerKind === "rss_down" && status && status.rss_fallback_channels > 0 ? t("banner.rss_fallback", { count: fmt(status.rss_fallback_channels) }) : null;
  let banner = null;
  if (bannerKind === "arriving" && arriving) {
    banner = jsx55(Banner, { tone: "info", icon: "sync", children: arriving.kind === "demo" ? t("banner.demo_arriving", { count: fmt(feed.total ?? 0), channels: fmt(arriving.channels) }) : t("banner.channel_arriving", { title: arriving.title ?? "" }) });
  } else if (bannerKind === "rss_down" && status?.rss_down_since != null) {
    banner = // the technical detail (how many channels come through the channel page) goes in the "Try again" tooltip
    jsx55(Banner, { tone: "warning", action: { label: t("banner.retry"), onClick: refresh2, title: rssDetail ?? void 0 }, children: jsx55("span", { "data-part": "rss-down", children: t(status.rss_fallback_channels > 0 ? "banner.rss_down" : "banner.rss_down_stale", { time: sinceText(status.rss_down_since, locale, now) }) }) });
  } else if (bannerKind === "ext_not_paired") {
    banner = jsx55(Banner, { tone: "info", icon: "extensions", action: { label: t("banner.connect"), onClick: () => openDialog("onboarding", { step: "pair" }) }, children: t("banner.ext_not_paired") });
  } else if (bannerKind === "ext_disconnected") {
    banner = jsx55(Banner, { tone: "info", icon: "debug-disconnect", action: { label: t("banner.reconnect"), onClick: () => openDialog("onboarding", { step: "pair" }) }, children: t("banner.ext_disconnected") });
  }
  const strip = withDemoNotice(demoLoaded, banner);
  if (isWelcome && !(!tabs && tabsQ.error)) {
    return jsx55(SectionFrame, { current: "home", children: jsx55(Page, { narrow: true, banner: strip, children: jsx55(Welcome, { onArriving: setArriving, connected: (status?.devices_online ?? 0) > 0 }) }) });
  }
  let subtitle = " ";
  if (status) {
    const when = refreshing ? t("subtitle.refreshing") : status.last_rss_at ? t("subtitle.updated", { when: formatRelative(status.last_rss_at, now, locale) }) : t("subtitle.never");
    subtitle = `${t("subtitle.new", { count: fmt(status.new_total) })} · ${when}`;
  } else if (statusQ.error) {
    subtitle = t("subtitle.status_error");
  }
  const headerActions = jsxs47(Fragment28, { children: [
    jsx55(PaneToggle, {}),
    jsxs47(Button34, { variant: "outline", size: "sm", loading: refreshing, onClick: refresh2, "aria-label": t("actions.refresh"), children: [
      jsx55(Codicon38, { name: "refresh", size: 14 }),
      t("actions.refresh")
    ] })
  ] });
  const toolbar = tabItems && tabId ? jsx55(
    TabBar,
    {
      tabs: tabItems,
      value: activeId ?? "",
      onChange: selectTab,
      label: t("tabs.label"),
      addSlot: jsxs47(Fragment28, { children: [
        jsx55(NewTabMenu, { open: menuOpen, onOpenChange: setMenuOpen }),
        jsx55(ThemeSlot, { compact: narrow })
      ] }),
      onReorder: reorderTabs,
      reorderable: (id) => id !== LATER_TAB && id !== PLAYLISTS_TAB,
      menu: tabMenu,
      defaultMenuTab: initialTabMenu
    }
  ) : tabsQ.error ? null : jsx55(TabBarSkeleton, { count: 5 });
  const filterRow = paneFilter ? jsx55("div", { "data-part": "pane-filter", role: "status", children: jsxs47(Stack, { direction: "row", gap: 2, wrap: true, children: [
    jsxs47("span", { className: cx("chip t-label"), "data-part": "pane-filter-chip", "data-active": "true", children: [
      jsx55(Codicon38, { name: paneFilter.kind === "folder" ? "folder" : "account", size: 12, className: cx("chip-icon") }),
      jsx55("span", { className: cx("chip-label"), children: t("pane_filter.label", { name: filterName || "…" }) }),
      jsx55("button", { type: "button", className: cx("bare chip-remove"), "data-part": "pane-filter-clear", "aria-label": t("pane_filter.clear"), title: t("pane_filter.clear"), onClick: () => setPaneFilter(null), children: jsx55(Codicon38, { name: "close", size: 10 }) })
    ] }),
    jsxs47(
      Button34,
      {
        variant: "ghost",
        size: "xs",
        "data-part": "pane-filter-create",
        onClick: () => openDialog("tab-editor", {
          preset: paneFilter.kind === "folder" ? { name: filterName, kind: "category", rules: { include: { folders: [paneFilter.id] } } } : { name: filterName, kind: "channels", rules: { include: { channels: [paneFilter.id] } } }
        }),
        children: [
          jsx55(Codicon38, { name: "add", size: 13 }),
          t("pane_filter.create_tab")
        ]
      }
    )
  ] }) }) : null;
  const filterBar = jsx55("div", { ref: toolbarRef, children: jsx55(
    Toolbar,
    {
      end: jsxs47(Fragment28, { children: [
        jsx55(OpenModeSwitch, { compact: narrow }),
        orderable ? jsx55(ViewControls, { value: listView, groups: groupChoices, onChange: setListView, narrow, initialOpen: initialViewMenu }) : null,
        narrow ? jsx55(DensityIcons, { value: density, onChange: setDensity }) : jsx55(ModeSwitch, { value: density, onChange: setDensity })
      ] }),
      children: jsxs47(
        FilterBar,
        {
          query,
          onQueryChange: setQuery,
          placeholder: t("filters.search"),
          resultCount,
          onClear: filtering ? clearFilters : void 0,
          children: [
            activeId !== LATER_TAB ? jsx55(FilterChip, { icon: "circle-filled", label: t("filters.new_only"), active: newOnly, onToggle: () => setNewOnly((v) => !v) }) : null,
            jsx55(FilterChip, { icon: "device-mobile", label: t("filters.no_shorts"), active: noShorts, onToggle: () => setNoShorts((v) => !v) }),
            onlyNewTab ? jsx55(FilterChip, { icon: "eye", label: t("filters.show_seen"), active: seen2, onToggle: () => setSeen((v) => !v) }) : null
          ]
        }
      )
    }
  ) });
  const searchEmpty = jsx55("div", { "data-part": "search-empty", children: jsx55(
    EmptyView,
    {
      compact: true,
      icon: "search",
      title: searching ? t("empty.search_title", { query: typed }) : t("empty.filter_title"),
      description: searching ? remoteSearch ? t("empty.search_desc") : t("empty.search_loaded_desc", { query: typed }) : t("empty.filter_desc"),
      action: jsx55(Button34, { variant: "outline", size: "sm", onClick: clearFilters, children: searching && chips ? t("empty.clear") : searching ? t("empty.clear_search") : t("empty.clear_filters") })
    }
  ) });
  const unknownChannels = totalChannels === null && !statusQ.error;
  let body;
  if (!tabs && tabsQ.error) {
    body = jsx55(ErrorView, { error: tabsQ.error, onRetry: () => void tabsQ.refetch() });
  } else if (onPlaylists) {
    body = jsx55(PlaylistsView, { density, onBrowse: () => selectTab(tabs?.[0]?.id ?? "all-new") });
  } else if (!tabs || feed.pending || !feed.items.length && !feed.error && !searching && (arriving || unknownChannels)) {
    body = jsxs47(Fragment28, { children: [
      filterRow,
      jsx55(GridSkeleton, { density, count: density === "list" ? 6 : 8, label: t("feed.loading") })
    ] });
  } else if (feed.error) {
    body = jsxs47(Fragment28, { children: [
      filterRow,
      searching ? filterBar : null,
      jsx55(ErrorView, { error: feed.error, onRetry: feed.refetch })
    ] });
  } else if (!shown.length && !searching) {
    body = jsxs47(Fragment28, { children: [
      filterRow,
      tabEmpty()
    ] });
  } else {
    body = jsxs47(Fragment28, { children: [
      filterRow,
      filterBar,
      featured ? jsx55(Section, { title: t("sections.featured"), children: jsx55("div", { "data-part": "featured-slot", children: cardFor(featured, "featured", true) }) }) : null,
      jsxs47(
        Section,
        {
          title: activeLabel,
          actions: jsxs47(Stack, { direction: "row", gap: 3, align: "center", children: [
            feed.searching ? jsx55("span", { className: cx("t-label"), "data-part": "feed-searching", "aria-live": "polite", children: t("feed.searching") }) : feed.reordering ? jsx55("span", { className: cx("t-label"), "data-part": "feed-reordering", "aria-live": "polite", children: t("feed.reordering") }) : feed.total != null ? jsx55("span", { className: cx("t-label num"), children: t("feed.count", { count: fmt(feed.total) }) }) : null,
            activeId !== LATER_TAB && canMarkRead(activeTab) ? jsxs47(Button34, { variant: "ghost", size: "xs", onClick: markRead, children: [
              jsx55(Codicon38, { name: "check-all", size: 13 }),
              t("actions.mark_read")
            ] }) : null
          ] }),
          children: [
            gridItems.length && drawGroup !== "none" ? jsx55(
              GroupedGrids,
              {
                runs: runsOf(gridItems, drawGroup, tzOffsetMin),
                group: drawGroup,
                folders: folderById,
                tzOffsetMin,
                locale,
                more: feed.hasMore,
                collapsed,
                onToggle: toggleGroup,
                renderGrid: (run, name) => gridOf(run.items, t("feed.group_label", { tab: activeLabel, group: name }))
              }
            ) : gridItems.length ? gridOf(gridItems, t("feed.label", { tab: activeLabel })) : filtering && !feed.searching && !feed.reordering ? searchEmpty : null,
            feed.loadingMore ? jsx55(GridSkeleton, { density, count: MORE_SKELETON[density], label: t("feed.loading_more") }) : null,
            feed.moreError ? jsx55(ErrorView, { compact: true, title: t("feed.more_error"), error: feed.moreError, onRetry: feed.loadMore }) : null,
            feed.hasMore && !feed.loadingMore && !feed.moreError ? jsx55(
              MoreLoader,
              {
                onLoad: feed.loadMore,
                label: t("feed.load_more"),
                watchKey: `${source ? JSON.stringify(source) : ""}:${seen2}:${searchText}:${JSON.stringify(order)}:${feed.items.length}:${visible.length}`
              }
            ) : null
          ]
        }
      )
    ] });
  }
  function tabEmpty() {
    if (activeId === LATER_TAB) {
      return jsx55(
        EmptyView,
        {
          icon: "clock",
          title: t("empty.later_title"),
          description: t("empty.later_desc"),
          action: jsx55(Button34, { variant: "outline", size: "sm", onClick: () => selectTab(tabs?.[0]?.id ?? "all-new"), children: t("empty.see_all") })
        }
      );
    }
    const first = tabs?.[0]?.id;
    const canSeeAll = !!first && (!!paneFilter || activeId !== first);
    const canShowSeen = onlyNewTab && !seen2;
    return jsx55(
      EmptyView,
      {
        icon: refreshing ? "sync" : "check-all",
        title: refreshing ? t("empty.refreshing_title") : t("empty.tab_title"),
        description: t("empty.tab_desc", { tab: activeLabel }),
        action: jsxs47(Stack, { direction: "row", gap: 2, wrap: true, justify: "end", children: [
          canSeeAll ? jsx55(Button34, { variant: "outline", size: "sm", onClick: () => selectTab(first), children: t("empty.see_all") }) : null,
          canShowSeen ? jsx55(Button34, { variant: "outline", size: "sm", onClick: () => setSeen(true), children: t("empty.show_seen") }) : null,
          !canSeeAll && !canShowSeen ? jsx55(Button34, { variant: "outline", size: "sm", onClick: refresh2, loading: refreshing, children: t("actions.refresh") }) : null
        ] })
      }
    );
  }
  return (
    // section selector (Subscriptions · Manage · Cleanup), the same on all three screens
    jsx55(SectionFrame, { current: "home", children: jsxs47(Page, { title: t("title"), subtitle, actions: headerActions, toolbar, banner: strip, children: [
      body,
      jsx55(PlaylistPicker, {}),
      jsx55(
        ConfirmDialog2,
        {
          open: !!deleting,
          onClose: () => setDeletingId(null),
          onConfirm: confirmDelete,
          title: t("tab_menu.delete_title", { name: deletingName }),
          description: t("tab_menu.delete_desc"),
          confirmLabel: t("tab_menu.delete_confirm"),
          cancelLabel: t("tab_menu.delete_cancel"),
          destructive: true
        }
      )
    ] }) })
  );
}

// desktop-src/pages/manage/index.tsx
import { Button as Button38, Codicon as Codicon44, useQuery as useQuery3 } from "@hermes/plugin-sdk";
import { useCallback as useCallback22, useEffect as useEffect42, useLayoutEffect as useLayoutEffect6, useMemo as useMemo11, useRef as useRef41, useState as useState46 } from "react";

// desktop-src/pages/manage/Batch.tsx
import { Button as Button36, Codicon as Codicon40 } from "@hermes/plugin-sdk";
import { useState as useState41 } from "react";

// desktop-src/pages/manage/Picker.tsx
import { Button as Button35, Codicon as Codicon39 } from "@hermes/plugin-sdk";
import { useEffect as useEffect40, useId as useId8, useLayoutEffect as useLayoutEffect4, useMemo as useMemo9, useRef as useRef36, useState as useState40 } from "react";

// desktop-src/pages/manage/model.ts
var RELATION_FILTERS = ["active", "subscribed", "followed", "ex", "ignored"];
var STALE_MONTHS = [3, 6, 12];
var DEFAULT_FILTERS = {
  q: "",
  folder: null,
  tag: null,
  relation: "active",
  favorite: false,
  muted: false,
  staleMonths: null
};
function activeChips(f) {
  const out = [];
  if (f.folder) out.push("folder");
  if (f.tag) out.push("tag");
  if (f.relation !== "active") out.push("relation");
  if (f.favorite) out.push("favorite");
  if (f.muted) out.push("muted");
  if (f.staleMonths) out.push("stale");
  return out;
}
function clearChip(f, chip) {
  switch (chip) {
    case "folder":
      return { ...f, folder: null };
    case "tag":
      return { ...f, tag: null };
    case "relation":
      return { ...f, relation: "active" };
    case "favorite":
      return { ...f, favorite: false };
    case "muted":
      return { ...f, muted: false };
    case "stale":
      return { ...f, staleMonths: null };
  }
}
function hasFilters(f) {
  return f.q.trim() !== "" || activeChips(f).length > 0;
}
function normalize(text2) {
  return text2.normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase().trim();
}
function inRelation(relation, filter) {
  if (filter === "active") return relation === "subscribed" || relation === "followed";
  return relation === filter;
}
function folderDescendants(folders, id) {
  const children = /* @__PURE__ */ new Map();
  for (const f of folders) {
    if (!f.parent_id) continue;
    const list = children.get(f.parent_id) ?? [];
    list.push(f.id);
    children.set(f.parent_id, list);
  }
  const out = /* @__PURE__ */ new Set([id]);
  const stack = [id];
  while (stack.length) {
    for (const c of children.get(stack.pop()) ?? []) {
      if (out.has(c)) continue;
      out.add(c);
      stack.push(c);
    }
  }
  return out;
}
var MONTH_S = 30 * 86400;
function applyFilters(rows, f, ctx) {
  const known = new Set(ctx.folders.map((x) => x.id));
  const inFolder = f.folder && f.folder !== "none" ? folderDescendants(ctx.folders, f.folder) : null;
  const words = normalize(f.q).split(/\s+/).filter(Boolean);
  const staleBefore = f.staleMonths ? ctx.nowS - f.staleMonths * MONTH_S : null;
  return rows.filter(({ channel: c }) => {
    if (!inRelation(c.relation, f.relation)) return false;
    if (f.folder === "none" && c.folder_id && known.has(c.folder_id)) return false;
    if (inFolder && !(c.folder_id && inFolder.has(c.folder_id))) return false;
    if (f.tag && !c.tag_ids.includes(f.tag)) return false;
    if (f.favorite && !c.favorite) return false;
    if (f.muted && !c.muted) return false;
    if (staleBefore !== null && !(c.last_video_at != null && c.last_video_at < staleBefore)) return false;
    if (words.length) {
      const hay = normalize(`${c.title} ${c.handle ?? ""}`);
      if (!words.every((w) => hay.includes(w))) return false;
    }
    return true;
  });
}
function folderCounts(rows, folders) {
  const parent = new Map(folders.map((f) => [f.id, f.parent_id]));
  const out = /* @__PURE__ */ new Map([["all", rows.length], ["none", 0]]);
  for (const f of folders) out.set(f.id, 0);
  for (const { channel: c } of rows) {
    if (!c.folder_id || !parent.has(c.folder_id)) {
      out.set("none", (out.get("none") ?? 0) + 1);
      continue;
    }
    const seen2 = /* @__PURE__ */ new Set();
    for (let id = c.folder_id; id && !seen2.has(id); id = parent.get(id)) {
      seen2.add(id);
      out.set(id, (out.get(id) ?? 0) + 1);
    }
  }
  return out;
}
function folderTree(folders) {
  const known = new Set(folders.map((f) => f.id));
  const byParent = /* @__PURE__ */ new Map();
  for (const f of folders) {
    const p = f.parent_id && known.has(f.parent_id) ? f.parent_id : null;
    const list = byParent.get(p) ?? [];
    list.push(f);
    byParent.set(p, list);
  }
  for (const list of byParent.values())
    list.sort((a, b) => Number(b.favorite === true) - Number(a.favorite === true) || a.sort - b.sort || a.name.localeCompare(b.name));
  const out = [];
  const seen2 = /* @__PURE__ */ new Set();
  const walk = (p, level) => {
    for (const f of byParent.get(p) ?? []) {
      if (seen2.has(f.id)) continue;
      seen2.add(f.id);
      out.push({ folder: f, level });
      walk(f.id, level + 1);
    }
  };
  walk(null, 1);
  return out;
}
var DEFAULT_SORT = { key: "name", dir: "asc" };
function firstDir(key) {
  return key === "name" || key === "folder" || key === "relation" || key === "tags" ? "asc" : "desc";
}
function nextSort(current2, key) {
  if (current2.key !== key) return { key, dir: firstDir(key) };
  return { key, dir: current2.dir === "asc" ? "desc" : "asc" };
}
var RELATION_ORDER = { subscribed: 0, followed: 1, ignored: 2, ex: 3 };
function sortValue(row, key, folderName, tagName) {
  const c = row.channel;
  switch (key) {
    case "name":
      return normalize(c.title);
    case "folder": {
      const name = c.folder_id ? folderName.get(c.folder_id) : void 0;
      return name ? normalize(name) : null;
    }
    case "tags": {
      const names = c.tag_ids.map((id) => tagName.get(id)).filter((n) => !!n);
      return names.length ? normalize(names.sort().join(" ")) : null;
    }
    case "last":
      return c.last_video_at;
    case "rhythm":
      return c.videos_per_week;
    case "shorts":
      return c.shorts_ratio;
    case "watched":
      return row.watched_90d;
    case "relation":
      return RELATION_ORDER[c.relation] ?? 9;
  }
}
function sortRows(rows, sort, folderName, tagName = /* @__PURE__ */ new Map()) {
  const sign = sort.dir === "asc" ? 1 : -1;
  const keyed = rows.map((r) => ({ r, v: sortValue(r, sort.key, folderName, tagName), n: normalize(r.channel.title) }));
  keyed.sort((a, b) => {
    if (a.v === null || b.v === null) {
      if (a.v === null && b.v !== null) return 1;
      if (b.v === null && a.v !== null) return -1;
    } else if (a.v !== b.v) {
      const cmp = typeof a.v === "number" && typeof b.v === "number" ? a.v - b.v : String(a.v).localeCompare(String(b.v));
      if (cmp) return sign * cmp;
    }
    return a.n.localeCompare(b.n) || a.r.channel.id.localeCompare(b.r.channel.id);
  });
  return keyed.map((k) => k.r);
}
var ALL_COLUMNS = ["select", "name", "folder", "tags", "last", "rhythm", "shorts", "watched", "relation"];
var NUMERIC_COLUMNS = /* @__PURE__ */ new Set(["last", "rhythm", "shorts", "watched"]);
var COLUMN_WIDTH = {
  select: 28,
  name: 220,
  folder: 136,
  tags: 152,
  last: 96,
  rhythm: 76,
  shorts: 64,
  watched: 80,
  relation: 92
};
var COLUMN_GAP = 12;
var DROP_ORDER = ["shorts", "rhythm", "relation", "watched", "tags", "last", "folder"];
function dataColumns(rows) {
  const has = (fn) => rows.some((r) => fn(r) != null);
  return ALL_COLUMNS.filter((c) => {
    if (c === "rhythm") return has((r) => r.channel.videos_per_week);
    if (c === "shorts") return has((r) => r.channel.shorts_ratio);
    if (c === "watched") return has((r) => r.watched_90d);
    return true;
  });
}
var NAME_MAX_NEED = 340;
var NAME_CHROME = 24 + 6 + 4 + 20 + 16;
function nameNeed(rows) {
  if (!rows.length) return COLUMN_WIDTH.name;
  const lens = rows.map((r) => r.channel.title.length).sort((a, b) => a - b);
  const p90 = lens[Math.min(lens.length - 1, Math.floor(lens.length * 0.9))];
  return Math.round(Math.min(NAME_MAX_NEED, Math.max(COLUMN_WIDTH.name, p90 * 6.8 + NAME_CHROME)));
}
function widthOf(cols, nameMin) {
  return cols.reduce((s, c) => s + (c === "name" ? nameMin : COLUMN_WIDTH[c]), 0) + Math.max(0, cols.length - 1) * COLUMN_GAP;
}
function fitColumns(cols, width, nameMin = COLUMN_WIDTH.name) {
  let out = [...cols];
  if (!width) return out;
  for (const drop of DROP_ORDER) {
    if (widthOf(out, nameMin) <= width) break;
    out = out.filter((c) => c !== drop);
  }
  return out;
}
function gridTemplate(cols, nameMin = COLUMN_WIDTH.name) {
  return cols.map((c) => c === "name" ? `minmax(${nameMin}px, 1fr)` : `${COLUMN_WIDTH[c]}px`).join(" ");
}
var ROW_H = 38;
function windowRange({ scrollTop, viewport, bodyTop, total, overscan = 8 }) {
  const top = Math.max(0, scrollTop - bodyTop);
  const first = Math.floor(top / ROW_H);
  const last = Math.ceil((top + Math.max(viewport, 0)) / ROW_H);
  const start = Math.min(Math.max(0, first - overscan), Math.max(0, total));
  const end = Math.min(total, Math.max(start, last + overscan));
  return { start, end };
}
var VIEW_KEY = "manage.view";
var SORT_KEYS = ["name", "folder", "tags", "last", "rhythm", "shorts", "watched", "relation"];
function parseView(raw) {
  const v = raw && typeof raw === "object" ? raw : {};
  const f = v.filters && typeof v.filters === "object" ? v.filters : {};
  const s = v.sort && typeof v.sort === "object" ? v.sort : {};
  const str3 = (x) => typeof x === "string" && x ? x : null;
  return {
    filters: {
      q: typeof f.q === "string" ? f.q : "",
      folder: str3(f.folder),
      tag: str3(f.tag),
      relation: RELATION_FILTERS.includes(f.relation) ? f.relation : "active",
      favorite: f.favorite === true,
      muted: f.muted === true,
      staleMonths: STALE_MONTHS.includes(f.staleMonths) ? f.staleMonths : null
    },
    sort: {
      key: SORT_KEYS.includes(s.key) ? s.key : DEFAULT_SORT.key,
      dir: s.dir === "desc" ? "desc" : s.dir === "asc" ? "asc" : DEFAULT_SORT.dir
    }
  };
}
function pruneFilters(f, folders, tags) {
  let out = f;
  if (folders && f.folder && f.folder !== "none" && !folders.some((x) => x.id === f.folder)) out = { ...out, folder: null };
  if (tags && f.tag && !tags.some((x) => x.id === f.tag)) out = { ...out, tag: null };
  return out;
}
function rangeIds(order, a, b) {
  const i = order.indexOf(a);
  const j = order.indexOf(b);
  if (i < 0 || j < 0) return j >= 0 ? [b] : [];
  const [lo, hi] = i <= j ? [i, j] : [j, i];
  return order.slice(lo, hi + 1);
}

// desktop-src/pages/manage/Picker.tsx
import { jsx as jsx56, jsxs as jsxs48 } from "react/jsx-runtime";
function Picker({
  label,
  options,
  mode = "single",
  value,
  values,
  onPick,
  onCommit,
  onCreate,
  createLabel,
  onClose,
  searchable,
  align = "start",
  footer
}) {
  const t = useT("manage");
  const base = useId8();
  const rootRef = useRef36(null);
  const inputRef = useRef36(null);
  const listRef = useRef36(null);
  const [query, setQuery] = useState40("");
  const [marked, setMarked] = useState40(() => [...values ?? []]);
  const [active, setActive] = useState40(0);
  const [flip, setFlip] = useState40(false);
  const showSearch = searchable ?? (options.length > 6 || !!onCreate);
  const shown = useMemo9(() => {
    const words = normalize(query).split(/\s+/).filter(Boolean);
    if (!words.length) return options;
    return options.filter((o) => {
      const hay = normalize(o.label);
      return words.every((w) => hay.includes(w));
    });
  }, [options, query]);
  const text2 = query.trim();
  const canCreate = !!onCreate && !!text2 && !options.some((o) => normalize(o.label) === normalize(text2));
  useEffect40(() => setActive(0), [query]);
  useEffect40(() => {
    ;
    (inputRef.current ?? listRef.current)?.focus();
    const onDown = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) onClose();
    };
    return maybePluginContext()?.addEventListener(document, "mousedown", onDown);
  }, []);
  useLayoutEffect4(() => {
    const el = rootRef.current;
    if (!el || typeof window === "undefined") return;
    const r = el.getBoundingClientRect();
    const box = el.closest('[data-part="manage-table"]')?.getBoundingClientRect();
    if (r.height && r.bottom > (box ? box.bottom : window.innerHeight) - 8 && r.top - r.height > (box ? box.top : 0) + 48) setFlip(true);
  }, []);
  useEffect40(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView?.({ block: "nearest" });
  }, [active]);
  const toggle = (v) => setMarked((m) => m.includes(v) ? m.filter((x) => x !== v) : [...m, v]);
  const choose = (o) => {
    if (mode === "multi") {
      toggle(o.value);
      return;
    }
    onPick?.(o.value);
    onClose();
  };
  const create = () => {
    if (!canCreate) return;
    onCreate?.(text2, mode === "multi" ? marked : void 0);
    onClose();
  };
  const commit = () => {
    onCommit?.(marked);
    onClose();
  };
  const onKeyDown = (e) => {
    e.stopPropagation();
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, Math.max(0, shown.length - 1)));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const hit = shown[active];
      if (mode === "multi") {
        if (text2 && hit) {
          toggle(hit.value);
          setQuery("");
        } else if (canCreate) create();
        else commit();
      } else if (hit) choose(hit);
      else create();
    }
  };
  const isMarked = (o) => mode === "multi" ? marked.includes(o.value) : (value ?? "") === o.value;
  return jsxs48(
    "div",
    {
      ref: rootRef,
      className: cx("mpicker"),
      "data-part": "manage-picker",
      "data-align": align,
      "data-flip": flip ? "true" : void 0,
      onKeyDown,
      onClick: (e) => e.stopPropagation(),
      onDoubleClick: (e) => e.stopPropagation(),
      onDragStart: (e) => {
        e.preventDefault();
        e.stopPropagation();
      },
      children: [
        showSearch ? jsx56(
          "input",
          {
            ref: inputRef,
            type: "text",
            className: cx("mpicker-input t-body"),
            "data-part": "picker-input",
            value: query,
            placeholder: t("picker.filter"),
            "aria-label": label,
            "aria-controls": `${base}-list`,
            "aria-activedescendant": shown[active] ? `${base}-${active}` : void 0,
            onChange: (e) => setQuery(e.target.value)
          }
        ) : null,
        jsxs48(
          "div",
          {
            ref: listRef,
            id: `${base}-list`,
            role: "listbox",
            "aria-label": label,
            "aria-multiselectable": mode === "multi" ? true : void 0,
            tabIndex: showSearch ? -1 : 0,
            className: cx("mpicker-list"),
            "aria-activedescendant": !showSearch && shown[active] ? `${base}-${active}` : void 0,
            children: [
              shown.map((o, i) => jsxs48(
                "div",
                {
                  id: `${base}-${i}`,
                  role: "option",
                  "data-value": o.value,
                  "aria-selected": isMarked(o),
                  "data-active": i === active ? "true" : void 0,
                  className: cx("mpicker-option t-body"),
                  style: o.level && o.level > 1 ? { [cssVar("level")]: o.level } : void 0,
                  onMouseEnter: () => setActive(i),
                  onClick: () => choose(o),
                  children: [
                    jsx56("span", { className: cx("mpicker-check"), "aria-hidden": "true", children: isMarked(o) ? jsx56(Codicon39, { name: "check", size: 13 }) : null }),
                    o.icon ? jsx56(Codicon39, { name: o.icon, size: 13, className: cx("mpicker-icon") }) : null,
                    jsx56("span", { className: cx("mpicker-label truncate"), children: o.label }),
                    o.hint ? jsx56("span", { className: cx("mpicker-hint t-label"), children: o.hint }) : null
                  ]
                },
                o.value || "∅"
              )),
              !shown.length && !canCreate ? jsx56("div", { className: cx("mpicker-empty t-label"), children: t("picker.empty") }) : null
            ]
          }
        ),
        canCreate ? jsxs48("button", { type: "button", className: cx("bare mpicker-create t-body"), "data-part": "picker-create", onClick: create, children: [
          jsx56(Codicon39, { name: "add", size: 13 }),
          jsx56("span", { className: cx("truncate"), children: createLabel ? createLabel(text2) : text2 })
        ] }) : null,
        mode === "multi" ? jsx56("div", { className: cx("mpicker-foot"), children: jsx56(Button35, { variant: "outline", size: "xs", "data-part": "picker-apply", onClick: commit, children: t("picker.apply") }) }) : null,
        footer
      ]
    }
  );
}

// desktop-src/pages/manage/Batch.tsx
import { jsx as jsx57, jsxs as jsxs49 } from "react/jsx-runtime";
function BatchBar(p) {
  const t = useT("manage");
  const [open, setOpen] = useState41(null);
  const toggle = (which) => setOpen((o) => o === which ? null : which);
  const menu = (which, icon, picker) => jsxs49("span", { className: cx("manchor"), children: [
    jsxs49(Button36, { variant: "ghost", size: "xs", "data-action": which, "aria-haspopup": "listbox", "aria-expanded": open === which, onClick: () => toggle(which), children: [
      jsx57(Codicon40, { name: icon, size: 13 }),
      jsx57("span", { children: t(`batch.${which}`) })
    ] }),
    open === which ? picker : null
  ] });
  const simple = (op, icon) => jsxs49(Button36, { variant: "ghost", size: "xs", "data-action": op, onClick: () => p.onOp(op), children: [
    jsx57(Codicon40, { name: icon, size: 13 }),
    jsx57("span", { children: t(`batch.${op}`) })
  ] });
  const close = () => setOpen(null);
  return jsxs49("div", { className: cx("mbatch"), "data-part": "manage-batch", role: "toolbar", "aria-label": t("batch.label"), children: [
    jsx57("span", { className: cx("mbatch-count t-label"), "aria-live": "polite", children: p.plural("batch.selected", p.count) }),
    p.hidden ? jsx57("span", { className: cx("mbatch-hidden t-label"), children: p.plural("batch.hidden", p.hidden) }) : null,
    jsx57("span", { className: cx("mbatch-sep"), "aria-hidden": "true" }),
    jsxs49("span", { className: cx("mbatch-actions"), children: [
      menu(
        "move",
        "folder",
        jsx57(
          Picker,
          {
            label: t("picker.move"),
            options: p.folderOptions,
            searchable: true,
            onPick: (v) => p.onMove(v || null),
            onCreate: p.onCreateFolder,
            createLabel: (name) => t("picker.create_folder", { name }),
            onClose: close
          }
        )
      ),
      menu(
        "tag",
        "tag",
        jsx57(
          Picker,
          {
            label: t("picker.tag"),
            options: p.tagOptions,
            searchable: true,
            onPick: p.onTag,
            onCreate: p.onCreateTag,
            createLabel: (name) => t("picker.create_tag", { name }),
            onClose: close
          }
        )
      ),
      p.untagOptions.length ? menu("untag", "close", jsx57(Picker, { label: t("picker.untag"), options: p.untagOptions, onPick: p.onUntag, onClose: close })) : null,
      simple("favorite", "star-full"),
      simple("unfavorite", "star-empty"),
      simple("mute", "bell-slash"),
      simple("unmute", "bell"),
      jsxs49(Button36, { variant: "ghost", size: "xs", "data-action": "read", onClick: p.onRead, children: [
        jsx57(Codicon40, { name: "check-all", size: 13 }),
        jsx57("span", { children: t("batch.read") })
      ] }),
      jsxs49(Button36, { variant: "ghost", size: "xs", "data-action": "organize", onClick: p.onOrganize, children: [
        jsx57(Codicon40, { name: "sparkle", size: 13 }),
        jsx57("span", { children: t("batch.organize") })
      ] })
    ] }),
    jsx57("span", { className: cx("mbatch-end"), children: jsx57(Button36, { variant: "ghost", size: "xs", "data-action": "clear", "aria-label": t("batch.clear"), title: t("batch.clear"), onClick: p.onClear, children: jsx57(Codicon40, { name: "close", size: 13 }) }) })
  ] });
}

// desktop-src/pages/manage/actions.ts
import { host as host25 } from "@hermes/plugin-sdk";
import { useCallback as useCallback20, useRef as useRef37, useState as useState42 } from "react";
var UNDO_MS4 = 7e3;
var READ_CONCURRENCY = 4;
var REFRESH = ["GET /channels", "GET /state", "GET /status"];
function patchFor(op, c, value) {
  switch (op) {
    case "move":
      return { folder_id: value ?? null };
    case "favorite":
    case "unfavorite":
      return { favorite: op === "favorite" };
    case "mute":
    case "unmute":
      return { muted: op === "mute" };
    case "tag":
      return value && !c.tag_ids.includes(value) ? { tag_ids: [...c.tag_ids, value] } : {};
    case "untag":
      return { tag_ids: c.tag_ids.filter((x) => x !== value) };
    case "follow":
      return { relation: "followed" };
    case "ignore":
      return { relation: "ignored" };
  }
}
async function pool(items, size, fn) {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      try {
        out[i] = { ok: true, value: await fn(items[i]) };
      } catch (error) {
        out[i] = { ok: false, error };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker));
  return out;
}
function storeFolder(folder) {
  updateRestData("GET /folders", (old) => ({ ...old, items: old.items.map((f) => f.id === folder.id ? { ...f, ...folder } : f) }));
}
function useManageActions(deps) {
  const depsRef = useRef37(deps);
  depsRef.current = deps;
  const [overlay, setOverlay] = useState42({});
  const [errors, setErrors] = useState42({});
  const [folderLayer, setFolderLayer] = useState42({});
  const seq2 = useRef37(0);
  const push = (patches) => {
    const token = ++seq2.current;
    setOverlay((o) => {
      const next = { ...o };
      for (const [id, patch3] of Object.entries(patches)) next[id] = { patch: { ...o[id]?.patch, ...patch3 }, token };
      return next;
    });
    return token;
  };
  const drop = (ids, token) => setOverlay((o) => {
    let changed = false;
    const next = { ...o };
    for (const id of ids)
      if (next[id] && next[id].token === token) {
        delete next[id];
        changed = true;
      }
    return changed ? next : o;
  });
  const setError = (id, message) => setErrors((e) => {
    if (message === null && !(id in e)) return e;
    const next = { ...e };
    if (message === null) delete next[id];
    else next[id] = message;
    return next;
  });
  const view = useCallback20(
    (row) => {
      const l = overlay[row.channel.id];
      return l ? { ...row, channel: { ...row.channel, ...l.patch } } : row;
    },
    [overlay]
  );
  const fail = (key, error) => {
    const { t, tc: tc2 } = depsRef.current;
    host25.notify({ kind: "error", message: t(key, { error: errorText(tc2, toApiError(error)) }) });
  };
  const refresh2 = () => invalidateRest(...REFRESH);
  const undoChanges = useCallback20(async (ids) => {
    const { t } = depsRef.current;
    try {
      for (const id of ids) await restCall("POST /changes/{id}/undo", { path: { id } });
      await refresh2();
      host25.notify({ kind: "info", message: t("toast.undone") });
    } catch (error) {
      await refresh2();
      fail("toast.undo_failed", error);
    }
  }, []);
  const batchMessage = (op, ids, value, labels) => {
    const { plural: plural6, current: current2, folderName, tagName } = depsRef.current;
    const name = ids.length === 1 ? current2(ids[0])?.channel.title ?? "" : "";
    switch (op) {
      case "move":
        return value ? plural6("toast.move", ids.length, { name, folder: labels.folder ?? folderName(value) }) : plural6("toast.move_none", ids.length, { name });
      case "tag":
      case "untag":
        return plural6(`toast.${op}`, ids.length, { name, tag: labels.tag ?? (value ? tagName(value) : "") });
      default:
        return plural6(`toast.${op}`, ids.length, { name });
    }
  };
  const batch = useCallback20(async (op, ids, value, labels = {}) => {
    if (!ids.length) return;
    const { t, current: current2 } = depsRef.current;
    const patches = {};
    for (const id of ids) {
      const row = current2(id);
      if (row) patches[id] = patchFor(op, row.channel, value);
    }
    const token = push(patches);
    const withValue = op === "move" || op === "tag" || op === "untag";
    try {
      const out = await restCall("POST /channels/batch", {
        body: { op, channel_ids: [...ids], ...withValue ? { value: value ?? null } : {} }
      });
      const changeId = out.batch?.change_id ?? null;
      if (!out.batch || !out.batch.changed.length || changeId === null) {
        host25.notify({ kind: "info", message: t("toast.nothing") });
      } else {
        host25.notify({
          kind: "success",
          message: batchMessage(op, ids, value, labels),
          durationMs: UNDO_MS4,
          action: { label: t("toast.undo"), onClick: () => void undoChanges([changeId]) }
        });
      }
      for (const id of ids) setError(id, null);
      await refresh2();
      drop(ids, token);
    } catch (error) {
      drop(ids, token);
      fail("toast.failed", error);
    }
  }, []);
  const patch2 = useCallback20(async (id, body, inverse, message) => {
    const { t, tc: tc2 } = depsRef.current;
    const token = push({ [id]: body });
    setError(id, null);
    try {
      await restCall("PATCH /channels/{id}", { path: { id }, body });
      if (message)
        host25.notify({
          kind: "success",
          message,
          durationMs: UNDO_MS4,
          action: {
            label: t("toast.undo"),
            onClick: () => {
              const back = push({ [id]: inverse });
              restCall("PATCH /channels/{id}", { path: { id }, body: inverse }).then(
                async () => {
                  await refresh2();
                  drop([id], back);
                },
                (error) => {
                  drop([id], back);
                  fail("toast.undo_failed", error);
                }
              );
            }
          }
        });
      await refresh2();
      drop([id], token);
    } catch (error) {
      drop([id], token);
      setError(id, t("row_error", { error: errorText(tc2, toApiError(error)) }));
    }
  }, []);
  const markRead = useCallback20(async (ids) => {
    if (!ids.length) return;
    const { t, tc: tc2, plural: plural6, current: current2 } = depsRef.current;
    const results = await pool(
      ids,
      READ_CONCURRENCY,
      (id) => restCall("POST /read", { query: { change_ids: true }, body: { kind: "channel", id } })
    );
    const changeIds = [];
    let channels = 0;
    let failed = 0;
    let firstError = null;
    for (const r of results) {
      if (!r.ok) {
        failed++;
        firstError ??= r.error;
        continue;
      }
      if (r.value.changed > 0) channels++;
      changeIds.push(...r.value.change_ids ?? []);
    }
    void invalidateRest("GET /status", "GET /state", "GET /feed");
    if (failed) {
      host25.notify({ kind: "error", message: t("toast.read_partial", { count: failed, error: errorText(tc2, toApiError(firstError)) }) });
    }
    if (!channels) {
      if (!failed) host25.notify({ kind: "info", message: t("toast.read_nothing") });
      return;
    }
    const name = ids.length === 1 ? current2(ids[0])?.channel.title ?? "" : "";
    host25.notify({
      kind: "success",
      message: plural6("toast.read", channels, { name }),
      durationMs: UNDO_MS4,
      ...changeIds.length ? { action: { label: t("toast.undo"), onClick: () => void undoChanges(changeIds) } } : {}
    });
  }, []);
  const createFolder = useCallback20(async (name, notify = false) => {
    const { t } = depsRef.current;
    try {
      const folder = await restCall("POST /folders", { body: { name } });
      await invalidateRest("GET /folders");
      if (notify) host25.notify({ kind: "success", message: t("toast.folder_created", { name: folder.name }) });
      return folder;
    } catch (error) {
      fail("toast.failed", error);
      return null;
    }
  }, []);
  const renameFolder = useCallback20(async (id, name) => {
    const { t } = depsRef.current;
    try {
      const folder = await restCall("PATCH /folders/{id}", { path: { id }, body: { name } });
      await invalidateRest("GET /folders");
      host25.notify({ kind: "success", message: t("toast.folder_renamed", { name: folder.name }) });
    } catch (error) {
      fail("toast.failed", error);
    }
  }, []);
  const folderView = useCallback20(
    (folders) => Object.keys(folderLayer).length ? folders.map((f) => folderLayer[f.id] ? { ...f, favorite: folderLayer[f.id].favorite } : f) : [...folders],
    [folderLayer]
  );
  const putFolder = (id, favorite) => {
    const token = ++seq2.current;
    setFolderLayer((l) => ({ ...l, [id]: { favorite, token } }));
    return token;
  };
  const dropFolder = (id, token) => setFolderLayer((l) => {
    if (l[id]?.token !== token) return l;
    const next = { ...l };
    delete next[id];
    return next;
  });
  const setFolderFavorite = useCallback20(async (folder, value) => {
    const { t } = depsRef.current;
    const send3 = async (v, token2) => {
      const stored = await restCall("PATCH /folders/{id}", { path: { id: folder.id }, body: { favorite: v } });
      storeFolder(stored);
      await invalidateRest("GET /folders");
      dropFolder(folder.id, token2);
    };
    const token = putFolder(folder.id, value);
    try {
      await send3(value, token);
      host25.notify({
        kind: "success",
        message: t(value ? "toast.folder_favorite_on" : "toast.folder_favorite_off", { name: folder.name }),
        durationMs: UNDO_MS4,
        action: {
          label: t("toast.undo"),
          onClick: () => {
            const back = putFolder(folder.id, !value);
            send3(!value, back).catch((error) => {
              dropFolder(folder.id, back);
              fail("toast.undo_failed", error);
            });
          }
        }
      });
    } catch (error) {
      dropFolder(folder.id, token);
      fail("toast.failed", error);
    }
  }, []);
  const createTag = useCallback20(async (name) => {
    try {
      const tag = await restCall("POST /tags", { body: { name } });
      await invalidateRest("GET /tags");
      return tag;
    } catch (error) {
      fail("toast.failed", error);
      return null;
    }
  }, []);
  return {
    view,
    folderView,
    errors,
    batch,
    patch: patch2,
    markRead,
    createFolder,
    renameFolder,
    setFolderFavorite,
    createTag,
    clearError: (id) => setError(id, null)
  };
}

// desktop-src/pages/manage/MoreMenu.tsx
import { Button as Button37, Codicon as Codicon41, DropdownMenu as DropdownMenu5, DropdownMenuContent as DropdownMenuContent5, DropdownMenuItem as DropdownMenuItem5, DropdownMenuSeparator as DropdownMenuSeparator4, DropdownMenuTrigger as DropdownMenuTrigger5, host as host26 } from "@hermes/plugin-sdk";
import { useRef as useRef38, useState as useState43 } from "react";

// desktop-src/pages/manage/backup.ts
var BACKUP_SCHEMA_VERSION = 5;
var SECTIONS = ["channels", "folders", "tags", "tabs", "themes", "video_state"];
var MAX_IMPORT_BYTES = 50 * 1024 * 1024;
var BACKUP_TIMEOUT_MS = 12e4;
var REVOKE_AFTER_MS2 = 6e4;
function backupFileName(date = /* @__PURE__ */ new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `hermestube-backup-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.json`;
}
async function exportBackup(now = /* @__PURE__ */ new Date()) {
  const data = await restCallTimed("GET /export", BACKUP_TIMEOUT_MS);
  const name = backupFileName(now);
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.rel = "noopener";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS2);
  return name;
}
function fileText(file) {
  if (typeof file.text === "function") return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}
var countOf = (value) => Array.isArray(value) ? value.length : 0;
async function readBackup(file) {
  if (file.size > MAX_IMPORT_BYTES) return { ok: false, error: "too_big" };
  let parsed;
  try {
    parsed = JSON.parse(await fileText(file));
  } catch {
    return { ok: false, error: "unreadable" };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { ok: false, error: "not_backup" };
  const data = parsed;
  const version = data.schema_version;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) return { ok: false, error: "not_backup" };
  if (typeof data.app === "string" && data.app !== PLUGIN_ID) return { ok: false, error: "not_backup" };
  const tables = data.tables && typeof data.tables === "object" && !Array.isArray(data.tables) ? data.tables : data;
  if (!SECTIONS.some((k) => Array.isArray(tables[k]))) return { ok: false, error: "not_backup" };
  if (version > BACKUP_SCHEMA_VERSION) return { ok: false, error: "newer" };
  return {
    ok: true,
    backup: {
      name: file.name,
      size: file.size,
      data,
      counts: { channels: countOf(tables.channels), folders: countOf(tables.folders), tags: countOf(tables.tags), tabs: countOf(tables.tabs) }
    }
  };
}
function importBackup(data) {
  return restCallTimed("POST /import", BACKUP_TIMEOUT_MS, { body: { data } });
}
function formatBytes(bytes, locale) {
  const fmt = (n) => new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(n);
  if (bytes < 1024) return `${fmt(bytes)} B`;
  if (bytes < 1024 * 1024) return `${fmt(bytes / 1024)} KB`;
  return `${fmt(bytes / (1024 * 1024))} MB`;
}

// desktop-src/pages/manage/style.ts
var MANAGE_STYLE_ATTR = `data-${CLASS_PREFIX}manage`;
var MANAGE_CSS = `
/* ------------------------------------------------ bar (filters + batch) */

.PFX_mtoolbar {
  display: flex;
  flex-direction: column;
  gap: var(--PFX_s2);
  padding-bottom: var(--PFX_s2);
}

.PFX_manchor {
  position: relative;
  display: inline-flex;
}

.PFX_mfilter {
  gap: 4px;
  cursor: pointer;
}

.PFX_mfilter[data-active='true'] {
  font-weight: 600;
}

.PFX_mfilter-caret {
  color: var(--PFX_fg3);
}

.PFX_mchip {
  gap: 4px;
  border-color: var(--ui-stroke-secondary);
  background: var(--ui-bg-quaternary);
  color: var(--ui-text-primary);
}

.PFX_mcount {
  margin-left: auto;
  color: var(--PFX_fg3);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.PFX_mbatch {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--PFX_s1) var(--PFX_s2);
  min-height: 36px;
  padding: 2px var(--PFX_s2);
  border: 1px solid var(--ui-stroke-tertiary);
  border-radius: var(--PFX_r-control);
  background: var(--ui-bg-quinary);
}

.PFX_mbatch-count {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.PFX_mbatch-hidden {
  color: var(--PFX_fg3);
  white-space: nowrap;
}

.PFX_mbatch-actions {
  display: flex;
  flex: 1 1 auto;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px;
}

.PFX_mbatch-sep {
  width: 1px;
  height: 16px;
  margin: 0 var(--PFX_s1);
  background: var(--ui-stroke-tertiary);
}

.PFX_mbatch-end {
  margin-left: auto;
}

/* ------------------------------------------------ layout: folders on the left + table */

.PFX_mlayout {
  display: flex;
  flex: 1 1 auto;
  align-items: flex-start;
  gap: var(--PFX_s4);
  min-width: 0;
  min-height: 0;
  container-type: inline-size;
  container-name: PFX_mlayout;
}

/* Manage fills the page body (Page fill), which does not scroll: the table is its own scroller */
.PFX_mmain {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  align-self: stretch;
  min-width: 0;
  min-height: 0;
}

.PFX_mrail {
  position: sticky;
  top: 0;
  display: flex;
  flex: none;
  flex-direction: column;
  gap: 1px;
  width: 208px;
  max-height: 100%;
  overflow-y: auto;
  padding-top: 2px;
}

.PFX_mrail-head {
  padding: 0 var(--PFX_s2) var(--PFX_s1);
  color: var(--PFX_fg3);
  letter-spacing: 0.04em;
}

.PFX_mrail-item {
  --PFX_level: 1;
  position: relative;
  display: flex;
  align-items: center;
  gap: 4px;
  height: 30px;
  padding: 0 var(--PFX_s2) 0 calc(var(--PFX_s2) + (var(--PFX_level) - 1) * 14px);
  border-radius: var(--PFX_r-control);
  color: var(--ui-text-secondary);
  transition: background-color var(--PFX_dur) var(--PFX_ease);
}

.PFX_mrail-item:hover {
  background: var(--ui-row-hover-background);
}

.PFX_mrail-item[aria-current='true'] {
  background: var(--ui-row-active-background);
  color: var(--ui-text-primary);
}

.PFX_mrail-item[data-drop='true'] {
  background: var(--ui-bg-quaternary);
  box-shadow: inset 0 0 0 1px var(--ui-text-quaternary);
}

.PFX_mrail-select {
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  gap: 6px;
  min-width: 0;
  height: 100%;
  text-align: left;
  cursor: pointer;
}

.PFX_mrail-icon {
  flex: none;
  color: var(--PFX_fg3);
}

.PFX_mrail-count {
  flex: none;
  color: var(--PFX_fg3);
  font-variant-numeric: tabular-nums;
}

.PFX_mrail-rename {
  display: none;
  flex: none;
  place-items: center;
  width: 20px;
  height: 20px;
  border-radius: 4px;
  color: var(--PFX_fg3);
}

.PFX_mrail-item:hover .PFX_mrail-rename,
.PFX_mrail-item:focus-within .PFX_mrail-rename {
  display: inline-grid;
}

.PFX_mrail-rename:hover {
  background: var(--ui-control-hover-background);
  color: var(--ui-text-primary);
}

/* ⭐ of a folder: the channel row's star (hidden until hover/focus, always shown when on) */
.PFX_mrail-fav {
  display: inline-grid;
  flex: none;
  place-items: center;
  width: 20px;
  height: 20px;
  border-radius: 4px;
  color: var(--ui-text-quaternary);
  opacity: 0;
  cursor: pointer;
  transition: opacity var(--PFX_dur) var(--PFX_ease);
}

.PFX_mrail-item:hover .PFX_mrail-fav,
.PFX_mrail-fav:focus-visible,
.PFX_mrail-fav[aria-pressed='true'] {
  opacity: 1;
}

.PFX_mrail-fav[aria-pressed='true'] {
  color: var(--ui-text-primary);
}

.PFX_mrail-fav:hover {
  background: var(--ui-control-hover-background);
  color: var(--ui-text-secondary);
}

.PFX_mrail-input,
.PFX_mpicker-input {
  width: 100%;
  min-width: 0;
  height: 26px;
  padding: 0 var(--PFX_s2);
  border: 1px solid var(--ui-stroke-secondary);
  border-radius: var(--PFX_r-control);
  background: var(--ui-bg-editor);
  color: var(--ui-text-primary);
  outline: none;
}

.PFX_mrail-input:focus-visible,
.PFX_mpicker-input:focus-visible {
  outline: 2px solid var(--PFX_ring);
  outline-offset: 0;
}

.PFX_mrail-new {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 var(--PFX_s2);
  border-radius: var(--PFX_r-control);
  color: var(--PFX_fg3);
  cursor: pointer;
}

.PFX_mrail-new:hover {
  background: var(--ui-row-hover-background);
  color: var(--ui-text-primary);
}

.PFX_mrail-sep {
  height: 1px;
  margin: var(--PFX_s1) var(--PFX_s2);
  background: var(--ui-stroke-quaternary);
}

/* ------------------------------------------------ table */

.PFX_mtable {
  position: relative;
  flex: 0 1 auto;
  min-width: 0;
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
  outline: none;
  font-size: var(--PFX_fs-body);
  line-height: var(--PFX_lh-body);
}

.PFX_mtable:focus-visible .PFX_mrow[data-active='true'] {
  outline: 2px solid var(--PFX_ring);
  outline-offset: -2px;
}

.PFX_mhead,
.PFX_mrow {
  display: grid;
  grid-template-columns: var(--PFX_cols);
  align-items: center;
  column-gap: 12px;
  padding: 0 var(--PFX_s2);
}

.PFX_mhead {
  position: sticky;
  top: 0;
  z-index: 3;
  height: 32px;
  border-bottom: 1px solid var(--ui-stroke-tertiary);
  background: var(--ui-bg-editor);
  color: var(--PFX_fg3);
}

.PFX_mrow {
  position: relative;
  height: 38px;
  border-bottom: 1px solid var(--ui-stroke-quaternary);
  color: var(--ui-text-primary);
  transition: background-color var(--PFX_dur) var(--PFX_ease);
}

.PFX_mrow:hover {
  background: var(--ui-row-hover-background);
}

.PFX_mrow[aria-selected='true'] {
  background: var(--ui-row-active-background);
}

.PFX_mrow[data-editing='true'] {
  z-index: 4;
}

.PFX_mcell {
  position: relative;
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  height: 100%;
}

.PFX_mcell[data-num='true'] {
  justify-content: flex-end;
  text-align: right;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.PFX_mcell[data-col='relation'] {
  color: var(--ui-text-secondary);
  white-space: nowrap;
}

.PFX_mcell[data-col='select'] {
  justify-content: center;
  cursor: pointer;
}

.PFX_mhead-cell {
  font-size: var(--PFX_fs-label);
  line-height: var(--PFX_lh-label);
  font-weight: 500;
  letter-spacing: 0.04em;
}

.PFX_msort {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
  max-width: 100%;
  height: 24px;
  padding: 0 4px;
  margin: 0 -4px;
  border-radius: 4px;
  color: inherit;
  font: inherit;
  letter-spacing: inherit;
  white-space: nowrap;
  cursor: pointer;
}

.PFX_msort:hover {
  background: var(--ui-control-hover-background);
  color: var(--ui-text-primary);
}

.PFX_mhead-cell[aria-sort='ascending'] .PFX_msort,
.PFX_mhead-cell[aria-sort='descending'] .PFX_msort {
  color: var(--ui-text-primary);
}

.PFX_msort-icon {
  flex: none;
  opacity: 0;
}

.PFX_mhead-cell[aria-sort='ascending'] .PFX_msort-icon,
.PFX_mhead-cell[aria-sort='descending'] .PFX_msort-icon {
  opacity: 1;
}

.PFX_mname-text {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-width: 0;
}

.PFX_mname-line {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}

.PFX_mname-title {
  min-width: 0;
  font-weight: 550;
}

.PFX_mname-sub {
  color: var(--PFX_fg3);
}

.PFX_mfav {
  display: inline-grid;
  flex: none;
  place-items: center;
  width: 20px;
  height: 20px;
  border-radius: 5px;
  color: var(--ui-text-quaternary);
  opacity: 0;
  cursor: pointer;
  transition: opacity var(--PFX_dur) var(--PFX_ease);
}

.PFX_mrow:hover .PFX_mfav,
.PFX_mrow[data-active='true'] .PFX_mfav,
.PFX_mfav:focus-visible,
.PFX_mfav[aria-pressed='true'] {
  opacity: 1;
}

.PFX_mfav[aria-pressed='true'] {
  color: var(--ui-text-primary);
}

.PFX_mfav:hover {
  background: var(--ui-control-hover-background);
  color: var(--ui-text-secondary);
}

.PFX_mmuted {
  flex: none;
  color: var(--PFX_fg3);
}

.PFX_mrow-error {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  color: var(--ui-text-primary);
}

.PFX_mrow-error-icon {
  flex: none;
  color: var(--ui-text-secondary);
}

.PFX_medit {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  max-width: 100%;
  height: 26px;
  padding: 0 4px;
  margin: 0 -4px;
  overflow: hidden;
  border-radius: var(--PFX_r-control);
  cursor: pointer;
}

.PFX_medit:hover,
.PFX_medit[aria-expanded='true'] {
  background: var(--ui-control-hover-background);
}

.PFX_medit .PFX_chip {
  flex: 0 1 auto;
  min-width: 0;
}

.PFX_mplaceholder {
  color: var(--PFX_fg3);
  white-space: nowrap;
}

/* "Add tags" only shows on row hover/focus (otherwise nothing to read: it takes no space and counts for nothing) */
.PFX_mplaceholder[data-hover='true'] {
  display: none;
}

.PFX_mrow:hover .PFX_mplaceholder[data-hover='true'],
.PFX_mrow[data-active='true'] .PFX_mplaceholder[data-hover='true'],
.PFX_medit:focus-visible .PFX_mplaceholder[data-hover='true'] {
  display: inline;
}

.PFX_mmore {
  flex: none;
  color: var(--PFX_fg3);
  font-variant-numeric: tabular-nums;
}

.PFX_mnone {
  color: var(--ui-text-quaternary);
}

.PFX_mrow[data-skeleton] {
  pointer-events: none;
}

.PFX_mrow[data-skeleton] .PFX_mcell {
  overflow: hidden;
}

.PFX_mrow[data-skeleton] .PFX_avatar {
  width: 24px;
  height: 24px;
}

/* ------------------------------------------------ in-place picker */

.PFX_mpicker {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  z-index: 20;
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: max-content;
  min-width: 220px;
  max-width: 300px;
  padding: 6px;
  border: 1px solid var(--ui-stroke-secondary);
  border-radius: var(--PFX_r-card);
  background: var(--ui-bg-elevated, var(--ui-bg-editor));
  color: var(--ui-text-primary);
  box-shadow: 0 8px 24px color-mix(in srgb, var(--ui-base) 14%, transparent);
  cursor: default;
  font-weight: 400;
  letter-spacing: normal;
  text-align: left;
  white-space: normal;
}

.PFX_mpicker[data-align='end'] {
  right: 0;
  left: auto;
}

.PFX_mpicker[data-flip='true'] {
  top: auto;
  bottom: calc(100% + 4px);
}

.PFX_mpicker-list {
  display: flex;
  flex-direction: column;
  max-height: 248px;
  overflow-y: auto;
  overscroll-behavior: contain;
  outline: none;
}

.PFX_mpicker-option {
  --PFX_level: 1;
  display: flex;
  flex: none;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 var(--PFX_s2) 0 calc(4px + (var(--PFX_level) - 1) * 14px);
  border-radius: 5px;
  color: var(--ui-text-secondary);
  cursor: pointer;
}

.PFX_mpicker-option[data-active='true'] {
  background: var(--ui-row-hover-background);
  color: var(--ui-text-primary);
}

.PFX_mpicker-option[aria-selected='true'] {
  color: var(--ui-text-primary);
}

.PFX_mpicker-check {
  display: inline-grid;
  flex: none;
  place-items: center;
  width: 14px;
}

.PFX_mpicker-icon {
  flex: none;
  color: var(--PFX_fg3);
}

.PFX_mpicker-label {
  flex: 1 1 auto;
}

.PFX_mpicker-hint {
  flex: none;
  color: var(--PFX_fg3);
  font-variant-numeric: tabular-nums;
}

.PFX_mpicker-empty {
  padding: 6px var(--PFX_s2);
  color: var(--PFX_fg3);
}

.PFX_mpicker-create {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 var(--PFX_s2);
  border-top: 1px solid var(--ui-stroke-quaternary);
  color: var(--ui-text-primary);
  cursor: pointer;
}

.PFX_mpicker-create:hover {
  background: var(--ui-row-hover-background);
}

.PFX_mpicker-foot {
  display: flex;
  justify-content: flex-end;
  padding-top: 4px;
  border-top: 1px solid var(--ui-stroke-quaternary);
}

/* ------------------------------------------------ backup: what came in, and the notes */

.PFX_mbackup-stats {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
  gap: var(--PFX_s3);
}

.PFX_mbackup-warnings {
  margin: 4px 0 0;
  padding-left: 1.1em;
}

.PFX_mbackup-file {
  overflow-wrap: anywhere;
  color: var(--ui-text-primary);
}

/* ------------------------------------------------ narrow: the folder list leaves (the picker enters the bar) */

@container PFX_mlayout (max-width: 560px) {
  .PFX_mhead,
  .PFX_mrow {
    column-gap: 8px;
    padding: 0 4px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .PFX_mrow,
  .PFX_mrail-item,
  .PFX_mrail-fav,
  .PFX_mfav {
    transition: none;
  }
}
`;
var useManageStyles = () => useSheet(MANAGE_STYLE_ATTR, MANAGE_CSS);

// desktop-src/pages/manage/MoreMenu.tsx
import { Fragment as Fragment29, jsx as jsx58, jsxs as jsxs50 } from "react/jsx-runtime";
function ManageMore() {
  const t = useT("manage");
  const tc2 = useT();
  const locale = useLocale();
  const fileRef = useRef38(null);
  const [pending2, setPending] = useState43(null);
  const [exporting, setExporting] = useState43(false);
  const runExport = () => {
    if (exporting) return;
    setExporting(true);
    host26.notify({ kind: "info", message: t("backup.exporting") });
    exportBackup().then(
      (name) => {
        setExporting(false);
        host26.notify({ kind: "success", message: t("backup.exported", { file: name }) });
      },
      (error) => {
        setExporting(false);
        host26.notify({ kind: "error", message: t("backup.export_failed", { error: errorText(tc2, toApiError(error)) }) });
      }
    );
  };
  const onFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    void readBackup(file).then((read2) => {
      if (read2.ok) {
        setPending(read2.backup);
        return;
      }
      const message = read2.error === "too_big" ? t("backup.error_too_big", { max: formatBytes(MAX_IMPORT_BYTES, locale) }) : t(read2.error === "unreadable" ? "backup.error_unreadable" : read2.error === "newer" ? "backup.error_newer" : "backup.error_not_backup");
      host26.notify({ kind: "error", message });
    });
  };
  return jsxs50(Fragment29, { children: [
    jsxs50(DropdownMenu5, { children: [
      jsx58(DropdownMenuTrigger5, { asChild: true, children: jsx58(Button37, { variant: "ghost", size: "sm", "data-part": "manage-more", "aria-label": t("more.label"), title: t("more.label"), children: jsx58(Codicon41, { name: "ellipsis", size: 14 }) }) }),
      jsxs50(DropdownMenuContent5, { align: "end", children: [
        jsxs50(DropdownMenuItem5, { "data-part": "manage-history", onSelect: () => openDialog("history"), children: [
          jsx58(Codicon41, { name: "history", size: 14 }),
          t("more.history")
        ] }),
        jsx58(DropdownMenuSeparator4, {}),
        jsxs50(DropdownMenuItem5, { "data-part": "manage-export", disabled: exporting, onSelect: runExport, children: [
          jsx58(Codicon41, { name: "cloud-download", size: 14 }),
          t("more.export")
        ] }),
        jsxs50(DropdownMenuItem5, { "data-part": "manage-import", onSelect: () => fileRef.current?.click(), children: [
          jsx58(Codicon41, { name: "cloud-upload", size: 14 }),
          t("more.import")
        ] })
      ] })
    ] }),
    jsx58(
      "input",
      {
        ref: fileRef,
        type: "file",
        accept: ".json,application/json",
        hidden: true,
        tabIndex: -1,
        "aria-hidden": "true",
        "data-part": "backup-file",
        onChange: onFile
      }
    ),
    pending2 ? jsx58(ImportDialog, { backup: pending2, onClose: () => setPending(null) }) : null
  ] });
}
function importErrorText(tc2, error) {
  const api = toApiError(error);
  const text2 = errorText(tc2, api);
  return api.code === "invalid" && api.message && api.message !== text2 ? `${text2} (${api.message})` : text2;
}
function contentsLine(t, fmt, b) {
  return t("backup.contents", { channels: fmt(b.counts.channels), folders: fmt(b.counts.folders), tabs: fmt(b.counts.tabs) });
}
function ImportDialog({ backup, onClose, initial: initial2 }) {
  useManageStyles();
  const t = useT("manage");
  const tc2 = useT();
  const locale = useLocale();
  const [phase, setPhase] = useState43(initial2 ?? { kind: "confirm" });
  const fmt = (n) => new Intl.NumberFormat(locale).format(n);
  const run = () => {
    setPhase({ kind: "importing" });
    importBackup(backup.data).then(
      (report) => {
        setPhase({ kind: "done", report });
        void invalidateRest().catch(() => void 0);
      },
      (error) => setPhase({ kind: "failed", message: t("backup.import_failed", { error: importErrorText(tc2, error) }) })
    );
  };
  const busy = phase.kind === "importing";
  let body;
  let footer = null;
  if (phase.kind === "done") {
    const r = phase.report;
    body = jsxs50(Stack, { gap: 4, children: [
      jsx58(Banner, { tone: "info", icon: "pass", title: t("backup.done_title"), children: t("backup.done_desc") }),
      jsxs50("div", { className: cx("mbackup-stats"), "data-part": "backup-report", children: [
        jsx58(Stat, { label: t("backup.report.channels"), value: r.channels }),
        jsx58(Stat, { label: t("backup.report.folders"), value: r.folders }),
        jsx58(Stat, { label: t("backup.report.tags"), value: r.tags }),
        jsx58(Stat, { label: t("backup.report.tabs"), value: r.tabs }),
        jsx58(Stat, { label: t("backup.report.videos"), value: r.videos }),
        r.skipped ? jsx58(Stat, { label: t("backup.report.skipped"), value: r.skipped }) : null
      ] }),
      r.warnings.length ? jsx58(Banner, { tone: "info", title: t("backup.warnings"), children: jsx58("ul", { className: cx("mbackup-warnings"), children: r.warnings.map((w) => jsx58("li", { children: w }, w)) }) }) : null
    ] });
    footer = jsx58(Button37, { size: "sm", onClick: onClose, children: t("backup.close") });
  } else {
    body = jsxs50(Stack, { gap: 3, children: [
      phase.kind === "failed" ? jsx58(Banner, { tone: "error", children: phase.message }) : null,
      jsx58(
        ApprovalCard,
        {
          autoFocus: true,
          tone: "default",
          title: t("backup.confirm_title"),
          description: jsxs50(Fragment29, { children: [
            jsx58("span", { className: cx("mbackup-file"), children: backup.name }),
            " · ",
            formatBytes(backup.size, locale),
            " · ",
            contentsLine(t, fmt, backup)
          ] }),
          effects: [t("backup.effect_merge"), t("backup.effect_existing"), t("backup.effect_videos"), t("backup.effect_keep"), t("backup.effect_queue")],
          confirmLabel: busy ? t("backup.importing") : t("backup.confirm"),
          cancelLabel: t("backup.cancel"),
          busy,
          onConfirm: run,
          onCancel: onClose
        }
      )
    ] });
  }
  return jsx58(DialogFrame, { title: t("backup.title"), onClose: busy ? () => void 0 : onClose, size: "sm", footer, children: jsx58("div", { "data-part": "backup-import", "data-phase": phase.kind, "aria-busy": busy || void 0, children: body }) });
}

// desktop-src/pages/manage/Rail.tsx
import { Codicon as Codicon42 } from "@hermes/plugin-sdk";
import { useRef as useRef39, useState as useState44 } from "react";
import { Fragment as Fragment30, jsx as jsx59, jsxs as jsxs51 } from "react/jsx-runtime";
function Rail({ tree, counts, current: current2, onSelect, onDropTo, onCreate, onRename, onFavorite }) {
  const t = useT("manage");
  const fmt = useFormatCount();
  const [over, setOver] = useState44(null);
  const [renaming, setRenaming] = useState44(null);
  const [creating, setCreating] = useState44(false);
  const dropProps = (key, target) => ({
    onDragOver: (e) => {
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
      if (over !== key) setOver(key);
    },
    onDragLeave: () => setOver((o) => o === key ? null : o),
    onDrop: (e) => {
      e.preventDefault();
      setOver(null);
      if (e.dataTransfer) onDropTo(target, e.dataTransfer);
    }
  });
  const item = (key, label, opts) => {
    const filterValue = key === "all" ? null : key;
    const isCurrent = current2 === filterValue;
    const style = opts.level && opts.level > 1 ? { [cssVar("level")]: opts.level } : void 0;
    const count2 = counts.get(key) ?? 0;
    return jsx59(
      "div",
      {
        className: cx("mrail-item t-body"),
        "data-part": "rail-item",
        "data-folder": key,
        "aria-current": isCurrent ? "true" : void 0,
        "data-drop": over === key ? "true" : void 0,
        title: over === key ? t("rail.drop") : void 0,
        style,
        ...opts.droppable ? dropProps(key, key === "none" ? null : key) : {},
        children: opts.folder && renaming === opts.folder.id ? jsx59(
          NameInput,
          {
            initial: opts.folder.name,
            placeholder: t("rail.placeholder"),
            onDone: (name) => {
              setRenaming(null);
              if (name && name !== opts.folder?.name) onRename(opts.folder.id, name);
            }
          }
        ) : jsxs51(Fragment30, { children: [
          jsxs51("button", { type: "button", className: cx("bare mrail-select"), "data-part": "rail-select", "aria-pressed": isCurrent, onClick: () => onSelect(isCurrent && key !== "all" ? null : filterValue), children: [
            jsx59(Codicon42, { name: opts.icon, size: 14, className: cx("mrail-icon") }),
            jsx59("span", { className: cx("truncate"), children: label })
          ] }),
          opts.folder && onFavorite ? jsx59(
            "button",
            {
              type: "button",
              className: cx("bare mrail-fav"),
              "data-part": "rail-fav",
              "aria-pressed": opts.folder.favorite === true,
              "aria-label": t("rail.favorite", { name: label }),
              title: t("rail.favorite", { name: label }),
              onClick: () => onFavorite(opts.folder),
              children: jsx59(Codicon42, { name: opts.folder.favorite ? "star-full" : "star-empty", size: 12 })
            }
          ) : null,
          opts.folder ? jsx59(
            "button",
            {
              type: "button",
              className: cx("bare mrail-rename"),
              "data-part": "rail-rename",
              "aria-label": t("rail.rename", { name: label }),
              title: t("rail.rename", { name: label }),
              onClick: () => setRenaming(opts.folder.id),
              children: jsx59(Codicon42, { name: "edit", size: 12 })
            }
          ) : null,
          jsx59("span", { className: cx("mrail-count t-label"), "data-part": "rail-count", children: fmt(count2) })
        ] })
      },
      key
    );
  };
  return jsxs51("nav", { className: cx("mrail"), "data-part": "manage-rail", "aria-label": t("rail.label"), children: [
    jsx59("span", { className: cx("mrail-head t-label"), "aria-hidden": "true", children: t("rail.label") }),
    item("all", t("rail.all"), { icon: "list-flat", droppable: false }),
    tree.map(({ folder, level }) => item(folder.id, folder.name, { icon: "folder", level, folder, droppable: true })),
    item("none", t("rail.none"), { icon: "circle-slash", droppable: true }),
    jsx59("span", { className: cx("mrail-sep"), "aria-hidden": "true" }),
    creating ? jsx59("div", { className: cx("mrail-item"), children: jsx59(
      NameInput,
      {
        initial: "",
        placeholder: t("rail.placeholder"),
        onDone: (name) => {
          setCreating(false);
          if (name) onCreate(name);
        }
      }
    ) }) : jsxs51("button", { type: "button", className: cx("bare mrail-new t-body"), "data-part": "rail-new", onClick: () => setCreating(true), children: [
      jsx59(Codicon42, { name: "add", size: 14 }),
      jsx59("span", { children: t("rail.new") })
    ] })
  ] });
}
function NameInput({ initial: initial2, placeholder, onDone }) {
  const [value, setValue] = useState44(initial2);
  const done = useRef39(false);
  const finish = (name) => {
    if (done.current) return;
    done.current = true;
    onDone(name);
  };
  const onKeyDown = (e) => {
    e.stopPropagation();
    if (e.key === "Enter") {
      e.preventDefault();
      finish(value.trim() || null);
    } else if (e.key === "Escape") {
      e.preventDefault();
      finish(null);
    }
  };
  return jsx59(
    "input",
    {
      autoFocus: true,
      type: "text",
      className: cx("mrail-input t-body"),
      "data-part": "rail-input",
      value,
      placeholder,
      "aria-label": placeholder,
      onChange: (e) => setValue(e.target.value),
      onKeyDown,
      onBlur: () => finish(value.trim() || null)
    }
  );
}

// desktop-src/pages/manage/Table.tsx
import { Checkbox as Checkbox6, Codicon as Codicon43 } from "@hermes/plugin-sdk";
import {
  memo,
  useCallback as useCallback21,
  useEffect as useEffect41,
  useId as useId9,
  useLayoutEffect as useLayoutEffect5,
  useMemo as useMemo10,
  useRef as useRef40,
  useState as useState45
} from "react";
import { Fragment as Fragment31, jsx as jsx60, jsxs as jsxs52 } from "react/jsx-runtime";
var SORTABLE = /* @__PURE__ */ new Set(["name", "folder", "tags", "last", "rhythm", "shorts", "watched", "relation"]);
var OVERSCAN = 8;
var VIRTUAL_MIN = 200;
var HEAD_H = 32;
function windowHeight() {
  return typeof window !== "undefined" && window.innerHeight ? window.innerHeight : 760;
}
function measure(scroller, body) {
  const h = windowHeight();
  if (!scroller || !body) return { scrollTop: 0, viewport: h, bodyTop: 0 };
  return {
    scrollTop: scroller.scrollTop,
    viewport: Math.min(scroller.clientHeight || h, h),
    bodyTop: body.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop
  };
}
var raf = typeof requestAnimationFrame === "function" ? (fn) => void requestAnimationFrame(fn) : (fn) => void setTimeout(fn, 16);
function useNumberFormats(locale) {
  return useMemo10(() => {
    const fmt = (opts) => {
      try {
        return new Intl.NumberFormat(locale, opts);
      } catch {
        return new Intl.NumberFormat("en", opts);
      }
    };
    return { one: fmt({ maximumFractionDigits: 1 }), zero: fmt({ maximumFractionDigits: 0 }), pct: fmt({ style: "percent", maximumFractionDigits: 0 }) };
  }, [locale]);
}
function ManageTable(props) {
  const t = useT("manage");
  const locale = useLocale();
  const { rows, columns, sort, onSort, selected, editing } = props;
  const base = useId9().replace(/:/g, "");
  const gridRef = useRef40(null);
  const bodyRef = useRef40(null);
  const [box, setBox] = useState45(() => ({ scrollTop: 0, viewport: 760, bodyTop: 0 }));
  const [active, setActive] = useState45(-1);
  const formats = useNumberFormats(locale);
  const propsRef = useRef40(props);
  propsRef.current = props;
  const update = useCallback21(() => {
    setBox((prev) => {
      const next = measure(gridRef.current, bodyRef.current);
      return prev.scrollTop === next.scrollTop && prev.viewport === next.viewport && prev.bodyTop === next.bodyTop ? prev : next;
    });
  }, []);
  const pending2 = useRef40(false);
  const onScroll = useCallback21(() => {
    if (pending2.current) return;
    pending2.current = true;
    raf(() => {
      pending2.current = false;
      update();
    });
  }, [update]);
  useLayoutEffect5(() => {
    update();
    const el = gridRef.current;
    if (typeof ResizeObserver === "undefined" || !el) return void 0;
    const ro = new ResizeObserver(onScroll);
    ro.observe(el);
    return () => ro.disconnect();
  }, [update, onScroll]);
  useLayoutEffect5(update, [rows.length, update]);
  useEffect41(() => {
    if (active >= rows.length) setActive(rows.length - 1);
  }, [rows.length, active]);
  const { start, end } = rows.length <= VIRTUAL_MIN ? { start: 0, end: rows.length } : windowRange({ ...box, total: rows.length, overscan: OVERSCAN });
  const rowId = (id) => `${base}-r-${id}`;
  const reveal = useCallback21((i) => {
    const grid = gridRef.current;
    const m = measure(grid, bodyRef.current);
    if (!grid) return;
    const top = m.bodyTop + i * ROW_H;
    let next = null;
    if (top - HEAD_H < m.scrollTop) next = Math.max(0, top - HEAD_H);
    else if (top + ROW_H > m.scrollTop + m.viewport) next = top + ROW_H - m.viewport;
    if (next === null) return;
    grid.scrollTop = next;
    setBox(measure(grid, bodyRef.current));
  }, []);
  const moveTo = (i, extend) => {
    if (!rows.length) return;
    const next = Math.max(0, Math.min(rows.length - 1, i));
    const from = rows[active]?.channel.id ?? rows[next].channel.id;
    setActive(next);
    reveal(next);
    if (extend) props.onExtend(from, rows[next].channel.id);
  };
  const onKeyDown = (e) => {
    if (e.target !== e.currentTarget) return;
    const mod = e.metaKey || e.ctrlKey;
    const cur = rows[active];
    if (e.key === "ArrowDown") moveTo(active < 0 ? 0 : active + 1, e.shiftKey);
    else if (e.key === "ArrowUp") moveTo(active < 0 ? 0 : active - 1, e.shiftKey);
    else if (e.key === "Home") moveTo(0, e.shiftKey);
    else if (e.key === "End") moveTo(rows.length - 1, e.shiftKey);
    else if (e.key === "PageDown") moveTo(active + 10, e.shiftKey);
    else if (e.key === "PageUp") moveTo(active - 10, e.shiftKey);
    else if (e.key === " " && cur) props.onToggle(cur.channel.id, e.shiftKey);
    else if ((e.key === "a" || e.key === "A") && mod) props.onSelectAll();
    else if (e.key === "Escape" && selected.size) props.onClearSelection();
    else if (e.key === "Enter" && cur && !mod) props.onEdit({ id: cur.channel.id, field: "folder" });
    else if ((e.key === "f" || e.key === "F") && cur && !mod && !e.altKey) props.onFavorite(cur);
    else return;
    e.preventDefault();
  };
  const onRowClick = useCallback21((e, index, id) => {
    if (e.target.closest('button, input, a, [role="option"], [data-part="manage-picker"]')) return;
    setActive(index);
    gridRef.current?.focus({ preventScroll: true });
    if (e.shiftKey) propsRef.current.onToggle(id, true);
    else if (e.metaKey || e.ctrlKey) propsRef.current.onToggle(id, false);
  }, []);
  const onSelectCell = useCallback21((e, index, id) => {
    e.stopPropagation();
    setActive(index);
    propsRef.current.onToggle(id, e.shiftKey);
  }, []);
  const style = { [cssVar("cols")]: gridTemplate(columns, props.nameMin) };
  const activeId = rows[active] && active >= start && active < end ? rowId(rows[active].channel.id) : void 0;
  return jsxs52(
    "div",
    {
      ref: gridRef,
      role: "grid",
      "aria-label": t("table_label"),
      "aria-multiselectable": "true",
      "aria-rowcount": rows.length + 1,
      "aria-colcount": columns.length,
      "aria-activedescendant": activeId,
      tabIndex: 0,
      className: cx("mtable"),
      "data-part": "manage-table",
      style,
      onKeyDown,
      onScroll,
      children: [
        jsx60("div", { role: "rowgroup", children: jsx60("div", { role: "row", "aria-rowindex": 1, className: cx("mhead"), "data-part": "manage-head", children: columns.map((c) => jsx60(
          HeadCell,
          {
            col: c,
            t,
            sort,
            onSort,
            allSelected: props.allSelected,
            someSelected: props.someSelected,
            count: rows.length,
            onSelectAll: props.allSelected ? props.onClearSelection : props.onSelectAll
          },
          c
        )) }) }),
        jsxs52("div", { role: "rowgroup", ref: bodyRef, children: [
          start > 0 ? jsx60("div", { "aria-hidden": "true", "data-part": "manage-spacer-top", style: { height: `${start * ROW_H}px` } }) : null,
          rows.slice(start, end).map((row, k) => {
            const i = start + k;
            const id = row.channel.id;
            return jsx60(
              Row2,
              {
                domId: rowId(id),
                index: i,
                row,
                columns,
                selected: selected.has(id),
                active: i === active,
                editing: editing && editing.id === id ? editing.field : null,
                error: props.errors[id] ?? null,
                folder: row.channel.folder_id ? props.folders.get(row.channel.folder_id) ?? null : null,
                tags: props.tags,
                folderOptions: props.folderOptions,
                tagOptions: props.tagOptions,
                nowS: props.nowS,
                locale,
                formats,
                onRowClick,
                onSelectCell,
                handlers: propsRef
              },
              id
            );
          }),
          jsx60("div", { "aria-hidden": "true", "data-part": "manage-spacer-bottom", style: { height: `${Math.max(0, rows.length - end) * ROW_H}px` } })
        ] })
      ]
    }
  );
}
function HeadCell({
  col,
  t,
  sort,
  onSort,
  allSelected,
  someSelected,
  count: count2,
  onSelectAll
}) {
  const fmtLocale = useLocale();
  if (col === "select") {
    return jsx60(
      "div",
      {
        role: "columnheader",
        className: cx("mcell mhead-cell"),
        "data-col": "select",
        onClick: (e) => {
          e.stopPropagation();
          onSelectAll();
        },
        children: jsx60(
          Checkbox6,
          {
            checked: allSelected ? true : someSelected ? "indeterminate" : false,
            onCheckedChange: () => void 0,
            tabIndex: -1,
            "data-part": "manage-select-all",
            "aria-label": t("select_all", { count: formatNumber(count2, fmtLocale) })
          }
        )
      }
    );
  }
  const sortable = SORTABLE.has(col);
  const on = sort.key === col;
  const ariaSort = !sortable ? void 0 : on ? sort.dir === "asc" ? "ascending" : "descending" : "none";
  const label = t(`columns.${col}`);
  const hint = col === "last" || col === "rhythm" || col === "shorts" || col === "watched" ? t(`column_hints.${col}`) : void 0;
  return jsx60(
    "div",
    {
      role: "columnheader",
      "aria-sort": ariaSort,
      className: cx("mcell mhead-cell"),
      "data-col": col,
      "data-num": NUMERIC_COLUMNS.has(col) ? "true" : void 0,
      children: sortable ? jsxs52("button", { type: "button", tabIndex: -1, className: cx("bare msort"), title: hint, "aria-label": t("sort_by", { name: label }), onClick: () => onSort(col), children: [
        jsx60("span", { className: cx("truncate"), children: label }),
        jsx60(Codicon43, { name: on && sort.dir === "desc" ? "arrow-down" : "arrow-up", size: 12, className: cx("msort-icon") })
      ] }) : jsx60("span", { className: cx("truncate"), children: label })
    }
  );
}
var Row2 = memo(function Row3({
  domId,
  index,
  row,
  columns,
  selected,
  active,
  editing,
  error,
  folder,
  tags,
  folderOptions,
  tagOptions,
  nowS,
  locale,
  formats,
  onRowClick,
  onSelectCell,
  handlers
}) {
  const t = useT("manage");
  const c = row.channel;
  const h = () => handlers.current;
  const dash = jsx60("span", { className: cx("mnone"), children: "–" });
  const rowTags = c.tag_ids.map((id) => tags.get(id)).filter((x) => !!x);
  const cell = (col) => {
    switch (col) {
      case "select":
        return jsx60("div", { role: "gridcell", className: cx("mcell"), "data-col": "select", onClick: (e) => onSelectCell(e, index, c.id), children: jsx60(Checkbox6, { checked: selected, onCheckedChange: () => void 0, tabIndex: -1, "aria-label": t("select_row", { name: c.title }) }) }, col);
      case "name":
        return jsxs52("div", { role: "gridcell", className: cx("mcell"), "data-col": "name", children: [
          jsx60(ChannelAvatar, { title: c.title, thumb: c.thumb, size: 24 }),
          jsxs52("span", { className: cx("mname-text"), children: [
            jsxs52("span", { className: cx("mname-line"), children: [
              jsx60("span", { className: cx("mname-title truncate"), title: c.ai_note ? `${c.title} — ${c.ai_note}` : c.title, children: c.title }),
              jsx60(
                "button",
                {
                  type: "button",
                  tabIndex: -1,
                  className: cx("bare mfav"),
                  "data-part": "manage-fav",
                  "aria-pressed": c.favorite,
                  "aria-label": t("favorite"),
                  onClick: () => h().onFavorite(row),
                  children: jsx60(Codicon43, { name: c.favorite ? "star-full" : "star-empty", size: 13 })
                }
              ),
              c.muted ? jsx60("span", { className: cx("mmuted"), role: "img", "aria-label": t("muted"), title: t("muted"), children: jsx60(Codicon43, { name: "bell-slash", size: 12 }) }) : null
            ] }),
            error ? jsxs52("span", { className: cx("mrow-error t-label"), "data-part": "manage-row-error", role: "status", title: error, children: [
              jsx60(Codicon43, { name: "error", size: 12, className: cx("mrow-error-icon") }),
              jsx60("span", { className: cx("truncate"), children: error })
            ] }) : c.handle ? jsx60("span", { className: cx("mname-sub t-label truncate"), children: c.handle }) : null
          ] })
        ] }, col);
      case "folder":
        return jsxs52("div", { role: "gridcell", className: cx("mcell"), "data-col": "folder", children: [
          jsx60(
            "button",
            {
              type: "button",
              tabIndex: -1,
              className: cx("bare medit"),
              "data-part": "manage-folder-edit",
              "aria-haspopup": "listbox",
              "aria-expanded": editing === "folder",
              "aria-label": t("edit_folder", { name: c.title }),
              onClick: () => h().onEdit(editing === "folder" ? null : { id: c.id, field: "folder" }),
              children: folder ? jsx60(FolderChip, { folder }) : jsx60("span", { className: cx("mplaceholder t-label"), children: t("no_folder") })
            }
          ),
          editing === "folder" ? jsx60(
            Picker,
            {
              label: t("edit_folder", { name: c.title }),
              options: folderOptions,
              value: c.folder_id ?? "",
              searchable: true,
              onPick: (v) => h().onSetFolder(row, v || null),
              onCreate: (name) => h().onCreateFolder(row, name),
              createLabel: (name) => t("picker.create_folder", { name }),
              onClose: () => h().onEdit(null)
            }
          ) : null
        ] }, col);
      case "tags":
        return jsxs52("div", { role: "gridcell", className: cx("mcell"), "data-col": "tags", children: [
          jsx60(
            "button",
            {
              type: "button",
              tabIndex: -1,
              className: cx("bare medit"),
              "data-part": "manage-tags-edit",
              "aria-haspopup": "listbox",
              "aria-expanded": editing === "tags",
              "aria-label": t("edit_tags", { name: c.title }),
              onClick: () => h().onEdit(editing === "tags" ? null : { id: c.id, field: "tags" }),
              children: rowTags.length ? jsxs52(Fragment31, { children: [
                rowTags.slice(0, 2).map((tag) => jsx60(TagChip, { tag }, tag.id)),
                rowTags.length > 2 ? jsxs52("span", { className: cx("mmore t-label"), children: [
                  "+",
                  rowTags.length - 2
                ] }) : null
              ] }) : jsx60("span", { className: cx("mplaceholder t-label"), "data-hover": "true", children: t("add_tags") })
            }
          ),
          editing === "tags" ? jsx60(
            Picker,
            {
              label: t("edit_tags", { name: c.title }),
              options: tagOptions,
              mode: "multi",
              values: c.tag_ids,
              searchable: true,
              onCommit: (ids) => h().onSetTags(row, ids),
              onCreate: (name, marked) => h().onCreateTag(row, name, marked ?? c.tag_ids),
              createLabel: (name) => t("picker.create_tag", { name }),
              onClose: () => h().onEdit(null)
            }
          ) : null
        ] }, col);
      case "last":
        return jsx60(
          "div",
          {
            role: "gridcell",
            className: cx("mcell t-label"),
            "data-col": "last",
            "data-num": "true",
            title: c.last_video_at ? new Date(c.last_video_at * 1e3).toLocaleDateString(locale) : void 0,
            children: c.last_video_at ? formatRelative(c.last_video_at, nowS * 1e3, locale) : dash
          },
          col
        );
      case "rhythm": {
        const v = c.videos_per_week;
        return jsx60("div", { role: "gridcell", className: cx("mcell"), "data-col": "rhythm", "data-num": "true", children: v == null ? dash : t("rhythm_value", { n: (v < 10 ? formats.one : formats.zero).format(v) }) }, col);
      }
      case "shorts":
        return jsx60("div", { role: "gridcell", className: cx("mcell"), "data-col": "shorts", "data-num": "true", children: c.shorts_ratio == null ? dash : formats.pct.format(c.shorts_ratio) }, col);
      case "watched":
        return jsx60("div", { role: "gridcell", className: cx("mcell"), "data-col": "watched", "data-num": "true", children: row.watched_90d == null ? dash : formatNumber(row.watched_90d, locale) }, col);
      case "relation":
        return jsx60("div", { role: "gridcell", className: cx("mcell t-label"), "data-col": "relation", children: t(`relation.${c.relation}`) }, col);
    }
  };
  return jsx60(
    "div",
    {
      id: domId,
      role: "row",
      "aria-rowindex": index + 2,
      "aria-selected": selected,
      className: cx("mrow"),
      "data-part": "manage-row",
      "data-channel": c.id,
      "data-active": active ? "true" : void 0,
      "data-editing": editing ? "true" : void 0,
      "data-error": error ? "true" : void 0,
      draggable: editing ? void 0 : true,
      onDragStart: (e) => {
        if (e.dataTransfer) h().onDragStart(row, e.dataTransfer);
      },
      onClick: (e) => onRowClick(e, index, c.id),
      children: columns.map(cell)
    }
  );
});
function ManageTableSkeleton({ columns, rows = 12 }) {
  const t = useT("manage");
  const style = { [cssVar("cols")]: gridTemplate(columns) };
  const widths = ["52%", "64%", "44%", "72%", "58%", "48%"];
  return jsxs52("div", { role: "grid", "aria-label": t("loading"), "aria-busy": "true", className: cx("mtable"), "data-part": "manage-table", style, children: [
    jsx60("div", { role: "rowgroup", children: jsx60("div", { role: "row", className: cx("mhead"), "data-part": "manage-head", children: columns.map((c) => jsx60("div", { role: "columnheader", className: cx("mcell mhead-cell"), "data-col": c, "data-num": NUMERIC_COLUMNS.has(c) ? "true" : void 0, children: c === "select" ? null : jsx60("span", { className: cx("truncate"), children: t(`columns.${c}`) }) }, c)) }) }),
    jsx60("div", { role: "rowgroup", children: Array.from({ length: rows }, (_, i) => jsx60("div", { role: "row", className: cx("mrow"), "data-part": "manage-row", "data-skeleton": true, "aria-hidden": "true", children: columns.map((c) => jsx60("div", { role: "gridcell", className: cx("mcell"), "data-col": c, "data-num": NUMERIC_COLUMNS.has(c) ? "true" : void 0, children: c === "name" ? jsxs52(Fragment31, { children: [
      jsx60(ChannelAvatarSkeleton, { size: 24 }),
      jsx60("span", { className: cx("mname-text"), children: jsx60("span", { className: cx("t-body"), children: jsx60(SkLine, { width: widths[i % widths.length] }) }) })
    ] }) : c === "folder" || c === "tags" ? jsx60(ChipSkeleton, { width: c === "folder" ? "76px" : "56px" }) : c === "select" ? null : jsx60("span", { className: cx("t-label"), children: jsx60(SkLine, { width: "32px" }) }) }, c)) }, i)) })
  ] });
}
function SkLine({ width }) {
  return jsx60("span", { className: cx("sk-line"), style: { width }, children: jsx60("span", { className: cx("sk"), style: { [cssVar("sk-w")]: "100%" } }) });
}

// desktop-src/pages/manage/index.tsx
import { Fragment as Fragment32, jsx as jsx61, jsxs as jsxs53 } from "react/jsx-runtime";
var RAIL_SPACE = 208 + 16;
var NARROW_PX2 = 700;
var PAGE = 2e3;
var DRAG_TYPE = `application/x-${CLASS_PREFIX}channels`;
async function fetchAllChannels() {
  const out = [];
  for (let page = 0; page < 50; page++) {
    const data = await restCall("GET /channels", { query: { limit: PAGE, ...out.length ? { offset: out.length } : {} } });
    out.push(...data.items);
    if (!data.items.length || out.length >= data.total) break;
  }
  return out;
}
function retry4(failureCount, error) {
  return error instanceof TubeApiError && error.transport && failureCount < 2;
}
function readView() {
  try {
    return parseView(maybePluginContext()?.storage.get(VIEW_KEY, null));
  } catch {
    return parseView(null);
  }
}
function writeView(value) {
  try {
    maybePluginContext()?.storage.set(VIEW_KEY, value);
  } catch {
  }
}
function useWidth(ref, key) {
  const [width, setWidth] = useState46(null);
  useLayoutEffect6(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      const w = Math.round(entries[0]?.contentRect.width ?? 0);
      if (w > 0) setWidth((prev) => prev === w ? prev : w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, key]);
  return width;
}
function ManagePage() {
  return jsx61(ManageView, {});
}
function ManageView({ initial: initial2 }) {
  useManageStyles();
  const t = useT("manage");
  const tc2 = useT();
  const fmt = useFormatCount();
  const plural6 = useCallback22((key, n, vars2 = {}) => t(`${key}_${n === 1 ? "one" : "other"}`, { ...vars2, count: fmt(n) }), [t, fmt]);
  const [filters, setFilters] = useState46(() => ({ ...readView().filters, ...initial2?.filters }));
  const [sort, setSort] = useState46(() => initial2?.sort ?? readView().sort);
  useEffect42(() => writeView({ filters, sort }), [filters, sort]);
  const channelsQ = useQuery3({
    queryKey: restQueryKey("GET /channels", { query: { view: "manage" } }),
    queryFn: fetchAllChannels,
    retry: retry4
  });
  const foldersQ = useRest("GET /folders", {});
  const tagsQ = useRest("GET /tags", {});
  useLibraryLive();
  const status = useStatus().data;
  const browserOnline = (status?.devices_online ?? 0) > 0;
  const neverPaired = useNeverPaired();
  const demoLoaded = useDemoLoaded();
  const byIdRef = useRef41(/* @__PURE__ */ new Map());
  const namesRef = useRef41({ folders: /* @__PURE__ */ new Map(), tags: /* @__PURE__ */ new Map() });
  const actions = useManageActions({
    t,
    tc: tc2,
    plural: plural6,
    current: (id) => byIdRef.current.get(id),
    folderName: (id) => id ? namesRef.current.folders.get(id) ?? "" : t("no_folder"),
    tagName: (id) => namesRef.current.tags.get(id) ?? ""
  });
  const folders = useMemo11(() => actions.folderView(foldersQ.data?.items ?? []), [foldersQ.data, actions.folderView]);
  const tags = useMemo11(() => tagsQ.data?.items ?? [], [tagsQ.data]);
  const folderMap = useMemo11(() => new Map(folders.map((f) => [f.id, f])), [folders]);
  const folderNames = useMemo11(() => new Map(folders.map((f) => [f.id, f.name])), [folders]);
  const tagMap = useMemo11(() => new Map(tags.map((x) => [x.id, x])), [tags]);
  const tagNames = useMemo11(() => new Map(tags.map((x) => [x.id, x.name])), [tags]);
  namesRef.current = { folders: folderNames, tags: tagNames };
  const tree = useMemo11(() => folderTree(folders), [folders]);
  const allRows = useMemo11(() => (channelsQ.data ?? []).map(actions.view), [channelsQ.data, actions.view]);
  const byId = useMemo11(() => new Map(allRows.map((r) => [r.channel.id, r])), [allRows]);
  byIdRef.current = byId;
  const nowS = useMemo11(() => Math.floor(Date.now() / 1e3), [channelsQ.data]);
  const effective = useMemo11(() => pruneFilters(filters, foldersQ.data?.items, tagsQ.data?.items), [filters, foldersQ.data, tagsQ.data]);
  const scope = useMemo11(() => allRows.filter((r) => inRelation(r.channel.relation, effective.relation)), [allRows, effective.relation]);
  const filtered = useMemo11(() => applyFilters(allRows, effective, { folders, nowS }), [allRows, effective, folders, nowS]);
  const sorted = useMemo11(() => sortRows(filtered, sort, folderNames, tagNames), [filtered, sort, folderNames, tagNames]);
  const order = useMemo11(() => sorted.map((r) => r.channel.id), [sorted]);
  const counts = useMemo11(() => folderCounts(scope, folders), [scope, folders]);
  const patchFilters = (next) => setFilters((f) => ({ ...f, ...next }));
  const clearFilters = () => setFilters({ ...DEFAULT_FILTERS });
  const rootRef = useRef41(null);
  const data = channelsQ.data;
  const hasChannels = !!data && data.length > 0;
  const width = useWidth(rootRef, hasChannels);
  const narrow = width !== null && width < NARROW_PX2;
  const tableWidth = width === null ? null : narrow ? width : width - RAIL_SPACE;
  const nameMin = useMemo11(() => nameNeed(allRows), [allRows]);
  const columns = useMemo11(() => fitColumns(dataColumns(allRows), tableWidth, nameMin), [allRows, tableWidth, nameMin]);
  const [selected, setSelected] = useState46(() => new Set(initial2?.selected ?? []));
  const anchor = useRef41(null);
  const [editing, setEditing] = useState46(initial2?.editing ?? null);
  useEffect42(() => {
    if (!channelsQ.data) return;
    setSelected((s) => {
      const next = new Set([...s].filter((id) => byId.has(id)));
      return next.size === s.size ? s : next;
    });
  }, [channelsQ.data, byId]);
  const onToggle = useCallback22(
    (id, range) => {
      if (range && anchor.current) {
        const ids = rangeIds(order, anchor.current, id);
        setSelected((s) => /* @__PURE__ */ new Set([...s, ...ids]));
        return;
      }
      anchor.current = id;
      setSelected((s) => {
        const next = new Set(s);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
    },
    [order]
  );
  const onExtend = useCallback22(
    (from, to) => {
      if (!anchor.current) anchor.current = from;
      const ids = rangeIds(order, anchor.current, to);
      setSelected((s) => /* @__PURE__ */ new Set([...s, ...ids]));
    },
    [order]
  );
  const selectAll = useCallback22(() => setSelected((s) => /* @__PURE__ */ new Set([...s, ...order])), [order]);
  const clearSelection = useCallback22(() => {
    anchor.current = null;
    setSelected(/* @__PURE__ */ new Set());
  }, []);
  const allSelected = order.length > 0 && order.every((id) => selected.has(id));
  const someSelected = !allSelected && order.some((id) => selected.has(id));
  const visible = useMemo11(() => new Set(order), [order]);
  const hidden = [...selected].filter((id) => !visible.has(id)).length;
  const selectedIds = () => [...selected];
  const folderOptions = useMemo11(
    () => [
      { value: "", label: t("no_folder"), icon: "circle-slash" },
      ...tree.map(({ folder, level }) => ({ value: folder.id, label: folder.name, icon: "folder", level }))
    ],
    [tree, t]
  );
  const tagOptions = useMemo11(() => tags.map((x) => ({ value: x.id, label: x.name, icon: "tag" })), [tags]);
  const untagOptions = useMemo11(() => {
    const present = /* @__PURE__ */ new Set();
    for (const id of selected) for (const tg of byId.get(id)?.channel.tag_ids ?? []) present.add(tg);
    return tagOptions.filter((o) => present.has(o.value));
  }, [selected, byId, tagOptions]);
  const setFolder = (row, folderId, folderLabel) => {
    const prev = row.channel.folder_id ?? null;
    if (prev === folderId) return;
    const name = row.channel.title;
    const message = folderId ? plural6("toast.move", 1, { name, folder: folderLabel ?? folderNames.get(folderId) ?? "" }) : plural6("toast.move_none", 1, { name });
    void actions.patch(row.channel.id, { folder_id: folderId }, { folder_id: prev }, message);
  };
  const setTags = (row, ids) => {
    const prev = row.channel.tag_ids;
    if (prev.length === ids.length && prev.every((x) => ids.includes(x))) return;
    void actions.patch(row.channel.id, { tag_ids: ids }, { tag_ids: [...prev] }, t("toast.tags_set", { name: row.channel.title }));
  };
  const rowHandlers = {
    onToggle,
    onEdit: setEditing,
    onFavorite: (row) => {
      const fav = row.channel.favorite;
      void actions.patch(row.channel.id, { favorite: !fav }, { favorite: fav }, null);
    },
    onSetFolder: (row, folderId) => setFolder(row, folderId),
    onCreateFolder: async (row, name) => {
      const folder = await actions.createFolder(name);
      if (folder) setFolder(row, folder.id, folder.name);
    },
    onSetTags: setTags,
    onCreateTag: async (row, name, marked) => {
      const tag = await actions.createTag(name);
      if (tag) setTags(row, [...marked.filter((x) => x !== tag.id), tag.id]);
    },
    onDragStart: (row, dt) => {
      const id = row.channel.id;
      const ids = selected.has(id) ? selectedIds() : [id];
      dt.setData("text/plain", `channel:${id}`);
      dt.setData(DRAG_TYPE, JSON.stringify(ids));
      dt.effectAllowed = "move";
    }
  };
  const onDropTo = (target, dt) => {
    let ids = [];
    try {
      const raw = dt.getData(DRAG_TYPE);
      const parsed = raw ? JSON.parse(raw) : null;
      if (Array.isArray(parsed)) ids = parsed.filter((x) => typeof x === "string");
    } catch {
      ids = [];
    }
    if (!ids.length) {
      const text2 = dt.getData("text/plain").trim();
      const m = text2.match(/^channel:(.+)$/);
      if (m) ids = [m[1]];
      else if (/^UC[\w-]{22}$/.test(text2)) ids = [text2];
    }
    ids = ids.filter((id) => byId.has(id));
    if (ids.length) void actions.batch("move", ids, target);
  };
  const [openFilter, setOpenFilter] = useState46(null);
  const searchRef = useRef41(null);
  const chipLabel2 = (chip) => {
    switch (chip) {
      case "folder":
        return effective.folder === "none" ? t("rail.none") : t("chips.folder", { name: folderNames.get(effective.folder ?? "") ?? "" });
      case "tag":
        return t("chips.tag", { name: tagNames.get(effective.tag ?? "") ?? "" });
      case "relation":
        return t(`relation.${effective.relation}`);
      case "favorite":
        return t("filters.favorite");
      case "muted":
        return t("filters.muted");
      case "stale":
        return t("chips.stale", { count: effective.staleMonths ?? 0 });
    }
  };
  const filterMenu = (key, label, active, options, value, onPick) => jsxs53("span", { className: cx("manchor"), children: [
    jsxs53(
      "button",
      {
        type: "button",
        className: cx("bare chip t-label mfilter"),
        "data-part": "manage-filter",
        "data-filter": key,
        "data-active": active ? "true" : void 0,
        "aria-haspopup": "listbox",
        "aria-expanded": openFilter === key,
        onClick: () => setOpenFilter((o) => o === key ? null : key),
        children: [
          jsx61("span", { children: label }),
          jsx61(Codicon44, { name: "chevron-down", size: 12, className: cx("mfilter-caret") })
        ]
      }
    ),
    openFilter === key ? jsx61(Picker, { label, options, value, onPick, onClose: () => setOpenFilter(null) }) : null
  ] }, key);
  const toggleFilter = (key, label, icon) => jsxs53(
    "button",
    {
      type: "button",
      className: cx("bare chip t-label mfilter"),
      "data-part": "manage-filter",
      "data-filter": key,
      "data-active": effective[key] ? "true" : void 0,
      "aria-pressed": effective[key],
      onClick: () => patchFilters({ [key]: !effective[key] }),
      children: [
        jsx61(Codicon44, { name: effective[key] ? "check" : icon, size: 12 }),
        jsx61("span", { children: label })
      ]
    },
    key
  );
  const filterChildren = [
    narrow ? filterMenu(
      "folder",
      t("filters.folder"),
      !!effective.folder,
      [
        { value: "", label: t("filters.folder_all"), icon: "list-flat", hint: fmt(counts.get("all") ?? 0) },
        { value: "none", label: t("rail.none"), icon: "circle-slash", hint: fmt(counts.get("none") ?? 0) },
        ...tree.map(({ folder, level }) => ({ value: folder.id, label: folder.name, icon: "folder", level, hint: fmt(counts.get(folder.id) ?? 0) }))
      ],
      effective.folder ?? "",
      (v) => patchFilters({ folder: v || null })
    ) : null,
    tags.length ? filterMenu(
      "tag",
      t("filters.tag"),
      !!effective.tag,
      [{ value: "", label: t("filters.tag_all") }, ...tagOptions],
      effective.tag ?? "",
      (v) => patchFilters({ tag: v || null })
    ) : null,
    filterMenu(
      "relation",
      t("filters.relation"),
      effective.relation !== "active",
      RELATION_FILTERS.map((r) => ({ value: r, label: t(`relation.${r}`) })),
      effective.relation,
      (v) => patchFilters({ relation: RELATION_FILTERS.find((r) => r === v) ?? "active" })
    ),
    toggleFilter("favorite", t("filters.favorite"), "star-empty"),
    toggleFilter("muted", t("filters.muted"), "bell-slash"),
    filterMenu(
      "stale",
      t("filters.stale"),
      !!effective.staleMonths,
      [{ value: "", label: t("filters.stale_any") }, ...STALE_MONTHS.map((m) => ({ value: String(m), label: t("filters.stale_option", { count: m }) }))],
      effective.staleMonths ? String(effective.staleMonths) : "",
      (v) => patchFilters({ staleMonths: v ? Number(v) : null })
    ),
    ...activeChips(effective).map((chip) => {
      const label = chipLabel2(chip);
      return jsxs53("span", { className: cx("chip t-label mchip"), "data-part": "manage-chip", "data-filter": chip, children: [
        jsx61("span", { className: cx("chip-label"), children: label }),
        jsx61(
          "button",
          {
            type: "button",
            className: cx("bare chip-remove"),
            "data-part": "chip-remove",
            "aria-label": t("chips.remove", { name: label }),
            onClick: () => setFilters((f) => clearChip(f, chip)),
            children: jsx61(Codicon44, { name: "close", size: 10 })
          }
        )
      ] }, `chip-${chip}`);
    }),
    jsx61("span", { className: cx("mcount t-label"), "data-part": "manage-count", "aria-live": "polite", children: t("count", { shown: fmt(sorted.length), total: fmt(scope.length) }) }, "count")
  ];
  const subscribed = allRows.filter((r) => r.channel.relation === "subscribed").length;
  const followed = allRows.filter((r) => r.channel.relation === "followed").length;
  const extNotice = pickExtNotice({ status, neverPaired, needed: subscribed > 0 });
  const banner = extNotice === "ext_not_paired" ? jsx61(Banner, { tone: "info", icon: "extensions", action: { label: t("banner.connect"), onClick: () => openDialog("onboarding", { step: "pair" }) }, children: t("banner.ext_not_paired") }) : extNotice === "ext_disconnected" ? jsx61(Banner, { tone: "info", icon: "debug-disconnect", action: { label: t("banner.reconnect"), onClick: () => openDialog("onboarding", { step: "pair" }) }, children: t("banner.ext_disconnected") }) : void 0;
  const toolbar = hasChannels ? jsxs53("div", { className: cx("mtoolbar"), children: [
    jsx61(
      FilterBar,
      {
        query: filters.q,
        onQueryChange: (q) => patchFilters({ q }),
        placeholder: t("filters.search"),
        searchRef,
        onClear: hasFilters(effective) ? clearFilters : void 0,
        children: filterChildren
      }
    ),
    selected.size ? jsx61(
      BatchBar,
      {
        count: selected.size,
        hidden,
        plural: plural6,
        folderOptions,
        tagOptions,
        untagOptions,
        onMove: (fid) => void actions.batch("move", selectedIds(), fid),
        onCreateFolder: async (name) => {
          const ids = selectedIds();
          const folder = await actions.createFolder(name);
          if (folder) await actions.batch("move", ids, folder.id, { folder: folder.name });
        },
        onTag: (tagId) => void actions.batch("tag", selectedIds(), tagId),
        onCreateTag: async (name) => {
          const ids = selectedIds();
          const tag = await actions.createTag(name);
          if (tag) await actions.batch("tag", ids, tag.id, { tag: tag.name });
        },
        onUntag: (tagId) => void actions.batch("untag", selectedIds(), tagId),
        onOp: (op) => void actions.batch(op, selectedIds()),
        onRead: () => void actions.markRead(selectedIds()),
        onOrganize: () => openDialog("organize", { channelIds: selectedIds() }),
        onClear: clearSelection
      }
    ) : null
  ] }) : void 0;
  let body;
  if (!data && channelsQ.error) {
    body = jsx61(ErrorView, { error: channelsQ.error, title: t("error.title"), onRetry: () => void channelsQ.refetch() });
  } else if (!data) {
    body = jsx61("div", { className: cx("mlayout"), ref: rootRef, children: jsx61("div", { className: cx("mmain"), children: jsx61(ManageTableSkeleton, { columns: fitColumns(ALL_COLUMNS, tableWidth) }) }) });
  } else if (!hasChannels) {
    body = jsx61(
      EmptyView,
      {
        icon: "organization",
        title: t("empty.title"),
        description: t("empty.description"),
        action: jsx61(Button38, { onClick: () => showSection("home"), children: t("empty.action") })
      }
    );
  } else {
    body = jsxs53("div", { className: cx("mlayout"), ref: rootRef, "data-part": "manage", "data-narrow": narrow ? "true" : void 0, children: [
      narrow ? null : jsx61(
        Rail,
        {
          tree,
          counts,
          current: effective.folder,
          onSelect: (folder) => patchFilters({ folder }),
          onDropTo,
          onCreate: (name) => void actions.createFolder(name, true),
          onRename: (id, name) => void actions.renameFolder(id, name),
          onFavorite: (folder) => void actions.setFolderFavorite(folder, folder.favorite !== true)
        }
      ),
      jsx61("div", { className: cx("mmain"), children: sorted.length ? jsx61(
        ManageTable,
        {
          rows: sorted,
          columns,
          nameMin,
          sort,
          onSort: (key) => setSort((s) => nextSort(s, key)),
          selected,
          onExtend,
          onSelectAll: selectAll,
          onClearSelection: clearSelection,
          allSelected,
          someSelected,
          folders: folderMap,
          folderOptions,
          tags: tagMap,
          tagOptions,
          errors: actions.errors,
          editing,
          nowS,
          ...rowHandlers
        }
      ) : jsx61("div", { "data-part": "manage-no-results", children: jsx61(
        EmptyView,
        {
          icon: "filter",
          title: t("no_results.title"),
          description: t("no_results.description"),
          action: jsx61(Button38, { variant: "outline", size: "sm", onClick: clearFilters, children: t("no_results.action") })
        }
      ) }) })
    ] });
  }
  return (
    // section selector (Subscriptions · Manage · Cleanup), the same on all three screens
    jsx61(SectionFrame, { current: "manage", children: jsx61(
      Page,
      {
        title: t("title"),
        subtitle: hasChannels ? t("subtitle", { subscribed: fmt(subscribed), followed: fmt(followed) }) : void 0,
        actions: (
          // with no channels at all, the way forward is the Welcome (the empty state's button is the main one);
          // the button is always there: the fixed way into the Welcome dialog (browser, channel link, demo). With a
          // browser online it says so instead of asking to connect one that is already connected.
          jsxs53(Fragment32, { children: [
            jsxs53(
              Button38,
              {
                variant: "outline",
                size: "sm",
                "data-part": "manage-connect",
                "data-state": browserOnline ? "connected" : "idle",
                title: t(browserOnline ? "actions.connected_hint" : "actions.connect_hint"),
                onClick: () => openDialog("onboarding", {}),
                children: [
                  jsx61(Codicon44, { name: browserOnline ? "check" : "plug", size: 14 }),
                  jsx61("span", { children: t(browserOnline ? "actions.connected" : "actions.connect") })
                ]
              }
            ),
            jsxs53("span", { className: cx("page-actions-tail"), children: [
              !data || hasChannels ? jsxs53(Button38, { size: "sm", onClick: () => openDialog("organize"), children: [
                jsx61(Codicon44, { name: "sparkle", size: 14 }),
                jsx61("span", { children: t("actions.organize") })
              ] }) : null,
              jsx61(ManageMore, {})
            ] })
          ] })
        ),
        toolbar,
        banner: withDemoNotice(demoLoaded, banner),
        fill: data ? hasChannels : !channelsQ.error,
        children: body
      }
    ) })
  );
}

// desktop-src/panes/index.tsx
import {
  Button as Button40,
  Codicon as Codicon45,
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
  SearchField as SearchField2,
  Tip as Tip5,
  atom as atom19,
  host as host29,
  useValue as useValue21
} from "@hermes/plugin-sdk";
import { useCallback as useCallback24, useEffect as useEffect43, useMemo as useMemo13, useRef as useRef43, useState as useState48 } from "react";

// desktop-src/panes/actions.ts
import { host as host28 } from "@hermes/plugin-sdk";
import { useCallback as useCallback23, useMemo as useMemo12, useRef as useRef42, useState as useState47 } from "react";
var UNDO_MS5 = 7e3;
var channelKey = (id, field) => `c:${id}:${field}`;
var folderKey2 = (id) => `f:${id}:parent_id`;
var folderFavKey = (id) => `f:${id}:favorite`;
function applyOverlay(folders, channels, overlay) {
  const f = overlay.fields;
  if (!Object.keys(f).length) return { folders: [...folders], channels: [...channels] };
  const out = {
    folders: folders.map((x) => {
      const l = f[folderKey2(x.id)];
      const fav = f[folderFavKey(x.id)];
      let next = l ? { ...x, parent_id: l.value } : x;
      if (fav) next = { ...next, favorite: fav.value };
      return next;
    }),
    channels: channels.map((c) => {
      let next = c;
      for (const field of ["folder_id", "favorite", "muted"]) {
        const l = f[channelKey(c.id, field)];
        if (l) next = { ...next, [field]: l.value };
      }
      return next;
    })
  };
  return out;
}
function readAdjusted(byChannel, overlay) {
  if (!byChannel) return null;
  if (!overlay.readAll && !overlay.read.size) return { ...byChannel };
  const out = {};
  for (const [id, n] of Object.entries(byChannel)) out[id] = overlay.readAll || overlay.read.has(id) ? 0 : n;
  return out;
}
var REFRESH_ROUTES = ["GET /channels", "GET /folders", "GET /state", "GET /status", "GET /feed"];
function refresh() {
  return invalidateRest(...REFRESH_ROUTES).catch(() => void 0);
}
async function markReadChanges(sinceTs) {
  const { items } = await restCall("GET /changes", { query: { limit: 20 } });
  return items.filter((c) => c.action === "mark_read" && c.undone_at == null && c.ts >= sinceTs).slice(0, 1).map((c) => c.id);
}
function storeFolder2(answer) {
  const folder = answer;
  if (!folder || typeof folder.id !== "string") return;
  updateRestData("GET /folders", (old) => ({ ...old, items: old.items.map((f) => f.id === folder.id ? { ...f, ...folder } : f) }));
}
function usePaneActions(t, tc2) {
  const [fields2, setFields] = useState47({});
  const [reads, setReads] = useState47({});
  const token = useRef42(0);
  const put = useCallback23((key, value) => {
    const tk = ++token.current;
    setFields((f) => ({ ...f, [key]: { value, token: tk } }));
    return tk;
  }, []);
  const settle = useCallback23((key, tk) => {
    setFields((f) => {
      if (f[key]?.token !== tk) return f;
      const next = { ...f };
      delete next[key];
      return next;
    });
  }, []);
  const fail = useCallback23(
    (msg, error) => host28.notify({ kind: "error", message: t(msg, { error: errorText(tc2, toApiError(error)) }) }),
    [t, tc2]
  );
  const change = useCallback23(
    (spec) => {
      const tk = put(spec.key, spec.after);
      spec.send(spec.after).then(
        async (answer) => {
          spec.store?.(answer);
          await refresh();
          settle(spec.key, tk);
          host28.notify({
            kind: "success",
            message: spec.message,
            durationMs: UNDO_MS5,
            action: {
              label: t("toast.undo"),
              onClick: () => {
                const tu = put(spec.key, spec.before);
                spec.send(spec.before).then(
                  async (answer2) => {
                    spec.store?.(answer2);
                    await refresh();
                    settle(spec.key, tu);
                  },
                  (error) => {
                    settle(spec.key, tu);
                    fail("toast.undo_failed", error);
                  }
                );
              }
            }
          });
        },
        (error) => {
          settle(spec.key, tk);
          fail("toast.failed", error);
        }
      );
    },
    [put, settle, fail, t]
  );
  const moveChannel = useCallback23(
    (c, folderId, message) => change({
      key: channelKey(c.id, "folder_id"),
      before: c.folder_id,
      after: folderId,
      send: (v) => restCall("PATCH /channels/{id}", { path: { id: c.id }, body: { folder_id: v } }),
      message
    }),
    [change]
  );
  const moveFolder = useCallback23(
    (f, parentId, message) => change({
      key: folderKey2(f.id),
      before: f.parent_id,
      after: parentId,
      send: (v) => restCall("PATCH /folders/{id}", { path: { id: f.id }, body: { parent_id: v } }),
      store: storeFolder2,
      message
    }),
    [change]
  );
  const setFlag = useCallback23(
    (c, field, value, message) => change({
      key: channelKey(c.id, field),
      before: c[field],
      after: value,
      send: (v) => restCall("PATCH /channels/{id}", { path: { id: c.id }, body: { [field]: v } }),
      message
    }),
    [change]
  );
  const setFolderFavorite = useCallback23(
    (f, value, message) => change({
      key: folderFavKey(f.id),
      before: f.favorite === true,
      after: value,
      send: (v) => restCall("PATCH /folders/{id}", { path: { id: f.id }, body: { favorite: v } }),
      store: storeFolder2,
      message
    }),
    [change]
  );
  const markRead = useCallback23(
    (scope, channelIds, messages) => {
      const op = ++token.current;
      const drop = () => setReads((r) => {
        const next = { ...r };
        delete next[op];
        return next;
      });
      setReads((r) => ({ ...r, [op]: scope.kind === "all" ? "all" : channelIds }));
      const since = Math.floor(Date.now() / 1e3) - 2;
      restCall("POST /read", { body: scope }).then(
        async (res) => {
          await refresh();
          drop();
          if (!res.changed) {
            host28.notify({ kind: "info", message: messages.nothing });
            return;
          }
          let undoIds = [];
          try {
            undoIds = await markReadChanges(since);
          } catch {
            undoIds = [];
          }
          host28.notify({
            kind: "success",
            message: messages.done,
            durationMs: UNDO_MS5,
            ...undoIds.length ? {
              action: {
                label: t("toast.undo"),
                onClick: () => {
                  Promise.all(undoIds.map((id) => restCall("POST /changes/{id}/undo", { path: { id } }))).then(
                    () => refresh(),
                    (error) => fail("toast.undo_failed", error)
                  );
                }
              }
            } : {}
          });
        },
        (error) => {
          drop();
          fail("toast.failed", error);
        }
      );
    },
    [fail, t]
  );
  const overlay = useMemo12(() => {
    const all = Object.values(reads);
    const read2 = /* @__PURE__ */ new Set();
    for (const r of all) if (r !== "all") for (const id of r) read2.add(id);
    return { fields: fields2, readAll: all.includes("all"), read: read2 };
  }, [fields2, reads]);
  return { overlay, moveChannel, moveFolder, setFlag, setFolderFavorite, markRead };
}

// desktop-src/panes/model.ts
function nodeKey(ref) {
  return ref.kind === "folder" || ref.kind === "channel" ? `${ref.kind}:${ref.id}` : ref.kind;
}
function parseKey(key) {
  if (!key) return null;
  if (key === "all" || key === "later" || key === "unfiled") return { kind: key };
  const i = key.indexOf(":");
  if (i < 0) return null;
  const kind = key.slice(0, i);
  const id = key.slice(i + 1);
  if (!id) return null;
  return kind === "folder" || kind === "channel" ? { kind, id } : null;
}
var collator = new Intl.Collator(void 0, { sensitivity: "base", numeric: true });
function byFolderOrder(a, b) {
  return Number(b.favorite === true) - Number(a.favorite === true) || a.sort - b.sort || collator.compare(a.name, b.name);
}
function byTitle(a, b) {
  return collator.compare(a.title, b.title);
}
function buildTree(folders, channels) {
  const folderMap = new Map(folders.map((f) => [f.id, f]));
  const kids = /* @__PURE__ */ new Map();
  for (const f of folders) {
    const parent = f.parent_id && folderMap.has(f.parent_id) && !reachesSelf(folderMap, f) ? f.parent_id : null;
    const list = kids.get(parent) ?? [];
    list.push(f);
    kids.set(parent, list);
  }
  const inFolder = /* @__PURE__ */ new Map();
  const unfiled = [];
  for (const c of channels) {
    if (c.folder_id && folderMap.has(c.folder_id)) {
      const list = inFolder.get(c.folder_id) ?? [];
      list.push(c);
      inFolder.set(c.folder_id, list);
    } else unfiled.push(c);
  }
  const build = (f) => ({
    folder: f,
    children: (kids.get(f.id) ?? []).sort(byFolderOrder).map(build),
    channels: (inFolder.get(f.id) ?? []).sort(byTitle)
  });
  return {
    roots: (kids.get(null) ?? []).sort(byFolderOrder).map(build),
    unfiled: unfiled.sort(byTitle),
    folders: folderMap,
    channels: new Map(channels.map((c) => [c.id, c]))
  };
}
function reachesSelf(map, f) {
  const seen2 = /* @__PURE__ */ new Set([f.id]);
  let p = f.parent_id;
  while (p) {
    if (seen2.has(p)) return true;
    seen2.add(p);
    p = map.get(p)?.parent_id ?? null;
  }
  return false;
}
function isInside(folders, id, ancestorId) {
  const map = folders instanceof Map ? folders : new Map(folders.map((f) => [f.id, f]));
  const seen2 = /* @__PURE__ */ new Set();
  let p = map.get(id)?.parent_id ?? null;
  while (p && !seen2.has(p)) {
    if (p === ancestorId) return true;
    seen2.add(p);
    p = map.get(p)?.parent_id ?? null;
  }
  return false;
}
function folderCounts2(tree, byChannel) {
  const out = /* @__PURE__ */ new Map();
  if (!byChannel) return out;
  const walk = (n) => {
    let sum2 = 0;
    for (const c of n.channels) sum2 += byChannel[c.id] ?? 0;
    for (const k of n.children) sum2 += walk(k);
    out.set(n.folder.id, sum2);
    return sum2;
  };
  for (const r of tree.roots) walk(r);
  return out;
}
function channelsIn(tree, ref) {
  if (ref.kind === "all") return [...tree.channels.keys()];
  if (ref.kind === "channel") return [ref.id];
  if (ref.kind === "unfiled") return tree.unfiled.map((c) => c.id);
  if (ref.kind !== "folder") return [];
  const out = [];
  const walk = (n) => {
    for (const c of n.channels) out.push(c.id);
    n.children.forEach(walk);
  };
  const find = (nodes) => {
    for (const n of nodes) {
      if (n.folder.id === ref.id) return n;
      const hit = find(n.children);
      if (hit) return hit;
    }
    return null;
  };
  const node = find(tree.roots);
  if (node) walk(node);
  return out;
}
function readScopeOf2(ref) {
  if (ref.kind === "all") return { kind: "all" };
  if (ref.kind === "folder" || ref.kind === "channel") return { kind: ref.kind, id: ref.id };
  return null;
}
function fold3(text2) {
  return text2.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}
function filterTree(tree, query) {
  const words = fold3(query).trim().split(/\s+/).filter(Boolean);
  if (!words.length) return { tree, matches: 0 };
  const hit = (text2) => {
    const hay = fold3(text2);
    return words.every((w) => hay.includes(w));
  };
  let matches2 = 0;
  const channelHit = (c) => hit(`${c.title} ${c.handle ?? ""}`);
  const walk = (n) => {
    if (hit(n.folder.name)) {
      matches2++;
      return n;
    }
    const children = n.children.map(walk).filter((k) => k !== null);
    const channels = n.channels.filter(channelHit);
    matches2 += channels.length;
    return children.length || channels.length ? { folder: n.folder, children, channels } : null;
  };
  const roots = tree.roots.map(walk).filter((k) => k !== null);
  const unfiled = tree.unfiled.filter(channelHit);
  matches2 += unfiled.length;
  return { tree: { ...tree, roots, unfiled }, matches: matches2 };
}
function favoritesOnly(tree) {
  let matches2 = 0;
  const walk = (n) => {
    if (n.folder.favorite === true) {
      matches2++;
      return n;
    }
    const children = n.children.map(walk).filter((k) => k !== null);
    const channels = n.channels.filter((c) => c.favorite);
    matches2 += channels.length;
    return children.length || channels.length ? { folder: n.folder, children, channels } : null;
  };
  const roots = tree.roots.map(walk).filter((k) => k !== null);
  const unfiled = tree.unfiled.filter((c) => c.favorite);
  matches2 += unfiled.length;
  return { tree: { ...tree, roots, unfiled }, matches: matches2 };
}
var CHANNEL_ID2 = /^UC[A-Za-z0-9_-]{22}$/;
function dragData(item) {
  return `${item.kind}:${item.id}`;
}
function parseDrag(data) {
  const text2 = (data ?? "").trim();
  if (CHANNEL_ID2.test(text2)) return { kind: "channel", id: text2 };
  const m = /^(channel|folder):(.+)$/.exec(text2);
  if (!m) return null;
  if (m[1] === "channel" && !CHANNEL_ID2.test(m[2])) return null;
  return { kind: m[1], id: m[2] };
}
var HOME_LATER_TAB = ":later";
var HOME_ALL_TAB = "all-new";
function onlyThis(tab, key, id) {
  const inc = tab.rules?.include;
  if (!inc || inc.all || inc.favorites) return false;
  const other = key === "folders" ? "channels" : "folders";
  const list = inc[key] ?? [];
  return list.length === 1 && list[0] === id && !(inc[other] ?? []).length && !(inc.tags ?? []).length && !(inc.themes ?? []).length && !(inc.lenses ?? []).length;
}
function homeTabFor(ref, tabs) {
  if (ref.kind === "later") return HOME_LATER_TAB;
  if (ref.kind === "all") return tabs?.find((t) => t.id === HOME_ALL_TAB)?.id ?? tabs?.find((t) => t.rules?.include?.all)?.id ?? HOME_ALL_TAB;
  if (ref.kind === "folder") return tabs?.find((t) => onlyThis(t, "folders", ref.id))?.id ?? null;
  if (ref.kind === "channel") return tabs?.find((t) => onlyThis(t, "channels", ref.id))?.id ?? null;
  return null;
}
var NOT_HERE4 = /\b404\b|not found|expected json|got html|plugin.*(disabled|not (installed|loaded|enabled))/i;
function failureKind2(error) {
  if (error instanceof TubeApiError) {
    if (error.code === "plugin_disabled") return "unavailable";
    if (error.transport) return NOT_HERE4.test(error.message) ? "unavailable" : "offline";
    return "error";
  }
  const api = toApiError(error);
  if (api.code === "plugin_disabled") return "unavailable";
  if (api.code !== "internal") return "error";
  return NOT_HERE4.test(api.message) ? "unavailable" : "offline";
}

// desktop-src/panes/MoveDialog.tsx
import { Button as Button39 } from "@hermes/plugin-sdk";
import { jsx as jsx62, jsxs as jsxs54 } from "react/jsx-runtime";
function MoveDialog({ subject, tree, onPick, onClose }) {
  const t = useT("panes");
  const pick = (id) => {
    onClose();
    if (id !== subject.current) onPick(id);
  };
  const render = (n, level) => {
    if (subject.kind === "folder" && n.folder.id === subject.id) return null;
    const kids = n.children.map((k) => render(k, level + 1)).filter(Boolean);
    return jsx62(
      TreeItem,
      {
        id: `dest:${n.folder.id}`,
        level,
        label: n.folder.name,
        icon: "folder",
        expanded: kids.length ? true : void 0,
        selected: subject.current === n.folder.id,
        onSelect: () => pick(n.folder.id),
        children: kids.length ? kids : void 0
      },
      n.folder.id
    );
  };
  return jsx62(
    DialogFrame,
    {
      size: "sm",
      title: t("move.title", { name: subject.name }),
      description: subject.kind === "channel" ? t("move.description_channel") : t("move.description_folder"),
      onClose,
      footer: jsx62(Button39, { variant: "outline", size: "sm", onClick: onClose, children: t("move.cancel") }),
      children: jsxs54(Tree, { label: t("move.title", { name: subject.name }), children: [
        jsx62(
          TreeItem,
          {
            id: "dest:",
            label: subject.kind === "channel" ? t("move.no_folder") : t("move.top_level"),
            icon: subject.kind === "channel" ? "circle-slash" : "list-tree",
            selected: subject.current === null,
            onSelect: () => pick(null)
          }
        ),
        tree.roots.map((n) => render(n, 1))
      ] })
    }
  );
}

// desktop-src/panes/prefs.ts
var PANE_KEYS = {
  expanded: "pane.expanded",
  selected: "pane.selected",
  target: "pane.target",
  /** "Only favorites" button (local to this Desktop, like the other panel preferences). */
  onlyFavorites: "pane.only_favorites"
};
var HOME_TAB_KEY3 = "home.tab";
function storage3() {
  try {
    return maybePluginContext()?.storage ?? null;
  } catch {
    return null;
  }
}
function readPref2(key, fallback2, valid2) {
  try {
    const value = storage3()?.get(key, fallback2);
    return valid2(value) ? value : fallback2;
  } catch {
    return fallback2;
  }
}
function writePref2(key, value) {
  try {
    storage3()?.set(key, value);
  } catch {
  }
}
var isStringList = (v) => Array.isArray(v) && v.every((x) => typeof x === "string");
var isBool = (v) => typeof v === "boolean";
var isText2 = (v) => typeof v === "string" && v.length > 0;

// desktop-src/panes/index.tsx
import { Fragment as Fragment33, jsx as jsx63, jsxs as jsxs55 } from "react/jsx-runtime";
var REFRESH_MS = 6e4;
var CHANNEL_QUERY = { relation: "subscribed,followed", limit: 2e3 };
var NO_PROFILE_ATOM2 = atom19("default");
function SubscriptionsPane() {
  return jsx63(PaneView, {});
}
function openMenuFrom(el) {
  const r = el.getBoundingClientRect();
  el.dispatchEvent(new window.MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: r.left + Math.min(r.width, 24), clientY: r.bottom }));
}
function sum(ids, counts) {
  let n = 0;
  for (const id of ids) n += counts[id] ?? 0;
  return n;
}
function presetFor(ref, name) {
  if (ref.kind === "folder") return { name, kind: "category", rules: { include: { folders: [ref.id] } } };
  if (ref.kind === "channel") return { name, kind: "channels", rules: { include: { channels: [ref.id] } } };
  return null;
}
function PaneView({ initialExpanded, initialQuery = "", initialOnlyFavorites }) {
  const t = useT("panes");
  const tc2 = useT();
  const profile = useValue21(host29.state?.profile ?? NO_PROFILE_ATOM2) || "default";
  const folders = useRest("GET /folders", {}, { refetchInterval: REFRESH_MS });
  const channels = useRest("GET /channels", { query: CHANNEL_QUERY }, { refetchInterval: REFRESH_MS });
  const state = useRest("GET /state", {}, { refetchInterval: REFRESH_MS });
  const tabs = useRest("GET /tabs", {}, { staleTime: REFRESH_MS });
  const status = useStatus();
  const st = status.data;
  const { overlay, moveChannel, moveFolder, setFlag, setFolderFavorite, markRead } = usePaneActions(t, tc2);
  useLibraryLive();
  const pulse = st ? `${st.new_total}:${st.last_rss_at}:${st.refresh_running}` : null;
  const lastPulse = useRef43(pulse);
  useEffect43(() => {
    if (lastPulse.current !== null && pulse !== null && pulse !== lastPulse.current) void invalidateRest("GET /state", "GET /channels");
    if (pulse !== null) lastPulse.current = pulse;
  }, [pulse]);
  const view = useMemo13(() => {
    const fItems = folders.data?.items;
    const cItems = channels.data?.items;
    if (!Array.isArray(fItems) || !Array.isArray(cItems)) return null;
    const merged = applyOverlay(
      fItems,
      cItems.map((r) => r.channel),
      overlay
    );
    return { tree: buildTree(merged.folders, merged.channels) };
  }, [folders.data, channels.data, overlay]);
  const serverCounts = state.data?.counts;
  const counts = useMemo13(() => readAdjusted(serverCounts?.by_channel, overlay), [serverCounts, overlay]);
  const byFolder = useMemo13(() => view && counts ? folderCounts2(view.tree, counts) : null, [view, counts]);
  const allCount = useMemo13(() => {
    if (!serverCounts || !counts) return null;
    if (overlay.readAll) return 0;
    return Math.max(0, (serverCounts.total ?? 0) - sum(overlay.read, serverCounts.by_channel ?? {}));
  }, [serverCounts, counts, overlay]);
  const [expanded, setExpanded] = useState48(() => new Set(initialExpanded ?? readPref2(PANE_KEYS.expanded, [], isStringList)));
  const [selected, setSelected] = useState48(() => readPref2(PANE_KEYS.selected, null, isText2));
  const [query, setQuery] = useState48(initialQuery);
  const [onlyFav, setOnlyFav] = useState48(() => initialOnlyFavorites ?? readPref2(PANE_KEYS.onlyFavorites, false, isBool));
  const [menuFor, setMenuFor] = useState48(null);
  const [moving, setMoving] = useState48(null);
  const told = useRef43(/* @__PURE__ */ new Set());
  const rootRef = useRef43(null);
  const fmt = useFormatCount();
  const toggle = useCallback24((key) => {
    setExpanded((s) => {
      const n = new Set(s);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      writePref2(PANE_KEYS.expanded, [...n]);
      return n;
    });
  }, []);
  const showOnlyFav = useCallback24((next) => {
    setOnlyFav(next);
    writePref2(PANE_KEYS.onlyFavorites, next);
  }, []);
  const favView = useMemo13(() => view && onlyFav ? favoritesOnly(view.tree) : null, [view, onlyFav]);
  const filtered = useMemo13(() => view && query.trim() ? filterTree(favView?.tree ?? view.tree, query) : null, [view, favView, query]);
  const shownByFolder = useMemo13(() => favView && counts ? folderCounts2(favView.tree, counts) : byFolder, [favView, counts, byFolder]);
  const nameOf = useCallback24(
    (ref) => {
      if (ref.kind === "folder") return view?.tree.folders.get(ref.id)?.name ?? "";
      if (ref.kind === "channel") return view?.tree.channels.get(ref.id)?.title ?? "";
      return t(`tree.${ref.kind}`);
    },
    [view, t]
  );
  const openInHome = useCallback24(
    (ref) => {
      const tabId = homeTabFor(ref, Array.isArray(tabs.data?.items) ? tabs.data.items : void 0);
      if (tabId) writePref2(HOME_TAB_KEY3, tabId);
      if (ref.kind === "folder" || ref.kind === "channel") writePref2(PANE_KEYS.target, { kind: ref.kind, id: ref.id, at: Date.now() });
      openSection("home");
      const key = nodeKey(ref);
      const name = nameOf(ref);
      const preset = presetFor(ref, name);
      if (!tabId && preset && !told.current.has(key)) {
        told.current.add(key);
        host29.notify({
          kind: "info",
          message: t("nav.no_tab", { name }),
          action: { label: t("nav.create_tab"), onClick: () => openDialog(DIALOG_IDS.tabEditor, { preset }) }
        });
      }
    },
    [tabs.data, nameOf, t]
  );
  const select = useCallback24(
    (ref) => {
      if (ref.kind === "unfiled") {
        toggle("unfiled");
        return;
      }
      const key = nodeKey(ref);
      setSelected(key);
      writePref2(PANE_KEYS.selected, key);
      openInHome(ref);
    },
    [toggle, openInHome]
  );
  const destOf = (ref) => {
    if (ref.kind === "folder") return ref.id;
    if (ref.kind === "all" || ref.kind === "unfiled") return null;
    if (ref.kind === "channel") return view?.tree.channels.get(ref.id)?.folder_id ?? null;
    return void 0;
  };
  const moveTo = useCallback24(
    (item, dest) => {
      if (!view) return;
      const folderName = dest ? view.tree.folders.get(dest)?.name ?? "" : "";
      if (item.kind === "channel") {
        const c = view.tree.channels.get(item.id);
        if (!c || (c.folder_id ?? null) === dest) return;
        moveChannel(c, dest, dest ? t("toast.moved_channel", { name: c.title, folder: folderName }) : t("toast.moved_channel_none", { name: c.title }));
        return;
      }
      const f = view.tree.folders.get(item.id);
      if (!f || dest === f.id) return;
      if (dest && isInside(view.tree.folders, dest, f.id)) {
        host29.notify({ kind: "info", message: t("toast.cycle") });
        return;
      }
      if ((f.parent_id ?? null) === dest) return;
      moveFolder(f, dest, dest ? t("toast.moved_folder", { name: f.name, folder: folderName }) : t("toast.moved_folder_root", { name: f.name }));
    },
    [view, moveChannel, moveFolder, t]
  );
  const onDrop = (target, data) => {
    const item = parseDrag(data);
    const dest = destOf(target);
    if (!item || dest === void 0) return;
    moveTo(item, dest);
  };
  const doMarkRead = (ref) => {
    const scope = readScopeOf2(ref);
    if (!scope || !view) return;
    const name = nameOf(ref);
    markRead(scope, channelsIn(view.tree, ref), {
      done: ref.kind === "all" ? t("toast.read_all") : t("toast.read", { name }),
      nothing: ref.kind === "all" ? t("toast.read_nothing_all") : t("toast.read_nothing", { name })
    });
  };
  const onContextMenu = (e) => {
    const li = e.target.closest('[role="treeitem"]');
    const ref = parseKey(li?.getAttribute("data-id"));
    if (!ref || ref.kind === "later" || ref.kind === "unfiled") {
      e.preventDefault();
      setMenuFor(null);
      return;
    }
    setMenuFor(ref);
  };
  const onTreeKeyDown = (e) => {
    if (!(e.key === "ContextMenu" || e.key === "F10" && e.shiftKey)) return;
    const li = e.target.closest('[role="treeitem"]');
    const row = li?.querySelector(':scope > [data-part="tree-row"]');
    if (!row) return;
    e.preventDefault();
    openMenuFrom(row);
  };
  const menuItems = (ref) => {
    if (!view) return null;
    const item = (id, icon, label, run) => jsxs55(ContextMenuItem, { "data-menu": id, onSelect: run, children: [
      jsx63(Codicon45, { name: icon, size: 14 }),
      label
    ] }, id);
    if (ref.kind === "all") return [item("mark_all_read", "check-all", t("menu.mark_all_read"), () => doMarkRead(ref))];
    if (ref.kind === "folder") {
      const f = view.tree.folders.get(ref.id);
      if (!f) return null;
      const preset = presetFor(ref, f.name);
      return [
        item("open_home", "home", t("menu.open_home"), () => select(ref)),
        item("mark_read", "check-all", t("menu.mark_read"), () => doMarkRead(ref)),
        jsx63(ContextMenuSeparator, {}, "s1"),
        f.favorite ? item("unfavorite", "star-empty", t("menu.unfavorite"), () => setFolderFavorite(f, false, t("toast.favorite_off", { name: f.name }))) : item("favorite", "star-full", t("menu.favorite"), () => setFolderFavorite(f, true, t("toast.favorite_on", { name: f.name }))),
        item("new_tab", "add", t("menu.new_tab"), () => preset && openDialog(DIALOG_IDS.tabEditor, { preset })),
        item("move", "folder-active", t("menu.move"), () => setMoving({ kind: "folder", id: f.id, name: f.name, current: f.parent_id ?? null }))
      ];
    }
    if (ref.kind === "channel") {
      const c = view.tree.channels.get(ref.id);
      if (!c) return null;
      const url = safeChannelUrl(c.url, c.id);
      return [
        item("open_home", "home", t("menu.open_home"), () => select(ref)),
        item("mark_read", "check-all", t("menu.mark_read"), () => doMarkRead(ref)),
        jsx63(ContextMenuSeparator, {}, "s1"),
        c.favorite ? item("unfavorite", "star-empty", t("menu.unfavorite"), () => setFlag(c, "favorite", false, t("toast.favorite_off", { name: c.title }))) : item("favorite", "star-full", t("menu.favorite"), () => setFlag(c, "favorite", true, t("toast.favorite_on", { name: c.title }))),
        c.muted ? item("unmute", "bell", t("menu.unmute"), () => setFlag(c, "muted", false, t("toast.muted_off", { name: c.title }))) : item("mute", "bell-slash", t("menu.mute"), () => setFlag(c, "muted", true, t("toast.muted_on", { name: c.title }))),
        item("move", "folder-active", t("menu.move"), () => setMoving({ kind: "channel", id: c.id, name: c.title, current: c.folder_id ?? null })),
        jsx63(ContextMenuSeparator, {}, "s2"),
        item("open_youtube", "link-external", t("menu.open_youtube"), () => void maybePluginContext()?.os?.openExternal?.(url))
      ];
    }
    return null;
  };
  const rowMenu = (name) => jsx63(
    Button40,
    {
      variant: "ghost",
      size: "icon-xs",
      tabIndex: -1,
      "aria-label": t("row.menu", { name }),
      "data-part": "row-menu",
      onClick: (e) => {
        e.stopPropagation();
        openMenuFrom(e.currentTarget);
      },
      children: jsx63(Codicon45, { name: "ellipsis", size: 14 })
    }
  );
  const searching = !!filtered;
  const isOpen = (key) => searching || expanded.has(key);
  const channelItem = (c, level) => {
    const ref = { kind: "channel", id: c.id };
    const key = nodeKey(ref);
    return jsx63(
      TreeItem,
      {
        id: key,
        level,
        avatar: { title: c.title, thumb: c.thumb },
        label: jsxs55(Fragment33, { children: [
          c.title,
          c.favorite ? jsxs55(Fragment33, { children: [
            " ",
            jsx63(Codicon45, { name: "star-full", size: 11 }),
            jsx63("span", { className: cx("sr"), children: t("row.favorite") })
          ] }) : null,
          c.muted ? jsxs55(Fragment33, { children: [
            " ",
            jsx63(Codicon45, { name: "bell-slash", size: 11 }),
            jsx63("span", { className: cx("sr"), children: t("row.muted") })
          ] }) : null
        ] }),
        count: counts ? counts[c.id] || null : null,
        selected: selected === key,
        onSelect: () => select(ref),
        onDropItem: (d) => onDrop(ref, d),
        dragData: dragData({ kind: "channel", id: c.id }),
        actions: rowMenu(c.title)
      },
      key
    );
  };
  const folderItem = (n, level) => {
    const ref = { kind: "folder", id: n.folder.id };
    const key = nodeKey(ref);
    const open = isOpen(key) || !!favView && n.folder.favorite !== true;
    const hasContent2 = n.children.length > 0 || n.channels.length > 0;
    return jsx63(
      TreeItem,
      {
        id: key,
        level,
        label: n.folder.favorite ? jsxs55(Fragment33, { children: [
          n.folder.name,
          " ",
          jsx63(Codicon45, { name: "star-full", size: 11 }),
          jsx63("span", { className: cx("sr"), children: t("row.favorite") })
        ] }) : n.folder.name,
        icon: open && hasContent2 ? "folder-opened" : "folder",
        count: shownByFolder?.get(n.folder.id) || null,
        expanded: hasContent2 ? open : void 0,
        onToggle: hasContent2 ? () => toggle(key) : void 0,
        selected: selected === key,
        onSelect: () => select(ref),
        onDropItem: (d) => onDrop(ref, d),
        dragData: dragData({ kind: "folder", id: n.folder.id }),
        actions: rowMenu(n.folder.name),
        children: open && hasContent2 ? [...n.children.map((k) => folderItem(k, level + 1)), ...n.channels.map((c) => channelItem(c, level + 1))] : void 0
      },
      key
    );
  };
  let body;
  const loadError = folders.error ?? channels.error;
  if (!view) {
    if (loadError) {
      const kind = failureKind2(loadError);
      body = jsx63(
        ErrorView,
        {
          compact: true,
          error: loadError,
          title: kind === "unavailable" ? t("error.unavailable", { profile }) : kind === "offline" ? t("error.offline") : t("error.title"),
          description: kind === "unavailable" ? t("error.unavailable_hint", { profile }) : kind === "offline" ? t("error.offline_hint") : void 0,
          onRetry: () => {
            if (folders.error) void folders.refetch();
            if (channels.error) void channels.refetch();
          }
        }
      );
    } else body = jsx63(PaneSkeleton, { label: t("tree.label") });
  } else if (!view.tree.roots.length && !view.tree.channels.size) {
    body = jsx63(
      EmptyView,
      {
        compact: true,
        icon: "inbox",
        title: t("empty.title"),
        description: t("empty.description"),
        action: jsx63(Button40, { size: "sm", onClick: () => openSection("home"), children: t("empty.action") })
      }
    );
  } else if (favView && !favView.matches) {
    body = jsx63(
      EmptyView,
      {
        compact: true,
        icon: "star-empty",
        title: t("favorites_empty.title"),
        description: t("favorites_empty.description"),
        action: jsx63(Button40, { variant: "outline", size: "sm", onClick: () => showOnlyFav(false), children: t("favorites_empty.action") })
      }
    );
  } else if (filtered && !filtered.matches) {
    body = jsx63(
      EmptyView,
      {
        compact: true,
        icon: "search",
        title: t("search.empty_title", { query: query.trim() }),
        description: t("search.empty_desc"),
        action: jsx63(Button40, { variant: "outline", size: "sm", onClick: () => setQuery(""), children: t("search.clear") })
      }
    );
  } else {
    const tree = filtered?.tree ?? favView?.tree ?? view.tree;
    const grouped = view.tree.roots.length > 0;
    const unfiledCount = counts ? sum(tree.unfiled.map((c) => c.id), counts) : null;
    const unfiledOpen = isOpen("unfiled");
    body = jsxs55(ContextMenu, { children: [
      jsx63(ContextMenuTrigger, { asChild: true, children: jsx63("div", { "data-part": "pane-tree", onContextMenu, onKeyDown: onTreeKeyDown, children: jsxs55(Tree, { label: t("tree.label"), children: [
        searching ? null : jsxs55(Fragment33, { children: [
          jsx63(
            TreeItem,
            {
              id: "all",
              label: t("tree.all"),
              icon: "inbox",
              count: allCount || null,
              selected: selected === "all",
              onSelect: () => select({ kind: "all" }),
              onDropItem: (d) => onDrop({ kind: "all" }, d),
              actions: rowMenu(t("tree.all"))
            }
          ),
          jsx63(TreeItem, { id: "later", label: t("tree.later"), icon: "clock", selected: selected === "later", onSelect: () => select({ kind: "later" }) })
        ] }),
        tree.roots.map((n) => folderItem(n, 1)),
        grouped ? tree.unfiled.length ? jsx63(
          TreeItem,
          {
            id: "unfiled",
            label: t("tree.unfiled"),
            icon: "list-unordered",
            count: unfiledCount || null,
            expanded: unfiledOpen,
            onToggle: () => toggle("unfiled"),
            onSelect: () => toggle("unfiled"),
            onDropItem: (d) => onDrop({ kind: "unfiled" }, d),
            children: unfiledOpen ? tree.unfiled.map((c) => channelItem(c, 2)) : void 0
          }
        ) : null : tree.unfiled.map((c) => channelItem(c, 1))
      ] }) }) }),
      jsx63(ContextMenuContent, { children: menuFor ? menuItems(menuFor) : null })
    ] });
  }
  const subscribed = (channels.data?.items ?? []).some((r) => r.channel.relation === "subscribed") ?? false;
  const banner = view && state.error ? jsx63(Banner, { tone: "error", action: { label: t("banner.retry"), onClick: () => void state.refetch() }, children: t("banner.counts_failed") }) : st?.rss_down_since ? jsx63(Banner, { tone: "warning", icon: "rss", children: t("banner.rss_down") }) : st && st.devices_online === 0 && subscribed ? jsx63(
    Banner,
    {
      tone: "info",
      icon: "debug-disconnect",
      action: { label: t("banner.reconnect"), onClick: () => openDialog(DIALOG_IDS.onboarding, { step: "pair" }) },
      children: t("banner.ext_disconnected")
    }
  ) : null;
  const hasContent = !!view && (view.tree.roots.length > 0 || view.tree.channels.size > 0);
  const showSearch = !view || hasContent;
  return jsxs55("div", { className: cx("page"), "data-part": "pane", ref: rootRef, children: [
    jsxs55("div", { className: cx("pane-head"), "data-part": "pane-head", children: [
      jsx63("span", { className: cx("pane-head-title"), role: "heading", "aria-level": 2, children: tc2("pane.title") }),
      view && allCount ? jsx63("span", { className: cx("pane-head-count num"), "data-part": "pane-head-count", "aria-label": tc2("kit.tree.new_count", { count: fmt(allCount) }), children: fmt(allCount) }) : null,
      hasContent ? jsx63(Tip5, { label: t("filter.only_favorites"), children: jsx63(
        "button",
        {
          type: "button",
          className: cx("pane-head-fav"),
          "data-part": "pane-only-favorites",
          "aria-label": t("filter.only_favorites"),
          "aria-pressed": onlyFav,
          onClick: () => showOnlyFav(!onlyFav),
          children: jsx63(Codicon45, { name: onlyFav ? "star-full" : "star-empty", size: 13 })
        }
      ) }) : null,
      jsx63(Tip5, { label: tc2("pane.open_page_tip"), children: jsxs55("button", { type: "button", className: cx("pane-head-open"), "data-part": "pane-open-page", "aria-label": tc2("pane.open_page"), onClick: () => openSection("home"), children: [
        jsx63(Codicon45, { name: "play-circle", size: 13 }),
        jsx63("span", { className: cx("pane-head-open-label"), children: tc2("pane.open_page_short") }),
        jsx63(Codicon45, { name: "arrow-right", size: 11 })
      ] }) })
    ] }),
    showSearch ? jsx63("div", { className: cx("page-banner"), "data-part": "pane-search", children: jsx63(
      SearchField2,
      {
        value: query,
        onChange: (next) => setQuery(next),
        placeholder: t("search.placeholder"),
        "aria-label": t("search.placeholder"),
        onKeyDown: (e) => {
          if (e.key === "ArrowDown") {
            const first = rootRef.current?.querySelector('[data-part="pane-tree"] [role="treeitem"]');
            if (first) {
              e.preventDefault();
              first.focus();
            }
          } else if (e.key === "Escape" && query) {
            e.preventDefault();
            setQuery("");
          }
        },
        ...query ? { onClear: () => setQuery("") } : {}
      }
    ) }) : null,
    banner ? jsx63("div", { className: cx("page-banner"), children: banner }) : null,
    jsx63("div", { className: cx("page-body"), "data-part": "pane-body", children: body }),
    moving && view ? jsx63(
      MoveDialog,
      {
        subject: moving,
        tree: view.tree,
        onClose: () => setMoving(null),
        onPick: (dest) => moveTo({ kind: moving.kind, id: moving.id }, dest)
      }
    ) : null
  ] });
}
function PaneSkeleton({ label }) {
  return jsx63("div", { "data-part": "pane-tree", "aria-busy": "true", children: jsxs55(Tree, { label, children: [
    jsx63(TreeItemSkeleton, {}),
    jsx63(TreeItemSkeleton, {}),
    [0, 1, 2].map((i) => jsx63(SkeletonFolder, { channels: i === 0 ? 2 : 1 }, i)),
    jsx63(TreeItemSkeleton, {})
  ] }) });
}
function SkeletonFolder({ channels }) {
  return jsxs55(Fragment33, { children: [
    jsx63(TreeItemSkeleton, { level: 1 }),
    Array.from({ length: channels }, (_, i) => jsx63(TreeItemSkeleton, { level: 2, avatar: true }, i))
  ] });
}

// desktop-src/panes/contribution.tsx
import { PALETTE_AREA, PANES_AREA, icons as icons2 } from "@hermes/plugin-sdk";
import { Fragment as Fragment34, jsx as jsx64 } from "react/jsx-runtime";
var PANE_SIZE = { width: "237px", minWidth: "10rem", maxWidth: "20rem" };
var DOCK_ANCHOR = "files";
var DOCK_MIGRATION_KEY = "pane.dock_migrated_v1";
var SHOW_PANE_COMMAND = "show-pane";
function takeDockMigration(ctx) {
  try {
    if (ctx.storage.get(DOCK_MIGRATION_KEY, false) === true) return false;
    ctx.storage.set(DOCK_MIGRATION_KEY, true);
    return true;
  } catch {
    return false;
  }
}
function PaneTabTitle() {
  const tc2 = useT();
  return jsx64(Fragment34, { children: tc2("pane.title") });
}
function subscriptionsPane(render, opts) {
  return {
    id: PANE_ID,
    area: PANES_AREA,
    title: tNow("common", "pane.title"),
    data: {
      placement: "right",
      dock: { pane: DOCK_ANCHOR, pos: "center", ...opts.enforceDock ? { enforce: true } : {} },
      hideOnly: true,
      collapsible: true,
      ...PANE_SIZE,
      tabTitle: () => jsx64(PaneTabTitle, {}),
      tabTitleText: () => tNow("common", "pane.title")
    },
    render
  };
}
function keywords() {
  const words = LOCALES.flatMap((loc) => ((EMBEDDED[loc].panes ?? {}).palette?.show?.keywords ?? "").split(/\s+/));
  return [...new Set(words.filter(Boolean))];
}
function showPaneCommand() {
  if (!paneControlsAvailable()) return null;
  return {
    id: SHOW_PANE_COMMAND,
    area: PALETTE_AREA,
    data: {
      id: `${PLUGIN_ID}.${SHOW_PANE_COMMAND}`,
      label: tNow("panes", "palette.show.label"),
      icon: icons2.LayoutDashboard,
      keywords: keywords(),
      run: () => void showPane()
    }
  };
}

// desktop-src/pages/watch/index.tsx
import { Button as Button42, Codicon as Codicon47, MessageTextContent, useValue as useValue24 } from "@hermes/plugin-sdk";
import { useEffect as useEffect45, useLayoutEffect as useLayoutEffect8, useRef as useRef45, useState as useState50 } from "react";

// desktop-src/pages/watch/actions.ts
import { atom as atom20, host as host30, useValue as useValue22 } from "@hermes/plugin-sdk";
var UNDO_MS6 = 7e3;
var ACTION_KEYS = { w: "watched", l: "later", e: "archive", u: "up", d: "down" };
var NAV_KEYS = { n: "next", j: "next", arrowright: "next", p: "prev", k: "prev", arrowleft: "prev" };
var $watchOverlay = atom20({});
var priors2 = /* @__PURE__ */ new Map();
onShellReset(() => {
  $watchOverlay.set({});
  priors2.clear();
});
function setLayer(id, layer) {
  const next = { ...$watchOverlay.get() };
  if (layer && Object.keys(layer).length) next[id] = layer;
  else delete next[id];
  $watchOverlay.set(next);
}
function applyWatchLayer(item, layer) {
  if (!layer) return item;
  const state = layer.state ?? item.state;
  return {
    ...item,
    state,
    reaction: layer.reaction !== void 0 ? layer.reaction : item.reaction,
    is_new: state !== "new" ? false : item.state === "new" ? item.is_new : layer.state === "new"
  };
}
function useWatchOverlay() {
  return useValue22($watchOverlay);
}
var send2 = (id, change) => restCall("POST /videos/state", { body: { video_ids: [id], ...change } });
function refreshAfterWrite() {
  void invalidateRest("GET /status", "GET /feed", "POST /feed/preview");
}
function runWatchAction(action, raw, t, tc2) {
  const id = raw.video.id;
  const prevLayer = $watchOverlay.get()[id];
  const current2 = applyWatchLayer(raw, prevLayer);
  const { change, toast, inverse, restore } = planVideoAction(priors2, action, id, current2);
  const applied = { ...prevLayer, ...asLayer(change) };
  const fail = (key, error) => host30.notify({ kind: "error", message: t(key, { error: errorText(tc2, toApiError(error)) }) });
  setLayer(id, applied);
  send2(id, change).then(
    () => {
      refreshAfterWrite();
      host30.notify({
        kind: "success",
        message: t(toast),
        durationMs: UNDO_MS6,
        action: {
          label: t("toast.undo"),
          onClick: () => {
            setLayer(id, { ...applied, ...asLayer(inverse) });
            send2(id, inverse).then(refreshAfterWrite, (error) => {
              setLayer(id, applied);
              fail("toast.undo_failed", error);
            });
          }
        }
      });
    },
    (error) => {
      if ($watchOverlay.get()[id] === applied) {
        setLayer(id, prevLayer);
        restore();
      }
      fail("toast.failed", error);
    }
  );
}
function plainKey(e) {
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return null;
  const el = e.target;
  if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName ?? ""))) return null;
  return e.key.toLowerCase();
}

// desktop-src/pages/watch/queue.tsx
import { Button as Button41, Codicon as Codicon46, atom as atom21, host as host31, useValue as useValue23 } from "@hermes/plugin-sdk";
import { useEffect as useEffect44, useLayoutEffect as useLayoutEffect7, useRef as useRef44, useState as useState49 } from "react";
import { jsx as jsx65, jsxs as jsxs56 } from "react/jsx-runtime";
var $announce = atom21("");
onShellReset(() => {
  $announce.set("");
});
var titleOf = (it) => it.video.title || it.video.id;
function announce(text2) {
  $announce.set(text2);
}
function removeQueued(id, t) {
  const q = getQueue();
  if (!q) return false;
  const { queue, removed } = removeItem(q, id);
  if (!removed) return false;
  setQueue(queue);
  if (removed.wasCurrent && queue.current) playQueued(queue.current);
  const message = t("next.removed", { title: titleOf(removed.item) });
  announce(message);
  host31.notify({
    kind: "info",
    message,
    durationMs: UNDO_MS6,
    action: { label: t("toast.undo"), onClick: () => undoRemove(removed, t) }
  });
  return true;
}
function undoRemove(removed, t) {
  const q = getQueue();
  if (!q || q.serial !== removed.serial) return false;
  const back = restoreItem(q, removed);
  if (back === q) return false;
  setQueue(back);
  if (removed.wasCurrent) playQueued(removed.item.video.id);
  announce(t("next.restored", { title: titleOf(removed.item) }));
  return true;
}
function announceMove(q, id, t) {
  const i = indexOf(q, id);
  if (i >= 0) announce(t("next.moved", { title: titleOf(q.items[i]), index: i + 1, total: q.items.length }));
}
function moveQueued(id, delta, t) {
  const q = getQueue();
  if (!q) return false;
  const next = moveBy(q, id, delta);
  if (next === q) return false;
  setQueue(next);
  announceMove(next, id, t);
  return true;
}
function moveQueuedTo(from, to, t) {
  const q = getQueue();
  if (!q) return false;
  const next = moveItem(q, from, to);
  if (next === q) return false;
  setQueue(next);
  announceMove(next, q.items[from].video.id, t);
  return true;
}
function playNextQueued(id, t) {
  const q = getQueue();
  if (!q) return false;
  const next = playNext(q, id);
  if (next === q) return false;
  setQueue(next);
  const it = next.items[indexOf(next, id)];
  announce(t("next.queued_next", { title: titleOf(it) }));
  return true;
}
var EDGE_PX = 48;
var EDGE_SPEED = 16;
var ROW_SELECTOR = ':scope > [data-part="watch-next-item"]';
var nextFrame = (fn) => {
  if (typeof requestAnimationFrame === "function") {
    const h2 = requestAnimationFrame(fn);
    return () => cancelAnimationFrame(h2);
  }
  const h = setTimeout(fn, 16);
  return () => clearTimeout(h);
};
function useQueueDrag(list, scroller, onDrop) {
  const [view, setView] = useState49(null);
  const active = useRef44(null);
  const dropRef = useRef44(onDrop);
  dropRef.current = onDrop;
  useEffect44(() => () => active.current?.(), []);
  const start = (e, id, from) => {
    if (e.button > 0) return;
    const listEl = list.current;
    if (!listEl) return;
    e.preventDefault();
    active.current?.();
    const grip = e.currentTarget;
    try {
      grip.setPointerCapture?.(e.pointerId);
    } catch {
    }
    rowButtonOf(listEl, id)?.focus({ preventScroll: true });
    let y = e.clientY;
    let drop = null;
    let cancelFrame = null;
    const target = () => {
      const rows = [...listEl.querySelectorAll(ROW_SELECTOR)];
      let at = rows.length;
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i].getBoundingClientRect();
        if (y < r.top + r.height / 2) {
          at = i;
          break;
        }
      }
      return at === from || at === from + 1 ? null : at;
    };
    const update = () => {
      const next = target();
      if (next === drop) return;
      drop = next;
      setView({ id, drop });
    };
    let last = 0;
    const tick = () => {
      cancelFrame = null;
      const sc = scroller.current;
      if (!sc) return;
      const now = Date.now();
      const frames = last ? Math.min(4, Math.max(1, (now - last) / 16)) : 1;
      last = now;
      const r = sc.getBoundingClientRect();
      const edge = Math.min(EDGE_PX, r.height / 4);
      let dy = 0;
      if (y < r.top + edge) dy = -Math.ceil(frames * EDGE_SPEED * Math.min(edge, r.top + edge - y) / edge);
      else if (y > r.bottom - edge) dy = Math.ceil(frames * EDGE_SPEED * Math.min(edge, y - (r.bottom - edge)) / edge);
      if (!dy) {
        last = 0;
        return;
      }
      const max = Math.max(0, sc.scrollHeight - sc.clientHeight);
      const to = Math.min(max, Math.max(0, sc.scrollTop + dy));
      if (to === sc.scrollTop) return;
      sc.scrollTop = to;
      update();
      cancelFrame = nextFrame(tick);
    };
    const onMove = (ev) => {
      y = ev.clientY;
      update();
      if (!cancelFrame) cancelFrame = nextFrame(tick);
    };
    const finish = (commit) => {
      stop();
      setView(null);
      if (commit && drop != null) dropRef.current(from, drop > from ? drop - 1 : drop);
    };
    const onUp = () => finish(true);
    const onCancel = () => finish(false);
    const onKey = (ev) => {
      if (ev.key === "Escape") finish(false);
    };
    const on = [
      ["pointermove", onMove],
      ["pointerup", onUp],
      ["pointercancel", onCancel],
      ["lostpointercapture", onCancel]
    ];
    const stop = () => {
      for (const [type, fn] of on) grip.removeEventListener(type, fn);
      listEl.removeEventListener("keydown", onKey);
      cancelFrame?.();
      cancelFrame = null;
      if (active.current === stop) active.current = null;
    };
    for (const [type, fn] of on) grip.addEventListener(type, fn);
    listEl.addEventListener("keydown", onKey);
    active.current = stop;
    setView({ id, drop: null });
  };
  return { view, start };
}
var rowSel = (id) => `[data-part="watch-next-item"][data-video="${typeof CSS !== "undefined" && CSS.escape ? CSS.escape(id) : id.replace(/["\\]/g, "\\$&")}"]`;
var rowButtonOf = (list, id) => list?.querySelector(`${rowSel(id)} [data-part="watch-next-row"]`) ?? null;
function QueuePanel({ queue, t, seq: seq2, now }) {
  const overlay = useWatchOverlay();
  const locale = useLocale();
  const live = useValue23($announce);
  const listRef = useRef44(null);
  const scrollRef = useRef44(null);
  const focusAfter = useRef44(null);
  const drag = useQueueDrag(listRef, scrollRef, (from, to) => moveQueuedTo(from, to, t));
  const idx = queueIndex(queue);
  const total = queue.items.length;
  const prevItem = prevOf(queue);
  const nextItem = nextOf(queue);
  const nextId = nextItem?.video.id ?? null;
  const label = queue.origin?.label;
  const hintId = `watch-next-hint-${seq2}`;
  useLayoutEffect7(() => {
    const id = focusAfter.current;
    if (!id) return;
    focusAfter.current = null;
    rowButtonOf(listRef.current, id)?.focus();
  });
  useEffect44(() => {
    const sc = scrollRef.current;
    const cur = queue.current;
    if (!sc || !cur || sc.scrollHeight <= sc.clientHeight) return;
    const row = sc.querySelector(rowSel(cur));
    if (!row) return;
    const top = row.offsetTop;
    if (top < sc.scrollTop || top + row.offsetHeight > sc.scrollTop + sc.clientHeight) sc.scrollTop = Math.max(0, top - row.offsetHeight);
  }, [seq2]);
  const remove = (it, i) => {
    const neighbour = queue.items[i + 1] ?? queue.items[i - 1];
    focusAfter.current = neighbour?.video.id ?? null;
    removeQueued(it.video.id, t);
  };
  const onRowKey = (e, it, i) => {
    if (e.metaKey || e.ctrlKey) return;
    const id = it.video.id;
    const vertical = e.key === "ArrowUp" || e.key === "ArrowDown";
    if (e.altKey) {
      if (!vertical) return;
      e.preventDefault();
      e.stopPropagation();
      focusAfter.current = id;
      moveQueued(id, e.key === "ArrowUp" ? -1 : 1, t);
      return;
    }
    if (e.shiftKey) return;
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) remove(it, i);
      return;
    }
    if (vertical) {
      const to = queue.items[i + (e.key === "ArrowDown" ? 1 : -1)];
      if (!to) return;
      e.preventDefault();
      e.stopPropagation();
      rowButtonOf(listRef.current, to.video.id)?.focus();
    }
  };
  const dragging = drag.view;
  return jsxs56("aside", { className: cx("watch-next"), "data-part": "watch-next", "aria-label": t("next.label"), children: [
    jsxs56("div", { className: cx("watch-next-head"), children: [
      jsx65("h2", { className: cx("watch-next-title t-head"), children: label ? t("next.from", { source: label }) : t("next.title") }),
      jsxs56("div", { className: cx("watch-next-nav"), children: [
        idx >= 0 ? jsx65("span", { className: cx("watch-next-pos t-label num"), "data-part": "watch-next-pos", children: t("next.position", { index: idx + 1, total }) }) : null,
        jsx65(
          Button41,
          {
            variant: "ghost",
            size: "icon-xs",
            "data-part": "watch-prev",
            disabled: !prevItem,
            "aria-label": t("next.previous"),
            "aria-keyshortcuts": "p",
            title: `${t("next.previous")} · P`,
            onClick: () => prevItem && playQueued(prevItem.video.id),
            children: jsx65(Codicon46, { name: "chevron-left", size: 14 })
          }
        ),
        jsx65(
          Button41,
          {
            variant: "ghost",
            size: "icon-xs",
            "data-part": "watch-next-btn",
            disabled: !nextItem,
            "aria-label": t("next.next"),
            "aria-keyshortcuts": "n",
            title: `${t("next.next")} · N`,
            onClick: () => nextItem && playQueued(nextItem.video.id),
            children: jsx65(Codicon46, { name: "chevron-right", size: 14 })
          }
        )
      ] })
    ] }),
    jsxs56("div", { className: cx("watch-next-scroll"), "data-part": "watch-next-scroll", ref: scrollRef, children: [
      total === 0 ? jsxs56("div", { className: cx("watch-next-empty"), "data-part": "watch-next-empty", children: [
        jsx65("p", { className: cx("watch-next-empty-title t-body"), children: t("next.empty") }),
        jsx65("p", { className: cx("watch-next-keys t-label"), children: t("next.empty_hint") })
      ] }) : jsx65("ol", { className: cx("watch-next-list"), ref: listRef, "aria-label": t("next.list"), "data-dragging": dragging ? "true" : void 0, children: queue.items.map((it, i) => {
        const id = it.video.id;
        const v = applyWatchLayer(it, overlay[id]);
        const current2 = id === queue.current;
        const drop = dragging?.drop == null ? void 0 : dragging.drop === i ? "before" : dragging.drop === total && i === total - 1 ? "after" : void 0;
        return jsxs56(
          "li",
          {
            className: cx("watch-next-item"),
            "data-part": "watch-next-item",
            "data-video": id,
            "data-state": v.state,
            "data-current": current2 ? "true" : "false",
            "data-dragging": dragging?.id === id ? "true" : void 0,
            "data-drop": drop,
            children: [
              jsxs56("span", { className: cx("watch-next-grip"), "data-part": "watch-next-grip", "aria-hidden": "true", title: t("next.drag"), onPointerDown: (e) => drag.start(e, id, i), children: [
                jsx65("span", { className: cx("watch-next-index t-label num"), children: current2 ? jsx65(Codicon46, { name: "play", size: 12 }) : i + 1 }),
                jsx65(Codicon46, { name: "gripper", size: 14, className: cx("watch-next-grip-icon") })
              ] }),
              jsxs56(
                "button",
                {
                  type: "button",
                  className: cx("bare watch-next-row"),
                  "data-part": "watch-next-row",
                  "aria-current": current2 ? "true" : void 0,
                  "aria-describedby": hintId,
                  "aria-keyshortcuts": "Alt+ArrowUp Alt+ArrowDown Delete",
                  onClick: () => playQueued(id),
                  onKeyDown: (e) => onRowKey(e, it, i),
                  children: [
                    jsx65("span", { className: cx("watch-next-thumb"), children: jsx65(Thumb, { videoId: id, title: it.video.title, durationS: it.video.duration_s, watched: v.state === "watched", isShort: it.video.is_short }) }),
                    jsxs56("span", { className: cx("watch-next-body"), children: [
                      jsx65("span", { className: cx("watch-next-name t-body"), children: it.video.title }),
                      jsx65("span", { className: cx("watch-next-sub t-label"), children: it.channel?.title ?? it.video.channel_title ?? "" }),
                      current2 ? jsx65("span", { className: cx("watch-next-now t-label"), children: t("next.now_playing") }) : jsx65("span", { className: cx("watch-next-when t-label num"), children: formatRelative(it.video.published_at, now ?? Date.now(), locale) })
                    ] })
                  ]
                }
              ),
              jsxs56("span", { className: cx("watch-next-tools"), children: [
                current2 || id === nextId || idx < 0 ? null : jsx65(
                  Button41,
                  {
                    variant: "ghost",
                    size: "icon-xs",
                    "data-part": "watch-next-playnext",
                    "aria-label": t("next.play_next"),
                    title: t("next.play_next"),
                    onClick: () => playNextQueued(id, t),
                    children: jsx65(Codicon46, { name: "arrow-up", size: 14 })
                  }
                ),
                jsx65(
                  Button41,
                  {
                    variant: "ghost",
                    size: "icon-xs",
                    "data-part": "watch-next-remove",
                    "aria-label": t("next.remove"),
                    title: `${t("next.remove")} · Delete`,
                    onClick: () => remove(it, i),
                    children: jsx65(Codicon46, { name: "close", size: 14 })
                  }
                )
              ] })
            ]
          },
          id
        );
      }) }),
      total > 0 ? jsxs56("div", { className: cx("watch-next-foot"), children: [
        jsx65("p", { className: cx("watch-next-keys t-label"), id: hintId, children: t("next.edit_keys") }),
        jsx65("p", { className: cx("watch-next-keys t-label"), children: nextItem || idx < 0 ? t("next.keys") : `${t("next.end")} ${t("next.keys")}` })
      ] }) : null
    ] }),
    jsx65("p", { className: cx("watch-sr"), "data-part": "watch-next-live", role: "status", "aria-live": "polite", children: live })
  ] });
}

// desktop-src/pages/watch/styles.ts
var WATCH_CSS = `

/* root: the whole section scrolls; it is the query container (the page goes from ~320 px to full screen) */
.PFX_watch {
  height: 100%;
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
  color: var(--ui-text-primary);
  container-type: inline-size;
  container-name: PFX_watch;
  outline: none;
  /* the core's player width (640 px, height up to 1/3 of the window) */
  --PFX_watch-w: min(640px, calc(33dvh * 16 / 9));
  /* the queue column beside it takes the room the player cannot use (the player's size is the app's), up to this
     width, and the gap between the two */
  --PFX_watch-side: 640px;
  --PFX_watch-gap: var(--PFX_s5);
  /* the core draws its embed card with a 0.5rem margin above and below (inside our wrapper): the queue starts on
     the player's top line, not the wrapper's */
  --PFX_watch-embed-inset: 8px;
  /* room under the page's content (the queue beside the player stops above it: no page scroll for a short page) */
  --PFX_watch-pad-b: 48px;
}

/* --------------------------------------------------------------- the page: one box, one grid
   Behind its top, the video's own thumbnail, blurred and faint: the only color on the screen, changing with each
   video. It fades downward into the theme background (no fixed black: works in light and dark). */
.PFX_watch-page {
  position: relative;
  isolation: isolate;
  padding: var(--PFX_s4) var(--PFX_s5) var(--PFX_watch-pad-b);
}

.PFX_watch-ambient-clip {
  position: absolute;
  z-index: -1;
  top: 0;
  right: 0;
  left: 0;
  height: min(100%, calc(var(--PFX_watch-w) * 9 / 16 + 200px));
  overflow: hidden;
  pointer-events: none;
}

.PFX_watch[data-large='true'] .PFX_watch-ambient-clip {
  height: min(100%, 960px);
}

.PFX_watch-ambient {
  position: absolute;
  top: -20%;
  left: -10%;
  width: 120%;
  max-width: none; /* the app stylesheet caps images at 100%: here it bleeds on purpose */
  height: 120%;
  object-fit: cover;
  filter: blur(72px) saturate(1.4);
  opacity: 0.22;
  pointer-events: none;
  user-select: none;
  mask-image: linear-gradient(to bottom, black 20%, transparent 100%);
}

/* the grid, left-aligned in the section like its header (never centered). Narrow, or without a queue: one column
   exactly as wide as the player, so the line under it and the details share the player's edges; the queue goes
   under the player. The only side padding is the page's. */
.PFX_watch-layout {
  display: grid;
  grid-template-columns: minmax(0, var(--PFX_watch-w));
  grid-template-areas: 'player' 'foot' 'next' 'below';
  align-items: start;
  row-gap: var(--PFX_s3);
  column-gap: var(--PFX_watch-gap);
  min-width: 0;
}

.PFX_watch[data-large='true'] .PFX_watch-layout {
  grid-template-columns: minmax(0, 1fr);
  max-width: 1600px;
}

/* the player's column: the player sits at its start (its left edge is the details' left edge) */
.PFX_watch-stage {
  grid-area: player;
  display: flex;
  justify-content: flex-start;
  min-width: 0;
}

/* wrapper for the core's player. The width repeats the core's cap (640 px, height up to 1/3 of the window) so the
   player fills it at its own size; "Larger player" scales it with zoom (set by the screen). */
.PFX_watch-player {
  flex: none;
  width: var(--PFX_watch-w);
  max-width: 100%;
  min-width: 0;
}

/* under the player: one-time tip (left) and the discreet "Larger player" toggle (right) */
.PFX_watch-foot {
  grid-area: foot;
  display: flex;
  align-items: center;
  gap: var(--PFX_s3);
  min-width: 0;
  min-height: 28px;
  color: var(--PFX_fg3);
}

.PFX_watch-foot-spacer {
  flex: 1 1 auto;
}

/* multi-line when narrow: the icon sits on the first line, the button stays centered */
.PFX_watch-tip {
  display: flex;
  flex: 1 1 auto;
  align-items: flex-start;
  gap: 6px;
  min-width: 0;
  margin: 0;
  color: var(--ui-text-secondary);
}

.PFX_watch-tip-icon {
  flex: none;
  height: var(--PFX_lh-label);
  color: var(--PFX_fg3);
}

.PFX_watch .PFX_watch-tip > button {
  align-self: center;
}

.PFX_watch-tip-text {
  min-width: 0;
  overflow-wrap: anywhere;
}

.PFX_watch .PFX_watch-foot button {
  flex: none;
  color: var(--ui-text-secondary);
}

.PFX_watch .PFX_watch-foot button:hover {
  color: var(--ui-text-primary);
}

.PFX_watch .PFX_watch-larger[aria-pressed='true'] {
  background: color-mix(in srgb, var(--ui-base) 10%, transparent);
  color: var(--ui-text-primary);
}

/* the details: in the player's column, under the line */
.PFX_watch-below {
  grid-area: below;
  display: flex;
  flex-direction: column;
  gap: var(--PFX_s4);
  min-width: 0;
  padding-top: var(--PFX_s1);
}

/* wide: the queue is a column of its own on the right, from the player's top line down, as tall as the section
   allows (the measured height, --PFX_watch-h; not the player's), scrolling inside and staying in view while the
   details scroll. The player's column keeps the core's width (it gives way first when the section narrows). */
@container PFX_watch (min-width: 820px) {
  .PFX_watch[data-queue='true'] .PFX_watch-layout {
    grid-template-columns: minmax(0, var(--PFX_watch-w)) minmax(300px, 1fr);
    grid-template-areas: 'player next' 'foot next' 'below next';
    grid-template-rows: auto auto 1fr;
    max-width: calc(var(--PFX_watch-w) + var(--PFX_watch-gap) + var(--PFX_watch-side));
    margin-inline: auto; /* what is left over on a very wide window is split between the two sides */
  }

  .PFX_watch[data-queue='true'][data-large='true'] .PFX_watch-layout {
    grid-template-columns: minmax(0, 1fr) minmax(280px, 360px);
    max-width: 1600px;
  }

  /* (scoped by the root: the narrow rule for the same box comes later in this sheet) */
  .PFX_watch .PFX_watch-next {
    position: sticky;
    top: var(--PFX_s4);
    margin-top: var(--PFX_watch-embed-inset);
    max-height: calc(var(--PFX_watch-h, 100dvh) - var(--PFX_s4) - var(--PFX_watch-embed-inset) - var(--PFX_watch-pad-b));
  }
}

@container PFX_watch (max-width: 480px) {
  .PFX_watch-page {
    padding: var(--PFX_s2) var(--PFX_s3) var(--PFX_s6);
  }

  .PFX_watch-title {
    font-size: 18px;
    line-height: 24px;
  }
}

/* --------------------------------------------------------------- what is ours */

.PFX_watch-info {
  display: flex;
  flex-direction: column;
  gap: var(--PFX_s3);
  min-width: 0;
}

/* the title is the largest text in the plugin: here the video is the subject of the whole screen */
.PFX_watch-title {
  margin: 0;
  color: var(--ui-text-primary);
  font-size: 20px;
  line-height: 28px;
  font-weight: 600;
  letter-spacing: -0.015em;
  text-wrap: balance;
  overflow-wrap: anywhere;
}

.PFX_watch-meta {
  display: flex;
  align-items: center;
  gap: var(--PFX_s3);
  min-width: 0;
}

.PFX_watch-byline {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.PFX_watch-byline-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px var(--PFX_s2);
  min-width: 0;
}

.PFX_watch-channel {
  color: var(--ui-text-primary);
  font-weight: 600;
  overflow-wrap: anywhere;
}

/* published · duration · views: the dot between them is drawn here */
.PFX_watch-facts {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  min-width: 0;
  color: var(--PFX_fg3);
}

.PFX_watch-facts > * + *::before {
  content: '·';
  margin: 0 6px;
  color: var(--ui-text-quaternary);
}

/* actions: one highlighted (monochrome: the highlight is contrast, not a color), the rest in groups with a rule */
.PFX_watch-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--PFX_s2);
  padding-top: var(--PFX_s1);
}

.PFX_watch .PFX_watch-primary {
  height: 32px;
  padding-inline: 14px;
  border: 1px solid transparent;
  border-radius: 999px;
  background: var(--ui-text-primary);
  color: var(--ui-bg-editor);
  font-weight: 600;
  transition:
    background-color var(--PFX_dur) var(--PFX_ease),
    color var(--PFX_dur) var(--PFX_ease),
    border-color var(--PFX_dur) var(--PFX_ease);
}

.PFX_watch .PFX_watch-primary:hover {
  background: color-mix(in srgb, var(--ui-text-primary) 86%, var(--ui-bg-editor));
  color: var(--ui-bg-editor);
}

/* already watched: the button steps back to an outline — the remaining action is undo */
.PFX_watch .PFX_watch-primary[aria-pressed='true'] {
  border-color: var(--ui-stroke-secondary);
  background: transparent;
  color: var(--ui-text-primary);
}

.PFX_watch .PFX_watch-primary[aria-pressed='true']:hover {
  background: color-mix(in srgb, var(--ui-base) 6%, transparent);
}

.PFX_watch-group {
  display: inline-flex;
  align-items: center;
  gap: 1px;
  height: 32px;
  padding: 2px;
  border: 1px solid var(--ui-stroke-tertiary);
  border-radius: 999px;
}

.PFX_watch .PFX_watch-group > button {
  height: 26px;
  padding-inline: 10px;
  border-radius: 999px;
  color: var(--ui-text-secondary);
}

.PFX_watch .PFX_watch-group > button:hover {
  color: var(--ui-text-primary);
}

.PFX_watch .PFX_watch-group > button[data-icon-only='true'] {
  width: 30px;
  padding-inline: 0;
}

.PFX_watch .PFX_watch-group > button[aria-pressed='true'] {
  background: color-mix(in srgb, var(--ui-base) 10%, transparent);
  color: var(--ui-text-primary);
}

.PFX_watch-actions-end {
  display: flex;
  margin-left: auto;
}

.PFX_watch .PFX_watch-actions-end > button {
  height: 32px;
  border-radius: 999px;
  color: var(--ui-text-secondary);
}

.PFX_watch .PFX_watch-actions-end > button:hover {
  color: var(--ui-text-primary);
}

.PFX_watch-note {
  margin: 0;
  color: var(--ui-text-secondary);
}

/* description: collapsed to 3 lines; "Show more" opens */
.PFX_watch-desc {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--PFX_s1);
  padding: 14px var(--PFX_s4) 10px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--ui-base) 4%, transparent);
}

.PFX_watch-desc-text {
  margin: 0;
  color: var(--ui-text-secondary);
  line-height: 20px;
  white-space: pre-line;
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  overflow: hidden;
}

.PFX_watch-desc[data-open='true'] .PFX_watch-desc-text {
  display: block;
  -webkit-line-clamp: unset;
  overflow: visible;
}

/* "Open videos: In Hermes | On YouTube" (the same setting as Home): a preference, not content — discreet footer */
.PFX_watch-mode {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--PFX_s2);
  padding-top: var(--PFX_s3);
  border-top: 1px solid var(--ui-stroke-tertiary);
  color: var(--PFX_fg3);
}

/* --------------------------------------------------------------- Up next: the queue */

/* narrow: under the player, a box of its own that scrolls inside (the details stay close) */
.PFX_watch-next {
  grid-area: next;
  display: flex;
  flex-direction: column;
  gap: var(--PFX_s2);
  min-width: 0;
  min-height: 0;
  max-height: min(480px, calc(var(--PFX_watch-h, 100dvh) * 0.6));
}

.PFX_watch-next-scroll {
  position: relative; /* rows measure their offset from here (bringing the current one into view) */
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: var(--PFX_s2);
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.PFX_watch-next-head {
  display: flex;
  flex: none;
  align-items: center;
  gap: var(--PFX_s2);
  min-height: 32px;
  min-width: 0;
}

.PFX_watch-next-title {
  flex: 1 1 auto;
  min-width: 0;
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  letter-spacing: -0.005em;
}

/* position in the queue + previous/next: one piece */
.PFX_watch-next-nav {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 2px;
  height: 28px;
  padding: 0 2px 0 10px;
  border: 1px solid var(--ui-stroke-tertiary);
  border-radius: 999px;
}

.PFX_watch-next-pos {
  margin-right: 4px;
  color: var(--PFX_fg3);
  white-space: nowrap;
}

.PFX_watch-next-list {
  display: flex;
  flex-direction: column;
  gap: 0;
  margin: 0;
  padding: 0;
  list-style: none;
}

.PFX_watch-next-list[data-dragging='true'] {
  cursor: grabbing;
  user-select: none;
}

/* a row: gutter (position, ▶ for the one playing, the drag handle on hover) + the clickable video */
.PFX_watch-next-item {
  position: relative;
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr);
  align-items: stretch;
  border-radius: 12px;
  transition:
    background-color var(--PFX_dur) var(--PFX_ease),
    opacity var(--PFX_dur) var(--PFX_ease);
}

.PFX_watch-next-item:hover {
  background: color-mix(in srgb, var(--ui-base) 5%, transparent);
}

.PFX_watch-next-item[data-current='true'] {
  background: color-mix(in srgb, var(--ui-base) 9%, transparent);
}

.PFX_watch-next-item[data-dragging='true'] {
  opacity: 0.45;
}

/* where the dragged row lands: a line between rows */
.PFX_watch-next-item[data-drop]::before {
  content: '';
  position: absolute;
  z-index: 1;
  right: 6px;
  left: 6px;
  height: 2px;
  border-radius: 1px;
  background: var(--ui-text-primary);
  pointer-events: none;
}

.PFX_watch-next-item[data-drop='before']::before {
  top: -1px;
}

.PFX_watch-next-item[data-drop='after']::before {
  bottom: -1px;
}

.PFX_watch-next-grip {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 0;
  color: var(--PFX_fg3);
  cursor: grab;
  touch-action: none;
  user-select: none;
}

.PFX_watch-next-index {
  color: var(--PFX_fg3);
}

.PFX_watch-next-item[data-current='true'] .PFX_watch-next-index {
  color: var(--ui-text-primary);
}

.PFX_watch-next-grip-icon {
  display: none;
}

.PFX_watch-next-item:hover .PFX_watch-next-grip-icon,
.PFX_watch-next-item[data-dragging='true'] .PFX_watch-next-grip-icon {
  display: inline-flex;
}

.PFX_watch-next-item:hover .PFX_watch-next-index,
.PFX_watch-next-item[data-dragging='true'] .PFX_watch-next-index {
  display: none;
}

.PFX_watch-next-list[data-dragging='true'] .PFX_watch-next-item:not([data-dragging='true']) .PFX_watch-next-grip-icon {
  display: none;
}

.PFX_watch-next-list[data-dragging='true'] .PFX_watch-next-item:not([data-dragging='true']) .PFX_watch-next-index {
  display: inline;
}

.PFX_watch-next-row {
  display: grid;
  grid-template-columns: clamp(96px, 40%, 140px) minmax(0, 1fr);
  align-items: start;
  gap: 10px;
  width: 100%;
  padding: 6px 8px 6px 2px;
  border-radius: 12px;
  color: inherit;
  text-align: left;
  cursor: pointer;
}

.PFX_watch-next-row:focus-visible {
  outline: 2px solid var(--PFX_ring);
  outline-offset: 1px;
}

.PFX_watch-next-thumb {
  display: block;
  min-width: 0;
}

.PFX_watch-next-body {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  padding-top: 1px;
}

.PFX_watch-next-name {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  overflow-wrap: anywhere;
  color: var(--ui-text-primary);
  font-weight: 550;
}

.PFX_watch-next-item[data-state='watched'] .PFX_watch-next-name {
  color: var(--ui-text-secondary);
}

.PFX_watch-next-sub {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--ui-text-secondary);
}

.PFX_watch-next-when {
  color: var(--PFX_fg3);
}

.PFX_watch-next-when:empty {
  display: none;
}

.PFX_watch-next-now {
  color: var(--ui-text-primary);
  font-weight: 600;
}

/* "Play next" and ✕: on hover or keyboard focus, over the row's top right corner */
.PFX_watch-next-tools {
  position: absolute;
  z-index: 2;
  top: 6px;
  right: 6px;
  display: flex;
  gap: 2px;
  padding: 2px;
  border: 1px solid var(--ui-stroke-tertiary);
  border-radius: 999px;
  background: var(--ui-bg-editor);
  opacity: 0;
  pointer-events: none;
  transition: opacity var(--PFX_dur) var(--PFX_ease);
}

.PFX_watch-next-item:hover .PFX_watch-next-tools,
.PFX_watch-next-item:focus-within .PFX_watch-next-tools {
  opacity: 1;
  pointer-events: auto;
}

.PFX_watch-next-list[data-dragging='true'] .PFX_watch-next-tools {
  opacity: 0;
  pointer-events: none;
}

.PFX_watch .PFX_watch-next-tools > button {
  color: var(--ui-text-secondary);
}

.PFX_watch .PFX_watch-next-tools > button:hover {
  color: var(--ui-text-primary);
}

.PFX_watch-next-foot {
  display: flex;
  flex-direction: column;
  gap: var(--PFX_s1);
  padding: 0 var(--PFX_s2) var(--PFX_s2);
}

.PFX_watch-next-keys {
  margin: 0;
  color: var(--PFX_fg3);
}

.PFX_watch-next-empty {
  display: flex;
  flex-direction: column;
  gap: var(--PFX_s1);
  padding: var(--PFX_s4);
  border: 1px dashed var(--ui-stroke-tertiary);
  border-radius: 12px;
}

.PFX_watch-next-empty-title {
  margin: 0;
  color: var(--ui-text-secondary);
}

/* read by screen readers, not shown */
.PFX_watch-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
  border: 0;
}
`;
var WATCH_STYLE_ATTR = `data-${CLASS_PREFIX}watch-styles`;
var useWatchStyles = () => useSheet(WATCH_STYLE_ATTR, WATCH_CSS);

// desktop-src/pages/watch/index.tsx
import { Fragment as Fragment35, jsx as jsx66, jsxs as jsxs57 } from "react/jsx-runtime";
function WatchPage() {
  useWatchStyles();
  const state = useValue24($watch);
  if (!state) return jsx66(WatchEmpty, {});
  return jsx66(WatchView, { state });
}
function WatchEmpty() {
  const t = useT("watch");
  return jsx66("div", { className: cx("watch"), "data-part": "watch-empty", children: jsx66(
    EmptyView,
    {
      icon: "play-circle",
      title: t("state.empty_title"),
      description: t("state.empty_desc"),
      action: jsx66(Button42, { variant: "outline", size: "sm", onClick: () => closeWatch(), children: t("state.empty_action") })
    }
  ) });
}
var ZOOM_MAX = 3;
var STAGE_MAX_W = 1280;
var STAGE_H_FRAC = 0.62;
var STAGE_MIN_H = 200;
var LINK_MAX_H = 64;
var ZOOM_MAX_STEPS = 8;
function zoomSupported() {
  try {
    return typeof CSS !== "undefined" && typeof CSS.supports === "function" && CSS.supports("zoom", "2");
  } catch {
    return false;
  }
}
function usePlayerZoom(enabled, root, lane, box, key) {
  const [zoom, setZoom] = useState50(1);
  const live = useRef45({ zoom: 1, sig: "", steps: 0 });
  useLayoutEffect8(() => {
    const st = live.current;
    if (!enabled) {
      st.zoom = 1;
      st.sig = "";
      st.steps = 0;
      setZoom(1);
      return;
    }
    const rootEl = root.current;
    const laneEl = lane.current;
    const boxEl = box.current;
    if (!rootEl || !laneEl || !boxEl || typeof ResizeObserver === "undefined" || !zoomSupported()) return;
    const measure2 = () => {
      const r = boxEl.getBoundingClientRect();
      const laneW = laneEl.clientWidth;
      const rootH = rootEl.clientHeight;
      if (r.width < 1 || r.height < 1 || laneW < 1 || rootH < 1) return;
      const rootBox = rootEl.getBoundingClientRect();
      if (r.bottom < rootBox.top || r.top > rootBox.bottom) return;
      const natW = r.width / st.zoom;
      const natH = r.height / st.zoom;
      const availW = Math.min(laneW, STAGE_MAX_W);
      const availH = Math.max(STAGE_MIN_H, rootH * STAGE_H_FRAC);
      const want = natH < LINK_MAX_H ? 1 : Math.min(ZOOM_MAX, Math.max(1, Math.min(availW / natW, availH / natH)));
      const next = Math.round(want * 200) / 200;
      if (Math.abs(next - st.zoom) < 0.01) return;
      const sig = `${laneW}x${rootH}`;
      if (sig !== st.sig) {
        st.sig = sig;
        st.steps = 0;
      }
      if (++st.steps > ZOOM_MAX_STEPS) return;
      st.zoom = next;
      setZoom(next);
    };
    const ro = new ResizeObserver(measure2);
    ro.observe(rootEl);
    ro.observe(laneEl);
    ro.observe(boxEl);
    measure2();
    return () => ro.disconnect();
  }, [enabled, root, lane, box, key]);
  return enabled ? zoom : 1;
}
function Ambient({ id }) {
  const extras = useExtras();
  const [failed, setFailed] = useState50(null);
  const src = thumbnailUrl(id, extras, "mq");
  if (failed === src) return null;
  return jsx66("div", { className: cx("watch-ambient-clip"), "data-bleed": "", "aria-hidden": "true", children: jsx66("img", { className: cx("watch-ambient"), "data-part": "watch-ambient", src, alt: "", decoding: "async", referrerPolicy: "no-referrer", onError: () => setFailed(src) }) });
}
function WatchView({ state, now, initialDescriptionOpen }) {
  useWatchStyles();
  const t = useT("watch");
  const tc2 = useT();
  const overlay = useWatchOverlay();
  const rootRef = useRef45(null);
  const laneRef = useRef45(null);
  const boxRef = useRef45(null);
  const large = usePlayerFlag(LARGE_PLAYER_KEY);
  const zoom = usePlayerZoom(large, rootRef, laneRef, boxRef, state.id);
  const fetched = useRest("GET /videos", { query: { ids: state.id } }, { enabled: !state.item });
  const fetchedItem = state.item ? null : fetched.data?.items?.find((it) => it.video.id === state.id) ?? null;
  useEffect45(() => {
    if (fetchedItem) setWatchItem(fetchedItem);
  }, [fetchedItem]);
  const raw = state.item ?? fetchedItem;
  const item = raw ? applyWatchLayer(raw, overlay[raw.video.id]) : null;
  const phase = raw ? "ready" : fetched.error ? "error" : fetched.data ? "unknown" : "loading";
  const queue = useQueue();
  const prevItem = queue ? prevOf(queue) : null;
  const nextItem = queue ? nextOf(queue) : null;
  const go = (it) => {
    if (it) playQueued(it.video.id);
  };
  const run = (action) => {
    if (raw) runWatchAction(action, raw, t, tc2);
  };
  useEffect45(() => {
    const el = rootRef.current;
    if (!el) return;
    el.scrollTop = 0;
    el.focus({ preventScroll: true });
  }, [state.seq]);
  useLayoutEffect8(() => {
    const el = rootRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const set = () => el.style.setProperty(cssVar("watch-h"), `${el.clientHeight}px`);
    const ro = new ResizeObserver(set);
    ro.observe(el);
    set();
    return () => ro.disconnect();
  }, []);
  const onKeyDown = (e) => {
    const key = plainKey(e);
    if (!key) return;
    const nav = NAV_KEYS[key];
    if (nav) {
      e.preventDefault();
      go(nav === "next" ? nextItem : prevItem);
      return;
    }
    if (key === "o") {
      e.preventDefault();
      openOnYouTube(state.id);
      return;
    }
    const action = ACTION_KEYS[key];
    if (action && raw) {
      e.preventDefault();
      run(action);
    }
  };
  const title = item?.video.title ?? "";
  return jsxs57(Fragment35, { children: [
    jsx66(
      "div",
      {
        ref: rootRef,
        className: cx("watch"),
        "data-part": "watch",
        "data-video": state.id,
        "data-large": large ? "true" : "false",
        "data-queue": queue ? "true" : "false",
        tabIndex: -1,
        "aria-label": title ? t("label", { title }) : t("tab.title"),
        onKeyDown,
        children: jsxs57("div", { className: cx("watch-page"), children: [
          jsx66(Ambient, { id: state.id }),
          jsxs57("div", { className: cx("watch-layout"), "data-part": "watch-layout", children: [
            jsx66("section", { className: cx("watch-stage"), "data-part": "watch-player", "aria-label": t("player.label"), ref: laneRef, children: jsx66("div", { className: cx("watch-player"), ref: boxRef, "data-zoom": zoom, style: zoom === 1 ? void 0 : { zoom }, children: jsx66(MessageTextContent, { text: youtubeWatchUrl(state.id) }) }, state.id) }),
            jsx66(PlayerFoot, { t, large }),
            queue ? jsx66(QueuePanel, { queue, t, seq: state.seq, now }) : null,
            jsxs57("div", { className: cx("watch-below"), "data-part": "watch-below", children: [
              item ? jsx66(Details, { item, now, t, tc: tc2, onAction: run, id: state.id, initialDescriptionOpen }, state.seq) : jsx66(Missing, { phase, t, tc: tc2, id: state.id, error: fetched.error, onRetry: () => void fetched.refetch() }),
              jsxs57("div", { className: cx("watch-mode t-label"), children: [
                jsx66("span", { children: t("open_mode.label") }),
                jsx66(OpenModeSwitch, {})
              ] })
            ] })
          ] })
        ] })
      }
    ),
    jsx66(PlaylistPicker, {})
  ] });
}
function PlayerFoot({ t, large }) {
  const dismissed = usePlayerFlag(TIP_DISMISSED_KEY);
  return jsxs57("div", { className: cx("watch-foot"), "data-part": "watch-foot", children: [
    dismissed ? jsx66("span", { className: cx("watch-foot-spacer") }) : jsxs57("p", { className: cx("watch-tip t-label"), "data-part": "watch-tip", children: [
      jsx66(Codicon47, { name: "lightbulb", size: 12, className: cx("watch-tip-icon") }),
      jsx66("span", { className: cx("watch-tip-text"), children: t("tip.always_allow") }),
      jsx66(Button42, { variant: "ghost", size: "xs", "data-part": "watch-tip-dismiss", onClick: () => setPlayerFlag(TIP_DISMISSED_KEY, true), children: t("tip.dismiss") })
    ] }),
    jsxs57(
      Button42,
      {
        variant: "ghost",
        size: "xs",
        className: cx("watch-larger"),
        "data-part": "watch-larger",
        "aria-pressed": large,
        title: t(large ? "player.larger_off_hint" : "player.larger_hint"),
        onClick: () => setPlayerFlag(LARGE_PLAYER_KEY, !large),
        children: [
          jsx66(Codicon47, { name: large ? "screen-normal" : "screen-full", size: 12 }),
          t("player.larger")
        ]
      }
    )
  ] });
}
function Details({ id, item, now, t, tc: tc2, onAction, initialDescriptionOpen }) {
  const locale = useLocale();
  const [open, setOpen] = useState50(!!initialDescriptionOpen);
  const { video, channel } = item;
  const channelTitle = channel?.title ?? video.channel_title ?? "";
  const foldersQ = useRest("GET /folders", {}, { enabled: !!channel?.folder_id });
  const folderFound = channel?.folder_id ? foldersQ.data?.items?.find((f) => f.id === channel.folder_id) ?? null : null;
  const folder = folderFound && !(item.why?.via === "folder" && item.why.label === folderFound.name) ? folderFound : null;
  const when = formatRelative(video.published_at, now ?? Date.now(), locale);
  const duration = formatDuration(video.duration_s);
  const description = (video.description ?? "").trim();
  const watched = item.state === "watched";
  const toggle = (action, icon, labelKey, pressed, hint, key, iconOnly = false) => jsxs57(
    Button42,
    {
      variant: "ghost",
      size: "sm",
      "data-watch-action": action,
      "data-icon-only": iconOnly ? "true" : void 0,
      "aria-label": iconOnly ? tc2(labelKey) : void 0,
      "aria-pressed": pressed,
      "aria-keyshortcuts": key,
      title: `${hint} · ${key.toUpperCase()}`,
      onClick: () => onAction(action),
      children: [
        jsx66(Codicon47, { name: icon, size: 14 }),
        iconOnly ? null : tc2(labelKey)
      ]
    }
  );
  return jsxs57("div", { className: cx("watch-info"), children: [
    jsx66(Why, { why: item.why, subject: channelTitle }),
    jsx66("h1", { className: cx("watch-title t-title"), "data-part": "watch-title", children: video.title }),
    jsxs57("div", { className: cx("watch-meta"), "data-part": "watch-meta", children: [
      jsx66(ChannelAvatar, { title: channelTitle, thumb: channel?.thumb, size: 32 }),
      jsxs57("div", { className: cx("watch-byline"), children: [
        jsxs57("div", { className: cx("watch-byline-top"), children: [
          jsx66("span", { className: cx("watch-channel t-body"), children: channelTitle }),
          folder ? jsx66(FolderChip, { folder }) : null
        ] }),
        jsxs57("div", { className: cx("watch-facts t-label"), children: [
          when ? jsx66(
            "time",
            {
              className: cx("num"),
              dateTime: video.published_at ? new Date(video.published_at * 1e3).toISOString() : void 0,
              title: video.published_at ? t("meta.published", { date: fullDate(video.published_at, locale) }) : void 0,
              children: when
            }
          ) : null,
          duration ? jsx66("span", { className: cx("num"), title: t("meta.duration", { duration }), children: duration }) : null,
          video.views != null ? jsx66("span", { className: cx("num"), children: t("meta.views", { count: formatCompact(video.views, locale) }) }) : null
        ] })
      ] })
    ] }),
    jsxs57("div", { className: cx("watch-actions"), "data-part": "watch-actions", role: "group", "aria-label": t("actions.label"), children: [
      jsxs57(
        Button42,
        {
          variant: "secondary",
          size: "sm",
          className: cx("watch-primary"),
          "data-watch-action": "watched",
          "aria-pressed": watched,
          "aria-keyshortcuts": "w",
          title: `${tc2(watched ? "kit.actions.watched_undo" : "kit.actions.watched_do")} · W`,
          onClick: () => onAction("watched"),
          children: [
            jsx66(Codicon47, { name: watched ? "check" : "eye", size: 14 }),
            watched ? t("actions.watched") : t("actions.mark_watched")
          ]
        }
      ),
      jsxs57("div", { className: cx("watch-group"), children: [
        toggle("later", "clock", "kit.actions.later", item.state === "later", tc2(item.state === "later" ? "kit.actions.later_undo" : "kit.actions.later_do"), "l"),
        toggle("archive", "archive", "kit.actions.archive", item.state === "archived", tc2(item.state === "archived" ? "kit.actions.archive_undo" : "kit.actions.archive_do"), "e")
      ] }),
      jsxs57("div", { className: cx("watch-group"), children: [
        toggle("up", "thumbsup", "kit.actions.up", item.reaction === "up", tc2(item.reaction === "up" ? "kit.actions.up_undo" : "kit.actions.up_do"), "u", true),
        toggle("down", "thumbsdown", "kit.actions.down", item.reaction === "down", tc2(item.reaction === "down" ? "kit.actions.down_undo" : "kit.actions.down_do"), "d", true)
      ] }),
      jsx66("div", { className: cx("watch-group"), children: jsxs57(Button42, { variant: "ghost", size: "sm", "data-watch-action": "playlist", title: tc2("playlists.add"), onClick: () => openPlaylistPicker(item), children: [
        jsx66(Codicon47, { name: "list-unordered", size: 14 }),
        tc2("playlists.add")
      ] }) }),
      jsx66("span", { className: cx("watch-actions-end"), children: jsx66(OpenOnYouTube, { id, t }) })
    ] }),
    description ? jsxs57("div", { className: cx("watch-desc"), "data-part": "watch-desc", "data-open": open ? "true" : "false", children: [
      jsx66("p", { className: cx("watch-desc-text t-body"), id: `watch-desc-${id}`, children: description }),
      jsx66(
        Button42,
        {
          variant: "ghost",
          size: "xs",
          "data-part": "watch-desc-toggle",
          "aria-expanded": open,
          "aria-controls": `watch-desc-${id}`,
          onClick: () => setOpen((o) => !o),
          children: open ? t("description.less") : t("description.more")
        }
      )
    ] }) : null
  ] });
}
function OpenOnYouTube({ id, t }) {
  return jsxs57(Button42, { variant: "ghost", size: "sm", "data-watch-action": "youtube", "aria-keyshortcuts": "o", title: `${t("player.note")} · O`, onClick: () => openOnYouTube(id), children: [
    jsx66(Codicon47, { name: "link-external", size: 14 }),
    t("actions.open")
  ] });
}
function Missing({ id, phase, t, tc: tc2, error, onRetry }) {
  const part = phase === "error" ? "watch-error" : phase === "unknown" ? "watch-unknown" : "watch-loading";
  return jsxs57("div", { className: cx("watch-info"), "data-part": part, "aria-busy": phase === "loading" ? "true" : void 0, children: [
    phase === "unknown" ? jsxs57(Fragment35, { children: [
      jsx66("h1", { className: cx("watch-title t-title"), children: t("state.unknown_title") }),
      jsx66("p", { className: cx("watch-note t-body"), children: t("state.unknown_desc") })
    ] }) : phase === "error" ? jsx66("p", { className: cx("watch-note t-body"), role: "alert", children: t("state.error", { error: errorText(tc2, toApiError(error)) }) }) : jsx66("p", { className: cx("watch-note t-body"), role: "status", children: t("state.loading") }),
    jsxs57("div", { className: cx("watch-actions"), "data-part": "watch-actions", children: [
      phase === "error" ? jsxs57(Button42, { variant: "ghost", size: "sm", onClick: onRetry, children: [
        jsx66(Codicon47, { name: "refresh", size: 14 }),
        t("state.retry")
      ] }) : null,
      jsx66("span", { className: cx("watch-actions-end"), children: jsx66(OpenOnYouTube, { id, t }) })
    ] })
  ] });
}
function fullDate(tsSeconds, locale) {
  const d = new Date(tsSeconds * 1e3);
  try {
    return new Intl.DateTimeFormat(locale || "en", { dateStyle: "medium" }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

// desktop-src/main.tsx
import { Fragment as Fragment36, jsx as jsx67, jsxs as jsxs58 } from "react/jsx-runtime";
var PLUGIN_NAME = "HermesTube";
var DIALOGS = {
  onboarding: OnboardingDialog,
  "tab-editor": TabEditorDialog,
  organize: OrganizeDialog,
  theme: ThemeDialog,
  history: HistoryDialog
};
var SECTIONS2 = {
  home: HomePage,
  manage: ManagePage,
  cleanup: CleanupPage,
  watch: WatchPage
};
function SinglePage() {
  return jsx67(PluginGate, { children: jsx67(ShellPage, { sections: SECTIONS2 }) });
}
var SECTION_RUNS = {
  [PALETTE_COMMANDS.openHome]: () => openSection("home"),
  [PALETTE_COMMANDS.cleanup]: () => openSection("cleanup"),
  [PALETTE_COMMANDS.organize]: () => {
    openSection("manage");
    openDialog(DIALOG_IDS.organize, {});
  },
  [PALETTE_COMMANDS.newThemeTab]: () => {
    openSection("home");
    openDialog(DIALOG_IDS.theme, {});
  }
};
function SectionChip() {
  return jsx67("span", { style: { display: "contents" }, onClickCapture: () => showSection("home"), children: jsx67(StatusChip, {}) });
}
var NAV_CODICON = "play-circle";
function withShell(Component, opts = {}) {
  return () => jsxs58(Fragment36, { children: [
    jsx67(ShellHost, {}),
    jsx67(TextsGate, { quiet: opts.quiet, children: jsx67(Component, {}) })
  ] });
}
function labelledContributions() {
  const route = {
    id: "route-home",
    area: ROUTES_AREA,
    title: tNow("common", "plugin_name"),
    order: 0,
    data: { path: DESKTOP_ROUTES.home },
    render: withShell(SinglePage)
  };
  const nav = {
    id: "nav-home",
    area: SIDEBAR_NAV_AREA,
    order: 0,
    data: { path: DESKTOP_ROUTES.home, label: tNow("common", "plugin_name"), codicon: NAV_CODICON }
  };
  const palette5 = paletteCommands().map((c, i) => ({
    id: c.id,
    area: PALETTE_AREA2,
    order: i,
    data: paletteContribution(SECTION_RUNS[c.id] ? { ...c, run: SECTION_RUNS[c.id] } : c)
  }));
  palette5.push({ id: CONNECT_COMMAND, area: PALETTE_AREA2, order: palette5.length, data: connectCommand(() => openSection("home")) });
  const showPane2 = showPaneCommand();
  if (showPane2) palette5.push({ ...showPane2, order: palette5.length });
  return [route, nav, ...palette5];
}
function fixedContributions(ctx) {
  return [
    // tab next to Files/Review; the first load after this version re-docks users who already had the pane
    subscriptionsPane(withShell(SubscriptionsPane), { enforceDock: takeDockMigration(ctx) }),
    {
      id: STATUS_CHIP_ID,
      area: STATUSBAR_AREAS.right,
      order: 130,
      render: withShell(SectionChip, { quiet: true })
    },
    {
      id: "chat-video-card",
      area: TRANSCRIPT_DIRECTIVE_AREA,
      data: {
        name: CHAT_DIRECTIVE,
        render: (props) => jsx67(TextsGate, { quiet: true, children: jsx67(ChatVideoCard, { ...props }) })
      }
    }
  ];
}
function registerShell(ctx) {
  ctx.onDispose(mountStyles());
  setPluginContext(ctx);
  registerEmbeddedTexts(ctx);
  bindWindowVisibility(ctx);
  const disposeDialogs = registerDialogs(DIALOGS);
  configureShell({ mascotLines });
  ctx.onDispose(setWatchRenderer(() => jsx67(WatchPage, {})));
  ctx.registerMany(fixedContributions(ctx));
  let disposeLabelled = ctx.registerMany(labelledContributions());
  ctx.i18n?.onLocaleChange?.(() => {
    disposeLabelled();
    disposeLabelled = ctx.registerMany(labelledContributions());
  });
  ctx.onDispose(() => {
    disposeDialogs();
    resetShellState();
  });
}
var plugin = {
  id: PLUGIN_ID,
  name: PLUGIN_NAME,
  description: "Organize your YouTube subscriptions with Hermes: folders, tabs, cleanup and topic tabs.",
  register: registerShell
};
var main_default = plugin;
export {
  DIALOGS,
  PLUGIN_NAME,
  main_default as default,
  registerShell
};
