// GENERIERT aus planner-ui/legacy-source.mjs durch scripts/shell/build-flat.cjs. Nicht von Hand ändern.
// Data source backed by the existing app (read side). The existing app stays the only place that computes, saves and
// syncs; the shell reads its profile through window.CWLLegacy / window.CWLCloud and never writes here (writes are
// added action by action, each with a parity test, see docs/APP_SHELL_PARITY_MATRIX.md section 9).
import { seasonState, emptyWorkspace, freshStats, viewDefaults } from "./shell-workspace.mjs";
import { createUnavailableRosterSource, createUnavailableRefreshSource } from "./shell-roster-source.mjs";

const clone = value => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

/** Role of the signed-in user in the active cloud clan; without a cloud workspace the local profile is a guest draft. */
export function roleOf(cloud) {
  if (!cloud?.active) return "guest";
  if (cloud.isOwner?.()) return "owner";
  if (cloud.isViewer?.()) return "viewer";
  return "editor";
}

/**
 * Clan-scoped data of the existing app's active profile as ONE unit (view state like filters stays in the shell).
 * `profile` is the existing profile object (members, archivedMembers, config{slots,days}, locks[{locked,lineup,snapshots}]).
 * Pure: no DOM, no network, no mutation of its input.
 */
export function workspaceFromLegacy({ profile, cloud } = {}) {
  if (!profile || typeof profile !== "object") return emptyWorkspace();
  const role = roleOf(cloud), slots = profile.config?.slots;
  const locks = Array.isArray(profile.locks) ? profile.locks : [];
  const lockedLineups = {}, lockedSnapshots = {};
  locks.forEach((lock, i) => {
    if (lock?.locked === true && Array.isArray(lock.lineup) && lock.lineup.length) {
      lockedLineups[i + 1] = [...lock.lineup];
      lockedSnapshots[i + 1] = clone(lock.snapshots || {});
    }
  });
  const tag = cloud?.active ? (cloud.getActiveClanTag?.() || "—") : "—";
  return {
    clan: { tag, name: String(profile.name || "Clan") }, role,
    members: clone(profile.members) || [], archivedMembers: clone(profile.archivedMembers) || [],
    // The existing plan always runs with the configured slot count; it counts as the size in use (source: config).
    cwl: seasonState(Number.isInteger(slots) && slots > 0 ? { size: slots, confirmed: true } : null),
    days: profile.config?.days === 5 ? 5 : 7,
    lockedLineups, lockedSnapshots,
    planLocked: Boolean(cloud?.active && cloud.isPlanLocked?.()),
    localProfile: !cloud?.active,
  };
}

/**
 * Source for the shell inside the existing app page. `win` is the page window (injectable for tests).
 * Unavailable parts stay honest: no clan list, no access list, no management cases, no public lookup, no refresh.
 */
export function createLegacySource(win = globalThis) {
  const read = () => workspaceFromLegacy({ profile: win.CWLLegacy?.getProfile?.(), cloud: win.CWLCloud });
  const withViewState = (data, statsState = "empty") => ({ ...emptyWorkspace(statsState), stats: freshStats(statsState, { wars: [], attacks: [] }), ...viewDefaults(), ...data });
  return {
    kind: "cloud", clans: [], access: [], actions: [],
    roster: createUnavailableRosterSource(), refresher: createUnavailableRefreshSource(),
    initialWorkspace() { const d = read(); return d.clan ? withViewState(d) : emptyWorkspace(); },
    switchWorkspace() { const d = read(); return d.clan ? withViewState(d) : emptyWorkspace(); },
    /** Writes go through the existing app (same rules, same save path); every call answers {ok, reason?}. */
    commands: {
      confirmDay: (day, ids) => win.CWLLegacy?.commands?.confirmDay?.(day, ids) ?? { ok: false, reason: "unavailable" },
      unlockDay: day => win.CWLLegacy?.commands?.unlockDay?.(day) ?? { ok: false, reason: "unavailable" },
      updateMember: (id, patch) => win.CWLLegacy?.commands?.updateMember?.(id, patch) ?? { ok: false, reason: "unavailable" },
    },
    /** Data fields only (never view state), for in-place refresh after the existing app changed. */
    readWorkspace: read,
    subscribe(cb) { return win.CWLLegacy?.subscribe ? win.CWLLegacy.subscribe(cb) : () => {}; },
  };
}
