<template>
  <teleport to="body">
    <div v-if="show" class="overlay" @click.self="close">
      <div class="modal">

        <!-- HEADER -->
        <div class="modal-header">
          <div class="title">{{ title }}</div>
          <button class="close" @click="close">✕</button>
        </div>

        <!-- BODY -->
        <div class="modal-body">
          <div class="chart-area">
            <canvas ref="canvas"></canvas>
          </div>

          <div class="stats">
            <h3>Statistik</h3>
            <div v-if="rangeLabel" class="range-label">{{ rangeLabel }}</div>
            <dl>
              <div><dt>Messwerte:</dt><dd class="nowrap">{{ stats.count }}</dd></div>
              <div><dt>Ø Blutzucker:</dt><dd class="nowrap">{{ formatGlucoseStat(stats.mean, "mg/dl") }}</dd></div>
              <div><dt>HbA1c geschätzt:</dt><dd class="nowrap">{{ formatGlucoseStat(stats.hba1c, "%") }}</dd></div>
              <div><dt>Blutzucker-Abweichung:</dt><dd class="nowrap">{{ formatGlucoseStat(stats.std, "mg/dl", "±") }}</dd></div>
              <div><dt>Höchster Blutzucker:</dt><dd class="nowrap">{{ formatGlucoseStat(stats.max, "mg/dl") }}</dd></div>
              <div><dt>Niedrigster Blutzucker:</dt><dd class="nowrap">{{ formatGlucoseStat(stats.min, "mg/dl") }}</dd></div>
              <div><dt>Gesamt BE:</dt><dd class="nowrap">{{ totalBE }} BE</dd></div>
            </dl>
          </div>

        </div>

      </div>
    </div>
  </teleport>
</template>

<script setup>
import { glucoseMeasurements, glucoseStats, formatGlucoseStat } from "~/utils/glucose"
import { ref, computed, watch } from "vue";
import { Chart } from "chart.js/auto";

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  title: {
    type: String,
    default: null
  },
  rangeLabel: {
    type: String,
    default: ""
  },
  date: {
    type: String,
    required: false,
    default: null
  },

  entries: {
    type: Array,
    default: () => []
  }
});


const emit = defineEmits(["update:modelValue"]);
const { data: config } = await useFetch("/api/config");
const { bandColors, bandFill, thresholds } = useGlucoseBands(config);

const show = ref(props.modelValue);

// v-model binding
watch(
  () => props.modelValue,
  v => (show.value = v)
);
watch(show, v => emit("update:modelValue", v));

const title = computed(() => {
  if (props.title) return props.title;
  if (!props.date) return "Profil";

  const d = new Date(props.date);
  return d.toLocaleDateString("de-DE");
});

const profileEntries = computed(() => {
  const source = props.date
    ? props.entries.filter(e => e.date.split("T")[0] === props.date)
    : props.entries;

  return [...source]
    .sort((a, b) => new Date(a.date) - new Date(b.date));
});

// utility: convert datetime -> decimal hours (0..24)
function toHourDecimal(isoDatetime) {
  const d = new Date(isoDatetime);
  return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
}

const stats = computed(() => glucoseStats(profileEntries.value));
const totalBE = computed(() => profileEntries.value
  .reduce((sum, entry) => sum + (Number(entry.carbs) || 0) / 12, 0)
  .toFixed(1));
const isMultiDayProfile = computed(() => new Set(profileEntries.value.map(e => e.date.split("T")[0])).size > 1);

const canvas = ref(null);
let chart = null;

function formatHourLabel(val) {
  // val is decimal hours 0..24
  const h = Math.floor(val);
  const m = Math.round((val - h) * 60);
  const hh = String(h).padStart(2, "0");
  const mm = String(m).padStart(2, "0");
  return `${hh}:${mm}`;
}

