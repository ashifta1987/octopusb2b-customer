import type { Snapshot } from "@/lib/optimization-edit";

// Compare the normalized private preview returned by the existing server action.
// JSON object ordering can differ after storage. Product and post order matters.
function orderedJson(value: unknown) {
  return JSON.stringify(value, (_, item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return item;
    return Object.fromEntries(
      Object.keys(item)
        .sort()
        .map((key) => [key, item[key]]),
    );
  });
}

export function expectedReview(
  snapshot: Snapshot,
  proposal: Pick<Snapshot, "draft" | "posts">,
  undo: boolean,
): Snapshot {
  const campaign = snapshot.target.tactic === "social";
  const increment = undo ? 2 : 1;
  const content = undo ? snapshot : proposal;
  return {
    target: {
      ...snapshot.target,
      revision: snapshot.target.revision + (campaign ? 0 : increment),
    },
    version: campaign ? snapshot.version + increment : 0,
    item: snapshot.item,
    draft: content.draft,
    posts: content.posts,
  };
}

export function matchesReview(expected: Snapshot, found: Snapshot) {
  return (
    Number.isSafeInteger(expected.target.revision) &&
    Number.isSafeInteger(expected.version) &&
    orderedJson(expected) === orderedJson(found)
  );
}
