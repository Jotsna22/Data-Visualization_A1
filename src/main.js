const CONFIG = {
  container: "#chart",
  tooltip: "#tooltip",
  csvPath: "./data/temperature_daily.csv",

  // layout
  margin: { top: 50, right: 130, bottom: 30, left: 95 },
  cell: { width: 70, height: 46, pad: 8 },

  // mini-chart padding inside each cell
  miniPad: { top: 7, right: 6, bottom: 7, left: 6 },

  // line color
  line: { main: "#10b981" },

  // color palette
  colorInterpolator: d3.interpolateSpectral,

  // no-data
  noDataColor: "#e5e7eb",

  months: [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ]
};

const parseDate = d3.timeParse("%Y-%m-%d");
const fmtTooltipMonth = d3.timeFormat("%Y-%m");
const fmtTemp = d3.format(".1f");

// App state
const state = {
  mode: "max", // "max" or "min"
  years: [],
  monthly: []
};

init();

async function init() {
  const daily = await loadDailyData(CONFIG.csvPath);
  const last10 = filterLast10Years(daily);

  state.years = extractYears(last10);
  state.monthly = computeMonthly(last10, state.years);

  render(state.monthly, state.years);
  updateModeLabel();
}

async function loadDailyData(path) {
  const rows = await d3.csv(path, (d) => {
    const date = parseDate(d.date);
    return {
      date,
      year: date.getFullYear(),
      month: date.getMonth(), // 0-11
      day: date.getDate(),
      max: +d.max_temperature,
      min: +d.min_temperature
    };
  });

  return rows.filter(d => d.date && Number.isFinite(d.max) && Number.isFinite(d.min));
}

function filterLast10Years(daily) {
  const maxYear = d3.max(daily, d => d.year);
  const minYear = maxYear - 9; // inclusive => 10 years
  return daily.filter(d => d.year >= minYear && d.year <= maxYear);
}

function extractYears(daily) {
  return Array.from(new Set(daily.map(d => d.year))).sort((a, b) => a - b);
}

/**
 * Monthly object:
 * {
 *  year, monthIndex, monthName, key,
 *  monthMax, monthMin,
 *  dailyMax:[{day,value}], dailyMin:[{day,value}],
 *  daysInMonth
 * }
 */
function computeMonthly(daily, years) {
  const byMonth = d3.group(daily, d => `${d.year}-${String(d.month + 1).padStart(2, "0")}`);
  const monthly = [];

  for (const y of years) {
    for (let m = 0; m < 12; m++) {
      const key = `${y}-${String(m + 1).padStart(2, "0")}`;
      const arr = (byMonth.get(key) || []).slice().sort((a, b) => a.day - b.day);

      const dailyMax = arr.map(d => ({ day: d.day, value: d.max }));
      const dailyMin = arr.map(d => ({ day: d.day, value: d.min }));

      monthly.push({
        year: y,
        monthIndex: m,
        monthName: CONFIG.months[m],
        key,

        // IMPORTANT: no averages
        monthMax: d3.max(dailyMax, d => d.value), // max of daily maximums
        monthMin: d3.min(dailyMin, d => d.value), // min of daily minimums

        dailyMax,
        dailyMin,
        daysInMonth: arr.length
      });
    }
  }

  return monthly;
}

