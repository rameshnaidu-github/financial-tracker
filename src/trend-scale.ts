/**
 * Where each amount sits in a chart `height` tall, measured down from its top.
 *
 * Zero is always on the scale, and the scale runs to the lowest amount as well as the highest: a
 * month that was below zero hangs under the zero line. Scaled by the highest alone, a month far
 * below zero was drawn far below the chart, across whatever came next on the page.
 */
export function trendScale(amounts: number[], height: number) {
  const top = Math.max(1, ...amounts);
  const bottom = Math.min(0, ...amounts);
  return (amount: number) => ((top - amount) / (top - bottom)) * height;
}
