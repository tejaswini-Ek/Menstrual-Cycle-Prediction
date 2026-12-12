import {
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip,
} from 'chart.js';
import { Bar, Line } from 'react-chartjs-2';

import { describeSeries } from '../utils/chartData.js';

ChartJS.register(
  BarElement,
  CategoryScale,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip
);

const COLOR = '#8a3b73';
const MIN_POINTS = 2;

// kind: 'line' | 'bar'. A chart is drawn only when there are enough real
// points; otherwise the card says what is needed.
export default function ChartCard({
  title,
  description,
  series,
  unit,
  kind = 'line',
  emptyText,
  yMin,
  yMax,
}) {
  const enough = series.values.length >= MIN_POINTS;
  const summary = describeSeries(series.values, unit);

  const data = {
    labels: series.labels,
    datasets: [
      {
        label: title,
        data: series.values,
        borderColor: COLOR,
        backgroundColor: kind === 'bar' ? `${COLOR}b3` : COLOR,
        tension: 0.25,
        pointRadius: 3,
      },
    ],
  };

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { display: false } },
    scales: {
      y: {
        min: yMin,
        max: yMax,
        title: { display: true, text: unit },
      },
    },
  };

  const Chart = kind === 'bar' ? Bar : Line;

  return (
    <section className="card">
      <h3>{title}</h3>
      <p className="field-hint">{description}</p>

      {enough ? (
        <>
          <div
            style={{ height: 240 }}
            role="img"
            aria-label={`${title}. ${summary}`}
          >
            <Chart data={data} options={options} />
          </div>
          <p className="field-hint">{summary}</p>
        </>
      ) : (
        <p>{emptyText}</p>
      )}
    </section>
  );
}