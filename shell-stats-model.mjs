// GENERIERT aus planner-ui/stats-model.mjs durch scripts/shell/build-flat.cjs. Nicht von Hand ändern.
// Statistics for the app shell: the model comes from the existing statistics module (window.CWLCloudStats.getModel, same reconciled and
// authorized rows as the old panels); every number below is computed by the SAME functions as the old panels (createEvidence, overviewModel).
import { createEvidence, overviewModel, statFormat } from "./cwl-stats-workspace.mjs?v=1.74.0";

export const { fmt, pct, stars, date } = statFormat;

/** One evidence snapshot per data version (the evidence memoizes its own queries). Never reused across clans or versions. */
export function createEvidenceCache() {
  let key = null, value = null;
  return (model, now) => {
    const k = JSON.stringify([model.clanId, model.version, model.memberTags, model.memberProfiles.length, Math.floor(now / 60000)]);
    if (k !== key) {
      key = k;
      value = createEvidence({ wars: model.wars, attacks: model.attacks, missedEvents: model.missedEvents, groups: model.groups, conflicts: model.conflicts,
        clanTag: model.clanTag, clanName: model.clanName, memberTags: model.memberTags, memberProfiles: model.memberProfiles, now });
    }
    return value;
  };
}

/** Plain view model of the overview tab; unknown stays null/"–", never 0. */
export function overviewView(evidence) {
  const m = overviewModel(evidence);
  const tile = (s, label, unit) => ({ label, unit, hitRate: s.hitRate, attacks: s.attacks, averageStars: s.averageStars, wars: s.wars });
  return {
    tiles: [tile(m.summaries[0], "Clankriege", "Kriege"), tile(m.summaries[1], "CWL", "Kriegstage")],
    series: m.series,
    focus: m.focus.map(({ p, label, value }) => ({ tag: p.tag, name: p.name, label, value })),
  };
}
