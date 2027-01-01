import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { StatsCharts } from "@/components/stats-charts";

it("shows an empty period without a misleading peak", () => {
  expect(renderToStaticMarkup(<StatsCharts daily={[]} hourly={[]} />)).toContain("없습니다");
});

it("shows all 24 hours, including a zero-only series, and proportional daily bars", () => {
  const daily = [{date:"2026-12-30",count:5},{date:"2026-12-31",count:10}];
  const hourly = Array.from({length:24},(_,hour)=>({hour,count:0}));
  const html = renderToStaticMarkup(<StatsCharts daily={daily} hourly={hourly}/>);
  expect(html).toContain("width:50%");
  expect(html).toContain("width:100%");
  expect(html).not.toMatch(/NaN|Infinity/);
  expect(html).toContain("23시");
  expect(html.match(/<li /g)).toHaveLength(26);
});
