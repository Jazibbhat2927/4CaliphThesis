/**
 * IsnadChain — Data engine and computation layer
 */
class IsnadChain {
  constructor(data) {
    this.data       = data;
    this.narrators  = data.narrators;
    this.chains     = data.chains;
    this._chainIdx  = new Map();
    this._narIdx    = new Map();
    this._network   = null;

    this.chains.forEach(c => this._chainIdx.set(c.id, c));
    Object.entries(this.narrators).forEach(([id, n]) => this._narIdx.set(id, { id, ...n }));
  }

  getChain(id)    { return this._chainIdx.get(id); }
  getNarrator(id) { return this._narIdx.get(id); }
  getAllChains()   { return this.chains; }

  getAllRegions() {
    const s = new Set();
    this.chains.forEach(c => c.narratorsDetail.forEach(n => n.regions.forEach(r => s.add(r))));
    return [...s].sort();
  }

  getNarratorAppearances(narId) {
    return this.chains.filter(c => c.narrators.includes(narId));
  }

  getNarratorConnections(narId) {
    const teachers = new Map(), students = new Map();
    this.chains.forEach(c => {
      const idx = c.narrators.indexOf(narId);
      if (idx < 0) return;
      if (idx > 0) {
        const tid = c.narrators[idx - 1];
        if (!teachers.has(tid)) teachers.set(tid, c.narratorsDetail[idx - 1].name);
      }
      if (idx < c.narrators.length - 1) {
        const sid = c.narrators[idx + 1];
        if (!students.has(sid)) students.set(sid, c.narratorsDetail[idx + 1].name);
      }
    });
    return {
      teachers: [...teachers.entries()].map(([id, name]) => ({ id, name })),
      students: [...students.entries()].map(([id, name]) => ({ id, name }))
    };
  }

  // ── Levenshtein text similarity ──────────────────────────────────
  _levenshtein(a, b) {
    const m = a.length, n = b.length;
    const dp = Array.from({ length: m + 1 }, (_, i) =>
      Array.from({ length: n + 1 }, (_, j) => i === 0 ? j : j === 0 ? i : 0)
    );
    for (let i = 1; i <= m; i++)
      for (let j = 1; j <= n; j++)
        dp[i][j] = a[i-1] === b[j-1]
          ? dp[i-1][j-1]
          : 1 + Math.min(dp[i-1][j-1], dp[i][j-1], dp[i-1][j]);
    return dp[m][n];
  }

  textSimilarity(t1, t2) {
    const max = Math.max(t1.length, t2.length);
    if (!max) return 100;
    return Math.round((1 - this._levenshtein(t1, t2) / max) * 100);
  }

  getTextVariantsFor(narratorId) {
    // Returns all chain texts that include this narrator, with similarity to first
    const chains = this.getNarratorAppearances(narratorId);
    if (!chains.length) return [];
    const base = chains[0].text;
    return chains.map(c => ({
      chainId:     c.id,
      reference:   c.reference,
      location:    c.catalogLocation,
      text:        c.text,
      textEnglish: c.textEnglish,
      similarity:  this.textSimilarity(base, c.text)
    }));
  }

  // ── Network build ────────────────────────────────────────────────
  buildNetwork() {
    if (this._network) return this._network;

    const nodeMap = new Map(); // narId → node
    const edges   = [];

    this.chains.forEach(chain => {
      chain.narratorsDetail.forEach(nd => {
        if (!nodeMap.has(nd.narId)) {
          const nar = this.getNarrator(nd.narId) || {};
          nodeMap.set(nd.narId, {
            id:          nd.narId,
            name:        nd.name,
            regions:     nd.regions,
            reliability: nd.reliability,
            biography:   nar.biography  || '',
            nisba:       nar.nisba      || '',
            birth:       nar.birth      || null,
            death:       nar.death      || null,
            x: 0, y: 0
          });
        }
      });

      // Edges
      for (let i = 0; i < chain.narrators.length - 1; i++) {
        edges.push({
          source:    chain.narrators[i],
          target:    chain.narrators[i + 1],
          chainId:   chain.id,
          reference: chain.reference,
          region:    chain.catalogLocation
        });
      }
    });

    this._network = { nodes: [...nodeMap.values()], edges };
    return this._network;
  }

  // ── Hierarchical layout ──────────────────────────────────────────
  computeLayout(nodes, edges, options = {}) {
    const {
      levelH    = 130,   // px between levels
      minNodeW  = 90,    // min px between nodes horizontally
      padTop    = 60,
      padLeft   = 60,
      padRight  = 60,
    } = options;

    // 1. BFS to find depth of each node
    const depth = new Map();
    // Roots = nodes with no incoming edges
    const hasParent = new Set(edges.map(e => e.target));
    nodes.forEach(n => { if (!hasParent.has(n.id)) depth.set(n.id, 0); });

    // Handle disconnected nodes
    nodes.forEach(n => { if (!depth.has(n.id)) depth.set(n.id, 0); });

    let changed = true;
    while (changed) {
      changed = false;
      edges.forEach(e => {
        const d = (depth.get(e.source) ?? 0) + 1;
        if (!depth.has(e.target) || depth.get(e.target) < d) {
          depth.set(e.target, d);
          changed = true;
        }
      });
    }

    // 2. Group by level
    const levels = new Map(); // level → [narId]
    nodes.forEach(n => {
      const lv = depth.get(n.id) ?? 0;
      if (!levels.has(lv)) levels.set(lv, []);
      levels.get(lv).push(n.id);
    });

    // 3. Sort within each level by region for visual grouping
    const nodeById = new Map(nodes.map(n => [n.id, n]));
    levels.forEach((ids, lv) => {
      ids.sort((a, b) => {
        const ra = nodeById.get(a).regions[0] || '';
        const rb = nodeById.get(b).regions[0] || '';
        return ra.localeCompare(rb);
      });
    });

    // 4. Compute canvas width dynamically
    let maxNodesInLevel = 1;
    levels.forEach(ids => { maxNodesInLevel = Math.max(maxNodesInLevel, ids.length); });
    const canvasW = padLeft + padRight + (maxNodesInLevel - 1) * minNodeW + 200;
    const maxLevel = Math.max(...levels.keys());
    const canvasH = padTop + maxLevel * levelH + 120;

    // 5. Assign x,y to each node
    levels.forEach((ids, lv) => {
      const count = ids.length;
      const usableW = canvasW - padLeft - padRight;
      ids.forEach((id, i) => {
        const node = nodeById.get(id);
        node.y = padTop + lv * levelH;
        node.x = count === 1
          ? canvasW / 2
          : padLeft + (i / (count - 1)) * usableW;
      });
    });

    return { nodes, canvasW, canvasH };
  }

  getStats() {
    const net = this.buildNetwork();
    return {
      narrators:     net.nodes.length,
      transmissions: net.edges.length,
      chains:        this.chains.length,
      regions:       this.getAllRegions().length
    };
  }
}