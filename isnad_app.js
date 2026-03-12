/**
 * IsnadApp — UI controller, rendering, interaction
 */
class IsnadApp {
  constructor() {
    this.chain    = null;   // IsnadChain instance
    this.network  = null;   // { nodes, edges }
    this.layout   = null;   // { nodes, canvasW, canvasH }
    this.svgNS    = 'http://www.w3.org/2000/svg';
    this.scale    = 1;
    this.activeRegion = 'all';

    // Bright dot colors per region
    this.dotColor = {
      'Medina':   '#5ecb80',
      'Kufa':     '#e05c5c',
      'Homs':     '#e8b86d',
      'Damascus': '#7ea8d4',
      'Baghdad':  '#6ecfb8',
      'Egypt':    '#a2d46a',
      'Basra':    '#b87ee0',
      'Aleppo':   '#d4c46a',
      'Beirut':   '#6ab4d4',
      'Mecca':    '#d47e5e',
      'Ayla':     '#7ed4b8'
    };

    // Dark line colors per region
    this.lineColor = {
      'Medina':   '#1a4a2a',
      'Kufa':     '#5a1a1a',
      'Homs':     '#7a5010',
      'Damascus': '#1a3a5a',
      'Baghdad':  '#1a4a40',
      'Egypt':    '#354a15',
      'Basra':    '#3a1a5a',
      'Aleppo':   '#4a4415',
      'Beirut':   '#15404a',
      'Mecca':    '#4a2a15',
      'Ayla':     '#1a4a38'
    };

    this.reliabilityClass = {
      'sahabi':    'rel-sahabi',
      'thiqah':    'rel-thiqah',
      'ṣadūq':    'rel-saduq',
      'ḥasan':    'rel-hasan',
      'muḥtalaṭ': 'rel-daif',
      'ḍaʿīf':   'rel-daif',
      'unknown':   'rel-unknown'
    };

    this._init();
  }

  async _init() {
    try {
      const res  = await fetch('isnad_data.json');
      const data = await res.json();
      this.chain  = new IsnadChain(data);
      this.network = this.chain.buildNetwork();
      this.layout  = this.chain.computeLayout(
        this.network.nodes,
        this.network.edges,
        { levelH: 130, minNodeW: 100 }
      );

      this._buildSidebar();
      this._render();
      this._bindUI();
      console.log('IsnadApp ready —', this.chain.getStats());
    } catch (err) {
      console.error('Init error:', err);
      document.body.innerHTML += `<div style="color:red;padding:20px">Error loading data: ${err.message}</div>`;
    }
  }

  // ── SIDEBAR ──────────────────────────────────────────────────────
  _buildSidebar() {
    this._buildFilters();
    this._buildStats();
    this._buildLegend();
  }

  _buildFilters() {
    const el = document.getElementById('filterControls');
    if (!el) return;
    const regions = this.chain.getAllRegions();

    el.innerHTML = `
      <button class="region-filter active" data-region="all">
        <span class="region-dot" style="background:#888"></span>
        All Regions
      </button>
    ` + regions.map(r => `
      <button class="region-filter" data-region="${r}">
        <span class="region-dot" style="background:${this.dotColor[r] || '#888'}"></span>
        ${r}
      </button>
    `).join('');
  }

  _buildStats() {
    const el = document.getElementById('networkStats');
    if (!el) return;
    const s = this.chain.getStats();
    el.innerHTML = [
      ['Narrators',     s.narrators],
      ['Transmissions', s.transmissions],
      ['Chains',        s.chains],
      ['Regions',       s.regions]
    ].map(([k, v]) => `
      <div class="stat-row">
        <span class="stat-label">${k}</span>
        <span class="stat-value">${v}</span>
      </div>
    `).join('');
  }

  _buildLegend() {
    const el = document.getElementById('regionLegend');
    if (!el) return;
    const regions = this.chain.getAllRegions();
    el.innerHTML = regions.map(r => `
      <div class="legend-item">
        <div class="legend-swatch" style="background:${this.dotColor[r] || '#888'}"></div>
        <span>${r}</span>
      </div>
    `).join('');
  }

