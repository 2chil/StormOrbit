/* StormOrbit — reference library: permit profiles, BMP library, inspection items.
   Summaries are plain-language references only (verified 2026-12-23 against the
   published permit text). Always verify against your applicable federal EPA CGP
   or state NPDES general permit before relying on any requirement. */
(function () {
  "use strict";

  var PERMITS = {
    epa2022: {
      name: "Federal EPA 2022 Construction General Permit (CGP)",
      short: "EPA 2022 CGP",
      jurisdiction: "Federal — EPA-administered states, Tribes and territories (effective Feb 17, 2022 – Feb 17, 2027)",
      citation: "EPA 2022 CGP Parts 1.1, 4.2–4.3, 5.2, 7",
      threshold: "Land disturbance of 1 acre or more, or less than 1 acre if part of a common plan of development or sale that disturbs 1 acre or more (Part 1.1).",
      personnel: "Inspections by qualified personnel; the SWPPP identifies the preparer and the individuals responsible for inspections and maintenance.",
      inspection: [
        "At least once every 7 calendar days; OR once every 14 calendar days and within 24 hours of a storm event that produces 0.25 inches or more of rain within a 24-hour period (Part 4.2).",
        "Discharges to sediment- or nutrient-impaired waters or Tier 2 / 2.5 / 3 antidegradation waters: once every 7 calendar days AND within 24 hours of a 0.25-inch or greater storm event (Part 4.3).",
        "Snowmelt: within 24 hours of a discharge from a storm event producing 3.25 inches or more of snow (Part 4.2.2b)."
      ],
      corrective: "Take reasonable steps immediately. Routine maintenance: by the close of the next business day. New/replacement control or significant repair: within 7 calendar days of discovery (document why if infeasible and record the schedule). Update the SWPPP within 7 calendar days of completing the work (Part 5.2).",
      stabilization: "Begin temporary stabilization where construction has permanently ceased or will be inactive for 14 or more calendar days; where more than 5 acres are disturbed at one time, complete stabilization within 7 calendar days after it is initiated (verify current text).",
      records: "Maintain a rain gauge or representative weather-station data; record rainfall totals on days with 0.25 inches or more; keep inspection records on site with the SWPPP (Parts 4.7, 7).",
      note: "Coverage is requested through EPA's electronic NOI (eNOI); submit a Notice of Termination (NOT) after final stabilization."
    },
    ca2022: {
      name: "California 2022 Construction Stormwater General Permit (Order WQ 2022-0057-DWQ)",
      short: "CA 2022 CGP",
      jurisdiction: "California — State Water Resources Control Board (effective Sept 2, 2022)",
      citation: "Order WQ 2022-0057-DWQ, Attachment D / E §III.C",
      threshold: "Land disturbance of 1 acre or more, or less than 1 acre if part of a larger common plan of development or sale (verify current threshold).",
      personnel: "The SWPPP is prepared by a Qualified SWPPP Developer (QSD); day-to-day implementation by a Qualified SWPPP Practitioner (QSP) or a trained delegate (site-specific training by the QSP). QSD involvement: start of construction, replacement, twice annually, and after a numeric action level exceedance.",
      inspection: [
        "Weekly visual inspections; a pre-, during- or post-Qualifying Precipitation Event (QPE) inspection also satisfies the weekly requirement (Attachment D §III.C.2).",
        "Pre-QPE inspection by the QSP within 72 hours (up to 120 hours with an extended NWS forecast) before a weather pattern forecast to have a 50% or greater chance of 0.5 inches or more in 24 hours (§III.C.3).",
        "During each 24-hour period of a QPE; post-QPE inspection within 96 hours after the end of the QPE if 0.5 inches or more is measured on the site rain gauge (§III.C.4–5).",
        "Obtain and retain the National Weather Service forecast with each inspection; record the inspection type, date/time, weather, stage of construction, areas exposed, BMPs evaluated, discharge quality and photographs (§III.C.7)."
      ],
      corrective: "Implement corrective actions and revise the SWPPP as needed; document deficiencies, required changes and implementation dates in the inspection report (Attachment D §III.C.7.h; Attachment E for linear projects).",
      stabilization: "Stabilize disturbed areas per the risk-level requirements (Attachment D §II); verify current risk-level-specific deadlines.",
      records: "Retain inspection reports, weather forecasts, rain gauge records and monitoring data for the period required by the Order.",
      note: "The 2022 CGP removed the Rain Event Action Plan (REAP) and replaced it with QSD involvement, additional inspections and documented corrective actions."
    },
    tx: {
      name: "Texas TPDES Construction General Permit TXR150000 (TCEQ)",
      short: "TX TXR150000",
      jurisdiction: "Texas — Texas Commission on Environmental Quality (TCEQ)",
      citation: "TXR150000 Part III.F.6, III.F.8",
      threshold: "Soil disturbance of 1 acre or more, or less than 1 acre if part of a larger common plan of development or sale, with a discharge to surface water in the state (verify current text).",
      personnel: "Inspections by personnel knowledgeable of the permit, the construction activities and the SWP3; report signatories per 30 TAC § 305.128.",
      inspection: [
        "At least once every 14 calendar days AND within 24 hours of the end of a storm event of 0.5 inches or greater (Part III.F.8(c)i).",
        "Alternatives: once every 7 calendar days; monthly in final/temporarily stabilized areas, frozen conditions, or arid/semi-arid/drought-stricken areas (with the 24-hour 0.5-inch trigger where applicable); the SWP3 must state the selected schedule (Part III.F.8(c)ii–vi).",
        "The inspection report must be completed within 24 hours after the inspection; SWP3 revisions within 7 calendar days following the inspection (Part III.F.8(f–g))."
      ],
      corrective: "Maintain all controls in effective operating condition; replace or modify failed or inadequate controls as soon as practicable and before the next rain event if feasible — otherwise document why in the SWP3 (Part III.F.6).",
      stabilization: "Follow the permit's final and temporary stabilization requirements; keep stabilized areas inspected at least monthly where eligible (Part III.F.8(c)ii).",
      records: "Retain inspection reports and records as part of the SWP3; reports must include inspection dates, observations, actions taken and any incidents of non-compliance.",
      note: "TCEQ calls the plan the SWP3 (Stormwater Pollution Prevention Plan); coverage is requested through the TCEQ eServices NOI process."
    },
    fl: {
      name: "Florida NPDES Construction Generic Permit (FDEP CGP)",
      short: "FL Generic Permit",
      jurisdiction: "Florida — Department of Environmental Protection (FDEP), effective Feb 2015 (verify current version)",
      citation: "FDEP Construction Generic Permit Parts 1, 6, 7",
      threshold: "Disturbance of 1 acre or more, or less than 1 acre if part of a common plan of development or sale, discharging to surface waters of the state or to an MS4 (Part 1.1).",
      personnel: "Inspections by a qualified inspector designated by the responsible authority; report signed by the qualified inspector and the responsible authority (Part 6).",
      inspection: [
        "At least once every 7 calendar days AND within 24 hours of the end of a storm event of 0.5 inches or greater, even if it rains on a weekend or holiday (Part 6.1).",
        "Inspect discharges, BMPs in the SWPPP, material storage areas, site entrances/exits for off-site sediment tracking and all disturbed areas/discharge points (Part 6.2).",
        "The inspection report includes scope, inspector name(s) and qualifications, date(s), rainfall data, major observations, corrective actions since the last inspection, incidents of non-compliance and signatures (Part 6.3)."
      ],
      corrective: "Corrective actions must be done in a timely manner, but no later than 7 calendar days following the inspection or identification of the issue; revise the SWPPP and modify controls within the same 7 calendar days (Part 6.4).",
      stabilization: "Inspection frequency may be reduced to monthly after temporary stabilization; once final stabilization is achieved, submit a Notice of Termination within 14 calendar days (Parts 6.5, 7.1).",
      records: "Retain inspection reports as part of the SWPPP; reports must certify compliance where no incidents of non-compliance are identified (Part 6.3.7).",
      note: "Coverage via FDEP NOI (Form 62-621.300(4)(b)); large sites (5 acres or more) and small sites (1–4.99 acres) have different fees (verify current fee schedule)."
    },
    other: {
      name: "Other state NPDES construction general permit",
      short: "State NPDES permit",
      jurisdiction: "State-administered NPDES program (or a state-issued construction stormwater permit)",
      citation: "Your state general permit",
      threshold: "Most state permits start at 1 acre of disturbance, or less if part of a common plan of development or sale — confirm your state's threshold.",
      personnel: "Confirm whether your state requires a certified preparer (for example a QSD/QSP) or a licensed engineer for the SWPPP.",
      inspection: [
        "Enter your state permit's inspection interval (weekly / every 14 days) and the storm-event trigger (commonly 0.25 or 0.5 inches within 24 hours).",
        "Confirm any pre-storm, during-storm or post-storm inspection windows and the deadline to complete the written report."
      ],
      corrective: "Confirm your permit's corrective-action deadline (commonly 7 calendar days) and SWPPP revision deadline.",
      stabilization: "Confirm temporary and final stabilization deadlines in your permit.",
      records: "Keep inspection reports, rainfall records, corrective-action logs and SWPPP revisions with the site plan per your permit.",
      note: "This draft uses general NPDES conventions; verify every requirement against your state-issued permit before use."
    }
  };

  /* BMP library. Each entry: key, name, category, desc, criteria (editable default), unit. */
  var BMP_CATEGORIES = [
    { id: "esc", name: "Erosion & Sediment Control (ESC)" },
    { id: "pp", name: "Pollution Prevention & Good Housekeeping" }
  ];

  var BMPS = [
    {
      key: "silt_fence", name: "Silt Fence", cat: "esc", unit: "linear ft",
      desc: "Perimeter sediment barrier of filter fabric on stakes along the downslope limits of disturbance.",
      criteria: "Fabric upright and anchored; posts vertical and firm; no gaps, tears or undercutting at the base; ponding depth below half the fence height; remove sediment when it reaches about one-third of the fence height; no flow bypassing the ends."
    },
    {
      key: "inlet_protection", name: "Inlet Protection", cat: "esc", unit: "each",
      desc: "Sediment filter around storm drain inlets (block-and-gravel, filter sock, insert or rock filter).",
      criteria: "Device seated around the inlet with no bypass; fabric/sock intact; sediment below half of the sump capacity; no standing water; replace or clean clogged filter media."
    },
    {
      key: "stabilized_entrance", name: "Stabilized Construction Entrance", cat: "esc", unit: "each / pad",
      desc: "Rock or gravel pad at the site exit to knock sediment off vehicle tires.",
      criteria: "Pad holds at least 6 inches of 1–3 inch rock (verify local spec); adequate length for the largest vehicle; free of mud; tires clean at exit; street swept daily when sediment is tracked off site."
    },
    {
      key: "sediment_basin", name: "Sediment Basin / Trap", cat: "esc", unit: "each",
      desc: "Temporary basin or trap that captures sediment-laden runoff before discharge.",
      criteria: "Embankment stable, no seepage or piping; principal spillway/riser clear and intact; freeboard adequate; sediment cleaned when it reaches about half the storage depth; emergency spillway unobstructed."
    },
    {
      key: "temporary_stabilization", name: "Temporary Seeding / Mulch", cat: "esc", unit: "sq ft / acres",
      desc: "Seeding, mulch or soil binder on disturbed areas that are inactive.",
      criteria: "Areas inactive for 14 or more calendar days (verify permit) seeded/mulched; uniform cover of about 70% or more (verify permit); no rills or gullies; reseed bare spots."
    },
    {
      key: "erosion_blanket", name: "Erosion Control Blanket / Sod", cat: "esc", unit: "sq ft",
      desc: "Blankets, matting or sod on slopes, channels and near drainage paths.",
      criteria: "Edges anchored in a trench; no exposed, lifted or undermined areas; blanket overlaps secured; sod rooted and joints staggered."
    },
    {
      key: "straw_wattle", name: "Straw Wattle / Compost Sock", cat: "esc", unit: "linear ft",
      desc: "Check filter along slopes, toes of slopes and around stockpiles.",
      criteria: "Staked at the spacing recommended by the manufacturer; sock intact and abutting the ground; no washout underneath; sediment removed when it reaches one-third of the height."
    },
    {
      key: "check_dam", name: "Check Dam", cat: "esc", unit: "each",
      desc: "Rock check dams in swales and ditches to reduce velocity and trap sediment.",
      criteria: "Keyed into the channel; center lower than the edges; not undercut; sediment dredged when about half full; rock size adequate for flow."
    },
    {
      key: "outlet_protection", name: "Outlet Protection / Splash Pad", cat: "esc", unit: "each",
      desc: "Rock riprap apron or splash pad at pipe and culvert outlets.",
      criteria: "Rock pad intact with no scour hole; apron stable; discharge directed to a stabilized area; pipe outlet clear."
    },
    {
      key: "temp_diversion", name: "Temporary Diversion / Berm", cat: "esc", unit: "linear ft",
      desc: "Berm or swale that diverts run-on and runoff away from disturbed areas.",
      criteria: "Berm continuous with no breach; adequate capacity; outlet stabilized; no ponding against the inside of the perimeter fence."
    },
    {
      key: "concrete_washout", name: "Concrete Washout", cat: "pp", unit: "each",
      desc: "Contained washout for concrete trucks, pumps and tools.",
      criteria: "Liner intact with no leaks; concrete removed before reaching half capacity; sign posted; no wash water on the ground or entering a storm drain; washout not in a drainage way."
    },
    {
      key: "dewatering", name: "Dewatering / Filter Bag", cat: "pp", unit: "each",
      desc: "Filter bag, sediment trap or rock outlet for pumped groundwater and stormwater.",
      criteria: "Filter bag on a rock pad or straw; bag not torn; discharge clear; no erosion at the discharge point; no turbid discharge leaving the site."
    },
    {
      key: "vehicle_maintenance", name: "Vehicle / Equipment Maintenance Area", cat: "pp", unit: "each",
      desc: "Designated fueling, maintenance and washing area with containment.",
      criteria: "Containment in place (berm, pad, absorbents); no drips or stains on bare soil; spill kit stocked; maintenance performed away from storm drains and drainage ways."
    },
    {
      key: "fuel_storage", name: "Fuel Storage & Secondary Containment", cat: "pp", unit: "each",
      desc: "Fuel tanks, drums or mobile refueling with secondary containment.",
      criteria: "Secondary containment holds at least 110% of the largest container (verify local rule); lids and valves closed; labels visible; no overflow or staining."
    },
    {
      key: "spill_kit", name: "Spill Prevention Kit", cat: "pp", unit: "each",
      desc: "Spill kit and response supplies at designated locations.",
      criteria: "Kit stocked, visible and accessible; absorbents, booms and containment present; used materials disposed of properly; inventory checked."
    },
    {
      key: "material_storage", name: "Material Stockpiles & Storage", cat: "pp", unit: "each",
      desc: "Covered or stabilized stockpiles of soil, sand, aggregate and building materials.",
      criteria: "Stockpiles covered or stabilized; perimeter sediment control; no stockpile in a storm drain, swale or drainage way; wash-out of fines controlled."
    },
    {
      key: "waste_management", name: "Waste, Trash & Portable Toilets", cat: "pp", unit: "each",
      desc: "Covered dumpsters, trash containers and sanitary facilities kept away from inlets and drainage.",
      criteria: "Containers covered or screened and not overflowing; no windblown litter; portable toilets secure and not leaking; located away from inlets and drainage ways."
    },
    {
      key: "dust_control", name: "Dust Control (Watering / Stabilization)", cat: "pp", unit: "as needed",
      desc: "Watering, tackifiers or stabilization to control dust on active areas and access roads.",
      criteria: "Visible dust suppressed; no over-watering that creates muddy runoff; active access roads treated; record watering frequency."
    },
    {
      key: "sign_posting", name: "SWPPP Notice / Sign Posted", cat: "pp", unit: "each",
      desc: "SWPPP notice, permit coverage information and operator contact posted at the site entrance.",
      criteria: "Sign posted and legible at the main entrance; current operator contact and permit tracking number; inspection records available on site."
    },
    {
      key: "housekeeping", name: "Good Housekeeping / Street Sweeping", cat: "pp", unit: "as needed",
      desc: "Daily housekeeping and sweeping to keep sediment and pollutants out of stormwater.",
      criteria: "No litter, spills or construction debris on bare ground; approach roadway swept; wash water contained; no illicit non-stormwater discharge."
    }
  ];

  /* General site conditions checked on every inspection (in addition to the selected BMPs). */
  var GENERAL_ITEMS = [
    { key: "g_access", label: "Access roads, site exits & off-site sediment tracking" },
    { key: "g_soils", label: "Disturbed areas, slopes & stabilization status (inactive ≥ 14 days)" },
    { key: "g_storage", label: "Material stockpiles & storage areas" },
    { key: "g_waste", label: "Waste containers, portable toilets & concrete washout" },
    { key: "g_fuel", label: "Fuel / chemical storage, spill kit & equipment maintenance" },
    { key: "g_discharge", label: "Discharge points & visual quality (color, odor, floating solids, oil sheen)" },
    { key: "g_housekeeping", label: "Housekeeping & non-stormwater discharges" }
  ];

  var INSPECTION_TYPES = [
    { key: "routine7", label: "Routine — 7 calendar day schedule" },
    { key: "routine14", label: "Routine — 14 calendar day schedule" },
    { key: "post_storm", label: "Post-storm — within 24 h of a qualifying rain event (0.25 in EPA / 0.5 in state)" },
    { key: "pre_storm", label: "Pre-storm / pre-QPE (CA QSP within 72 h)" },
    { key: "during_storm", label: "During storm / QPE daily inspection" },
    { key: "post_qpe", label: "Post-QPE (CA within 96 h if ≥ 0.5 in measured)" },
    { key: "additional", label: "Additional — complaint, incident or follow-up" },
    { key: "final", label: "Final stabilization / NOT verification" }
  ];

  var WEATHER_OPTIONS = [
    "Clear / sunny", "Partly cloudy", "Overcast", "Light rain", "Rain", "Heavy rain", "Snow / sleet", "Other"
  ];

  window.STORM_LIB = {
    verified: "2026-12-23",
    permits: PERMITS,
    bmpCategories: BMP_CATEGORIES,
    bmps: BMPS,
    generalItems: GENERAL_ITEMS,
    inspectionTypes: INSPECTION_TYPES,
    weatherOptions: WEATHER_OPTIONS,
    bmpByKey: (function () { var m = {}; BMPS.forEach(function (b) { m[b.key] = b; }); return m; })()
  };
})();
