export function createRevision() {
  let revision = 0;

  return {
    invalidate() {
      revision++;
    },
    capture() {
      const captured = revision;
      return () => captured === revision;
    },
  };
}

export const workspaceRevision = createRevision();
