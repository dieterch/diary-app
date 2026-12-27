<template>
  <div class="page">
    <!-- HEADER -->
    <div class="top-header">
      <div class="left-icons" @click="$router.push('/')">☰</div>
      <div class="title">Analyse</div>
      <div class="right-icons"></div>
    </div>

    <!-- Zeitraum -->
    <div class="filter-bar">
      <select v-model="range">
        <option value="7">Letzte Woche</option>
        <option value="14">Letzte 2 Wochen</option>
        <option value="30">Letzter Monat</option>
        <option value="90">Letzte 3 Monate</option>
        <option value="180">Letzte 6 Monate</option>
        <option value="365">Letztes Jahr</option>
        <option value="all">Alle Werte</option>
      </select>

      <button class="export-btn" @click="exportExcel">Excel Export</button>

      <select v-if="tab === 'hba1c'" v-model="hba1cInterval">
        <option value="week">Woechentliche Schaetzung</option>
        <option value="month">Monatliche Schaetzung</option>
        <option value="quarter">3-Monats-Schaetzung</option>
      </select>

      <label v-if="tab === 'hba1c'" class="min-values">
        <span>Min. Werte</span>
        <input
          v-model.number="hba1cMinValues"
          type="number"
          min="1"
          max="100"
          step="1"
        >
      </label>
      <button v-if="tab === 'hba1c'" class="export-btn" @click="labDialog.showModal()">
        HbA1c-Laborwerte ({{ labResults.length }})
      </button>
    </div>

    <!-- Tabs -->
    <div class="tabs">
      <button :class="{ active: tab === 'pie' }" @click="changeTab('pie')">
        Kuchengrafik
      </button>
      <button
        :class="{ active: tab === 'scatter' }"
        @click="changeTab('scatter')"
      >
        Blutzuckerprofil
      </button>
      <button :class="{ active: tab === 'hba1c' }" @click="changeTab('hba1c')">
        HbA1c
      </button>
    </div>

    <!-- Inhalte -->
    <div class="content">
      <!-- PIE -->
      <div v-show="tab === 'pie'" class="chart-container">
        <canvas ref="pieRef"></canvas>
      </div>

      <!-- SCATTER -->
      <div v-show="tab === 'scatter'" class="chart-container">
        <canvas ref="scatterRef"></canvas>
      </div>

      <!-- HBA1C -->
      <div v-show="tab === 'hba1c'" class="chart-container">
        <canvas ref="hba1cRef"></canvas>
      </div>

    </div>

    <dialog ref="labDialog" class="lab-dialog" aria-labelledby="lab-title" @close="resetLabForm">
      <div class="lab-panel">
        <header>
          <h2 id="lab-title">HbA1c-Laborwerte ({{ labResults.length }})</h2>
          <button type="button" class="close" aria-label="Schließen" @click="labDialog.close()">✕</button>
        </header>
        <form class="lab-form" @submit.prevent="saveLabResult">
          <label>
            Datum
            <input v-model="labForm.date" type="date" required>
          </label>
          <label>
            HbA1c (%)
            <input v-model="labForm.value" type="number" min="0.01" max="100" step="any" required>
          </label>
          <button type="submit" :disabled="labBusy">{{ editingLabId == null ? 'Hinzufügen' : 'Änderungen speichern' }}</button>
          <button v-if="editingLabId != null" type="button" class="secondary" @click="resetLabForm">Abbrechen</button>
        </form>
        <p v-if="labError" class="lab-error" role="alert">{{ labError }}</p>
        <div class="lab-table-wrap">
          <table class="lab-table">
            <thead>
              <tr>
                <th scope="col">
                  <button type="button" class="sort-button" @click="toggleLabSort">
                    Datum {{ labSortDirection === 'desc' ? '↓' : '↑' }}
                  </button>
                </th>
                <th scope="col">HbA1c (%)</th>
                <th scope="col">Aktionen</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="result in sortedLabResults" :key="result.id">
                <td>{{ formatLabDate(result.date) }}</td>
                <td>{{ formatLabValue(result.value) }}</td>
                <td class="lab-actions">
                  <button type="button" @click="editLabResult(result)" title="Bearbeiten" aria-label="Bearbeiten" :disabled="labBusy">✎</button>
                  <button type="button" class="delete-button" :disabled="labBusy" @click="deleteLabResult(result)" title="Löschen" aria-label="Löschen">✕</button>
                </td>
              </tr>
              <tr v-if="!sortedLabResults.length">
                <td colspan="3">Keine Laborwerte gespeichert.</td>
              </tr>
            </tbody>
          </table>
        </div>
        <button type="button" class="export-btn" @click="labDialog.close()">Schließen</button>
      </div>
    </dialog>

    <DayProfileModal
      v-model="showProfileModal"
      :title="profileTitle"
      :range-label="profileRangeLabel"
      :entries="profileEntries"
    />
  </div>
