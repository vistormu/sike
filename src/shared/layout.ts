// overlap layout for timed blocks on one day: overlapping blocks nest side by
// side in columns, by time only, with no hierarchy.

export interface Span {
  id: string;
  start: number; // minutes since midnight
  end: number; // minutes since midnight, >= start
}

export interface Placed extends Span {
  column: number; // 0-based column inside its cluster
  columns: number; // columns in its cluster
}

// zero or short spans still take minLength minutes so they stay visible.
export function layoutDay(spans: readonly Span[], minLength = 30): Placed[] {
  const items = spans
    .map((s) => ({ ...s, stop: Math.max(s.end, s.start + minLength) }))
    .sort((a, b) => a.start - b.start || b.stop - a.stop || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const out: Placed[] = [];
  let cluster: { item: (typeof items)[number]; column: number }[] = [];
  let columnEnds: number[] = [];
  let clusterEnd = -Infinity;
  const flush = () => {
    for (const { item, column } of cluster) {
      out.push({ id: item.id, start: item.start, end: item.end, column, columns: columnEnds.length });
    }
    cluster = [];
    columnEnds = [];
  };
  for (const item of items) {
    if (item.start >= clusterEnd) flush();
    let column = columnEnds.findIndex((end) => end <= item.start);
    if (column === -1) column = columnEnds.push(item.stop) - 1;
    else columnEnds[column] = item.stop;
    cluster.push({ item, column });
    clusterEnd = Math.max(clusterEnd, item.stop);
  }
  flush();
  return out;
}