function render(monthly, years) {
  d3.select(CONFIG.container).selectAll("*").remove();

  const width =
    CONFIG.margin.left +
    CONFIG.margin.right +
    years.length * (CONFIG.cell.width + CONFIG.cell.pad);

  const height =
    CONFIG.margin.top +
    CONFIG.margin.bottom +
    12 * (CONFIG.cell.height + CONFIG.cell.pad);

  const svg = d3.select(CONFIG.container)
    .append("svg")
    .attr("width", width)
    .attr("height", height);

  const g = svg.append("g")
    .attr("transform", `translate(${CONFIG.margin.left},${CONFIG.margin.top})`);

  // band scales for grid positions
  const x = d3.scaleBand()
    .domain(years)
    .range([10, years.length * (CONFIG.cell.width + CONFIG.cell.pad)])
    .paddingInner(0.15);

  const y = d3.scaleBand()
    .domain(d3.range(12))
    .range([10, 12 * (CONFIG.cell.height + CONFIG.cell.pad)])
    .paddingInner(0.15);

  // Color domain uses both modes so legend stays stable
  const allVals = monthly.flatMap(d => [d.monthMax, d.monthMin]).filter(Number.isFinite);
  const colorDomain = d3.extent(allVals);

  const color = d3.scaleSequential(CONFIG.colorInterpolator)
    // invert so warmer values appear "hotter" for Spectral
    .domain([colorDomain[1], colorDomain[0]]);

  // Axes
  g.append("g")
    .attr("class", "axis axis-x")
    .call(d3.axisTop(x).tickSizeOuter(0));

  g.append("g")
    .attr("class", "axis axis-y")
    .call(d3.axisLeft(y).tickSizeOuter(0).tickFormat(i => CONFIG.months[i]));

  // Axis titles
  g.append("text")
    .attr("class", "axis-title")
    .attr("x", (x.range()[1] - x.range()[0]) / 2)
    .attr("y", -30)
    .attr("text-anchor", "middle")
    .text("Year");

  g.append("text")
    .attr("class", "axis-title")
    .attr("transform", "rotate(-90)")
    .attr("x", -(y.range()[1] - y.range()[0]) / 2)
    .attr("y", -70)
    .attr("text-anchor", "middle")
    .text("Month");

    // --- Join axes with custom baseline lines (L-shape) ---
const x0 = x.range()[0];
const x1 = x.range()[1];
const y0 = y.range()[0];
const y1 = y.range()[1];

// y position of the x-axis baseline (top axis at y = 0)
const topAxisY = 0;

// x position of the y-axis baseline (left axis at x = 0)
const leftAxisX = 0;

// Draw the horizontal baseline for the top axis
g.append("line")
  .attr("class", "axis-baseline")
  .attr("x1", x0)
  .attr("y1", topAxisY)
  .attr("x2", x1)
  .attr("y2", topAxisY);

// Draw the vertical baseline for the left axis
g.append("line")
  .attr("class", "axis-baseline")
  .attr("x1", leftAxisX)
  .attr("y1", y0)
  .attr("x2", leftAxisX)
  .attr("y2", y1);

  // Cells container
  const cellG = g.append("g").attr("class", "cells");

  const cells = cellG.selectAll("g.cell")
    .data(monthly, d => d.key)
    .join("g")
    .attr("class", "cell")
    .attr("transform", d => `translate(${x(d.year)},${y(d.monthIndex)})`);

  // background rects
  cells.append("rect")
    .attr("class", "cell-bg")
    .attr("width", CONFIG.cell.width)
    .attr("height", CONFIG.cell.height)
    .attr("rx", 3)
    .attr("ry", 3);

  // Legend (create BEFORE update() uses it)
  const legend = createLegend(
    svg,
    color,
    colorDomain,
    width - CONFIG.margin.right + 35,
    CONFIG.margin.top,
    220
  );

  // Tooltip
  const tooltip = d3.select(CONFIG.tooltip);

  function drawMiniLine(group, d) {
    const series = getSeriesForMode(d);
    if (!series.length) return;

    const innerW = CONFIG.cell.width - CONFIG.miniPad.left - CONFIG.miniPad.right;
    const innerH = CONFIG.cell.height - CONFIG.miniPad.top - CONFIG.miniPad.bottom;

    const xMini = d3.scaleLinear()
      .domain(d3.extent(series, s => s.day))
      .range([0, innerW]);

    const yExtent = d3.extent(series, s => s.value);
    const pad = 1.0;
    const yMini = d3.scaleLinear()
      .domain([yExtent[0] - pad, yExtent[1] + pad])
      .range([innerH, 0]);

    const line = d3.line()
      .x(s => xMini(s.day))
      .y(s => yMini(s.value))
      .curve(d3.curveMonotoneX);

    const miniG = group.append("g")
      .attr("class", "mini-g")
      .attr("transform", `translate(${CONFIG.miniPad.left},${CONFIG.miniPad.top})`);

    // shadow stroke for contrast
    miniG.append("path")
      .datum(series)
      .attr("class", "mini-line shadow")
      .attr("d", line);

    miniG.append("path")
      .datum(series)
      .attr("class", "mini-line main")
      .attr("stroke", CONFIG.line.main)
      .attr("d", line);
  }

  function update() {
    svg.selectAll("g.cell").select("rect.cell-bg")
      .transition()
      .duration(200)
      .attr("fill", d => {
        const v = getValueForMode(d);
        return Number.isFinite(v) ? color(v) : CONFIG.noDataColor;
      });

    svg.selectAll("g.cell").each(function (d) {
      const group = d3.select(this);
      group.selectAll("g.mini-g").remove();
      drawMiniLine(group, d);
    });

    updateModeLabel();
    legend.update(state.mode);
  }

  // Hover + click interactions
  cells
    .on("mousemove", (event, d) => {
      const v = getValueForMode(d);
      const label = state.mode === "max" ? "Max" : "Min";
      const monthDate = new Date(d.year, d.monthIndex, 1);

      tooltip
        .style("opacity", 1)
        .html(
          `<div><b>${fmtTooltipMonth(monthDate)}</b></div>` +
          `<div>${label}: <b>${Number.isFinite(v) ? fmtTemp(v) : "N/A"}°C</b></div>`
        );

      const [mx, my] = d3.pointer(event, document.body);
      tooltip.style("left", `${mx + 14}px`).style("top", `${my + 14}px`);
    })
    .on("mouseleave", () => tooltip.style("opacity", 0))
    .on("click", () => {
      state.mode = state.mode === "max" ? "min" : "max";
      update();
    });

  update();
}