  // ── RENDER ───────────────────────────────────────────────────────
  _render() {
    const svg  = document.getElementById('chainSvg');
    const wrap = document.getElementById('svgWrapper');
    const { canvasW, canvasH, nodes } = this.layout;

    svg.setAttribute('width',   canvasW);
    svg.setAttribute('height',  canvasH);
    svg.setAttribute('viewBox', `0 0 ${canvasW} ${canvasH}`);
    wrap.style.width  = canvasW + 'px';
    wrap.style.height = canvasH + 'px';

    svg.innerHTML = '';

    // Defs: arrowhead marker
    const defs   = this._el('defs');
    const marker = this._el('marker');
    marker.setAttribute('id',           'arrow');
    marker.setAttribute('markerWidth',  '8');
    marker.setAttribute('markerHeight', '6');
    marker.setAttribute('refX',         '6');
    marker.setAttribute('refY',         '3');
    marker.setAttribute('orient',       'auto');
    const poly = this._el('polygon');
    poly.setAttribute('points', '0 0, 8 3, 0 6');
    poly.setAttribute('fill',   'rgba(212,168,75,0.4)');
    marker.appendChild(poly);
    defs.appendChild(marker);
    svg.appendChild(defs);

    // Determine visible nodes by active region filter
    const visibleIds = new Set(
      this.activeRegion === 'all'
        ? nodes.map(n => n.id)
        : nodes.filter(n => n.regions.includes(this.activeRegion)).map(n => n.id)
    );

    // Edges
    const edgeGroup = this._el('g');
    edgeGroup.setAttribute('class', 'edges');
    this.network.edges.forEach(edge => {
      const src = nodes.find(n => n.id === edge.source);
      const tgt = nodes.find(n => n.id === edge.target);
      if (!src || !tgt) return;

      const visible = visibleIds.has(src.id) && visibleIds.has(tgt.id);
      const color   = this.lineColor[edge.region] || '#2a2510';

      // Cubic bezier — control points midway, slightly offset
      const mx = (src.x + tgt.x) / 2;
      const my = (src.y + tgt.y) / 2;
      const dx = (tgt.x - src.x) * 0.15;

      const path = this._el('path');
      path.setAttribute('d',
        `M ${src.x} ${src.y} C ${src.x + dx} ${my}, ${tgt.x - dx} ${my}, ${tgt.x} ${tgt.y}`
      );
      path.setAttribute('class',           'chain-line');
      path.setAttribute('stroke',          color);
      path.setAttribute('stroke-width',    visible ? '2' : '1');
      path.setAttribute('opacity',         visible ? '0.85' : '0.15');
      path.setAttribute('marker-end',      'url(#arrow)');
      edgeGroup.appendChild(path);
    });
    svg.appendChild(edgeGroup);

    // Nodes
    const nodeGroup = this._el('g');
    nodeGroup.setAttribute('class', 'nodes');

    nodes.forEach(node => {
      const visible  = visibleIds.has(node.id);
      const color    = this.dotColor[node.regions[0]] || '#888';
      const r        = 18;
      const initials = this._initials(node.name);

      const g = this._el('g');
      g.setAttribute('class',           'narrator-node');
      g.setAttribute('data-id',         node.id);
      g.setAttribute('transform',       `translate(${node.x},${node.y})`);
      g.setAttribute('opacity',         visible ? '1' : '0.12');
      g.style.pointerEvents = visible ? 'auto' : 'none';

      // Shadow circle
      const shadow = this._el('circle');
      shadow.setAttribute('r',   r + 3);
      shadow.setAttribute('fill', 'rgba(0,0,0,0.35)');
      shadow.setAttribute('cy',   '3');
      g.appendChild(shadow);

      // Main circle
      const circle = this._el('circle');
      circle.setAttribute('r',    r);
      circle.setAttribute('fill', color);
      circle.setAttribute('stroke', 'rgba(255,255,255,0.15)');
      circle.setAttribute('stroke-width', '1.5');
      g.appendChild(circle);

      // Initials text
      const txt = this._el('text');
      txt.setAttribute('class',       'narrator-initials');
      txt.setAttribute('text-anchor', 'middle');
      txt.setAttribute('dy',          '0.35em');
      txt.textContent = initials;
      g.appendChild(txt);

      // Name label below
      const lbl = this._el('text');
      lbl.setAttribute('class',       'narrator-label');
      lbl.setAttribute('text-anchor', 'middle');
      lbl.setAttribute('y',           r + 14);
      lbl.textContent = this._shortName(node.name);
      g.appendChild(lbl);

      // Death date if available
      if (node.death) {
        const dlbl = this._el('text');
        dlbl.setAttribute('class',       'narrator-label');
        dlbl.setAttribute('text-anchor', 'middle');
        dlbl.setAttribute('y',           r + 26);
        dlbl.setAttribute('font-size',   '8');
        dlbl.setAttribute('opacity',     '0.6');
        dlbl.textContent = node.death.replace('d. ', '†');
        g.appendChild(dlbl);
      }

      // Events
      g.addEventListener('mouseenter', e => this._onHover(node, e));
      g.addEventListener('mouseleave', ()  => this._hideTooltip());
      g.addEventListener('click',      e => this._onClick(node, e));

      nodeGroup.appendChild(g);
    });

    svg.appendChild(nodeGroup);
  }