</template>

<script setup>
import { glucoseMeasurements, glucoseStats } from "~/utils/glucose"
import * as XLSX from "xlsx";
import { ref, computed, onMounted, watch, nextTick } from "vue";
import { Chart } from "chart.js/auto";
import DayProfileModal from "~/components/DayProfileModal.vue";

const { data: config } = await useFetch("/api/config");
const { bandColors, bandFill, thresholds } = useGlucoseBands(config);

const verylow = computed(() => thresholds.value.verylow);
const low = computed(() => thresholds.value.low);
const high = computed(() => thresholds.value.high);
const veryhigh = computed(() => thresholds.value.veryhigh);

let pieChart = null;
let scatterChart = null;
let hba1cChart = null;

const pieRef = ref(null);
const scatterRef = ref(null);
const hba1cRef = ref(null);

const allEntries = ref([]);
const filtered = ref([]);
const labDialog = ref(null);
const labResults = ref([]);
const labForm = ref({ date: localDateString(new Date()), value: "" });
const editingLabId = ref(null);
const labSortDirection = ref("desc");
const labBusy = ref(false);
const labError = ref("");

const range = useCookie("analysis-range", {
  default: () => "all",
  sameSite: "lax",
});

const hba1cInterval = useCookie("analysis-hba1c-interval", {
  default: () => "month",
  sameSite: "lax",
});

const hba1cMinValues = useCookie("analysis-hba1c-min-values", {
  default: () => 5,
  sameSite: "lax",
});

const tab = ref("pie");
const showProfileModal = ref(false);
const profileTitle = ref("");
const profileRangeLabel = ref("");
const profileEntries = ref([]);

const filteredLabResults = computed(() => {
  if (range.value === "all") return labResults.value;
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - Number(range.value));
  const cutoffDate = localDateString(cutoff);
  return labResults.value.filter((result) => result.date >= cutoffDate);
});

const sortedLabResults = computed(() => [...labResults.value].sort((a, b) => {
  const dateComparison = a.date.localeCompare(b.date);
  return (dateComparison || a.id - b.id) * (labSortDirection.value === "asc" ? 1 : -1);
}));

function localDateString(date) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function formatLabDate(date) {
  const [year, month, day] = date.split("-");
  return `${day}.${month}.${year}`;
}

function formatLabValue(value) {
  return Number(value).toLocaleString("de-DE", { maximumFractionDigits: 10 });
}

function resetLabForm() {
  editingLabId.value = null;
  labForm.value = { date: localDateString(new Date()), value: "" };
  labError.value = "";
}

function toggleLabSort() {
  labSortDirection.value = labSortDirection.value === "desc" ? "asc" : "desc";
}

function editLabResult(result) {
  editingLabId.value = result.id;
  labForm.value = { date: result.date, value: String(result.value) };
  labError.value = "";
}

async function loadLabResults() {
  labResults.value = await $fetch("/api/hba1c");
}

async function saveLabResult() {
  const value = Number(labForm.value.value);
  if (!labForm.value.date || !Number.isFinite(value) || value <= 0 || value > 100) {
    labError.value = "Bitte Datum und einen HbA1c-Wert zwischen 0 und 100 % eingeben.";
    return;
  }

  labBusy.value = true;
  labError.value = "";
  try {
    await $fetch(editingLabId.value == null ? "/api/hba1c" : `/api/hba1c/${editingLabId.value}`, {
      method: editingLabId.value == null ? "POST" : "PUT",
      body: { date: labForm.value.date, value },
    });
    await loadLabResults();
    resetLabForm();
    await nextTick();
    renderCharts();
  } catch (error) {
    labError.value = error?.data?.statusMessage || "Laborwert konnte nicht gespeichert werden.";
  } finally {
    labBusy.value = false;
  }
}

async function deleteLabResult(result) {
  if (!confirm(`HbA1c-Laborwert vom ${formatLabDate(result.date)} wirklich löschen?`)) return;
  labBusy.value = true;
  labError.value = "";
  try {
    await $fetch(`/api/hba1c/${result.id}`, { method: "DELETE" });
    await loadLabResults();
    if (editingLabId.value === result.id) resetLabForm();
    await nextTick();
    renderCharts();
  } catch (error) {
    labError.value = error?.data?.statusMessage || "Laborwert konnte nicht gelöscht werden.";
  } finally {
    labBusy.value = false;
  }
}

