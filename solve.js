// Fast, exact drop-in for makefun-diff 1.0.0: the same patch for every pair of texts.
// Lines are interned to integer ids: each distinct line string is stored once in a
// table, and both texts are compared as arrays of those ids, so line equality is a
// single integer comparison and no line string is ever copied during the search.
// The common prefix of lines is trimmed first, then the common suffix of the lines
// that remain, so the search only runs over the middle region that can differ.
// Between the trimmed ends, a Myers greedy search runs over the integer ids: for
// each edit distance d it keeps a V snapshot, one furthest-reached x per diagonal,
// and the snapshots are kept so the winning path can be recovered by backtracking.
// Backtracking walks the V snapshots from the final distance down to zero, reading
// each step's predecessor diagonal and re-emitting the equal-line runs (snakes)
// and the single deletion or insertion that led into them, in reverse order.
// The deletion tie-break: when a deletion and an insertion reach the same point,
// the deletion wins, matching the reference rule (the opposite of jsdiff's choice).
// No edge-diagonal pruning is applied, and no step ever moves past either text's
// end: a candidate is only used when its predecessor position is inside the text.
// The patch and hunk formatting follows the reference rule exactly: the header
// line with line counts, hunk counts and deleted/inserted totals; hunk headers
// with 1-based starts and covered lengths; deletions before insertions in each
// run of changes; up to 3 kept lines before and after a run; runs at most 6 kept
// lines apart sharing one hunk; and a final line with no newline written with one
// added newline followed by a '%' line. Identical texts emit the header alone.
export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const oldText = input.old, newText = input.new;
  const intern = new Map();
  const strs = [];
  const tokenize = (text) => {
    const ids = [];
    let pos = 0, idx;
    while ((idx = text.indexOf('\n', pos)) !== -1) {
      const line = text.slice(pos, idx + 1);
      let id = intern.get(line);
      if (id === undefined) { id = strs.length; intern.set(line, id); strs.push(line); }
      ids.push(id);
      pos = idx + 1;
    }
    if (pos < text.length) {
      const line = text.slice(pos);
      let id = intern.get(line);
      if (id === undefined) { id = strs.length; intern.set(line, id); strs.push(line); }
      ids.push(id);
    }
    return ids;
  };
  const Aarr = tokenize(oldText);
  const Barr = tokenize(newText);
  const n = Aarr.length, m = Barr.length;
  const A = Int32Array.from(Aarr), B = Int32Array.from(Barr);
  let prefix = 0;
  while (prefix < n && prefix < m && A[prefix] === B[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && A[n - 1 - suffix] === B[m - 1 - suffix]) suffix++;
  const N = n - prefix - suffix, M = m - prefix - suffix;
  const aMid = A.subarray(prefix, n - suffix), bMid = B.subarray(prefix, m - suffix);
  const midRuns = [];
  if (N !== 0 || M !== 0) {
    const snapshots = [];
    let x = 0, y = 0;
    while (x < N && y < M && aMid[x] === bMid[y]) { x++; y++; }
    const v0 = new Int32Array(1); v0[0] = x + 1;
    snapshots.push(v0);
    let D = -1, finalK = 0;
    if (x >= N && y >= M) D = 0;
    let vPrev = v0;
    for (let d = 1; D < 0; d++) {
      const vCurr = new Int32Array(2 * d + 1);
      const prevLen = vPrev.length;
      for (let i = 0; i <= 2 * d; i += 2) {
        const k = i - d;
        let delValid = false, insValid = false, delX = 0, insX = 0;
        if (i >= 2) {
          const pv = vPrev[i - 2] - 1;
          if (pv >= 0 && pv < N) { delValid = true; delX = pv + 1; }
        }
        if (i < prevLen) {
          const pv = vPrev[i] - 1;
          if (pv >= 0 && (pv - k - 1) < M) { insValid = true; insX = pv; }
        }
        if (!delValid && !insValid) continue;
        let xx = (delValid && (!insValid || delX >= insX)) ? delX : insX;
        let yy = xx - k;
        while (xx < N && yy < M && aMid[xx] === bMid[yy]) { xx++; yy++; }
        vCurr[i] = xx + 1;
        if (xx >= N && yy >= M) { D = d; finalK = k; break; }
      }
      snapshots.push(vCurr);
      vPrev = vCurr;
      if (d > N + M) throw new Error('search ended');
    }
    const rev = [];
    let cx = N, cy = M;
    for (let d = D; d > 0; d--) {
      const k = cx - cy;
      const vPrev2 = snapshots[d - 1];
      const prevLen = vPrev2.length;
      const dm1 = d - 1;
      let delValid = false, insValid = false, delVal = -1, insVal = -1;
      const delIdx = k + d - 2;
      if (delIdx >= 0 && delIdx < prevLen) { const pv = vPrev2[delIdx] - 1; if (pv >= 0 && pv < N) { delValid = true; delVal = pv; } }
      const insIdx = k + d;
      if (insIdx >= 0 && insIdx < prevLen) { const pv = vPrev2[insIdx] - 1; if (pv >= 0 && (pv - (k + 1)) < M) { insValid = true; insVal = pv; } }
      const useDel = delValid && (!insValid || delVal + 1 >= insVal);
      let prevX, prevY, kind;
      if (useDel) { prevX = delVal; prevY = delVal - (k - 1); kind = 1; }
      else { prevX = insVal; prevY = insVal - (k + 1); kind = 2; }
      const snake = cx - (prevX + (useDel ? 1 : 0));
      if (snake > 0) { const last = rev[rev.length - 1]; if (last && last[0] === 0) last[1] += snake; else rev.push([0, snake]); }
      { const last = rev[rev.length - 1]; if (last && last[0] === kind) last[1]++; else rev.push([kind, 1]); }
      cx = prevX; cy = prevY;
    }
    if (cx > 0) { const last = rev[rev.length - 1]; if (last && last[0] === 0) last[1] += cx; else rev.push([0, cx]); }
    for (let i = rev.length - 1; i >= 0; i--) midRuns.push([rev[i][0], rev[i][1]]);
  }
  const runs = [];
  const pushRun = (kind, count) => {
    if (count <= 0) return;
    const last = runs[runs.length - 1];
    if (last && last[0] === kind) last[1] += count; else runs.push([kind, count]);
  };
  pushRun(0, prefix);
  for (const r of midRuns) pushRun(r[0], r[1]);
  pushRun(0, suffix);
  const changes = [];
  let o = 0, p = 0, deleted = 0, inserted = 0;
  for (const r of runs) {
    const kind = r[0], count = r[1];
    if (kind === 0) { o += count; p += count; continue; }
    let c = changes[changes.length - 1];
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) { c = { o, p, dels: 0, ins: 0 }; changes.push(c); }
    if (kind === 1) { c.dels += count; o += count; deleted += count; }
    else { c.ins += count; p += count; inserted += count; }
  }
  const hunks = [];
  for (const c of changes) {
    const h = hunks[hunks.length - 1];
    const prev = h ? h[h.length - 1] : undefined;
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 6) h.push(c);
    else hunks.push([c]);
  }
  const out = [`makefun-diff/1 old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0], last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - 3);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(3, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) { const line = strs[A[at]]; out.push(line.charCodeAt(line.length - 1) === 10 ? '=' + line : '=' + line + '\n%\n'); }
      for (let i = 0; i < c.dels; i++) { const line = strs[A[c.o + i]]; out.push(line.charCodeAt(line.length - 1) === 10 ? '-' + line : '-' + line + '\n%\n'); }
      for (let i = 0; i < c.ins; i++) { const line = strs[B[c.p + i]]; out.push(line.charCodeAt(line.length - 1) === 10 ? '+' + line : '+' + line + '\n%\n'); }
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) { const line = strs[A[at]]; out.push(line.charCodeAt(line.length - 1) === 10 ? '=' + line : '=' + line + '\n%\n'); }
  }
  return out.join('');
}