  // ── TOOLTIP ──────────────────────────────────────────────────────
  _onHover(node, event) {
    const tt = document.getElementById('tooltip');
    const relCls = this.reliabilityClass[node.reliability] || 'rel-unknown';

    tt.innerHTML = `
      <div class="tooltip-name">${node.name}</div>
      ${node.nisba ? `<div style="font-style:italic;font-size:11px;color:var(--text-muted);margin-bottom:8px">${node.nisba}</div>` : ''}
      <div class="tooltip-row">
        <span class="tooltip-key">Region(s)</span>
        <span class="tooltip-val">${node.regions.join(', ')}</span>
      </div>
      <div class="tooltip-row">
        <span class="tooltip-key">Reliability</span>
        <span class="tooltip-val"><span class="reliability-pill ${relCls}">${node.reliability}</span></span>
      </div>
      ${node.death ? `<div class="tooltip-row"><span class="tooltip-key">Died</span><span class="tooltip-val">${node.death}</span></div>` : ''}
      <div class="tooltip-row">
        <span class="tooltip-key">Biography</span>
        <span class="tooltip-val">${node.biography}</span>
      </div>
    `;

    tt.classList.add('visible');
    this._positionTooltip(tt, event.clientX, event.clientY);
  }

  _positionTooltip(tt, cx, cy) {
    tt.style.left = '0';
    tt.style.top  = '0';
    // Wait one frame so offsetWidth is correct
    requestAnimationFrame(() => {
      const w  = tt.offsetWidth  + 16;
      const h  = tt.offsetHeight + 16;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      let x = cx + 14, y = cy - 20;
      if (x + w > vw) x = cx - w;
      if (y + h > vh) y = vh - h - 8;
      if (y < 8)      y = 8;
      tt.style.left = x + 'px';
      tt.style.top  = y + 'px';
    });
  }

  _hideTooltip() {
    document.getElementById('tooltip').classList.remove('visible');
  }

  // ── DETAIL PANEL ─────────────────────────────────────────────────
  _onClick(node, event) {
    event.stopPropagation();
    this._showDetail(node);
  }