function updateModeLabel() {
  const el = document.getElementById("modeLabel");
  if (!el) return;
  el.textContent = `Mode: ${state.mode.toUpperCase()} temperature`;
}

function getValueForMode(d) {
  return state.mode === "max" ? d.monthMax : d.monthMin;
}

function getSeriesForMode(d) {
  return state.mode === "max" ? d.dailyMax : d.dailyMin;
}

/**
 * Vertical gradient legend with numeric scale.
 * Returns { update(mode) } to show Max/Min label.
 */
function createLegend(svg, colorScale, domain, x, y, height) {
  const legendG = svg.append("g")
    .attr("class", "legend")
    .attr("transform", `translate(${x},${y})`);

  legendG.append("text")
    .attr("class", "legend-title")
    .attr("x", 0)
    .attr("y", -10)
    .text("°C");

  // Gradient definition
  const defs = svg.append("defs");
  const gradId = "temp-legend-gradient";

  const gradient = defs.append("linearGradient")
    .attr("id", gradId)
    .attr("x1", "0%").attr("y1", "100%")
    .attr("x2", "0%").attr("y2", "0%");

  const n = 40;
  const stops = d3.range(n + 1).map(i => i / n);

  gradient.selectAll("stop")
    .data(stops)
    .join("stop")
    .attr("offset", d => `${d * 100}%`)
    .attr("stop-color", d => {
      const t = domain[0] + d * (domain[1] - domain[0]);
      return colorScale(t);
    });

  // Gradient bar
  const barW = 14;
  legendG.append("rect")
    .attr("x", 0)
    .attr("y", 0)
    .attr("width", barW)
    .attr("height", height)
    .attr("fill", `url(#${gradId})`)
    .attr("stroke", "#cbd5e1");

  // Numeric axis
  const legendScale = d3.scaleLinear()
    .domain(domain)
    .range([height, 0]);

  const legendAxis = d3.axisRight(legendScale)
    .ticks(6)
    .tickSize(6)
    .tickFormat(d => d3.format(".0f")(d));

  legendG.append("g")
    .attr("class", "axis legend-axis")
    .attr("transform", `translate(${barW},0)`)
    .call(legendAxis);

  // Mode label under legend
  const modeText = legendG.append("text")
    .attr("class", "legend-mode")
    .attr("x", 0)
    .attr("y", height + 18)
    .text("");

  function update(mode) {
    modeText.text(mode === "max" ? "Max" : "Min");
  }

  return { update };
}