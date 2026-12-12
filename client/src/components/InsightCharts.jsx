import { useEffect, useState } from 'react';

import ChartCard from './ChartCard.jsx';
import { predictionApi } from '../services/api';
import {
  cycleLengthSeries,
  predictionErrorSeries,
  stressSeries,
} from '../utils/chartData.js';

export default function InsightCharts({
  cycles,
  logs,
  heading = 'Charts from your own records',
}) {
  const [predictions, setPredictions] = useState([]);

  useEffect(() => {
    let active = true;

    predictionApi
      .list()
      .then((response) => {
        if (active) setPredictions(response.data?.predictions || []);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  return (
    <section className="dashboard-section">
      <div className="section-title-row">
        <div>
          <h2>{heading}</h2>
        </div>
      </div>

      <ChartCard
        title="Cycle length"
        description="Days between each period start and the one before it."
        series={cycleLengthSeries(cycles)}
        unit="days"
        emptyText="Record at least 3 period start dates to see this chart."
      />

      <ChartCard
        title="Stress level"
        description="Your stress rating from your last 30 daily logs (1 is lowest, 10 is highest)."
        series={stressSeries(logs)}
        unit="out of 10"
        yMin={0}
        yMax={10}
        emptyText="Add at least 2 daily logs to see this chart."
      />

      <ChartCard
        title="How far off were the estimates?"
        description="Days between the estimated and the real period start. Above 0 means the period came later than estimated, below 0 means earlier."
        series={predictionErrorSeries(predictions)}
        unit="days"
        kind="bar"
        emptyText="Record the real start date for at least 2 estimates (on the Prediction page) to see this chart."
      />

      <p className="field-hint">
        Charts show only values you saved. Nothing is estimated or filled in.
      </p>
    </section>
  );
}