  _showDetail(node) {
    const conn    = this.chain.getNarratorConnections(node.id);
    const appears = this.chain.getNarratorAppearances(node.id);
    const variants = this.chain.getTextVariantsFor(node.id);
    const relCls  = this.reliabilityClass[node.reliability] || 'rel-unknown';

    const teacherBadges = conn.teachers.map(t =>
      `<span class="badge">${t.name}</span>`
    ).join('');
    const studentBadges = conn.students.map(s =>
      `<span class="badge">${s.name}</span>`
    ).join('');

    const textBlocks = variants.map((v, i) => `
      <div class="chain-text-block" style="animation-delay:${i * 40}ms">
        <div class="chain-ref">${v.reference} · ${v.location}</div>
        <div class="chain-arabic">${v.text}</div>
        <div class="chain-english">${v.textEnglish}</div>
        ${i > 0 ? `
          <div class="similarity-bar-wrap">
            <div class="similarity-bar-bg">
              <div class="similarity-bar-fill" style="width:${v.similarity}%"></div>
            </div>
            <span class="similarity-pct">${v.similarity}% similar</span>
          </div>
        ` : '<div style="font-size:9px;color:var(--text-muted);margin-top:4px">Base text for comparison</div>'}
      </div>
    `).join('');

    document.getElementById('detailPanelContent').innerHTML = `
      <div class="d-narrator-name">${node.name}</div>
      ${node.nisba ? `<div class="d-nisba">${node.nisba}</div>` : ''}

      <div class="d-section">
        <div class="d-section-title">Biographical Details</div>
        <div class="d-field">
          <div class="d-key">Region(s)</div>
          <div class="d-val">${node.regions.join(', ')}</div>
        </div>
        <div class="d-field">
          <div class="d-key">Reliability</div>
          <div class="d-val"><span class="reliability-pill ${relCls}">${node.reliability}</span></div>
        </div>
        ${node.death ? `<div class="d-field"><div class="d-key">Died</div><div class="d-val">${node.death}</div></div>` : ''}
        ${node.birth ? `<div class="d-field"><div class="d-key">Born</div><div class="d-val">${node.birth}</div></div>` : ''}
        <div class="d-field">
          <div class="d-key">Biography</div>
          <div class="d-val">${node.biography || '—'}</div>
        </div>
      </div>

      ${conn.teachers.length ? `
        <div class="d-section">
          <div class="d-section-title">Teachers (transmits from)</div>
          <div class="badge-row">${teacherBadges}</div>
        </div>` : ''}

      ${conn.students.length ? `
        <div class="d-section">
          <div class="d-section-title">Students (transmits to)</div>
          <div class="badge-row">${studentBadges}</div>
        </div>` : ''}

      <div class="d-section">
        <div class="d-section-title">Chain Texts (${appears.length} chains)</div>
        <div style="font-size:11px;color:var(--text-muted);margin-bottom:10px">
          Showing all hadith texts from chains containing this narrator.
          Similarity bars compare to the first occurrence.
        </div>
        ${textBlocks}
      </div>
    `;

    document.getElementById('detailPanel').classList.add('visible');
  }

  _closeDetail() {
    document.getElementById('detailPanel').classList.remove('visible');
  }

  // ── ZOOM ─────────────────────────────────────────────────────────
  _zoom(factor) {
    const wrap = document.getElementById('svgWrapper');
    this.scale  = Math.max(0.3, Math.min(3, this.scale * factor));
    wrap.style.transform       = `scale(${this.scale})`;
    wrap.style.transformOrigin = 'top left';
  }

  _resetZoom() {
    this.scale = 1;
    const wrap = document.getElementById('svgWrapper');
    wrap.style.transform = 'scale(1)';
  }

  // ── BIND UI ──────────────────────────────────────────────────────
  _bindUI() {
    // Region filters
    document.getElementById('filterControls').addEventListener('click', e => {
      const btn = e.target.closest('.region-filter');
      if (!btn) return;
      document.querySelectorAll('.region-filter').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      this.activeRegion = btn.dataset.region;
      this._render();
    });

    // Close detail panel
    document.getElementById('detailClose').addEventListener('click', () => this._closeDetail());
    document.addEventListener('keydown', e => { if (e.key === 'Escape') this._closeDetail(); });

    // Zoom controls
    document.querySelectorAll('.control-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const a = btn.dataset.action;
        if (a === 'zoomIn')  this._zoom(1.25);
        if (a === 'zoomOut') this._zoom(0.8);
        if (a === 'reset')   this._resetZoom();
      });
    });

    // Click outside detail panel to close
    document.getElementById('canvasViewport').addEventListener('click', e => {
      if (!e.target.closest('.narrator-node') && !e.target.closest('.detail-panel')) {
        this._closeDetail();
      }
    });
  }

  // ── HELPERS ──────────────────────────────────────────────────────
  _el(tag) {
    return document.createElementNS(this.svgNS, tag);
  }

  _initials(name) {
    // Take first letters of first 2 meaningful words
    const words = name.replace(/[ʿʾ]/g, '').split(/[\s\-]+/).filter(w => w.length > 1 && !/^(b\.|al-|ibn|abi|abu)$/i.test(w));
    return words.slice(0, 2).map(w => w[0].toUpperCase()).join('') || name[0].toUpperCase();
  }

  _shortName(name) {
    // Abbreviate long names for display under node
    if (name.length <= 16) return name;
    // Try to get "Firstname b. Lastname"
    const parts = name.split(' ');
    if (parts.length >= 3) return parts[0] + ' ' + parts.slice(-1)[0];
    return name.substring(0, 14) + '…';
  }
}

// Boot
document.addEventListener('DOMContentLoaded', () => { window.app = new IsnadApp(); });