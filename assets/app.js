/* StormOrbit — DRAFT SWPPP & construction stormwater inspection log builder.
   100% browser-local: no upload, no account, no external requests; optional Google Analytics 4 only after consent. */
(function () {
  "use strict";

  var LIB = window.STORM_LIB;
  var APP_NAME = "StormOrbit";
  var STORAGE_KEY = "stormorbit_data_v1";
  var PRO_SITES_KEY = "stormorbit_pro_sites_v1";
  var PRO_BRAND_KEY = "stormorbit_brand_v1";
  var DISCLAIMER = "DRAFT SWPPP & inspection log builder — not engineering advice, legal opinion, or EPA/state stormwater permit certification. Verify requirements against your applicable federal EPA CGP or state NPDES general permit.";

  var DEFAULT_SPILL_PROCEDURES = [
    "1. Stop the source if it is safe to do so (close valves, upright containers, deploy drip pans).",
    "2. Contain the release with absorbents, booms or an earthen berm; keep it away from storm drains, inlets and drainage ways.",
    "3. Clean up the spilled material and place used absorbents in labeled containers for proper disposal.",
    "4. Inspect nearby inlets and discharge points for any sheen or discoloration.",
    "5. Notify the site superintendent immediately. Report releases that may reach waters of the U.S., or that exceed a reportable quantity, to the agency listed and to the National Response Center where required.",
    "6. Restock the spill kit and record the incident, the response and any follow-up in the corrective action log."
  ].join("\n");

  var DEFAULT_DELEGATION = "The Operator designates the individuals listed above to implement this SWPPP, conduct inspections, maintain stormwater controls, keep records and notify the Operator of any condition requiring corrective action. Inspections are conducted by qualified personnel. Changes to this SWPPP are made by the person who prepared it or another qualified person. (Draft — verify against your permit's signatory and delegation rules.)";

  var SITE_MAP = [
    ["site-project", "project"], ["site-type", "type"], ["site-address", "address"], ["site-city", "city"],
    ["site-state", "state"], ["site-zip", "zip"], ["site-county", "county"], ["site-area", "area"],
    ["site-disturbed", "disturbed"], ["site-lat", "lat"], ["site-lng", "lng"], ["site-start", "start"],
    ["site-end", "end"], ["site-watershed", "watershed"], ["site-receiving", "receiving"],
    ["op-name", "opName"], ["op-contact", "opContact"], ["op-phone", "opPhone"], ["op-email", "opEmail"], ["op-address", "opAddress"],
    ["co-name", "coName"], ["co-contact", "coContact"], ["co-phone", "coPhone"], ["co-contact2", "coContact2"],
    ["permit-type", "permitType"], ["permit-number", "permitNumber"], ["noi-date", "noiDate"], ["swppp-date", "swpppDate"], ["swppp-version", "swpppVersion"],
    ["preparer-name", "preparerName"], ["preparer-title", "preparerTitle"], ["preparer-qual", "preparerQual"],
    ["rain-annual", "rainAnnual"], ["rain-season", "rainSeason"], ["rain-temp", "rainTemp"]
  ];
  var SPILL_MAP = [["spill-kit", "kit"], ["spill-emergency", "emergency"], ["spill-agency", "agency"], ["spill-notes", "notes"], ["spill-procedures", "procedures"]];

  var INSP_MAP = [
    ["insp-date", "date"], ["insp-time", "time"], ["insp-type", "type"], ["insp-weather", "weather"],
    ["insp-name", "name"], ["insp-title", "title"], ["insp-qual", "qual"], ["insp-rain", "rain"],
    ["insp-rain24", "rain24"], ["insp-rain-total", "rainTotal"], ["insp-area", "area"], ["insp-discharge", "discharge"],
    ["insp-stage", "stage"], ["insp-discharge-notes", "dischargeNotes"], ["insp-compliance", "compliance"], ["insp-notes", "notes"]
  ];

  var state = null;
  var saveTimer = null;
  var clearArmed = false;

  // ---------- basic helpers ----------
  function $(id) { return document.getElementById(id); }
  function val(id) { var el = $(id); return el ? String(el.value == null ? "" : el.value).trim() : ""; }
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
  function toast(msg) {
    var t = $("toast");
    if (!t) return;
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.hidden = true; }, 3400);
  }
  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  function isoOf(d) { return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()); }
  function parseISO(s) {
    if (!s) return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s).trim());
    if (!m) return null;
    var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return isNaN(d.getTime()) ? null : d;
  }
  function addDays(d, n) { var x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + n); return x; }
  function isoAddDays(iso, n) { var d = parseISO(iso) || new Date(); return isoOf(addDays(d, n)); }
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  function fmtDateLong(iso) { var d = parseISO(iso); return d ? (MONTHS[d.getMonth()] + " " + d.getDate() + ", " + d.getFullYear()) : (iso || ""); }
  function fmtDateShort(iso) { var d = parseISO(iso); return d ? (MONTHS[d.getMonth()].slice(0, 3) + " " + d.getDate() + ", " + d.getFullYear()) : (iso || ""); }
  function fmt12(t) {
    if (!t) return "";
    var m = /^(\d{2}):(\d{2})/.exec(t);
    if (!m) return t;
    var h = Number(m[1]), mm = m[2];
    var ap = h >= 12 ? "PM" : "AM"; var hh = h % 12; if (hh === 0) hh = 12;
    return hh + ":" + mm + " " + ap;
  }
  function uid(prefix) { return prefix + "_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7); }
  function num(v) { if (v === "" || v == null) return null; var n = Number(v); return isFinite(n) ? n : null; }

  // ---------- state ----------
  function blankBmps() {
    var o = {};
    LIB.bmps.forEach(function (b) {
      o[b.key] = { sel: false, loc: "", qty: "", crit: b.criteria, notes: "" };
    });
    return o;
  }
  function defaultState() {
    return {
      site: {
        project: "", type: "", permitType: "epa2022", address: "", city: "", state: "", zip: "", county: "",
        area: "", disturbed: "", lat: "", lng: "", start: "", end: "", watershed: "", receiving: "",
        opName: "", opContact: "", opPhone: "", opEmail: "", opAddress: "",
        coName: "", coContact: "", coPhone: "", coContact2: "",
        permitNumber: "", noiDate: "", swpppDate: "", swpppVersion: "Rev. 0",
        preparerName: "", preparerTitle: "", preparerQual: "",
        rainAnnual: "", rainSeason: "", rainTemp: ""
      },
      bmps: blankBmps(),
      hazmat: [],
      spill: { kit: "", emergency: "", agency: "", notes: "", procedures: DEFAULT_SPILL_PROCEDURES },
      training: [],
      delegation: DEFAULT_DELEGATION,
      corrective: [],
      inspections: [],
      currentInspectionId: null,
      autosave: true
    };
  }

  function normalizeState(raw) {
    var base = defaultState();
    if (!raw || typeof raw !== "object") return base;
    var s = base;
    if (raw.site && typeof raw.site === "object") {
      Object.keys(s.site).forEach(function (k) { if (raw.site[k] != null) s.site[k] = String(raw.site[k]); });
    }
    if (raw.bmps && typeof raw.bmps === "object") {
      Object.keys(s.bmps).forEach(function (k) {
        var src = raw.bmps[k];
        if (src && typeof src === "object") {
          s.bmps[k].sel = !!src.sel;
          s.bmps[k].loc = String(src.loc || "");
          s.bmps[k].qty = String(src.qty || "");
          s.bmps[k].crit = (src.crit != null && src.crit !== "") ? String(src.crit) : LIB.bmpByKey[k].criteria;
          s.bmps[k].notes = String(src.notes || "");
        }
      });
    }
    if (Array.isArray(raw.hazmat)) s.hazmat = raw.hazmat.map(function (r) { return { material: String(r.material || ""), location: String(r.location || ""), container: String(r.container || ""), containment: String(r.containment || "") }; });
    if (raw.spill && typeof raw.spill === "object") {
      Object.keys(s.spill).forEach(function (k) { if (raw.spill[k] != null) s.spill[k] = String(raw.spill[k]); });
    }
    if (Array.isArray(raw.training)) s.training = raw.training.map(function (r) { return { name: String(r.name || ""), role: String(r.role || ""), resp: String(r.resp || ""), date: String(r.date || "") }; });
    if (raw.delegation != null && raw.delegation !== "") s.delegation = String(raw.delegation);
    if (Array.isArray(raw.corrective)) s.corrective = raw.corrective.map(normalizeAction);
    if (Array.isArray(raw.inspections)) {
      s.inspections = raw.inspections.map(function (ins) {
        var o = normalizeInspection(ins);
        return o;
      });
    }
    s.currentInspectionId = raw.currentInspectionId || null;
    s.autosave = raw.autosave !== false;
    if (!s.inspections.length || !s.inspections.some(function (i) { return i.id === s.currentInspectionId; })) {
      var first = s.inspections[0] || normalizeInspection({ id: uid("insp"), date: isoOf(new Date()) });
      if (!s.inspections.length) s.inspections.push(first);
      s.currentInspectionId = first.id;
    }
    return s;
  }
  function normalizeAction(r) {
    r = r || {};
    return {
      id: r.id || uid("act"),
      date: String(r.date || ""), issue: String(r.issue || ""), bmp: String(r.bmp || ""), action: String(r.action || ""),
      owner: String(r.owner || ""), due: String(r.due || ""), completed: String(r.completed || ""), status: String(r.status || "Open"),
      dueTouched: !!r.dueTouched
    };
  }
  function normalizeInspection(ins) {
    ins = ins || {};
    var o = {
      id: ins.id || uid("insp"),
      date: String(ins.date || ""), time: String(ins.time || ""), type: String(ins.type || "routine7"), weather: String(ins.weather || ""),
      name: String(ins.name || ""), title: String(ins.title || ""), qual: String(ins.qual || ""),
      rain: String(ins.rain || ""), rain24: String(ins.rain24 || ""), rainTotal: String(ins.rainTotal || ""), area: String(ins.area || ""),
      discharge: String(ins.discharge || ""), dischargeNotes: String(ins.dischargeNotes || ""), stage: String(ins.stage || ""),
      compliance: String(ins.compliance || "No incidents of non-compliance observed"), notes: String(ins.notes || ""),
      items: {}, general: {}, actions: [], photos: [], createdAt: ins.createdAt || new Date().toISOString()
    };
    if (ins.items && typeof ins.items === "object") {
      Object.keys(ins.items).forEach(function (k) {
        var it = ins.items[k] || {};
        o.items[k] = { status: String(it.status || ""), note: String(it.note || "") };
      });
    }
    if (ins.general && typeof ins.general === "object") {
      Object.keys(ins.general).forEach(function (k) {
        var it = ins.general[k] || {};
        o.general[k] = { status: String(it.status || ""), note: String(it.note || "") };
      });
    }
    if (Array.isArray(ins.actions)) o.actions = ins.actions.map(normalizeAction);
    if (Array.isArray(ins.photos)) {
      o.photos = ins.photos.filter(function (p) { return p && typeof p.data === "string" && p.data.indexOf("data:image") === 0; }).map(function (p) {
        return { id: p.id || uid("ph"), name: String(p.name || "photo.jpg"), caption: String(p.caption || ""), data: p.data, w: Number(p.w) || 0, h: Number(p.h) || 0 };
      });
    }
    return o;
  }
  function curIns() {
    for (var i = 0; i < state.inspections.length; i++) if (state.inspections[i].id === state.currentInspectionId) return state.inspections[i];
    if (!state.inspections.length) state.inspections.push(normalizeInspection({ id: uid("insp"), date: isoOf(new Date()) }));
    state.currentInspectionId = state.inspections[0].id;
    return state.inspections[0];
  }
  function ensureItemMaps(ins) {
    LIB.bmps.forEach(function (b) {
      if (state.bmps[b.key].sel && !ins.items[b.key]) ins.items[b.key] = { status: "", note: "" };
    });
    LIB.generalItems.forEach(function (g) {
      if (!ins.general[g.key]) ins.general[g.key] = { status: "", note: "" };
    });
  }
  function selectedBmps() { return LIB.bmps.filter(function (b) { return state.bmps[b.key].sel; }); }

  // ---------- persistence ----------
  function setAutosaveLabel(text) { var el = $("autosaveState"); if (el) el.textContent = text; }
  function saveSoon() {
    if (!state.autosave) { setAutosaveLabel("Autosave: off"); return; }
    setAutosaveLabel("Autosave: saving…");
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 280);
  }
  function saveNow() {
    if (!state.autosave) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ app: APP_NAME, version: 1, savedAt: new Date().toISOString(), state: state }));
      var d = new Date();
      setAutosaveLabel("Autosave: saved " + pad2(d.getHours()) + ":" + pad2(d.getMinutes()));
    } catch (e) {
      setAutosaveLabel("Autosave: storage full — export JSON");
      toast("Browser storage is full — export a JSON backup so nothing is lost.");
    }
  }
  function loadFromStorage() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      var obj = JSON.parse(raw);
      if (obj && obj.state) return normalizeState(obj.state);
    } catch (e) { /* ignore corrupt storage */ }
    return null;
  }

  // ---------- tabs ----------
  function switchTab(name) {
    Array.prototype.forEach.call(document.querySelectorAll(".tab"), function (t) {
      var on = t.getAttribute("data-tab") === name;
      t.classList.toggle("active", on);
      t.setAttribute("aria-selected", on ? "true" : "false");
    });
    ["swppp", "inspect", "pro"].forEach(function (n) {
      var p = $("panel-" + n);
      if (p) p.hidden = n !== name;
    });
    if (name === "inspect") { ensureItemMaps(curIns()); renderInspectionForm(); }
  }

  // ---------- render: site / permit ----------
  function renderSiteFields() {
    SITE_MAP.forEach(function (pair) {
      var el = $(pair[0]); if (!el) return;
      var v = state.site[pair[1]];
      if (el.value !== v) el.value = v == null ? "" : v;
    });
    SPILL_MAP.forEach(function (pair) {
      var el = $(pair[0]); if (!el) return;
      if (el.value !== state.spill[pair[1]]) el.value = state.spill[pair[1]] || "";
    });
    var dt = $("delegation-text");
    if (dt && dt.value !== state.delegation) dt.value = state.delegation || "";
    var at = $("autosaveToggle"); if (at) at.checked = !!state.autosave;
  }

  function renderEligibility() {
    var box = $("eligibilityNote"); if (!box) return;
    var d = num(state.site.disturbed);
    var html;
    if (d === null) {
      html = "<strong>Coverage check:</strong> enter the disturbed area (acres). NPDES construction stormwater coverage is generally required for 1 acre or more of disturbance, or less than 1 acre if part of a common plan of development or sale of 1 acre or more.";
    } else if (d >= 1) {
      html = "<strong>Coverage check:</strong> " + esc(d) + " acres disturbed — at 1 acre or more, NPDES construction stormwater permit coverage is generally required. Confirm your NOI / coverage with the permitting authority.";
    } else {
      html = "<strong>Coverage check:</strong> " + esc(d) + " acres disturbed — under 1 acre, but coverage is still generally required if the site is part of a common plan of development or sale of 1 acre or more.";
    }
    box.innerHTML = html;
  }

  function renderPermitCard() {
    var box = $("permitCard"); if (!box) return;
    var p = LIB.permits[state.site.permitType] || LIB.permits.epa2022;
    var h = "<strong>Permit reference — " + esc(p.name) + "</strong><br>" + esc(p.jurisdiction) + " · " + esc(p.citation) + " · summary verified " + esc(LIB.verified);
    h += "<ul>";
    h += "<li><strong>Coverage threshold:</strong> " + esc(p.threshold) + "</li>";
    p.inspection.forEach(function (line) { h += "<li><strong>Inspections:</strong> " + esc(line) + "</li>"; });
    h += "<li><strong>Corrective actions:</strong> " + esc(p.corrective) + "</li>";
    h += "<li><strong>Personnel:</strong> " + esc(p.personnel) + "</li>";
    h += "<li><strong>Records:</strong> " + esc(p.records) + "</li>";
    h += "<li><strong>Note:</strong> " + esc(p.note) + "</li>";
    h += "</ul><em>Plain-language summary only — verify against your applicable federal EPA CGP or state NPDES general permit before relying on any requirement.</em>";
    box.innerHTML = h;
  }

  // ---------- render: BMP library ----------
  function renderBmps() {
    var host = $("bmpList"); if (!host) return;
    var html = "";
    LIB.bmpCategories.forEach(function (cat) {
      html += '<div class="bmp-cat-title">' + esc(cat.name) + "</div>";
      LIB.bmps.filter(function (b) { return b.cat === cat.id; }).forEach(function (b) {
        var st = state.bmps[b.key];
        html += '<div class="bmp-item' + (st.sel ? " selected" : "") + '" data-key="' + b.key + '">';
        html += '<div class="bmp-head"><input type="checkbox" id="bmp-' + b.key + '" data-bmp-check="' + b.key + '"' + (st.sel ? " checked" : "") + ' />';
        html += '<label for="bmp-' + b.key + '">' + esc(b.name) + '<span class="bmp-desc">' + esc(b.desc) + "</span></label></div>";
        html += '<div class="bmp-fields">';
        html += '<label class="field"><span>Install location</span><input type="text" data-bmp-field="loc" data-key="' + b.key + '" value="' + esc(st.loc) + '" placeholder="e.g., perimeter along Elm Creek" autocomplete="off" /></label>';
        html += '<label class="field"><span>Quantity (' + esc(b.unit) + ')</span><input type="text" data-bmp-field="qty" data-key="' + b.key + '" value="' + esc(st.qty) + '" placeholder="' + esc(b.unit) + '" autocomplete="off" /></label>';
        html += '<label class="field"><span>Inspection criteria</span><textarea data-bmp-field="crit" data-key="' + b.key + '" rows="2">' + esc(st.crit) + "</textarea></label>";
        html += '<label class="field"><span>Notes / installation date</span><input type="text" data-bmp-field="notes" data-key="' + b.key + '" value="' + esc(st.notes) + '" autocomplete="off" /></label>';
        html += "</div></div>";
      });
    });
    host.innerHTML = html;
    updateBmpProgress();
  }

  function updateBmpProgress() {
    var sel = selectedBmps();
    var el = $("bmpProgress"); if (el) el.textContent = "BMPs selected: " + sel.length + " of " + LIB.bmps.length;
    var bar = $("bmpProgressBar"); if (bar) bar.style.width = Math.round((sel.length / LIB.bmps.length) * 100) + "%";
    var item;
    LIB.bmps.forEach(function (b) { });
    Array.prototype.forEach.call(document.querySelectorAll(".bmp-item"), function (it) {
      var k = it.getAttribute("data-key");
      it.classList.toggle("selected", !!state.bmps[k].sel);
    });
  }

  // ---------- render: table rows (hazmat / training / corrective) ----------
  function inputCell(field, value, placeholder, cls) {
    return '<input type="text" data-f="' + field + '" class="' + (cls || "") + '" value="' + esc(value) + '" placeholder="' + esc(placeholder || "") + '" autocomplete="off" />';
  }
  function dateCell(field, value) {
    return '<input type="date" data-f="' + field + '" value="' + esc(value) + '" />';
  }
  function renderHazmat() {
    var body = $("hazmatBody"); if (!body) return;
    if (!state.hazmat.length) { body.innerHTML = '<tr><td colspan="5" class="table-empty">No materials listed yet. Add fuel, concrete, paint, solvents or other stored materials.</td></tr>'; return; }
    body.innerHTML = state.hazmat.map(function (r, i) {
      return '<tr data-idx="' + i + '">' +
        '<td>' + inputCell("material", r.material, "e.g., Diesel fuel") + "</td>" +
        '<td>' + inputCell("location", r.location, "e.g., fuel trailer, north gate") + "</td>" +
        '<td>' + inputCell("container", r.container, "e.g., 500 gal tank") + "</td>" +
        '<td>' + inputCell("containment", r.containment, "e.g., 110% berm, lid closed") + "</td>" +
        '<td class="ico"><button type="button" class="btn-mini" data-del="hazmat" data-idx="' + i + '" aria-label="Remove material">×</button></td></tr>';
    }).join("");
  }
  function renderTraining() {
    var body = $("trainingBody"); if (!body) return;
    if (!state.training.length) { body.innerHTML = '<tr><td colspan="5" class="table-empty">No personnel listed yet. Add the site superintendent, inspector and BMP maintenance crew.</td></tr>'; return; }
    body.innerHTML = state.training.map(function (r, i) {
      return '<tr data-idx="' + i + '">' +
        '<td>' + inputCell("name", r.name, "Full name") + "</td>" +
        '<td>' + inputCell("role", r.role, "e.g., Site Superintendent") + "</td>" +
        '<td>' + inputCell("resp", r.resp, "e.g., weekly inspections, BMP repairs") + "</td>" +
        '<td>' + dateCell("date", r.date) + "</td>" +
        '<td class="ico"><button type="button" class="btn-mini" data-del="training" data-idx="' + i + '" aria-label="Remove person">×</button></td></tr>';
    }).join("");
  }
  function actionStatusBadge(a) {
    if (a.status !== "Closed" && a.due && a.due < isoOf(new Date())) return ' <span class="badge fail">overdue</span>';
    return "";
  }
  function renderCorrective() {
    var body = $("correctiveBody"); if (!body) return;
    if (!state.corrective.length) { body.innerHTML = '<tr><td colspan="9" class="table-empty">No corrective actions logged yet.</td></tr>'; return; }
    body.innerHTML = state.corrective.map(function (a, i) {
      var opts = ["Open", "In progress", "Closed"].map(function (s) { return '<option' + (a.status === s ? " selected" : "") + ">" + s + "</option>"; }).join("");
      return '<tr data-idx="' + i + '">' +
        '<td><input type="date" data-f="date" value="' + esc(a.date) + '" /></td>' +
        '<td>' + inputCell("issue", a.issue, "Deficiency found") + "</td>" +
        '<td>' + inputCell("bmp", a.bmp, "BMP / location") + "</td>" +
        '<td>' + inputCell("action", a.action, "Repair / replacement") + "</td>" +
        '<td>' + inputCell("owner", a.owner, "Responsible person") + "</td>" +
        '<td><input type="date" data-f="due" value="' + esc(a.due) + '" />' + actionStatusBadge(a) + "</td>" +
        '<td><input type="date" data-f="completed" value="' + esc(a.completed) + '" /></td>' +
        '<td><select data-f="status">' + opts + "</select></td>" +
        '<td class="ico"><button type="button" class="btn-mini" data-del="corrective" data-idx="' + i + '" aria-label="Remove action">×</button></td></tr>';
    }).join("");
  }

  // ---------- render: inspections ----------
  function typeLabel(key) {
    for (var i = 0; i < LIB.inspectionTypes.length; i++) if (LIB.inspectionTypes[i].key === key) return LIB.inspectionTypes[i].label;
    return key || "";
  }
  function typeShort(key) {
    var m = { routine7: "Routine 7-day", routine14: "Routine 14-day", post_storm: "Post-storm", pre_storm: "Pre-storm / pre-QPE", during_storm: "During storm / QPE", post_qpe: "Post-QPE", additional: "Additional", final: "Final stabilization" };
    return m[key] || typeLabel(key);
  }
  function resultCounts(ins) {
    var c = { pass: 0, fail: 0, na: 0, unset: 0 };
    selectedBmps().forEach(function (b) {
      var it = ins.items[b.key] || {};
      if (it.status === "pass") c.pass++; else if (it.status === "fail") c.fail++; else if (it.status === "na") c.na++; else c.unset++;
    });
    LIB.generalItems.forEach(function (g) {
      var it = ins.general[g.key] || {};
      if (it.status === "pass") c.pass++; else if (it.status === "fail") c.fail++; else if (it.status === "na") c.na++; else c.unset++;
    });
    return c;
  }
  function renderInspectHistory() {
    var host = $("inspectHistory"); if (!host) return;
    if (!state.inspections.length) { host.innerHTML = '<div class="small muted">No inspections yet.</div>'; return; }
    var sorted = state.inspections.slice().sort(function (a, b) { return (b.date || "").localeCompare(a.date || "") || (b.createdAt || "").localeCompare(a.createdAt || ""); });
    host.innerHTML = sorted.map(function (ins) {
      var c = resultCounts(ins);
      var badge = c.fail ? '<span class="badge fail">' + c.fail + " fail</span>" : (c.unset ? '<span class="badge">draft</span>' : '<span class="badge pass">pass</span>');
      return '<button type="button" class="history-item' + (ins.id === state.currentInspectionId ? " active" : "") + '" data-open-id="' + ins.id + '">' +
        '<span class="hi-top"><span>' + esc(ins.date ? fmtDateShort(ins.date) : "(no date)") + "</span>" + badge + "</span>" +
        '<span class="hi-sub">' + esc(typeShort(ins.type)) + (ins.name ? " · " + esc(ins.name) : "") + "</span></button>";
    }).join("");
    var note = $("nextDueNote"); if (note) {
      var latest = sorted.filter(function (x) { return parseISO(x.date); })[0];
      if (latest) {
        note.innerHTML = "<strong>Last inspection:</strong> " + esc(fmtDateShort(latest.date)) + "<br><strong>Weekly reference:</strong> next by " + esc(fmtDateShort(isoAddDays(latest.date, 7))) + " (7 calendar days). Storm-event triggers and state intervals vary — check the permit card in step 1.";
      } else {
        note.innerHTML = "Log the first inspection. Weekly (7-day) and post-storm (0.25 in EPA / 0.5 in many states) triggers are summarized in the permit card in step 1.";
      }
    }
  }

  function renderInspectionForm() {
    var ins = curIns(); ensureItemMaps(ins);
    // select options (once)
    var ts = $("insp-type");
    if (ts && !ts.options.length) ts.innerHTML = LIB.inspectionTypes.map(function (t) { return '<option value="' + t.key + '">' + esc(t.label) + "</option>"; }).join("");
    var ws = $("insp-weather");
    if (ws && !ws.options.length) ws.innerHTML = '<option value="">— select —</option>' + LIB.weatherOptions.map(function (w) { return "<option>" + esc(w) + "</option>"; }).join("");
    INSP_MAP.forEach(function (pair) {
      var el = $(pair[0]); if (!el) return;
      var v = ins[pair[1]] == null ? "" : ins[pair[1]];
      if (el.value !== v) el.value = v;
    });
    var tt = $("inspTitle"); if (tt) tt.textContent = "Inspection report — " + (ins.date ? fmtDateShort(ins.date) : "new") + " · " + typeShort(ins.type);
    var sn = $("inspSavedNote"); if (sn) sn.textContent = ins.createdAt ? "Saved in this browser." : "";
    renderInspBmpList(ins);
    renderGeneralList(ins);
    renderInspActions(ins);
    renderPhotos(ins);
    renderSummary(ins);
    renderInspectHistory();
  }

  function segHtml(name, current) {
    function opt(v, label, cls) {
      return '<label class="' + (current === v ? cls : "") + '"><input type="radio" name="' + name + '" value="' + v + '"' + (current === v ? " checked" : "") + " />" + label + "</label>";
    }
    return '<span class="seg" data-seg="' + name + '">' + opt("pass", "Pass", "sel-pass") + opt("fail", "Fail", "sel-fail") + opt("na", "N/A", "sel-na") + "</span>";
  }

  function renderInspBmpList(ins) {
    var host = $("inspBmpList"); if (!host) return;
    var sel = selectedBmps();
    var hint = $("inspBmpHint");
    if (hint) hint.textContent = sel.length ? ("Inspecting " + sel.length + " BMP" + (sel.length === 1 ? "" : "s") + " selected in the SWPPP tab. Location comes from the BMP checklist.") : "No BMPs selected in the SWPPP tab yet — select BMPs in step 1 and they will appear here.";
    if (!sel.length) { host.innerHTML = '<div class="small muted">No BMPs selected.</div>'; return; }
    host.innerHTML = sel.map(function (b) {
      var it = ins.items[b.key] || { status: "", note: "" };
      var loc = state.bmps[b.key].loc;
      return '<div class="insp-item" data-insp-key="' + b.key + '">' +
        '<div class="insp-item-head"><strong>' + esc(b.name) + '</strong><span class="loc">' + (loc ? esc(loc) : "location not set") + "</span></div>" +
        '<div class="insp-row">' + segHtml("bmp-" + b.key, it.status) +
        '<input type="text" class="insp-note" data-insp-note="bmp" data-key="' + b.key + '" value="' + esc(it.note) + '" placeholder="Observations / corrective action" autocomplete="off" /></div>' +
        "</div>";
    }).join("");
  }

  function renderGeneralList(ins) {
    var host = $("inspGeneralList"); if (!host) return;
    host.innerHTML = LIB.generalItems.map(function (g) {
      var it = ins.general[g.key] || { status: "", note: "" };
      return '<div class="insp-item insp-row-wrap" data-insp-key="' + g.key + '">' +
        '<div class="insp-item-head"><strong>' + esc(g.label) + "</strong></div>" +
        '<div class="insp-row">' + segHtml("gen-" + g.key, it.status) +
        '<input type="text" class="insp-note" data-insp-note="gen" data-key="' + g.key + '" value="' + esc(it.note) + '" placeholder="Observation" autocomplete="off" /></div>' +
        "</div>";
    }).join("");
  }

  function renderInspActions(ins) {
    var body = $("inspActionsBody"); if (!body) return;
    if (!ins.actions.length) { body.innerHTML = '<tr><td colspan="7" class="table-empty">No corrective actions for this inspection. Add one for each Fail result.</td></tr>'; return; }
    body.innerHTML = ins.actions.map(function (a, i) {
      var opts = ["Open", "In progress", "Closed"].map(function (s) { return '<option' + (a.status === s ? " selected" : "") + ">" + s + "</option>"; }).join("");
      return '<tr data-idx="' + i + '">' +
        '<td>' + inputCell("issue", a.issue, "Issue / deficiency") + "</td>" +
        '<td>' + inputCell("action", a.action, "Corrective action") + "</td>" +
        '<td>' + inputCell("owner", a.owner, "Responsible") + "</td>" +
        '<td><input type="date" data-f="due" value="' + esc(a.due) + '" />' + actionStatusBadge(a) + "</td>" +
        '<td><input type="date" data-f="completed" value="' + esc(a.completed) + '" /></td>' +
        '<td><select data-f="status">' + opts + "</select></td>" +
        '<td class="ico"><button type="button" class="btn-mini" data-del="inspAction" data-idx="' + i + '" aria-label="Remove action">×</button></td></tr>';
    }).join("");
  }

  function renderPhotos(ins) {
    var host = $("photoList"); if (!host) return;
    var cnt = $("photoCount"); if (cnt) cnt.textContent = ins.photos.length + (ins.photos.length === 1 ? " photo" : " photos");
    if (!ins.photos.length) { host.innerHTML = ""; return; }
    host.innerHTML = ins.photos.map(function (p, i) {
      return '<div class="photo-card" data-photo-id="' + p.id + '">' +
        '<img src="' + p.data + '" alt="Site photo ' + (i + 1) + '" />' +
        '<div class="photo-meta">' +
        '<input type="text" data-photo-cap="' + p.id + '" value="' + esc(p.caption) + '" placeholder="Caption (e.g., inlet protection at DI-3)" autocomplete="off" />' +
        '<div class="photo-actions"><span>' + (p.w ? p.w + "×" + p.h : "") + "</span><button type=\"button\" class=\"btn-mini\" data-photo-del=\"" + p.id + '">Remove</button></div>' +
        "</div></div>";
    }).join("");
  }

  function renderSummary(ins) {
    var box = $("inspSummary"); if (!box) return;
    var c = resultCounts(ins);
    var cls = c.fail ? "note-box warn" : "note-box";
    var msg;
    if (c.unset) msg = '<strong>Checklist:</strong> Pass ' + c.pass + " · Fail " + c.fail + " · N/A " + c.na + " · not recorded " + c.unset + ". Complete the Pass/Fail/N/A results before exporting.";
    else if (c.fail) msg = '<strong>Checklist:</strong> Pass ' + c.pass + " · Fail " + c.fail + " · N/A " + c.na + ". Record a corrective action with a due date for every Fail.";
    else msg = '<strong>Checklist:</strong> Pass ' + c.pass + " · Fail " + c.fail + " · N/A " + c.na + ". No deficiencies recorded on this inspection.";
    box.className = cls;
    box.innerHTML = msg;
  }

  // ---------- completeness ----------
  function updateCompleteness() {
    var s = state.site;
    var checklist = [
      { ok: !!s.project, label: "Project name" },
      { ok: !!s.address, label: "Site address" },
      { ok: num(s.disturbed) !== null, label: "Disturbed area" },
      { ok: !!s.opName, label: "Operator / owner name" },
      { ok: !!s.permitType, label: "Permit type" },
      { ok: selectedBmps().length > 0, label: "At least one BMP selected" },
      { ok: selectedBmps().some(function (b) { return !!state.bmps[b.key].loc; }), label: "BMP install location" },
      { ok: !!String(state.spill.procedures || "").trim(), label: "Spill response procedures" },
      { ok: state.training.length > 0, label: "Training & delegation personnel" },
      { ok: !!String(state.delegation || "").trim(), label: "Delegation statement" }
    ];
    var have = checklist.filter(function (c) { return c.ok; }).length;
    var el = $("swpppProgress"); if (el) el.textContent = "Draft fields complete: " + have + " of " + checklist.length;
    var bar = $("swpppProgressBar"); if (bar) bar.style.width = Math.round((have / checklist.length) * 100) + "%";

    var warns = [], goods = [];
    checklist.forEach(function (c) { if (!c.ok) warns.push(c.label + " is missing."); });
    var d = num(s.disturbed);
    if (d !== null && d < 1) warns.push("Disturbed area is under 1 acre — coverage may still apply if the site is part of a common plan of development or sale of 1 acre or more.");
    var noLoc = selectedBmps().filter(function (b) { return !state.bmps[b.key].loc; });
    if (selectedBmps().length && noLoc.length) warns.push(noLoc.length + " selected BMP(s) have no install location yet.");
    if (s.start && s.end && s.end < s.start) warns.push("Estimated completion date is before the construction start date.");
    var overdue = state.corrective.filter(function (a) { return a.status !== "Closed" && a.due && a.due < isoOf(new Date()); });
    if (overdue.length) warns.push(overdue.length + " corrective action(s) are past their due date and not closed.");
    if (!state.inspections.length) warns.push("No inspection logged yet.");
    var box = $("swpppWarnings"); if (!box) return;
    if (!warns.length) {
      box.innerHTML = '<div class="note-box good"><strong>Draft looks complete.</strong> Have a qualified person (for example a QSD/QSP where your permit requires one) review it before submitting.</div>';
    } else {
      box.innerHTML = '<div class="note-box warn"><strong>Before you export:</strong><ul><li>' + warns.map(esc).join("</li><li>") + "</li></ul></div>";
    }
  }

  // ---------- BMP selection events ----------
  function onBmpCheck(key, checked) {
    state.bmps[key].sel = checked;
    updateBmpProgress();
    var ins = curIns();
    if (checked && !ins.items[key]) ins.items[key] = { status: "", note: "" };
    if ($("panel-inspect") && !$("panel-inspect").hidden) { renderInspBmpList(ins); renderSummary(ins); }
    updateCompleteness();
    renderInspectHistory();
    saveSoon();
  }

  // ---------- photos ----------
  function resizeImage(dataUrl) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () {
        var maxDim = 1200;
        var scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        var cw = Math.max(1, Math.round(img.width * scale)), ch = Math.max(1, Math.round(img.height * scale));
        var c = document.createElement("canvas"); c.width = cw; c.height = ch;
        var ctx = c.getContext("2d");
        ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, cw, ch);
        ctx.drawImage(img, 0, 0, cw, ch);
        resolve({ dataUrl: c.toDataURL("image/jpeg", 0.8), w: cw, h: ch });
      };
      img.onerror = function () { reject(new Error("image decode failed")); };
      img.src = dataUrl;
    });
  }
  function handlePhotoFiles(files) {
    var ins = curIns();
    var list = Array.prototype.slice.call(files || []);
    if (!list.length) return;
    list.forEach(function (file) {
      if (!/^image\//.test(file.type || "")) return;
      var reader = new FileReader();
      reader.onload = function () {
        resizeImage(String(reader.result)).then(function (res) {
          ins.photos.push({ id: uid("ph"), name: file.name || "photo.jpg", caption: "", data: res.dataUrl, w: res.w, h: res.h });
          renderPhotos(ins); saveSoon();
        }).catch(function () { toast("Could not read " + (file.name || "that image") + "."); });
      };
      reader.readAsDataURL(file);
    });
  }

  // ---------- JSON ----------
  function dateSlug() { var d = new Date(); return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()); }
  function saveBlob(blob, filename) {
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(a.href); }, 800);
  }
  function exportJson() {
    var data = { app: APP_NAME, version: 1, savedAt: new Date().toISOString(), disclaimer: DISCLAIMER, state: state };
    saveBlob(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }), "stormorbit-" + dateSlug() + ".json");
    toast("JSON backup saved (browser download).");
  }
  function loadJsonText(text) {
    var obj;
    try { obj = JSON.parse(text); } catch (e) { toast("That file is not valid JSON."); return false; }
    if (!obj || obj.app !== APP_NAME || !obj.state) { toast("That is not a StormOrbit JSON backup."); return false; }
    state = normalizeState(obj.state);
    renderAll();
    saveNow();
    toast("Loaded StormOrbit backup (" + state.inspections.length + " inspection" + (state.inspections.length === 1 ? "" : "s") + ").");
    return true;
  }
  function handleJsonFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () { loadJsonText(String(reader.result)); };
    reader.readAsText(file);
  }

  // ---------- sample data ----------
  function loadSample() {
    var today = isoOf(new Date());
    var s = defaultState();
    s.site = {
      project: "Elm Creek Business Park — Phase 2", type: "Commercial / retail", permitType: "tx",
      address: "4400 Elm Creek Blvd", city: "Dallas", state: "TX", zip: "75201", county: "Dallas",
      area: "18.4", disturbed: "9.5", lat: "32.7767", lng: "-96.7970", start: isoAddDays(today, -21), end: isoAddDays(today, 120),
      watershed: "Trinity River basin", receiving: "Unnamed tributary to Elm Creek",
      opName: "Elm Creek Development LLC", opContact: "Jordan Reyes", opPhone: "(214) 555-0142", opEmail: "jreyes@example.com", opAddress: "1200 Commerce St, Dallas, TX 75202",
      coName: "Northgate Construction Co.", coContact: "Marcus Hill", coPhone: "(214) 555-0188", coContact2: "mhill@example.com",
      permitNumber: "TXR150000 / NOI 884213", noiDate: isoAddDays(today, -30), swpppDate: isoAddDays(today, -25), swpppVersion: "Rev. 1",
      preparerName: "Alex Morgan", preparerTitle: "Environmental Coordinator", preparerQual: "Qualified person — TCEQ CGP training",
      rainAnnual: "36.0", rainSeason: "May–September", rainTemp: "40–95 °F"
    };
    ["silt_fence", "inlet_protection", "stabilized_entrance", "sediment_basin", "concrete_washout"].forEach(function (k) {
      s.bmps[k].sel = true;
    });
    s.bmps.silt_fence.loc = "Downslope perimeter along Elm Creek";
    s.bmps.silt_fence.qty = "640";
    s.bmps.inlet_protection.loc = "DI-1, DI-2 at Elm Creek Blvd entrance";
    s.bmps.inlet_protection.qty = "2";
    s.bmps.stabilized_entrance.loc = "Main entrance, Elm Creek Blvd";
    s.bmps.stabilized_entrance.qty = "1";
    s.bmps.sediment_basin.loc = "Southwest corner, outfall SW-1";
    s.bmps.sediment_basin.qty = "1";
    s.bmps.concrete_washout.loc = "Near lot 4, north of stockpile";
    s.bmps.concrete_washout.qty = "1";
    s.hazmat = [
      { material: "Diesel fuel", location: "Fuel trailer, north gate", container: "500 gal tank", containment: "110% berm, lid closed" },
      { material: "Portland cement (bagged)", location: "Covered storage, lot 4", container: "40 bags on pallets", containment: "Covered, on pallets" }
    ];
    s.spill.kit = "Site trailer and near fuel trailer";
    s.spill.emergency = "911; Site Superintendent (214) 555-0188";
    s.spill.agency = "TCEQ spill reporting; National Response Center 1-800-424-8802";
    s.spill.notes = "Report any release that may reach waters of the U.S.; restock kit after use.";
    s.training = [
      { name: "Marcus Hill", role: "Site Superintendent", resp: "Day-to-day SWP3 implementation; BMP maintenance", date: isoAddDays(today, -20) },
      { name: "Alex Morgan", role: "Environmental Coordinator", resp: "Inspections and records; NOT filing", date: isoAddDays(today, -20) },
      { name: "Lena Ortiz", role: "Foreman", resp: "BMP installation and sediment removal", date: isoAddDays(today, -18) }
    ];
    s.corrective = [
      { id: uid("act"), date: isoAddDays(today, -7), issue: "Silt fence sagging along west perimeter", bmp: "Silt Fence — station 2+40", action: "Re-stake and re-set fabric", owner: "Lena Ortiz", due: isoAddDays(today, 0), completed: "", status: "Open", dueTouched: false }
    ];
    var ins = normalizeInspection({
      id: uid("insp"), date: isoAddDays(today, -2), time: "09:30", type: "routine14", weather: "Overcast",
      name: "Alex Morgan", title: "Environmental Coordinator", qual: "TCEQ CGP training",
      rain: "0.60", rain24: "0.60", rainTotal: "2.15", area: "9.5", discharge: "Yes",
      dischargeNotes: "Clear; no sheen; flows through inlet protection at DI-1",
      stage: "Mass grading lots 1–6; utilities installed"
    });
    ["silt_fence", "inlet_protection", "stabilized_entrance", "sediment_basin", "concrete_washout"].forEach(function (k) { ins.items[k] = { status: "pass", note: "" }; });
    ins.items.silt_fence.status = "fail";
    ins.items.silt_fence.note = "Fabric sagging between stakes at station 2+40; re-stake within 7 days.";
    ins.items.inlet_protection.note = "Sock intact; sediment at 20% of capacity.";
    ins.items.concrete_washout.note = "Liner intact; washout at 30%.";
    LIB.generalItems.forEach(function (g) { ins.general[g.key] = { status: "pass", note: "" }; });
    ins.general.g_access.note = "Street swept; no tracking.";
    ins.notes = "Perimeter controls intact except west silt fence; inlet sock cleaned.";
    s.inspections = [ins];
    s.currentInspectionId = ins.id;
    state = s;
    renderAll();
    saveNow();
    toast("Sample site loaded — edit anything you like.");
  }

  // ---------- PDF helpers ----------
  function winAnsiSafe(str) {
    var s = String(str == null ? "" : str);
    var out = "";
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      var code = ch.charCodeAt(0);
      if (code === 9) { out += " "; continue; }
      if (code === 10) { out += "\n"; continue; }
      if (code >= 32 && code <= 126) { out += ch; continue; }
      if (ch === "–" || ch === "—" || ch === "−") { out += "-"; continue; }
      if (ch === "‘" || ch === "’") { out += "'"; continue; }
      if (ch === "“" || ch === "”") { out += '"'; continue; }
      if (ch === "•") { out += "*"; continue; }
      if (ch === "·") { out += "·"; continue; }
      if (ch === "…") { out += "..."; continue; }
      if (ch === "≥") { out += ">="; continue; }
      if (ch === "≤") { out += "<="; continue; }
      if (ch === "×") { out += "x"; continue; }
      if (ch === "°") { out += " deg"; continue; }
      if (ch === "²") { out += "2"; continue; }
      if (ch === "³") { out += "3"; continue; }
      if (ch === "→") { out += "->"; continue; }
      if (ch === "±") { out += "+/-"; continue; }
      if (code >= 160 && code <= 255) { out += ch; continue; }
      out += "";
    }
    return out;
  }

  function Flow(doc, fonts) {
    this.doc = doc; this.fonts = fonts;
    this.marginX = 54; this.top = 792 - 50; this.bottom = 116; this.width = 612 - 108;
    this.page = null; this.y = 0; this.pages = [];
    this.headerLine = null;
    this.newPage();
  }
  Flow.prototype.newPage = function () {
    this.page = this.doc.addPage([612, 792]);
    this.pages.push(this.page);
    this.y = this.top;
    if (this.headerLine) {
      this.page.drawText(winAnsiSafe(this.headerLine), { x: this.marginX, y: 792 - 34, size: 7.4, font: this.fonts.regular, color: PDFLib.rgb(0.42, 0.48, 0.56) });
    }
  };
  Flow.prototype.ensure = function (h) { if (this.y - h < this.bottom) this.newPage(); };
  Flow.prototype.wrap = function (text, size, font, maxW) {
    var paragraphs = winAnsiSafe(text).split("\n");
    var lines = [];
    var width = maxW || this.width;
    for (var p = 0; p < paragraphs.length; p++) {
      var words = paragraphs[p].split(/\s+/).filter(function (w) { return w.length; });
      if (!words.length) { lines.push(""); continue; }
      var line = "";
      for (var i = 0; i < words.length; i++) {
        var test = line ? line + " " + words[i] : words[i];
        if (font.widthOfTextAtSize(test, size) <= width) { line = test; }
        else {
          if (line) lines.push(line);
          var w = words[i];
          while (font.widthOfTextAtSize(w, size) > width) {
            var cut = w.length;
            while (cut > 1 && font.widthOfTextAtSize(w.slice(0, cut), size) > width) cut--;
            lines.push(w.slice(0, cut));
            w = w.slice(cut);
          }
          line = w;
        }
      }
      if (line) lines.push(line);
    }
    return lines;
  };
  Flow.prototype.para = function (text, opts) {
    opts = opts || {};
    var size = opts.size || 9.8;
    var font = opts.bold ? this.fonts.bold : this.fonts.regular;
    var lh = opts.lineHeight || Math.round(size * 1.42 * 10) / 10;
    var indent = opts.indent || 0;
    var maxW = this.width - indent;
    var lines = this.wrap(text, size, font, maxW);
    var color = opts.color || PDFLib.rgb(0.09, 0.12, 0.17);
    for (var i = 0; i < lines.length; i++) {
      this.ensure(lh);
      if (lines[i] !== "") this.page.drawText(lines[i], { x: this.marginX + indent, y: this.y - size, size: size, font: font, color: color });
      this.y -= lh;
    }
    if (opts.spaceAfter) this.y -= opts.spaceAfter;
  };
  Flow.prototype.rule = function (gapBefore, gapAfter) {
    this.ensure((gapBefore || 0) + (gapAfter || 0) + 6);
    this.y -= (gapBefore || 0);
    this.page.drawLine({ start: { x: this.marginX, y: this.y }, end: { x: 612 - this.marginX, y: this.y }, thickness: 0.7, color: PDFLib.rgb(0.6, 0.66, 0.74) });
    this.y -= (gapAfter || 0);
  };
  Flow.prototype.sectionTitle = function (text) {
    this.ensure(34);
    this.y -= 8;
    this.para(text.toUpperCase(), { size: 11, bold: true, color: PDFLib.rgb(0.04, 0.34, 0.42) });
    this.y -= 2;
    this.page.drawLine({ start: { x: this.marginX, y: this.y }, end: { x: 612 - this.marginX, y: this.y }, thickness: 1, color: PDFLib.rgb(0.13, 0.6, 0.7) });
    this.y -= 10;
  };
  Flow.prototype.kv = function (label, value) {
    var v = (value == null || String(value).trim() === "") ? "—" : String(value);
    this.para(label + ": " + v, { size: 9.4, spaceAfter: 1.5 });
  };

  /* Simple multi-column table. cells: array of strings. widths: points sum <= 504 */
  Flow.prototype.table = function (header, rows, widths, opts) {
    opts = opts || {};
    var self = this;
    var size = opts.size || 8.4;
    var lh = size * 1.35;
    var padX = 4, padY = 4;

    function drawRow(cells, isHeader, rowIndex) {
      var font = isHeader ? self.fonts.bold : self.fonts.regular;
      var wrapped = cells.map(function (c, i) { return self.wrap(String(c == null ? "" : c), size, font, widths[i] - padX * 2); });
      var maxLines = 1;
      wrapped.forEach(function (ls) { maxLines = Math.max(maxLines, ls.length); });
      var rowH = maxLines * lh + padY * 2;
      self.ensure(rowH);
      var topY = self.y;
      if (isHeader) {
        self.page.drawRectangle({ x: self.marginX, y: topY - rowH, width: widths.reduce(function (a, b) { return a + b; }, 0), height: rowH, color: PDFLib.rgb(0.91, 0.95, 0.97) });
      }
      var x = self.marginX;
      for (var i = 0; i < cells.length; i++) {
        var lines = wrapped[i];
        var col = isHeader ? PDFLib.rgb(0.12, 0.2, 0.28) : PDFLib.rgb(0.1, 0.13, 0.18);
        if (opts.cellColor && !isHeader && opts.cellColor[rowIndex] && opts.cellColor[rowIndex][i]) col = opts.cellColor[rowIndex][i];
        for (var l = 0; l < lines.length; l++) {
          if (lines[l] !== "") self.page.drawText(lines[l], { x: x + padX, y: topY - padY - size - l * lh + 1, size: size, font: font, color: col });
        }
        x += widths[i];
      }
      // grid lines
      self.page.drawRectangle({ x: self.marginX, y: topY - rowH, width: widths.reduce(function (a, b) { return a + b; }, 0), height: rowH, borderColor: PDFLib.rgb(0.72, 0.78, 0.84), borderWidth: 0.5 });
      var xl = self.marginX;
      for (var c = 0; c < widths.length - 1; c++) {
        xl += widths[c];
        self.page.drawLine({ start: { x: xl, y: topY }, end: { x: xl, y: topY - rowH }, thickness: 0.5, color: PDFLib.rgb(0.8, 0.85, 0.9) });
      }
      self.y = topY - rowH;
    }

    if (header) { this.ensure(76); drawRow(header, true, -1); }
    for (var r = 0; r < rows.length; r++) drawRow(rows[r], false, r);
    if (!rows.length) {
      this.para(opts.emptyText || "(none recorded)", { size: 8.6, color: PDFLib.rgb(0.42, 0.48, 0.56), spaceAfter: 4 });
    }
    this.y -= 8;
  };

  /* Footer with the full disclaimer on every page. */
  function drawFooters(flow, shortTitle) {
    var total = flow.pages.length;
    var regular = flow.fonts.regular;
    for (var p = 0; p < total; p++) {
      var page = flow.pages[p];
      page.drawLine({ start: { x: 54, y: 98 }, end: { x: 558, y: 98 }, thickness: 0.5, color: PDFLib.rgb(0.72, 0.76, 0.82) });
      var discLines = flow.wrap(DISCLAIMER, 6.8, regular);
      var fy = 88;
      for (var dl = 0; dl < Math.min(discLines.length, 3); dl++) {
        page.drawText(discLines[dl], { x: 54, y: fy, size: 6.8, font: regular, color: PDFLib.rgb(0.45, 0.5, 0.58) });
        fy -= 8.2;
      }
      page.drawText(winAnsiSafe("StormOrbit | " + shortTitle + " | Page " + (p + 1) + " of " + total), { x: 54, y: 46, size: 7, font: regular, color: PDFLib.rgb(0.45, 0.5, 0.58) });
    }
  }

  function sigBlock(flow, rows, useBrand) {
    // rows: array of [leftLabel, rightLabel] or single string lines
    var brand = useBrand ? activeBrand() : null;
    rows.forEach(function (row, idx) {
      flow.ensure(48);
      flow.y -= 26;
      if (idx === 0 && brand && brand.signName) {
        var st = brand.signName + (brand.signTitle ? ", " + brand.signTitle : "");
        flow.page.drawText(winAnsiSafe(st), { x: flow.marginX + 4, y: flow.y + 3, size: 8.4, font: flow.fonts.regular, color: PDFLib.rgb(0.1, 0.16, 0.24) });
      }
      flow.page.drawLine({ start: { x: flow.marginX, y: flow.y }, end: { x: flow.marginX + 250, y: flow.y }, thickness: 0.8, color: PDFLib.rgb(0.2, 0.26, 0.34) });
      flow.page.drawLine({ start: { x: flow.marginX + 290, y: flow.y }, end: { x: flow.marginX + 420, y: flow.y }, thickness: 0.8, color: PDFLib.rgb(0.2, 0.26, 0.34) });
      flow.y -= 11;
      flow.page.drawText(winAnsiSafe(row[0]), { x: flow.marginX, y: flow.y - 6, size: 7.6, font: flow.fonts.regular, color: PDFLib.rgb(0.3, 0.36, 0.45) });
      flow.page.drawText(winAnsiSafe(row[1] || "Date"), { x: flow.marginX + 290, y: flow.y - 6, size: 7.6, font: flow.fonts.regular, color: PDFLib.rgb(0.3, 0.36, 0.45) });
      flow.y -= 16;
    });
  }

  function baseDoc(title, subject) {
    return window.PDFLib.PDFDocument.create().then(function (doc) {
      doc.setTitle(title);
      doc.setAuthor("StormOrbit");
      doc.setSubject(subject || "DRAFT — not engineering advice or permit certification");
      doc.setProducer("StormOrbit (pdf-lib)");
      doc.setCreator("StormOrbit — 100% browser-local");
      return doc;
    });
  }

  function siteAddressLine() {
    var s = state.site;
    var parts = [];
    if (s.address) parts.push(s.address);
    if (s.city || s.state || s.zip) parts.push([s.city, s.state, s.zip].filter(Boolean).join(", ").replace(", " + (s.zip || "\u0000"), " " + (s.zip || "")).trim());
    if (s.county) parts.push(s.county + " County");
    return parts.join(" · ");
  }

  // ---------- SWPPP PDF ----------
  async function buildSwpppPdf() {
    var PDFLib = window.PDFLib;
    var s = state.site;
    var permit = LIB.permits[s.permitType] || LIB.permits.epa2022;
    var doc = await baseDoc("SWPPP (DRAFT) — " + (s.project || "StormOrbit"), "DRAFT SWPPP — not engineering advice");
    var regular = await doc.embedFont(PDFLib.StandardFonts.Helvetica);
    var bold = await doc.embedFont(PDFLib.StandardFonts.HelveticaBold);
    var flow = new Flow(doc, { regular: regular, bold: bold });
    flow.headerLine = "SWPPP (DRAFT) — " + (s.project || "") + " — " + permit.short;
    await applyProLogo(flow);

    // Cover block
    flow.para("STORMWATER POLLUTION PREVENTION PLAN (SWPPP)", { size: 18, bold: true, color: PDFLib.rgb(0.05, 0.1, 0.16) });
    flow.para("DRAFT — prepared for review by a qualified person", { size: 11, bold: true, color: PDFLib.rgb(0.04, 0.34, 0.42), spaceAfter: 8 });
    flow.rule(0, 8);
    flow.kv("Project", s.project);
    flow.kv("Site address", siteAddressLine());
    flow.kv("Permit type", permit.name);
    flow.kv("Permit tracking / NOI No.", s.permitNumber);
    flow.kv("SWPPP date / version", [s.swpppDate ? fmtDateLong(s.swpppDate) : "", s.swpppVersion].filter(Boolean).join(" · "));
    flow.kv("Operator", s.opName);
    flow.kv("Prepared by", [s.preparerName, s.preparerTitle, s.preparerQual].filter(Boolean).join(" · "));
    flow.kv("Generated", fmtDateLong(isoOf(new Date())) + " (StormOrbit)");
    flow.y -= 6;
    flow.para(DISCLAIMER, { size: 8.2, color: PDFLib.rgb(0.5, 0.2, 0.07), spaceAfter: 4 });
    flow.newPage();

    // 1 Project & site information
    flow.sectionTitle("1. Project & Site Information");
    flow.kv("Project name", s.project);
    flow.kv("Project type", s.type);
    flow.kv("Site address", siteAddressLine());
    flow.kv("Latitude / longitude", [s.lat, s.lng].filter(Boolean).join(", "));
    flow.kv("Total site area (acres)", s.area);
    flow.kv("Disturbed area (acres)", s.disturbed);
    flow.kv("Construction start", s.start ? fmtDateLong(s.start) : "");
    flow.kv("Estimated completion", s.end ? fmtDateLong(s.end) : "");
    flow.y -= 4;
    flow.para("Operator / owner: " + (s.opName || "—"), { size: 9.4, bold: true });
    flow.kv("Operator contact", [s.opContact, s.opPhone, s.opEmail].filter(Boolean).join(" · "));
    flow.kv("Operator mailing address", s.opAddress);
    flow.kv("General contractor", [s.coName, s.coContact, s.coPhone, s.coContact2].filter(Boolean).join(" · "));
    flow.kv("SWPPP preparer", [s.preparerName, s.preparerTitle].filter(Boolean).join(", "));
    flow.kv("Qualifications", s.preparerQual);
    flow.kv("NOI submitted / permit No.", [s.noiDate ? fmtDateLong(s.noiDate) : "", s.permitNumber].filter(Boolean).join(" · "));

    // 2 Site description
    flow.sectionTitle("2. Site Description, Receiving Waters & Rainfall");
    flow.kv("Watershed", s.watershed);
    flow.kv("Receiving water(s)", s.receiving);
    flow.kv("Average annual rainfall (in/yr)", s.rainAnnual);
    flow.kv("Wet / rainy season", s.rainSeason);
    flow.kv("Expected temperature range", s.rainTemp);
    var narrative = "Construction will disturb approximately " + (s.disturbed || "[__]") + " acres of the " + (s.area || "[__]") + "-acre site" +
      (s.type ? " (" + s.type + ")" : "") + ". Stormwater from disturbed areas will be managed by the stormwater controls listed in Section 4. " +
      (s.watershed ? "The site is within the " + s.watershed + " watershed and " : "") +
      (s.receiving ? "stormwater discharges toward " + s.receiving + ". " : "stormwater discharges toward [describe receiving water]. ") +
      "Areas of the site that are disturbed and not actively worked will be stabilized as described in Section 8.";
    flow.para(narrative, { size: 9.4, spaceAfter: 4 });

    // 3 Permit coverage & eligibility
    flow.sectionTitle("3. Permit Coverage & Eligibility Summary");
    flow.kv("Permit type", permit.name);
    flow.kv("Jurisdiction", permit.jurisdiction);
    flow.kv("Citation", permit.citation);
    flow.kv("Coverage threshold", permit.threshold);
    var d = num(s.disturbed);
    var elig = d === null ? "Disturbed area not entered — confirm coverage threshold for this site."
      : (d >= 1 ? (d + " acres disturbed: 1 acre or more — NPDES construction stormwater permit coverage is generally required. Confirm NOI/coverage with the permitting authority.")
        : (d + " acres disturbed: under 1 acre — coverage is still generally required if part of a common plan of development or sale of 1 acre or more."));
    flow.kv("Eligibility evaluation", elig);
    flow.para("Inspection schedule (reference):", { size: 9, bold: true });
    permit.inspection.forEach(function (line) { flow.para("- " + line, { size: 9, indent: 8, spaceAfter: 1.5 }); });
    flow.kv("Personnel", permit.personnel);
    flow.kv("Corrective actions", permit.corrective);
    flow.kv("Stabilization", permit.stabilization);
    flow.kv("Records", permit.records);
    flow.kv("Note", permit.note);
    flow.para("Reference summary verified " + LIB.verified + ". Plain-language summary only — verify against your applicable federal EPA CGP or state NPDES general permit.", { size: 7.8, color: PDFLib.rgb(0.42, 0.48, 0.56), spaceAfter: 4 });

    // 4 BMP plan
    flow.sectionTitle("4. BMP Plan (Erosion, Sediment & Pollution Prevention Controls)");
    var sel = selectedBmps();
    if (!sel.length) {
      flow.para("No BMPs selected. Return to the StormOrbit BMP library, select the stormwater controls for this site, and re-export.", { size: 9.4 });
    } else {
      flow.para("Selected controls: " + sel.length + " (from the StormOrbit BMP library).", { size: 9, color: PDFLib.rgb(0.3, 0.36, 0.45), spaceAfter: 4 });
      LIB.bmpCategories.forEach(function (cat) {
        var items = sel.filter(function (b) { return b.cat === cat.id; });
        if (!items.length) return;
        flow.ensure(26);
        flow.para(cat.name, { size: 9.6, bold: true, color: PDFLib.rgb(0.1, 0.2, 0.3) });
        items.forEach(function (b) {
          var st = state.bmps[b.key];
          flow.ensure(46);
          flow.para(b.name + (st.qty ? " — " + st.qty + " " + b.unit : ""), { size: 9.8, bold: true, color: PDFLib.rgb(0.05, 0.1, 0.16) });
          flow.kv("Install location", st.loc);
          if (st.notes) flow.kv("Notes", st.notes);
          flow.kv("Inspection criteria", st.crit);
          flow.y -= 4;
        });
      });
    }

    // 5 Spill prevention
    flow.sectionTitle("5. Spill Prevention & Response");
    flow.para("Stored materials and secondary containment", { size: 9.4, bold: true, spaceAfter: 3 });
    flow.table(["Material", "Storage location", "Container / quantity", "Secondary containment"],
      state.hazmat.map(function (r) { return [r.material, r.location, r.container, r.containment]; }),
      [110, 130, 110, 154], { emptyText: "(no stored materials listed)" });
    flow.kv("Spill kit location(s)", state.spill.kit);
    flow.kv("Emergency contact", state.spill.emergency);
    flow.kv("Reporting agency / hotline", state.spill.agency);
    flow.kv("Notes", state.spill.notes);
    flow.para("Spill response procedures", { size: 9.4, bold: true, spaceAfter: 2 });
    flow.para(state.spill.procedures || "—", { size: 9.2, spaceAfter: 4 });

    // 6 Training & delegation
    flow.sectionTitle("6. Training & Delegation");
    flow.table(["Name", "Role / title", "Responsibility", "Training date"],
      state.training.map(function (r) { return [r.name, r.role, r.resp, r.date ? fmtDateShort(r.date) : ""]; }),
      [100, 110, 200, 94], { emptyText: "(no personnel listed)" });
    flow.para("Delegation statement", { size: 9.4, bold: true, spaceAfter: 2 });
    flow.para(state.delegation || "—", { size: 9.2, spaceAfter: 4 });

    // 7 Corrective action log
    flow.sectionTitle("7. Corrective Action Log");
    flow.table(["Identified", "Issue / deficiency", "BMP / location", "Corrective action", "Responsible", "Due", "Status"],
      state.corrective.map(function (a) {
        return [a.date ? fmtDateShort(a.date) : "", a.issue, a.bmp, a.action, a.owner, a.due ? fmtDateShort(a.due) : "", (a.status || "Open") + (a.completed ? " " + fmtDateShort(a.completed) : "")];
      }),
      [56, 108, 80, 120, 52, 50, 38], { size: 7.6, emptyText: "(no corrective actions logged)" });

    // 8 Schedule
    flow.sectionTitle("8. Inspection, Maintenance & Recordkeeping Schedule");
    flow.para("Under " + permit.short + ":", { size: 9.4, bold: true });
    permit.inspection.forEach(function (line) { flow.para("- " + line, { size: 9, indent: 8, spaceAfter: 1.5 }); });
    flow.kv("Corrective actions", permit.corrective);
    flow.kv("Stabilization", permit.stabilization);
    flow.kv("Recordkeeping", permit.records);
    flow.para("Each inspection is recorded on the StormOrbit inspection report and kept with this SWPPP. Maintain rain gauge or representative weather-station records, inspection reports, corrective actions and SWPPP revisions on site.", { size: 9.2, spaceAfter: 4 });

    // 9 Certification
    flow.sectionTitle("9. Certification & Signature (DRAFT)");
    flow.para("Draft certification for review — verify the exact certification language required by your permit before signing.", { size: 8.6, color: PDFLib.rgb(0.42, 0.48, 0.56) });
    flow.para("SWPPP Preparer: " + (s.preparerName || "____________________") + (s.preparerTitle ? ", " + s.preparerTitle : ""), { size: 9.4 });
    sigBlock(flow, [["SWPPP preparer signature", "Date"]], true);
    flow.para("Operator: " + (s.opName || "____________________"), { size: 9.4 });
    sigBlock(flow, [["Operator signature", "Date"]]);
    flow.y -= 4;
    flow.para(DISCLAIMER, { size: 8, color: PDFLib.rgb(0.5, 0.2, 0.07) });

    drawFooters(flow, "SWPPP draft");
    return doc.save();
  }

  // ---------- Inspection PDF ----------
  async function embedPhoto(doc, photo) {
    var b64 = photo.data.split(",")[1] || "";
    var bin = atob(b64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    var img;
    if (photo.data.indexOf("data:image/png") === 0) img = await doc.embedPng(bytes);
    else img = await doc.embedJpg(bytes);
    return img;
  }

  async function buildInspectionPdf(ins) {
    var PDFLib = window.PDFLib;
    var s = state.site;
    var permit = LIB.permits[s.permitType] || LIB.permits.epa2022;
    var doc = await baseDoc("Inspection Report (DRAFT) — " + (s.project || "StormOrbit") + " — " + (ins.date || ""), "DRAFT stormwater inspection report");
    var regular = await doc.embedFont(PDFLib.StandardFonts.Helvetica);
    var bold = await doc.embedFont(PDFLib.StandardFonts.HelveticaBold);
    var flow = new Flow(doc, { regular: regular, bold: bold });
    flow.headerLine = "Stormwater inspection report (DRAFT) — " + (s.project || "") + " — " + (ins.date || "");
    await applyProLogo(flow);

    flow.para("CONSTRUCTION SITE STORMWATER INSPECTION REPORT", { size: 15.5, bold: true, color: PDFLib.rgb(0.05, 0.1, 0.16) });
    flow.para("DRAFT — " + permit.short + " — " + typeLabel(ins.type), { size: 10, bold: true, color: PDFLib.rgb(0.04, 0.34, 0.42), spaceAfter: 6 });
    flow.rule(0, 6);
    flow.kv("Project", s.project);
    flow.kv("Site address", siteAddressLine());
    flow.kv("Operator", s.opName);
    flow.kv("Permit / tracking No.", permit.short + (s.permitNumber ? " · " + s.permitNumber : ""));
    flow.kv("Receiving water(s)", s.receiving);

    flow.sectionTitle("Inspection Details");
    flow.kv("Inspection date", ins.date ? fmtDateLong(ins.date) : "—");
    flow.kv("Time", fmt12(ins.time));
    flow.kv("Inspection type", typeLabel(ins.type));
    flow.kv("Weather at inspection", ins.weather);
    flow.kv("Inspector", [ins.name, ins.title, ins.qual].filter(Boolean).join(" · "));
    flow.kv("Rainfall since last inspection (in)", ins.rain);
    flow.kv("Rainfall in last 24 hours (in)", ins.rain24);
    flow.kv("Total rainfall to date (in)", ins.rainTotal);
    flow.kv("Area exposed / disturbed (acres)", ins.area);
    flow.kv("Discharge observed", ins.discharge || "—");
    flow.kv("Discharge observation / visual quality", ins.dischargeNotes);
    flow.kv("Stage of construction / work since last inspection", ins.stage);
    flow.kv("Compliance statement", ins.compliance);
    flow.kv("Summary / notes", ins.notes);

    var c = resultCounts(ins);
    flow.y -= 2;
    flow.para("BMP results: Pass " + c.pass + " · Fail " + c.fail + " · N/A " + c.na + (c.unset ? " · not recorded " + c.unset : "") +
      (c.fail ? " — corrective action required." : " — no deficiencies recorded."), { size: 9.4, bold: true, spaceAfter: 4 });

    flow.sectionTitle("BMP Inspection Checklist");
    var bmpRows = [], bmpColors = [];
    selectedBmps().forEach(function (b) {
      var it = ins.items[b.key] || { status: "", note: "" };
      var res = it.status === "pass" ? "Pass" : (it.status === "fail" ? "Fail" : (it.status === "na" ? "N/A" : "Not recorded"));
      var loc = state.bmps[b.key].loc;
      bmpRows.push([b.name + (loc ? " — " + loc : ""), res, it.note || "—"]);
      bmpColors.push([null, res === "Fail" ? PDFLib.rgb(0.72, 0.12, 0.12) : (res === "Pass" ? PDFLib.rgb(0.05, 0.42, 0.25) : PDFLib.rgb(0.3, 0.36, 0.45)), null]);
    });
    flow.table(["BMP / install location", "Result", "Observations & corrective action"], bmpRows, [196, 52, 256], { emptyText: "(no BMPs selected in the SWPPP)", cellColor: bmpColors });

    flow.sectionTitle("General Site Conditions");
    var genRows = [], genColors = [];
    LIB.generalItems.forEach(function (g) {
      var it = ins.general[g.key] || { status: "", note: "" };
      var res = it.status === "pass" ? "Pass" : (it.status === "fail" ? "Fail" : (it.status === "na" ? "N/A" : "Not recorded"));
      genRows.push([g.label, res, it.note || "—"]);
      genColors.push([null, res === "Fail" ? PDFLib.rgb(0.72, 0.12, 0.12) : (res === "Pass" ? PDFLib.rgb(0.05, 0.42, 0.25) : PDFLib.rgb(0.3, 0.36, 0.45)), null]);
    });
    flow.table(["Item", "Result", "Observations"], genRows, [236, 52, 216], { cellColor: genColors });

    flow.sectionTitle("Corrective Actions");
    flow.table(["Issue / deficiency", "Corrective action", "Responsible", "Due date", "Status / completed"],
      ins.actions.map(function (a) {
        return [a.issue, a.action, a.owner, a.due ? fmtDateShort(a.due) : "", (a.status || "Open") + (a.completed ? " · " + fmtDateShort(a.completed) : "")];
      }),
      [128, 150, 70, 60, 96], { emptyText: "(no corrective actions identified in this inspection)" });
    flow.para("Corrective actions default to 7 calendar days from identification. Under the EPA 2022 CGP, routine maintenance must be completed by the close of the next business day and significant repairs within 7 calendar days of discovery; other permits set their own deadlines (verify).", { size: 7.8, color: PDFLib.rgb(0.42, 0.48, 0.56), spaceAfter: 4 });

    // Photographs
    flow.sectionTitle("Site Photographs");
    if (!ins.photos.length) {
      flow.para("No photographs attached to this inspection.", { size: 9.2, color: PDFLib.rgb(0.42, 0.48, 0.56) });
    } else {
      var maxW = 236, maxH = 168, gap = 16, colX = [54, 54 + maxW + gap];
      for (var i = 0; i < ins.photos.length; i += 2) {
        var pair = ins.photos.slice(i, i + 2);
        var imgs = [];
        for (var j = 0; j < pair.length; j++) {
          try { imgs.push({ img: await embedPhoto(doc, pair[j]), p: pair[j] }); }
          catch (e) { imgs.push({ img: null, p: pair[j] }); }
        }
        var capLinesAll = imgs.map(function (o) {
          var cap = "Photo " + (i + imgs.indexOf(o) + 1) + (o.p.caption ? " — " + o.p.caption : "");
          if (ins.date) cap += " (" + fmtDateShort(ins.date) + ")";
          return flow.wrap(cap, 8, regular, maxW);
        });
        var rowH = 0;
        imgs.forEach(function (o, k) {
          if (o.img) {
            var sc = Math.min(maxW / o.img.width, maxH / o.img.height);
            o.dw = o.img.width * sc; o.dh = o.img.height * sc;
          } else { o.dw = maxW; o.dh = 40; }
          var hh = o.dh + capLinesAll[k].length * 10 + 14;
          rowH = Math.max(rowH, hh);
        });
        flow.ensure(rowH);
        var top = flow.y;
        imgs.forEach(function (o, k) {
          var x = colX[k];
          if (o.img) flow.page.drawImage(o.img, { x: x, y: top - o.dh, width: o.dw, height: o.dh });
          else flow.para("[image could not be embedded]", { size: 8 });
          var ty = top - Math.max(o.dh, 40) - 10;
          capLinesAll[k].forEach(function (ln) {
            flow.page.drawText(ln, { x: x, y: ty, size: 8, font: regular, color: PDFLib.rgb(0.2, 0.26, 0.34) });
            ty -= 10;
          });
        });
        flow.y = top - rowH;
      }
    }

    flow.sectionTitle("Certification & Signatures");
    flow.para((ins.compliance === "No incidents of non-compliance observed" ? "[X] " : "[  ] ") + "No incidents of non-compliance observed — the site is in compliance with the SWPPP and the applicable permit for the items inspected.", { size: 8.8 });
    flow.para((ins.compliance !== "No incidents of non-compliance observed" ? "[X] " : "[  ] ") + "Incidents of non-compliance observed — described in the notes and corrective actions above.", { size: 8.8, spaceAfter: 4 });
    flow.para("Inspected by: " + (ins.name || "____________________"), { size: 9.4 });
    sigBlock(flow, [["Inspector signature", "Date"]], true);
    flow.para("Reviewed by (Operator / responsible authority)", { size: 9.4 });
    sigBlock(flow, [["Reviewer signature", "Date"]]);
    flow.para(DISCLAIMER, { size: 8, color: PDFLib.rgb(0.5, 0.2, 0.07) });

    drawFooters(flow, "inspection report draft");
    return doc.save();
  }

  // ---------- export actions ----------
  async function downloadSwpppPdf() {
    var btn = $("btnSwpppPdf");
    try {
      if (btn) btn.disabled = true;
      var bytes = await buildSwpppPdf();
      var name = "SWPPP-DRAFT-" + slug(state.site.project || "site") + ".pdf";
      saveBlob(new Blob([bytes], { type: "application/pdf" }), name);
      track("pdf_export", { kind: "swppp", pro: isPro() });
      toast("SWPPP draft PDF exported — re-export as often as you need, no watermark.");
    } catch (e) {
      console.error(e);
      toast("Could not build the SWPPP PDF: " + (e && e.message ? e.message : e));
    } finally { if (btn) btn.disabled = false; }
  }
  async function downloadInspectionPdf() {
    var btn = $("btnInspectPdf");
    try {
      var ins = curIns();
      if (!ins.date) { toast("Enter the inspection date first."); var dEl = $("insp-date"); if (dEl) dEl.focus(); return; }
      if (btn) btn.disabled = true;
      var bytes = await buildInspectionPdf(ins);
      var name = "Inspection-DRAFT-" + (ins.date || "undated") + "-" + slug(state.site.project || "site") + ".pdf";
      saveBlob(new Blob([bytes], { type: "application/pdf" }), name);
      track("pdf_export", { kind: "inspection", pro: isPro() });
      toast("Inspection PDF exported (with " + ins.photos.length + " photo" + (ins.photos.length === 1 ? "" : "s") + ").");
    } catch (e) {
      console.error(e);
      toast("Could not build the inspection PDF: " + (e && e.message ? e.message : e));
    } finally { if (btn) btn.disabled = false; }
  }
  function slug(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "site"; }

  // ---------- inspection operations ----------
  function newInspection() {
    var prev = curIns();
    var today = isoOf(new Date());
    var ins = normalizeInspection({
      id: uid("insp"), date: today, time: "", type: "routine7", weather: "",
      name: prev ? prev.name : "", title: prev ? prev.title : "", qual: prev ? prev.qual : "",
      area: state.site.disturbed || "", compliance: "No incidents of non-compliance observed"
    });
    selectedBmps().forEach(function (b) { ins.items[b.key] = { status: "", note: "" }; });
    LIB.generalItems.forEach(function (g) { ins.general[g.key] = { status: "", note: "" }; });
    state.inspections.push(ins);
    state.currentInspectionId = ins.id;
    renderInspectionForm();
    updateCompleteness();
    saveSoon();
  }
  function deleteInspection() {
    if (state.inspections.length <= 1) { toast("Keep at least one inspection — clear all data from the Pro tab to reset."); return; }
    var idx = -1;
    state.inspections.forEach(function (x, i) { if (x.id === state.currentInspectionId) idx = i; });
    if (idx < 0) return;
    var removed = state.inspections.splice(idx, 1)[0];
    state.currentInspectionId = state.inspections[Math.max(0, idx - 1)].id;
    renderInspectionForm();
    updateCompleteness();
    saveSoon();
    toast("Deleted inspection " + (removed.date || ""));
  }
  function pushActionsToLog() {
    var ins = curIns();
    var added = 0;
    ins.actions.forEach(function (a) {
      if (!a.issue && !a.action) return;
      state.corrective.push(normalizeAction({
        date: ins.date || isoOf(new Date()), issue: a.issue, bmp: a.action ? "" : "", action: a.action, owner: a.owner,
        due: a.due || isoAddDays(ins.date || isoOf(new Date()), 7), completed: a.completed, status: a.status || "Open", dueTouched: true
      }));
      added++;
    });
    if (!added) { toast("No corrective actions to add from this inspection."); return; }
    renderCorrective();
    updateCompleteness();
    saveSoon();
    toast("Added " + added + " corrective action(s) to the SWPPP corrective log.");
  }

  // ---------- events ----------
  function bindEvents() {
    // tabs
    Array.prototype.forEach.call(document.querySelectorAll(".tab"), function (t) {
      t.addEventListener("click", function () { switchTab(t.getAttribute("data-tab")); });
    });

    // site / spill / delegation inputs
    SITE_MAP.forEach(function (pair) {
      var el = $(pair[0]); if (!el) return;
      var handler = function () {
        state.site[pair[1]] = el.value;
        if (pair[1] === "disturbed") renderEligibility();
        if (pair[1] === "permitType") renderPermitCard();
        updateCompleteness();
        saveSoon();
      };
      el.addEventListener("input", handler);
      el.addEventListener("change", handler);
    });
    SPILL_MAP.forEach(function (pair) {
      var el = $(pair[0]); if (!el) return;
      var handler = function () { state.spill[pair[1]] = el.value; updateCompleteness(); saveSoon(); };
      el.addEventListener("input", handler);
      el.addEventListener("change", handler);
    });
    var dtext = $("delegation-text");
    if (dtext) dtext.addEventListener("input", function () { state.delegation = dtext.value; updateCompleteness(); saveSoon(); });

    // BMP library (delegated)
    var bmpList = $("bmpList");
    if (bmpList) {
      bmpList.addEventListener("change", function (e) {
        var t = e.target;
        if (t && t.getAttribute && t.getAttribute("data-bmp-check")) onBmpCheck(t.getAttribute("data-bmp-check"), t.checked);
      });
      bmpList.addEventListener("input", function (e) {
        var t = e.target;
        if (!t || !t.getAttribute) return;
        var f = t.getAttribute("data-bmp-field"); if (!f) return;
        var k = t.getAttribute("data-key");
        if (!state.bmps[k]) return;
        state.bmps[k][f] = t.value;
        updateCompleteness();
        saveSoon();
      });
    }
    var starter = $("btnBmpStarter");
    if (starter) starter.addEventListener("click", function () {
      ["silt_fence", "inlet_protection", "stabilized_entrance", "sediment_basin", "concrete_washout"].forEach(function (k) {
        state.bmps[k].sel = true;
      });
      renderBmps();
      renderSiteFields();
      saveSoon(); updateCompleteness(); renderInspectHistory();
    });
    var bmpClear = $("btnBmpClear");
    if (bmpClear) bmpClear.addEventListener("click", function () {
      LIB.bmps.forEach(function (b) { state.bmps[b.key].sel = false; });
      renderBmps(); saveSoon(); updateCompleteness();
    });

    // hazmat
    var btnHaz = $("btnAddHazmat");
    if (btnHaz) btnHaz.addEventListener("click", function () {
      state.hazmat.push({ material: "", location: "", container: "", containment: "" });
      renderHazmat(); updateCompleteness(); saveSoon();
    });

    // training
    var btnTr = $("btnAddTraining");
    if (btnTr) btnTr.addEventListener("click", function () {
      state.training.push({ name: "", role: "", resp: "", date: "" });
      renderTraining(); updateCompleteness(); saveSoon();
    });

    // corrective
    var btnCorr = $("btnAddCorrective");
    if (btnCorr) btnCorr.addEventListener("click", function () {
      var today = isoOf(new Date());
      state.corrective.push(normalizeAction({ date: today, due: isoAddDays(today, 7), status: "Open" }));
      renderCorrective(); updateCompleteness(); saveSoon();
    });
  }

  // delegated table events for hazmat / training / corrective
  function bindRowEvents(tbodyId, listKey, opts) {
    var body = $(tbodyId); if (!body) return;
    body.addEventListener("input", function (e) {
      var t = e.target; if (!t || t.tagName !== "INPUT" && t.tagName !== "SELECT" && t.tagName !== "TEXTAREA") return;
      var f = t.getAttribute("data-f"); if (!f) return;
      var tr = t.closest("tr"); if (!tr) return;
      var idx = Number(tr.getAttribute("data-idx"));
      var row = state[listKey][idx]; if (!row) return;
      if (opts && opts.map && opts.map[f]) { row[opts.map[f]] = t.value; }
      else row[f] = t.value;
      if (f === "date" && listKey === "corrective" && !row.dueTouched) {
        row.due = t.value ? isoAddDays(t.value, 7) : "";
        var dueEl = tr.querySelector('[data-f="due"]');
        if (dueEl) dueEl.value = row.due;
      }
      if (f === "due" && listKey === "corrective") { row.dueTouched = true; }
      updateCompleteness();
      saveSoon();
    });
    body.addEventListener("change", function (e) {
      var t = e.target;
      if (t && t.tagName === "SELECT") {
        var tr = t.closest("tr"); var idx = Number(tr.getAttribute("data-idx"));
        if (state[listKey][idx] && t.value === "Closed" && !state[listKey][idx].completed) {
          state[listKey][idx].completed = isoOf(new Date());
          renderCorrectiveSoon();
        }
        saveSoon();
      }
    });
    body.addEventListener("click", function (e) {
      var t = e.target;
      if (t && t.getAttribute && t.getAttribute("data-del") === listKey) {
        var idx = Number(t.getAttribute("data-idx"));
        state[listKey].splice(idx, 1);
        if (listKey === "hazmat") renderHazmat();
        else if (listKey === "training") renderTraining();
        else renderCorrective();
        updateCompleteness(); saveSoon();
      }
    });
  }
  var rcTimer = null;
  function renderCorrectiveSoon() { clearTimeout(rcTimer); rcTimer = setTimeout(renderCorrective, 0); }

  function bindInspectionEvents() {
    INSP_MAP.forEach(function (pair) {
      var el = $(pair[0]); if (!el) return;
      var handler = function () {
        var ins = curIns();
        ins[pair[1]] = el.value;
        if (pair[1] === "date") {
          var tt = $("inspTitle"); if (tt) tt.textContent = "Inspection report — " + (ins.date ? fmtDateShort(ins.date) : "new") + " · " + typeShort(ins.type);
        }
        if (pair[1] === "type") {
          var tt2 = $("inspTitle"); if (tt2) tt2.textContent = "Inspection report — " + (ins.date ? fmtDateShort(ins.date) : "new") + " · " + typeShort(ins.type);
        }
        renderInspectHistory();
        updateCompleteness();
        saveSoon();
      };
      el.addEventListener("input", handler);
      el.addEventListener("change", handler);
    });

    var bmpHost = $("inspBmpList");
    if (bmpHost) {
      bmpHost.addEventListener("change", function (e) {
        var t = e.target;
        if (!t || t.type !== "radio") return;
        var name = t.name || "";
        if (name.indexOf("bmp-") !== 0) return;
        var key = name.slice(4);
        var ins = curIns(); ensureItemMaps(ins);
        ins.items[key].status = t.value;
        var wrap = t.closest(".insp-item"); if (wrap) Array.prototype.forEach.call(wrap.querySelectorAll(".seg label"), function (l) {
          l.classList.remove("sel-pass", "sel-fail", "sel-na");
          if (l.querySelector("input") && l.querySelector("input").checked) l.classList.add(t.value === "pass" ? "sel-pass" : (t.value === "fail" ? "sel-fail" : "sel-na"));
        });
        renderSummary(ins); renderInspectHistory(); saveSoon();
      });
      bmpHost.addEventListener("input", function (e) {
        var t = e.target;
        if (!t || !t.getAttribute || t.getAttribute("data-insp-note") !== "bmp") return;
        var key = t.getAttribute("data-key");
        var ins = curIns(); ensureItemMaps(ins);
        ins.items[key].note = t.value; saveSoon();
      });
    }
    var genHost = $("inspGeneralList");
    if (genHost) {
      genHost.addEventListener("change", function (e) {
        var t = e.target;
        if (!t || t.type !== "radio") return;
        var name = t.name || "";
        if (name.indexOf("gen-") !== 0) return;
        var key = name.slice(4);
        var ins = curIns(); ensureItemMaps(ins);
        ins.general[key].status = t.value;
        var wrap = t.closest(".insp-item"); if (wrap) Array.prototype.forEach.call(wrap.querySelectorAll(".seg label"), function (l) {
          l.classList.remove("sel-pass", "sel-fail", "sel-na");
          if (l.querySelector("input") && l.querySelector("input").checked) l.classList.add(t.value === "pass" ? "sel-pass" : (t.value === "fail" ? "sel-fail" : "sel-na"));
        });
        renderSummary(ins); renderInspectHistory(); saveSoon();
      });
      genHost.addEventListener("input", function (e) {
        var t = e.target;
        if (!t || !t.getAttribute || t.getAttribute("data-insp-note") !== "gen") return;
        var key = t.getAttribute("data-key");
        var ins = curIns(); ensureItemMaps(ins);
        ins.general[key].note = t.value; saveSoon();
      });
    }

    // actions table
    var actBody = $("inspActionsBody");
    if (actBody) {
      actBody.addEventListener("input", function (e) {
        var t = e.target; if (!t || !t.getAttribute) return;
        var f = t.getAttribute("data-f"); if (!f) return;
        var tr = t.closest("tr"); var idx = Number(tr.getAttribute("data-idx"));
        var ins = curIns(); var a = ins.actions[idx]; if (!a) return;
        a[f] = t.value; saveSoon();
      });
      actBody.addEventListener("change", function (e) {
        var t = e.target;
        if (t && t.tagName === "SELECT") {
          var tr = t.closest("tr"); var idx = Number(tr.getAttribute("data-idx"));
          var ins = curIns(); var a = ins.actions[idx]; if (!a) return;
          a.status = t.value;
          if (t.value === "Closed" && !a.completed) { a.completed = isoOf(new Date()); renderInspActions(ins); }
          saveSoon();
        }
      });
      actBody.addEventListener("click", function (e) {
        var t = e.target;
        if (t && t.getAttribute && t.getAttribute("data-del") === "inspAction") {
          var idx = Number(t.getAttribute("data-idx"));
          curIns().actions.splice(idx, 1);
          renderInspActions(curIns()); saveSoon();
        }
      });
    }
    var btnAddAct = $("btnAddInspAction");
    if (btnAddAct) btnAddAct.addEventListener("click", function () {
      var ins = curIns();
      ins.actions.push(normalizeAction({ due: isoAddDays(ins.date || isoOf(new Date()), 7), status: "Open" }));
      renderInspActions(ins); saveSoon();
    });
    var btnPush = $("btnPushActions");
    if (btnPush) btnPush.addEventListener("click", pushActionsToLog);

    // inspection history open
    var hist = $("inspectHistory");
    if (hist) hist.addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest("[data-open-id]") : null;
      if (!b) return;
      state.currentInspectionId = b.getAttribute("data-open-id");
      renderInspectionForm();
      saveSoon();
      if (window.innerWidth < 1000) { var f = $("inspectFormCard"); if (f) f.scrollIntoView({ behavior: "smooth", block: "start" }); }
    });
    var btnNew = $("btnNewInspection");
    if (btnNew) btnNew.addEventListener("click", newInspection);
    var btnDel = $("btnDeleteInspection");
    if (btnDel) btnDel.addEventListener("click", deleteInspection);
    var btnPdf = $("btnInspectPdf");
    if (btnPdf) btnPdf.addEventListener("click", downloadInspectionPdf);

    // photos
    var pInput = $("photoInput");
    if (pInput) pInput.addEventListener("change", function () {
      handlePhotoFiles(pInput.files);
      pInput.value = "";
    });
    var pList = $("photoList");
    if (pList) {
      pList.addEventListener("input", function (e) {
        var t = e.target; if (!t || !t.getAttribute) return;
        var pid = t.getAttribute("data-photo-cap"); if (!pid) return;
        var ins = curIns();
        ins.photos.forEach(function (p) { if (p.id === pid) p.caption = t.value; });
        saveSoon();
      });
      pList.addEventListener("click", function (e) {
        var t = e.target;
        if (t && t.getAttribute && t.getAttribute("data-photo-del")) {
          var pid = t.getAttribute("data-photo-del");
          var ins = curIns();
          ins.photos = ins.photos.filter(function (p) { return p.id !== pid; });
          renderPhotos(ins); saveSoon();
        }
      });
    }
  }

  function bindTopActions() {
    var b1 = $("btnSwpppPdf"); if (b1) b1.addEventListener("click", downloadSwpppPdf);
    var sj = $("btnSaveJson"), sj2 = $("btnSaveJson2");
    if (sj) sj.addEventListener("click", exportJson);
    if (sj2) sj2.addEventListener("click", exportJson);
    var lj = $("btnLoadJson"), lj2 = $("btnLoadJson2");
    var fi = $("fileLoadJson");
    if (lj && fi) lj.addEventListener("click", function () { fi.click(); });
    if (lj2 && fi) lj2.addEventListener("click", function () { fi.click(); });
    if (fi) fi.addEventListener("change", function () { handleJsonFile(fi.files && fi.files[0]); fi.value = ""; });

    var sample = $("btnLoadSample"); if (sample) sample.addEventListener("click", loadSample);

    var at = $("autosaveToggle");
    if (at) at.addEventListener("change", function () {
      state.autosave = at.checked;
      if (state.autosave) { saveNow(); } else { setAutosaveLabel("Autosave: off"); }
      toast(state.autosave ? "Autosave on — data stays in this browser." : "Autosave off — remember to Save JSON.");
    });

    var clr = $("btnClearAll");
    if (clr) clr.addEventListener("click", function () {
      if (!clearArmed) {
        clearArmed = true;
        clr.textContent = "Click again to confirm — erase everything";
        setTimeout(function () { clearArmed = false; var c = $("btnClearAll"); if (c) c.textContent = "Clear all data"; }, 4000);
        return;
      }
      clearArmed = false;
      clr.textContent = "Clear all data";
      try { localStorage.removeItem(STORAGE_KEY); } catch (e) { }
      state = defaultState();
      var ins = normalizeInspection({ id: uid("insp"), date: isoOf(new Date()) });
      state.inspections = [ins]; state.currentInspectionId = ins.id;
      renderAll(); saveNow();
      toast("All data cleared from this browser.");
    });
  }

  // ---------- Pro: site library, logo & signature block, inspection ZIP ----------
  var PRO_LIMIT = 1;
  function isPro() { return !!(window.StormPro && window.StormPro.isActive()); }
  function track(name, params) {
    try { if (typeof window.rltTrack === "function") window.rltTrack(name, params || {}); } catch (e) { }
  }
  function gate(feature, message) {
    track("pro_gate_click", { feature: feature });
    toast(message || "This is a Pro feature. Activate a license to use it.");
    if (window.StormPro) window.StormPro.openModal();
  }
  function proReadStore(key, fallback) {
    try { var raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; } catch (e) { return fallback; }
  }
  function proWriteStore(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
  }
  function proBrand() {
    var b = proReadStore(PRO_BRAND_KEY, null);
    if (!b || typeof b !== "object") return { logo: "", signName: "", signTitle: "" };
    return { logo: typeof b.logo === "string" ? b.logo : "", signName: String(b.signName || ""), signTitle: String(b.signTitle || "") };
  }
  function activeBrand() { return isPro() ? proBrand() : { logo: "", signName: "", signTitle: "" }; }
  async function embedBrandImage(doc, dataUrl) {
    if (!dataUrl) return null;
    var m = /^data:image\/(png|jpe?g);base64,(.+)$/i.exec(dataUrl);
    if (!m) return null;
    try {
      var bin = atob(m[2]);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return m[1].toLowerCase() === "png" ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
    } catch (e) { return null; }
  }
  async function applyProLogo(flow) {
    var brand = activeBrand();
    if (!brand.logo) return;
    try {
      var img = await embedBrandImage(flow.doc, brand.logo);
      if (!img) return;
      var sc = Math.min(96 / (img.width || 200), 22 / (img.height || 60));
      var w = (img.width || 200) * sc, h = (img.height || 60) * sc;
      flow.page.drawImage(img, { x: 612 - 54 - w, y: 792 - 30 - h, width: w, height: h });
    } catch (e) { /* the logo must never break the PDF */ }
  }

  /* local ZIP writer (Store / Deflate-raw via CompressionStream) */
  var CRC_TABLE = null;
  function crcTable() {
    if (CRC_TABLE) return CRC_TABLE;
    var table = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      table[n] = c >>> 0;
    }
    CRC_TABLE = table;
    return table;
  }
  function crc32(bytes) {
    var table = crcTable();
    var crc = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) crc = (crc >>> 8) ^ table[(crc ^ bytes[i]) & 0xFF];
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }
  function dosDateTime(d) {
    var time = ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | ((Math.floor(d.getSeconds() / 2)) & 31);
    var date = (((d.getFullYear() - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31);
    return { time: time, date: date };
  }
  async function deflateRaw(bytes) {
    if (typeof CompressionStream === "undefined" || typeof Response === "undefined") return null;
    try {
      var stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"));
      return new Uint8Array(await new Response(stream).arrayBuffer());
    } catch (e) { return null; }
  }
  async function buildZip(entries) {
    var encoder = new TextEncoder();
    var stamp = dosDateTime(new Date());
    var parts = [], central = [], offset = 0;
    for (var i = 0; i < entries.length; i++) {
      var nameBytes = encoder.encode(entries[i].name);
      var raw = entries[i].data instanceof Uint8Array ? entries[i].data : new Uint8Array(entries[i].data);
      var crc = crc32(raw);
      var method = 0, payload = raw;
      if (raw.length > 512) {
        var deflated = await deflateRaw(raw);
        if (deflated && deflated.length < raw.length) { method = 8; payload = deflated; }
      }
      var local = new Uint8Array(30 + nameBytes.length);
      var lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, method, true); lv.setUint16(10, stamp.time, true); lv.setUint16(12, stamp.date, true);
      lv.setUint32(14, crc, true); lv.setUint32(18, payload.length, true); lv.setUint32(22, raw.length, true);
      lv.setUint16(26, nameBytes.length, true); lv.setUint16(28, 0, true);
      local.set(nameBytes, 30);
      parts.push(local, payload);
      var cd = new Uint8Array(46 + nameBytes.length);
      var cv = new DataView(cd.buffer);
      cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, method, true); cv.setUint16(12, stamp.time, true); cv.setUint16(14, stamp.date, true);
      cv.setUint32(16, crc, true); cv.setUint32(20, payload.length, true); cv.setUint32(24, raw.length, true);
      cv.setUint16(28, nameBytes.length, true); cv.setUint16(30, 0, true); cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true); cv.setUint16(36, 0, true); cv.setUint32(38, 0, true); cv.setUint32(42, offset, true);
      cd.set(nameBytes, 46);
      central.push(cd);
      offset += local.length + payload.length;
    }
    var centralSize = 0;
    for (var j = 0; j < central.length; j++) centralSize += central[j].length;
    var eocd = new Uint8Array(22);
    var ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(4, 0, true); ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true); ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true); ev.setUint32(16, offset, true); ev.setUint16(20, 0, true);
    var total = offset + centralSize + eocd.length;
    var out = new Uint8Array(total), pos = 0;
    for (var a = 0; a < parts.length; a++) { out.set(parts[a], pos); pos += parts[a].length; }
    for (var b = 0; b < central.length; b++) { out.set(central[b], pos); pos += central[b].length; }
    out.set(eocd, pos);
    return out;
  }

  function proSitesAll() {
    var a = proReadStore(PRO_SITES_KEY, []);
    return Array.isArray(a) ? a : [];
  }
  function fmtSavedAt(iso) {
    try { var d = new Date(iso); return d.toLocaleDateString() + " " + d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); } catch (e) { return iso || ""; }
  }
  function proRefreshSites() {
    var listEl = $("proSiteList"), emptyEl = $("proSiteEmpty"), hintEl = $("proLibraryHint");
    if (!listEl) return;
    var list = proSitesAll();
    list.sort(function (a, b) { return String(b.savedAt || "").localeCompare(String(a.savedAt || "")); });
    if (hintEl) hintEl.textContent = isPro() ? "Pro: unlimited saved sites in this browser." : "Free saves " + PRO_LIMIT + " site slot. Pro unlocks unlimited sites.";
    if (emptyEl) emptyEl.hidden = list.length > 0;
    listEl.innerHTML = list.map(function (rec) {
      var proj = rec.state && rec.state.site ? rec.state.site.project : "";
      var nIns = rec.state && Array.isArray(rec.state.inspections) ? rec.state.inspections.length : 0;
      return '<div class="pro-item" data-id="' + esc(rec.id) + '"><div><strong>' + esc(rec.name || "Untitled site") + '</strong><br /><span class="small muted">' +
        esc([proj, nIns + " inspection" + (nIns === 1 ? "" : "s"), "saved " + fmtSavedAt(rec.savedAt)].filter(Boolean).join(" · ")) + '</span></div>' +
        '<div class="tool-actions"><button type="button" class="btn-secondary btn-sm" data-pro-load="' + esc(rec.id) + '">Load</button>' +
        '<button type="button" class="btn-ghost btn-sm" data-pro-del="' + esc(rec.id) + '">Delete</button></div></div>';
    }).join("");
    var zc = $("proZipCount");
    if (zc) zc.textContent = state && state.inspections ? (state.inspections.length + " inspection" + (state.inspections.length === 1 ? "" : "s") + " saved on this site.") : "";
  }
  function proSaveSite() {
    var nameEl = $("proSiteName");
    var name = (nameEl && nameEl.value.trim()) || (state.site && (state.site.project || state.site.address)) || ("Site " + new Date().toLocaleDateString());
    var list = proSitesAll();
    if (!isPro() && list.length >= PRO_LIMIT) { gate("site_library", "Free saves 1 site. Activate Pro to keep unlimited sites."); return; }
    var id = "site_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    list.push({ id: id, name: name, savedAt: new Date().toISOString(), state: JSON.parse(JSON.stringify(state)) });
    if (!proWriteStore(PRO_SITES_KEY, list)) { toast("Could not save the site (browser storage may be full — export a JSON backup)."); return; }
    if (nameEl) nameEl.value = "";
    proRefreshSites();
    toast("Site saved to this browser: " + name);
  }
  function proLoadSite(id) {
    var list = proSitesAll();
    var rec = null;
    for (var i = 0; i < list.length; i++) if (list[i].id === id) rec = list[i];
    if (!rec) { toast("That saved site was not found."); return; }
    state = normalizeState(rec.state);
    renderAll();
    if (state.autosave) saveNow();
    proRefreshSites();
    toast("Loaded site: " + (rec.name || "Untitled site"));
  }
  function proDeleteSite(id) {
    var list = proSitesAll().filter(function (x) { return x.id !== id; });
    proWriteStore(PRO_SITES_KEY, list);
    proRefreshSites();
    toast("Saved site deleted from this browser.");
  }
  function proRenderBrand() {
    var b = proBrand();
    var img = $("proLogoPreview");
    if (img) {
      if (b.logo) { img.src = b.logo; img.hidden = false; } else { img.removeAttribute("src"); img.hidden = true; }
    }
    var sn = $("proSignName"), st = $("proSignTitle");
    if (sn) sn.value = b.signName;
    if (st) st.value = b.signTitle;
  }
  function proLogoPicked(file) {
    if (!file) return;
    if (!isPro()) { gate("logo", "The company logo is a Pro feature. Activate a license to use it."); return; }
    if (file.size > 1024 * 1024) { toast("Logo is too large (max 1 MB)."); return; }
    if (!/^image\/(png|jpeg)$/i.test(file.type)) { toast("Upload a PNG or JPG logo."); return; }
    var fr = new FileReader();
    fr.onload = function () {
      var b = proBrand(); b.logo = String(fr.result || "");
      if (!proWriteStore(PRO_BRAND_KEY, b)) { toast("Could not save the logo in this browser."); return; }
      proRenderBrand();
      toast("Logo saved — it will be drawn on the SWPPP and inspection PDFs.");
    };
    fr.readAsDataURL(file);
  }
  function proSaveSignature() {
    if (!isPro()) { gate("signature", "The signature block is a Pro feature. Activate a license to use it."); return; }
    var b = proBrand();
    b.signName = $("proSignName") ? $("proSignName").value.trim() : "";
    b.signTitle = $("proSignTitle") ? $("proSignTitle").value.trim() : "";
    if (!proWriteStore(PRO_BRAND_KEY, b)) { toast("Could not save the signature in this browser."); return; }
    toast("Signature block saved — it will be drawn above the signature line on PDFs.");
  }
  async function proDownloadInspectionZip() {
    if (!isPro()) { gate("inspection_zip", "The annual inspection ZIP is a Pro feature. Activate a license to use it."); return; }
    if (!state.inspections.length) { toast("No inspections saved on this site yet."); return; }
    var btn = $("proInspectionZipBtn");
    var old = btn ? btn.textContent : "";
    if (btn) { btn.disabled = true; btn.textContent = "Building ZIP…"; }
    try {
      var entries = [], manifest = [];
      var enc = new TextEncoder();
      var base = slug(state.site.project || "site");
      for (var i = 0; i < state.inspections.length; i++) {
        var ins = state.inspections[i];
        var bytes = await buildInspectionPdf(ins);
        var name = "StormOrbit-" + base + "-inspection-" + (ins.date || "undated") + "-" + (i + 1) + ".pdf";
        entries.push({ name: name, data: bytes });
        manifest.push({ file: name, date: ins.date || "", type: typeLabel(ins.type), inspector: ins.name || "" });
      }
      entries.push({ name: "manifest.json", data: enc.encode(JSON.stringify({ app: "StormOrbit", project: state.site.project || "", exportedAt: new Date().toISOString(), inspections: manifest }, null, 2)) });
      var zip = await buildZip(entries);
      saveBlob(new Blob([zip], { type: "application/zip" }), "stormorbit-inspections.zip");
      track("pdf_export", { kind: "inspection_zip", pro: true });
      toast("Inspection ZIP downloaded — " + state.inspections.length + " PDF" + (state.inspections.length === 1 ? "" : "s") + " + manifest.");
    } catch (e) {
      console.error(e);
      toast("Could not build the inspection ZIP: " + (e && e.message ? e.message : e));
    } finally { if (btn) { btn.disabled = false; btn.textContent = old; } }
  }
  function proWire() {
    window.__toast = toast;
    var b = $("proSaveSiteBtn"); if (b) b.addEventListener("click", proSaveSite);
    var listEl = $("proSiteList");
    if (listEl) listEl.addEventListener("click", function (e) {
      var t = e.target;
      var load = t && t.closest ? t.closest("[data-pro-load]") : null;
      var del = t && t.closest ? t.closest("[data-pro-del]") : null;
      if (load) proLoadSite(load.getAttribute("data-pro-load"));
      else if (del) proDeleteSite(del.getAttribute("data-pro-del"));
    });
    var lb = $("proLogoBtn"); if (lb) lb.addEventListener("click", function () {
      if (!isPro()) { gate("logo", "The company logo is a Pro feature. Activate a license to use it."); return; }
      $("proLogoInput").click();
    });
    var li = $("proLogoInput"); if (li) li.addEventListener("change", function () { proLogoPicked(li.files && li.files[0]); li.value = ""; });
    var lc = $("proLogoClearBtn"); if (lc) lc.addEventListener("click", function () {
      if (!isPro()) { gate("logo", "The company logo is a Pro feature. Activate a license to use it."); return; }
      var br = proBrand(); br.logo = ""; proWriteStore(PRO_BRAND_KEY, br); proRenderBrand(); toast("Logo removed.");
    });
    var ss = $("proSignSaveBtn"); if (ss) ss.addEventListener("click", proSaveSignature);
    var zb = $("proInspectionZipBtn"); if (zb) zb.addEventListener("click", proDownloadInspectionZip);
    if (window.StormPro) window.StormPro.onChange(function () { proRefreshSites(); proRenderBrand(); });
  }

  // ---------- bootstrap ----------
  function renderAll() {
    renderSiteFields();
    renderEligibility();
    renderPermitCard();
    renderBmps();
    renderHazmat();
    renderTraining();
    renderCorrective();
    ensureItemMaps(curIns());
    renderInspectionForm();
    updateCompleteness();
  }

  function init() {
    var loaded = loadFromStorage();
    if (loaded) { state = loaded; setAutosaveLabel("Autosave: restored"); }
    else {
      state = defaultState();
      var ins = normalizeInspection({ id: uid("insp"), date: isoOf(new Date()) });
      state.inspections = [ins]; state.currentInspectionId = ins.id;
    }
    renderAll();
    bindEvents();
    bindRowEvents("hazmatBody", "hazmat");
    bindRowEvents("trainingBody", "training");
    bindRowEvents("correctiveBody", "corrective");
    bindInspectionEvents();
    bindTopActions();
    proWire();
    proRefreshSites();
    proRenderBrand();
    if (!loaded) updateCompleteness();

    // offline support: cache-first service worker (same origin only)
    if ("serviceWorker" in navigator) {
      window.addEventListener("load", function () {
        try { navigator.serviceWorker.register("sw.js").catch(function () { }); } catch (e) { }
      });
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