function renderChart() {

  const dataPoints = glucoseMeasurements(profileEntries.value).map(({ entry, value }) => ({
    x: toHourDecimal(entry.date),
    y: value,
    raw: entry,
  }));

  // If there are no numeric values, still clear canvas and return
  if (dataPoints.length === 0) {
    // clear the canvas visually
    const ctx = canvas.value.getContext("2d");
    ctx.clearRect(0,0,canvas.value.width, canvas.value.height);
    return;
  }

  // find max to decide y axis range (200 or 300)
  const maxDataValue = Math.max(...dataPoints.map(d=>d.y));
  const yMax = Math.max(maxDataValue, maxDataValue > 200 ? 300 : 200, thresholds.value.veryhigh);


  const bgPlugin = {
    id: "targetBg",
    beforeDraw(chartInstance) {
      const { ctx, scales } = chartInstance;
      const y = scales.y;
      const x = scales.x;
      if (!y || !x) return;

      const limits = thresholds.value;

      function zone(color, min, max) {
        ctx.fillStyle = color;
        ctx.fillRect(
          x.left,
          y.getPixelForValue(max),
          x.right - x.left,
          y.getPixelForValue(min) - y.getPixelForValue(max)
        );
      }

      ctx.save();
      zone(bandFill("veryhigh", 0.12), limits.veryhigh, y.max);
      zone(bandFill("high", 0.12), limits.high, limits.veryhigh);
      zone(bandFill("target", 0.18), limits.low, limits.high);
      zone(bandFill("low", 0.18), limits.verylow, limits.low);
      zone(bandFill("verylow", 0.20), 0, limits.verylow);
      ctx.restore();
    }
  };

  const ctx = canvas.value.getContext("2d");
  chart = new Chart(ctx, {
    type: isMultiDayProfile.value ? "scatter" : "line",
    data: {
      datasets: [
        {
          label: "Blutzucker",
          data: dataPoints, // {x: hour, y: value}
          borderColor: bandColors.value.high,
          backgroundColor: bandFill("high", 0.05),
          tension: 0.25,
          pointRadius: 4,
          pointBackgroundColor: "#fff",
          pointBorderColor: bandColors.value.high,
          fill: false,
          showLine: !isMultiDayProfile.value,
          parsing: false // we pass x/y directly
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            title: (items) => {
              // items[0].raw is our point; we can show time nicely
              const p = items[0].raw;
              const d = new Date(p.raw.date);
              const h = Math.floor(p.x);
              const m = Math.round((p.x - h) * 60);
              const time = `${String(h).padStart(2,"0")}:${String(m).padStart(2,"0")}`;
              if (!isMultiDayProfile.value) return time;
              return `${d.toLocaleDateString("de-DE")} ${time}`;
            },
            label: (ctx) => {
              return `${ctx.parsed.y} mg/dl`;
            }
          }
        }
      },
      scales: {
        x: {
          type: "linear",
          min: 0,
          max: 24,
          ticks: {
            callback: (v) => formatHourLabel(v),
            stepSize: 3 // shows ticks every 3 hours; Chart.js will adapt if small
          },
          grid: { display: true }
        },
        y: {
          min: 0,
          max: yMax,
          ticks: { stepSize: 20 },
          grid: { display: true }
        }
      }
    },
    plugins: [bgPlugin]
  });

}

watch([show, profileEntries, title], () => {
  chart?.destroy();
  chart = null;
  if (show.value && canvas.value) renderChart();
}, { flush: "post", deep: true });

function close() {
  show.value = false;
}
</script>

<style scoped>
.overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.45);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 2000;
}
.modal {
  width: min(1100px, 95%);
  max-height: 92vh;
  background: white;
  border-radius: 14px;
  overflow: auto;
  box-shadow: 0 6px 28px rgba(0, 0, 0, 0.45);
}
.modal-header {
  background: linear-gradient(180deg, #4a7cb2, #1e5f8b);
  padding: 18px;
  color: white;
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-top-left-radius: 14px;
  border-top-right-radius: 14px;
  font-size: 22px;
  font-weight: 600;
}
.close {
  background: transparent;
  border: none;
  color: white;
  font-size: 26px;
  cursor: pointer;
  padding: 0;
}
.modal-body {
  padding: 18px;
  display: grid;
  grid-template-columns: 1fr 330px;
  gap: 18px;
}
.chart-area {
  height: 420px;
  background: white;
  border-radius: 10px;
  padding: 10px;
  border: 1px solid #ececec;
}
.stats {
  background: white;
  border-radius: 10px;
  padding: 18px;
  border: 1px solid #ececec;
}
.stats h3 {
  margin-top: 0;
  font-size: 20px;
}
.range-label {
  color: #666;
  font-size: 13px;
  margin: -6px 0 12px 0;
}
.stats dl div {
  display: flex;
  justify-content: space-between;
  margin: 10px 0;
}
/* wichtig: Einheiten nicht umbrechen */
.nowrap {
  white-space: nowrap;
}

@media (max-width: 700px) {
  .modal-body {
    grid-template-columns: 1fr !important;
    grid-template-rows: auto auto;
  }

  .chart-area {
    height: 300px; /* reduced for phones */
  }

  .stats {
    margin-top: 16px;
  }
}


</style>