/* -----------------------------
   1) ALLE EINTRÄGE LADEN
----------------------------- */
async function loadAll() {
  let out = [];
  let skip = 0;
  const TAKE = 300;
  let done = false;

  while (!done) {
    const res = await $fetch("/api/entries", { query: { skip, take: TAKE } });
    out.push(...res);
    if (res.length < TAKE) done = true;
    skip += TAKE;
  }

  out.sort((a, b) => new Date(a.date) - new Date(b.date));
  allEntries.value = out;
  applyFilter();
}

/* -----------------------------
   2) FILTER ANWENDEN
----------------------------- */
function applyFilter() {
  if (range.value === "all") {
    filtered.value = [...allEntries.value];
    return;
  }

  const days = Number(range.value);
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);

  filtered.value = allEntries.value.filter((e) => new Date(e.date) >= cutoff);
}

/* -----------------------------
   3) TABS
----------------------------- */
async function changeTab(t) {
  tab.value = t;
  await nextTick();
  renderCharts();
}

/* -----------------------------
   4) CHARTS ZEICHNEN
----------------------------- */
function destroyCharts() {
  pieChart?.destroy();
  scatterChart?.destroy();
  hba1cChart?.destroy();
}

async function renderCharts() {
  destroyCharts();

  const data = filtered.value;
  if (!data.length && tab.value !== "hba1c") return;

  /* ------------------------------------
        PIE CHART (ZONEN, PROZENTE)
  ------------------------------------ */
  if (tab.value === "pie" && pieRef.value) {
    const values = glucoseMeasurements(data).map(({ value }) => value);
    const total = values.length || 1;

    const counts = [
      values.filter((v) => v < verylow.value).length,
      values.filter((v) => v >= verylow.value && v < low.value).length,
      values.filter((v) => v >= low.value && v <= high.value).length,
      values.filter((v) => v > high.value && v <= veryhigh.value).length,
      values.filter((v) => v > veryhigh.value).length,
    ];

    const labels = [
      `< ${verylow.value} mg/dl`,
      `${verylow.value}–${low.value - 1} mg/dl`,
      `${low.value}–${high.value} mg/dl`,
      `${high.value + 1}–${veryhigh.value} mg/dl`,
      `> ${veryhigh.value} mg/dl`,
    ];

    const percentLabels = labels.map((l, i) => {
      const pct = ((counts[i] / total) * 100).toFixed(1);
      return `${l} (${pct} %)`;
    });

    pieChart = new Chart(pieRef.value, {
      type: "pie",
      data: {
        labels: percentLabels,
        datasets: [
          {
            data: counts,
            backgroundColor: [
              bandColors.value.verylow,
              bandColors.value.low,
              bandColors.value.target,
              bandColors.value.high,
              bandColors.value.veryhigh,
            ],
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: "bottom" },
        },
      },
    });
  }

  /* ------------------------------------
        SCATTER: 24h PROFIL
  ------------------------------------ */
  if (tab.value === "scatter" && scatterRef.value) {
    const pts = glucoseMeasurements(data)
      .map(({ entry: e, value }) => ({
        x: new Date(e.date).getHours() + new Date(e.date).getMinutes() / 60,
        y: value,
        originalDate: e.date,
      }));

    const bgPlugin = {
      id: "bgZones",
      beforeDraw(chart) {
        const { ctx, chartArea, scales } = chart;
        const y = scales.y;

        function zone(col, min, max) {
          ctx.fillStyle = col;
          ctx.fillRect(
            chartArea.left,
            y.getPixelForValue(max),
            chartArea.right - chartArea.left,
            y.getPixelForValue(min) - y.getPixelForValue(max)
          );
        }

        ctx.save();
        zone(bandFill("veryhigh", 0.12), veryhigh.value, y.max);
        zone(bandFill("high", 0.12), high.value, veryhigh.value);
        zone(bandFill("target", 0.18), low.value, high.value);
        zone(bandFill("low", 0.18), verylow.value, low.value);
        zone(bandFill("verylow", 0.20), 0, verylow.value);
        ctx.restore();
      },
    };

    scatterChart = new Chart(scatterRef.value, {
      type: "scatter",
      data: {
        datasets: [
          {
            label: "Blutzucker",
            data: pts,
            backgroundColor: bandColors.value.high,
            pointRadius: 3,
          },
        ],
      },
      plugins: [bgPlugin],
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: {
            min: 0,
            max: 24,
            ticks: {
              align: "inner",
              maxRotation: 0,
              callback: (h) => `${String(h).padStart(2, "0")}:00`,
            },
          },
          y: {
            min: 0,
            max: Math.max(300, ...pts.map((p) => p.y)),
          },
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label(ctx) {
                const date = new Date(ctx.raw.originalDate);
                return `${date.toLocaleDateString(
                  "de-DE"
                )} ${date.toLocaleTimeString("de-DE", {
                  hour: "2-digit",
                  minute: "2-digit",
                })} → ${ctx.raw.y} mg/dl`;
              },
            },
          },
        },
      },
    });
  }

  /* ------------------------------------
        HBA1C: SCHAETZUNG UEBER ZEIT
  ------------------------------------ */
  if (tab.value === "hba1c" && hba1cRef.value) {
    const minValues = normalizedHba1cMinValues();
    const points = hba1cSeries(data, hba1cInterval.value, minValues);
    const labs = filteredLabResults.value;
    if (!points.length && !labs.length) return;

    hba1cChart = new Chart(hba1cRef.value, {
      type: "line",
      data: {
        datasets: [
          {
            label: "HbA1c geschätzt",
            data: points.map((point) => ({
              x: (point.start.getTime() + point.end.getTime()) / 2,
              y: point.value,
            })),
            borderColor: bandColors.value.high,
            backgroundColor: bandFill("high", 0.08),
            fill: false,
            spanGaps: false,
            tension: 0.2,
            pointRadius: (ctx) => points[ctx.dataIndex]?.value == null ? 0 : 4,
            pointBackgroundColor: "#fff",
            pointBorderColor: bandColors.value.high,
          },
          {
            label: "HbA1c Laborwert",
            data: labs.map((result) => ({
              x: new Date(`${result.date}T12:00:00`).getTime(),
              y: result.value,
            })),
            showLine: false,
            pointRadius: 5,
            pointHoverRadius: 7,
            pointBackgroundColor: "#d62828",
            pointBorderColor: "#d62828",
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        onClick(event, elements) {
          const element = elements[0];
          if (!element || element.datasetIndex !== 0) return;
          openHba1cProfile(points[element.index]);
        },
        scales: {
          x: {
            type: "linear",
            ticks: {
              align: "inner",
              maxRotation: 0,
              maxTicksLimit: 7,
              callback: (value) => new Date(Number(value)).toLocaleDateString("de-DE", {
                day: "2-digit",
                month: "2-digit",
                year: "2-digit",
              }),
            },
          },
          y: {
            ticks: {
              callback: (value) => `${Number(value).toFixed(1)} %`,
            },
          },
        },
        plugins: {
          legend: { position: "bottom" },
          tooltip: {
            callbacks: {
              title(items) {
                const item = items[0];
                return item.datasetIndex === 0
                  ? points[item.dataIndex]?.range ?? ""
                  : formatLabDate(labs[item.dataIndex].date);
              },
              label(ctx) {
                if (ctx.datasetIndex === 1) return `Laborwert: ${formatLabValue(ctx.parsed.y)} %`;
                const point = points[ctx.dataIndex];
                if (point.value == null) return `Keine Schaetzung: ${point.count}/${minValues} Werte`;
                return `${ctx.parsed.y.toFixed(1)} % aus ${point.count} Werten`;
              },
            },
          },
        },
      },
    });
  }
}

function hba1cSeries(data, interval, minValues) {
  const buckets = new Map();
  const dates = [];

  for (const entry of data) {
    if (!entry.date) continue;
    const date = new Date(entry.date);
    if (!Number.isFinite(date.getTime())) continue;
    const key = periodKey(date, interval);
    dates.push(date);

    if (!buckets.has(key)) {
      buckets.set(key, []);
    }

    buckets.get(key).push(entry);
  }

  if (!dates.length) return [];

  const first = bucketStart(new Date(Math.min(...dates)), interval);
  const last = bucketStart(new Date(Math.max(...dates)), interval);
  const series = [];

  for (let cursor = first; cursor <= last; cursor = nextBucketStart(cursor, interval)) {
    const key = periodKey(cursor, interval);
    const entries = buckets.get(key) ?? [];
    const periodStart = bucketStart(cursor, interval);
    const periodEnd = bucketEnd(periodStart, interval);
    const stats = glucoseStats(entries);

    series.push({
      key,
      entries,
      label: periodLabel(key, periodStart, interval),
      range: dateRangeLabel(periodStart, periodEnd),
      value: stats.count >= minValues ? stats.hba1c : null,
      count: stats.count,
      start: periodStart,
      end: periodEnd,
      sortTime: periodStart.getTime(),
    });
  }

  return series;
}

function periodKey(date, interval) {
  if (interval === "week") return isoWeekKey(date);
  if (interval === "quarter") return quarterKey(date);
  return monthKey(date);
}

function bucketStart(date, interval) {
  if (interval === "month" || interval === "quarter") {
    const month = interval === "quarter" ? Math.floor(date.getMonth() / 3) * 3 : date.getMonth();
    return new Date(date.getFullYear(), month, 1);
  }

  const start = new Date(date);
  start.setHours(12, 0, 0, 0);
  const day = start.getDay() || 7;
  start.setDate(start.getDate() - day + 1);
  return start;
}

function nextBucketStart(date, interval) {
  const next = new Date(date);
  if (interval === "quarter") next.setMonth(next.getMonth() + 3);
  else if (interval === "month") next.setMonth(next.getMonth() + 1);
  else next.setDate(next.getDate() + 7);
  return next;
}

function bucketEnd(start, interval) {
  const end = nextBucketStart(start, interval);
  end.setDate(end.getDate() - 1);
  return end;
}

function normalizedHba1cMinValues() {
  const value = Math.round(Number(hba1cMinValues.value));
  const normalized = Number.isFinite(value) ? Math.max(1, Math.min(value, 100)) : 5;
  hba1cMinValues.value = normalized;
  return normalized;
}

function isoWeekKey(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

function monthKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function quarterKey(date) {
  const quarter = Math.floor(date.getMonth() / 3) + 1;
  return `${date.getFullYear()}-Q${quarter}`;
}

function periodLabel(key, start, interval) {
  if (interval === "week") return weekLabel(key);
  if (interval === "quarter") return quarterLabel(key);
  return monthLabel(start);
}

function weekLabel(key) {
  const [, year, week] = key.match(/^(\d{4})-W(\d{2})$/) ?? [];
  return `KW ${Number(week)} / ${year}`;
}

function quarterLabel(key) {
  const [, year, quarter] = key.match(/^(\d{4})-Q(\d)$/) ?? [];
  return `Q${quarter} / ${year}`;
}

function monthLabel(date) {
  return date.toLocaleDateString("de-DE", { month: "short", year: "numeric" });
}

function dateRangeLabel(first, last) {
  const start = first.toLocaleDateString("de-DE");
  const end = last.toLocaleDateString("de-DE");
  return start === end ? start : `${start} - ${end}`;
}

function openHba1cProfile(point) {
  if (!point?.start || !point?.end || point.value == null) return;

  profileTitle.value = `HbA1c ${point.label}`;
  profileRangeLabel.value = point.range;
  profileEntries.value = point.entries;
  showProfileModal.value = true;
}

function exportExcel() {
  if (!filtered.value.length) return;

  const rows = [...filtered.value]
    .sort((a, b) => new Date(b.date) - new Date(a.date))
    .map((e) => {
    const d = new Date(e.date);
    const secondsOfDay = d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds();

    return {
      Zeitpunkt: d,
      Uhrzeit: secondsOfDay / 86400,
      Blutzucker: e.bloodSugar ?? null,
      Gewicht: e.weight ?? null,
      Systolisch: e.systolic ?? null,
      Diastolisch: e.diastolic ?? null,
      Puls: e.pulse ?? null,
      Sport: e.sportMinutes ?? null,
      BE: e.carbs ?? null,
      Notiz: e.note ?? null,
    };
  });

  const ws = XLSX.utils.json_to_sheet(rows);
  const range = XLSX.utils.decode_range(ws["!ref"]);

  for (let R = range.s.r + 1; R <= range.e.r; ++R) {
    const dateCell = ws[XLSX.utils.encode_cell({ r: R, c: 0 })]; // Spalte A
    if (dateCell && dateCell.t === "d") {
      dateCell.z = "dd.mm.yyyy hh:mm";
    }

    const timeCell = ws[XLSX.utils.encode_cell({ r: R, c: 1 })]; // Spalte B
    if (timeCell) {
      timeCell.z = "hh:mm";
    }
  }

  const wb = XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(wb, ws, "Analyse");

  const label = range.value === "all" ? "alle" : `letzte_${range.value}_tage`;

  XLSX.writeFile(wb, `diaconnect_analyse_${label}.xlsx`);
}

/* -----------------------------
   5) WATCH & INIT
----------------------------- */
watch(range, async () => {
  applyFilter();
  await nextTick();
  renderCharts();
});

watch(hba1cInterval, async () => {
  await nextTick();
  renderCharts();
});

watch(hba1cMinValues, async () => {
  normalizedHba1cMinValues();
  await nextTick();
  renderCharts();
});

onMounted(async () => {
  try {
    await Promise.all([loadAll(), loadLabResults()]);
  } catch (error) {
    labError.value = error?.data?.statusMessage || "Daten konnten nicht geladen werden.";
  }
  await nextTick();
  renderCharts();
});
</script>

<style scoped>
.page {
  display: flex;
  flex-direction: column;
  height: 100vh;
  height: 100dvh;
  box-sizing: border-box;
  padding-top: 55px;
}

.top-header {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  height: 55px;
  background: linear-gradient(180deg, #4a7cb2, #1e5f8b);
  color: white;
  padding: 0 18px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  z-index: 1000;
  font-size: 22px;
}

.tabs {
  display: flex;
  flex-shrink: 0;
}
.tabs button {
  flex: 1;
  padding: 12px 4px;
  border: 0;
  background: #d0dbe5;
}
.tabs button.active {
  background: #4a7cb2;
  color: white;
}

.content {
  flex: 1;
  min-height: 12rem;
  padding: 10px;
  display: flex;
}

.chart-container {
  position: relative;
  flex: 1;
  min-width: 0;
  min-height: 0;
}

.filter-bar {
  flex-shrink: 0;
  display: flex;
  justify-content: center;
  gap: 10px;
  margin: 12px;
  flex-wrap: wrap;
}

.min-values {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
}

.min-values input {
  width: 58px;
  box-sizing: border-box;
  padding: 5px 6px;
}

.export-btn {
  padding: 6px 12px;
  border-radius: 6px;
  border: 0;
  background: #4a7cb2;
  color: white;
  font-size: 14px;
}

.lab-dialog {
  width: min(36rem, 94vw);
  max-width: none;
  max-height: 92vh;
  max-height: 92dvh;
  box-sizing: border-box;
  border: none;
  border-radius: 14px;
  padding: 0;
  box-shadow: 0 8px 25px rgba(0, 0, 0, 0.25);
}

.lab-dialog::backdrop {
  background: rgba(0, 0, 0, 0.45);
  backdrop-filter: blur(2px);
}

.lab-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  box-sizing: border-box;
  max-height: 92vh;
  max-height: 92dvh;
}

.lab-panel header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.lab-panel h2 {
  font-size: 20px;
  margin: 0;
}

.close {
  background: transparent;
  border: none;
  font-size: 20px;
  cursor: pointer;
}

.lab-panel > .export-btn {
  align-self: flex-end;
}

.lab-form {
  display: flex;
  align-items: end;
  flex-wrap: wrap;
  gap: 10px;

}

.lab-form label {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 14px;
}

.lab-form input {
  padding: 7px;
  min-height: 36px;
  width: 9rem;
  box-sizing: border-box;
}

.lab-form button,
.lab-actions button {
  padding: 8px 10px;
  border: 0;
  border-radius: 5px;
  background: #4a7cb2;
  color: #fff;
  cursor: pointer;
}

.lab-form button:disabled,
.lab-actions button:disabled {
  opacity: 0.55;
  cursor: default;
}

.lab-form .secondary {
  background: #e6ebef;
  color: #253444;
}

.lab-error {
  margin: 0;
  color: #b42318;
}

.lab-table-wrap {
  overflow: auto;
  min-height: 0;
}

.lab-table {
  width: 100%;
  border-collapse: collapse;
}

.lab-table th,
.lab-table td {
  padding: 6px 4px;
  border-bottom: 1px solid #d6dee6;
  text-align: left;
}

.lab-table th {
  position: sticky;
  top: 0;
  background: #eef3f7;
}

.sort-button {
  border: 0;
  background: none;
  color: #195b87;
  font: inherit;
  font-weight: bold;
  cursor: pointer;
}

.lab-actions {
  display: flex;
  gap: 8px;
}

.lab-actions button {
  min-width: 34px;
  font-size: 16px;
}

.lab-actions .delete-button {
  background: #b42318;
}
</style>
