// Minimal state container. UI state only; domain data enters through adapters.
export function createStore(initial) {
  let state = { ...initial };
  const subs = new Set();
  return {
    get: () => state,
    /** set(patch|fn, "silent") updates state without notifying (e.g. keystrokes that must not re-render). */
    set(patch, mode) {
      const next = typeof patch === "function" ? patch(state) : patch;
      state = { ...state, ...next };
      if (mode !== "silent") for (const fn of [...subs]) fn(state);
    },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
}
